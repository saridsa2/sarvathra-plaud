@file:Suppress("DEPRECATION", "MissingPermission")
package dev.sarvathra.recorder

import android.Manifest
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.*
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.AtomicFile
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.*
import java.util.concurrent.Executors

internal class RecorderBluetooth(private val context: Context, changed: (Map<String, Any?>) -> Unit) {
  private var changed: ((Map<String, Any?>) -> Unit)? = changed
  fun observe(observer: ((Map<String, Any?>) -> Unit)?) { changed = observer }
  private val main = Handler(Looper.getMainLooper())
  private val io = Executors.newSingleThreadExecutor()
  private val adapter get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
  val permissions get() = if (Build.VERSION.SDK_INT >= 31) arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT) else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
  fun permitted() = permissions.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
  private val store = RecorderCredentialStore(context)
  private val connectionStore = RecorderConnectionStore(context)
  private val restoration = connectionStore.load()
  private var restoring = false
  private var scanning = false
  private var switchTarget: String? = null
  private var connectionNotice: String? = null
  private var keys: RecorderKeys? = null
  private var credentialSerials = emptySet<String>()
  private var credentialMessage = "No recorder credentials imported."
  private var denied = false
  private var phase = "idle"
  private var detail = "Connect your Note Pro to import recordings."
  private var status = "Recorder disconnected"
  private var authStatus = "Not attempted"
  private var selected: Candidate? = null
  private var gatt: BluetoothGatt? = null
  private val recovery = RecorderReconnectPolicy()
  private var reconnectTask: Runnable? = null
  val hasConnectionWork get() = gatt != null || recovery.pendingID != null || scanning
  private var command: BluetoothGattCharacteristic? = null
  private var auth: RecorderAuthentication? = null
  private val candidates = linkedMapOf<String, Candidate>()
  private var mtu = 23
  private var writePending = false
  private val writes = ArrayDeque<ByteArray>()
  private var deadline: Runnable? = null
  private var writeDeadline: Runnable? = null
  private val scanEnd = Runnable { finishScan() }
  private var listing: RecordingList? = null
  private var lastTimestamp = 0L
  private var files = listOf<RecorderFile>()
  private var download: RecordingDownload? = null
  private var partial: File? = null
  private var output: FileOutputStream? = null
  private var downloadStarted = 0L
  private var progress = 0
  private var saving = false
  private var savingID: Long? = null
  private var destroyed = false
  private var recordingStatus = "Connect to list recordings."
  private var battery: Int? = null
  private var charging: Boolean? = null
  private var batteryRequestedAt: Long? = null
  private val events = ArrayDeque<String>()
  private val folder = File(context.noBackupFilesDir, "RecorderAudio").apply { mkdirs() }
  private val importCache = RecorderImportCache(File(folder, "PendingImports"))
  private var saved = listOf<Map<String, Any?>>()
  private data class Candidate(val device: BluetoothDevice, val name: String, val rssi: Int, val ad: RecorderAdvertisement?)
  private fun log(message: String) { android.util.Log.i("SarvathraRecorder", message); events.addLast("${Date()}: $message"); while (events.size > 100) events.removeFirst() }
  private fun emit() { if (!destroyed) changed?.invoke(snapshot()) }
  private fun protect(action: () -> Unit) { try { action() } catch (e: Exception) { fail(safeMessage(e)) } }
  private fun scanOperation(action: () -> Unit) {
    val previous = gatt
    try { action() } catch (e: Exception) {
      if (previous != null && gatt === previous) { stopScan(); connectionNotice = safeMessage(e); emit() }
      else fail(safeMessage(e))
    }
  }
  private fun safeMessage(e: Throwable) = if (e is IllegalArgumentException || e is IllegalStateException) e.message ?: "Recorder operation failed." else "Recorder communication or verification failed. Reconnect and retry."
  private fun schedule(ms: Long, message: String) { deadline?.let(main::removeCallbacks); deadline = Runnable { fail(message) }.also { main.postDelayed(it, ms) } }
  private fun clearDeadline() { deadline?.let(main::removeCallbacks); deadline = null }
  private val radioReceiver: BroadcastReceiver get() = receiver
  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(c: Context?, intent: Intent?) { main.post {
      if (destroyed || intent?.action != BluetoothAdapter.ACTION_STATE_CHANGED) return@post
      if (permitted() && adapter?.isEnabled != true) {
        closeConnection("Turn on Bluetooth to connect.")
        restoration.background() // Bluetooth-on may restore without another activity transition.
      } else { restoreConnection(); emit() }
    } }
  }
  init {
    try { refreshCredentialStatus() }
    catch (_: Exception) { credentialMessage = "Recorder access could not be read. Import the access file again." }
    folder.listFiles()?.filter { it.extension == "partial" }?.forEach { it.delete() }
    reloadSaved()
    // Bluetooth broadcasts originate from the privileged Bluetooth app. Read the
    // adapter itself; never trust state values supplied in a broadcast payload.
    ContextCompat.registerReceiver(context, radioReceiver, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED), ContextCompat.RECEIVER_EXPORTED)
  }
  fun snapshot(): Map<String, Any?> {
    val radio = when { adapter == null -> "Bluetooth is unavailable"; !permitted() -> if (denied) "Allow Bluetooth access in system settings" else "Bluetooth permission required"; adapter?.isEnabled != true -> "Turn on Bluetooth"; else -> "Bluetooth is on" }
    return mapOf("simulator" to false, "phase" to phase, "status" to status, "detail" to detail,
      "bluetoothStatus" to radio, "authentication" to authStatus, "credentials" to credentialMessage,
      "canScan" to (adapter != null && (gatt == null || phase == "authenticated") && listing == null && download == null && !saving), "canDisconnect" to (gatt != null),
      "transferBusy" to (listing != null || download != null || saving), "selectedName" to (selected?.name ?: "Note Pro"), "selectedID" to (selected?.ad?.serial ?: selected?.device?.address),
      "scanning" to scanning, "switchingID" to switchTarget, "canSwitchRecorder" to true, "connectionNotice" to connectionNotice,
      "reconnecting" to (restoring || reconnectTask != null),
      "battery" to battery, "devices" to deviceRows(),
      "recordings" to files.map { file -> mutableMapOf<String, Any?>("id" to file.id, "size" to file.size, "date" to iso(file.id * 1000), "supported" to file.supported).apply {
        saved.firstOrNull { it["sourceRecorderID"] == selected?.ad?.serial && it["sourceRecordingID"] == file.id && it["sourceSize"] == file.size }?.let { put("importedID", it["id"]) }
        if (file.supported) put("downloaded", selected?.ad?.serial?.let { importCache.find(it, file) != null } == true)
      } },
      "savedAudio" to saved, "recordingStatus" to recordingStatus, "refreshing" to (listing != null), "downloadingID" to (download?.file?.id ?: savingID),
      "downloadProgress" to progress / 100.0, "savingAudio" to saving, "liveActive" to false, "liveBytes" to 0,
      "liveStatus" to "Live audio is not enabled on Android.")
  }
  private fun deviceRows(): List<Map<String, Any?>> {
    val rows = linkedMapOf<String, Map<String, Any?>>()
    for (serial in credentialSerials.sorted()) rows[serial] = mapOf(
      "id" to serial, "name" to RecorderAdvertisement(serial, 20).name,
      "rssi" to 0, "hasCredentials" to true, "saved" to true)
    for (candidate in candidates.values.toList() + listOfNotNull(selected)) {
      val id = candidate.ad?.serial ?: candidate.device.address
      rows[id] = mapOf("id" to id, "name" to candidate.name, "rssi" to candidate.rssi,
        "hasCredentials" to (candidate.ad?.serial in credentialSerials),
        "saved" to (candidate.ad?.serial in credentialSerials), "supported" to (candidate.ad?.version == 20))
    }
    return rows.values.toList()
  }
  fun permissionDenied() { denied = true; detail = "Allow Nearby devices in Android settings, then try again."; emit() }
  fun scan() { restoration.manualScan(); startScan(false) }
  private fun startScan(automatic: Boolean, targetSerial: String? = null) {
    check(permitted()) { "Allow Bluetooth access to find your recorder." }
    check(adapter?.isEnabled == true) { "Turn on Bluetooth to find your recorder." }
    check((gatt == null || phase == "authenticated") && listing == null && download == null && !saving) { "Wait for the current recorder operation to finish." }
    cancelReconnect()
    stopScan(); candidates.clear(); restoring = automatic; scanning = true; switchTarget = targetSerial; connectionNotice = null
    if (gatt == null) {
      phase = "scanning"
      status = if (automatic || targetSerial != null) "Reconnecting…" else "Looking for your recorder…"
      detail = if (automatic || targetSerial != null) "Looking for your saved recorder." else "Keep your recorder nearby."
    }
    adapter!!.bluetoothLeScanner.startScan(null, ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanner)
    main.postDelayed(scanEnd, 12000); log("Scan started."); emit()
  }
  fun stopScan() {
    restoring = false; switchTarget = null
    main.removeCallbacks(scanEnd)
    if (scanning) {
      if (permitted()) adapter?.bluetoothLeScanner?.stopScan(scanner)
      scanning = false
      if (phase == "scanning") { phase = "idle"; status = "Recorder disconnected" }
      log("Scan ended: ${candidates.size} recorder(s)."); emit()
    }
  }
  private fun availableSaved() = candidates.values.filter { it.ad?.version == 20 && it.ad.serial in credentialSerials }
  private fun restoredCandidate(scanComplete: Boolean): Candidate? {
    val available = availableSaved()
    val serial = restoration.choose(available.mapNotNull { it.ad?.serial }, scanComplete)
    return available.firstOrNull { it.ad?.serial == serial }
  }
  private fun finishScan() {
    val automatic = restoring
    val target = switchTarget
    val candidate = if (target != null) availableSaved().firstOrNull { it.ad?.serial == target }
      else if (automatic) restoredCandidate(true) else null
    stopScan()
    if (candidate != null && recovery.foreground) scanOperation { connect(candidate.device.address, automatic = automatic) }
    else if (target != null) {
      connectionNotice = "${RecorderAdvertisement(target, 20).name} was not found. Wake it and keep it nearby, then try again."
      emit()
    }
    else if (automatic) { detail = "Your saved recorder is not nearby or is connected elsewhere."; emit() }
  }
  private fun restoreConnection() {
    if (destroyed || !recovery.foreground || gatt != null || saving || scanning ||
      recovery.pendingID != null || !permitted() || adapter?.isEnabled != true || credentialSerials.isEmpty()) return
    if (!restoration.begin()) return
    log("Restoring saved recorder connection using a fresh scan.")
    protect { startScan(true) }
  }
  private val scanner = object : ScanCallback() {
    override fun onScanResult(type: Int, result: ScanResult) { main.post { if (scanning) scanOperation {
      val record = result.scanRecord ?: return@scanOperation
      val data = record.manufacturerSpecificData
      var ad: RecorderAdvertisement? = null
      for (i in 0 until data.size()) { ad = RecorderAdvertisement.parse(data.valueAt(i)); if (ad != null) break }
      val name = record.deviceName ?: result.device.name ?: "Recorder"
      if (ad == null && !name.contains("plaud", true)) return@scanOperation
      if (!candidates.containsKey(result.device.address)) {
        log("Found ${ad?.name ?: name}: protocol=${ad?.version ?: "unknown"}, serial suffix=${ad?.serial?.takeLast(4) ?: "unknown"}.")
      }
      candidates[result.device.address] = Candidate(result.device, ad?.name ?: name, result.rssi, ad)
      val target = switchTarget
      val candidate = if (target != null) availableSaved().firstOrNull { it.ad?.serial == target }
        else if (restoring) restoredCandidate(false) else null
      if (candidate != null) connect(candidate.device.address, automatic = restoring)
      emit()
    } } }
    override fun onScanFailed(code: Int) { main.post {
      if (!scanning) return@post
      val message = "Bluetooth scan failed (status $code). Try again."
      if (gatt != null) { stopScan(); connectionNotice = message; emit() } else fail(message)
    } }
  }
  fun connect(id: String) {
    if (gatt != null && (selected?.ad?.serial == id || selected?.device?.address == id)) return
    check(listing == null && download == null && !saving) { "Wait for the current recorder operation to finish before switching." }
    val serial = id.takeIf { it in credentialSerials } ?: candidates[id]?.ad?.serial
    if (serial != null && serial in credentialSerials) {
      restoration.manualScan()
      startScan(false, serial)
    } else connect(id, automatic = false)
  }
  private fun connect(id: String, automatic: Boolean) {
    check(permitted()) { "Allow Bluetooth access before connecting." }
    check(adapter?.isEnabled == true) { "Turn on Bluetooth before connecting." }
    check(listing == null && download == null && !saving) { "Wait for the current recorder operation to finish before switching." }
    val candidate = candidates[id] ?: throw IllegalArgumentException("Find your recorder again before connecting.")
    val ad = candidate.ad ?: throw IllegalArgumentException("This recorder advertisement is not supported yet.")
    check(ad.version == 20) { "This recorder protocol is not supported yet." }
    val access = store.load(ad.serial) ?: throw IllegalStateException("Import the access file for this recorder first.")
    keys = access
    val authentication = RecorderAuthentication(access, ad.serial)
    stopScan(); closeConnection(); connectionNotice = null; selected = candidate; auth = authentication; phase = "connecting"; status = "Connecting…"; detail = "Connecting to your recorder."
    recovery.starting(automatic)
    files = emptyList(); battery = null; authStatus = "Not attempted"; mtu = 23
    gatt = candidate.device.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)
    check(gatt != null) { "Could not start Bluetooth connection." }
    log("Connecting to recorder."); schedule(20000, "Bluetooth connection timed out. Wake the recorder and try again."); emit()
  }
  fun disconnect(message: String = "Recorder disconnected") {
    restoration.disconnectedByUser(); connectionStore.save(restoration)
    closeConnection(message)
  }
  private fun closeConnection(message: String = "Recorder disconnected") {
    cancelReconnect()
    if (gatt != null) log("Closing recorder connection in app: $message")
    if (!saving) RecorderImportService.finish(context)
    stopScan(); clearDeadline(); writeDeadline?.let(main::removeCallbacks); writeDeadline = null
    val old = gatt; gatt = null; if (old != null) { try { if (permitted()) old.disconnect() } finally { old.close() } }
    command = null; auth = null; writes.clear(); writePending = false; listing = null
    output?.close(); output = null; partial?.delete(); partial = null; download = null; progress = 0
    phase = "idle"; status = "Recorder disconnected"; authStatus = "Not attempted"; battery = null; detail = message
    charging = null; batteryRequestedAt = null
    if (!saving) recordingStatus = "Connect to list recordings."
    emit()
  }
  private fun fail(message: String, linkLost: Boolean = false) {
    val authenticated = phase == "authenticated"
    val importing = download != null || saving
    val id = selected?.device?.address
    if (!saving) RecorderImportService.finish(context, failed = true)
    closeConnection(message)
    if (linkLost) recovery.disconnected(id, authenticated, importing)
    phase = "failed"; status = "Connection needs attention"; recordingStatus = message; log(message)
    scheduleReconnect(); emit(); RecorderRuntime.releaseIfIdle()
  }
  private fun cancelReconnect() {
    reconnectTask?.let(main::removeCallbacks); reconnectTask = null; recovery.cancel()
  }
  private fun scheduleReconnect() {
    if (!recovery.foreground || recovery.pendingID == null || reconnectTask != null) return
    status = "Reconnecting…"; detail = "The Bluetooth connection ended. Trying to reconnect once."
    reconnectTask = Runnable {
      reconnectTask = null
      val id = recovery.take() ?: return@Runnable
      if (!destroyed && gatt == null && !saving) {
        log("Attempting one automatic reconnect after link loss.")
        protect { connect(id, automatic = true) }
      }
    }.also { main.postDelayed(it, 1500) }
  }
  fun background() {
    recovery.foreground = false
    restoration.background()
    reconnectTask?.let(main::removeCallbacks); reconnectTask = null
    stopScan()
    if (gatt != null) log("App backgrounded; retaining recorder connection.")
  }
  fun foreground() { recovery.foreground = true; scheduleReconnect(); restoreConnection(); protect { requestBattery() }; emit() }
  private fun requestBattery() {
    if (phase != "authenticated" || download != null || saving || listing != null) return
    val now = android.os.SystemClock.elapsedRealtime()
    if (batteryRequestedAt?.let { now - it < 30000 } == true) return
    batteryRequestedAt = now
    send(RecorderBatteryStatus.request()); log("Battery status requested (command 9).")
  }
  fun destroy() { closeConnection(); destroyed = true; context.unregisterReceiver(receiver); io.shutdown() }
  fun importCredentials(uri: String) { check(gatt == null && !saving) { "Disconnect before replacing recorder access." }; store.import(uri); refreshCredentialStatus(); detail = "Recorder access saved. Find your recorder to connect."; log("Recorder access imported securely."); emit() }
  private fun refreshCredentialStatus() {
    credentialSerials = store.serials()
    credentialMessage = when (credentialSerials.size) {
      0 -> "No recorder credentials imported."
      1 -> "Credentials saved for recorder …${credentialSerials.first().takeLast(4)}."
      else -> "Credentials saved for ${credentialSerials.size} recorders."
    }
  }
  private fun uuid(short: String) = UUID.fromString("0000$short-0000-1000-8000-00805f9b34fb")
  private fun current(g: BluetoothGatt, block: () -> Unit) { main.post { if (g === gatt) protect(block) } }
  private val callback = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(g: BluetoothGatt, code: Int, state: Int) = current(g) {
      log("Bluetooth callback: status=$code (0x${code.toString(16)}), state=$state, phase=$phase.")
      if (code != BluetoothGatt.GATT_SUCCESS || state == BluetoothProfile.STATE_DISCONNECTED) {
        val message = if (code == 147) "Bluetooth connection timed out (status 147). Keep the recorder nearby and available, then reconnect."
          else "Recorder disconnected (Bluetooth status $code). Reconnect to retry."
        fail(message, linkLost = true); return@current
      }
      if (state == BluetoothProfile.STATE_CONNECTED) { phase = "discovering"; status = "Preparing connection…"; log("BLE connected; requesting MTU."); check(g.requestMtu(517)) { "Could not negotiate recorder packet size." }; emit() }
    }
    override fun onMtuChanged(g: BluetoothGatt, size: Int, code: Int) = current(g) {
      check(code == 0 && size >= 107) { "Recorder packet size negotiation failed. Reconnect to retry." }; mtu = size
      check(g.discoverServices()) { "Could not discover recorder services." }; log("MTU negotiated: $size.")
    }
    override fun onServicesDiscovered(g: BluetoothGatt, code: Int) = current(g) {
      check(code == 0) { "Recorder service discovery failed." }
      val service = g.getService(uuid("1910")) ?: error("Recorder services were not found.")
      command = service.getCharacteristic(uuid("2bb1")) ?: error("Recorder command channel was not found.")
      val response = service.getCharacteristic(uuid("2bb0")) ?: error("Recorder response channel was not found.")
      check(command!!.properties and (BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0 && response.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0) { "Recorder channels are not compatible." }
      check(g.setCharacteristicNotification(response, true)) { "Could not enable recorder notifications." }
      val descriptor = response.getDescriptor(uuid("2902")) ?: error("Recorder notification descriptor missing.")
      descriptor.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
      check(g.writeDescriptor(descriptor)) { "Could not subscribe to recorder notifications." }; log("Recorder services found.")
    }
    override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, code: Int) = current(g) {
      check(code == 0 && descriptor.uuid == uuid("2902")) { "Recorder notification subscription failed." }
      phase = "authenticating"; status = "Verifying recorder…"; authStatus = auth!!.stage; detail = "Verifying recorder ownership."
      schedule(20000, "Recorder authentication timed out. Reconnect to retry.")
      enqueue(auth!!.start()); log("Recorder notifications enabled; starting authentication."); emit()
    }
    override fun onCharacteristicChanged(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) { notification(g, characteristic, value.copyOf()) }
    override fun onCharacteristicChanged(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic) { if (Build.VERSION.SDK_INT < 33) notification(g, characteristic, characteristic.value.copyOf()) }
    override fun onCharacteristicWrite(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, code: Int) = current(g) {
      if (characteristic.uuid != uuid("2bb1") || !writePending) return@current
      check(code == 0) { "Recorder write failed (status $code)." }; writeDeadline?.let(main::removeCallbacks); writeDeadline = null; writePending = false; drain()
    }
  }
  private fun notification(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) = current(g) {
    if (characteristic.uuid != uuid("2bb0")) return@current
    val authentication = auth ?: return@current
    if (authentication.authenticated) application(authentication.decrypt(value))
    else {
      enqueue(authentication.receive(value))
      if (authStatus != authentication.stage) log(authentication.stage)
      authStatus = authentication.stage
      if (authentication.authenticated) {
        selected?.ad?.serial?.let { restoration.authenticated(it); connectionStore.save(restoration) }
        clearDeadline(); phase = "authenticated"; status = "Recorder connected"; detail = "Recorder ownership verified."; log("Authenticated.")
        send(byteArrayOf(1, 3, 0)) // Read device state; does not start recording.
        refreshRecordings()
      }
      emit()
    }
  }
  private fun enqueue(packets: List<ByteArray>) { protocolCheck(writes.size + packets.size <= 50 && packets.all { it.size <= mtu - 3 }); writes.addAll(packets); drain() }
  private fun drain() {
    if (writePending || writes.isEmpty()) return
    val g = gatt ?: return; val c = command ?: return
    c.writeType = if (c.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE != 0) BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE else BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
    c.value = writes.removeFirst(); writePending = true
    check(g.writeCharacteristic(c)) { "Could not write to recorder." }
    writeDeadline = Runnable { fail("Recorder write timed out. Reconnect to retry.") }.also { main.postDelayed(it, 5000) }
  }
  private fun send(packet: ByteArray) { check(phase == "authenticated"); enqueue(listOf(auth!!.encrypt(packet))) }
  fun refreshRecordings() {
    check(switchTarget == null) { "Wait for the recorder switch to finish." }
    check(phase == "authenticated" && download == null && listing == null && !saving) { "Connect your recorder and wait for any transfer to finish." }
    requestBattery()
    lastTimestamp = maxOf(System.currentTimeMillis() / 1000, lastTimestamp + 1)
    listing = RecordingList(lastTimestamp); recordingStatus = "Reading recorder library…"
    send(listing!!.request())
    clearDeadline()
    val request = listing
    deadline = Runnable {
      if (listing === request && phase == "authenticated") {
        listing = null; deadline = null
        recordingStatus = "The recording list timed out. Tap Refresh to retry."
        log(recordingStatus); emit()
      }
    }.also { main.postDelayed(it, 20000) }
    emit()
  }
  fun download(id: Long) {
    check(switchTarget == null) { "Wait for the recorder switch to finish." }
    check(phase == "authenticated" && download == null && listing == null && !saving) { "Connect your recorder and wait for any transfer to finish." }
    val file = files.firstOrNull { it.id == id } ?: error("Refresh your recorder's recordings first.")
    val serial = selected!!.ad!!.serial
    importCache.find(serial, file)?.let { cached ->
      RecorderImportService.begin(context)
      log("Retrying verification using the completed download.")
      saveDownloadedRecording(cached, file, serial, keys!!)
      return
    }
    val transfer = RecordingDownload(file)
    RecorderImportService.begin(context)
    gatt?.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH)
    try {
      partial = File(folder, "${UUID.randomUUID()}.partial"); output = FileOutputStream(partial!!); download = transfer; progress = 0; downloadStarted = System.currentTimeMillis()
      recordingStatus = "Importing recording…"; send(transfer.request()); schedule(20000, "Recording transfer timed out. Reconnect and retry."); log("Recording download requested."); emit()
    } catch (e: Exception) { fail(safeMessage(e)); throw e }
  }
  private fun application(packet: ByteArray) {
    if (packet.size >= 3 && packet.u8(0) == 1 && packet.u16(1) == 9) {
      val report = RecorderBatteryStatus.parse(packet)
      if (report == null) log("Ignored malformed or unavailable battery status.")
      else {
        battery = report.percent; charging = report.charging
        log("Recorder battery: ${report.percent}%, charging=${report.charging}."); emit()
      }
      return // Battery events must not reset the recording-transfer inactivity deadline.
    }
    if (listing != null) {
      val kind = packet.firstOrNull()?.toInt()?.and(255)
      val commandID = if (kind == 1 && packet.size >= 3) packet.u16(1) else null
      log("Library response: kind=$kind, command=$commandID, bytes=${packet.size}.")
    }
    if (listing != null && packet.size >= 3 && packet.u8(0) == 1 && packet.u16(1) == 26) {
      if (packet.size >= 7 && packet.u32(3) != listing!!.timestamp) log("Ignored library response for a different request.")
      if (listing!!.receive(packet)) { files = listing!!.files.sortedByDescending { it.id }; listing = null; clearDeadline(); recordingStatus = "${files.size} recording(s) on your recorder."; log(recordingStatus); emit() }; return
    }
    val transfer = download ?: return
    // Large recordings can take over 30 minutes on a BLE link. The independent
    // 20-second inactivity deadline still catches a stalled transfer promptly.
    check(System.currentTimeMillis() - downloadStarted < 7200000) { "Recording transfer exceeded its time limit." }
    transfer.receive(packet)?.let { output!!.write(it) }
    if (transfer.complete) { finishDownload(); return }
    schedule(20000, "Recording transfer interrupted. Reconnect and retry.")
    val percent = (100 * transfer.received / transfer.file.size).toInt()
    if (percent != progress) { progress = percent; RecorderImportService.progress(context, percent); if (percent % 5 == 0) log("Recording transfer: $percent%."); emit() }
  }
  private fun finishDownload() {
    gatt?.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_BALANCED)
    clearDeadline(); output!!.fd.sync(); output!!.close(); output = null
    val transfer = download!!; val input = partial!!; partial = null; download = null
    val credentials = keys!!; val serial = selected!!.ad!!.serial
    saveDownloadedRecording(input, transfer.file, serial, credentials)
  }
  private fun saveDownloadedRecording(input: File, file: RecorderFile, serial: String, credentials: RecorderKeys) {
    saving = true; savingID = file.id; progress = 100; recordingStatus = "Verifying and saving recording…"; RecorderImportService.progress(context, 100, saving = true); emit()
    io.execute {
      var step = "retain download"
      var format = "unknown"
      val result = runCatching {
        val retained = importCache.preserve(input, serial, file)
        step = "decrypt and validate"
        val encrypted = retained.readBytes()
        format = if (encrypted.size >= 148) "bytes=${encrypted.size}, plaudHeader=${encrypted.copyOfRange(0, 8).contentEquals("PLAUD.AI".toByteArray())}, version=${encrypted.u16(8)}, headerSize=${encrypted.u16(10)}, mode=${encrypted.u32(144)}" else "bytes=${encrypted.size}"
        val audio = RecorderAudio.decrypt(encrypted, credentials.privateKey)
        step = "save verified audio"
        val base = "${file.id}-${UUID.randomUUID()}"
        val metadata = JSONObject().put("sourceRecorderID", serial).put("sourceRecordingID", file.id).put("sourceSize", file.size)
          .put("recordedAt", iso(file.id * 1000)).put("importedAt", iso(System.currentTimeMillis())).put("recordedAtSource", "recorder-file-id")
          .put("duration", audio.duration).put("encryptedSHA256", sha(encrypted)).put("audioSHA256", sha(audio.original))
        atomicWrite(File(folder, "$base.playback.ogg"), audio.playback)
        atomicWrite(File(folder, "$base.metadata.json"), metadata.toString().toByteArray())
        atomicWrite(File(folder, "$base.ogg"), audio.original)
        // Only remove the retry copy once the verified audio and metadata are published.
        if (!retained.renameTo(File(folder, "$base.plaud"))) retained.delete()
        "$base.ogg"
      }
      main.post {
        saving = false; savingID = null
        result.fold({ id ->
          reloadSaved(); recordingStatus = "Recording imported."; log("Recording downloaded, decrypted and verified.")
          RecorderImportService.finish(context, recordingID = id)
        }, { error ->
          recordingStatus = if (importCache.find(serial, file) != null) "Import failed. The download is kept on this phone. Retry to verify and save it."
            else "Import failed. The download could not be saved. Try importing again."
          log("Import failed at $step: ${error.javaClass.simpleName}: ${safeMessage(error)} Format: $format")
          RecorderImportService.finish(context, failed = true)
        })
        emit(); RecorderRuntime.releaseIfIdle()
      }
    }
  }
  private fun reloadSaved() {
    saved = folder.listFiles()?.filter { it.extension == "ogg" && !it.name.endsWith(".playback.ogg") }?.sortedByDescending { it.name }?.mapNotNull { f ->
      runCatching { val m = JSONObject(File(folder, "${f.nameWithoutExtension}.metadata.json").readText())
        mutableMapOf<String, Any?>("id" to f.name, "uri" to android.net.Uri.fromFile(f).toString(), "size" to f.length()).apply {
          listOf("recordedAt", "importedAt", "recordedAtSource", "sourceRecorderID").forEach { put(it, m.getString(it)) }
          listOf("sourceRecordingID", "sourceSize").forEach { put(it, m.getLong(it)) }
        }
      }.getOrNull()
    } ?: emptyList()
  }
  fun preparePlayback(id: String): Map<String, Any> {
    check(saved.any { it["id"] == id }) { "Recording not found on this device." }
    val base = id.removeSuffix(".ogg"); val file = File(folder, "$base.playback.ogg")
    check(file.isFile) { "Playable recording could not be found." }
    return mapOf("uri" to android.net.Uri.fromFile(file).toString(), "duration" to JSONObject(File(folder, "$base.metadata.json").readText()).getDouble("duration"))
  }
  fun diagnostics(): String = "Sarvathra Android BLE diagnostics\n${snapshot()["bluetoothStatus"]}\n$status\n$detail\nAuthentication: $authStatus\nBattery: ${battery?.let { "$it%" } ?: "Unknown"}\nCharging: ${charging ?: "Unknown"}\n${events.joinToString("\n")}".also {
    atomicWrite(File(context.noBackupFilesDir, "RecorderDiagnostics.txt"), it.toByteArray())
  }
  private fun iso(ms: Long) = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(ms))
  private fun sha(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it.toInt() and 255) }
  private fun atomicWrite(file: File, data: ByteArray) { val atomic = AtomicFile(file); val out = atomic.startWrite(); try { out.write(data); atomic.finishWrite(out) } catch (e: Exception) { atomic.failWrite(out); throw e } }
}
