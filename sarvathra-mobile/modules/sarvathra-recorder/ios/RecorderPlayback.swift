import AVFoundation
import Foundation

/// Ogg is the archival format; AVPlayer receives a local PCM WAV derivative.
/// The native decoder runs away from the main queue and never changes the original.
actor RecorderPlayback {
    static let shared = RecorderPlayback()

    func prepare(id: String) throws -> [String: Any] {
        guard let original = RecorderAudioStore.saved().first(where: { $0.id == id }) else {
            throw PlaybackError.missingRecording
        }
        let folder = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("RecorderPlayback-v1", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let output = folder.appendingPathComponent(original.url.deletingPathExtension().lastPathComponent).appendingPathExtension("wav")
        if !FileManager.default.fileExists(atPath: output.path) {
            try Self.convert(original.url, to: output)
        }
        let audio = try AVAudioFile(forReading: output)
        return ["uri": output.absoluteString, "duration": Double(audio.length) / audio.processingFormat.sampleRate]
    }

    enum PlaybackError: LocalizedError {
        case missingRecording, unsupported, corrupt, decoding
        var errorDescription: String? {
            switch self {
            case .missingRecording: "This recording is no longer on the phone. Download it again."
            case .unsupported: "This recording uses an unsupported audio format."
            case .corrupt: "The recording is incomplete or damaged. Download it again."
            case .decoding: "The audio could not be prepared for playback."
            }
        }
    }

    struct OpusStream {
        let channels: UInt32
        let preSkip: Int64
        let frames: Int64
        let gain: Float
        let packets: [Data]
        let encodedFrames: Int64
    }

    /// validateOgg checks CRCs, sequence numbers, continuations, EOS and the supported mapping.
    /// Demux only the Opus stream; Note Pro also interleaves a vendor metadata stream.
    static func demux(_ data: Data) throws -> OpusStream {
        _ = try RecorderAudio.validateOgg(data)
        let b = Array(data)
        var offset = 0, streamID: UInt32?, header: Data?, partial = Data(), packets = [Data]()
        var packetNumber = 0, encodedFrames: Int64 = 0
        var origin: Int64?, finalGranule: Int64 = 0
        while offset < b.count {
            let segments = Int(b[offset + 26]), body = offset + 27 + segments
            let id = RecorderTransfer.read32(b, offset + 14)
            let end = body + b[offset + 27..<body].reduce(0) { $0 + Int($1) }
            if b[offset + 5] & 2 != 0, end - body >= 19,
               Data(b[body..<body + 8]) == Data("OpusHead".utf8) { streamID = id }
            if id == streamID {
                var cursor = body
                for length in b[offset + 27..<body] {
                    partial.append(contentsOf: b[cursor..<cursor + Int(length)])
                    cursor += Int(length)
                    guard partial.count <= 65_536 else { throw PlaybackError.corrupt }
                    if length < 255 {
                        if packetNumber == 0 { header = partial }
                        else if packetNumber > 1 {
                            encodedFrames += Int64(try packetFrames(partial))
                            packets.append(partial)
                        }
                        packetNumber += 1
                        partial = Data()
                    }
                }
            }
            if id == streamID, packetNumber > 2 {
                let granule = (0..<8).reduce(UInt64(0)) { $0 | UInt64(b[offset + 6 + $1]) << ($1 * 8) }
                if granule != UInt64.max, granule <= UInt64(Int64.max) {
                    if origin == nil { origin = max(0, Int64(granule) - encodedFrames) }
                    if b[offset + 5] & 4 != 0 { finalGranule = Int64(granule) }
                }
            }
            offset = end
        }
        guard let header, header.count == 19, !packets.isEmpty, partial.isEmpty else { throw PlaybackError.corrupt }
        let preSkip = Int64(header[10]) | (Int64(header[11]) << 8)
        let gainQ8 = Int16(bitPattern: UInt16(header[16]) | UInt16(header[17]) << 8)
        let frames = finalGranule - (origin ?? 0) - preSkip
        guard frames > 0, frames + preSkip <= encodedFrames else { throw PlaybackError.corrupt }
        return OpusStream(channels: UInt32(header[9]), preSkip: preSkip, frames: frames,
                          gain: Float(pow(10, Double(gainQ8) / (256 * 20))), packets: packets, encodedFrames: encodedFrames)
    }

    // RFC 6716 section 3.1: TOC configuration and frame count (maximum 120 ms).
    static func packetFrames(_ data: Data) throws -> UInt32 {
        guard let toc = data.first else { throw PlaybackError.corrupt }
        let perFrame: UInt32
        if toc & 0x80 != 0 { perFrame = 120 << ((toc >> 3) & 3) }
        else if toc & 0x60 == 0x60 { perFrame = toc & 8 != 0 ? 960 : 480 }
        else { let mode = (toc >> 3) & 3; perFrame = mode == 3 ? 2880 : 480 << mode }
        let count: UInt32
        switch toc & 3 {
        case 0: count = 1
        case 1, 2: count = 2
        default:
            guard data.count >= 2 else { throw PlaybackError.corrupt }
            count = UInt32(data[data.startIndex + 1] & 63)
        }
        guard count > 0, count * perFrame <= 5760 else { throw PlaybackError.corrupt }
        return count * perFrame
    }

    static func convert(_ input: URL, to output: URL) throws {
        let stream = try demux(Data(contentsOf: input, options: .mappedIfSafe))
        let scratch = output.deletingLastPathComponent().appendingPathComponent(UUID().uuidString).appendingPathExtension("caf")
        let staging = output.deletingLastPathComponent().appendingPathComponent(UUID().uuidString).appendingPathExtension("wav")
        defer {
            try? FileManager.default.removeItem(at: scratch)
            try? FileManager.default.removeItem(at: staging)
        }
        try decode(stream, to: scratch)
        let decoded = try AVAudioFile(forReading: scratch)
        // Core Audio can consume codec priming internally. Determine its actual removal
        // from the packet frame count instead of assuming a fixed decoder delay.
        let removedPriming = stream.encodedFrames - decoded.length
        guard removedPriming >= 0, removedPriming <= max(stream.preSkip, 120) else { throw PlaybackError.decoding }
        decoded.framePosition = max(0, stream.preSkip - removedPriming)
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48_000,
                                      AVNumberOfChannelsKey: stream.channels, AVLinearPCMBitDepthKey: 16,
                                      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false]
        var destination: AVAudioFile? = try AVAudioFile(forWriting: staging, settings: settings)
        try protect(staging)
        guard let pcm = AVAudioPCMBuffer(pcmFormat: decoded.processingFormat, frameCapacity: 8192) else { throw PlaybackError.decoding }
        // Some recorder files declare zero pre-skip. Core Audio still removes its
        // codec priming; expose the actual playable length rather than adding silence.
        var remaining = min(stream.frames - max(0, removedPriming - stream.preSkip), decoded.length - decoded.framePosition)
        guard remaining > 0 else { throw PlaybackError.decoding }
        while remaining > 0 {
            try Task.checkCancellation()
            try decoded.read(into: pcm, frameCount: AVAudioFrameCount(min(8192, remaining)))
            guard pcm.frameLength > 0 else { throw PlaybackError.decoding }
            if stream.gain != 1, let channels = pcm.floatChannelData {
                for channel in 0..<Int(stream.channels) {
                    for frame in 0..<Int(pcm.frameLength) { channels[channel][frame] *= stream.gain }
                }
            }
            try destination?.write(from: pcm)
            remaining -= Int64(pcm.frameLength)
        }
        destination = nil // Finalize the WAV header before publishing the cache entry.
        try FileManager.default.moveItem(at: staging, to: output)
    }

    private static func protect(_ url: URL) throws {
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
        #endif
    }

    private static func decode(_ stream: OpusStream, to url: URL) throws {
        var description = AudioStreamBasicDescription(mSampleRate: 48_000, mFormatID: kAudioFormatOpus,
            mFormatFlags: 0, mBytesPerPacket: 0, mFramesPerPacket: 0, mBytesPerFrame: 0,
            mChannelsPerFrame: stream.channels, mBitsPerChannel: 0, mReserved: 0)
        guard let input = AVAudioFormat(streamDescription: &description),
              let output = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: stream.channels),
              let converter = AVAudioConverter(from: input, to: output),
              let pcm = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: 5760) else { throw PlaybackError.unsupported }
        let file = try AVAudioFile(forWriting: url, settings: output.settings)
        try protect(url)
        var index = 0
        while true {
            try Task.checkCancellation()
            var error: NSError?
            let status = converter.convert(to: pcm, error: &error) { _, status in
                guard index < stream.packets.count else { status.pointee = .endOfStream; return nil }
                let bytes = stream.packets[index]; index += 1
                let packet = AVAudioCompressedBuffer(format: input, packetCapacity: 1, maximumPacketSize: bytes.count)
                bytes.withUnsafeBytes { packet.data.copyMemory(from: $0.baseAddress!, byteCount: bytes.count) }
                packet.byteLength = UInt32(bytes.count); packet.packetCount = 1
                packet.packetDescriptions!.pointee = AudioStreamPacketDescription(mStartOffset: 0,
                    mVariableFramesInPacket: (try? packetFrames(bytes)) ?? 0, mDataByteSize: UInt32(bytes.count))
                status.pointee = .haveData
                return packet
            }
            if let error { throw error }
            if pcm.frameLength > 0 { try file.write(from: pcm) }
            if status == .endOfStream { break }
            guard status != .error, pcm.frameLength > 0 else { throw PlaybackError.decoding }
        }
    }
}
