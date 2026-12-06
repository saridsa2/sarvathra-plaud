import SwiftUI

// Explicitly select the property wrapper: newer SDKs also export a State macro.
// This keeps the iOS 17 baseline independent of compiler macro plugins.
typealias ViewState<Value> = SwiftUI.State<Value>

enum Palette {
    static let background = Color(red: 0.97, green: 0.96, blue: 0.94)
    static let ink = Color(red: 0.15, green: 0.19, blue: 0.17)
    static let secondary = Color(red: 0.40, green: 0.44, blue: 0.41)
    static let accent = Color(red: 0.69, green: 0.29, blue: 0.17)
    static let sage = Color(red: 0.86, green: 0.90, blue: 0.85)
    static let line = Color(red: 0.87, green: 0.88, blue: 0.84)
}

struct Eyebrow: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(.system(.caption2, design: .monospaced).weight(.medium))
            .tracking(2).foregroundStyle(Palette.secondary)
    }
}

struct PrimaryButton: View {
    let title: String
    var symbol = "arrow.up.right"
    var color = Palette.ink
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Text(title).font(.body.weight(.semibold))
                Spacer()
                Image(systemName: symbol)
            }
            .foregroundStyle(.white).padding(18)
            .frame(minHeight: 56).background(color, in: RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain)
    }
}

struct Waveform: View {
    var active = true
    var color = Palette.accent
    var body: some View {
        TimelineView(.animation(minimumInterval: 0.12, paused: !active)) { timeline in
            let phase = active ? timeline.date.timeIntervalSinceReferenceDate * 2.5 : 0
            GeometryReader { geometry in
                HStack(spacing: 4) {
                    ForEach(0..<35, id: \.self) { index in
                        let envelope = sin(Double(index + 1) / 36 * .pi)
                        let pulse = abs(sin(Double(index) * 1.47 + phase))
                        Capsule().fill(color.opacity(index.isMultiple(of: 4) ? 0.5 : 0.9))
                            .frame(width: max(2, (geometry.size.width - 136) / 35), height: 5 + envelope * (12 + pulse * 42))
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .frame(height: 66).accessibilityHidden(true)
    }
}

struct TopicChip: View {
    let text: String
    var selected = false
    var body: some View {
        Text(text).font(.subheadline.weight(.medium))
            .padding(.horizontal, 16).padding(.vertical, 11)
            .foregroundStyle(selected ? .white : Palette.ink)
            .background(selected ? Palette.ink : Color.white.opacity(0.7), in: Capsule())
    }
}

struct TranscriptBlock: View {
    let line: TranscriptLine
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(line.speaker).font(.subheadline.weight(.semibold))
                Spacer()
                Text(line.time).font(.system(.caption, design: .monospaced)).foregroundStyle(Palette.secondary)
            }
            Text(line.text).font(.body).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
        }.foregroundStyle(Palette.ink)
    }
}

struct DemoBanner: View {
    var body: some View {
        Label("UI preview · sample content", systemImage: "square.dashed")
            .font(.caption).foregroundStyle(Palette.secondary)
    }
}

struct EmptyState: View {
    let title: String
    let detail: String
    let symbol: String
    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: symbol).font(.largeTitle).foregroundStyle(Palette.secondary)
            Text(title).font(.title3.weight(.semibold))
            Text(detail).font(.subheadline).foregroundStyle(Palette.secondary).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity).padding(.vertical, 44)
    }
}
