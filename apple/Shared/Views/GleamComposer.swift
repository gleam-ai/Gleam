import SwiftUI

struct GleamComposer: View {
    @Environment(\.gleamPalette) private var palette
    @Binding var draft: String
    @Binding var mode: GleamTaskMode
    @Binding var permission: GleamPermission
    var sendEnabled: Bool = true
    var onSend: () -> Void = {}
    @FocusState private var focused: Bool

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
                .focused($focused)
                .accessibilityLabel("任务输入")
                .onSubmit(sendIfPossible)

            HStack(spacing: 8) {
                modePicker
                Spacer()
                permissionMenu
                Button("发送", action: sendIfPossible)
                    .buttonStyle(.glassProminent)
                    .disabled(!canSend)
                    .accessibilityLabel("发送")
            }
        }
        .padding(16)
        .gleamControlGlass(cornerRadius: 14)
        .onAppear { focused = true }
    }

    private var canSend: Bool {
        sendEnabled && draft.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2
    }

    private func sendIfPossible() {
        guard canSend else { return }
        onSend()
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

    private var permissionMenu: some View {
        Menu(permission.title) {
            ForEach(GleamPermission.allCases) { item in
                Button(item.title) { permission = item }
            }
        }
        .font(.system(size: 12, weight: .medium))
        .accessibilityLabel("执行权限")
    }
}

struct GleamComposerStandalone: View {
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .work
    @State private var permission: GleamPermission = .ask

    var body: some View {
        GleamComposer(draft: $draft, mode: $mode, permission: $permission)
    }
}
