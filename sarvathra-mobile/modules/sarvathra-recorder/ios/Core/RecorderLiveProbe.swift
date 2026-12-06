import Foundation

/// Experimental normal-recording + active-file transfer path from ok3.z/cj3.
/// No immediate mode, deletion, or device configuration changes.
enum RecorderLiveProtocol {
    static let stateRequest = Data([1, 3, 0])
    static let startRequest = Data([1, 20, 0, 1, 0])
    static let stopRequest = Data([1, 23, 0, 1, 0])

    struct Start {
        let session: UInt32
        let offset: UInt32
        let status: UInt8
    }

    static func startResponse(_ packet: Data) throws -> Start {
        let b = Array(packet)
        guard b.count >= 12, b[0...2] == [1, 20, 0] else { throw RecorderTransferError.malformed }
        let rawOffset = RecorderTransfer.read32(b, 7)
        return .init(session: RecorderTransfer.read32(b, 3), offset: rawOffset <= 8000 ? 0 : rawOffset, status: b[11])
    }

    struct State {
        let state: UInt32
        let session: UInt32?

        // SDK Constants distinguishes RECORD (1) from RECORDING (4099).
        // On this Note Pro, ready reports 1 with no active session. Require
        // explicit session zero rather than treating every non-4099 code as idle.
        var canStartRecording: Bool { (state == 0 || state == 1) && session == 0 }
    }

    static func stateResponse(_ packet: Data) throws -> State {
        let b = Array(packet)
        guard b.count >= 8, b[0...2] == [1, 3, 0] else { throw RecorderTransferError.malformed }
        return .init(state: RecorderTransfer.read32(b, 3), session: b.count >= 15 ? RecorderTransfer.read32(b, 11) : nil)
    }

    static func streamRequest(session: UInt32, offset: UInt32) -> Data {
        Data([1, 28, 0]) + RecorderTransfer.u32(session) + RecorderTransfer.u32(offset) + RecorderTransfer.u32(0)
    }

    struct Stream {
        enum Event { case ignored, accepted, refused(UInt8), chunk(Data), ended(UInt8?) }
        let session: UInt32
        private(set) var offset: UInt32
        private(set) var received: Int = 0
        private(set) var accepted = false
        private(set) var ended = false
        init(session: UInt32, offset: UInt32) { self.session = session; self.offset = offset }

        mutating func receive(_ packet: Data) throws -> Event {
            let b = Array(packet)
            guard !b.isEmpty else { throw RecorderTransferError.malformed }
            if ended { return .ignored }
            if b[0] == 1 {
                guard b.count >= 3 else { throw RecorderTransferError.malformed }
                let command = RecorderTransfer.read16(b, 1)
                guard command == 28 || command == 29 else { return .ignored }
                guard b.count >= (command == 28 ? 8 : 9) else { throw RecorderTransferError.malformed }
                guard RecorderTransfer.read32(b, 3) == session else { return .ignored }
                if command == 29 { ended = true; return .ended(nil) }
                guard !accepted else { throw RecorderTransferError.interrupted }
                if b[7] != 0 { ended = true; return .refused(b[7]) }
                accepted = true
                return .accepted
            }
            guard b[0] == 2 else { return .ignored }
            guard b.count >= 10 else { throw RecorderTransferError.malformed }
            guard RecorderTransfer.read32(b, 1) == session else { return .ignored }
            guard accepted else { throw RecorderTransferError.interrupted }
            let incoming = RecorderTransfer.read32(b, 5)
            if incoming == UInt32.max {
                guard b.count >= 11 else { throw RecorderTransferError.malformed }
                ended = true
                return .ended(b[10])
            }
            let length = Int(b[9])
            guard length > 0, b.count == length + 10 else { throw RecorderTransferError.malformed }
            guard incoming == offset, received + length <= 4 * 1024 * 1024,
                  UInt64(offset) + UInt64(length) <= UInt64(UInt32.max) else { throw RecorderTransferError.interrupted }
            offset += UInt32(length)
            received += length
            return .chunk(Data(b.dropFirst(10)))
        }
    }
}
