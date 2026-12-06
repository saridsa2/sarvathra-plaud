import Foundation
import CryptoKit
import Security

/// Firmware compatibility requires its fixed per-session nonce and sequence in
/// the plaintext. This is not a cryptographic design for new Sarvathra transports.
struct Protocol20Session {
    private let key: SymmetricKey
    private let nonce: ChaChaPoly.Nonce
    private let aad: Data
    private var sent: UInt32 = 1
    private var received: UInt32 = 0

    init(ciphertext: Data, privateKey: SecKey) throws {
        guard ciphertext.count == SecKeyGetBlockSize(privateKey),
              let decoded = SecKeyCreateDecryptedData(privateKey, .rsaEncryptionPKCS1, ciphertext as CFData, nil) else {
            throw RecorderAuthError.invalidSession
        }
        let envelope = decoded as Data
        guard envelope.count == 80 else { throw RecorderAuthError.invalidSession }
        key = SymmetricKey(data: envelope.prefix(32))
        nonce = try ChaChaPoly.Nonce(data: envelope.subdata(in: 32..<44))
        aad = envelope.subdata(in: 44..<56)
        guard try open(Data(envelope.dropFirst(56))) == Data("PLAUD.AI".utf8) else { throw RecorderAuthError.invalidSession }
    }

    private func open(_ ciphertext: Data) throws -> Data {
        guard ciphertext.count >= 16, ciphertext.count <= 4096 else { throw RecorderAuthError.invalidPacket }
        do {
            let box = try ChaChaPoly.SealedBox(nonce: nonce, ciphertext: ciphertext.dropLast(16), tag: ciphertext.suffix(16))
            return try ChaChaPoly.open(box, using: key, authenticating: aad)
        } catch { throw RecorderAuthError.invalidSession }
    }

    mutating func encrypt(_ packet: Data) throws -> Data {
        guard sent < UInt32.max, !packet.isEmpty, packet.count <= 2048 else { throw RecorderAuthError.invalidPacket }
        sent += 1
        let prefix = Data((0..<4).map { UInt8(truncatingIfNeeded: sent >> ($0 * 8)) })
        let box = try ChaChaPoly.seal(prefix + packet, using: key, nonce: nonce, authenticating: aad)
        return box.ciphertext + box.tag // CryptoKit.combined would incorrectly prepend the nonce.
    }

    mutating func decrypt(_ ciphertext: Data) throws -> Data {
        let plain = Array(try open(ciphertext))
        guard plain.count >= 5 else { throw RecorderAuthError.invalidPacket }
        let sequence = (0..<4).reduce(UInt32(0)) { $0 | UInt32(plain[$1]) << ($1 * 8) }
        guard sequence > received else { throw RecorderAuthError.replay }
        received = sequence
        return Data(plain.dropFirst(4))
    }
}

/// One instance per BLE connection. The transport imposes a fixed deadline and
/// discards this object on failure, cancellation, backgrounding or disconnect.
final class Protocol20Authentication {
    enum Stage: String { case idle, signature = "Waiting for recorder session", ownership = "Checking recorder ownership", second = "Confirming recorder ownership", authenticated = "Authenticated" }
    private(set) var stage = Stage.idle
    private let credentials: RecorderCredentials
    private let privateKey: SecKey
    private var assembler = Protocol20Packets.SessionResponseAssembler()
    private var sentPublicKey = false
    private var session: Protocol20Session?

    init(credentials: RecorderCredentials, serial: String) throws {
        try credentials.validate()
        guard credentials.serial == serial else { throw RecorderAuthError.wrongDevice }
        self.credentials = credentials
        privateKey = try RSAKey.read(credentials.privateKeyPEM, privateKey: true)
    }

    func start() throws -> [Data] {
        guard stage == .idle, let signature = Data(base64Encoded: credentials.signature) else { throw RecorderAuthError.unexpectedPacket }
        stage = .signature
        return try Protocol20Packets.signatureFragments(signature)
    }

    func receive(_ packet: Data) throws -> [Data] {
        guard stage != .idle else { throw RecorderAuthError.unexpectedPacket }
        if stage == .signature {
            let bytes = Array(packet)
            guard bytes.count >= 2 else { throw RecorderAuthError.invalidPacket }
            if bytes[0] == 0x11 && bytes[1] == 0xFE {
                guard !sentPublicKey else { throw RecorderAuthError.unexpectedPacket }
                sentPublicKey = true
                return try Protocol20Packets.publicKeyFragments(Data(credentials.publicKeyPEM.utf8))
            }
            guard bytes[0] == 0x12, bytes[1] == 0xFE else { throw RecorderAuthError.unexpectedPacket }
            guard let cipher = try assembler.append(packet) else { return [] }
            session = try Protocol20Session(ciphertext: cipher, privateKey: privateKey)
            stage = .ownership
            return [try encryptedHandshake(second: false)]
        }
        guard session != nil else { throw RecorderAuthError.invalidSession }
        let plain = Array(try session!.decrypt(packet))
        // Once authenticated, still authenticate/check sequence on notifications.
        // Audio transfer and other application commands are a separate layer.
        if stage == .authenticated { return [] }
        guard plain.count >= 3, plain[0] == 1 else { throw RecorderAuthError.invalidPacket }
        let command = UInt16(plain[1]) | UInt16(plain[2]) << 8
        if command == 2 {
            guard stage == .ownership, plain.count >= 59 else { throw RecorderAuthError.unexpectedPacket }
            let serialBytes = plain[3..<59].prefix { $0 != 0 }
            guard String(bytes: serialBytes, encoding: .utf8)?.uppercased() == credentials.serial else { throw RecorderAuthError.wrongDevice }
            stage = .second
            return [try encryptedHandshake(second: true)]
        }
        if command == 1 {
            guard plain.count >= 4 else { throw RecorderAuthError.invalidPacket }
            guard plain[3] == 0 else { throw RecorderAuthError.rejected(plain[3]) }
            guard plain.count >= 6, plain[4] == 20, plain[5] == 0 else { throw RecorderAuthError.invalidPacket }
            stage = .authenticated
        }
        // Battery/state notifications can precede the handshake response. They
        // do not advance the stage or extend its deadline.
        return []
    }

    private func encryptedHandshake(second: Bool) throws -> Data {
        guard session != nil else { throw RecorderAuthError.invalidSession }
        return try session!.encrypt(Data([1, 1, 0, 2, 0, second ? 1 : 0]) + credentials.bindToken)
    }

    func encryptApplication(_ packet: Data) throws -> Data {
        guard stage == .authenticated, session != nil else { throw RecorderAuthError.unexpectedPacket }
        return try session!.encrypt(packet)
    }

    func decryptApplication(_ packet: Data) throws -> Data {
        guard stage == .authenticated, session != nil else { throw RecorderAuthError.unexpectedPacket }
        return try session!.decrypt(packet)
    }
}
