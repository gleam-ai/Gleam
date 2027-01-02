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

struct IOSApproval: Identifiable, Equatable {
    var id: String
    var reason: String
}

@MainActor
final class IOSStore: ObservableObject {
    @Published var engineReachable = false
    @Published var engineNote = "这台设备不能启动 Mac 上的 Go 引擎。现在没有可连接的引擎，任务不会假装已经完成。"
    @Published var tasks: [IOSTask] = []
    @Published var approvals: [IOSApproval] = []
    @Published var engineHost = ""
    @Published var engineToken = ""

    private let tasksKey = "gleam.ios.tasks"

    init() {
        if let data = UserDefaults.standard.data(forKey: tasksKey),
           let decoded = try? JSONDecoder().decode([IOSTask].self, from: data)
        {
            tasks = decoded
        }
        engineHost = UserDefaults.standard.string(forKey: "gleam.ios.engineHost") ?? ""
        engineToken = IOSKeychain.read(account: "engine-token") ?? ""
    }

    func probeEngine() async {
        let host = engineHost.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !host.isEmpty, let url = URL(string: host.hasPrefix("http") ? host : "http://\(host)") else {
            engineReachable = false
            engineNote = "这台设备不能启动 Mac 上的 Go 引擎 desktop-sidecar。没有填写可连接的引擎地址，所以现在连不上引擎。"
            return
        }
        var request = URLRequest(url: url.appendingPathComponent("api/info"))
        request.timeoutInterval = 4
        if !engineToken.isEmpty {
            request.setValue(engineToken, forHTTPHeaderField: "X-Gleam-Token")
        }
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 200 {
                engineReachable = true
                let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                let version = json?["version"] as? String ?? ""
                engineNote = version.isEmpty ? "已连接到引擎。" : "已连接到引擎 \(version)。"
            } else {
                engineReachable = false
                engineNote = "引擎地址有响应，但状态码是 \(status)。任务不会假装已经完成。"
            }
        } catch {
            engineReachable = false
            engineNote = "连不上引擎：\(error.localizedDescription)。这台设备不能启动 Mac sidecar。"
        }
    }

    func submit(goal: String, mode: GleamTaskMode, permission: GleamPermission) async {
        await probeEngine()
        if engineReachable {
            await submitToEngine(goal: goal, mode: mode, permission: permission)
            return
        }
        let task = IOSTask(
            id: UUID().uuidString,
            goal: goal,
            mode: mode.title,
            permission: permission.title,
            status: "failed",
            result: engineNote,
            createdAt: Date()
        )
        tasks.insert(task, at: 0)
        persist()
    }

    func search(_ query: String) -> [IOSTask] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if q.isEmpty { return tasks }
        return tasks.filter { $0.goal.localizedCaseInsensitiveContains(q) || $0.result.localizedCaseInsensitiveContains(q) }
    }

    private func submitToEngine(goal: String, mode: GleamTaskMode, permission: GleamPermission) async {
        guard let base = URL(string: engineHost.hasPrefix("http") ? engineHost : "http://\(engineHost)") else { return }
        var request = URLRequest(url: base.appendingPathComponent("api/goals"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !engineToken.isEmpty {
            request.setValue(engineToken, forHTTPHeaderField: "X-Gleam-Token")
        }
        request.httpBody = try? JSONSerialization.data(withJSONObject: [
            "goal": goal,
            "mode": permission.engineMode,
            "task_mode": mode.rawValue,
        ])
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            let message: String
            if status >= 400 {
                message = json["error"] as? String ?? String(data: data, encoding: .utf8) ?? "HTTP \(status)"
            } else if let warning = json["warning"] as? String, !warning.isEmpty {
                message = warning
            } else {
                message = "任务已提交：\(json["task_id"] as? String ?? "")"
            }
            tasks.insert(
                IOSTask(
                    id: json["task_id"] as? String ?? UUID().uuidString,
                    goal: goal,
                    mode: mode.title,
                    permission: permission.title,
                    status: status >= 400 ? "failed" : "running",
                    result: message,
                    createdAt: Date()
                ),
                at: 0
            )
            persist()
        } catch {
            tasks.insert(
                IOSTask(
                    id: UUID().uuidString,
                    goal: goal,
                    mode: mode.title,
                    permission: permission.title,
                    status: "failed",
                    result: "发送失败：\(error.localizedDescription)",
                    createdAt: Date()
                ),
                at: 0
            )
            persist()
        }
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(tasks) {
            UserDefaults.standard.set(data, forKey: tasksKey)
        }
    }
}

enum IOSDesktopLimit: String, CaseIterable, Identifiable {
    case shell
    case terminal
    case worktree
    case gitPush
    case computerUse
    case capture
    case tray
    case runtimes
    case mcp
    case workspace

    var id: String { rawValue }

    func title(_ language: GleamLanguage) -> String {
        switch (self, language) {
        case (.shell, .zh): "Shell"
        case (.terminal, .zh): "持久终端"
        case (.worktree, .zh): "Worktree"
        case (.gitPush, .zh): "Git 推送"
        case (.computerUse, .zh): "电脑操控"
        case (.capture, .zh): "截取其他应用"
        case (.tray, .zh): "托盘"
        case (.runtimes, .zh): "捆绑运行时"
        case (.mcp, .zh): "本地 MCP"
        case (.workspace, .zh): "任意工作区路径"
        case (.shell, .en): "Shell"
        case (.terminal, .en): "Persistent terminal"
        case (.worktree, .en): "Worktree"
        case (.gitPush, .en): "Git push"
        case (.computerUse, .en): "Computer use"
        case (.capture, .en): "Capture other apps"
        case (.tray, .en): "Tray"
        case (.runtimes, .en): "Bundled runtimes"
        case (.mcp, .en): "Local MCP"
        case (.workspace, .en): "Arbitrary workspace paths"
        }
    }

    func reason(_ language: GleamLanguage) -> String {
        switch (self, language) {
        case (.shell, .zh): "iOS 不能启动任意 shell，所以这条命令没有执行。"
        case (.terminal, .zh): "iOS 没有持久终端进程，底部命令行在这台设备上不可用。"
        case (.worktree, .zh): "iOS 不能管理桌面 Git worktree。"
        case (.gitPush, .zh): "iOS 客户端不能从本机工作区执行 Git 推送。"
        case (.computerUse, .zh): "iOS 不能操控其他应用，也不会显示已经操作成功。"
        case (.capture, .zh): "iOS 不能截取其他应用的屏幕。"
        case (.tray, .zh): "iOS 没有桌面托盘。"
        case (.runtimes, .zh): "iOS 不能捆绑并启动桌面 Node 或 uv 运行时。"
        case (.mcp, .zh): "iOS 不能用 npx 或 uvx 启动本地 MCP 子进程。"
        case (.workspace, .zh): "iOS 不能打开任意电脑路径，只能使用你通过文件选择器导入的文件。"
        case (.shell, .en): "iOS cannot start an arbitrary shell, so the command did not run."
        case (.terminal, .en): "iOS has no persistent terminal process."
        case (.worktree, .en): "iOS cannot manage desktop Git worktrees."
        case (.gitPush, .en): "The iOS client cannot push from a desktop workspace."
        case (.computerUse, .en): "iOS cannot control other apps and will not claim that it did."
        case (.capture, .en): "iOS cannot capture other apps."
        case (.tray, .en): "iOS has no desktop tray."
        case (.runtimes, .en): "iOS cannot bundle and launch desktop Node or uv runtimes."
        case (.mcp, .en): "iOS cannot start local MCP servers with npx or uvx."
        case (.workspace, .en): "iOS cannot open arbitrary computer paths. Use the document picker."
        }
    }
}
