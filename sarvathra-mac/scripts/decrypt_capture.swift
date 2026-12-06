import Foundation
import Security

/// Inspection-only prefix decryption. Partial Ogg validation is done by the caller.
@main struct DecryptCapture {
    static func main() throws {
        guard CommandLine.arguments.count == 4 else {
            throw NSError(domain: "Expected credentials, capture, output paths", code: 1)
        }
        let credentials = try RecorderCredentials.decode(Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
        let file = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2]))
        let header = Array(file.prefix(512))
        guard file.count >= 512, file.count <= 4 * 1024 * 1024,
              file.prefix(8) == Data("PLAUD.AI".utf8),
              RecorderTransfer.read16(header, 8) == 1,
              RecorderTransfer.read16(header, 10) == 512,
              RecorderTransfer.read32(header, 144) == 0 else {
            throw NSError(domain: "Unsupported capture header", code: 2)
        }
        let key = try RSAKey.read(credentials.privateKeyPEM, privateKey: true)
        guard let decoded = SecKeyCreateDecryptedData(key, .rsaEncryptionPKCS1, Data(header[256..<512]) as CFData, nil),
              (decoded as Data).count >= 32 else {
            throw NSError(domain: "Content-key decryption failed", code: 3)
        }
        let audio = try RecordingChaCha20.apply(Data(file.dropFirst(512)),
            key: Data((decoded as Data).suffix(32)), nonce: Data(header[132..<144]),
            counter: RecorderTransfer.read32(header, 128))
        try audio.write(to: URL(fileURLWithPath: CommandLine.arguments[3]), options: .atomic)
    }
}
