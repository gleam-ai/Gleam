import Combine
import Foundation
import Security

struct GleamReady: Equatable {
    var addr: String
    var pid: Int
    var version: String
}

struct GleamConversation: Identifiable, Equatable {
    var id: String
    var title: String
    var preview: String
    var updatedAt: String
}

struct GleamGoal: Identifiable, Equatable {
    var id: String
    var goal: String
    var status: String
    var conversationID: String
    var score: Int?
    var error: String?
    var chatText: String
    var startedAt: String
}

struct GleamApproval: Identifiable, Equatable {
    var id: String
    var taskID: String
    var reason: String
    var risk: String
}

struct GleamLiveEvent: Identifiable, Equatable {
    var id = UUID()
    var type: String
    var text: String
}

enum GleamEngineState: Equatable {
    case idle
    case starting
    case ready(GleamReady)
    case failed(String)
}

@MainActor
final class GleamEngine: ObservableObject {
    @Published private(set) var state: GleamEngineState = .idle
    @Published private(set) var conversations: [GleamConversation] = []
    @Published private(set) var goals: [GleamGoal] = []
    @Published private(set) var approvals: [GleamApproval] = []
    @Published private(set) var events: [GleamLiveEvent] = []
    @Published private(set) var engineInfo: String = ""
    @Published private(set) var dataDirectoryNote: String = ""
    @Published var lastSubmitMessage: String = ""
    @Published var terminalLines: [String] = []
    @Published var needsModelSettings = false

    private var process: Process?
    private var stdinHandle: FileHandle?
    private var token = ""
    private var baseURL: URL?
    private var sseTask: Task<Void, Never>?
    private let session = URLSession(configuration: .ephemeral)

    var isReady: Bool {
        if case .ready = state { return true }
        return false
    }

    var failureReason: String? {
        if case .failed(let reason) = state { return reason }
        return nil
    }

    func start() async {
        guard case .idle = state else { return }
        state = .starting
        appendEvent("engine", "正在启动 gleam desktop-sidecar")
        inspectDataDirectory()

        do {
            let binary = try locateEngineBinary()
            let token = Self.makeToken()
            self.token = token
            let launched = try launchSidecar(binary: binary, token: token)
            process = launched.process
            stdinHandle = launched.stdin
            let ready = try await waitForReady(stdout: launched.stdout, stderr: launched.stderr, process: launched.process)
            guard let url = URL(string: "http://\(ready.addr)") else {
                throw EngineError.message("就绪地址无效：\(ready.addr)")
            }
            baseURL = url
            state = .ready(ready)
            inspectDataDirectory()
            appendEvent("engine", "GLEAM_READY \(ready.addr) pid \(ready.pid) \(ready.version)")
            try await refreshAll()
            startSSE()
        } catch {
            stopProcess()
            let reason = (error as? EngineError)?.text ?? error.localizedDescription
            state = .failed(reason)
            appendEvent("engine", "引擎未能启动：\(reason)")
        }
    }

    func shutdown() {
        sseTask?.cancel()
        sseTask = nil
        if let stdinHandle {
            if let data = "{\"cmd\":\"shutdown\"}\n".data(using: .utf8) {
                try? stdinHandle.write(contentsOf: data)
            }
            try? stdinHandle.close()
        }
        stdinHandle = nil
        if let process, process.isRunning {
            process.terminate()
        }
        process = nil
    }

    func refreshAll() async throws {
        conversations = try await fetchConversations()
        goals = try await fetchGoals()
        approvals = try await fetchApprovals()
        if let info = try await fetchInfo() {
            engineInfo = info
        }
    }

    func refreshMonitor() async throws {
        try await refreshAll()
    }

    func createConversation() async throws -> String {
        let json = try await postJSON(path: "/api/conversations", body: [:])
        guard let id = json["id"] as? String else {
            throw EngineError.message("新建对话没有返回 id")
        }
        conversations = try await fetchConversations()
        return id
    }

    func submit(goal: String, taskMode: GleamTaskMode, permission: GleamPermission, conversationID: String?) async {
        lastSubmitMessage = ""
        guard isReady else {
            lastSubmitMessage = failureReason ?? "引擎尚未就绪，不能发送。"
            return
        }
        var body: [String: Any] = [
            "goal": goal,
            "mode": permission.engineMode,
            "task_mode": taskMode.rawValue,
        ]
        if let conversationID, !conversationID.isEmpty {
            body["conversation_id"] = conversationID
        }
        do {
            let json = try await postJSON(path: "/api/goals", body: body)
            let taskID = json["task_id"] as? String ?? ""
            let warning = json["warning"] as? String
            if let warning, !warning.isEmpty {
                lastSubmitMessage = GleamPlainError.sentence(warning)
                if GleamPlainError.isMissingKey(warning) {
                    needsModelSettings = true
                }
            } else if taskID.isEmpty {
                lastSubmitMessage = "引擎已响应，但没有返回任务编号。"
            } else {
                lastSubmitMessage = "任务已提交：\(taskID)"
            }
            appendEvent("goal", lastSubmitMessage)
            try await refreshAll()
        } catch {
            let raw = (error as? EngineError)?.text ?? error.localizedDescription
            lastSubmitMessage = GleamPlainError.sentence(raw)
            if GleamPlainError.isMissingKey(raw) {
                needsModelSettings = true
            }
            appendEvent("goal", lastSubmitMessage)
        }
    }

    func modelKeyMissing() async -> Bool {
        if let key = GleamKeychain.read(service: "ai.gleam.mac", account: "model-api-key"), !key.isEmpty {
            return false
        }
        guard isReady else { return false }
        do {
            let json = try await apiGET("/api/settings")
            let llm = json["llm"] as? [String: Any]
            return llm?["api_key_set"] as? Bool != true
        } catch {
            return false
        }
    }

    func resolveApproval(id: String, approved: Bool) async {
        do {
            _ = try await postJSON(path: "/api/approvals/\(id)", body: ["approved": approved, "note": ""])
            approvals = try await fetchApprovals()
            appendEvent("approval", approved ? "已批准 \(id)" : "已拒绝 \(id)")
        } catch {
            appendEvent("approval", "审批失败：\((error as? EngineError)?.text ?? error.localizedDescription)")
        }
    }

    func runTerminal(_ command: String) async {
        let trimmed = command.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        terminalLines.append("$ \(trimmed)")
        guard isReady else {
            terminalLines.append(failureReason ?? "引擎尚未就绪，命令没有执行。")
            return
        }
        do {
            let json = try await postJSON(
                path: "/api/tools/call",
                body: [
                    "name": "shell.exec",
                    "args": ["command": trimmed],
                    "request_id": UUID().uuidString,
                ]
            )
            if let output = json["output"] as? [String: Any] {
                if let stdout = output["stdout"] as? String, !stdout.isEmpty {
                    terminalLines.append(stdout.trimmingCharacters(in: .newlines))
                }
                if let stderr = output["stderr"] as? String, !stderr.isEmpty {
                    terminalLines.append(stderr.trimmingCharacters(in: .newlines))
                }
                if let code = output["exit_code"] as? Int, code != 0 {
                    terminalLines.append("退出码 \(code)")
                }
            } else if let error = json["error"] as? String {
                terminalLines.append(error)
            } else {
                terminalLines.append("命令已返回，但没有可读输出。")
            }
        } catch {
            terminalLines.append("命令失败：\((error as? EngineError)?.text ?? error.localizedDescription)")
        }
    }

    private func inspectDataDirectory() {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let dir = home.appendingPathComponent(".gleam")
        var isDir: ObjCBool = false
        if FileManager.default.fileExists(atPath: dir.path, isDirectory: &isDir), isDir.boolValue {
            dataDirectoryNote = "已找到 \(dir.path)"
        } else {
            dataDirectoryNote = "还没有 \(dir.path)，引擎启动后会按现有规则创建。"
        }
    }

    private func locateEngineBinary() throws -> URL {
        var candidates: [URL] = []
        if let env = ProcessInfo.processInfo.environment["GLEAM_ENGINE_BIN"], !env.isEmpty {
            candidates.append(URL(fileURLWithPath: env))
        }
        if let bundled = Bundle.main.url(forResource: "gleam", withExtension: nil) {
            candidates.append(bundled)
        }
        if let resource = Bundle.main.resourceURL?.appendingPathComponent("gleam") {
            candidates.append(resource)
        }
        var cursor = Bundle.main.bundleURL
        for _ in 0..<8 {
            candidates.append(cursor.appendingPathComponent("bin/gleam"))
            candidates.append(cursor.appendingPathComponent("gleam"))
            cursor.deleteLastPathComponent()
        }
        candidates.append(URL(fileURLWithPath: "/Users/lume/agent/repos/Gleam/bin/gleam"))

        for url in candidates {
            if FileManager.default.isExecutableFile(atPath: url.path) {
                return url
            }
        }
        throw EngineError.message("找不到 gleam 引擎。已查找应用包内的 gleam、GLEAM_ENGINE_BIN 和仓库 bin/gleam。")
    }

    private func launchSidecar(binary: URL, token: String) throws -> (process: Process, stdin: FileHandle, stdout: FileHandle, stderr: Pipe) {
        let process = Process()
        process.executableURL = binary
        process.arguments = ["desktop-sidecar"]
        var env = ProcessInfo.processInfo.environment
        env["GLEAM_WEBUI_TOKEN"] = token
        process.environment = env

        let stdin = Pipe()
        let stdout = Pipe()
        let stderr = Pipe()
        process.standardInput = stdin
        process.standardOutput = stdout
        process.standardError = stderr
        do {
            try process.run()
        } catch {
            throw EngineError.message("无法启动 \(binary.path)：\(error.localizedDescription)")
        }
        return (process, stdin.fileHandleForWriting, stdout.fileHandleForReading, stderr)
    }

    private func waitForReady(stdout: FileHandle, stderr: Pipe, process: Process) async throws -> GleamReady {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                var buffer = Data()
                let deadline = Date().addingTimeInterval(20)
                while Date() < deadline {
                    if !process.isRunning && buffer.isEmpty {
                        let err = String(data: stderr.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
                        continuation.resume(throwing: EngineError.message(Self.sidecarExitReason(code: process.terminationStatus, stderr: err)))
                        return
                    }
                    let chunk = stdout.availableData
                    if chunk.isEmpty {
                        Thread.sleep(forTimeInterval: 0.05)
                        continue
                    }
                    buffer.append(chunk)
                    if let text = String(data: buffer, encoding: .utf8),
                       let line = text.split(separator: "\n", omittingEmptySubsequences: false).first(where: { $0.hasPrefix("GLEAM_READY ") })
                    {
                        let payload = String(line.dropFirst("GLEAM_READY ".count))
                        if let data = payload.data(using: .utf8),
                           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                           let addr = json["addr"] as? String
                        {
                            let pid = json["pid"] as? Int ?? Int(process.processIdentifier)
                            let version = json["version"] as? String ?? ""
                            continuation.resume(returning: GleamReady(addr: addr, pid: Int(pid), version: version))
                            return
                        }
                        continuation.resume(throwing: EngineError.message("GLEAM_READY 行无法解析：\(payload)"))
                        return
                    }
                }
                let err = String(data: stderr.fileHandleForReading.availableData, encoding: .utf8) ?? ""
                continuation.resume(throwing: EngineError.message("等待 GLEAM_READY 超时。\(err)"))
            }
        }
    }

    private func startSSE() {
        sseTask?.cancel()
        sseTask = Task { [weak self] in
            guard let self else { return }
            await self.listenSSE()
        }
    }

    private func listenSSE() async {
        guard let baseURL else { return }
        var request = URLRequest(url: baseURL.appendingPathComponent("api/events"))
        request.setValue(token, forHTTPHeaderField: "X-Gleam-Token")
        request.timeoutInterval = 60 * 60
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
                appendEvent("sse", "事件流没有打开")
                return
            }
            var eventName = "message"
            for try await line in bytes.lines {
                if Task.isCancelled { return }
                if line.hasPrefix("event:") {
                    eventName = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
                } else if line.hasPrefix("data:") {
                    let data = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                    appendEvent(eventName, data)
                    if eventName == "approval" || eventName == "completed" || eventName == "approval_resolved" || eventName == "progress" {
                        try? await refreshAll()
                    }
                }
            }
        } catch {
            if !Task.isCancelled {
                appendEvent("sse", "事件流中断：\(error.localizedDescription)")
            }
        }
    }

    private func fetchConversations() async throws -> [GleamConversation] {
        let json = try await getJSON(path: "/api/conversations")
        let items = json["conversations"] as? [[String: Any]] ?? []
        return items.compactMap { item in
            guard let id = item["id"] as? String else { return nil }
            return GleamConversation(
                id: id,
                title: (item["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "未命名对话",
                preview: item["preview"] as? String ?? "",
                updatedAt: item["updated_at"] as? String ?? ""
            )
        }
    }

    private func fetchGoals() async throws -> [GleamGoal] {
        let json = try await getJSON(path: "/api/goals")
        let items = json["goals"] as? [[String: Any]] ?? []
        return items.compactMap { item in
            guard let id = item["task_id"] as? String else { return nil }
            let result = item["result"] as? [String: Any]
            return GleamGoal(
                id: id,
                goal: item["goal"] as? String ?? "",
                status: item["status"] as? String ?? "",
                conversationID: item["conversation_id"] as? String ?? "",
                score: result?["score"] as? Int,
                error: (result?["error"] as? String).map(GleamPlainError.sentence),
                chatText: item["chat_text"] as? String ?? "",
                startedAt: Self.readableTime(item["started_at"])
            )
        }
    }

    private func fetchApprovals() async throws -> [GleamApproval] {
        let json = try await getJSON(path: "/api/approvals")
        let items = json["approvals"] as? [[String: Any]] ?? []
        return items.compactMap { item in
            guard let id = item["id"] as? String else { return nil }
            return GleamApproval(
                id: id,
                taskID: item["task_id"] as? String ?? "",
                reason: item["reason"] as? String ?? "",
                risk: item["risk"] as? String ?? ""
            )
        }
    }

    private func fetchInfo() async throws -> String? {
        let json = try await getJSON(path: "/api/info")
        let version = json["version"] as? String ?? ""
        let model = json["model"] as? String ?? ""
        if version.isEmpty && model.isEmpty { return nil }
        return "引擎 \(version) · 模型 \(model.isEmpty ? "未配置" : model)"
    }

    func apiGET(_ path: String) async throws -> [String: Any] {
        try await send(path: path, method: "GET", body: nil, timeout: 60)
    }

    func apiPOST(_ path: String, body: [String: Any], timeout: TimeInterval = 60) async throws -> [String: Any] {
        try await send(path: path, method: "POST", body: body, timeout: timeout)
    }

    func apiDELETE(_ path: String) async throws -> [String: Any] {
        try await send(path: path, method: "DELETE", body: nil, timeout: 60)
    }

    func apiErrorText(_ error: Error) -> String {
        (error as? EngineError)?.text ?? error.localizedDescription
    }

    private func getJSON(path: String) async throws -> [String: Any] {
        try await send(path: path, method: "GET", body: nil, timeout: 60)
    }

    private func postJSON(path: String, body: [String: Any]) async throws -> [String: Any] {
        try await send(path: path, method: "POST", body: body, timeout: 60)
    }

    private func send(path: String, method: String, body: [String: Any]?, timeout: TimeInterval) async throws -> [String: Any] {
        guard isReady || state == .starting else {
            throw EngineError.message(failureReason ?? "引擎尚未就绪")
        }
        guard let baseURL else { throw EngineError.message("引擎地址还没有就绪") }
        guard let url = URL(string: path, relativeTo: baseURL) else {
            throw EngineError.message("无效路径 \(path)")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = timeout
        request.setValue(token, forHTTPHeaderField: "X-Gleam-Token")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let parsed = try? JSONSerialization.jsonObject(with: data)
        let json = parsed as? [String: Any] ?? [:]
        if status >= 400 {
            let message = json["error"] as? String ?? String(data: data, encoding: .utf8) ?? "HTTP \(status)"
            throw EngineError.message(message)
        }
        if json.isEmpty, let array = parsed as? [Any] {
            return ["items": array]
        }
        return json
    }

    private func appendEvent(_ type: String, _ text: String) {
        events.insert(GleamLiveEvent(type: type, text: text), at: 0)
        if events.count > 80 {
            events = Array(events.prefix(80))
        }
    }

    private func stopProcess() {
        sseTask?.cancel()
        if let process, process.isRunning {
            process.terminate()
        }
        process = nil
    }

    private static func makeToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func readableTime(_ value: Any?) -> String {
        let raw: String
        if let text = value as? String {
            raw = text
        } else {
            return ""
        }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
        guard let date else { return raw }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "MM-dd HH:mm"
        return formatter.string(from: date)
    }

    private static func sidecarExitReason(code: Int32, stderr: String) -> String {
        let trimmed = stderr.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return "desktop-sidecar 在就绪前退出，状态码 \(code)。"
        }
        return "desktop-sidecar 在就绪前退出，状态码 \(code)。\(trimmed)"
    }
}

enum EngineError: Error {
    case message(String)

    var text: String {
        switch self {
        case .message(let text): text
        }
    }
}
