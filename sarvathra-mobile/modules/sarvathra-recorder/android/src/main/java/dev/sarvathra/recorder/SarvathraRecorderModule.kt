package dev.sarvathra.recorder

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SarvathraRecorderModule : Module() {
  private fun unavailable(message: String): Unit { throw IllegalStateException(message) }
  private var bluetooth: RecorderBluetooth? = null
  private var tappedImport: String? = null
  private var tappedAsk = false
  private fun assistant() = ProcessingAssistant(requireNotNull(appContext.reactContext))
  private var awaitingImportPermission = false
  private fun controller(): RecorderBluetooth = bluetooth ?: RecorderRuntime.attach(requireNotNull(appContext.reactContext)) { sendEvent("onState", it) }.also { bluetooth = it }
  override fun definition() = ModuleDefinition {
    Name("SarvathraRecorder")
    Events("onState")
    AsyncFunction("getState") { controller().snapshot() }.runOnQueue(Queues.MAIN)
    AsyncFunction("scan") { promise: Promise ->
      val controller = controller()
      fun start() { try { controller.scan(); promise.resolve(null) } catch (e: Exception) { promise.reject("RECORDER_SCAN", e.message ?: "Could not scan for recorders.", null) } }
      if (controller.permitted()) start()
      else {
        val permissions = appContext.permissions
        if (permissions == null) promise.reject("RECORDER_PERMISSION", "Bluetooth permission service unavailable.", null)
        else permissions.askForPermissions({ _ -> Handler(Looper.getMainLooper()).post {
          if (controller.permitted()) start()
          else { controller.permissionDenied(); promise.reject("RECORDER_PERMISSION", "Allow Nearby devices to connect your recorder.", null) }
        } }, *controller.permissions)
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("stopScan") { controller().stopScan() }.runOnQueue(Queues.MAIN)
    AsyncFunction("connect") { id: String -> controller().connect(id) }.runOnQueue(Queues.MAIN)
    AsyncFunction("disconnect") { controller().disconnect() }.runOnQueue(Queues.MAIN)
    AsyncFunction("refreshRecordings") { controller().refreshRecordings() }.runOnQueue(Queues.MAIN)
    AsyncFunction("download") { id: Double, promise: Promise ->
      fun start() { try {
        require(id.isFinite() && id % 1.0 == 0.0 && id in 0.0..4294967295.0)
        controller().download(id.toLong()); promise.resolve(null)
      } catch (e: Exception) { promise.reject("RECORDER_IMPORT", e.message ?: "Could not import recording.", null) } }
      val context = requireNotNull(appContext.reactContext)
      if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        val permissions = appContext.permissions
        if (permissions == null) start()
        else {
          awaitingImportPermission = true
          permissions.askForPermissions({ _ -> Handler(Looper.getMainLooper()).post { awaitingImportPermission = false; start() } }, Manifest.permission.POST_NOTIFICATIONS)
        }
      } else start()
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("consumeImportNotification") {
      val intent = appContext.currentActivity?.intent
      val id = tappedImport ?: intent?.getStringExtra(RecorderImportService.RECORDING_EXTRA)
      tappedImport = null; intent?.removeExtra(RecorderImportService.RECORDING_EXTRA)
      id?.takeIf { value -> Regex("[0-9]+-[0-9a-fA-F-]+\\.ogg").matches(value) }
    }.runOnQueue(Queues.MAIN)
    OnNewIntent { intent ->
      tappedImport = intent.getStringExtra(RecorderImportService.RECORDING_EXTRA)
      tappedAsk = intent.getBooleanExtra(AssistantWorker.ASK_EXTRA, false)
    }
    AsyncFunction("cancelDownload") { controller().disconnect("Import cancelled. Reconnect to retry.") }.runOnQueue(Queues.MAIN)
    AsyncFunction("importCredentials") { uri: String -> controller().importCredentials(uri) }.runOnQueue(Queues.MAIN)
    AsyncFunction("preparePlayback") { id: String -> controller().preparePlayback(id) }.runOnQueue(Queues.MAIN)
    AsyncFunction("diagnostics") { controller().diagnostics() }.runOnQueue(Queues.MAIN)
    AsyncFunction("getProcessingState") { ProcessingStore(requireNotNull(appContext.reactContext)).state() }
    AsyncFunction("processRecording") { id: String, language: String? -> ProcessingWorker.start(requireNotNull(appContext.reactContext), id, language) }
    AsyncFunction("processRecordingWithCategories") { id: String, language: String?, categories: String ->
      require(categories.toByteArray().size <= 131072) { "Category definitions exceed the supported size." }
      ProcessingWorker.start(requireNotNull(appContext.reactContext), id, language, org.json.JSONArray(categories))
    }
    AsyncFunction("importProcessingConfiguration") { uri: String -> ProcessingStore(requireNotNull(appContext.reactContext)).install(uri); AssistantWorker.enqueue(requireNotNull(appContext.reactContext)) }
    AsyncFunction("syncKnowledge") { id: String, title: String?, tags: List<String>? -> assistant().syncKnowledge(id, title, tags) }
    AsyncFunction("workflowRequest") { path: String, method: String, body: String -> assistant().workflow(path, method, body) }
    AsyncFunction("beginLibraryChat") { question: String, selection: String -> assistant().begin(question, selection) }
    AsyncFunction("startNewLibraryChat") { assistant().startNewChat() }
    AsyncFunction("refreshLibraryChat") { assistant().snapshot() }
    AsyncFunction("getLibraryChat") { assistant().history() }
    AsyncFunction("retrySkillDispatch") { AssistantWorker.enqueue(requireNotNull(appContext.reactContext)) }
    AsyncFunction("copyChatAnswer") { text: String ->
      val c = requireNotNull(appContext.reactContext)
      (c.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager)
        .setPrimaryClip(android.content.ClipData.newPlainText("Answer", text))
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("consumeAskNotification") {
      val intent = appContext.currentActivity?.intent
      val tapped = tappedAsk || intent?.getBooleanExtra(AssistantWorker.ASK_EXTRA, false) == true
      tappedAsk = false; intent?.removeExtra(AssistantWorker.ASK_EXTRA); tapped
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("syncAskNotifications") { mapOf("status" to if (androidx.core.app.NotificationManagerCompat.from(requireNotNull(appContext.reactContext)).areNotificationsEnabled()) "enabled" else "disabled") }
    AsyncFunction("enableAskNotifications") { promise: Promise ->
      val c = requireNotNull(appContext.reactContext)
      fun resolve() { promise.resolve(if (androidx.core.app.NotificationManagerCompat.from(c).areNotificationsEnabled()) "enabled" else "disabled") }
      if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
        appContext.permissions?.askForPermissions({ _ -> resolve() }, Manifest.permission.POST_NOTIFICATIONS) ?: resolve()
      else resolve()
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("startLive") { unavailable("Live audio is not enabled on Android.") }
    AsyncFunction("stopLive") { }
    OnActivityEntersBackground { Handler(Looper.getMainLooper()).post { if (!awaitingImportPermission) bluetooth?.background() } }
    OnActivityEntersForeground { Handler(Looper.getMainLooper()).post { bluetooth?.foreground() } }
    OnDestroy {
      bluetooth = null
      Handler(Looper.getMainLooper()).post { RecorderRuntime.detach() }
    }
  }
}
