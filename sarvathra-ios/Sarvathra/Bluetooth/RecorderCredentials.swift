import Foundation
import Security

enum RecorderAuthError: LocalizedError {
    case invalidCredentials, invalidKey, keyMismatch, keychain(OSStatus)
    case invalidSession, invalidPacket, replay, unexpectedPacket, rejected(UInt8), wrongDevice

    var errorDescription: String? {
        switch self {
        case .invalidCredentials: "The credential file is incomplete or unsupported. Use a version-1 Note Pro credential bundle."
        case .invalidKey: "The RSA key could not be read. An unencrypted 2048-bit RSA PEM key is required."
        case .keyMismatch: "The public and private RSA keys do not match."
        case .keychain(let status): "Secure storage is unavailable (\(status)). Unlock this iPhone and retry."
        case .invalidSession: "The recorder's encrypted session could not be verified. Check that the credentials belong to its current account."
        case .invalidPacket: "The recorder returned an invalid protocol packet."
        case .replay: "The recorder returned a repeated or out-of-order encrypted packet. Reconnect to start a fresh session."
        case .unexpectedPacket: "The recorder returned an unexpected authentication response."
        case .wrongDevice: "These credentials belong to a different recorder."
        case .rejected(let status): "The recorder refused the ownership handshake (status \(status)). Its current binding may not match these credentials."
        }
    }
}

/// Import format deliberately contains no HTTP bearer token. One saved recorder
/// is supported. Account keys are never logged or stored in UserDefaults.
struct RecorderCredentials: Codable {
    let version: Int
    let serial: String
    let userID: String
    let signature: String
    let publicKeyPEM: String
    let privateKeyPEM: String

    static func decode(_ data: Data) throws -> RecorderCredentials {
        guard data.count <= 16_384 else { throw RecorderAuthError.invalidCredentials }
        let value: RecorderCredentials
        do { value = try JSONDecoder().decode(Self.self, from: data) }
        catch { throw RecorderAuthError.invalidCredentials }
        try value.validate()
        return value
    }

    func validate() throws {
        guard version == 1, serial.count == 16,
              serial.allSatisfy({ "0123456789ABCDEF".contains($0) }),
              serial.hasPrefix("881") || serial.hasPrefix("883"),
              !userID.isEmpty, userID.utf8.count <= 32,
              userID.utf8.allSatisfy({ (33...126).contains($0) }),
              Data(base64Encoded: signature)?.count == 256,
              publicKeyPEM.utf8.count <= 4096, privateKeyPEM.utf8.count <= 8192 else {
            throw RecorderAuthError.invalidCredentials
        }
        let privateKey = try RSAKey.read(privateKeyPEM, privateKey: true)
        let suppliedPublic = try RSAKey.read(publicKeyPEM, privateKey: false)
        guard let derivedPublic = SecKeyCopyPublicKey(privateKey),
              let derived = SecKeyCopyExternalRepresentation(derivedPublic, nil),
              let supplied = SecKeyCopyExternalRepresentation(suppliedPublic, nil),
              (derived as Data) == (supplied as Data) else { throw RecorderAuthError.keyMismatch }
    }

    var bindToken: Data { Data((userID + String(repeating: "0", count: 32 - userID.utf8.count)).utf8) }
}

enum RecorderCredentialStore {
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "dev.sarvathra.recorder.protocol20",
         kSecAttrAccount as String: "current-recorder",
         kSecAttrSynchronizable as String: false]
    }

    static func load() throws -> RecorderCredentials? {
        var attributes = query
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(attributes as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw RecorderAuthError.keychain(status) }
        guard let data = result as? Data else { throw RecorderAuthError.invalidCredentials }
        return try RecorderCredentials.decode(data)
    }

    static func save(_ credentials: RecorderCredentials) throws {
        try credentials.validate()
        let values: [String: Any] = [kSecValueData as String: try JSONEncoder().encode(credentials),
                                    kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw RecorderAuthError.keychain(status) }
    }

    static func remove() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw RecorderAuthError.keychain(status) }
    }
}

/// Security imports PKCS#1; peel the standard PKCS#8 / SubjectPublicKeyInfo
/// wrappers with a bounded DER reader rather than guessing byte offsets.
enum RSAKey {
    static func read(_ pem: String, privateKey: Bool) throws -> SecKey {
        let labels = privateKey ? ["PRIVATE KEY", "RSA PRIVATE KEY"] : ["PUBLIC KEY", "RSA PUBLIC KEY"]
        let text = pem.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let label = labels.first(where: { text.hasPrefix("-----BEGIN \($0)-----") && text.hasSuffix("-----END \($0)-----") }) else {
            throw RecorderAuthError.invalidKey
        }
        let body = text.replacingOccurrences(of: "-----BEGIN \(label)-----", with: "")
            .replacingOccurrences(of: "-----END \(label)-----", with: "")
            .filter { !$0.isWhitespace }
        guard var der = Data(base64Encoded: body) else { throw RecorderAuthError.invalidKey }
        if label == "PRIVATE KEY" || label == "PUBLIC KEY" {
            var outer = DERReader(data: der)
            var sequence = DERReader(data: try outer.read(tag: 0x30))
            guard outer.isAtEnd else { throw RecorderAuthError.invalidKey }
            if privateKey { guard try sequence.read(tag: 0x02) == Data([0]) else { throw RecorderAuthError.invalidKey } }
            // rsaEncryption OID + NULL parameters.
            let algorithm = try sequence.read(tag: 0x30)
            guard algorithm == Data([0x06, 9, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 1, 1, 1, 5, 0]) else {
                throw RecorderAuthError.invalidKey
            }
            der = try sequence.read(tag: privateKey ? 0x04 : 0x03)
            guard sequence.isAtEnd else { throw RecorderAuthError.invalidKey }
            if !privateKey {
                guard der.first == 0 else { throw RecorderAuthError.invalidKey }
                der = Data(der.dropFirst())
            }
        }
        let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
                                        kSecAttrKeyClass as String: privateKey ? kSecAttrKeyClassPrivate : kSecAttrKeyClassPublic]
        guard let key = SecKeyCreateWithData(der as CFData, attributes as CFDictionary, nil),
              let attrs = SecKeyCopyAttributes(key) as? [String: Any],
              attrs[kSecAttrKeySizeInBits as String] as? Int == 2048 else { throw RecorderAuthError.invalidKey }
        return key
    }

    private struct DERReader {
        let data: Data
        var offset = 0
        var isAtEnd: Bool { offset == data.count }
        mutating func read(tag: UInt8) throws -> Data {
            let bytes = Array(data)
            guard offset + 2 <= bytes.count, bytes[offset] == tag else { throw RecorderAuthError.invalidKey }
            offset += 1
            let first = Int(bytes[offset]); offset += 1
            var length = first
            if first >= 128 {
                let count = first & 127
                guard (1...3).contains(count), offset + count <= bytes.count else { throw RecorderAuthError.invalidKey }
                length = 0
                for _ in 0..<count { length = length * 256 + Int(bytes[offset]); offset += 1 }
                guard length >= 128 else { throw RecorderAuthError.invalidKey }
            }
            guard length <= bytes.count - offset else { throw RecorderAuthError.invalidKey }
            defer { offset += length }
            return Data(bytes[offset..<offset + length])
        }
    }
}
