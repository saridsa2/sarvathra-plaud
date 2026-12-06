import Foundation
import Security
import CryptoKit

/// Legacy recording-file ChaCha20 (without Poly1305), distinct from BLE AEAD.
/// RFC 8439 sections 2.3–2.4; covered by its published block/cipher vectors.
enum RecordingChaCha20 {
    static func apply(_ input: Data, key: Data, nonce: Data, counter: UInt32) throws -> Data {
        guard key.count == 32, nonce.count == 12,
              UInt64(counter) + UInt64((input.count + 63) / 64) <= UInt64(UInt32.max) + 1 else { throw RecorderTransferError.unsupportedFile }
        let kb = Array(key), nb = Array(nonce)
        var base: [UInt32] = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]
        base += stride(from: 0, to: 32, by: 4).map { RecorderTransfer.read32(kb, $0) }
        base += [counter] + stride(from: 0, to: 12, by: 4).map { RecorderTransfer.read32(nb, $0) }
        var output = Data(input)
        output.withUnsafeMutableBytes { (buffer: UnsafeMutableRawBufferPointer) in
            for offset in stride(from: 0, to: buffer.count, by: 64) {
                var state = base
                for _ in 0..<10 {
                    round(&state, 0, 4, 8, 12); round(&state, 1, 5, 9, 13)
                    round(&state, 2, 6, 10, 14); round(&state, 3, 7, 11, 15)
                    round(&state, 0, 5, 10, 15); round(&state, 1, 6, 11, 12)
                    round(&state, 2, 7, 8, 13); round(&state, 3, 4, 9, 14)
                }
                for index in 0..<min(64, buffer.count - offset) {
                    let word = state[index / 4] &+ base[index / 4]
                    buffer[offset + index] ^= UInt8(truncatingIfNeeded: word >> ((index % 4) * 8))
                }
                base[12] &+= 1
            }
        }
        return output
    }

    private static func rotate(_ x: UInt32, _ count: UInt32) -> UInt32 { (x << count) | (x >> (32 - count)) }
    private static func round(_ s: inout [UInt32], _ a: Int, _ b: Int, _ c: Int, _ d: Int) {
        s[a] = s[a] &+ s[b]; s[d] = rotate(s[d] ^ s[a], 16)
        s[c] = s[c] &+ s[d]; s[b] = rotate(s[b] ^ s[c], 12)
        s[a] = s[a] &+ s[b]; s[d] = rotate(s[d] ^ s[a], 8)
        s[c] = s[c] &+ s[d]; s[b] = rotate(s[b] ^ s[c], 7)
    }
}

enum RecorderAudio {
    struct Decoded { let ogg: Data; let duration: TimeInterval }

    static func decrypt(_ file: Data, privateKeyPEM: String) throws -> Decoded {
        guard file.count > 512, file.count <= Int(RecorderTransfer.maximumSize) else { throw RecorderTransferError.unsupportedFile }
        let header = Array(file.prefix(512))
        guard Data(header.prefix(8)) == Data("PLAUD.AI".utf8),
              RecorderTransfer.read16(header, 8) == 1,
              RecorderTransfer.read16(header, 10) == 512,
              RecorderTransfer.read32(header, 144) == 0 else { throw RecorderTransferError.unsupportedFile }
        let privateKey = try RSAKey.read(privateKeyPEM, privateKey: true)
        guard let secret = SecKeyCreateDecryptedData(privateKey, .rsaEncryptionPKCS1, Data(header[256..<512]) as CFData, nil),
              (secret as Data).count >= 32 else { throw RecorderAuthError.invalidSession }
        let audio = try RecordingChaCha20.apply(Data(file.dropFirst(512)), key: Data((secret as Data).suffix(32)),
                                                nonce: Data(header[132..<144]), counter: RecorderTransfer.read32(header, 128))
        return try Decoded(ogg: audio, duration: validateOgg(audio))
    }

    private static let crcTable: [UInt32] = (0..<256).map { value in
        var crc = UInt32(value) << 24
        for _ in 0..<8 { crc = (crc & 0x80000000 != 0) ? (crc << 1) ^ 0x04C11DB7 : crc << 1 }
        return crc
    }

    static func oggCRC(_ bytes: ArraySlice<UInt8>) -> UInt32 {
        var crc: UInt32 = 0
        for (offset, value) in bytes.enumerated() {
            let byte: UInt8 = (22..<26).contains(offset) ? 0 : value
            crc = (crc << 8) ^ crcTable[Int((crc >> 24) ^ UInt32(byte))]
        }
        return crc
    }

    /// Validate each logical stream independently: Note Pro interleaves Opus
    /// with a vendor metadata stream. Preserve all pages without interpreting
    /// the metadata, while requiring exactly one supported Opus audio stream.
    static func validateOgg(_ data: Data) throws -> TimeInterval {
        struct Stream {
            var nextSequence: UInt32 = 0
            var continuation = false
            var ended = false
            var preSkip: Int?
            var duration: TimeInterval = 0
        }
        let bytes = Array(data)
        var offset = 0
        var streams: [UInt32: Stream] = [:]
        var seenNonBOS = false
        while offset < bytes.count {
            guard bytes.count - offset >= 27,
                  Array(bytes[offset..<offset + 4]) == Array("OggS".utf8), bytes[offset + 4] == 0 else { throw RecorderTransferError.corruptAudio }
            let flags = bytes[offset + 5], segmentCount = Int(bytes[offset + 26])
            guard flags & ~7 == 0, offset + 27 + segmentCount <= bytes.count else { throw RecorderTransferError.corruptAudio }
            let segments = bytes[offset + 27..<offset + 27 + segmentCount]
            let body = offset + 27 + segmentCount
            let end = body + segments.reduce(0) { $0 + Int($1) }
            guard end <= bytes.count, oggCRC(bytes[offset..<end]) == RecorderTransfer.read32(bytes, offset + 22) else { throw RecorderTransferError.corruptAudio }
            let streamID = RecorderTransfer.read32(bytes, offset + 14)
            let sequence = RecorderTransfer.read32(bytes, offset + 18)
            var stream: Stream
            if let existing = streams[streamID] {
                stream = existing
                guard flags & 2 == 0 else { throw RecorderTransferError.corruptAudio }
            } else {
                guard !seenNonBOS, streams.count < 8, sequence == 0, flags & 2 != 0, end > body else { throw RecorderTransferError.corruptAudio }
                stream = Stream()
                if end - body >= 8, Array(bytes[body..<body + 8]) == Array("OpusHead".utf8) {
                    guard end - body >= 19, bytes[body + 8] == 1,
                          (1...2).contains(bytes[body + 9]), bytes[body + 18] == 0 else { throw RecorderTransferError.unsupportedFile }
                    stream.preSkip = RecorderTransfer.read16(bytes, body + 10)
                }
            }
            guard !stream.ended, sequence == stream.nextSequence,
                  (flags & 1 != 0) == stream.continuation else { throw RecorderTransferError.corruptAudio }
            if flags & 2 == 0 { seenNonBOS = true }
            if stream.preSkip != nil && sequence == 1 {
                guard end - body >= 8, Array(bytes[body..<body + 8]) == Array("OpusTags".utf8) else { throw RecorderTransferError.corruptAudio }
            }
            if let lastSegment = segments.last { stream.continuation = lastSegment == 255 }
            stream.ended = flags & 4 != 0
            if stream.ended {
                guard !stream.continuation else { throw RecorderTransferError.corruptAudio }
                if let preSkip = stream.preSkip {
                    let granule = (0..<8).reduce(UInt64(0)) { $0 | UInt64(bytes[offset + 6 + $1]) << ($1 * 8) }
                    guard sequence >= 2, granule != UInt64.max, granule >= UInt64(preSkip) else { throw RecorderTransferError.corruptAudio }
                    stream.duration = Double(granule - UInt64(preSkip)) / 48_000
                }
            }
            guard stream.nextSequence < UInt32.max else { throw RecorderTransferError.corruptAudio }
            stream.nextSequence += 1
            streams[streamID] = stream
            offset = end
        }
        let audioStreams = streams.values.filter { $0.preSkip != nil }
        guard audioStreams.count == 1, streams.values.allSatisfy({ $0.ended }) else { throw RecorderTransferError.corruptAudio }
        return audioStreams[0].duration
    }

}

/// Written only for verified downloads. Legacy files without this sidecar keep
/// unknown provenance; filesystem timestamps and filenames are not recording dates.
struct RecorderAudioProvenance: Codable, Equatable {
    let version: Int
    let sourceRecorderID: String
    let sourceRecordingID: UInt32
    let sourceSize: UInt32
    let recordedAt: Date
    let importedAt: Date
    let encryptedSHA256: String
    let audioSHA256: String

    static func checksum(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}

struct SavedRecorderAudio: Identifiable {
    let url: URL
    let size: Int64
    var provenance: RecorderAudioProvenance? = nil
    var id: String { url.lastPathComponent }
    var sessionID: UInt32? { UInt32(url.deletingPathExtension().lastPathComponent.split(separator: "-").first ?? "") }
}

enum RecorderAudioStore {
    static func directory() throws -> URL {
        var url = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("RecorderAudio", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        var resources = URLResourceValues(); resources.isExcludedFromBackup = true
        try url.setResourceValues(resources)
        return url
    }

    static func saved(in folder: URL? = nil) -> [SavedRecorderAudio] {
        guard let folder = folder ?? (try? directory()), let urls = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.fileSizeKey]) else { return [] }
        return urls.filter { $0.pathExtension == "ogg" }.sorted { $0.lastPathComponent > $1.lastPathComponent }.map {
            SavedRecorderAudio(url: $0, size: Int64((try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0), provenance: provenance(for: $0))
        }
    }

    private static func provenance(for audio: URL) -> RecorderAudioProvenance? {
        let decoder = JSONDecoder(); decoder.dateDecodingStrategy = .iso8601
        guard let data = try? Data(contentsOf: audio.deletingPathExtension().appendingPathExtension("metadata.json")),
              let value = try? decoder.decode(RecorderAudioProvenance.self, from: data),
              value.version == 1, !value.sourceRecorderID.isEmpty,
              value.sourceSize > 512, value.encryptedSHA256.count == 64, value.audioSHA256.count == 64 else { return nil }
        return value
    }

    static func saveDownloaded(_ input: URL, sessionID: UInt32, privateKeyPEM: String,
                               sourceRecorderID: String? = nil, recordedAt: Date? = nil,
                               in folder: URL? = nil) throws -> SavedRecorderAudio {
        try Task.checkCancellation()
        let folder = try folder ?? directory()
        let base = folder.appendingPathComponent("\(sessionID)-\(UUID().uuidString)")
        let ogg = base.appendingPathExtension("ogg"), encrypted = base.appendingPathExtension("plaud")
        // Keep the complete, transport-verified encrypted original even if its
        // audio format is unsupported. Incomplete transfers never reach here.
        try FileManager.default.moveItem(at: input, to: encrypted)
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: encrypted.path)
        #endif
        let data = try Data(contentsOf: encrypted, options: .mappedIfSafe)
        let audio = try RecorderAudio.decrypt(data, privateKeyPEM: privateKeyPEM)
        try Task.checkCancellation()
        do {
            var metadata: RecorderAudioProvenance?
            if let sourceRecorderID, !sourceRecorderID.isEmpty, let recordedAt {
                let encryptedHash = RecorderAudioProvenance.checksum(data)
                let audioHash = RecorderAudioProvenance.checksum(audio.ogg)
                // Reuse only a verified byte-identical source and still-intact
                // local original/audio pair. Never guess from a basename alone.
                if let existing = saved(in: folder).first(where: {
                    guard let value = $0.provenance,
                          value.sourceRecorderID == sourceRecorderID,
                          value.sourceRecordingID == sessionID,
                          value.sourceSize == data.count,
                          value.encryptedSHA256 == encryptedHash,
                          value.audioSHA256 == audioHash,
                          let oldAudio = try? Data(contentsOf: $0.url),
                          let oldOriginal = try? Data(contentsOf: $0.url.deletingPathExtension().appendingPathExtension("plaud")) else { return false }
                    return RecorderAudioProvenance.checksum(oldAudio) == audioHash && RecorderAudioProvenance.checksum(oldOriginal) == encryptedHash
                }) {
                    try? FileManager.default.removeItem(at: encrypted) // identical staging copy; existing original retained
                    return existing
                }
                metadata = RecorderAudioProvenance(version: 1, sourceRecorderID: sourceRecorderID,
                    sourceRecordingID: sessionID, sourceSize: UInt32(data.count), recordedAt: recordedAt,
                    importedAt: Date(timeIntervalSince1970: floor(Date().timeIntervalSince1970)),
                    encryptedSHA256: encryptedHash, audioSHA256: audioHash)
                let encoder = JSONEncoder(); encoder.dateEncodingStrategy = .iso8601
                let encoded = try encoder.encode(metadata)
                #if os(iOS)
                try encoded.write(to: base.appendingPathExtension("metadata.json"), options: [.atomic, .completeFileProtection])
                #else
                try encoded.write(to: base.appendingPathExtension("metadata.json"), options: .atomic)
                #endif
            }
            // Publish .ogg last, only after complete transfer and validation.
            #if os(iOS)
            try audio.ogg.write(to: ogg, options: [.atomic, .completeFileProtection])
            #else
            try audio.ogg.write(to: ogg, options: .atomic)
            #endif
            return .init(url: ogg, size: Int64(audio.ogg.count), provenance: metadata)
        } catch {
            try? FileManager.default.removeItem(at: ogg)
            throw RecorderTransferError.storage
        }
    }
}
