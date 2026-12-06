import Foundation

/// Frozen, credential-free completion event. Persist before attempting delivery.
struct SkillCompletion: Codable {
    struct Segment: Codable {
        let id: Int
        let start: Double
        let text: String
        let recording_id: String
        let title: String
    }
    struct Input: Codable {
        let recordingID: String
        let title: String
        let duration: Double
        let segments: [Segment]
        let excerpts: Bool
    }
    let eventID: String
    let deviceID: String
    let input: Input

    static func make(eventID: String, deviceID: String, recordingID: String, title: String,
                     duration: Double, passages: [(start: Double, text: String)]) -> SkillCompletion? {
        var title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if title.isEmpty { title = "Recording" }
        while title.utf16.count > 80 { title.removeLast() }
        if title.isEmpty { title = "Recording" }
        let valid = passages.enumerated().filter { !$0.element.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        guard !valid.isEmpty else { return nil }
        let fullBytes = valid.reduce(0) { $0 + $1.element.text.utf8.count + title.utf8.count }
        let complete = valid.count <= 120 && fullBytes <= 8000
        let count = complete ? valid.count : min(40, valid.count, max(1, 8000 / (title.utf8.count + 32)))
        var segments: [Segment] = []
        // Long recordings are sampled across their duration, never silently described as complete.
        for n in 0..<count {
            let index = complete || count == 1 ? n : n * (valid.count - 1) / (count - 1)
            let passage = valid[index]
            var text = passage.element.text
            if !complete {
                let budget = max(1, 8000 / count - title.utf8.count)
                var prefix = ""
                for scalar in text.unicodeScalars {
                    if prefix.utf8.count + String(scalar).utf8.count > budget { break }
                    prefix.unicodeScalars.append(scalar)
                }
                text = prefix
            }
            if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                segments.append(Segment(id: passage.offset, start: passage.element.start, text: text,
                                        recording_id: recordingID, title: title))
            }
        }
        guard !segments.isEmpty else { return nil }
        return SkillCompletion(eventID: eventID, deviceID: deviceID,
                               input: Input(recordingID: recordingID, title: title, duration: duration,
                                            segments: segments, excerpts: !complete))
    }
}
