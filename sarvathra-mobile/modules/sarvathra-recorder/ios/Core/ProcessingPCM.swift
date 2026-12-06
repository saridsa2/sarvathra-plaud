import AVFoundation
import Foundation

enum ProcessingPCM {
    enum ReadError: Error { case invalidFormat, unexpectedEnd }

    /// AVAudioFile can return fewer frames than requested before reaching EOF.
    static func read(_ file: AVAudioFile, frames: AVAudioFrameCount) throws -> Data {
        guard file.processingFormat.commonFormat == .pcmFormatInt16,
              file.processingFormat.channelCount == 1 else { throw ReadError.invalidFormat }
        guard frames > 0 else { return Data() }
        guard Int64(frames) <= file.length - file.framePosition else { throw ReadError.unexpectedEnd }
        guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat,
                                           frameCapacity: min(frames, 16384)) else { throw ReadError.invalidFormat }
        var remaining = frames
        var pcm = Data()
        pcm.reserveCapacity(Int(frames) * 2)
        while remaining > 0 {
            try file.read(into: buffer, frameCount: min(remaining, buffer.frameCapacity))
            guard buffer.frameLength > 0, let channel = buffer.int16ChannelData?[0] else { throw ReadError.unexpectedEnd }
            pcm.append(Data(bytes: channel, count: Int(buffer.frameLength) * 2))
            remaining -= buffer.frameLength
        }
        return pcm
    }
}
