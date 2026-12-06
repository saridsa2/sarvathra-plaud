import SwiftUI

struct ConversationDetail: View {
    let conversation: Conversation
    @ViewState private var pane = "Overview"

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                VStack(alignment: .leading, spacing: 12) {
                    Eyebrow(text: conversation.category)
                    Text(conversation.title)
                        .font(.system(size: 34, weight: .regular, design: .serif)).tracking(-0.8)
                    Text(conversation.date).font(.subheadline).foregroundStyle(Palette.secondary)
                }
                VStack(spacing: 12) {
                    Waveform(active: false, color: Palette.secondary)
                    HStack {
                        Label("Sample recording", systemImage: "waveform")
                        Spacer()
                        Text(conversation.duration).monospacedDigit()
                    }.font(.caption).foregroundStyle(Palette.secondary)
                    Text("Audio playback will be available with imported recordings.")
                        .font(.caption).foregroundStyle(Palette.secondary)
                }.padding(20).background(Palette.sage.opacity(0.55), in: RoundedRectangle(cornerRadius: 24))

                Picker("Conversation content", selection: $pane) {
                    Text("Overview").tag("Overview")
                    Text("Transcript").tag("Transcript")
                }.pickerStyle(.segmented)

                if pane == "Overview" {
                    VStack(alignment: .leading, spacing: 12) {
                        Eyebrow(text: "The essence")
                        Text(conversation.summary).font(.body).lineSpacing(7)
                            .textSelection(.enabled)
                    }
                    VStack(alignment: .leading, spacing: 16) {
                        Eyebrow(text: "Worth keeping")
                        if conversation.highlights.isEmpty {
                            Text("No highlights saved for this conversation.").foregroundStyle(Palette.secondary)
                        }
                        ForEach(Array(conversation.highlights.enumerated()), id: \.offset) { _, text in
                            HStack(alignment: .top, spacing: 12) {
                                Image(systemName: "bookmark.fill").foregroundStyle(Palette.accent)
                                Text(text).lineSpacing(4)
                            }.padding(18).frame(maxWidth: .infinity, alignment: .leading)
                                .background(.white, in: RoundedRectangle(cornerRadius: 18))
                        }
                    }
                } else {
                    ForEach(conversation.transcript) { line in
                        TranscriptBlock(line: line).textSelection(.enabled)
                    }
                }
                DemoBanner()
            }.padding(24)
        }
        .foregroundStyle(Palette.ink).background(Palette.background)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
    }
}
