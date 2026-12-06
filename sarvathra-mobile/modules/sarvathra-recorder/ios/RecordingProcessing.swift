import AVFoundation
import CryptoKit
import Foundation
import Security

// Decode old knowledge objects as an enabled flag; never retain their LAN credentials.
struct KnowledgeConnection: Codable {}
struct ProcessingConfiguration: Codable {
    let version: Int
    let clientToken: String
    let knowledge: KnowledgeConnection?

    static let origin = "https://sarvathra-edge.s-satya-suman-f4c.workers.dev"
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "dev.sarvathra.processing",
         kSecAttrAccount as String: "private-installation", kSecAttrSynchronizable as String: false]
    }
    static func load() throws -> Self? {
        var q = query; q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw ProcessingError.message("Unlock the phone to access processing credentials.") }
        return try JSONDecoder().decode(Self.self, from: data)
    }
    static func install(_ url: URL) throws {
        guard url.isFileURL else { throw ProcessingError.message("Select a local processing configuration.") }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let data = try Data(contentsOf: url)
        guard data.count <= 16384 else { throw ProcessingError.message("Invalid processing configuration.") }
        let value = try JSONDecoder().decode(Self.self, from: data)
        guard value.version == 1, (32...256).contains(value.clientToken.utf8.count) else { throw ProcessingError.message("Invalid processing configuration.") }
        // Legacy knowledge fields are read only as an enabled flag. All traffic uses
        // the fixed Cloudflare origin and client credential, including existing installs.
        let values: [String: Any] = [kSecValueData as String: try JSONEncoder().encode(value), kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil) }
        guard status == errSecSuccess else { throw ProcessingError.message("Could not save the processing configuration securely.") }
    }
}

enum ProcessingError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let text) = self { return text }; return nil }
}
struct ProcessedSegment: Codable {
    let start: Double
    let end: Double
    let text: String
}
struct TranscriptionChunk: Codable {
    let text: String
    let language: String
    let segments: [ProcessedSegment]
}
struct RecordingSuggestions: Codable {
    struct Mention: Codable { let kind: String; let name: String; let evidence: String }
    struct Decision: Codable { let text: String; let evidence: String }
    let titles: [String]
    let tags: [String]
    let category: String
    let summary: String
    let excerpts: Bool
    let entities: [Mention]?
    let decisions: [Decision]?
}
struct RecordingJob: Codable {
    var id: String
    var sessionID = UUID().uuidString.lowercased()
    var phase = "preparing"
    var message = "Preparing audio…"
    var language: String?
    var duration = 0.0
    var chunkCount = 0
    var chunks: [TranscriptionChunk] = []
    var metadata: RecordingSuggestions?
    // Optional fields preserve old recordings without automatically backfilling them.
    var pendingSkillEvent: Data?
    var skillDispatchStatus: String?
    var skillDispatchError: String?
    var graphSynced = false
    var graphMessage = "Waiting for transcription"
    var graphTitle: String?
    var graphTags: [String]?
    var segments: [ProcessedSegment] { chunks.flatMap(\.segments) }
    var text: String { chunks.map(\.text).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines) }
}

/// URLSession redirects are disabled: no credentials may follow an upstream
/// redirect. All processing is authenticated through the fixed Cloudflare origin.
final class ProcessingTransport: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func send(_ url: URL, token: String, data: Data, type: String, timeout: TimeInterval = 350, method: String = "POST") async throws -> Data {
        guard url.scheme == "https", url.host == URL(string: ProcessingConfiguration.origin)?.host,
              url.port == nil, url.user == nil, url.password == nil else {
            throw ProcessingError.message("Processing must use Cloudflare.")
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeout; config.timeoutIntervalForResource = timeout
        let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url); request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(type, forHTTPHeaderField: "Content-Type")
        let result: Data
        let response: URLResponse
        if method == "GET" { (result, response) = try await session.data(for: request) }
        else { (result, response) = try await session.upload(for: request, from: data) }
        if method == "GET", url.path.hasPrefix("/v1/ask/jobs/"), (response as? HTTPURLResponse)?.statusCode == 404 {
            return Data("{\"phase\":\"failed\",\"error\":\"This question has expired. Please ask again.\"}".utf8)
        }
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            if url.path == "/v1/categories" || url.path.hasPrefix("/v1/skills") || url.path.hasPrefix("/v1/workflows") || url.path.hasPrefix("/v1/integrations"),
               let object = try? JSONSerialization.jsonObject(with: result) as? [String: Any],
               let message = object["error"] as? String, message.count <= 250 {
                throw ProcessingError.message(message)
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            throw ProcessingError.message(status == 401 ? "Processing access needs to be configured again." : "Processing failed (\(status)). Retry to resume from the last saved part.")
        }
        return result
    }
}

struct LibraryChatSelection: Codable {
    struct Passage: Codable { let recordingID: String; let segmentID: Int; let title: String }
    let passages: [Passage]
    let excerpts: Bool
    let totalRecords: Int
}
struct RecordingChatSource: Codable {
    let recording_id: String
    let title: String
    let segment_id: Int
    let start: Double
    let quote: String
}
struct RecordingChatAnswer: Codable {
    let request_id: String
    let answer: String
    let sources: [RecordingChatSource]
}
struct RecordingChatTurn: Codable {
    let id: String
    let question: String
    let answer: String
    let sources: [RecordingChatSource]
}

struct PendingLibraryChat: Codable {
    var requestID: String
    var question: String
    var payload: Data
    var selection: LibraryChatSelection
    var originals: [ProcessedSegment]
    var accepted = false
    var error: String?
}
struct RemoteLibraryChat: Decodable {
    var request_id: String?
    var phase: String
    var result: RecordingChatAnswer?
    var error: String?
}

actor RecordingProcessing {
    static let shared = RecordingProcessing()
    private var jobs: [String: RecordingJob] = [:]
    private var loaded = false
    private var activeID: String?
    private var syncing = Set<String>()
    private var chatting = Set<String>()
    private var refreshingChat = false
    private var dispatchingSkills = false
    private var nextSkillDispatch = Date.distantPast

    private func directory() throws -> URL {
        var root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("RecordingTranscripts-v1", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        var resources = URLResourceValues(); resources.isExcludedFromBackup = true
        try root.setResourceValues(resources)
        return root
    }
    private func load() throws {
        guard !loaded else { return }
        #if DEBUG
        let bootstrap = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("processing-setup.json")
        if FileManager.default.fileExists(atPath: bootstrap.path) {
            try ProcessingConfiguration.install(bootstrap)
            try FileManager.default.removeItem(at: bootstrap)
        }
        #endif
        for url in try FileManager.default.contentsOfDirectory(at: directory(), includingPropertiesForKeys: nil) where url.pathExtension == "json" {
            if var job = try? JSONDecoder().decode(RecordingJob.self, from: Data(contentsOf: url)) {
                if ["preparing", "transcribing", "suggesting"].contains(job.phase) { job.phase = "paused"; job.message = "Ready to resume" }
                jobs[job.id] = job
            }
        }
        loaded = true
    }
    private func save(_ job: RecordingJob) throws {
        let name = SHA256.hash(data: Data(job.id.utf8)).map { String(format: "%02x", $0) }.joined()
        let url = try directory().appendingPathComponent(name).appendingPathExtension("json")
        #if os(iOS)
        try JSONEncoder().encode(job).write(to: url, options: [.atomic, .completeFileProtection])
        #else
        try JSONEncoder().encode(job).write(to: url, options: .atomic)
        #endif
        jobs[job.id] = job
    }
    private func chatURL(_ id: String) throws -> URL {
        let folder = try directory().appendingPathComponent("Chats", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var key = id
        let pointer = folder.appendingPathComponent("active-library-chat")
        if ["library", "library-pending-v2"].contains(id), FileManager.default.fileExists(atPath: pointer.path) {
            let session = try String(contentsOf: pointer, encoding: .utf8)
            guard UUID(uuidString: session) != nil else { throw ProcessingError.message("Could not read the active chat.") }
            key = "\(id):\(session)"
        }
        let name = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
        return folder.appendingPathComponent(name).appendingPathExtension("json")
    }
    private func chatTurns(_ id: String) throws -> [RecordingChatTurn] {
        let url = try chatURL(id)
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        return try JSONDecoder().decode([RecordingChatTurn].self, from: Data(contentsOf: url))
    }
    func chatHistory(id: String) throws -> [[String: Any]] {
        try load()
        return try JSONSerialization.jsonObject(with: JSONEncoder().encode(chatTurns(id))) as! [[String: Any]]
    }
    /// Narrow authenticated bridge. Provider tokens and arbitrary URLs never cross into JS.
    func workflowRequest(path: String, method: String, body: String) async throws -> String {
        guard ["GET", "POST"].contains(method), body.utf8.count <= 65536,
              let parsed = URLComponents(string: path), parsed.scheme == nil, parsed.host == nil,
              path == "/v1/categories" || path.hasPrefix("/v1/skills") || path.hasPrefix("/v1/workflows") || path.hasPrefix("/v1/integrations") else {
            throw ProcessingError.message("Unsupported workflow request.")
        }
        let allowed = #"^/v1/(categories|skills(/runs(/[0-9a-f-]+(/(retry|cancel))?)?|/[0-9a-f-]+/(archive|restore))?|workflows(/runs(/[0-9a-f-]+(/(approve|retry|cancel))?)?|/[0-9a-f-]+/(archive|restore))?|integrations(/[a-z][a-z0-9-]{0,50}/(connect|disconnect|pages|resources))?)$"#
        guard parsed.path.range(of: allowed, options: .regularExpression) != nil,
              let url = URL(string: ProcessingConfiguration.origin + path), url.host == URL(string: ProcessingConfiguration.origin)!.host,
              let config = try ProcessingConfiguration.load() else { throw ProcessingError.message("Processing access needs to be configured again.") }
        var payload = body.isEmpty ? Data("{}".utf8) : Data(body.utf8)
        if parsed.path == "/v1/workflows/runs", method == "POST" {
            try load()
            guard var value = try JSONSerialization.jsonObject(with: payload) as? [String: Any],
                  let selection = value.removeValue(forKey: "selection") as? [String: Any],
                  let recordingID = selection["recordingID"] as? String,
                  let title = selection["title"] as? String, !title.isEmpty, title.count <= 80,
                  let ids = selection["segmentIDs"] as? [Int], !ids.isEmpty, ids.count <= 120,
                  Set(ids).count == ids.count, let job = jobs[recordingID], job.phase == "complete",
                  ids.allSatisfy({ job.segments.indices.contains($0) }) else { throw ProcessingError.message("Choose a completed transcript.") }
            let segments: [[String: Any]] = ids.map { index in
                let segment = job.segments[index]
                return ["id": index, "start": segment.start, "text": segment.text, "recording_id": recordingID, "title": title]
            }
            var input: [String: Any] = ["recordingID": recordingID, "title": title, "duration": job.duration, "segments": segments, "excerpts": ids.count < job.segments.count]
            if let date = selection["startedAt"] as? String { input["startedAt"] = date }
            value["input"] = input
            value["deviceID"] = await AskNotifications.shared.deviceID
            payload = try JSONSerialization.data(withJSONObject: value)
        }
        let result = try await ProcessingTransport().send(url, token: config.clientToken, data: payload, type: "application/json", timeout: 30, method: method)
        guard let text = String(data: result, encoding: .utf8) else { throw ProcessingError.message("Invalid workflow response.") }
        return text
    }

    func startNewLibraryChat() throws -> [String: Any] {
        try load()
        let pending = try pendingChat()
        guard !refreshingChat, !chatting.contains("library"), pending == nil || pending?.error != nil else {
            throw ProcessingError.message("Wait for the current answer.")
        }
        // A single atomic pointer switches turns and pending state together. Old files remain intact.
        let pointer = try chatURL("library").deletingLastPathComponent().appendingPathComponent("active-library-chat")
        try Data(UUID().uuidString.utf8).write(to: pointer, options: [.atomic, .completeFileProtection])
        return try chatSnapshot(nil)
    }

    func beginLibraryChat(question: String, selectionJSON: String) async throws -> [String: Any] {
        try load()
        let id = "library"
        let question = question.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !question.isEmpty, question.count <= 2000 else { throw ProcessingError.message("Enter a question under 2,001 characters.") }
        let previous = try pendingChat()
        guard !refreshingChat, !chatting.contains(id), previous == nil || previous?.error != nil else { throw ProcessingError.message("Wait for the current answer.") }
        guard try ProcessingConfiguration.load() != nil else { throw ProcessingError.message("Processing access needs to be configured again.") }
        guard selectionJSON.utf8.count <= 65536 else { throw ProcessingError.message("Too much context for this question.") }
        let selection = try JSONDecoder().decode(LibraryChatSelection.self, from: Data(selectionJSON.utf8))
        guard !selection.passages.isEmpty, selection.passages.count <= 120, selection.totalRecords > 0 else { throw ProcessingError.message("Transcribe a recording before asking a question.") }
        var originals: [ProcessedSegment] = []
        var seen = Set<String>()
        var segments: [[String: Any]] = []
        var inputBytes = question.utf8.count
        for (index, passage) in selection.passages.enumerated() {
            guard let job = jobs[passage.recordingID], job.phase == "complete", job.segments.indices.contains(passage.segmentID),
                  !passage.title.isEmpty, passage.title.count <= 80,
                  seen.insert("\(passage.recordingID):\(passage.segmentID)").inserted else { throw ProcessingError.message("Recording context changed. Try again.") }
            let segment = job.segments[passage.segmentID]
            originals.append(segment)
            segments.append(["id": index, "start": segment.start, "text": segment.text,
                "recording_id": passage.recordingID, "title": passage.title])
            inputBytes += segment.text.utf8.count + passage.title.utf8.count
        }
        guard inputBytes <= 12000 else { throw ProcessingError.message("Try a shorter question.") }
        let turns = try chatTurns(id)
        var history = Array(turns.suffix(4))
        while inputBytes + history.reduce(0, { $0 + $1.question.utf8.count + $1.answer.utf8.count }) > 12000 { history.removeFirst() }
        let requestID = UUID().uuidString.lowercased()
        let payload: [String: Any] = ["request_id": requestID, "question": question, "segments": segments,
            "excerpts": selection.excerpts, "total_recordings": selection.totalRecords,
            "history": history.flatMap { [["role": "user", "content": $0.question], ["role": "assistant", "content": $0.answer]] }]
        let data = try JSONSerialization.data(withJSONObject: payload)
        guard data.count <= 65536 else { throw ProcessingError.message("This recording exceeds the current chat limit.") }
        chatting.insert(id)
        defer { chatting.remove(id) }
        let deviceID = await AskNotifications.shared.deviceID
        var enriched = payload
        enriched["device_id"] = deviceID
        let pending = PendingLibraryChat(requestID: requestID, question: question,
            payload: try JSONSerialization.data(withJSONObject: enriched), selection: selection, originals: originals)
        try savePending(pending)
        return try await refreshLibraryChat()
    }

    private func pendingURL() throws -> URL { try chatURL("library-pending-v2") }
    private func pendingChat() throws -> PendingLibraryChat? {
        let url = try pendingURL()
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try JSONDecoder().decode(PendingLibraryChat.self, from: Data(contentsOf: url))
    }
    private func savePending(_ value: PendingLibraryChat) throws {
        try JSONEncoder().encode(value).write(to: pendingURL(), options: [.atomic, .completeFileProtection])
    }
    private func chatSnapshot(_ pending: PendingLibraryChat?, offline: Bool = false) throws -> [String: Any] {
        ["turns": try chatHistory(id: "library"), "pendingQuestion": pending?.error == nil ? (pending?.question as Any? ?? NSNull()) : NSNull(),
         "failedQuestion": pending?.error != nil ? pending!.question as Any : NSNull(),
         "accepted": pending?.accepted ?? false, "error": pending?.error as Any? ?? NSNull(), "offline": offline]
    }
    func refreshLibraryChat() async throws -> [String: Any] {
        try load()
        guard var pending = try pendingChat() else { return try chatSnapshot(nil) }
        if try chatTurns("library").contains(where: { $0.id == pending.requestID }) {
            try FileManager.default.removeItem(at: pendingURL())
            return try chatSnapshot(nil)
        }
        if pending.error != nil || refreshingChat { return try chatSnapshot(pending) }
        guard let config = try ProcessingConfiguration.load() else { throw ProcessingError.message("Processing access needs to be configured again.") }
        refreshingChat = true
        defer { refreshingChat = false }
        let endpoint = pending.accepted ? "/v1/ask/jobs/" + pending.requestID : "/v1/ask/jobs"
        let result: Data
        do {
            result = try await ProcessingTransport().send(URL(string: ProcessingConfiguration.origin + endpoint)!, token: config.clientToken,
                data: pending.payload, type: "application/json", timeout: 25, method: pending.accepted ? "GET" : "POST")
        } catch {
            // A lost acknowledgement is reconciled with the SAME request ID.
            return try chatSnapshot(pending, offline: true)
        }
        let remote = try JSONDecoder().decode(RemoteLibraryChat.self, from: result)
        guard remote.request_id == pending.requestID || remote.phase == "failed" && remote.request_id == nil else {
            throw ProcessingError.message("The answer could not be verified.")
        }
        pending.accepted = true
        if remote.phase == "failed" { pending.error = remote.error ?? "Could not answer. Try again." }
        else if remote.phase == "complete", let answer = remote.result {
            do {
                guard answer.request_id == pending.requestID, !answer.answer.isEmpty, answer.answer.count <= 4000, answer.sources.count <= 6 else {
                    throw ProcessingError.message("The answer could not be verified. Try again.")
                }
                var mapped: [RecordingChatSource] = []
                for source in answer.sources {
                    guard pending.originals.indices.contains(source.segment_id), source.start.isFinite,
                          pending.originals[source.segment_id].start == source.start, !source.quote.isEmpty,
                          pending.selection.passages[source.segment_id].recordingID == source.recording_id,
                          pending.selection.passages[source.segment_id].title == source.title,
                          pending.originals[source.segment_id].text.contains(source.quote) else {
                        throw ProcessingError.message("The answer included an invalid source. Try again.")
                    }
                    // Model IDs index the selected context, not the original transcript.
                    mapped.append(RecordingChatSource(recording_id: source.recording_id, title: source.title,
                        segment_id: pending.selection.passages[source.segment_id].segmentID, start: source.start, quote: source.quote))
                }
                var turns = try chatTurns("library")
                if !turns.contains(where: { $0.id == pending.requestID }) {
                    turns.append(RecordingChatTurn(id: pending.requestID, question: pending.question,
                        answer: answer.sources.isEmpty ? "I couldn’t find that in your recordings." : answer.answer, sources: mapped))
                    try JSONEncoder().encode(turns).write(to: chatURL("library"), options: [.atomic, .completeFileProtection])
                }
                try FileManager.default.removeItem(at: pendingURL())
                return try chatSnapshot(nil)
            } catch { pending.error = "The answer could not be verified. Try again." }
        }
        try savePending(pending)
        return try chatSnapshot(pending)
    }
    // Legacy bridge remains for older JS bundles; current UI uses short requests.
    func askLibrary(question: String, selectionJSON: String) async throws -> [[String: Any]] {
        _ = try await beginLibraryChat(question: question, selectionJSON: selectionJSON)
        while let pending = try pendingChat(), pending.error == nil {
            try await Task.sleep(nanoseconds: 5_000_000_000)
            _ = try await refreshLibraryChat()
        }
        if let error = try pendingChat()?.error { throw ProcessingError.message(error) }
        return try chatHistory(id: "library")
    }

    /// Delivery is independent of the Agents screen. Failed delivery retains the frozen event.
    func retrySkillDispatch() async throws {
        try load()
        nextSkillDispatch = .distantPast
        await dispatchSkills()
    }
    private func dispatchSkills() async {
        guard !dispatchingSkills, Date() >= nextSkillDispatch else { return }
        dispatchingSkills = true
        nextSkillDispatch = Date().addingTimeInterval(60)
        defer { dispatchingSkills = false }
        for id in jobs.keys.sorted() {
            guard let payload = jobs[id]?.pendingSkillEvent else { continue }
            do {
                guard let config = try ProcessingConfiguration.load() else { throw ProcessingError.message("Set up processing before sending agents.") }
                let data = try await ProcessingTransport().send(URL(string: ProcessingConfiguration.origin + "/v1/skills/completions")!, token: config.clientToken, data: payload, type: "application/json", timeout: 20)
                guard let receipt = try JSONSerialization.jsonObject(with: data) as? [String: Any], receipt["accepted"] as? Bool == true else {
                    throw ProcessingError.message("Could not confirm agent submission.")
                }
                // Reload after awaiting: preserve concurrent graph/title changes to the job.
                guard var current = jobs[id] else { continue }
                current.pendingSkillEvent = nil
                current.skillDispatchStatus = "submitted"
                current.skillDispatchError = nil
                try save(current)
            } catch {
                if var current = jobs[id] {
                    current.skillDispatchStatus = "pending"
                    current.skillDispatchError = "Agents are waiting to send. Retry when connected."
                    try? save(current)
                }
            }
        }
    }

    func state() throws -> [String: Any] {
        try load()
        let configuration = try ProcessingConfiguration.load()
        if jobs.values.contains(where: { $0.pendingSkillEvent != nil }) {
            Task { await self.dispatchSkills() }
        }
        return ["configured": configuration != nil, "knowledgeConfigured": configuration?.knowledge != nil,
                "activeID": activeID as Any? ?? NSNull(),
                "jobs": try jobs.values.map { job -> [String: Any] in
                    var value = try JSONSerialization.jsonObject(with: JSONEncoder().encode(job)) as! [String: Any]
                    value.removeValue(forKey: "pendingSkillEvent")
                    value["segments"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(job.segments))
                    return value
                }]
    }
    func install(_ uri: String) throws {
        guard let url = URL(string: uri) else { throw ProcessingError.message("Choose a configuration file.") }
        try ProcessingConfiguration.install(url)
    }

    func process(id: String, language: String?) async throws {
        try load()
        guard activeID == nil else { throw ProcessingError.message("Wait for the current recording to finish.") }
        guard let config = try ProcessingConfiguration.load() else { throw ProcessingError.message("Set up cloud processing in Devices first.") }
        guard RecorderAudioStore.saved().contains(where: { $0.id == id }) else { throw RecorderPlayback.PlaybackError.missingRecording }
        var job = jobs[id] ?? RecordingJob(id: id, language: language)
        if job.phase == "complete" { return }
        activeID = id
        defer { activeID = nil }
        do {
            if job.chunkCount == 0 || job.chunks.count < job.chunkCount {
                job.phase = "preparing"; job.message = "Preparing audio…"; try save(job)
                let playback = try await RecorderPlayback.shared.prepare(id: id)
                guard let uri = playback["uri"] as? String, let input = URL(string: uri) else { throw RecorderPlayback.PlaybackError.decoding }
                let output = input.deletingPathExtension().appendingPathExtension("transcription.wav")
                if !FileManager.default.fileExists(atPath: output.path) { try Self.resample(input, to: output) }
                let file = try AVAudioFile(forReading: output, commonFormat: .pcmFormatInt16, interleaved: true)
                let frames = file.length, perChunk: Int64 = 16000 * 110
                job.duration = Double(frames) / 16000
                job.chunkCount = Int((frames + perChunk - 1) / perChunk)
                guard job.chunkCount > 0, job.duration <= 6 * 3600 else { throw ProcessingError.message("Choose a recording between 0.1 seconds and six hours.") }
                while job.chunks.count < job.chunkCount {
                    try Task.checkCancellation()
                    let index = job.chunks.count, start = Int64(index) * perChunk
                    job.phase = "transcribing"; job.message = "Transcribing \(index + 1) of \(job.chunkCount)…"; try save(job)
                    file.framePosition = start
                    let count = AVAudioFrameCount(min(perChunk, frames - start))
                    var pcm = try ProcessingPCM.read(file, frames: count)
                    if pcm.count < 3200 { pcm.append(Data(count: 3200 - pcm.count)) }
                    var url = URLComponents(string: ProcessingConfiguration.origin + "/v1/audio/transcriptions")!
                    url.queryItems = [URLQueryItem(name: "session_id", value: job.sessionID), URLQueryItem(name: "chunk_index", value: String(index)),
                        URLQueryItem(name: "start_sample", value: String(start)), URLQueryItem(name: "mode", value: "recording")]
                    if let language = job.language, language != "auto" { url.queryItems!.append(URLQueryItem(name: "language", value: language)) }
                    let response = try await ProcessingTransport().send(url.url!, token: config.clientToken, data: Self.wav(pcm), type: "audio/wav")
                    let chunk = try JSONDecoder().decode(TranscriptionChunk.self, from: response)
                    guard chunk.segments.allSatisfy({ $0.start.isFinite && $0.end.isFinite && $0.start >= Double(start) / 16000 && $0.end >= $0.start && $0.end <= job.duration + 1 }) else {
                        throw ProcessingError.message("Invalid transcript timing. Retry this part.")
                    }
                    job.chunks.append(chunk); try save(job)
                }
            }
            if !job.text.isEmpty {
                job.phase = "suggesting"; job.message = "Suggesting titles and tags…"; try save(job)
                let excerpt = Self.metadataText(job.text)
                let data = try JSONSerialization.data(withJSONObject: ["request_id": job.sessionID, "transcript": excerpt.text, "excerpts": excerpt.sampled])
                let result = try await ProcessingTransport().send(URL(string: ProcessingConfiguration.origin + "/v1/audio/metadata")!, token: config.clientToken, data: data, type: "application/json")
                job.metadata = try JSONDecoder().decode(RecordingSuggestions.self, from: result)
            }
            job.phase = "complete"; job.message = job.text.isEmpty ? "No speech detected" : "Transcript ready"
            job.graphMessage = config.knowledge == nil ? "Mac not configured" : "Waiting to sync with Mac"
            if !job.text.isEmpty, let event = SkillCompletion.make(eventID: job.sessionID, deviceID: await AskNotifications.shared.deviceID,
                                                recordingID: id, title: job.metadata?.titles.first ?? "Recording",
                                                duration: job.duration, passages: job.segments.map { (start: $0.start, text: $0.text) }) {
                job.pendingSkillEvent = try JSONEncoder().encode(event)
                job.skillDispatchStatus = "pending"
            } else { job.skillDispatchStatus = "no_speech" }
            try save(job)
            Task { await self.dispatchSkills() }
        } catch {
            let stage = job.phase
            job.phase = "failed"
            if let error = error as? ProcessingError {
                job.message = error.localizedDescription
            } else if let error = error as? URLError {
                job.message = "Could not reach processing (network \(error.code.rawValue)). Retry to resume."
            } else if error is DecodingError {
                job.message = "The processing response could not be read during \(stage). Retry to resume."
            } else {
                // Only an error code and stage: never persist URLs, credentials or response bodies.
                job.message = "Processing stopped during \(stage) (code \((error as NSError).code)). Retry to resume."
            }
            try? save(job)
        }
    }

    static func metadataText(_ text: String) -> (text: String, sampled: Bool) {
        if text.utf8.count <= 12000 { return (text, false) }
        let characters = Array(text)
        var pieces = [String]()
        for fraction in [0.0, 0.33, 0.66, 1.0] {
            let start = Int(Double(max(0, characters.count - 800)) * fraction)
            var piece = ""
            for char in characters[start...] {
                if piece.utf8.count + String(char).utf8.count > 2800 { break }
                piece.append(char)
            }
            pieces.append(piece)
        }
        return (pieces.joined(separator: "\n[Excerpt]\n"), true)
    }

    static func wav(_ pcm: Data) -> Data {
        var data = Data("RIFF".utf8)
        func u32(_ n: UInt32) { var value = n.littleEndian; withUnsafeBytes(of: &value) { data.append(contentsOf: $0) } }
        func u16(_ n: UInt16) { var value = n.littleEndian; withUnsafeBytes(of: &value) { data.append(contentsOf: $0) } }
        u32(UInt32(36 + pcm.count)); data.append(Data("WAVEfmt ".utf8)); u32(16); u16(1); u16(1)
        u32(16000); u32(32000); u16(2); u16(16); data.append(Data("data".utf8)); u32(UInt32(pcm.count)); data.append(pcm)
        return data
    }

    static func resample(_ input: URL, to output: URL) throws {
        let source = try AVAudioFile(forReading: input)
        guard let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true),
              let converter = AVAudioConverter(from: source.processingFormat, to: format),
              let target = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8192) else { throw RecorderPlayback.PlaybackError.decoding }
        converter.downmix = true
        let staging = output.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".wav")
        defer { try? FileManager.default.removeItem(at: staging) }
        var destination: AVAudioFile? = try AVAudioFile(forWriting: staging, settings: format.settings, commonFormat: .pcmFormatInt16, interleaved: true)
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: staging.path)
        #endif
        var readError: Error?
        while true {
            var error: NSError?
            let result = converter.convert(to: target, error: &error) { count, status in
                if source.framePosition >= source.length { status.pointee = .endOfStream; return nil }
                guard let buffer = AVAudioPCMBuffer(pcmFormat: source.processingFormat, frameCapacity: count) else { status.pointee = .endOfStream; return nil }
                do { try source.read(into: buffer, frameCount: count) }
                catch { readError = error; status.pointee = .endOfStream; return nil }
                status.pointee = .haveData
                return buffer
            }
            if let error { throw error }; if let readError { throw readError }
            if target.frameLength > 0 { try destination?.write(from: target) }
            if result == .endOfStream { break }
            guard result != .error, target.frameLength > 0 else { throw RecorderPlayback.PlaybackError.decoding }
        }
        destination = nil
        try FileManager.default.moveItem(at: staging, to: output)
    }

    func syncKnowledge(id: String, title: String?, tags: [String]?) async throws {
        try load()
        guard !syncing.contains(id), var job = jobs[id], job.phase == "complete",
              let config = try ProcessingConfiguration.load(), config.knowledge != nil, !job.text.isEmpty else { return }
        if let title, title != job.graphTitle { job.graphTitle = title; job.graphSynced = false }
        if let tags, tags != job.graphTags { job.graphTags = tags; job.graphSynced = false }
        if job.graphSynced { return }
        syncing.insert(id); defer { syncing.remove(id) }
        do {
            let value: [String: Any] = ["id": job.sessionID, "title": job.graphTitle ?? job.metadata?.titles.first ?? "Recording",
                "tags": job.graphTags ?? job.metadata?.tags ?? [], "summary": job.metadata?.summary ?? "",
                "segments": try JSONSerialization.jsonObject(with: JSONEncoder().encode(job.segments)),
                "entities": try JSONSerialization.jsonObject(with: JSONEncoder().encode(job.metadata?.entities ?? [])),
                "decisions": try JSONSerialization.jsonObject(with: JSONEncoder().encode(job.metadata?.decisions ?? [])),
                "source": "sarvathra://recordings/\(job.id)", "transcription_model": "Systran/faster-whisper-large-v3"]
            _ = try await ProcessingTransport().send(URL(string: ProcessingConfiguration.origin + "/v1/knowledge/recordings")!, token: config.clientToken,
                data: JSONSerialization.data(withJSONObject: value), type: "application/json", timeout: 15)
            job.graphSynced = true; job.graphMessage = "Synced to Mac"
        } catch { job.graphSynced = false; job.graphMessage = "Waiting for Mac · sync will retry" }
        try save(job)
    }
}
