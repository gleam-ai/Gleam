import AppKit
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct MacRootView: View {
    @Environment(\.gleamPalette) private var palette
    @Environment(\.openSettings) private var openSettingsWindow
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @EnvironmentObject private var settingsSession: MacSettingsSession
    @StateObject private var speech = GleamSpeech()
    @State private var destination: GleamPrimaryDestination = .workbench
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var railOpen = false
    @State private var terminalOpen = false
    @State private var paletteOpen = false
    @State private var selectedConversationID: String?
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .work
    @State private var permission: GleamPermission = .ask
    @State private var sending = false
    @State private var importingFile = false
    @State private var photoItem: PhotosPickerItem?
    @State private var showPhotoPicker = false
    @State private var attachments: [String] = []

    var body: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            MacTaskSidebar(
                destination: $destination,
                selectedConversationID: $selectedConversationID,
                onNewTask: startNewTask,
                onOpenPalette: { paletteOpen = true },
                onOpenSettings: { openSettings(.appearance) }
            )
            .navigationSplitViewColumnWidth(min: 220, ideal: 248, max: 320)
        } detail: {
            VStack(spacing: 0) {
                detail
                if terminalOpen {
                    MacTerminalRow()
                }
            }
            .background(palette.background)
        }
        .navigationSplitViewStyle(.balanced)
        .navigationTitle(destination.title(language: prefs.language))
        .toolbar {
            ToolbarItem(placement: .navigation) {
                GleamMarkImage(size: 18)
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button("搜索", systemImage: "magnifyingglass") { paletteOpen = true }
                    .help("搜索任务与功能")
                    .keyboardShortcut("k", modifiers: .command)
                Button("设置", systemImage: "gearshape") { openSettings(.appearance) }
                    .keyboardShortcut(",", modifiers: .command)
            }
        }
        .overlay {
            if paletteOpen {
                MacCommandPalette(
                    isPresented: $paletteOpen,
                    destination: $destination,
                    railOpen: $railOpen,
                    terminalOpen: $terminalOpen,
                    onNewTask: startNewTask,
                    onSelectConversation: { selectedConversationID = $0 }
                )
            }
        }
        .background(palette.background)
        .fileImporter(isPresented: $importingFile, allowedContentTypes: [.item]) { result in
            if case .success(let url) = result {
                attachments.append(url.lastPathComponent)
            }
        }
        .photosPicker(isPresented: $showPhotoPicker, selection: $photoItem, matching: .images)
        .onChange(of: photoItem) { _, item in
            guard item != nil else { return }
            attachments.append("照片")
            photoItem = nil
        }
        .task {
            await engine.start()
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in
            engine.shutdown()
        }
        .onChange(of: engine.needsModelSettings) { _, needed in
            if needed {
                openSettings(.llm)
                engine.needsModelSettings = false
            }
        }
    }

    @ViewBuilder
    private var detail: some View {
        switch destination {
        case .workbench:
            MacWorkbenchHome(
                railOpen: $railOpen,
                selectedConversationID: $selectedConversationID,
                draft: $draft,
                mode: $mode,
                permission: $permission,
                sending: sending,
                attachments: attachments,
                isListening: speech.isListening,
                onSend: sendGoal,
                onAttachFile: { importingFile = true },
                onAttachPhoto: { showPhotoPicker = true },
                onDictate: {
                    speech.toggle { text in
                        draft = text
                    }
                }
            )
        case .finance:
            MacFinanceView()
        case .library:
            MacLibraryView()
        case .automation:
            MacAutomationView()
        case .safety:
            MacSafetyView()
        case .settings:
            MacWorkbenchHome(
                railOpen: $railOpen,
                selectedConversationID: $selectedConversationID,
                draft: $draft,
                mode: $mode,
                permission: $permission,
                sending: sending,
                attachments: attachments,
                isListening: speech.isListening,
                onSend: sendGoal,
                onAttachFile: { importingFile = true },
                onAttachPhoto: { showPhotoPicker = true },
                onDictate: {
                    speech.toggle { text in
                        draft = text
                    }
                }
            )
        }
    }

    private func startNewTask() {
        selectedConversationID = nil
        draft = ""
        attachments = []
        destination = .workbench
        Task {
            if engine.isReady {
                selectedConversationID = try? await engine.createConversation()
            }
        }
    }

    private func sendGoal() {
        var text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        if !attachments.isEmpty {
            text += "\n附件：\(attachments.joined(separator: "、"))"
        }
        guard text.count >= 2, !sending else { return }
        sending = true
        Task {
            if await engine.modelKeyMissing() {
                engine.lastSubmitMessage = "还没有可用的模型密钥。请在模型设置里填写 API Key。"
                openSettings(.llm)
                sending = false
                return
            }
            var convo = selectedConversationID
            if convo == nil, engine.isReady {
                convo = try? await engine.createConversation()
                selectedConversationID = convo
            }
            await engine.submit(goal: text, taskMode: mode, permission: permission, conversationID: convo)
            if engine.lastSubmitMessage.hasPrefix("任务已提交") {
                draft = ""
                attachments = []
            }
            sending = false
        }
    }

    private func openSettings(_ tab: MacSettingsTab) {
        settingsSession.tab = tab
        openSettingsWindow()
    }
}
