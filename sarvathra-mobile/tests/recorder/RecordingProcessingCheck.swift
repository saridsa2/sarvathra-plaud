import AVFoundation
import Foundation

/// Run against a synthetic WAV; exercises the same conversion used by uploads.
@main struct RecordingProcessingCheck {
    static func main() throws {
        let input = URL(fileURLWithPath: CommandLine.arguments[1])
        let output = URL(fileURLWithPath: CommandLine.arguments[2])
        let original = try AVAudioFile(forReading: input)
        let duration = Double(original.length) / original.processingFormat.sampleRate
        try RecordingProcessing.resample(input, to: output)
        let result = try AVAudioFile(forReading: output, commonFormat: .pcmFormatInt16, interleaved: true)
        precondition(result.processingFormat.sampleRate == 16000)
        precondition(result.processingFormat.channelCount == 1)
        precondition(abs(Double(result.length) / 16000 - duration) < 0.002)
        let buffer = AVAudioPCMBuffer(pcmFormat: result.processingFormat, frameCapacity: AVAudioFrameCount(result.length))!
        try result.read(into: buffer)
        let samples = UnsafeBufferPointer(start: buffer.int16ChannelData![0], count: Int(buffer.frameLength))
        precondition(samples.contains { abs(Int($0)) > 100 })
        let pcm = Data(bytes: buffer.int16ChannelData![0], count: Int(buffer.frameLength) * 2)
        let upload = RecordingProcessing.wav(pcm)
        precondition(upload.count == pcm.count + 44)
        precondition(String(data: upload.prefix(4), encoding: .utf8) == "RIFF")
        let short = "Maya will buy seeds."
        precondition(RecordingProcessing.metadataText(short).text == short)
        for text in [String(repeating: "A meeting about tomatoes. ", count: 1000),
                     String(repeating: "नमस्ते 👨‍👩‍👧‍👦 世界 ", count: 1000)] {
            let sampled = RecordingProcessing.metadataText(text)
            precondition(sampled.sampled && sampled.text.utf8.count <= 12000)
        }
        print("PCM16 mono 16 kHz conversion preserved duration and audible signal; upload header and multilingual excerpt bounds passed.")
    }
}
