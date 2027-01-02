import SwiftUI

enum MacLibrarySection: String, CaseIterable, Identifiable {
    case hub
    case memory
    case sites
    case growth
    case skills
    case tools
    case market
    case geo

    var id: String { rawValue }
}

struct MacLibraryView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @State private var section: MacLibrarySection = .hub
    @State private var rows: [String] = []
    @State private var note = ""
    @State private var memoryQuery = " "
    @State private var memoryDraft = ""
    @State private var geoText = ""

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 6) {
                Text(prefs.t("资料与能力", "Library"))
                    .font(.system(size: 15, weight: .semibold))
                    .padding(.bottom, 8)
                navButton(.hub, prefs.t("总览", "Overview"))
                Text(prefs.t("资料与产出", "Knowledge and work"))
                    .font(.system(size: 11))
                    .foregroundStyle(palette.foregroundMuted)
                    .padding(.top, 8)
                navButton(.memory, prefs.t("记忆", "Memory"))
                navButton(.sites, prefs.t("网页作品", "Web works"))
                navButton(.growth, prefs.t("使用回顾", "Usage review"))
                Text(prefs.t("工具与扩展", "Tools and extensions"))
                    .font(.system(size: 11))
                    .foregroundStyle(palette.foregroundMuted)
                    .padding(.top, 8)
                navButton(.skills, prefs.t("技能", "Skills"))
                navButton(.tools, prefs.t("工具", "Tools"))
                navButton(.market, prefs.t("扩展目录", "Catalog"))
                navButton(.geo, prefs.t("内容分析", "Content analysis"))
                Spacer()
            }
            .padding(16)
            .frame(width: 200)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(title)
                        .font(.system(size: 22, weight: .semibold))
                    Text(subtitle)
                        .font(.system(size: 13))
                        .foregroundStyle(palette.foregroundMuted)
                    if section == .memory {
                        HStack {
                            TextField(prefs.t("检索记忆", "Search memory"), text: $memoryQuery)
                                .textFieldStyle(.roundedBorder)
                            Button(prefs.t("搜索", "Search")) { Task { await load() } }
                                .buttonStyle(.glass)
                        }
                        HStack {
                            TextField(prefs.t("写下一条记忆", "Write a memory"), text: $memoryDraft)
                                .textFieldStyle(.roundedBorder)
                            Button(prefs.t("保存", "Save")) { Task { await saveMemory() } }
                                .buttonStyle(.glassProminent)
                        }
                    }
                    if section == .geo {
                        TextField(prefs.t("要分析的内容", "Content to analyze"), text: $geoText, axis: .vertical)
                            .textFieldStyle(.roundedBorder)
                        Button(prefs.t("分析", "Analyze")) { Task { await analyzeGEO() } }
                            .buttonStyle(.glassProminent)
                    }
                    if !note.isEmpty {
                        Text(note)
                            .font(.system(size: 12))
                            .foregroundStyle(palette.foregroundMuted)
                    }
                    ForEach(rows, id: \.self) { row in
                        Text(row)
                            .font(.system(size: 13))
                            .foregroundStyle(palette.foreground)
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .gleamQuietSurface(cornerRadius: 8)
                    }
                }
                .padding(28)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .background(palette.background)
        .task(id: section) { await load() }
    }

    private var title: String {
        switch section {
        case .hub: prefs.t("让每次积累，都用得上。", "Make every accumulation usable.")
        case .memory: prefs.t("记忆", "Memory")
        case .sites: prefs.t("网页作品", "Web works")
        case .growth: prefs.t("使用回顾", "Usage review")
        case .skills: prefs.t("技能", "Skills")
        case .tools: prefs.t("工具", "Tools")
        case .market: prefs.t("扩展目录", "Catalog")
        case .geo: prefs.t("内容分析", "Content analysis")
        }
    }

    private var subtitle: String {
        switch section {
        case .hub: prefs.t("资料留在手边，能力按需取用。", "Keep materials nearby and pick up capabilities as needed.")
        case .memory: prefs.t("检索和整理微光记住的偏好与事实", "Search and edit remembered preferences and facts")
        case .sites: prefs.t("查看工作区里的网页", "See pages made in the workspace")
        case .growth: prefs.t("查看本机任务记录与使用统计", "See local task history and usage stats")
        case .skills: prefs.t("管理已经安装的可复用工作方法", "Manage installed reusable methods")
        case .tools: prefs.t("查看可调用的工具和执行权限", "See callable tools and permissions")
        case .market: prefs.t("查找并安装技能与 MCP 连接器", "Find and install skills and MCP connectors")
        case .geo: prefs.t("检查内容在生成式搜索中的可读性", "Check how readable content is for generative search")
        }
    }

    private func navButton(_ item: MacLibrarySection, _ title: String) -> some View {
        Button(title) { section = item }
            .buttonStyle(.plain)
            .foregroundStyle(section == item ? palette.accent : palette.foreground)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(title)
    }

    private func load() async {
        note = ""
        rows = []
        guard engine.isReady else {
            note = engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")
            return
        }
        do {
            switch section {
            case .hub:
                rows = [
                    prefs.t("记忆", "Memory"),
                    prefs.t("网页作品", "Web works"),
                    prefs.t("使用回顾", "Usage review"),
                    prefs.t("技能", "Skills"),
                    prefs.t("工具", "Tools"),
                    prefs.t("扩展目录", "Catalog"),
                    prefs.t("内容分析", "Content analysis"),
                ]
            case .memory:
                let q = memoryQuery.trimmingCharacters(in: .whitespacesAndNewlines)
                let json = try await engine.apiGET("/api/memory?q=\(q.isEmpty ? "的" : q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q)&k=20")
                let hits = json["hits"] as? [[String: Any]] ?? []
                rows = hits.map { ($0["content"] as? String) ?? String(describing: $0) }
                if rows.isEmpty { note = prefs.t("没有匹配的记忆", "No matching memory") }
            case .sites:
                let json = try await engine.apiGET("/api/spaces")
                let spaces = json["spaces"] as? [[String: Any]] ?? []
                rows = spaces.compactMap { space in
                    let name = space["name"] as? String ?? ""
                    let path = space["path"] as? String ?? ""
                    return path.isEmpty ? nil : "\(name) · \(path)"
                }
                if rows.isEmpty {
                    let ws = try await engine.apiGET("/api/workspace")
                    if let path = ws["workspace"] as? String, !path.isEmpty {
                        rows = [path]
                    } else {
                        note = prefs.t("还没有工作区，所以没有网页作品。", "No workspace yet, so there are no web works.")
                    }
                }
            case .growth:
                let json = try await engine.apiGET("/api/growth")
                if let stats = json["stats"] as? [String: Any] {
                    let tasks = stats["tasks"] as? Int ?? stats["total"] as? Int
                    rows = [tasks.map { prefs.t("任务 \($0) 条", "\($0) tasks") } ?? prefs.t("已读取使用回顾。", "Usage review loaded.")]
                } else {
                    rows = [prefs.t("已读取使用回顾。", "Usage review loaded.")]
                }
                let recent = try await engine.apiGET("/api/growth/recent?n=20")
                let entries = recent["entries"] as? [[String: Any]] ?? []
                rows.append(contentsOf: entries.compactMap { $0["goal"] as? String ?? $0["title"] as? String })
            case .skills:
                let json = try await engine.apiGET("/api/skills")
                let skills = json["skills"] as? [[String: Any]] ?? []
                rows = skills.map { ($0["name"] as? String) ?? String(describing: $0) }
                if rows.isEmpty { note = prefs.t("还没有安装技能", "No skills installed") }
            case .tools:
                let json = try await engine.apiGET("/api/tools")
                let tools = json["tools"] as? [[String: Any]] ?? []
                rows = tools.map { tool in
                    let name = tool["name"] as? String ?? ""
                    let perm = tool["permission"] as? String ?? ""
                    return perm.isEmpty ? name : "\(name) · \(perm)"
                }
            case .market:
                let skills = try await engine.apiGET("/api/market/skills")
                let mcp = try await engine.apiGET("/api/market/mcp")
                let skillItems = skills["skills"] as? [[String: Any]] ?? skills["items"] as? [[String: Any]] ?? []
                let mcpItems = mcp["servers"] as? [[String: Any]] ?? mcp["items"] as? [[String: Any]] ?? []
                rows = skillItems.compactMap { $0["name"] as? String } + mcpItems.compactMap { $0["name"] as? String }
                if rows.isEmpty { note = prefs.t("扩展目录是空的。", "The catalog is empty.") }
            case .geo:
                rows = [prefs.t("内容分析会检查文本是否容易被检索。", "Content analysis checks whether text is easy to retrieve.")]
            }
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func saveMemory() async {
        let text = memoryDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        do {
            _ = try await engine.apiPOST("/api/memory", body: ["content": text, "tags": []])
            memoryDraft = ""
            await load()
        } catch {
            note = engine.apiErrorText(error)
        }
    }

    private func analyzeGEO() async {
        do {
            let json = try await engine.apiPOST("/api/geo/analyze", body: ["content": geoText])
            if let summary = json["summary"] as? String, !summary.isEmpty {
                note = summary
            } else {
                note = prefs.t("分析完成。", "Analysis finished.")
            }
            await load()
        } catch {
            note = engine.apiErrorText(error)
        }
    }
}
