import AVFoundation
import Foundation

@main struct ProcessingPCMTests {
    static func main() throws {
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        let file = try AVAudioFile(forReading: url, commonFormat: .pcmFormatInt16, interleaved: true)
        let whole = try ProcessingPCM.read(file, frames: AVAudioFrameCount(file.length))
        precondition(whole.count == Int(file.length) * 2)
        precondition(file.framePosition == file.length)
        file.framePosition = 0
        let split = AVAudioFrameCount(file.length / 2 + 7)
        let first = try ProcessingPCM.read(file, frames: split)
        let second = try ProcessingPCM.read(file, frames: AVAudioFrameCount(file.length) - split)
        precondition(first + second == whole, "Chunk boundaries must not lose or repeat samples")
        do {
            _ = try ProcessingPCM.read(file, frames: 1)
            fatalError("Reading beyond EOF must fail")
        } catch ProcessingPCM.ReadError.unexpectedEnd {}
        let empty = try ProcessingPCM.read(file, frames: 0)
        precondition(empty.isEmpty)
        print("PCM read preserves every frame across short reads and chunk boundaries; EOF is handled.")
    }
}
