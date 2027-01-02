import SwiftUI

struct MacTaskSidebar: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var destination: GleamPrimaryDestination
    @Binding var selectedConversationID: String?
    var onNewTask: () -> Void
    var onOpenPalette: () -> Void
    var onOpenSettings: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(GleamCopy.taskRecords)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(palette.foreground)
                .padding(.horizontal, 14)
                .padding(.top, 12)
                .padding(.bottom, 10)

            VStack(spacing: 6) {
                Button(action: onNewTask) {
                    Label(GleamCopy.newTask, systemImage: "plus.circle")
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .buttonStyle(.glassProminent)

                Button(action: onOpenPalette) {
                    HStack {
                        Label(GleamCopy.searchCommands, systemImage: "magnifyingglass")
                        Spacer()
                        Text("⌘K")
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(palette.foregroundFaint)
                    }
                }
                .buttonStyle(.plain)
                .foregroundStyle(palette.foregroundMuted)
                .padding(.horizontal, 10)
                .frame(minHeight: 38)
            }
            .padding(.horizontal, 10)

            Text(GleamCopy.workspace)
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(palette.foregroundMuted)
                .padding(.horizontal, 16)
                .padding(.top, 18)
                .padding(.bottom, 8)

            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    if engine.conversations.isEmpty {
                        Text(engine.isReady ? "还没有任务记录" : "引擎就绪后会读入本机对话")
                            .font(.system(size: 12))
                            .foregroundStyle(palette.foregroundFaint)
                            .padding(.horizontal, 10)
                    }
                    ForEach(engine.conversations) { item in
                        Button {
                            selectedConversationID = item.id
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.title)
                                    .font(.system(size: 13, weight: .medium))
                                    .foregroundStyle(palette.foreground)
                                    .lineLimit(1)
                                if let goal = latestGoal(for: item.id) {
                                    GleamStatusLabel(status: status(for: goal.status))
                                } else if !item.preview.isEmpty {
                                    Text(item.preview)
                                        .font(.system(size: 11))
                                        .foregroundStyle(palette.foregroundMuted)
                                        .lineLimit(2)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 8)
                            .background(
                                selectedConversationID == item.id ? palette.hover : Color.clear,
                                in: RoundedRectangle(cornerRadius: 8, style: .continuous)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 10)
            }

            Spacer()

            VStack(alignment: .leading, spacing: 2) {
                ForEach(GleamPrimaryDestination.allCases.filter { $0 != .settings }) { item in
                    Button {
                        destination = item
                    } label: {
                        Label(item.title(language: prefs.language), systemImage: item.symbol)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(destination == item ? palette.accent : palette.foregroundMuted)
                    .padding(.horizontal, 8)
                    .frame(minHeight: 28)
                }
                Button(action: onOpenSettings) {
                    Label(prefs.t("设置", "Settings"), systemImage: "gearshape")
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .buttonStyle(.plain)
                .foregroundStyle(destination == .settings ? palette.accent : palette.foregroundMuted)
                .padding(.horizontal, 8)
                .frame(minHeight: 28)
            }
            .padding(12)
        }
    }

    private func latestGoal(for conversationID: String) -> GleamGoal? {
        engine.goals.first { $0.conversationID == conversationID }
    }

    private func status(for raw: String) -> GleamTaskStatus {
        switch raw {
        case "running": .running
        case "failed": .failed
        case "partial": .partial
        case "cancelled": .stopped
        case "success": .succeeded
        default: .succeeded
        }
    }

}

struct MacWorkbenchHome: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @Binding var railOpen: Bool
    @Binding var selectedConversationID: String?
    @Binding var draft: String
    @Binding var mode: GleamTaskMode
    @Binding var permission: GleamPermission
    var sending: Bool
    var attachments: [String] = []
    var isListening: Bool = false
    var onSend: () -> Void
    var onAttachFile: () -> Void = {}
    var onAttachPhoto: () -> Void = {}
    var onDictate: () -> Void = {}

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                engineBanner
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if showHome {
                            GleamHomeHero(onPick: { draft = $0.prompt })
                        } else {
                            feed
                        }
                    }
                    .frame(maxWidth: 760, alignment: .leading)
                    .padding(.horizontal, 36)
                    .padding(.top, 28)
                    .padding(.bottom, 16)
                    .frame(maxWidth: .infinity)
                }
                GleamComposer(
                    draft: $draft,
                    mode: $mode,
                    permission: $permission,
                    sendEnabled: !sending,
                    attachments: attachments,
                    isListening: isListening,
                    onSend: onSend,
                    onAttachFile: onAttachFile,
                    onAttachPhoto: onAttachPhoto,
                    onDictate: onDictate
                )
                .frame(maxWidth: 760)
                .padding(.horizontal, 36)
                .padding(.bottom, 20)
            }
            if railOpen {
                MacLiveRail()
                    .frame(width: 272)
            }
        }
        .background(palette.background)
    }

    private var showHome: Bool {
        selectedConversationID == nil && engine.goals.isEmpty && engine.lastSubmitMessage.isEmpty
    }

    @ViewBuilder
    private var engineBanner: some View {
        switch engine.state {
        case .idle, .starting:
            banner("正在启动现有 gleam 引擎…", tone: palette.foregroundMuted)
        case .ready:
            if !engine.lastSubmitMessage.isEmpty {
                banner(GleamPlainError.sentence(engine.lastSubmitMessage), tone: palette.foreground)
            }
        case .failed(let reason):
            banner("引擎未能启动：\(reason)", tone: palette.destructive)
        }
    }

    private func banner(_ text: String, tone: Color) -> some View {
        Text(text)
            .font(.system(size: 12))
            .foregroundStyle(tone)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 36)
            .padding(.vertical, 8)
    }

    private var feed: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(visibleGoals) { goal in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(goal.goal)
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(palette.foreground)
                        Spacer()
                        if let score = goal.score {
                            GleamScoreRing(score: score)
                        }
                    }
                    GleamStatusLabel(status: status(for: goal.status))
                    if let error = goal.error, !error.isEmpty {
                        Text(GleamPlainError.sentence(error))
                            .font(.system(size: 12))
                            .foregroundStyle(palette.destructive)
                    } else if !goal.chatText.isEmpty {
                        Text(goal.chatText)
                            .font(.system(size: 13))
                            .foregroundStyle(palette.foregroundMuted)
                    }
                }
                .padding(.vertical, 8)
                .overlay(alignment: .bottom) {
                    Rectangle().fill(palette.borderSubtle).frame(height: 1)
                }
            }
            if visibleGoals.isEmpty {
                Text("这条对话还没有任务。")
                    .foregroundStyle(palette.foregroundMuted)
            }
        }
    }

    private var visibleGoals: [GleamGoal] {
        if let selectedConversationID {
            return engine.goals.filter { $0.conversationID == selectedConversationID }
        }
        return engine.goals
    }

    private func status(for raw: String) -> GleamTaskStatus {
        switch raw {
        case "running": .running
        case "failed": .failed
        case "partial": .partial
        case "cancelled": .stopped
        default: .succeeded
        }
    }
}

struct MacLiveRail: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("现场")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(palette.foreground)
            Text("待批准")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(palette.foregroundMuted)
            if engine.approvals.isEmpty {
                Text("现在没有待批准事项")
                    .font(.system(size: 12))
                    .foregroundStyle(palette.foregroundFaint)
            }
            ForEach(engine.approvals) { item in
                VStack(alignment: .leading, spacing: 8) {
                    Text(item.reason.isEmpty ? "需要批准" : item.reason)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(palette.foreground)
                    if !item.risk.isEmpty {
                        Text(item.risk)
                            .font(.system(size: 11))
                            .foregroundStyle(palette.warning)
                    }
                    HStack {
                        Button("批准") {
                            Task { await engine.resolveApproval(id: item.id, approved: true) }
                        }
                        .buttonStyle(.glassProminent)
                        Button("拒绝") {
                            Task { await engine.resolveApproval(id: item.id, approved: false) }
                        }
                    }
                }
                .padding(10)
                .gleamQuietSurface(cornerRadius: 8)
            }
            Text("事件")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(palette.foregroundMuted)
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(engine.events) { event in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(event.type)
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(palette.foregroundFaint)
                            Text(event.text)
                                .font(.system(size: 11))
                                .foregroundStyle(palette.foregroundMuted)
                                .lineLimit(4)
                        }
                    }
                }
            }
            Spacer()
        }
        .padding(14)
        .background(palette.background)
        .overlay(alignment: .leading) {
            Rectangle().fill(palette.border).frame(width: 1)
        }
    }
}

struct MacTerminalRow: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @State private var command = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("终端 · 命令记录和输入，不是完整终端")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(palette.foregroundMuted)
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(engine.terminalLines.enumerated()), id: \.offset) { _, line in
                        Text(line)
                            .font(.system(size: 12, design: .monospaced))
                            .foregroundStyle(palette.foreground)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .frame(height: 88)
            HStack {
                TextField("输入命令", text: $command)
                    .textFieldStyle(.plain)
                    .onSubmit(run)
                Button("运行", action: run)
                    .buttonStyle(.glass)
            }
        }
        .padding(12)
        .gleamControlGlass(cornerRadius: 0)
    }

    private func run() {
        let value = command
        command = ""
        Task { await engine.runTerminal(value) }
    }
}
