import Foundation
import Combine
import CoreBluetooth

struct NearbyRecorder: Identifiable {
    let id: UUID
    var name: String
    var rssi: Int?
    var services: [String]
    var manufacturerData: Data?
    var connectable: Bool
    var isCandidate: Bool { advertisement != nil || RecorderProtocol.isCandidate(name: name, services: services) }
    var advertisement: RecorderProtocol.Advertisement? { RecorderProtocol.noteProAdvertisement(manufacturerData) }
}

enum RecorderConnectionPhase: Equatable {
    case idle, scanning, connecting, discovering, linked, authenticating, authenticated, disconnecting, failed

    var title: String {
        switch self {
        case .idle: "Ready to find your recorder"
        case .scanning: "Looking nearby…"
        case .connecting: "Connecting over Bluetooth…"
        case .discovering: "Checking recorder services…"
        case .linked: "Bluetooth linked"
        case .authenticating: "Authenticating recorder…"
        case .authenticated: "Recorder authenticated"
        case .disconnecting: "Disconnecting…"
        case .failed: "Connection needs attention"
        }
    }
}

/// CoreBluetooth callbacks arrive on the main queue. Protocol-20 writes require
/// validated credentials matching the selected advertisement serial.
@MainActor
final class RecorderBluetooth: NSObject, ObservableObject, @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
    @Published private(set) var phase = RecorderConnectionPhase.idle
    @Published private(set) var bluetoothStatus = "Bluetooth starts when you tap Find recorder."
    @Published private(set) var radioReady = false
    @Published private(set) var needsSettings = false
    @Published private(set) var devices: [NearbyRecorder] = []
    @Published private(set) var selected: NearbyRecorder?
    @Published private(set) var detail = "Release the connection in the Plaud app and turn off Bluetooth on your other phone."
    @Published private(set) var battery: Int?
    @Published private(set) var serviceSummary: [String] = []
    @Published private(set) var transportSupported = false
    @Published private(set) var deviceInformation: [String: String] = [:]
    @Published private(set) var notificationStatus = "Not enabled"
    @Published private(set) var events: [String] = []

    @Published private(set) var authenticationStatus = "Not attempted"
    @Published private(set) var credentialStatus = "No recorder credentials imported."

    @Published private(set) var recordings: [RecorderRecording] = []
    @Published private(set) var savedAudio: [SavedRecorderAudio] = []
    @Published private(set) var recordingStatus = "Connect to list recordings."
    @Published private(set) var refreshingRecordings = false
    @Published private(set) var downloadingID: UInt32?
    @Published private(set) var downloadProgress: Double = 0
    @Published private(set) var savingAudio = false
    @Published private(set) var liveProbeStatus = "Live audio has not been tested."
    @Published private(set) var liveProbeActive = false
    @Published private(set) var liveProbeBytes = 0
    private var liveProbeStage = "idle"
    private var liveProbeSession: UInt32?
    private var liveProbeOwnedRecording = false
    private var liveProbeStopConfirmed = true
    private var liveProbeStream: RecorderLiveProtocol.Stream?
    private var liveProbeFile: FileHandle?
    private var liveProbeFolder: URL?
    private var liveProbeStarted: TimeInterval?
    private var liveProbeTimer: Task<Void, Never>?
    private var liveProbeAfterStopDisconnect: String?
    private var listAssembler: RecorderTransfer.ListAssembler?
    private var lastListTimestamp: UInt32 = 0
    private var download: RecorderTransfer.Download?
    private var downloadFile: FileHandle?
    private var downloadURL: URL?
    private var progressPercent = -1
    private var downloadStartedAt: TimeInterval?
    private var diagnosticsWrite: Task<Void, Never>?
    #if DEBUG
    private let liveSmokeTest = ProcessInfo.processInfo.arguments.contains("--recorder-live-smoke-test")
    private var liveSmokeTestStarted = false
    private let transferSmokeTest = ProcessInfo.processInfo.arguments.contains("--recorder-transfer-smoke-test")
    private var smokeTestConnected = false
    private var smokeTestDownloaded = false
    #endif

    var transferBusy: Bool { refreshingRecordings || downloadingID != nil || savingAudio || liveProbeActive }

    private var authentication: Protocol20Authentication?
    private var commandCharacteristic: CBCharacteristic?
    private var writeQueue: [Data] = []
    private var awaitingWriteResponse = false

    override init() {
        super.init()
        refreshCredentialStatus()
        savedAudio = RecorderAudioStore.saved()
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--import-recorder-credentials") {
            provisionDevelopmentCredentials()
        }
        if transferSmokeTest || liveSmokeTest {
            Task { [weak self] in
                await Task.yield()
                self?.startScan()
            }
        }
        #endif
    }

    #if DEBUG
    /// Explicit development launch only: devicectl delivers the private file to
    /// this app's temporary container. No credentials are bundled in the binary.
    private func provisionDevelopmentCredentials() {
        let directory = FileManager.default.temporaryDirectory
        let source = directory.appendingPathComponent("RecorderSetup.credentials.json")
        let receipt = directory.appendingPathComponent("RecorderSetup.result.json")
        var success = false
        var message = "Credential provisioning failed."
        do {
            try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: source.path)
            let handle = try FileHandle(forReadingFrom: source)
            defer { try? handle.close() }
            let credentials = try RecorderCredentials.decode(handle.read(upToCount: 16_385) ?? Data())
            try RecorderCredentialStore.save(credentials)
            guard let saved = try RecorderCredentialStore.load(),
                  saved.serial == credentials.serial,
                  saved.userID == credentials.userID,
                  saved.signature == credentials.signature,
                  saved.privateKeyPEM == credentials.privateKeyPEM,
                  saved.publicKeyPEM == credentials.publicKeyPEM else { throw RecorderAuthError.invalidCredentials }
            success = true
            message = "Credentials saved and verified in Keychain."
            refreshCredentialStatus()
        } catch {
            message = safeAuthMessage(error)
            credentialStatus = message
        }
        // The Mac retains the source for retries; never leave an import copy in
        // the app container after either successful or failed provisioning.
        do { try FileManager.default.removeItem(at: source) }
        catch {
            success = false
            message = "Could not remove the temporary credential file."
            credentialStatus = message
        }
        let result: [String: Any] = ["success": success, "message": message]
        if let data = try? JSONSerialization.data(withJSONObject: result) {
            try? data.write(to: receipt, options: [.atomic, .completeFileProtection])
        }
    }
    #endif

    func refreshCredentialStatus() {
        do {
            let credentials = try RecorderCredentialStore.load()
            credentialStatus = credentials.map { "Credentials saved for recorder …\($0.serial.suffix(4))." } ?? "No recorder credentials imported."
        } catch { credentialStatus = safeAuthMessage(error) }
    }

    func importCredentials(from url: URL) throws {
        guard active == nil, phase != .scanning else {
            throw NSError(domain: "Sarvathra", code: 4, userInfo: [NSLocalizedDescriptionKey: "Disconnect the recorder and stop scanning before changing recorder access."])
        }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let handle = try FileHandle(forReadingFrom: url)
            defer { try? handle.close() }
            let data = try handle.read(upToCount: 16_385) ?? Data()
            let credentials = try RecorderCredentials.decode(data)
            try RecorderCredentialStore.save(credentials)
            refreshCredentialStatus()
        } catch {
            credentialStatus = safeAuthMessage(error)
            throw NSError(domain: "Sarvathra", code: 5, userInfo: [NSLocalizedDescriptionKey: credentialStatus])
        }
    }

    func removeCredentials() {
        guard active == nil, phase != .scanning else { return }
        do { try RecorderCredentialStore.remove(); refreshCredentialStatus() }
        catch { credentialStatus = safeAuthMessage(error) }
    }

    private func safeAuthMessage(_ error: Error) -> String {
        (error as? RecorderAuthError)?.errorDescription ?? "Could not read the credential file or verify the recorder response."
    }

    private var central: CBCentralManager?
    private var peripherals: [UUID: CBPeripheral] = [:]
    private var active: CBPeripheral?
    private var scanRequested = false
    private var deadline: Task<Void, Never>?
    private var pendingServices = Set<CBUUID>()
    private var endpoints: [RecorderProtocol.Endpoint] = []
    private var connectedAt: TimeInterval?
    private var discoveryErrors = false
    private var disconnectMessage = "Disconnected. You can scan again."

    var canScan: Bool { active == nil && phase != .scanning }
    var canDisconnect: Bool { active != nil && phase != .disconnecting }

    func startScan() {
        guard canScan else { return }
        scanRequested = true
        if central == nil {
            central = CBCentralManager(delegate: self, queue: .main)
        } else if central?.state == .poweredOn {
            beginScan()
        } else {
            updateRadioState()
        }
    }

    private func beginScan() {
        guard scanRequested, active == nil, central?.state == .poweredOn else { return }
        scanRequested = false
        devices = []
        peripherals = [:]
        selected = nil
        recordings = []
        authenticationStatus = "Not attempted"
        serviceSummary = []
        battery = nil
        transportSupported = false
        deviceInformation = [:]
        notificationStatus = "Not enabled"
        phase = .scanning
        detail = "Wake your Note Pro and keep it nearby. This scan lasts 15 seconds."
        log("Scan started (foreground, all advertised services).")
        // Some firmware does not advertise its GATT service. Filter in the UI,
        // and let the user reveal other peripherals for renamed/unnamed units.
        central?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        setDeadline(seconds: 15) { [weak self] in self?.stopScan() }
    }

    func stopScan() {
        scanRequested = false
        guard phase == .scanning else { return }
        deadline?.cancel()
        central?.stopScan()
        phase = .idle
        detail = devices.isEmpty ? "No devices found. Wake the recorder and release any connection to another app or phone, then retry." : "Choose your recorder. A name or service match is a candidate, not proof of identity."
        log("Scan ended: \(devices.count) peripheral(s).")
    }

    func connect(_ device: NearbyRecorder) {
        guard active == nil, central?.state == .poweredOn, device.connectable,
              let peripheral = peripherals[device.id] else { return }
        stopScan()
        selected = device
        recordings = []
        if let ad = device.advertisement {
            log("Note Pro advertisement decoded: project=\(ad.project), protocol=\(ad.protocolVersion), serial suffix=\(ad.serial.suffix(4)).")
        }
        authentication = nil
        authenticationStatus = "Authentication unavailable for this device protocol"
        if let ad = device.advertisement, ad.protocolVersion == 20 {
            do {
                if let credentials = try RecorderCredentialStore.load() {
                    authentication = try Protocol20Authentication(credentials: credentials, serial: ad.serial)
                    authenticationStatus = "Credentials loaded; waiting for Bluetooth"
                } else {
                    authenticationStatus = "Import recorder credentials before connecting"
                }
            } catch {
                authenticationStatus = safeAuthMessage(error)
                detail = authenticationStatus
                phase = .failed
                return
            }
        }
        active = peripheral
        commandCharacteristic = nil
        writeQueue = []
        awaitingWriteResponse = false
        peripheral.delegate = self
        battery = nil
        serviceSummary = []
        pendingServices = []
        endpoints = []
        deviceInformation = [:]
        notificationStatus = "Not enabled"
        connectedAt = nil
        discoveryErrors = false
        transportSupported = false
        phase = .connecting
        detail = "Establishing the Bluetooth link. Recorder authentication comes after this step."
        log("Connecting to selected peripheral.")
        central?.connect(peripheral, options: nil)
        setDeadline(seconds: 20) { [weak self] in
            self?.disconnect(message: "Connection timed out. The recorder may still be connected to another phone or app.")
        }
    }

    func disconnect(message: String = "Disconnected. You can scan again.") {
        guard let active else { stopScan(); return }
        if liveProbeActive && (liveProbeOwnedRecording || liveProbeStage == "starting") && liveProbeStage != "stopping" {
            liveProbeAfterStopDisconnect = message
            stopLiveProbe()
            return
        }
        deadline?.cancel()
        disconnectMessage = message
        clearAuthentication()
        phase = .disconnecting
        detail = message
        central?.cancelPeripheralConnection(active)
    }

    func enteredBackground() {
        stopScan()
        if active != nil { disconnect(message: "Disconnected when Sarvathra moved to the background. Reconnect to continue setup.") }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        updateRadioState()
        if central.state == .poweredOn {
            if scanRequested { beginScan() }
        } else {
            deadline?.cancel()
            clearAuthentication()
            active?.delegate = nil
            active = nil
            peripherals = [:]
            devices = []
            pendingServices = []
            battery = nil
            transportSupported = false
            phase = .idle
            detail = bluetoothStatus
            // Do not restart a scan unexpectedly after a later radio change.
            if central.state != .unknown && central.state != .resetting { scanRequested = false }
        }
    }

    private func updateRadioState() {
        guard let central else { return }
        radioReady = central.state == .poweredOn
        needsSettings = central.state == .unauthorized
        switch central.state {
        case .poweredOn: bluetoothStatus = "Bluetooth is on"
        case .poweredOff: bluetoothStatus = "Turn on Bluetooth in iPhone Settings."
        case .unauthorized: bluetoothStatus = "Allow Bluetooth access for Sarvathra in Settings."
        case .unsupported: bluetoothStatus = "Bluetooth is unavailable here. Use a physical iPhone."
        case .resetting: bluetoothStatus = "Bluetooth is restarting. Try again shortly."
        case .unknown: bluetoothStatus = "Waiting for Bluetooth…"
        @unknown default: bluetoothStatus = "Bluetooth is unavailable."
        }
        log(bluetoothStatus)
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard phase == .scanning else { return }
        let advertisedName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let name = advertisedName ?? peripheral.name ?? "Unnamed Bluetooth device"
        let services = ((advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []) +
                        (advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID] ?? [])).map(\.uuidString)
        let device = NearbyRecorder(id: peripheral.identifier, name: name, rssi: RSSI.intValue == 127 ? nil : RSSI.intValue,
                                   services: services, manufacturerData: advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data,
                                   connectable: (advertisementData[CBAdvertisementDataIsConnectable] as? NSNumber)?.boolValue ?? true)
        peripherals[device.id] = peripheral
        if let index = devices.firstIndex(where: { $0.id == device.id }) { devices[index] = device }
        else { devices.append(device) }
        devices.sort { ($0.rssi ?? -200) > ($1.rssi ?? -200) }
        #if DEBUG
        if (transferSmokeTest || liveSmokeTest), !smokeTestConnected,
           let ad = device.advertisement, ad.protocolVersion == 20,
           let credentials = try? RecorderCredentialStore.load(), credentials.serial == ad.serial {
            smokeTestConnected = true
            connect(device)
        }
        #endif
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral === active, phase == .connecting else {
            central.cancelPeripheralConnection(peripheral)
            return
        }
        phase = .discovering
        connectedAt = ProcessInfo.processInfo.systemUptime
        detail = "Bluetooth connected. Checking the services exposed by this recorder."
        log("BLE connected; discovering GATT services.")
        peripheral.discoverServices(nil)
        setDeadline(seconds: 15) { [weak self] in
            self?.disconnect(message: "Service discovery timed out. Reconnect to try again.")
        }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        guard peripheral === active else { return }
        let cancelled = phase == .disconnecting
        finishDisconnect()
        phase = cancelled ? .idle : .failed
        detail = cancelled ? disconnectMessage : "Bluetooth connection failed. \(error?.localizedDescription ?? "Wake your recorder and try again.")"
        log(detail)
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        guard peripheral === active else { return }
        let expected = phase == .disconnecting
        if let connectedAt { log(String(format: "Link ended after %.1f seconds; initiated by app=%@.", ProcessInfo.processInfo.systemUptime - connectedAt, expected ? "yes" : "no")) }
        if let error {
            let code = error as NSError
            log("Disconnect error: \(code.domain) code=\(code.code). This does not by itself prove an authentication rejection.")
        }
        finishDisconnect()
        phase = expected ? .idle : .failed
        detail = expected ? disconnectMessage : "The device disconnected. \(error?.localizedDescription ?? "The reason was not supplied by iOS.")"
        log(detail)
    }

    private func clearAuthentication() {
        if liveProbeActive {
            liveProbeTimer?.cancel()
            try? liveProbeFile?.close()
            liveProbeFile = nil
            liveProbeStatus = liveProbeOwnedRecording || liveProbeStage == "starting" || liveProbeStage == "stopping"
                ? "Connection lost. Check the Plaud recording indicator and stop it manually if needed."
                : "Live test ended with the Bluetooth connection."
            liveProbeActive = false
            liveProbeOwnedRecording = false
            liveProbeStage = "ended"
            log(liveProbeStatus)
        }
        abandonPartialTransfer()
        if authentication != nil { authenticationStatus = "Connection ended · " + authenticationStatus }
        authentication = nil
        commandCharacteristic = nil
        writeQueue = []
        awaitingWriteResponse = false
    }

    private func finishDisconnect() {
        clearAuthentication()
        deadline?.cancel()
        active?.delegate = nil
        active = nil
        connectedAt = nil
        pendingServices = []
        battery = nil
        transportSupported = false
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard peripheral === active, phase == .discovering else { return }
        if let error { disconnect(message: "Could not discover services: \(error.localizedDescription)"); return }
        let services = peripheral.services ?? []
        serviceSummary = services.map { "Service \($0.uuid.uuidString)" }
        pendingServices = Set(services.map(\.uuid))
        log("Discovered \(services.count) service(s).")
        if services.isEmpty { completeDiscovery(); return }
        for service in services { peripheral.discoverCharacteristics(nil, for: service) }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard peripheral === active, phase == .discovering else { return }
        if let error {
            discoveryErrors = true
            log("Characteristic discovery failed for \(service.uuid): \(error.localizedDescription)")
        } else {
            for characteristic in service.characteristics ?? [] {
                let serviceID = RecorderProtocol.normalizedUUID(service.uuid.uuidString)
                let id = RecorderProtocol.normalizedUUID(characteristic.uuid.uuidString)
                let properties = characteristic.properties
                serviceSummary.append("  \(service.uuid.uuidString)/\(characteristic.uuid.uuidString) properties=0x\(String(properties.rawValue, radix: 16))")
                endpoints.append(.init(service: serviceID, characteristic: id,
                                       writable: properties.contains(.write) || properties.contains(.writeWithoutResponse),
                                       notifiable: properties.contains(.notify) || properties.contains(.indicate)))
                if serviceID == RecorderProtocol.service, id == RecorderProtocol.command { commandCharacteristic = characteristic }
                if serviceID == RecorderProtocol.informationService, RecorderProtocol.informationFields[id] != nil, properties.contains(.read) {
                    peripheral.readValue(for: characteristic)
                }
                if serviceID == RecorderProtocol.batteryService, id == RecorderProtocol.batteryLevel, properties.contains(.read) {
                    peripheral.readValue(for: characteristic)
                }
            }
        }
        pendingServices.remove(service.uuid)
        if pendingServices.isEmpty { completeDiscovery() }
    }

    private func completeDiscovery() {
        deadline?.cancel()
        transportSupported = RecorderProtocol.hasTransport(endpoints: endpoints)
        phase = .linked
        if transportSupported {
            if selected?.advertisement?.protocolVersion == 20 {
                detail = authentication == nil ? "Import credentials for this recorder, then reconnect to authenticate." : "Recorder services found. Preparing the encrypted connection."
            } else {
                detail = "Recorder services found. Device authentication is not implemented yet, so recordings and live audio are unavailable."
            }
            if let active, let response = active.services?.first(where: { $0.uuid == CBUUID(string: RecorderProtocol.service) })?.characteristics?.first(where: { $0.uuid == CBUUID(string: RecorderProtocol.response) }) {
                notificationStatus = "Enabling recorder notifications"
                active.setNotifyValue(true, for: response)
                setDeadline(seconds: 10) { [weak self] in self?.disconnect(message: "Recorder notifications timed out. Reconnect to retry.") }
            }
        } else if discoveryErrors {
            detail = "Bluetooth linked, but some services could not be inspected. Reconnect to retry."
        } else {
            detail = "Device identity is unverified. Its services differ from the Plaud SDK. Check manufacturer/model in diagnostics before treating this as your Note Pro."
        }
        log(detail)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === active, [.discovering, .linked, .authenticating, .authenticated].contains(phase) else { return }
        let id = RecorderProtocol.normalizedUUID(characteristic.uuid.uuidString)
        if let error {
            if id == RecorderProtocol.response { failAuthentication(error) }
            else { log("Read/notification \(id) failed: \(error.localizedDescription)") }
            return
        }
        guard let value = characteristic.value else { return }
        if characteristic.service?.uuid == CBUUID(string: RecorderProtocol.batteryService), id == RecorderProtocol.batteryLevel {
            battery = RecorderProtocol.batteryPercent(value)
        } else if characteristic.service?.uuid == CBUUID(string: RecorderProtocol.informationService),
                  let field = RecorderProtocol.informationFields[id] {
            if let text = RecorderProtocol.deviceInformation(value) { deviceInformation[field] = text }
            else { log("\(field) returned an empty or unsupported value.") }
        } else if characteristic.service?.uuid == CBUUID(string: RecorderProtocol.service), id == RecorderProtocol.response {
            guard let authentication, phase == .authenticating || phase == .authenticated else { return }
            do {
                if phase == .authenticated {
                    let packet = try authentication.decryptApplication(value)
                    handleApplicationPacket(packet)
                    return
                }
                let previousStage = authentication.stage
                let writes = try authentication.receive(value)
                try enqueue(writes)
                authenticationStatus = authentication.stage.rawValue
                if authentication.stage == .authenticated {
                    deadline?.cancel()
                    phase = .authenticated
                    detail = "Recorder ownership verified over an encrypted Bluetooth session."
                    log(authenticationStatus)
                    #if DEBUG
                    if liveSmokeTest, !liveSmokeTestStarted {
                        liveSmokeTestStarted = true
                        startLiveProbe()
                    } else { refreshRecordings() }
                    #else
                    refreshRecordings()
                    #endif
                } else if authentication.stage != previousStage { log(authenticationStatus) }
            } catch { failAuthentication(error) }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === active, [.linked, .authenticating, .authenticated].contains(phase),
              characteristic.service?.uuid == CBUUID(string: RecorderProtocol.service),
              characteristic.uuid == CBUUID(string: RecorderProtocol.response) else { return }
        notificationStatus = error.map { "Notification subscription failed: \($0.localizedDescription)" }
            ?? (characteristic.isNotifying ? "Recorder notifications enabled" : "Recorder notifications disabled")
        log(notificationStatus)
        guard error == nil, characteristic.isNotifying else {
            disconnect(message: "Could not enable recorder notifications.")
            return
        }
        guard phase == .linked else { return }
        deadline?.cancel()
        guard let authentication else { return }
        do {
            phase = .authenticating
            detail = "Verifying the recorder using its saved credentials."
            let writes = try authentication.start()
            authenticationStatus = authentication.stage.rawValue
            log(authenticationStatus)
            setDeadline(seconds: 20) { [weak self] in
                guard let self else { return }
                self.disconnect(message: "Authentication timed out at: \(self.authenticationStatus). This does not prove the credentials were rejected.")
            }
            try enqueue(writes)
        } catch { failAuthentication(error) }
    }

    private func enqueue(_ packets: [Data]) throws {
        guard let active, let commandCharacteristic, writeQueue.count + packets.count <= 50 else { throw RecorderAuthError.invalidPacket }
        let type: CBCharacteristicWriteType = commandCharacteristic.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        guard packets.allSatisfy({ $0.count <= active.maximumWriteValueLength(for: type) }) else { throw RecorderAuthError.invalidPacket }
        writeQueue += packets
        drainWrites()
    }

    private func drainWrites() {
        guard let active, let commandCharacteristic, !awaitingWriteResponse,
              phase == .authenticating || phase == .authenticated else { return }
        if commandCharacteristic.properties.contains(.writeWithoutResponse) {
            while !writeQueue.isEmpty && active.canSendWriteWithoutResponse {
                active.writeValue(writeQueue.removeFirst(), for: commandCharacteristic, type: .withoutResponse)
            }
        } else if !writeQueue.isEmpty {
            awaitingWriteResponse = true
            active.writeValue(writeQueue.removeFirst(), for: commandCharacteristic, type: .withResponse)
        }
    }

    func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) {
        guard peripheral === active else { return }
        drainWrites()
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === active, characteristic === commandCharacteristic, awaitingWriteResponse else { return }
        awaitingWriteResponse = false
        if let error { failAuthentication(error) } else { drainWrites() }
    }

    private func failAuthentication(_ error: Error) {
        authenticationStatus = safeAuthMessage(error)
        log(authenticationStatus)
        disconnect(message: authenticationStatus)
    }

    func startLiveProbe() {
        guard phase == .authenticated, !transferBusy else { return }
        do {
            let folder = try RecorderAudioStore.directory().appendingPathComponent("live-" + UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            let file = folder.appendingPathComponent("before-stop.bin")
            guard FileManager.default.createFile(atPath: file.path, contents: nil, attributes: [.protectionKey: FileProtectionType.complete]) else { throw RecorderTransferError.storage }
            liveProbeFolder = folder
            liveProbeFile = try FileHandle(forWritingTo: file)
            liveProbeBytes = 0
            liveProbeStream = nil
            liveProbeSession = nil
            liveProbeOwnedRecording = false
            liveProbeStopConfirmed = true
            liveProbeAfterStopDisconnect = nil
            liveProbeStarted = nil
            liveProbeActive = true
            liveProbeStage = "checking"
            liveProbeStatus = "Checking that the recorder is idle…"
            log("Live test: checking device state before starting a 45-second normal recording.")
            try sendApplication(RecorderLiveProtocol.stateRequest)
            setDeadline(seconds: 8) { [weak self] in self?.finishLiveProbe(message: "Device state request timed out; no recording was started.") }
        } catch { finishLiveProbe(message: transferErrorMessage(error)) }
    }

    func stopLiveProbe() {
        guard liveProbeActive else { return }
        guard liveProbeStage != "stopping" else { return }
        if !liveProbeOwnedRecording && liveProbeStage != "starting" {
            finishLiveProbe(message: "Live test cancelled before recording started.")
            return
        }
        liveProbeStage = "stopping"
        liveProbeTimer?.cancel()
        liveProbeStatus = "Stopping the test recording…"
        log("Live test: stop requested; \(liveProbeBytes) bytes received before stop. Later bytes excluded.")
        do {
            try liveProbeFile?.synchronize()
            try sendApplication(RecorderLiveProtocol.stopRequest)
            setDeadline(seconds: 8) { [weak self] in
                guard let self else { return }
                self.finishLiveProbe(message: "Stop acknowledgement missing. Check the Plaud and stop recording manually if its indicator is still on.")
            }
        } catch { finishLiveProbe(message: "Could not send stop. Stop the test recording on the Plaud manually.") }
    }

    private func handleLiveProbePacket(_ packet: Data) {
        do {
            if packet.prefix(3) == Data([1, 3, 0]) {
                let state = try RecorderLiveProtocol.stateResponse(packet)
                log("Live test state: code=\(state.state), session=\(state.session.map(String.init) ?? "unavailable"), bytes-before-stop=\(liveProbeBytes).")
                if liveProbeStage == "checking" {
                    guard state.canStartRecording else {
                        let message = state.state == 4099 || (state.session ?? 0) != 0
                            ? "Plaud is already recording. Stop it with the recorder button, then tap Start 45-second live test."
                            : "Plaud is not ready for this test (state \(state.state)). Reconnect and try again."
                        finishLiveProbe(message: message)
                        return
                    }
                    liveProbeStage = "starting"
                    liveProbeStopConfirmed = false
                    liveProbeStatus = "Starting a normal test recording…"
                    try sendApplication(RecorderLiveProtocol.startRequest)
                    setDeadline(seconds: 8) { [weak self] in self?.stopLiveProbe() }
                }
                return
            }
            if packet.prefix(3) == Data([1, 20, 0]) {
                guard liveProbeStage == "starting" else { return }
                let start = try RecorderLiveProtocol.startResponse(packet)
                log("Live test start response: status=\(start.status), session=\(start.session), offset=\(start.offset).")
                guard start.status == 0 else {
                    liveProbeStopConfirmed = true // No test-owned recording was established.
                    finishLiveProbe(message: "Start returned status \(start.status); no existing recording was taken over.")
                    return
                }
                deadline?.cancel()
                liveProbeOwnedRecording = true
                liveProbeSession = start.session
                liveProbeStarted = ProcessInfo.processInfo.systemUptime
                liveProbeStage = "capturing"
                liveProbeStream = .init(session: start.session, offset: start.offset)
                liveProbeStatus = "Recording test · requesting audio while recording…"
                log("Live test: recording started; requesting active-session bytes immediately (end=0).")
                try sendApplication(RecorderLiveProtocol.streamRequest(session: start.session, offset: start.offset))
                liveProbeTimer = Task { [weak self] in
                    for step in 1...9 {
                        do { try await Task.sleep(nanoseconds: 5_000_000_000) } catch { return }
                        guard let self, self.liveProbeActive, self.liveProbeStage == "capturing" else { return }
                        self.log("Live test sample +\(step * 5)s: \(self.liveProbeBytes) bytes received before stop.")
                        do {
                            try self.liveProbeFile?.synchronize()
                            if step == 3 || step == 6, let folder = self.liveProbeFolder {
                                let data = try Data(contentsOf: folder.appendingPathComponent("before-stop.bin"))
                                try data.write(to: folder.appendingPathComponent("snapshot-\(step * 5)s.bin"), options: [.atomic, .completeFileProtection])
                                self.log("Live test: saved +\(step * 5)s snapshot while recording remains active.")
                            }
                            if step < 9 { try self.sendApplication(RecorderLiveProtocol.stateRequest) }
                        } catch { self.log("Live test: snapshot/state query failed; stopping."); self.stopLiveProbe(); return }
                    }
                    self?.stopLiveProbe()
                }
                return
            }
            if packet.prefix(3) == Data([1, 23, 0]) {
                let bytes = Array(packet)
                guard bytes.count >= 8 else { throw RecorderTransferError.malformed }
                let session = RecorderTransfer.read32(bytes, 3)
                guard liveProbeSession == session || liveProbeStage == "stopping" && liveProbeSession == nil else { return }
                liveProbeOwnedRecording = false
                liveProbeStopConfirmed = true
                log("Live test: record-stop response received; session=\(session), reason=\(bytes[7]).")
                finishLiveProbe(message: "Test recording stopped. \(liveProbeBytes) bytes captured before stop; decoding verification required.")
                return
            }
            guard liveProbeStage == "capturing", liveProbeStream != nil else { return }
            switch try liveProbeStream!.receive(packet) {
            case .ignored: break
            case .accepted:
                log("Live test: active-session transfer accepted while recording.")
                liveProbeStatus = "Recording test · waiting for live bytes…"
            case .refused(let status):
                log("Live test: transfer refused while recording, status=\(status).")
                stopLiveProbe()
            case .chunk(let chunk):
                guard let liveProbeFile else { throw RecorderTransferError.storage }
                try liveProbeFile.write(contentsOf: chunk)
                if liveProbeBytes == 0 {
                    let elapsed = liveProbeStarted.map { ProcessInfo.processInfo.systemUptime - $0 } ?? 0
                    log(String(format: "Live test: first bytes received %.2fs after recording start, before stop.", elapsed))
                }
                liveProbeBytes += chunk.count
                liveProbeStatus = "Recording test · \(liveProbeBytes) bytes received before stop"
            case .ended(let code):
                log("Live test: transfer ended before record-stop; code=\(code.map(String.init) ?? "tail"), bytes=\(liveProbeBytes). No automatic polling restart.")
                liveProbeStatus = "Recording continues; transfer ended after \(liveProbeBytes) bytes."
            }
        } catch {
            log("Live test error: " + transferErrorMessage(error))
            if liveProbeOwnedRecording || liveProbeStage == "starting" { stopLiveProbe() }
            else { finishLiveProbe(message: transferErrorMessage(error)) }
        }
    }

    private func finishLiveProbe(message: String) {
        deadline?.cancel()
        liveProbeTimer?.cancel()
        try? liveProbeFile?.synchronize()
        try? liveProbeFile?.close()
        liveProbeFile = nil
        liveProbeActive = false
        liveProbeStage = "finished"
        liveProbeStatus = message
        log("Live test: " + message)
        if let folder = liveProbeFolder {
            let result: [String: Any] = ["status": message, "bytesBeforeStop": liveProbeBytes,
                                         "stopConfirmed": liveProbeStopConfirmed,
                                         "session": liveProbeSession.map { Int64($0) } ?? 0]
            if let data = try? JSONSerialization.data(withJSONObject: result, options: .prettyPrinted) {
                try? data.write(to: folder.appendingPathComponent("result.json"), options: [.atomic, .completeFileProtection])
            }
        }
        if let message = liveProbeAfterStopDisconnect {
            liveProbeAfterStopDisconnect = nil
            disconnect(message: message)
        }
    }

    func refreshRecordings() {
        guard phase == .authenticated, !transferBusy else { return }
        do {
            let now = UInt32(clamping: Int64(Date().timeIntervalSince1970))
            let timestamp = max(now, lastListTimestamp &+ 1)
            lastListTimestamp = timestamp
            listAssembler = .init(timestamp: timestamp)
            refreshingRecordings = true
            recordingStatus = "Reading recorder library…"
            log("Recording list requested.")
            try sendApplication(RecorderTransfer.listRequest(timestamp: timestamp))
            setDeadline(seconds: 20) { [weak self] in self?.failTransfer(RecorderTransferError.interrupted) }
        } catch { failTransfer(error) }
    }

    func downloadRecording(_ recording: RecorderRecording) {
        guard phase == .authenticated, !transferBusy, recordings.contains(recording) else { return }
        do {
            download = try .init(recording: recording)
            let url = try RecorderAudioStore.directory().appendingPathComponent(UUID().uuidString + ".partial")
            downloadURL = url
            guard FileManager.default.createFile(atPath: url.path, contents: nil, attributes: [.protectionKey: FileProtectionType.complete]) else { throw RecorderTransferError.storage }
            downloadFile = try FileHandle(forWritingTo: url)
            downloadingID = recording.id
            downloadProgress = 0
            progressPercent = -1
            downloadStartedAt = ProcessInfo.processInfo.systemUptime
            recordingStatus = "Starting download…"
            log("Download requested: session=\(recording.id), bytes=\(recording.size).")
            try sendApplication(RecorderTransfer.downloadRequest(recording))
            setDeadline(seconds: 20) { [weak self] in self?.failTransfer(RecorderTransferError.interrupted) }
        } catch { failTransfer(error) }
    }

    func cancelDownload() {
        guard downloadingID != nil || refreshingRecordings else { return }
        recordingStatus = "Transfer cancelled. Reconnect to retry."
        log(recordingStatus)
        // Disconnect cancels the remote transfer without invoking any delete or
        // ambiguous sync-stop command. The incomplete local file is removed.
        disconnect(message: recordingStatus)
    }

    private func sendApplication(_ packet: Data) throws {
        guard let authentication, phase == .authenticated else { throw RecorderAuthError.unexpectedPacket }
        try enqueue([authentication.encryptApplication(packet)])
    }

    private func handleApplicationPacket(_ packet: Data) {
        if liveProbeActive { handleLiveProbePacket(packet); return }
        do {
            if refreshingRecordings, packet.prefix(3) == Data([1, 26, 0]) {
                if let result = try listAssembler?.receive(packet) {
                    deadline?.cancel()
                    refreshingRecordings = false
                    listAssembler = nil
                    recordings = result.sorted { $0.id > $1.id }
                    recordingStatus = "\(result.count) recording(s) on your recorder."
                    log(recordingStatus)
                    #if DEBUG
                    if transferSmokeTest, !smokeTestDownloaded {
                        smokeTestDownloaded = true
                        if let small = recordings.filter({ $0.supportedSize && $0.size <= 8 * 1024 * 1024 }).min(by: { $0.size < $1.size }) {
                            downloadRecording(small)
                        } else { log("Transfer check: no eligible recording of 8 MB or less.") }
                    }
                    #endif
                }
                return
            }
            guard download != nil else { return }
            if let started = downloadStartedAt, ProcessInfo.processInfo.systemUptime - started > 1800 { throw RecorderTransferError.interrupted }
            switch try download!.receive(packet) {
            case .ignored: return
            case .started:
                recordingStatus = "Downloading from recorder…"
                log("Recorder accepted download.")
            case .chunk(let data):
                guard let downloadFile, let download else { throw RecorderTransferError.storage }
                try downloadFile.write(contentsOf: data)
                let progress = Double(download.received) / Double(download.recording.size)
                let percent = Int(progress * 100)
                if percent != progressPercent {
                    progressPercent = percent
                    downloadProgress = progress
                    recordingStatus = "Downloading… \(percent)%"
                    if percent % 10 == 0 { log(recordingStatus) }
                }
            case .finished:
                try finishDownload()
                return
            }
            setDeadline(seconds: 20) { [weak self] in self?.failTransfer(RecorderTransferError.interrupted) }
        } catch { failTransfer(error) }
    }

    private func finishDownload() throws {
        guard let download, let url = downloadURL, let credentials = try RecorderCredentialStore.load(),
              credentials.serial == selected?.advertisement?.serial else { throw RecorderTransferError.storage }
        try downloadFile?.synchronize()
        try downloadFile?.close()
        downloadFile = nil
        downloadURL = nil
        self.download = nil
        downloadStartedAt = nil
        downloadingID = nil
        downloadProgress = 1
        savingAudio = true
        deadline?.cancel()
        recordingStatus = "Decrypting and verifying audio locally…"
        log("Complete encrypted file received: \(download.received) bytes. Decrypting locally.")
        let sessionID = download.recording.id
        let sourceRecorderID = credentials.serial
        let recordedAt = download.recording.date
        let privateKeyPEM = credentials.privateKeyPEM
        Task { [weak self] in
            defer { try? FileManager.default.removeItem(at: url) }
            do {
                let audio = try await Task.detached(priority: .userInitiated) {
                    try RecorderAudioStore.saveDownloaded(url, sessionID: sessionID, privateKeyPEM: privateKeyPEM,
                                                         sourceRecorderID: sourceRecorderID, recordedAt: recordedAt)
                }.value
                guard let self else { return }
                self.savedAudio = RecorderAudioStore.saved()
                self.savingAudio = false
                self.recordingStatus = "Audio decrypted and saved on this iPhone."
                self.log("Local Ogg integrity verified: \(audio.size) bytes. Recorder original retained.")
            } catch {
                guard let self else { return }
                self.savingAudio = false
                self.recordingStatus = self.transferErrorMessage(error)
                self.log(self.recordingStatus)
            }
        }
    }

    private func transferErrorMessage(_ error: Error) -> String {
        (error as? RecorderTransferError)?.errorDescription ?? (error as? RecorderAuthError)?.errorDescription ?? "Recording transfer or local storage failed."
    }

    private func failTransfer(_ error: Error) {
        recordingStatus = transferErrorMessage(error)
        log(recordingStatus)
        disconnect(message: recordingStatus)
    }

    private func abandonPartialTransfer() {
        if download != nil || refreshingRecordings {
            log("Connection ended with an unfinished transfer; partial local data removed.")
            if !recordingStatus.contains("failed") { recordingStatus = "Transfer ended before completion. Reconnect to retry." }
        }
        try? downloadFile?.close()
        downloadFile = nil
        if let downloadURL { try? FileManager.default.removeItem(at: downloadURL) }
        downloadURL = nil
        download = nil
        downloadStartedAt = nil
        downloadingID = nil
        refreshingRecordings = false
        listAssembler = nil
    }

    private func scheduleDiagnosticsWrite() {
        diagnosticsWrite?.cancel()
        diagnosticsWrite = Task { [weak self] in
            do { try await Task.sleep(nanoseconds: 200_000_000) } catch { return }
            guard let self else { return }
            do {
                let folder = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                try Data(self.diagnosticReport.utf8).write(to: folder.appendingPathComponent("RecorderDiagnostics.txt"), options: [.atomic, .completeFileProtection])
            } catch { /* Diagnostics must never interrupt a recording transfer. */ }
        }
    }

    private func setDeadline(seconds: UInt64, action: @escaping @MainActor () -> Void) {
        deadline?.cancel()
        deadline = Task {
            do { try await Task.sleep(nanoseconds: seconds * 1_000_000_000) }
            catch { return }
            action()
        }
    }

    private func log(_ event: String) {
        events.append("\(Date().formatted(date: .omitted, time: .standard)) \(event)")
        if events.count > 80 { events.removeFirst(events.count - 80) }
        scheduleDiagnosticsWrite()
    }

    var diagnosticReport: String {
        var lines = ["Sarvathra BLE diagnostics v4", "Generated: \(Date().ISO8601Format())", bluetoothStatus, phase.title, detail,
                     "Authentication: \(authenticationStatus)", "Audio transfer: \(recordingStatus)"]
        lines += ["Notification state (last observed): \(notificationStatus)",
                  "Recorder files listed: \(recordings.count)", "Local Ogg files: \(savedAudio.count)",
                  "Live probe: \(liveProbeStatus)", "Live bytes received before stop: \(liveProbeBytes)",
                  "Live capture folder: \(liveProbeFolder?.lastPathComponent ?? "none")"]
        lines += deviceInformation.keys.sorted().map { "\($0): \(deviceInformation[$0] ?? "")" }
        if let selected {
            lines += ["Selected name: \(selected.name)", "iOS peripheral ID: \(selected.id)",
                      "Advertised services: \(selected.services.joined(separator: ", "))"]
            if let ad = selected.advertisement {
                lines += ["Decoded serial: \(ad.serial)", "Protocol version: \(ad.protocolVersion)",
                          "Project: \(ad.project)", String(format: "Company ID: 0x%04X", ad.companyID)]
            }
            if let manufacturer = selected.manufacturerData {
                lines.append("Manufacturer advertisement: " + manufacturer.map { String(format: "%02X", $0) }.joined())
            }
        }
        lines += serviceSummary + ["Events:"] + events
        return lines.joined(separator: "\n")
    }
}
