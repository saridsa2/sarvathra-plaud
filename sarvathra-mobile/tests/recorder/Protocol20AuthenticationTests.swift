import Foundation
import Security
import CryptoKit

@main
struct Protocol20AuthenticationTests {
    static func main() throws {
        let fixtureFolder = URL(fileURLWithPath: CommandLine.arguments[1])
        let fixturePEM = try String(contentsOf: fixtureFolder.appendingPathComponent("rsa.pem"), encoding: .utf8)
        let privateKey = try RSAKey.read(fixturePEM, privateKey: true)
        let publicKey = SecKeyCopyPublicKey(privateKey)!
        let privateDER = SecKeyCopyExternalRepresentation(privateKey, nil)! as Data
        let publicDER = SecKeyCopyExternalRepresentation(publicKey, nil)! as Data
        let algorithm = tlv(0x30, Data([6, 9, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 1, 1, 1, 5, 0]))
        let privatePEM = pem("PRIVATE KEY", tlv(0x30, tlv(2, Data([0])) + algorithm + tlv(4, privateDER)))
        let publicPEM = pem("PUBLIC KEY", tlv(0x30, algorithm + tlv(3, Data([0]) + publicDER)))
        let creds = RecorderCredentials(version: 1, serial: "8810B30000000001", userID: "synthetic-user",
                                        signature: Data(repeating: 42, count: 256).base64EncodedString(),
                                        publicKeyPEM: publicPEM, privateKeyPEM: privatePEM)
        let decoded = try RecorderCredentials.decode(JSONEncoder().encode(creds))
        precondition(decoded.bindToken == Data("synthetic-user000000000000000000".utf8))
        _ = try RSAKey.read(pem("RSA PRIVATE KEY", privateDER), privateKey: true)
        _ = try RSAKey.read(pem("RSA PUBLIC KEY", publicDER), privateKey: false)
        for count in [0, 1, 20, privateDER.count - 1] {
            expectError { _ = try RSAKey.read(pem("PRIVATE KEY", Data(privateDER.prefix(count))), privateKey: true) }
        }
        expectError { _ = try RecorderCredentials.decode(Data(repeating: 65, count: 16_385)) }
        expectError { _ = try RecorderCredentials.decode(Data("{}".utf8)) }
        var json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(creds)) as! [String: Any]
        for (field, value) in [("version", 2 as Any), ("serial", "8810b30000000001"), ("userID", "é"), ("userID", String(repeating: "x", count: 33)), ("signature", "AAAA")] {
            var bad = json; bad[field] = value
            expectError { _ = try RecorderCredentials.decode(JSONSerialization.data(withJSONObject: bad)) }
        }
        let otherKey = try RSAKey.read(String(contentsOf: fixtureFolder.appendingPathComponent("other.pem"), encoding: .utf8), privateKey: true)
        json["publicKeyPEM"] = pem("RSA PUBLIC KEY", SecKeyCopyExternalRepresentation(SecKeyCopyPublicKey(otherKey)!, nil)! as Data)
        expectError { _ = try RecorderCredentials.decode(JSONSerialization.data(withJSONObject: json)) }
        expectError { _ = try Protocol20Authentication(credentials: creds, serial: "8810B30000000002") }

        let key = SymmetricKey(data: Data(0..<32))
        let nonce = try ChaChaPoly.Nonce(data: Data(32..<44))
        let aad = Data(44..<56)
        func seal(_ plain: Data) throws -> Data {
            let box = try ChaChaPoly.seal(plain, using: key, nonce: nonce, authenticating: aad)
            return box.ciphertext + box.tag
        }
        func open(_ cipher: Data) throws -> Data {
            try ChaChaPoly.open(ChaChaPoly.SealedBox(nonce: nonce, ciphertext: cipher.dropLast(16), tag: cipher.suffix(16)), using: key, authenticating: aad)
        }
        let envelope = Data(0..<56) + (try seal(Data("PLAUD.AI".utf8)))
        let cipher = SecKeyCreateEncryptedData(publicKey, .rsaEncryptionPKCS1, envelope as CFData, nil)! as Data
        let fragments = try Protocol20Packets.publicKeyFragments(cipher)
        let firstResponse = try seal(Data([1, 0, 0, 0, 1, 1, 0, 0, 20, 0, 5, 30, 1, 1, 0, 1]))

        func begin(_ askKey: Bool = false) throws -> Protocol20Authentication {
            let auth = try Protocol20Authentication(credentials: creds, serial: creds.serial)
            expectError { _ = try auth.receive(firstResponse) }
            let writes = try auth.start()
            precondition(writes.count == 3 && writes[0].prefix(4) == Data([0x10, 0xFE, 3, 0]))
            expectError { _ = try auth.start() }
            if askKey {
                let publicWrites = try auth.receive(Data([0x11, 0xFE]))
                precondition(publicWrites.reduce(into: Data()) { $0.append($1.dropFirst(4)) } == Data(publicPEM.utf8))
            }
            var handshake: [Data] = []
            for index in [2, 0, 1] { handshake += try auth.receive(fragments[index]) }
            precondition(handshake.count == 1)
            let plain = try open(handshake[0])
            precondition(plain == Data([2, 0, 0, 0, 1, 1, 0, 2, 0, 0]) + creds.bindToken)
            precondition(auth.stage == .ownership)
            return auth
        }
        let direct = try begin()
        _ = try direct.receive(firstResponse)
        precondition(direct.stage == .authenticated)
        expectError { _ = try direct.receive(firstResponse) } // replay

        let second = try begin(true)
        let serialField = Data(creds.serial.utf8) + Data(repeating: 0, count: 56 - creds.serial.count)
        let secondWrites = try second.receive(seal(Data([1, 0, 0, 0, 1, 2, 0]) + serialField))
        precondition(second.stage == .second && secondWrites.count == 1)
        let secondPlain = try open(secondWrites[0])
        precondition(secondPlain == Data([3, 0, 0, 0, 1, 1, 0, 2, 0, 1]) + creds.bindToken)
        _ = try second.receive(seal(Data([2, 0, 0, 0, 1, 1, 0, 0, 20, 0])))
        precondition(second.stage == .authenticated)

        let refused = try begin()
        expectError { _ = try refused.receive(seal(Data([1, 0, 0, 0, 1, 1, 0, 1]))) }
        precondition(refused.stage != .authenticated)
        let wrongSerial = try begin()
        expectError { _ = try wrongSerial.receive(seal(Data([1, 0, 0, 0, 1, 2, 0]) + Data(repeating: 0, count: 56))) }
        let tampered = try begin()
        var corrupt = firstResponse; corrupt[corrupt.count - 1] ^= 1
        expectError { _ = try tampered.receive(corrupt) }
        precondition(tampered.stage != .authenticated)
        // Authenticating a failed packet must not consume its receive sequence.
        _ = try tampered.receive(firstResponse)
        let truncated = try begin()
        expectError { _ = try truncated.receive(seal(Data([1, 0, 0, 0, 1, 1, 0, 0]))) }
        let badMarker = Data(0..<56) + (try seal(Data("NOTPLAUD".utf8)))
        let badCipher = SecKeyCreateEncryptedData(publicKey, .rsaEncryptionPKCS1, badMarker as CFData, nil)! as Data
        expectError { _ = try Protocol20Session(ciphertext: badCipher, privateKey: privateKey) }
        expectError { _ = try Protocol20Session(ciphertext: cipher, privateKey: otherKey) }
        print("Protocol-20 credentials, RSA envelopes, encrypted handshakes, rejection and replay checks passed.")
    }

    static func tlv(_ tag: UInt8, _ value: Data) -> Data {
        let length = value.count < 128 ? Data([UInt8(value.count)]) : Data([0x82, UInt8(value.count >> 8), UInt8(value.count & 255)])
        return Data([tag]) + length + value
    }
    static func pem(_ label: String, _ der: Data) -> String {
        "-----BEGIN \(label)-----\n" + der.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed]) + "\n-----END \(label)-----\n"
    }
    static func expectError(_ action: () throws -> Void) {
        do { try action(); preconditionFailure("Expected rejection") } catch {}
    }
}
