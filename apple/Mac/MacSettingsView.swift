import SwiftUI

enum MacSettingsTab: String, CaseIterable, Identifiable {
    case appearance, llm, monitor, safety, engine, memory, general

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
}

struct MacSettingsView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var tab: MacSettingsTab
    @State private var settings: [String: Any] = [:]
    @State private var note = ""
    @State private var apiKey = ""
    @State private var provider = ""
    @State private var model = ""
    @State private var baseURL = ""
    @State private var keySaved = false
    @State private var personaName = ""
    @State private var memoryRows: [String] = []

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 6) {
                Text(prefs.t("通用", "General"))
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(palette.foregroundMuted)
                settingsRow(.appearance)
                settingsRow(.general)
                Text(prefs.t("模型与任务", "Models and tasks"))
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(palette.foregroundMuted)
                    .padding(.top, 10)
                settingsRow(.llm)
                settingsRow(.monitor)
                settingsRow(.memory)
                Text(prefs.t("本机", "This Mac"))
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(palette.foregroundMuted)
                    .padding(.top, 10)
                settingsRow(.safety)
                settingsRow(.engine)
                Spacer()
            }
            .padding(16)
            .frame(width: 220)
            Divider()
            Form {
                panel
                if !note.isEmpty {
                    Text(note)
                        .foregroundStyle(palette.foregroundMuted)
                }
            }
            .formStyle(.grouped)
            .padding(12)
        }
        .background(palette.background)
        .task { await load() }
    }

    private func settingsRow(_ item: MacSettingsTab) -> some View {
        Button(item.title(prefs.language)) { tab = item }
            .buttonStyle(.plain)
            .foregroundStyle(tab == item ? palette.accent : palette.foreground)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 4)
    }

    @ViewBuilder
    private var panel: some View {
        switch tab {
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
                TextField(prefs.t("厂商", "Provider"), text: $provider)
                TextField(prefs.t("模型", "Model"), text: $model)
                TextField(prefs.t("接口地址", "Base URL"), text: $baseURL)
                SecureField(prefs.t("API Key", "API Key"), text: $apiKey)
                if keySaved {
                    Text(prefs.t("钥匙串里已有模型密钥。", "A model key is already in the Keychain."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                HStack {
                    Button(prefs.t("保存", "Save")) { Task { await saveModel() } }
                    Button(prefs.t("测试连接", "Test connection")) { Task { await testLLM() } }
                }
            }
        case .monitor:
            Section(prefs.t("任务监控", "Task monitor")) {
                if engine.goals.isEmpty {
                    Text(prefs.t("还没有任务。", "No tasks yet."))
                        .foregroundStyle(palette.foregroundMuted)
                }
                ForEach(engine.goals) { goal in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(goal.goal)
                        Text(readableStatus(goal.status))
                            .foregroundStyle(palette.foregroundMuted)
                        if let error = goal.error, !error.isEmpty {
                            Text(GleamPlainError.sentence(error))
                                .foregroundStyle(palette.destructive)
                        }
                    }
                }
            }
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
                provider = llm["provider"] as? String ?? llm["provider_id"] as? String ?? ""
                model = llm["model"] as? String ?? ""
                baseURL = llm["base_url"] as? String ?? ""
                if llm["api_key_set"] as? Bool == true {
                    keySaved = true
                }
            }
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
            var llm: [String: Any] = [
                "provider": provider,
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
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @Binding var destination: GleamPrimaryDestination
    @Binding var settingsTab: MacSettingsTab
    @State private var auditNote = ""

    var body: some View {
        Form {
            Section(prefs.t("安全", "Safety")) {
                Text(prefs.t("本地优先。写入与命令执行经过审批，记录留在本机。", "Local first. Writes and commands go through approval, and records stay on this machine."))
                    .foregroundStyle(palette.foregroundMuted)
                Button(prefs.t("打开安全设置", "Open safety settings")) {
                    settingsTab = .safety
                    destination = .settings
                }
                Button(prefs.t("查看审计记录", "View audit log")) {
                    Task { await loadAudit() }
                }
                Button(prefs.t("打开模型设置", "Open model settings")) {
                    settingsTab = .llm
                    destination = .settings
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
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }

    private func save() async {
        do {
            if !apiKey.isEmpty {
                try GleamKeychain.save(apiKey, service: "ai.gleam.mac", account: "model-api-key")
            }
            _ = try await engine.apiPOST("/api/onboarding", body: [
                "provider_id": providerID,
                "api_key": apiKey,
                "mode": mode,
            ])
            isPresented = false
        } catch {
            note = GleamPlainError.sentence(engine.apiErrorText(error))
        }
    }
}
