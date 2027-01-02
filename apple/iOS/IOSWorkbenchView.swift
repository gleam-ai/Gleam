import SwiftUI

struct IOSWorkbenchView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Binding var showProfile: Bool
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .work
    @State private var permission: GleamPermission = .ask
    @State private var sending = false
    @State private var selected: IOSTask?

    var body: some View {
        Group {
            if sizeClass == .regular {
                NavigationSplitView {
                    historyList
                } detail: {
                    workbenchColumn
                }
            } else {
                workbenchColumn
            }
        }
        .background(palette.background)
        .navigationTitle(prefs.t("微光", "Gleam"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                GleamMarkImage(size: 22)
                    .accessibilityLabel(prefs.t("微光", "Gleam"))
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button(prefs.t("我的", "Profile")) { showProfile = true }
                    .accessibilityLabel(prefs.t("我的", "Profile"))
            }
        }
    }

    private var workbenchColumn: some View {
        VStack(spacing: 0) {
            Text(store.engineNote)
                .font(.footnote)
                .foregroundStyle(store.engineReachable ? palette.foregroundMuted : palette.warning)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 20)
                .padding(.top, 8)
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if store.tasks.isEmpty {
                        GleamHomeHero { draft = $0.prompt }
                    } else {
                        ForEach(store.tasks) { task in
                            Button {
                                selected = task
                            } label: {
                                taskCard(task)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    if sizeClass != .regular {
                        historyList
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 12)
                .padding(.bottom, 16)
            }
            .scrollEdgeEffectStyle(.soft, for: .bottom)
            GleamComposer(
                draft: $draft,
                mode: $mode,
                permission: $permission,
                sendEnabled: !sending,
                onSend: send
            )
            .padding(.horizontal, 16)
            .padding(.bottom, 12)
        }
        .sheet(item: $selected) { task in
            NavigationStack {
                IOSTaskDetail(task: task)
            }
        }
    }

    private var historyList: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(prefs.t("历史", "History"))
                .font(.headline)
            if store.tasks.isEmpty {
                Text(prefs.t("还没有任务记录", "No tasks yet"))
                    .font(.subheadline)
                    .foregroundStyle(palette.foregroundMuted)
            }
            ForEach(store.tasks) { task in
                Button(task.goal) { selected = task }
                    .font(.subheadline)
            }
        }
        .padding(sizeClass == .regular ? 16 : 0)
    }

    private func taskCard(_ task: IOSTask) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(task.goal)
                .font(.body.weight(.medium))
                .foregroundStyle(palette.foreground)
            Text("\(task.mode) · \(task.permission)")
                .font(.caption)
                .foregroundStyle(palette.foregroundMuted)
            Text(task.result)
                .font(.footnote)
                .foregroundStyle(task.status == "failed" ? palette.destructive : palette.foregroundMuted)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .gleamQuietSurface(cornerRadius: 10)
    }

    private func send() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 2, !sending else { return }
        sending = true
        Task {
            await store.submit(goal: text, mode: mode, permission: permission)
            draft = ""
            sending = false
        }
    }
}

struct IOSTaskDetail: View {
    @EnvironmentObject private var prefs: IOSPreferences
    let task: IOSTask

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(task.goal).font(.title3.weight(.semibold))
                Text("\(task.mode) · \(task.permission) · \(task.status)")
                    .font(.subheadline)
                Text(task.result).font(.body)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(prefs.t("结果", "Result"))
    }
}

struct IOSSearchView: View {
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @State private var query = ""

    var body: some View {
        List(store.search(query)) { task in
            VStack(alignment: .leading, spacing: 4) {
                Text(task.goal).font(.body)
                Text(task.result).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .searchable(text: $query, prompt: prefs.t("搜索任务", "Search tasks"))
        .navigationTitle(prefs.t("搜索", "Search"))
    }
}
