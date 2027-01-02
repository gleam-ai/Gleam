import SwiftUI

struct GleamComposer: View {
    @Environment(\.gleamPalette) private var palette
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .work

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(GleamCopy.composerHeading)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(palette.foreground)
                Text(GleamCopy.composerHint)
                    .font(.system(size: 12))
                    .foregroundStyle(palette.foregroundMuted)
            }

            Text("\(GleamCopy.roleLabel)  \(GleamCopy.defaultRole)")
                .font(.system(size: 11))
                .foregroundStyle(palette.foregroundMuted)

            TextField(GleamCopy.composerPlaceholder, text: $draft, axis: .vertical)
                .textFieldStyle(.plain)
                .font(.system(size: 14))
                .foregroundStyle(palette.foreground)
                .lineLimit(3...6)
                .accessibilityLabel("任务输入")

            HStack(spacing: 8) {
                modePicker
                Spacer()
                Text("询问审批")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(palette.foregroundMuted)
                Button("发送") {}
                    .buttonStyle(.glassProminent)
                    .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(16)
        .gleamControlGlass(cornerRadius: 14)
    }

    private var modePicker: some View {
        HStack(spacing: 2) {
            ForEach(GleamTaskMode.allCases) { item in
                Button(item.title) {
                    mode = item
                }
                .buttonStyle(.plain)
                .font(.system(size: 12, weight: mode == item ? .semibold : .regular))
                .foregroundStyle(mode == item ? palette.foreground : palette.foregroundMuted)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(mode == item ? palette.navSelection : Color.clear, in: Capsule())
            }
        }
        .padding(3)
        .background(palette.inset, in: Capsule())
        .accessibilityElement(children: .contain)
        .accessibilityLabel("任务模式")
    }
}
