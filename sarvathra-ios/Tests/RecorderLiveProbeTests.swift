import Foundation

@main struct RecorderLiveProbeTests {
    static func main() throws {
        precondition(RecorderLiveProtocol.startRequest == Data([1, 20, 0, 1, 0]))
        precondition(RecorderLiveProtocol.stopRequest == Data([1, 23, 0, 1, 0]))
        let session: UInt32 = 0x04030201
        let prefix = Data([1, 20, 0]) + RecorderTransfer.u32(session)
        let start = try RecorderLiveProtocol.startResponse(prefix + RecorderTransfer.u32(7000) + Data([0]))
        precondition(start.session == session && start.offset == 0 && start.status == 0)
        let offsetStart = try RecorderLiveProtocol.startResponse(prefix + RecorderTransfer.u32(9000) + Data([4]))
        precondition(offsetStart.offset == 9000 && offsetStart.status == 4)
        for length in 0..<12 { expectError { _ = try RecorderLiveProtocol.startResponse((prefix + Data(repeating: 0, count: 5)).prefix(length)) } }
        precondition(RecorderLiveProtocol.streamRequest(session: session, offset: 0) == Data([1, 28, 0, 1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0]))
        let active = try RecorderLiveProtocol.stateResponse(Data([1, 3, 0]) + RecorderTransfer.u32(4099) + Data(repeating: 0, count: 4) + RecorderTransfer.u32(session))
        precondition(active.state == 4099 && active.session == session)
        precondition(!active.canStartRecording)
        for code: UInt32 in [0, 1] {
            let ready = try RecorderLiveProtocol.stateResponse(Data([1, 3, 0]) + RecorderTransfer.u32(code) + Data(repeating: 0, count: 8))
            precondition(ready.canStartRecording)
            precondition(!RecorderLiveProtocol.State(state: code, session: session).canStartRecording)
            precondition(!RecorderLiveProtocol.State(state: code, session: nil).canStartRecording)
        }
        for code: UInt32 in [2, 3, 4, 4099, UInt32.max] {
            precondition(!RecorderLiveProtocol.State(state: code, session: 0).canStartRecording)
        }
        var stream = RecorderLiveProtocol.Stream(session: session, offset: 0)
        func chunk(_ offset: UInt32, id: UInt32 = session) -> Data {
            Data([2]) + RecorderTransfer.u32(id) + RecorderTransfer.u32(offset) + Data([3, 10, 20, 30])
        }
        expectError { _ = try stream.receive(chunk(0)) }
        _ = try stream.receive(Data([1, 28, 0]) + RecorderTransfer.u32(session) + Data([0]))
        _ = try stream.receive(chunk(0, id: session + 1))
        precondition(stream.received == 0)
        _ = try stream.receive(chunk(0)); precondition(stream.received == 3 && stream.offset == 3)
        expectError { _ = try stream.receive(chunk(0)) }
        expectError { _ = try stream.receive(chunk(4)) }
        expectError { _ = try stream.receive(chunk(3).dropLast()) }
        _ = try stream.receive(chunk(3))
        let end = Data([2]) + RecorderTransfer.u32(session) + RecorderTransfer.u32(.max) + Data([2, 1, 0])
        _ = try stream.receive(end); precondition(stream.ended && stream.received == 6)
        _ = try stream.receive(chunk(6)); precondition(stream.received == 6)
        var refused = RecorderLiveProtocol.Stream(session: session, offset: 0)
        let refusal = try refused.receive(Data([1, 28, 0]) + RecorderTransfer.u32(session) + Data([2]))
        if case .refused(let code) = refusal { precondition(code == 2) } else { preconditionFailure() }
        precondition(!refused.accepted && refused.ended)
        print("Live probe commands, active-session parsing, limits, end markers and refusal checks passed.")
    }
    static func expectError(_ action: () throws -> Void) {
        do { try action(); preconditionFailure("Expected rejection") } catch {}
    }
}
