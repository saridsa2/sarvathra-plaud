import SwiftUI

struct RootView: View {
    var body: some View {
        TabView {
            LibraryView()
                .tabItem { Label("Conversations", systemImage: "waveform") }
            AgentsView()
                .tabItem { Label("Agents", systemImage: "sparkles") }
            ConnectView()
                .tabItem { Label("Connect", systemImage: "point.3.connected.trianglepath.dotted") }
        }
    }
}

struct LibraryView: View {
    @EnvironmentObject private var store: AppStore
    @ViewState private var query = ""
    @ViewState private var category = "All"
    @ViewState private var showSession = false
    private let categories = ["All", "Work", "Ideas", "Personal"]
    private var filtered: [Conversation] {
        store.conversations.filter {
            (category == "All" || $0.category == category) &&
            (query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) || $0.summary.localizedCaseInsensitiveContains(query))
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    HStack(alignment: .center) {
                        VStack(alignment: .leading, spacing: 7) {
                            Eyebrow(text: "Sarvathra")
                            Text("Be here.\nKeep the thought.")
                                .font(.system(size: 36, weight: .regular, design: .serif))
                                .tracking(-1).foregroundStyle(Palette.ink)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "asterisk")
                            .font(.system(size: 42, weight: .ultraLight))
                            .rotationEffect(.degrees(15)).foregroundStyle(Palette.accent)
                            .accessibilityHidden(true)
                    }
                    VStack(alignment: .leading, spacing: 20) {
                        HStack {
                            Label("A space to think out loud", systemImage: "waveform")
                                .font(.subheadline.weight(.medium))
                            Spacer()
                        }
                        Waveform(active: false, color: Palette.ink)
                        PrimaryButton(title: "Try a live session", symbol: "mic.fill", color: Palette.accent) { showSession = true }
                        DemoBanner().frame(maxWidth: .infinity)
                    }
                    .padding(22).background(Palette.sage.opacity(0.62), in: RoundedRectangle(cornerRadius: 28))

                    VStack(alignment: .leading, spacing: 17) {
                        HStack {
                            Text("Your conversations").font(.title2.weight(.semibold)).tracking(-0.5)
                            Spacer()
                            Text("\(store.conversations.count)").font(.system(.subheadline, design: .monospaced)).foregroundStyle(Palette.secondary)
                        }
                        HStack(spacing: 10) {
                            Image(systemName: "magnifyingglass").foregroundStyle(Palette.secondary)
                            TextField("Find a thought", text: $query).accessibilityLabel("Search conversations")
                            if !query.isEmpty {
                                Button { query = "" } label: { Image(systemName: "xmark.circle.fill") }
                                    .accessibilityLabel("Clear search")
                            }
                        }.padding(14).background(.white.opacity(0.8), in: RoundedRectangle(cornerRadius: 14))
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(categories, id: \.self) { item in
                                    Button { category = item } label: { TopicChip(text: item, selected: category == item) }
                                        .buttonStyle(.plain).accessibilityAddTraits(category == item ? .isSelected : [])
                                }
                            }
                        }
                        if filtered.isEmpty {
                            EmptyState(title: "Nothing here yet", detail: "Try another word or choose a different topic.", symbol: "text.magnifyingglass")
                        }
                        ForEach(filtered) { conversation in
                            NavigationLink { ConversationDetail(conversation: conversation) } label: {
                                ConversationRow(conversation: conversation)
                            }.buttonStyle(.plain)
                        }
                    }
                }.padding(24)
            }
            .background(Palette.background).toolbar(.hidden, for: .navigationBar)
            .fullScreenCover(isPresented: $showSession) { LiveSessionView() }
        }
    }
}

struct ConversationRow: View {
    let conversation: Conversation
    var body: some View {
        HStack(alignment: .top, spacing: 15) {
            Image(systemName: conversation.category == "Ideas" ? "lightbulb" : conversation.category == "Work" ? "square.stack.3d.up" : "leaf")
                .font(.title3).foregroundStyle(Palette.ink)
                .frame(width: 46, height: 52).background(Palette.sage.opacity(0.55), in: RoundedRectangle(cornerRadius: 14))
            VStack(alignment: .leading, spacing: 7) {
                Text(conversation.title).font(.body.weight(.semibold)).foregroundStyle(Palette.ink)
                Text(conversation.date).font(.caption).foregroundStyle(Palette.secondary)
                HStack(spacing: 9) {
                    Text(conversation.category)
                    Text("·")
                    Label(conversation.duration, systemImage: "waveform")
                }.font(.caption).foregroundStyle(Palette.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(Palette.secondary).padding(.top, 6)
        }.padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 0.5) }
    }
}
