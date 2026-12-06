import SwiftUI
import Combine

struct LiveSessionView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @ViewState private var seconds = 0
    @ViewState private var paused = false
    @ViewState private var highlighted: [String] = []
    @ViewState private var showFinish = false
    @ViewState private var showDraft = false
    @ViewState private var draftSaved = false
    @ViewState private var selectedPane = "Transcript"
    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()
    private var visibleLines: [TranscriptLine] {
        Array(DemoContent.liveLines.prefix(min(DemoContent.liveLines.count, 1 + seconds / 8)))
    }
    private var followupEnabled: Bool { store.agents.first { $0.id == "followup" }?.enabled == true }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button { showFinish = true } label: {
                    Image(systemName: "xmark").font(.body.weight(.medium)).frame(width: 44, height: 44)
                }.accessibilityLabel("End demo session")
                Spacer()
                Label(paused ? "PAUSED" : "LISTENING", systemImage: paused ? "pause.fill" : "circle.fill")
                    .font(.system(.caption2, design: .monospaced).weight(.medium)).tracking(2)
                    .foregroundStyle(paused ? Palette.secondary : Palette.accent)
                Spacer()
                Text(String(format: "%02d:%02d", seconds / 60, seconds % 60))
                    .font(.system(.subheadline, design: .monospaced)).monospacedDigit()
            }.padding(.horizontal, 16).padding(.top, 8)

            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        VStack(alignment: .leading, spacing: 9) {
                            Eyebrow(text: "Live session · demo")
                            Text("A new direction").font(.system(size: 32, weight: .regular, design: .serif)).tracking(-0.7)
                            Text("Sample transcript · simulated audio")
                                .font(.caption).foregroundStyle(Palette.secondary)
                        }
                        Waveform(active: !paused)
                        Picker("Session content", selection: $selectedPane) {
                            Text("Transcript").tag("Transcript")
                            Text("Highlights (\(highlighted.count))").tag("Highlights")
                        }.pickerStyle(.segmented)
                        if selectedPane == "Transcript" {
                            ForEach(visibleLines) { line in TranscriptBlock(line: line) }
                            if !paused && visibleLines.count < DemoContent.liveLines.count {
                                HStack(spacing: 5) {
                                    ForEach(0..<3) { _ in Circle().fill(Palette.accent.opacity(0.4)).frame(width: 5, height: 5) }
                                    Text("Next sample phrase…").font(.caption).foregroundStyle(Palette.secondary).padding(.leading, 4)
                                }.accessibilityLabel("Waiting for next sample phrase")
                            }
                        } else if highlighted.isEmpty {
                            EmptyState(title: "Keep a moment", detail: "Tap Highlight to save the latest thought here.", symbol: "bookmark")
                        } else {
                            ForEach(Array(highlighted.enumerated()), id: \.offset) { _, text in
                                Label { Text(text).lineSpacing(4) } icon: { Image(systemName: "bookmark.fill").foregroundStyle(Palette.accent) }
                                    .padding(18).background(.white, in: RoundedRectangle(cornerRadius: 18))
                            }
                        }
                        if seconds >= 24 && followupEnabled {
                            VStack(alignment: .leading, spacing: 12) {
                                Label("A next step, noticed", systemImage: "sparkles").font(.subheadline.weight(.semibold))
                                Text("Make an outline of the first version tomorrow morning.").font(.subheadline).foregroundStyle(Palette.secondary)
                                Button(draftSaved ? "Draft saved" : "Review draft") { showDraft = true }
                                    .font(.subheadline.weight(.semibold)).disabled(draftSaved)
                            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
                                .background(Palette.sage.opacity(0.65), in: RoundedRectangle(cornerRadius: 20))
                        }
                        Color.clear.frame(height: 1).id("bottom")
                    }.padding(24)
                }
                .onChange(of: visibleLines.count) { _, _ in
                    if selectedPane == "Transcript" { withAnimation { proxy.scrollTo("bottom", anchor: .bottom) } }
                }
            }
            VStack(spacing: 14) {
                HStack(spacing: 14) {
                    Button {
                        if let latest = visibleLines.last?.text, !highlighted.contains(latest) { highlighted.append(latest) }
                    } label: {
                        Label("Highlight", systemImage: "bookmark").font(.subheadline.weight(.medium))
                            .frame(maxWidth: .infinity, minHeight: 56).background(.white, in: RoundedRectangle(cornerRadius: 18))
                    }
                    Button { paused.toggle() } label: {
                        Image(systemName: paused ? "play.fill" : "pause.fill").font(.title3)
                            .frame(width: 56, height: 56).background(Palette.sage, in: Circle())
                    }.accessibilityLabel(paused ? "Resume demo" : "Pause demo")
                    Button { showFinish = true } label: {
                        Image(systemName: "stop.fill").font(.title3).foregroundStyle(.white)
                            .frame(width: 56, height: 56).background(Palette.accent, in: Circle())
                    }.accessibilityLabel("Finish and save session")
                }.buttonStyle(.plain)
                Text("Demo session · changes stay in this preview")
                    .font(.caption2).foregroundStyle(Palette.secondary)
            }.padding(.horizontal, 24).padding(.vertical, 16)
                .background(Palette.background.shadow(color: .black.opacity(0.04), radius: 15, y: -5))
        }
        .foregroundStyle(Palette.ink).background(Palette.background)
        .onReceive(timer) { _ in if !paused && !showFinish && !showDraft { seconds += 1 } }
        .confirmationDialog("Finish this demo session?", isPresented: $showFinish, titleVisibility: .visible) {
            Button("Save conversation") {
                store.saveSession(seconds: seconds, lines: visibleLines, highlights: highlighted)
                dismiss()
            }
            Button("Discard demo", role: .destructive) { dismiss() }
            Button("Keep listening", role: .cancel) {}
        }
        .sheet(isPresented: $showDraft) {
            DraftReviewView { text in store.drafts.insert(SavedDraft(text: text), at: 0); draftSaved = true }
        }
    }
}

struct DraftReviewView: View {
    @Environment(\.dismiss) private var dismiss
    @ViewState private var text = "Outline the first version of Sarvathra tomorrow morning. Focus on capture, a live transcript, and one useful next step."
    let onSave: (String) -> Void
    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 22) {
                Eyebrow(text: "The follow-through · sample suggestion")
                Text("A thought into a next step.").font(.system(.title, design: .serif))
                TextEditor(text: $text).scrollContentBackground(.hidden)
                    .padding(12).frame(minHeight: 140, maxHeight: 220)
                    .background(.white, in: RoundedRectangle(cornerRadius: 18))
                    .accessibilityLabel("Edit draft")
                Text("Saved drafts appear in Agents. You choose what happens next.")
                    .font(.subheadline).foregroundStyle(Palette.secondary)
                PrimaryButton(title: "Save draft", symbol: "checkmark") { onSave(text); dismiss() }
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Spacer()
            }.padding(24).background(Palette.background)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }.presentationDetents([.large])
    }
}
