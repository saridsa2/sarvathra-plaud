import ExpoModulesCore
import Combine
import UIKit

public final class SarvathraRecorderModule: Module {
    private var recorder: RecorderBluetooth?
    private var changes: AnyCancellable?

    @MainActor private func controller() -> RecorderBluetooth {
        if let recorder { return recorder }
        let value = RecorderBluetooth()
        recorder = value
        changes = value.objectWillChange.throttle(for: .milliseconds(150), scheduler: RunLoop.main, latest: true).sink { [weak self] _ in
            // @Published emits before the change; publish the settled snapshot on the main queue.
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.sendEvent("onState", self.snapshot())
            }
        }
        return value
    }

    @MainActor private func snapshot() -> [String: Any] {
        let r = controller()
        #if targetEnvironment(simulator)
        let simulator = true
        #else
        let simulator = false
        #endif
        return [
            "simulator": simulator,
            "phase": String(describing: r.phase), "status": r.phase.title,
            "detail": r.detail, "bluetoothStatus": r.bluetoothStatus,
            "authentication": r.authenticationStatus, "credentials": r.credentialStatus,
            "canScan": r.canScan, "canDisconnect": r.canDisconnect,
            "transferBusy": r.transferBusy,
            "selectedName": r.selected?.name ?? "",
            "selectedID": r.selected?.id.uuidString as Any? ?? NSNull(),
            "battery": r.battery as Any? ?? NSNull(),
            "devices": r.devices.filter(\.isCandidate).map { ["id": $0.id.uuidString, "name": $0.name, "rssi": $0.rssi ?? 0] as [String: Any] },
            "recordings": r.recordings.map { recording -> [String: Any] in
                var item: [String: Any] = ["id": recording.id, "size": recording.size, "date": recording.date.ISO8601Format(), "supported": recording.supportedSize]
                if let source = r.selected?.advertisement?.serial,
                   let imported = r.savedAudio.first(where: {
                       $0.provenance?.sourceRecorderID == source && $0.provenance?.sourceRecordingID == recording.id && $0.provenance?.sourceSize == recording.size
                   }) { item["importedID"] = imported.id }
                return item
            },
            "savedAudio": r.savedAudio.map { audio -> [String: Any] in
                var item: [String: Any] = ["id": audio.id, "uri": audio.url.absoluteString, "size": audio.size]
                if let provenance = audio.provenance {
                    item["recordedAt"] = provenance.recordedAt.ISO8601Format()
                    item["importedAt"] = provenance.importedAt.ISO8601Format()
                    item["recordedAtSource"] = "recorder-file-id"
                    item["sourceRecorderID"] = provenance.sourceRecorderID
                    item["sourceRecordingID"] = provenance.sourceRecordingID
                    item["sourceSize"] = provenance.sourceSize
                }
                return item
            },
            "recordingStatus": r.recordingStatus, "refreshing": r.refreshingRecordings,
            "downloadingID": r.downloadingID as Any? ?? NSNull(), "downloadProgress": r.downloadProgress,
            "savingAudio": r.savingAudio,
            "liveActive": r.liveProbeActive, "liveBytes": r.liveProbeBytes, "liveStatus": r.liveProbeStatus
        ]
    }

    public func definition() -> ModuleDefinition {
        Name("SarvathraRecorder")
        Events("onState")
        AsyncFunction("retrySkillDispatch") { () async throws in
            try await RecordingProcessing.shared.retrySkillDispatch()
        }
        AsyncFunction("workflowRequest") { (path: String, method: String, body: String) async throws -> String in
            try await RecordingProcessing.shared.workflowRequest(path: path, method: method, body: body)
        }
        AsyncFunction("copyChatAnswer") { (text: String) async in
            await MainActor.run { UIPasteboard.general.string = text }
        }
        AsyncFunction("enableAskNotifications") { () async -> String in await AskNotifications.shared.enable() }
        AsyncFunction("syncAskNotifications") { () async -> [String: Any] in
            await AskNotifications.shared.sync()
            return await AskNotifications.shared.snapshot()
        }
        AsyncFunction("consumeSkillNotification") { () async -> String? in await AskNotifications.shared.consumeSkillTap() }
        AsyncFunction("consumeAgentNotification") { () async -> Bool in await AskNotifications.shared.consumeAgentTap() }
        AsyncFunction("consumeAskNotification") { () async -> Bool in await AskNotifications.shared.consumeTap() }
        AsyncFunction("startNewLibraryChat") { () async throws -> [String: Any] in
            try await RecordingProcessing.shared.startNewLibraryChat()
        }
        AsyncFunction("beginLibraryChat") { (question: String, selectionJSON: String) async throws -> [String: Any] in
            try await RecordingProcessing.shared.beginLibraryChat(question: question, selectionJSON: selectionJSON)
        }
        AsyncFunction("refreshLibraryChat") { () async throws -> [String: Any] in try await RecordingProcessing.shared.refreshLibraryChat() }
        AsyncFunction("getLibraryChat") { () async throws -> [[String: Any]] in try await RecordingProcessing.shared.chatHistory(id: "library") }
        AsyncFunction("askLibrary") { (question: String, selectionJSON: String) async throws -> [[String: Any]] in try await RecordingProcessing.shared.askLibrary(question: question, selectionJSON: selectionJSON) }
        AsyncFunction("getProcessingState") { () async throws -> [String: Any] in try await RecordingProcessing.shared.state() }
        AsyncFunction("processRecording") { (id: String, language: String?) async throws in try await RecordingProcessing.shared.process(id: id, language: language) }
        AsyncFunction("importProcessingConfiguration") { (uri: String) async throws in try await RecordingProcessing.shared.install(uri) }
        AsyncFunction("syncKnowledge") { (id: String, title: String?, tags: [String]?) async throws in try await RecordingProcessing.shared.syncKnowledge(id: id, title: title, tags: tags) }
        AsyncFunction("preparePlayback") { (id: String) async throws -> [String: Any] in
            try await RecorderPlayback.shared.prepare(id: id)
        }
        AsyncFunction("getState") { () -> [String: Any] in
            return MainActor.assumeIsolated { self.snapshot() }
        }.runOnQueue(.main)
        AsyncFunction("scan") { MainActor.assumeIsolated { self.controller().startScan() } }.runOnQueue(.main)
        AsyncFunction("stopScan") { MainActor.assumeIsolated { self.controller().stopScan() } }.runOnQueue(.main)
        AsyncFunction("connect") { (id: String) in
            try MainActor.assumeIsolated {
                let r = self.controller()
                guard let d = r.devices.first(where: { $0.id.uuidString == id }) else {
                    throw NSError(domain: "Sarvathra", code: 1, userInfo: [NSLocalizedDescriptionKey: "Recorder is no longer nearby. Scan again."])
                }
                r.connect(d)
            }
        }.runOnQueue(.main)
        AsyncFunction("disconnect") { MainActor.assumeIsolated { self.controller().disconnect() } }.runOnQueue(.main)
        AsyncFunction("refreshRecordings") { MainActor.assumeIsolated { self.controller().refreshRecordings() } }.runOnQueue(.main)
        AsyncFunction("download") { (id: UInt32) in
            try MainActor.assumeIsolated {
                let r = self.controller()
                guard let item = r.recordings.first(where: { $0.id == id }) else {
                    throw NSError(domain: "Sarvathra", code: 2, userInfo: [NSLocalizedDescriptionKey: "Refresh the recorder library and try again."])
                }
                r.downloadRecording(item)
            }
        }.runOnQueue(.main)
        AsyncFunction("cancelDownload") { MainActor.assumeIsolated { self.controller().cancelDownload() } }.runOnQueue(.main)
        AsyncFunction("startLive") { MainActor.assumeIsolated { self.controller().startLiveProbe() } }.runOnQueue(.main)
        AsyncFunction("stopLive") { MainActor.assumeIsolated { self.controller().stopLiveProbe() } }.runOnQueue(.main)
        AsyncFunction("importCredentials") { (uri: String) in
            try MainActor.assumeIsolated {
                guard let url = URL(string: uri), url.isFileURL else {
                    throw NSError(domain: "Sarvathra", code: 3, userInfo: [NSLocalizedDescriptionKey: "Select a local credential file."])
                }
                try self.controller().importCredentials(from: url)
            }
        }.runOnQueue(.main)
        AsyncFunction("diagnostics") { () -> String in MainActor.assumeIsolated { self.controller().diagnosticReport } }.runOnQueue(.main)
        OnAppEntersBackground {
            DispatchQueue.main.async { self.recorder?.enteredBackground() }
        }
        OnDestroy {
            DispatchQueue.main.async {
                self.recorder?.disconnect()
                self.changes?.cancel()
                self.changes = nil
            }
        }
    }
}
