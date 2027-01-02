import SwiftUI

enum MacSettingsTab: String, CaseIterable, Identifiable {
    case profile, general, modes, monitor, shortcuts, appearance, llm, memory
    case ext, hooks, computer, git, worktrees, conn, safety, go, engine
    case archived, labs, network

    var id: String { rawValue }

    func title(_ language: GleamLanguage) -> String {
        let en = language == .en
        switch self {
        case .profile: return en ? "Profile" : "个人资料"
        case .general: return en ? "General" : "常规"
        case .modes: return en ? "Modes" : "模式配置"
        case .monitor: return en ? "Task monitor" : "任务监控"
        case .shortcuts: return en ? "Shortcuts" : "快捷键"
        case .appearance: return en ? "Appearance" : "外观"
        case .llm: return en ? "Models" : "模型"
        case .memory: return en ? "Memory" : "记忆"
        case .ext: return en ? "Extensions" : "扩展管理"
        case .hooks: return en ? "Hooks" : "钩子"
        case .computer: return en ? "Computer use" : "电脑操控"
        case .git: return "Git"
        case .worktrees: return "Worktrees"
        case .conn: return en ? "Connections" : "连接"
        case .safety: return en ? "Safety" : "安全"
        case .go: return en ? "Go toolchain" : "Go 工具链"
        case .engine: return en ? "Engine" : "引擎"
        case .archived: return en ? "Archived" : "已归档"
        case .labs: return en ? "Labs" : "实验功能"
        case .network: return en ? "Network" : "网络"
        }
    }
}

struct MacSettingsView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var tab: MacSettingsTab
    @State private var query = ""
    @State private var settings: [String: Any] = [:]
    @State private var note = ""
    @State private var apiKey = ""
    @State private var personaName = ""

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                TextField(prefs.t("搜索设置…", "Search settings…"), text: $query)
                    .textFieldStyle(.roundedBorder)
                    .accessibilityLabel(prefs.t("搜索设置", "Search settings"))
                ScrollView {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(filteredTabs) { item in
                            Button(item.title(prefs.language)) { tab = item }
                                .buttonStyle(.plain)
                                .foregroundStyle(tab == item ? palette.accent : palette.foreground)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.vertical, 4)
                                .accessibilityLabel(item.title(prefs.language))
                        }
                        if filteredTabs.isEmpty {
                            Text(prefs.t("没有匹配的设置", "No matching settings"))
                                .font(.system(size: 12))
                                .foregroundStyle(palette.foregroundFaint)
                        }
                    }
                }
            }
            .padding(16)
            .frame(width: 220)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(tab.title(prefs.language))
                        .font(.system(size: 22, weight: .semibold))
                    panel
                    if !note.isEmpty {
                        Text(note)
                            .font(.system(size: 12))
                            .foregroundStyle(palette.foregroundMuted)
                            .textSelection(.enabled)
                    }
                }
                .padding(28)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .background(palette.background)
        .task { await load() }
    }

    private var filteredTabs: [MacSettingsTab] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return MacSettingsTab.allCases }
        return MacSettingsTab.allCases.filter { $0.title(prefs.language).lowercased().contains(q) || $0.rawValue.contains(q) }
    }

    @ViewBuilder
    private var panel: some View {
        switch tab {
        case .appearance:
            Picker(prefs.t("主题", "Theme"), selection: $prefs.theme) {
                Text(prefs.t("跟随系统", "System")).tag(GleamThemeMode.system)
                Text(prefs.t("浅色", "Light")).tag(GleamThemeMode.light)
                Text(prefs.t("深色", "Dark")).tag(GleamThemeMode.dark)
            }
            .pickerStyle(.segmented)
            .accessibilityLabel(prefs.t("主题", "Theme"))
            Picker(prefs.t("语言", "Language"), selection: $prefs.language) {
                Text("中文").tag(GleamLanguage.zh)
                Text("English").tag(GleamLanguage.en)
            }
            .pickerStyle(.segmented)
            Text(prefs.t("强调色固定为品牌绿，浅色 #0e6b4f，深色 #4cc38a。", "Accent stays brand green: #0e6b4f light, #4cc38a dark."))
                .font(.system(size: 12))
                .foregroundStyle(palette.foregroundMuted)
        case .profile:
            TextField(prefs.t("称呼", "Name"), text: $personaName)
                .textFieldStyle(.roundedBorder)
            Button(prefs.t("保存", "Save")) { Task { await save(["persona": ["name": personaName]]) } }
                .buttonStyle(.glassProminent)
            dump("persona")
        case .llm:
            dump("llm")
            SecureField(prefs.t("API Key", "API Key"), text: $apiKey)
                .textFieldStyle(.roundedBorder)
            HStack {
                Button(prefs.t("保存密钥", "Save key")) {
                    Task { await save(["llm": ["api_key": apiKey]]) }
                }
                .buttonStyle(.glassProminent)
                Button(prefs.t("测试连接", "Test connection")) { Task { await testLLM() } }
                    .buttonStyle(.glass)
            }
        case .safety:
            dump("safety")
            Text(prefs.t("设置里的完全访问 / 请我批准 / 每步批准，对应输入区的自动审批 / 询问审批。", "Settings safety modes map to the composer permission labels."))
                .font(.system(size: 12))
                .foregroundStyle(palette.foregroundMuted)
        case .computer:
            Text(prefs.t(
                "现有原生电脑操控只在 Windows。这台 Mac 还没有完整操控后端，界面不会显示已经操作成功。",
                "Native computer use currently exists only on Windows. This Mac does not claim a successful desktop action."
            ))
            .foregroundStyle(palette.foregroundMuted)
        case .engine:
            Text(engine.engineInfo.isEmpty ? (engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")) : engine.engineInfo)
            Text(engine.dataDirectoryNote)
                .foregroundStyle(palette.foregroundMuted)
        default:
            dump(tab.rawValue)
        }
    }

    private func dump(_ key: String) -> some View {
        Text(String(describing: settings[key] ?? settings))
            .font(.system(size: 12, design: .monospaced))
            .foregroundStyle(palette.foregroundMuted)
            .textSelection(.enabled)
    }

    private func load() async {
        guard engine.isReady else {
            note = engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")
            return
        }
        do {
            settings = try await engine.apiGET("/api/settings")
            if let persona = settings["persona"] as? [String: Any] {
                personaName = persona["name"] as? String ?? ""
            }
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func save(_ patch: [String: Any]) async {
        do {
            settings = try await engine.apiPOST("/api/settings", body: patch)
            note = prefs.t("已保存", "Saved")
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func testLLM() async {
        do {
            let json = try await engine.apiPOST("/api/llm/test", body: [:])
            note = String(describing: json)
        } catch {
            note = engine.apiErrorText(error)
        }
    }
}

struct MacAutomationView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @State private var jobs: [[String: Any]] = []
    @State private var name = ""
    @State private var goal = ""
    @State private var when = "每天 9:00"
    @State private var note = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text(prefs.t("自动化", "Automation"))
                    .font(.system(size: 22, weight: .semibold))
                Text(prefs.t("到点自动执行目标。直接用中文描述每天几点、工作日、每周几、每隔多久。", "Run goals on a schedule. Describe the time in ordinary language."))
                    .foregroundStyle(palette.foregroundMuted)
                TextField(prefs.t("任务名", "Name"), text: $name).textFieldStyle(.roundedBorder)
                TextField(prefs.t("目标", "Goal"), text: $goal).textFieldStyle(.roundedBorder)
                TextField(prefs.t("何时", "When"), text: $when).textFieldStyle(.roundedBorder)
                Button(prefs.t("新建定时任务", "New schedule")) { Task { await create() } }
                    .buttonStyle(.glassProminent)
                if !note.isEmpty { Text(note).foregroundStyle(palette.foregroundMuted) }
                ForEach(Array(jobs.enumerated()), id: \.offset) { _, job in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(job["name"] as? String ?? prefs.t("未命名", "Untitled"))
                            .font(.system(size: 14, weight: .medium))
                        Text(job["goal"] as? String ?? "")
                            .font(.system(size: 12))
                            .foregroundStyle(palette.foregroundMuted)
                    }
                    .padding(10)
                    .gleamQuietSurface(cornerRadius: 8)
                }
            }
            .padding(28)
        }
        .background(palette.background)
        .task { await load() }
    }

    private func load() async {
        guard engine.isReady else {
            note = engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")
            return
        }
        do {
            let json = try await engine.apiGET("/api/schedules")
            jobs = json["jobs"] as? [[String: Any]] ?? []
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func create() async {
        do {
            _ = try await engine.apiPOST("/api/schedules", body: ["name": name, "goal": goal, "when": when])
            await load()
        } catch {
            note = engine.apiErrorText(error)
        }
    }
}

struct MacSafetyView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var destination: GleamPrimaryDestination
    @Binding var settingsTab: MacSettingsTab
    @State private var auditNote = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(prefs.t("安全", "Safety"))
                    .font(.system(size: 22, weight: .semibold))
                Text(prefs.t("本地优先。写入与命令执行经过审批，记录留在本机。", "Local first. Writes and commands go through approval, and records stay on this machine."))
                    .foregroundStyle(palette.foregroundMuted)
                safetyCard(
                    prefs.t("安全门控", "Safety gate"),
                    prefs.t("当前策略决定哪些工具需要逐次批准。", "The current policy decides which tools need approval."),
                    prefs.t("打开安全门控", "Open safety gate")
                ) {
                    settingsTab = .safety
                    destination = .settings
                }
                safetyCard(
                    prefs.t("审计记录", "Audit log"),
                    prefs.t("工具调用与审批结果保存在本机。", "Tool calls and approval results stay on this machine."),
                    prefs.t("查看审计日志", "View audit log")
                ) {
                    Task { await loadAudit() }
                }
                safetyCard(
                    prefs.t("模型与网络", "Models and network"),
                    prefs.t("通用对话可能调用已配置模型；财务工作台只做本地计算。", "Chat may call a configured model. Finance stays local."),
                    prefs.t("查看模型配置", "View model settings")
                ) {
                    settingsTab = .llm
                    destination = .settings
                }
                if !auditNote.isEmpty {
                    Text(auditNote)
                        .font(.system(size: 12, design: .monospaced))
                        .textSelection(.enabled)
                }
            }
            .padding(28)
        }
        .background(palette.background)
    }

    private func safetyCard(_ title: String, _ detail: String, _ action: String, run: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.system(size: 16, weight: .semibold))
            Text(detail).font(.system(size: 13)).foregroundStyle(palette.foregroundMuted)
            Button(action, action: run).buttonStyle(.glass)
        }
        .padding(14)
        .gleamQuietSurface(cornerRadius: 10)
    }

    private func loadAudit() async {
        do {
            let json = try await engine.apiGET("/api/security/audit")
            let verify = try await engine.apiGET("/api/security/audit/verify")
            auditNote = "\(String(describing: json))\n\(String(describing: verify))"
        } catch {
            auditNote = engine.apiErrorText(error)
        }
    }
}

struct MacOnboardingOverlay: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var isPresented: Bool
    @State private var providers: [[String: Any]] = []
    @State private var providerID = ""
    @State private var apiKey = ""
    @State private var mode = "plan_first"
    @State private var note = ""

    var body: some View {
        ZStack {
            Color.black.opacity(0.28).ignoresSafeArea()
            VStack(alignment: .leading, spacing: 12) {
                Text(prefs.t("开始使用微光", "Start using Gleam"))
                    .font(.system(size: 20, weight: .semibold))
                Text(prefs.t("选一个厂商，填写 API Key，再选择安全模式。", "Choose a provider, enter an API key, then pick a safety mode."))
                    .foregroundStyle(palette.foregroundMuted)
                Picker(prefs.t("厂商", "Provider"), selection: $providerID) {
                    ForEach(providers.indices, id: \.self) { index in
                        let item = providers[index]
                        Text(item["name"] as? String ?? item["id"] as? String ?? "provider")
                            .tag(item["id"] as? String ?? "")
                    }
                }
                SecureField("API Key", text: $apiKey)
                    .textFieldStyle(.roundedBorder)
                Picker(prefs.t("安全模式", "Safety mode"), selection: $mode) {
                    Text(prefs.t("自动模式", "Auto")).tag("auto")
                    Text(prefs.t("先规划模式", "Plan first")).tag("plan_first")
                    Text(prefs.t("交互模式", "Interactive")).tag("interactive")
                }
                if !note.isEmpty {
                    Text(note).font(.system(size: 12)).foregroundStyle(palette.destructive)
                }
                HStack {
                    Button(prefs.t("稍后", "Later")) { isPresented = false }
                    Spacer()
                    Button(prefs.t("完成", "Finish")) { Task { await save() } }
                        .buttonStyle(.glassProminent)
                }
            }
            .padding(20)
            .frame(width: 460)
            .gleamControlGlass(cornerRadius: 16)
        }
        .task { await load() }
    }

    private func load() async {
        do {
            let json = try await engine.apiGET("/api/onboarding")
            providers = json["providers"] as? [[String: Any]] ?? []
            providerID = providers.first?["id"] as? String ?? ""
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func save() async {
        do {
            _ = try await engine.apiPOST("/api/onboarding", body: [
                "provider_id": providerID,
                "api_key": apiKey,
                "mode": mode,
            ])
            isPresented = false
        } catch {
            note = engine.apiErrorText(error)
        }
    }
}
