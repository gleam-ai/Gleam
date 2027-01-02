import SwiftUI

struct GleamComposer: View {
    @Environment(\.gleamPalette) private var palette
    @Binding var draft: String
    @Binding var mode: GleamTaskMode
    @Binding var permission: GleamPermission
    var sendEnabled: Bool = true
    var attachments: [String] = []
    var isListening: Bool = false
    var onSend: () -> Void = {}
    var onAttachFile: (() -> Void)?
    var onAttachPhoto: (() -> Void)?
    var onDictate: (() -> Void)?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(GleamCopy.composerHeading)
                    .font(.headline)
                    .foregroundStyle(palette.foreground)
                Text(GleamCopy.composerHint)
                    .font(.subheadline)
                    .foregroundStyle(palette.foregroundMuted)
            }

            Text("\(GleamCopy.roleLabel)  \(GleamCopy.defaultRole)")
                .font(.system(size: 11))
                .foregroundStyle(palette.foregroundMuted)

            TextField(GleamCopy.composerPlaceholder, text: $draft, axis: .vertical)
                .textFieldStyle(.plain)
                .font(.body)
                .foregroundStyle(palette.foreground)
                .lineLimit(3...6)
                .focused($focused)
                .accessibilityLabel("任务输入")
                .onSubmit(sendIfPossible)

            if !attachments.isEmpty {
                Text(attachments.joined(separator: " · "))
                    .font(.system(size: 11))
                    .foregroundStyle(palette.foregroundMuted)
                    .lineLimit(2)
            }

            HStack(spacing: 8) {
                if let onAttachFile {
                    Button("文件", systemImage: "paperclip", action: onAttachFile)
                        .labelStyle(.iconOnly)
                        .accessibilityLabel("附加文件")
                }
                if let onAttachPhoto {
                    Button("照片", systemImage: "photo", action: onAttachPhoto)
                        .labelStyle(.iconOnly)
                        .accessibilityLabel("附加照片")
                }
                if let onDictate {
                    Button(isListening ? "停止听写" : "听写", systemImage: isListening ? "stop.circle" : "mic", action: onDictate)
                        .labelStyle(.iconOnly)
                        .accessibilityLabel(isListening ? "停止听写" : "听写")
                }
                Spacer()
                permissionMenu
                Button("发送", action: sendIfPossible)
                    .buttonStyle(.glassProminent)
                    .disabled(!canSend)
                    .accessibilityLabel("发送")
            }
            modePicker
        }
        .padding(12)
        .gleamControlGlass(cornerRadius: 14)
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
