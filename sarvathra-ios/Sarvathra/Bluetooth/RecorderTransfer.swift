import Foundation

enum RecorderTransferError: LocalizedError {
    case malformed, inconsistentList, interrupted, refused(UInt8), unsupportedFile, corruptAudio, storage
    var errorDescription: String? {
        switch self {
        case .malformed: "The recorder returned a malformed transfer packet."
        case .inconsistentList: "The recording list changed or arrived out of order. Refresh it to retry."
        case .interrupted: "The download was incomplete or arrived out of order. Reconnect and retry."
        case .refused(let code): "The recorder refused this download (status \(code))."
        case .unsupportedFile: "This recording format or size is not supported yet. Choose a short Note Pro recording."
        case .corruptAudio: "The decrypted audio failed its Ogg integrity check. No audio was published."
        case .storage: "The recording could not be saved on this iPhone."
        }
    }
}

struct RecorderRecording: Identifiable, Equatable {
    let id: UInt32
    let size: UInt32
    let scene: UInt8
    let attribute: UInt8
    var date: Date { Date(timeIntervalSince1970: TimeInterval(id)) }
    var supportedSize: Bool { size > 512 && size <= RecorderTransfer.maximumSize }
}

enum RecorderTransfer {
    static let maximumSize: UInt32 = 64 * 1024 * 1024
    static func u32(_ value: UInt32) -> Data { Data((0..<4).map { UInt8(truncatingIfNeeded: value >> ($0 * 8)) }) }
    static func read32(_ b: [UInt8], _ offset: Int) -> UInt32 {
        (0..<4).reduce(0) { $0 | UInt32(b[offset + $1]) << ($1 * 8) }
    }
    static func read16(_ b: [UInt8], _ offset: Int) -> Int { Int(b[offset]) | Int(b[offset + 1]) << 8 }
    static func listRequest(timestamp: UInt32) -> Data { Data([1, 26, 0]) + u32(timestamp) + u32(0) + Data([0]) }
    static func downloadRequest(_ recording: RecorderRecording) -> Data {
        Data([1, 28, 0]) + u32(recording.id) + u32(0) + u32(recording.size)
    }

    struct ListAssembler {
        let timestamp: UInt32
        private var total: Int?
        private(set) var recordings: [RecorderRecording] = []
        private(set) var completed = false

        mutating func receive(_ data: Data) throws -> [RecorderRecording]? {
            let b = Array(data)
            guard b.count >= 11, b[0...2] == [1, 26, 0], (b.count - 11) % 10 == 0 else { throw RecorderTransferError.malformed }
            guard read32(b, 3) == timestamp else { return nil } // old request, not a new page
            let count = read16(b, 7), index = read16(b, 9)
            guard count <= 10_000, total == nil || total == count else { throw RecorderTransferError.inconsistentList }
            var page: [RecorderRecording] = []
            for offset in stride(from: 11, to: b.count, by: 10) {
                page.append(.init(id: read32(b, offset), size: read32(b, offset + 4), scene: b[offset + 8], attribute: b[offset + 9]))
            }
            guard index <= recordings.count, index + page.count <= count else { throw RecorderTransferError.inconsistentList }
            if index < recordings.count {
                guard index + page.count <= recordings.count,
                      Array(recordings[index..<index + page.count]) == page else { throw RecorderTransferError.inconsistentList }
                return nil
            }
            if completed { return nil }
            guard count == 0 || !page.isEmpty else { throw RecorderTransferError.malformed }
            total = count
            recordings += page
            guard Set(recordings.map(\.id)).count == recordings.count else { throw RecorderTransferError.inconsistentList }
            if recordings.count == count { completed = true; return recordings }
            return nil
        }
    }

    struct Download {
        enum Event { case ignored, started, chunk(Data), finished }
        let recording: RecorderRecording
        private(set) var received: UInt32 = 0
        private(set) var started = false
        private(set) var completed = false

        init(recording: RecorderRecording) throws {
            guard recording.supportedSize else { throw RecorderTransferError.unsupportedFile }
            self.recording = recording
        }

        mutating func receive(_ data: Data) throws -> Event {
            let b = Array(data)
            guard !b.isEmpty else { throw RecorderTransferError.malformed }
            if completed { return .ignored }
            if b[0] == 1 {
                guard b.count >= 3 else { throw RecorderTransferError.malformed }
                let command = read16(b, 1)
                guard command == 28 || command == 29 else { return .ignored }
                guard b.count >= (command == 28 ? 8 : 9) else { throw RecorderTransferError.malformed }
                guard read32(b, 3) == recording.id else { return .ignored }
                if command == 28 {
                    guard !started else { throw RecorderTransferError.interrupted }
                    guard b[7] == 0 else { throw RecorderTransferError.refused(b[7]) }
                    started = true
                    return .started
                }
                // Firmware can use 0xFFFF for the tail CRC. Acceptance instead
                // requires authenticated transport, exact size and Ogg CRCs.
                return try finish()
            }
            guard b[0] == 2 else { return .ignored }
            guard b.count >= 10 else { throw RecorderTransferError.malformed }
            guard read32(b, 1) == recording.id else { return .ignored }
            guard started else { throw RecorderTransferError.interrupted }
            let offset = read32(b, 5), length = Int(b[9])
            if offset == UInt32.max {
                // bk3 reads the terminal code at byte 10 directly. Byte 9 is
                // not the normal payload length for this special offset.
                guard b.count >= 11 else { throw RecorderTransferError.malformed }
                guard b[10] == 1 else { throw RecorderTransferError.refused(b[10]) }
                return try finish()
            }
            guard length > 0, b.count == 10 + length else { throw RecorderTransferError.malformed }
            guard offset == received, UInt64(received) + UInt64(length) <= UInt64(recording.size) else { throw RecorderTransferError.interrupted }
            received += UInt32(length)
            return .chunk(Data(b.dropFirst(10)))
        }

        private mutating func finish() throws -> Event {
            guard started, received == recording.size else { throw RecorderTransferError.interrupted }
            completed = true
            return .finished
        }
    }
}
