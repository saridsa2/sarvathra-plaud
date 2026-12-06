import Foundation

/// Identifiers observed in Android 4.5.0, defpackage/gp3.java.
/// They identify a candidate transport, not an authenticated Plaud device.
enum RecorderProtocol {
    static let service = "1910"
    // gp3 defines IDs; d34.I/P writes gp3.c and d34.J subscribes gp3.b.
    static let command = "2BB1"
    static let response = "2BB0"
    static let batteryService = "180F"
    static let batteryLevel = "2A19"
    static let informationService = "180A"
    static let informationFields = ["2A29": "Manufacturer", "2A24": "Model", "2A27": "Hardware", "2A26": "Firmware"]

    struct Advertisement: Equatable {
        let companyID: UInt16
        let project: Int
        let serial: String
        let protocolVersion: Int
        let bindingByte: UInt8
    }

    /// The compact Note Pro layout from nk3's scan parser. CoreBluetooth includes
    /// the two-byte company ID; Android's manufacturer payload excludes it.
    /// A parsed serial identifies an advertisement, not cryptographic ownership.
    static func noteProAdvertisement(_ data: Data?) -> Advertisement? {
        guard let data else { return nil }
        let bytes = Array(data)
        guard bytes.count >= 6, bytes[2] == 2 else { return nil }
        let project = Int(bytes[3]) | (Int(bytes[4]) << 8)
        guard project == 881 || project == 883 else { return nil }
        let versionLength = Int(bytes[5])
        guard (2...5).contains(versionLength), bytes.count > 6 + versionLength,
              (65...90).contains(bytes[6]) else { return nil }
        let serialLengthOffset = 6 + versionLength
        guard bytes[serialLengthOffset] == 8 else { return nil }
        let serialStart = serialLengthOffset + 1
        let serialEnd = serialStart + 8
        guard bytes.count >= serialEnd + 3 else { return nil }
        let serial = bytes[serialStart..<serialEnd].map { String(format: "%02X", $0) }.joined()
        guard serial.hasPrefix(String(project)) else { return nil }
        return Advertisement(companyID: UInt16(bytes[0]) | (UInt16(bytes[1]) << 8), project: project,
                             serial: serial, protocolVersion: Int(bytes[serialEnd + 1]) | (Int(bytes[serialEnd + 2]) << 8),
                             bindingByte: bytes[serialEnd])
    }

    struct Endpoint {
        let service: String
        let characteristic: String
        let writable: Bool
        let notifiable: Bool
    }

    static func hasTransport(endpoints: [Endpoint]) -> Bool {
        let endpoints = endpoints.filter { normalizedUUID($0.service) == service }
        return hasTransport(
            commandWritable: endpoints.contains { normalizedUUID($0.characteristic) == command && $0.writable },
            responseNotifiable: endpoints.contains { normalizedUUID($0.characteristic) == response && $0.notifiable }
        )
    }

    static func deviceInformation(_ data: Data) -> String? {
        guard !data.isEmpty, data.count <= 256, let text = String(data: data, encoding: .utf8) else { return nil }
        let cleaned = text.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }
        let value = String(String.UnicodeScalarView(cleaned)).trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }

    static func normalizedUUID(_ value: String) -> String {
        let upper = value.uppercased()
        if upper.count == 36, upper.hasPrefix("0000"), upper.hasSuffix("-0000-1000-8000-00805F9B34FB") {
            return String(upper.dropFirst(4).prefix(4))
        }
        return upper
    }

    static func isCandidate(name: String, services: [String]) -> Bool {
        name.localizedCaseInsensitiveContains("plaud") || services.contains { normalizedUUID($0) == service }
    }

    static func batteryPercent(_ data: Data) -> Int? {
        guard data.count == 1, let byte = data.first, byte <= 100 else { return nil }
        return Int(byte)
    }

    static func hasTransport(commandWritable: Bool, responseNotifiable: Bool) -> Bool {
        commandWritable && responseNotifiable
    }
}

/// Protocol 20 pre-authentication framing derived from puj/pj3/d34. This codec
/// is intentionally independent of Bluetooth and never creates credentials.
enum Protocol20Packets {
    enum PacketError: Error { case invalidPayload, invalidFragment, inconsistentFragments, conflictingDuplicate, tooLarge }

    static func signatureFragments(_ signature: Data) throws -> [Data] {
        try fragments(command: 0xFE10, payload: signature)
    }

    static func publicKeyFragments(_ keyText: Data) throws -> [Data] {
        try fragments(command: 0xFE12, payload: keyText)
    }

    private static func fragments(command: UInt16, payload: Data) throws -> [Data] {
        guard !payload.isEmpty, payload.count <= 4096 else { throw PacketError.invalidPayload }
        let bytes = Array(payload)
        let count = (bytes.count + 99) / 100
        return (0..<count).map { index in
            Data([UInt8(command & 0xff), UInt8(command >> 8), UInt8(count), UInt8(index)]) +
                Data(bytes[index * 100..<min((index + 1) * 100, bytes.count)])
        }
    }

    struct SessionResponseAssembler {
        private var total: Int?
        private var parts: [Int: Data] = [:]

        /// Returns the complete RSA-encrypted response once, tolerating identical
        /// duplicates and out-of-order delivery. A fresh assembler is required for
        /// each connection; callers must impose a handshake timeout.
        private(set) var completed = false
        mutating func append(_ packet: Data) throws -> Data? {
            let bytes = Array(packet)
            guard bytes.count > 4, bytes[0] == 0x12, bytes[1] == 0xFE,
                  bytes[2] > 0, bytes[2] <= 41, bytes[3] < bytes[2] else { throw PacketError.invalidFragment }
            let count = Int(bytes[2]), index = Int(bytes[3])
            guard total == nil || total == count else { throw PacketError.inconsistentFragments }
            let part = Data(bytes.dropFirst(4))
            guard part.count <= 512 else { throw PacketError.tooLarge }
            if let existing = parts[index], existing != part { throw PacketError.conflictingDuplicate }
            if completed { return nil }
            let previousSize = parts[index]?.count ?? 0
            guard parts.values.reduce(0, { $0 + $1.count }) - previousSize + part.count <= 4096 else { throw PacketError.tooLarge }
            total = count
            parts[index] = part
            guard parts.count == count else { return nil }
            completed = true
            return (0..<count).reduce(into: Data()) { result, index in result.append(parts[index]!) }
        }
    }
}
