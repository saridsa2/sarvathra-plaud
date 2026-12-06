import SwiftUI

struct AgentsView: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 30) {
                    VStack(alignment: .leading, spacing: 14) {
                        Eyebrow(text: "Your agents")
                        Text("Quiet help.\nAt the right moment.")
                            .font(.system(size: 36, weight: .regular, design: .serif)).tracking(-1)
                        Text("Choose what to notice. Keep the final say.")
                            .font(.subheadline).foregroundStyle(Palette.secondary)
                    }
                    VStack(alignment: .leading, spacing: 18) {
                        Eyebrow(text: "During a conversation")
                        ForEach($store.agents) { $agent in
                            VStack(alignment: .leading, spacing: 12) {
                                HStack {
                                    Image(systemName: agent.symbol).font(.title3)
                                        .frame(width: 44, height: 44)
                                        .background(Palette.sage, in: RoundedRectangle(cornerRadius: 14))
                                    Spacer()
                                    Toggle(agent.title, isOn: $agent.enabled)
                                        .labelsHidden().tint(Palette.ink)
                                }
                                Text(agent.title).font(.headline)
                                Text(agent.detail).font(.subheadline).foregroundStyle(Palette.secondary)
                                Text(agent.id == "followup" ? "Try this in a demo session" : "Preview preference · agent coming later")
                                    .font(.caption).foregroundStyle(Palette.secondary)
                            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
                                .background(.white, in: RoundedRectangle(cornerRadius: 24))
                        }
                    }
                    VStack(alignment: .leading, spacing: 16) {
                        HStack {
                            Text("Ready for your attention").font(.system(.title3, design: .serif))
                            Spacer()
                            Text("\(store.drafts.count)").font(.caption.monospacedDigit()).foregroundStyle(Palette.secondary)
                        }
                        if store.drafts.isEmpty {
                            EmptyState(title: "Room for the next step", detail: "Review an agent suggestion during a demo session to save your first draft.", symbol: "text.badge.checkmark")
                        } else {
                            ForEach(store.drafts) { draft in
                                VStack(alignment: .leading, spacing: 16) {
                                    Label("Saved draft", systemImage: "checkmark.circle").font(.caption).foregroundStyle(Palette.accent)
                                    Text(draft.text).lineSpacing(5).textSelection(.enabled)
                                    Button("Remove draft", role: .destructive) {
                                        store.drafts.removeAll { $0.id == draft.id }
                                    }.font(.caption)
                                }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
                                    .background(Palette.sage.opacity(0.5), in: RoundedRectangle(cornerRadius: 20))
                            }
                        }
                    }
                    DemoBanner()
                }.padding(24)
            }.foregroundStyle(Palette.ink).background(Palette.background)
                .toolbar(.hidden, for: .navigationBar)
        }
    }
}
