import SwiftUI

enum MacSettingsTab: String, CaseIterable, Identifiable, Hashable {
    case appearance, general, llm, monitor, memory, safety, engine

    var id: String { rawValue }

    func title(_ language: GleamLanguage) -> String {
        let en = language == .en
        switch self {
        case .appearance: return en ? "Appearance" : "外观"
        case .llm: return en ? "Models" : "模型"
        case .monitor: return en ? "Task monitor" : "任务监控"
        case .safety: return en ? "Safety" : "安全"
        case .engine: return en ? "Engine" : "引擎"
        case .memory: return en ? "Memory" : "记忆"
        case .general: return en ? "General" : "常规"
        }
    }

    var symbol: String {
        switch self {
        case .appearance: "circle.lefthalf.filled"
        case .general: "person"
        case .llm: "cpu"
        case .monitor: "waveform.path.ecg"
        case .memory: "brain"
        case .safety: "checkmark.shield"
        case .engine: "gearshape.2"
        }
    }
}

@MainActor
final class MacSettingsSession: ObservableObject {
    @Published var tab: MacSettingsTab = .appearance
}

struct MacSettingsView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @EnvironmentObject private var session: MacSettingsSession
    @State private var settings: [String: Any] = [:]
    @State private var note = ""
    @State private var apiKey = ""
    @State private var providerID = "zhipu"
    @State private var planKind = "token"
    @State private var model = ""
    @State private var baseURL = ""
    @State private var keySaved = false
    @State private var personaName = ""
    @State private var memoryRows: [String] = []

    var body: some View {
        NavigationSplitView {
            List(MacSettingsTab.allCases, selection: $session.tab) { item in
                Label(item.title(prefs.language), systemImage: item.symbol)
                    .tag(item)
            }
            .navigationSplitViewColumnWidth(min: 168, ideal: 188, max: 220)
            .listStyle(.sidebar)
        } detail: {
            Form {
                panel
                if !note.isEmpty {
                    Text(note)
                        .foregroundStyle(palette.foregroundMuted)
                }
            }
            .formStyle(.grouped)
            .navigationTitle(session.tab.title(prefs.language))
        }
        .navigationSplitViewStyle(.balanced)
        .frame(minWidth: 720, minHeight: 480)
        .background(palette.background)
        .task { await load() }
    }

    @ViewBuilder
    private var panel: some View {
        switch session.tab {
        case .appearance:
            Section(prefs.t("外观", "Appearance")) {
                Picker(prefs.t("主题", "Theme"), selection: $prefs.theme) {
                    Text(prefs.t("跟随系统", "System")).tag(GleamThemeMode.system)
                    Text(prefs.t("浅色", "Light")).tag(GleamThemeMode.light)
                    Text(prefs.t("深色", "Dark")).tag(GleamThemeMode.dark)
                }
                Picker(prefs.t("语言", "Language"), selection: $prefs.language) {
                    Text("中文").tag(GleamLanguage.zh)
                    Text("English").tag(GleamLanguage.en)
                }
            }
        case .general:
            Section(prefs.t("称呼", "Name")) {
                TextField(prefs.t("称呼", "Name"), text: $personaName)
                Button(prefs.t("保存", "Save")) { Task { await save(["persona": ["name": personaName]]) } }
            }
        case .llm:
            Section(prefs.t("模型", "Model")) {
                GleamModelPresetForm(
                    providerID: $providerID,
                    planKind: $planKind,
                    model: $model,
                    baseURL: $baseURL,
                    apiKey: $apiKey,
                    keySaved: keySaved,
                    language: prefs.language
                )
                HStack {
                    Button(prefs.t("保存", "Save")) { Task { await saveModel() } }
                    Button(prefs.t("测试连接", "Test connection")) { Task { await testLLM() } }
                }
            }
        case .monitor:
            monitorPanel
        case .safety:
            Section(prefs.t("安全", "Safety")) {
                Text(prefs.t("写入与命令执行经过审批，记录留在本机。", "Writes and commands go through approval, and records stay on this machine."))
                if let safety = settings["safety"] as? [String: Any] {
                    LabeledContent(prefs.t("模式", "Mode"), value: safety["mode"] as? String ?? prefs.t("未设置", "Unset"))
                }
            }
        case .engine:
            Section(prefs.t("引擎", "Engine")) {
                Text(engine.engineInfo.isEmpty ? (engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")) : engine.engineInfo)
                Text(engine.dataDirectoryNote)
                    .foregroundStyle(palette.foregroundMuted)
            }
        case .memory:
            Section(prefs.t("记忆", "Memory")) {
                if memoryRows.isEmpty {
                    Text(prefs.t("还没有可读的记忆。", "No readable memories yet."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                ForEach(memoryRows, id: \.self) { row in
                    Text(row)
                }
            }
        }
    }

    private var monitorPanel: some View {
        Group {
            Section(prefs.t("概况", "Overview")) {
                LabeledContent(prefs.t("进行中", "Running"), value: "\(count(status: "running"))")
                LabeledContent(prefs.t("等待中", "Waiting"), value: "\(engine.approvals.count)")
                LabeledContent(prefs.t("失败", "Failed"), value: "\(count(status: "failed"))")
                LabeledContent(prefs.t("已完成", "Finished"), value: "\(finishedCount)")
            }
            Section(prefs.t("等待审批", "Waiting for approval")) {
                if engine.approvals.isEmpty {
                    Text(prefs.t("没有等待中的审批。", "No approvals waiting."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                ForEach(engine.approvals) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.reason.isEmpty ? item.taskID : item.reason)
                        Text(prefs.t("等待中", "Waiting"))
                            .foregroundStyle(palette.foregroundMuted)
                    }
                }
            }
            Section(prefs.t("任务", "Tasks")) {
                if engine.goals.isEmpty {
                    Text(prefs.t("还没有任务。", "No tasks yet."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                ForEach(engine.goals) { goal in
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(goal.goal)
                            Text(readableStatus(goal.status))
                                .foregroundStyle(statusColor(goal.status))
                        }
                        Spacer()
                        Text(goal.startedAt.isEmpty ? prefs.t("时间未知", "Time unknown") : goal.startedAt)
                            .font(.caption)
                            .foregroundStyle(palette.foregroundMuted)
                    }
                }
            }
        }
    }

    private var finishedCount: Int {
        engine.goals.filter { ["success", "partial", "cancelled"].contains($0.status) }.count
    }

    private func count(status: String) -> Int {
        engine.goals.filter { $0.status == status }.count
    }

    private func readableStatus(_ raw: String) -> String {
        switch raw {
        case "running": prefs.t("进行中", "Running")
        case "failed": prefs.t("失败", "Failed")
        case "partial": prefs.t("部分完成", "Partial")
        case "cancelled": prefs.t("已停止", "Stopped")
        case "success": prefs.t("完成", "Done")
        default: raw.isEmpty ? prefs.t("未知", "Unknown") : raw
        }
    }

    private func statusColor(_ raw: String) -> Color {
        switch raw {
        case "failed": palette.destructive
        case "running": palette.accent
        default: palette.foregroundMuted
        }
    }

    private func load() async {
        apiKey = GleamKeychain.read(service: "ai.gleam.mac", account: "model-api-key") ?? ""
        keySaved = !apiKey.isEmpty
        guard engine.isReady else {
            note = engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")
            return
        }
        do {
            settings = try await engine.apiGET("/api/settings")
            if let persona = settings["persona"] as? [String: Any] {
                personaName = persona["name"] as? String ?? ""
            }
            if let llm = settings["llm"] as? [String: Any] {
                let providerName = llm["provider"] as? String ?? llm["provider_id"] as? String ?? ""
                model = llm["model"] as? String ?? ""
                baseURL = llm["base_url"] as? String ?? ""
                if let matched = GleamProviderCatalog.match(providerName: providerName, baseURL: baseURL) {
                    providerID = matched.providerID
                    planKind = matched.planKind
                } else if !providerName.isEmpty || !baseURL.isEmpty {
                    providerID = GleamProviderCatalog.customID
                }
                if llm["api_key_set"] as? Bool == true {
                    keySaved = true
                }
            }
            try await engine.refreshMonitor()
            let memory = try await engine.apiGET("/api/memory?q=%E7%9A%84&k=20")
            let hits = memory["hits"] as? [[String: Any]] ?? []
            memoryRows = hits.compactMap { $0["content"] as? String }
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }

    private func save(_ patch: [String: Any]) async {
        do {
            settings = try await engine.apiPOST("/api/settings", body: patch)
            note = prefs.t("已保存", "Saved")
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }

    private func saveModel() async {
        do {
            if !apiKey.isEmpty {
                try GleamKeychain.save(apiKey, service: "ai.gleam.mac", account: "model-api-key")
                keySaved = true
            }
            let providerName = GleamProviderCatalog.provider(id: providerID)?.name ?? providerID
            var llm: [String: Any] = [
                "provider": providerID == GleamProviderCatalog.customID ? providerName : providerID,
                "provider_id": providerID,
                "plan": planKind,
                "model": model,
                "base_url": baseURL,
            ]
            if !apiKey.isEmpty {
                llm["api_key"] = apiKey
            }
            settings = try await engine.apiPOST("/api/settings", body: ["llm": llm])
            note = prefs.t("模型设置已保存", "Model settings saved")
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }

    private func testLLM() async {
        do {
            let json = try await engine.apiPOST("/api/llm/test", body: [:])
            if json["ok"] as? Bool == true {
                note = prefs.t("连接成功。", "Connection succeeded.")
            } else if let error = json["error"] as? String {
                note = GleamPlainError.sentence(error)
            } else {
                note = prefs.t("连接测试已返回。", "The connection test returned.")
            }
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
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
        Form {
            Section(prefs.t("自动化", "Automation")) {
                Text(prefs.t("到点自动执行目标。", "Run goals on a schedule."))
                    .foregroundStyle(palette.foregroundMuted)
                TextField(prefs.t("任务名", "Name"), text: $name)
                TextField(prefs.t("目标", "Goal"), text: $goal)
                TextField(prefs.t("何时", "When"), text: $when)
                Button(prefs.t("新建定时任务", "New schedule")) { Task { await create() } }
                if !note.isEmpty { Text(note).foregroundStyle(palette.foregroundMuted) }
            }
            Section(prefs.t("已排程", "Scheduled")) {
                if jobs.isEmpty {
                    Text(prefs.t("还没有定时任务。", "No schedules yet."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                ForEach(Array(jobs.enumerated()), id: \.offset) { _, job in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(job["name"] as? String ?? prefs.t("未命名", "Untitled"))
                        Text(job["goal"] as? String ?? "")
                            .foregroundStyle(palette.foregroundMuted)
                    }
                }
            }
        }
        .formStyle(.grouped)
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
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }

    private func create() async {
        do {
            _ = try await engine.apiPOST("/api/schedules", body: ["name": name, "goal": goal, "when": when])
            await load()
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }
}

struct MacSafetyView: View {
    @Environment(\.gleamPalette) private var palette
    @Environment(\.openSettings) private var openSettings
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @EnvironmentObject private var session: MacSettingsSession
    @State private var auditNote = ""

    var body: some View {
        Form {
            Section(prefs.t("安全", "Safety")) {
                Text(prefs.t("本地优先。写入与命令执行经过审批，记录留在本机。", "Local first. Writes and commands go through approval, and records stay on this machine."))
                    .foregroundStyle(palette.foregroundMuted)
                Button(prefs.t("打开安全设置", "Open safety settings")) {
                    session.tab = .safety
                    openSettings()
                }
                Button(prefs.t("查看审计记录", "View audit log")) {
                    Task { await loadAudit() }
                }
                Button(prefs.t("打开模型设置", "Open model settings")) {
                    session.tab = .llm
                    openSettings()
                }
                if !auditNote.isEmpty {
                    Text(auditNote)
                }
            }
        }
        .formStyle(.grouped)
        .background(palette.background)
    }

    private func loadAudit() async {
        do {
            let json = try await engine.apiGET("/api/security/audit")
            let entries = json["entries"] as? [[String: Any]] ?? json["items"] as? [[String: Any]] ?? []
            if entries.isEmpty {
                auditNote = prefs.t("还没有审计记录。", "No audit records yet.")
            } else {
                auditNote = prefs.t("已读取 \(entries.count) 条审计记录。", "Loaded \(entries.count) audit records.")
            }
        } catch {
            auditNote = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }
}
