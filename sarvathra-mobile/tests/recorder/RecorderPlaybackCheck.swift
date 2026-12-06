import Foundation

@main struct RecorderPlaybackCheck {
    static func main() throws {
        let input = URL(fileURLWithPath: CommandLine.arguments[1])
        let output = URL(fileURLWithPath: CommandLine.arguments[2])
        do {
            try RecorderPlayback.convert(input, to: output)
        } catch {
            fputs("Playback conversion rejected: \(error.localizedDescription)\n", stderr)
            exit(1)
        }
    }
}
