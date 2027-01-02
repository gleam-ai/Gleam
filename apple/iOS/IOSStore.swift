import Combine
import Foundation

struct IOSTask: Identifiable, Equatable, Codable {
    var id: String
    var goal: String
    var mode: String
    var permission: String
    var status: String
    var result: String
    var createdAt: Date
}

@MainActor
final class IOSStore: ObservableObject {
    @Published var tasks: [IOSTask] = []
    @Published var needsModelForm = false
    @Published var providerName = GleamModelClient.defaultConfig.providerName
    @Published var providerID = "tokendance"
    @Published var planKind = "token"
    @Published var baseURL = GleamModelClient.defaultConfig.baseURL
    @Published var model = GleamModelClient.defaultConfig.model

    private let tasksKey = "gleam.ios.tasks"

    init() {
        if let data = UserDefaults.standard.data(forKey: tasksKey),
           let decoded = try? JSONDecoder().decode([IOSTask].self, from: data)
        {
            tasks = decoded
        }
        providerName = UserDefaults.standard.string(forKey: "gleam.ios.provider") ?? providerName
        providerID = UserDefaults.standard.string(forKey: "gleam.ios.providerID") ?? providerID
        planKind = UserDefaults.standard.string(forKey: "gleam.ios.plan") ?? planKind
        baseURL = UserDefaults.standard.string(forKey: "gleam.ios.baseURL") ?? baseURL
        model = UserDefaults.standard.string(forKey: "gleam.ios.model") ?? model
        if let matched = GleamProviderCatalog.match(providerName: providerName, baseURL: baseURL) {
            providerID = matched.providerID
            planKind = matched.planKind
        }
    }

    var hasModelKey: Bool {
        !(IOSKeychain.read(account: "model-api-key") ?? "").isEmpty
    }

    func saveModelSettings(apiKey: String) throws {
        if let preset = GleamProviderCatalog.provider(id: providerID) {
            providerName = preset.name
        }
        UserDefaults.standard.set(providerName, forKey: "gleam.ios.provider")
        UserDefaults.standard.set(providerID, forKey: "gleam.ios.providerID")
        UserDefaults.standard.set(planKind, forKey: "gleam.ios.plan")
        UserDefaults.standard.set(baseURL, forKey: "gleam.ios.baseURL")
        UserDefaults.standard.set(model, forKey: "gleam.ios.model")
        if !apiKey.isEmpty {
            try IOSKeychain.save(apiKey, account: "model-api-key")
        }
    }

    func submit(goal: String, mode: GleamTaskMode, permission: GleamPermission) async {
        guard let apiKey = IOSKeychain.read(account: "model-api-key"), !apiKey.isEmpty else {
            needsModelForm = true
            return
        }
        let id = UUID().uuidString
        tasks.insert(
            IOSTask(
                id: id,
                goal: goal,
                mode: mode.title,
                permission: permission.title,
                status: "running",
                result: "正在向模型发送…",
                createdAt: Date()
            ),
            at: 0
        )
        persist()
        do {
            let reply = try await GleamModelClient.chat(
                prompt: goal,
                apiKey: apiKey,
                config: GleamModelConfig(providerName: providerName, baseURL: baseURL, model: model)
            )
            update(id: id, status: "success", result: reply)
            GleamNotify.request()
            GleamNotify.taskFinished(title: "微光", body: "任务已完成。")
        } catch {
            let raw = (error as? GleamFinanceError)?.text ?? error.localizedDescription
            update(id: id, status: "failed", result: GleamPlainError.sentence(raw))
            if GleamPlainError.isMissingKey(raw) {
                needsModelForm = true
            }
            GleamNotify.taskFinished(title: "微光", body: "任务没有完成。")
        }
    }

    func search(_ query: String) -> [IOSTask] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if q.isEmpty { return tasks }
        return tasks.filter { $0.goal.localizedCaseInsensitiveContains(q) || $0.result.localizedCaseInsensitiveContains(q) }
    }

    private func update(id: String, status: String, result: String) {
        guard let index = tasks.firstIndex(where: { $0.id == id }) else { return }
        tasks[index].status = status
        tasks[index].result = result
        persist()
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(tasks) {
            UserDefaults.standard.set(data, forKey: tasksKey)
        }
    }
}

enum IOSDesktopLimit: String, CaseIterable, Identifiable {
    case shell
    case git
    case mcp
    case computerUse

    var id: String { rawValue }

    func title(_ language: GleamLanguage) -> String {
        switch (self, language) {
        case (.shell, .zh): "Shell"
        case (.git, .zh): "本地 Git"
        case (.mcp, .zh): "npx MCP"
        case (.computerUse, .zh): "电脑操控"
        case (.shell, .en): "Shell"
        case (.git, .en): "Local Git"
        case (.mcp, .en): "npx MCP"
        case (.computerUse, .en): "Computer use"
        }
    }

    func reason(_ language: GleamLanguage) -> String {
        switch (self, language) {
        case (.shell, .zh): "iPhone 不能启动任意 shell。"
        case (.git, .zh): "iPhone 不能运行本机 git 程序。"
        case (.mcp, .zh): "iPhone 不能用 npx 启动本地 MCP。"
        case (.computerUse, .zh): "iPhone 不能操控其他应用。"
        case (.shell, .en): "iPhone cannot start an arbitrary shell."
        case (.git, .en): "iPhone cannot run a local git binary."
        case (.mcp, .en): "iPhone cannot start local MCP servers with npx."
        case (.computerUse, .en): "iPhone cannot control other apps."
        }
    }
}
