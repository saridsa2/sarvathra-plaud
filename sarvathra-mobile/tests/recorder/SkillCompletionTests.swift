import Foundation

@main struct SkillCompletionTests {
    static func main() throws {
        func make(_ passages: [(start: Double, text: String)], title: String = "Planning") -> SkillCompletion? {
            SkillCompletion.make(eventID: "event", deviceID: "device", recordingID: "recording", title: title, duration: 3600, passages: passages)
        }
        precondition(make([]) == nil)
        precondition(make([(0, "   ")]) == nil)
        let short = make([(0, ""), (3, "Maya reviews Friday."), (10, "Budget approved.")])!
        precondition(short.input.segments.map(\.id) == [1, 2])
        precondition(!short.input.excerpts)
        let data = try JSONEncoder().encode(short)
        let restored = try JSONDecoder().decode(SkillCompletion.self, from: data)
        precondition(restored.eventID == short.eventID && restored.input.segments[1].text == "Budget approved.")
        let long = (0..<500).map { (start: Double($0), text: String(repeating: "日本語 Recording decisions. ", count: 50)) }
        let sampled = make(long, title: String(repeating: "🦊", count: 100))!
        precondition(sampled.input.title.utf16.count <= 80)
        precondition(sampled.input.excerpts)
        precondition(sampled.input.segments.first!.id == 0 && sampled.input.segments.last!.id == 499)
        precondition(sampled.input.segments.count <= 120)
        precondition(sampled.input.segments.reduce(0) { $0 + $1.text.utf8.count + $1.title.utf8.count } <= 8000)
        for segment in sampled.input.segments { precondition(long[segment.id].text.hasPrefix(segment.text)) }
        let cjk = make(long, title: String(repeating: "文", count: 100))!
        precondition(cjk.input.segments.reduce(0) { $0 + $1.text.utf8.count + $1.title.utf8.count } <= 8000)
        precondition(cjk.input.segments.last!.id == 499)
        let single = make([(0, String(repeating: "Long statement. ", count: 2000))])!
        precondition(single.input.excerpts && single.input.segments.count == 1)
        precondition(single.input.segments[0].text.utf8.count + single.input.title.utf8.count <= 8000)
        print("Skill completion payload checks passed: identity, silence, provenance, UTF-8 bounds, full and sampled coverage.")
    }
}
