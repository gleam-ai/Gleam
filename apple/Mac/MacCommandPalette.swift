import SwiftUI

struct MacCommandPalette: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @Binding var isPresented: Bool
    @Binding var destination: GleamPrimaryDestination
    @Binding var railOpen: Bool
    @Binding var terminalOpen: Bool
    var onNewTask: () -> Void
    var onSelectConversation: (String) -> Void
    @State private var query = ""
    @State private var searchHits: [GleamConversation] = []
    @FocusState private var focused: Bool

    var body: some View {
        ZStack {
            Color.black.opacity(0.18)
                .ignoresSafeArea()
                .onTapGesture { isPresented = false }
            VStack(alignment: .leading, spacing: 10) {
                TextField("搜索任务，或输入命令…", text: $query)
                    .textFieldStyle(.plain)
                    .focused($focused)
                    .accessibilityLabel("搜索或跳转")
                Text("动作 · 模块 · 会话")
                    .font(.system(size: 11))
                    .foregroundStyle(palette.foregroundMuted)
                ScrollView {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(filtered) { item in
                            Button {
                                item.run()
                                isPresented = false
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(item.title)
                                        .font(.system(size: 13, weight: .medium))
                                        .foregroundStyle(palette.foreground)
                                    Text(item.subtitle)
                                        .font(.system(size: 11))
                                        .foregroundStyle(palette.foregroundMuted)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 6)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .frame(maxHeight: 280)
            }
            .padding(16)
            .frame(width: 520)
            .gleamControlGlass(cornerRadius: 14)
        }
        .onAppear { focused = true }
        .onExitCommand { isPresented = false }
        .onChange(of: query) { _, newValue in
            Task { await searchConversations(newValue) }
        }
    }

    private var filtered: [PaletteItem] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return items }
        return items.filter { $0.haystack.contains(q) }
    }

    private var items: [PaletteItem] {
        var list: [PaletteItem] = [
            .init(id: "new", title: "新任务", subtitle: "清空对话上下文，回到输入", haystack: "new task 新建 任务") {
                onNewTask()
            },
            .init(id: "live", title: "现场栏", subtitle: "进度、审批与事件流水", haystack: "live rail 现场 进度 审批") {
                railOpen = true
            },
            .init(id: "terminal", title: "终端", subtitle: "在底部执行命令", haystack: "terminal 终端 shell") {
                terminalOpen = true
            },
        ]
        for dest in GleamPrimaryDestination.allCases {
            list.append(
                .init(id: dest.id, title: dest.title, subtitle: "打开模块", haystack: dest.title.lowercased()) {
                    destination = dest
                }
            )
        }
        let convos = searchHits.isEmpty ? engine.conversations : searchHits
        for convo in convos {
            list.append(
                .init(id: convo.id, title: convo.title, subtitle: convo.preview.isEmpty ? "会话" : convo.preview, haystack: "\(convo.title) \(convo.preview)".lowercased()) {
                    destination = .workbench
                    onSelectConversation(convo.id)
                }
            )
        }
        return list
    }

    private func searchConversations(_ raw: String) async {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 1, engine.isReady else {
            searchHits = []
            return
        }
        let encoded = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q
        do {
            let json = try await engine.apiGET("/api/conversations/search?q=\(encoded)&limit=20")
            let hits = json["hits"] as? [[String: Any]] ?? []
            searchHits = hits.compactMap { item in
                guard let id = item["id"] as? String ?? item["conversation_id"] as? String else { return nil }
                return GleamConversation(
                    id: id,
                    title: (item["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "未命名对话",
                    preview: item["preview"] as? String ?? item["snippet"] as? String ?? "",
                    updatedAt: item["updated_at"] as? String ?? ""
                )
            }
        } catch {
            searchHits = []
        }
    }
}

private struct PaletteItem: Identifiable {
    var id: String
    var title: String
    var subtitle: String
    var haystack: String
    var run: () -> Void
}
