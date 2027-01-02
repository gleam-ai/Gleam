import AppKit
import SwiftUI

struct MacRootView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @State private var destination: GleamPrimaryDestination = .workbench
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var sidebarWidth: CGFloat = 248
    @State private var railOpen = false
    @State private var terminalOpen = false
    @State private var paletteOpen = false
    @State private var selectedConversationID: String?
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .work
    @State private var permission: GleamPermission = .ask
    @State private var sending = false
    @State private var settingsTab: MacSettingsTab = .appearance
    @State private var showOnboarding = false
    @EnvironmentObject private var prefs: MacPreferences

    var body: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            MacTaskSidebar(
                selectedConversationID: $selectedConversationID,
                onNewTask: startNewTask,
                onOpenPalette: { paletteOpen = true }
            )
            .navigationSplitViewColumnWidth(min: 200, ideal: sidebarWidth, max: 360)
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
        .toolbar {
            ToolbarItem(placement: .navigation) {
                GleamWordmark()
            }
            ToolbarItem(placement: .principal) {
                MacPrimaryNav(destination: $destination)
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button("搜索", systemImage: "magnifyingglass") { paletteOpen = true }
                    .help("搜索任务与功能")
                    .keyboardShortcut("k", modifiers: .command)
                Button("设置", systemImage: "slider.horizontal.3") {
                    destination = .settings
                }
                Button("现场", systemImage: "waveform.path.ecg") { railOpen.toggle() }
                    .help("展开现场栏")
                Button("终端", systemImage: "rectangle.split.1x2") { terminalOpen.toggle() }
                    .help("打开终端面板")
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
            if showOnboarding {
                MacOnboardingOverlay(isPresented: $showOnboarding)
            }
        }
        .background(palette.background)
        .task {
            await engine.start()
            await checkOnboarding()
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in
            engine.shutdown()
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
                onSend: sendGoal
            )
        case .finance:
            MacFinanceView()
        case .library:
            MacLibraryView()
        case .automation:
            MacAutomationView()
        case .safety:
            MacSafetyView(destination: $destination, settingsTab: $settingsTab)
        case .settings:
            MacSettingsView(tab: $settingsTab)
        }
    }

    private func startNewTask() {
        selectedConversationID = nil
        draft = ""
        destination = .workbench
        Task {
            if engine.isReady {
                selectedConversationID = try? await engine.createConversation()
            }
        }
    }

    private func sendGoal() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 2, !sending else { return }
        sending = true
        Task {
            var convo = selectedConversationID
            if convo == nil, engine.isReady {
                convo = try? await engine.createConversation()
                selectedConversationID = convo
            }
            await engine.submit(goal: text, taskMode: mode, permission: permission, conversationID: convo)
            if engine.lastSubmitMessage.hasPrefix("任务已提交") {
                draft = ""
            }
            sending = false
        }
    }

    private func checkOnboarding() async {
        guard engine.isReady else { return }
        do {
            let json = try await engine.apiGET("/api/onboarding")
            showOnboarding = json["needs_onboarding"] as? Bool ?? false
        } catch {
            showOnboarding = false
        }
    }
}

private struct MacPrimaryNav: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var destination: GleamPrimaryDestination

    var body: some View {
        HStack(spacing: 2) {
            ForEach(GleamPrimaryDestination.allCases) { item in
                Button(item.title(language: prefs.language)) {
                    destination = item
                }
                .buttonStyle(.plain)
                .font(.system(size: 13, weight: destination == item ? .semibold : .regular))
                .foregroundStyle(destination == item ? palette.foreground : palette.foregroundMuted)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(
                    destination == item ? palette.navSelection : Color.clear,
                    in: RoundedRectangle(cornerRadius: 6, style: .continuous)
                )
                .accessibilityLabel(item.title(language: prefs.language))
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("主导航")
    }
}
