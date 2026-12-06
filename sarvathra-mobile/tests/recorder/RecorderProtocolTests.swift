import Foundation

@main
struct RecorderProtocolTests {
    static func main() throws {
        // Advertisements use both short UUIDs and Bluetooth-base UUIDs.
        precondition(RecorderProtocol.isCandidate(name: "My recorder", services: ["00001910-0000-1000-8000-00805f9b34fb"]))
        precondition(RecorderProtocol.isCandidate(name: "PLAUD Note Pro", services: []))
        precondition(RecorderProtocol.isCandidate(name: "", services: ["1910"]))
        precondition(!RecorderProtocol.isCandidate(name: "Headphones", services: ["180F"]))
        precondition(!RecorderProtocol.isCandidate(name: "", services: []))
        precondition(!RecorderProtocol.isCandidate(name: "", services: ["00001910-1111-1000-8000-00805f9b34fb"]))
        precondition(!RecorderProtocol.isCandidate(name: "", services: ["191000"]))
        precondition(RecorderProtocol.normalizedUUID("00002bb1-0000-1000-8000-00805f9b34fb") == "2BB1")

        // A battery characteristic can return malformed/unsupported data.
        for byte in 0...255 {
            let result = RecorderProtocol.batteryPercent(Data([UInt8(byte)]))
            precondition(result == (byte <= 100 ? byte : nil))
        }
        precondition(RecorderProtocol.batteryPercent(Data()) == nil)
        precondition(RecorderProtocol.batteryPercent(Data([50, 0])) == nil)

        // A partial service must never be reported as the expected transport.
        precondition(!RecorderProtocol.hasTransport(commandWritable: false, responseNotifiable: false))
        precondition(!RecorderProtocol.hasTransport(commandWritable: true, responseNotifiable: false))
        precondition(!RecorderProtocol.hasTransport(commandWritable: false, responseNotifiable: true))
        precondition(RecorderProtocol.hasTransport(commandWritable: true, responseNotifiable: true))
        // Regression: SDK d34 sends via gp3.c (2BB1), subscribes gp3.b (2BB0).
        let sdk: [RecorderProtocol.Endpoint] = [
            .init(service: "1910", characteristic: "2BB1", writable: true, notifiable: false),
            .init(service: "1910", characteristic: "2BB0", writable: false, notifiable: true)
        ]
        precondition(RecorderProtocol.hasTransport(endpoints: sdk))
        precondition(!RecorderProtocol.hasTransport(endpoints: [
            .init(service: "1910", characteristic: "2BB0", writable: true, notifiable: false),
            .init(service: "1910", characteristic: "2BB1", writable: false, notifiable: true)
        ]))
        // Actual phone report: shared 1910 service, incompatible endpoints.
        precondition(!RecorderProtocol.hasTransport(endpoints: [
            .init(service: "1910", characteristic: "FFF2", writable: true, notifiable: false),
            .init(service: "1910", characteristic: "FFF4", writable: false, notifiable: true)
        ]))
        precondition(!RecorderProtocol.hasTransport(endpoints: [
            sdk[0], .init(service: "FFFF", characteristic: "2BB0", writable: false, notifiable: true)
        ]))
        precondition(!RecorderProtocol.hasTransport(endpoints: Array(sdk.prefix(1))))
        precondition(RecorderProtocol.deviceInformation(Data(" Test model\0\r\n".utf8)) == "Test model")
        precondition(RecorderProtocol.deviceInformation(Data([0xff])) == nil)
        precondition(RecorderProtocol.deviceInformation(Data()) == nil)
        precondition(RecorderProtocol.deviceInformation(Data([0, 10])) == nil)
        precondition(RecorderProtocol.deviceInformation(Data(repeating: 65, count: 257)) == nil)
        // Same compact layout as the physical Note Pro report, synthetic serial.
        let advertisement = Data([0x5D, 0, 2, 0x71, 3, 4, 0x56, 1, 8, 1, 8,
                                  0x88, 0x10, 0xB3, 0, 0, 0, 0, 1, 0x44, 20, 0, 4, 1, 1])
        let decoded = RecorderProtocol.noteProAdvertisement(advertisement)
        precondition(decoded?.serial == "8810B30000000001")
        precondition(decoded?.protocolVersion == 20)
        precondition(decoded?.project == 881)
        precondition(decoded?.companyID == 0x005D)
        for count in 0..<22 { precondition(RecorderProtocol.noteProAdvertisement(advertisement.prefix(count)) == nil) }
        for offset in [2, 3, 5, 6, 10, 11] {
            var corrupted = advertisement
            corrupted[offset] = 0xFF
            precondition(RecorderProtocol.noteProAdvertisement(corrupted) == nil)
        }
        precondition(RecorderProtocol.noteProAdvertisement(Data([5, 3, 8, 2, 0x44, 0xB0, 0, 0xF4, 0xF9, 0x53, 0x65, 0xE5, 0xDF, 0x57, 0x68, 0x77, 0xCC])) == nil)

        let signature = Data((0..<256).map(UInt8.init))
        let chunks = try Protocol20Packets.signatureFragments(signature)
        precondition(chunks.map(\.count) == [104, 104, 60])
        precondition(chunks[0].prefix(4) == Data([0x10, 0xFE, 3, 0]))
        precondition(chunks[2].prefix(4) == Data([0x10, 0xFE, 3, 2]))
        precondition(chunks.reduce(into: Data()) { $0.append($1.dropFirst(4)) } == signature)
        let publicChunks = try Protocol20Packets.publicKeyFragments(Data("public-key-placeholder".utf8))
        precondition(publicChunks[0].prefix(4) == Data([0x12, 0xFE, 1, 0]))
        expectError { _ = try Protocol20Packets.signatureFragments(Data()) }
        expectError { _ = try Protocol20Packets.signatureFragments(Data(repeating: 1, count: 4097)) }
        var assembler = Protocol20Packets.SessionResponseAssembler()
        let responseChunks = chunks.map { packet -> Data in var packet = packet; packet[0] = 0x12; return packet }
        precondition(tryNil { try assembler.append(responseChunks[2]) })
        precondition(tryNil { try assembler.append(responseChunks[2]) })
        precondition(tryNil { try assembler.append(responseChunks[0]) })
        let assembled = try assembler.append(responseChunks[1])
        precondition(assembled == signature)
        precondition(tryNil { try assembler.append(responseChunks[1]) })
        var inconsistent = Protocol20Packets.SessionResponseAssembler()
        _ = try inconsistent.append(responseChunks[0])
        expectError { _ = try inconsistent.append(Data([0x12, 0xFE, 2, 1, 1])) }
        expectError { _ = try inconsistent.append(Data([0x12, 0xFE, 3, 0, 1])) }
        expectError { _ = try inconsistent.append(Data([0x12, 0xFE, 0, 0])) }
        expectError { _ = try inconsistent.append(Data([0x12, 0xFE, 3, 3, 1])) }
        print("Recorder protocol checks passed, including Note Pro advertisements and protocol-20 framing.")
    }

    static func tryNil(_ action: () throws -> Data?) -> Bool {
        do { return try action() == nil }
        catch { preconditionFailure("Valid incomplete/duplicate fragment unexpectedly rejected: \(error)") }
    }
    static func expectError(_ action: () throws -> Void) {
        do { try action(); preconditionFailure("Expected invalid input to be rejected") }
        catch {}
    }
}
