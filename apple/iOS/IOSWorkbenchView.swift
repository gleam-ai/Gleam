import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct IOSWorkbenchView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Binding var showProfile: Bool
    @Binding var showModelForm: Bool
    @StateObject private var speech = GleamSpeech()
    @State private var draft = ""
    @State private var mode: GleamTaskMode = .chat
    @State private var permission: GleamPermission = .ask
    @State private var sending = false
    @State private var selected: IOSTask?
    @State private var query = ""
    @State private var importingFile = false
    @State private var photoItem: PhotosPickerItem?
    @State private var showPhotoPicker = false
    @State private var attachments: [String] = []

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
        .searchable(
            text: $query,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: prefs.t("搜索", "Search")
        )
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
        .fileImporter(isPresented: $importingFile, allowedContentTypes: [.item]) { result in
            if case .success(let url) = result {
                attachments.append(url.lastPathComponent)
            }
        }
        .photosPicker(isPresented: $showPhotoPicker, selection: $photoItem, matching: .images)
        .onChange(of: photoItem) { _, item in
            guard item != nil else { return }
            attachments.append(prefs.t("照片", "Photo"))
            photoItem = nil
        }
    }

    private var workbenchColumn: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if !query.isEmpty {
                        ForEach(store.search(query)) { task in
                            Button { selected = task } label: { taskCard(task) }
                                .buttonStyle(.plain)
                        }
                    } else if store.tasks.isEmpty {
                        GleamHomeHero { draft = $0.prompt }
                    } else {
                        ForEach(store.tasks) { task in
                            Button { selected = task } label: { taskCard(task) }
                                .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 16)
            }
            GleamComposer(
                draft: $draft,
                mode: $mode,
                permission: $permission,
                sendEnabled: !sending,
                attachments: attachments,
                isListening: speech.isListening,
                onSend: send,
                onAttachFile: { importingFile = true },
                onAttachPhoto: { showPhotoPicker = true },
                onDictate: { speech.toggle { draft = $0 } }
            )
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
        }
        .sheet(item: $selected) { task in
            NavigationStack {
                IOSTaskDetail(task: task)
            }
        }
    }

    private var historyList: some View {
        List(store.tasks) { task in
            Button(task.goal) { selected = task }
        }
        .navigationTitle(prefs.t("历史", "History"))
    }

    private func taskCard(_ task: IOSTask) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(task.goal)
                .font(.body.weight(.medium))
                .foregroundStyle(palette.foreground)
            Text("\(task.mode) · \(readableStatus(task.status))")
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

    private func readableStatus(_ raw: String) -> String {
        switch raw {
        case "running": prefs.t("进行中", "Running")
        case "failed": prefs.t("失败", "Failed")
        case "success": prefs.t("完成", "Done")
        default: raw
        }
    }

    private func send() {
        var text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        if !attachments.isEmpty {
            text += "\n附件：\(attachments.joined(separator: "、"))"
        }
        guard text.count >= 2, !sending else { return }
        if !store.hasModelKey {
            showModelForm = true
            return
        }
        sending = true
        Task {
            await store.submit(goal: text, mode: mode, permission: permission)
            draft = ""
            attachments = []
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
                Text("\(task.mode) · \(task.permission)")
                    .font(.subheadline)
                Text(task.result).font(.body)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(prefs.t("结果", "Result"))
    }
}
