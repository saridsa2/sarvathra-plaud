import Foundation

@main
struct RecorderTransferTests {
    static func main() throws {
        let folder = URL(fileURLWithPath: CommandLine.arguments[1])
        let timestamp: UInt32 = 1_700_000_000
        let recording = RecorderRecording(id: timestamp - 100, size: 600, scene: 1, attribute: 0)
        let second = RecorderRecording(id: timestamp - 50, size: 900, scene: 1, attribute: 0)
        func page(_ total: UInt8, _ index: UInt8, _ files: [RecorderRecording], stamp: UInt32 = timestamp) -> Data {
            var data = Data([1, 26, 0]) + RecorderTransfer.u32(stamp) + Data([total, 0, index, 0])
            for file in files { data += RecorderTransfer.u32(file.id) + RecorderTransfer.u32(file.size) + Data([file.scene, file.attribute]) }
            return data
        }
        var list = RecorderTransfer.ListAssembler(timestamp: timestamp)
        let stale = try list.receive(page(2, 0, [recording], stamp: timestamp - 1)); precondition(stale == nil)
        _ = try list.receive(page(2, 0, [recording]))
        _ = try list.receive(page(2, 0, [recording])) // idempotent duplicate
        let result = try list.receive(page(2, 1, [second])); precondition(result == [recording, second])
        var empty = RecorderTransfer.ListAssembler(timestamp: timestamp)
        let none = try empty.receive(page(0, 0, [])); precondition(none == [])
        var gap = RecorderTransfer.ListAssembler(timestamp: timestamp)
        expectError { _ = try gap.receive(page(2, 1, [second])) }
        _ = try gap.receive(page(2, 0, [recording]))
        expectError { _ = try gap.receive(page(3, 1, [second])) }
        expectError { _ = try gap.receive(page(2, 0, [second])) }
        expectError { _ = try gap.receive(page(2, 1, [recording])) }
        for count in 0..<11 {
            var short = RecorderTransfer.ListAssembler(timestamp: timestamp)
            expectError { _ = try short.receive(page(0, 0, []).prefix(count)) }
        }
        precondition(RecorderTransfer.listRequest(timestamp: 0x04030201) == Data([1, 26, 0, 1, 2, 3, 4, 0, 0, 0, 0, 0]))
        precondition(RecorderTransfer.downloadRequest(recording).prefix(3) == Data([1, 28, 0]))

        func head(status: UInt8 = 0, id: UInt32 = recording.id) -> Data { Data([1, 28, 0]) + RecorderTransfer.u32(id) + Data([status]) }
        func chunk(_ offset: UInt32, count: Int, id: UInt32 = recording.id) -> Data {
            Data([2]) + RecorderTransfer.u32(id) + RecorderTransfer.u32(offset) + Data([UInt8(count)]) + Data(repeating: 42, count: count)
        }
        let tail = Data([1, 29, 0]) + RecorderTransfer.u32(recording.id) + Data([255, 255])
        let end = Data([2]) + RecorderTransfer.u32(recording.id) + RecorderTransfer.u32(.max) + Data([1, 1])
        var download = try RecorderTransfer.Download(recording: recording)
        expectError { _ = try download.receive(chunk(0, count: 100)) }
        _ = try download.receive(head())
        _ = try download.receive(chunk(0, count: 200, id: second.id)) // unrelated file
        precondition(download.received == 0)
        _ = try download.receive(chunk(0, count: 200))
        expectError { _ = try download.receive(tail) }
        expectError { _ = try download.receive(chunk(201, count: 200)) }
        expectError { _ = try download.receive(chunk(0, count: 200)) }
        expectError { _ = try download.receive(chunk(200, count: 200).dropLast()) }
        _ = try download.receive(chunk(200, count: 200))
        expectError { _ = try download.receive(chunk(400, count: 201)) }
        _ = try download.receive(chunk(400, count: 200))
        precondition(!download.completed) // exact bytes alone is not completion
        _ = try download.receive(end); precondition(download.completed)
        // Terminal records use a sentinel offset and a code, not the normal
        // data length at byte 9. A successful code must still require all bytes.
        for markerField: UInt8 in [0, 2, 255] {
            let marker = Data([2]) + RecorderTransfer.u32(recording.id) + RecorderTransfer.u32(.max) + Data([markerField, 1])
            var terminal = try RecorderTransfer.Download(recording: recording)
            _ = try terminal.receive(head())
            expectError { _ = try terminal.receive(marker) }
            for offset: UInt32 in [0, 200, 400] { _ = try terminal.receive(chunk(offset, count: 200)) }
            expectError { _ = try terminal.receive(marker.dropLast()) }
            var refusedMarker = marker; refusedMarker[10] = 2
            expectError { _ = try terminal.receive(refusedMarker) }
            _ = try terminal.receive(marker)
            precondition(terminal.completed)
        }
        var tailDownload = try RecorderTransfer.Download(recording: recording)
        _ = try tailDownload.receive(head())
        for offset: UInt32 in [0, 200, 400] { _ = try tailDownload.receive(chunk(offset, count: 200)) }
        _ = try tailDownload.receive(tail); precondition(tailDownload.completed)
        var refusal = try RecorderTransfer.Download(recording: recording)
        expectError { _ = try refusal.receive(head(status: 2)) }
        precondition(!refusal.started)
        expectError { _ = try RecorderTransfer.Download(recording: .init(id: 1, size: .max, scene: 1, attribute: 0)) }

        // Published RFC 8439 section 2.3.2 block output, independent golden bytes.
        let block = try RecordingChaCha20.apply(Data(repeating: 0, count: 64), key: Data(0..<32), nonce: hex("000000090000004a00000000"), counter: 1)
        precondition(block == hex("10f1e7e4d13b5915500fdd1fa32071c4c7d1f4c733c068030422aa9ac3d46c4ed2826446079faa0914c2d705d98b02a2b5129cd1de164eb9cbd083e8a2503c4e"))
        let raw = try Data(contentsOf: folder.appendingPathComponent("reference.raw"))
        let reference = try Data(contentsOf: folder.appendingPathComponent("reference.chacha"))
        let crypt = try RecordingChaCha20.apply(raw, key: Data(0..<32), nonce: Data(0..<12), counter: 7)
        precondition(crypt == reference)
        expectError { _ = try RecordingChaCha20.apply(Data(repeating: 0, count: 65), key: Data(0..<32), nonce: Data(0..<12), counter: .max) }
        let ogg = try Data(contentsOf: folder.appendingPathComponent("reference.ogg"))
        let duration = try RecorderAudio.validateOgg(ogg); precondition(abs(duration - 1) < 0.05)
        let pem = try String(contentsOf: folder.appendingPathComponent("rsa.pem"), encoding: .utf8)
        let file = try Data(contentsOf: folder.appendingPathComponent("reference.plaud"))
        let decoded = try RecorderAudio.decrypt(file, privateKeyPEM: pem)
        precondition(decoded.ogg == ogg)
        let multi = try Data(contentsOf: folder.appendingPathComponent("multiplexed.ogg"))
        let multiDuration = try RecorderAudio.validateOgg(multi)
        precondition(abs(multiDuration - duration) < 0.001)
        let multiFile = try Data(contentsOf: folder.appendingPathComponent("multiplexed.plaud"))
        let multiDecoded = try RecorderAudio.decrypt(multiFile, privateKeyPEM: pem)
        precondition(multiDecoded.ogg == multi)
        for name in ["metadata-gap.ogg", "metadata-unfinished.ogg"] {
            let malformed = try Data(contentsOf: folder.appendingPathComponent(name))
            expectError { _ = try RecorderAudio.validateOgg(malformed) }
        }
        for offset in [0, 8, 10, 144, 256, file.count - 1] {
            var bad = file; bad[offset] ^= 1
            expectError { _ = try RecorderAudio.decrypt(bad, privateKeyPEM: pem) }
        }
        for count in [0, 10, 511, 512, file.count - 1] {
            expectError { _ = try RecorderAudio.decrypt(file.prefix(count), privateKeyPEM: pem) }
        }
        expectError { _ = try RecorderAudio.validateOgg(ogg + Data([0])) }
        expectError { _ = try RecorderAudio.validateOgg(ogg.dropLast()) }
        // New imports persist verifiable provenance without modifying existing
        // audio or inferring historical dates from legacy filenames.
        let store = folder.appendingPathComponent("store", isDirectory: true)
        try FileManager.default.createDirectory(at: store, withIntermediateDirectories: true)
        func importFixture(recorderID: String = "test-recorder") throws -> SavedRecorderAudio {
            let staged = folder.appendingPathComponent(UUID().uuidString + ".partial")
            try file.write(to: staged)
            return try RecorderAudioStore.saveDownloaded(staged, sessionID: timestamp, privateKeyPEM: pem,
                sourceRecorderID: recorderID, recordedAt: Date(timeIntervalSince1970: TimeInterval(timestamp)), in: store)
        }
        let first = try importFixture()
        let original = first.url.deletingPathExtension().appendingPathExtension("plaud")
        let savedOriginal = try Data(contentsOf: original)
        let savedAudio = try Data(contentsOf: first.url)
        precondition(savedOriginal == file && savedAudio == ogg)
        let restored = RecorderAudioStore.saved(in: store)
        precondition(restored.count == 1 && restored[0].provenance == first.provenance)
        precondition(first.provenance?.recordedAt == Date(timeIntervalSince1970: TimeInterval(timestamp)))
        let duplicate = try importFixture()
        precondition(duplicate.id == first.id && RecorderAudioStore.saved(in: store).count == 1)
        let otherRecorder = try importFixture(recorderID: "other-recorder")
        precondition(otherRecorder.id != first.id && RecorderAudioStore.saved(in: store).count == 2)
        let legacy = store.appendingPathComponent("1700000000-legacy.ogg")
        try ogg.write(to: legacy)
        precondition(RecorderAudioStore.saved(in: store).first(where: { $0.url == legacy })?.provenance == nil)
        try Data("{\"version\":2}".utf8).write(to: legacy.deletingPathExtension().appendingPathExtension("metadata.json"))
        precondition(RecorderAudioStore.saved(in: store).first(where: { $0.url == legacy })?.provenance == nil)
        // Damaged stored data must not be silently reused just because metadata matches.
        try Data([0]).write(to: first.url)
        let repairedImport = try importFixture()
        precondition(repairedImport.id != first.id)
        let originalAfter = try Data(contentsOf: original)
        precondition(originalAfter == file)
        print("Provenance, legacy compatibility, verified duplicate import and original preservation passed.")
        print("Recording list, download boundaries, RFC/OpenSSL ChaCha20 and FFmpeg Ogg fixtures passed.")
    }
    static func hex(_ text: String) -> Data {
        var bytes: [UInt8] = []; var i = text.startIndex
        while i < text.endIndex { let next = text.index(i, offsetBy: 2); bytes.append(UInt8(text[i..<next], radix: 16)!); i = next }
        return Data(bytes)
    }
    static func expectError(_ action: () throws -> Void) {
        do { try action(); preconditionFailure("Expected rejection") } catch {}
    }
}
