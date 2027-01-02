import SwiftUI

struct IOSLibraryView: View {
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences

    var body: some View {
        List {
            Section(prefs.t("本机", "On this device")) {
                NavigationLink(prefs.t("历史", "History")) {
                    List(store.tasks) { task in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(task.goal)
                            Text(task.result).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    .navigationTitle(prefs.t("历史", "History"))
                }
                Text(prefs.t("文件和照片通过输入区附加，只使用你选中的内容。", "Attach files and photos from the composer. Only the items you pick are used."))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle(prefs.t("资料", "Library"))
    }
}

struct IOSAutomationView: View {
    @EnvironmentObject private var prefs: IOSPreferences
    @State private var note = ""
    @State private var goal = ""
    @State private var jobs: [String] = []

    var body: some View {
        Form {
            Section(prefs.t("自动化", "Automation")) {
                Text(prefs.t("在这台设备上记下提醒。到点后用通知告诉你。", "Save a reminder on this device and notify when it is due."))
                    .foregroundStyle(.secondary)
                TextField(prefs.t("要提醒的事", "Reminder"), text: $goal)
                Button(prefs.t("保存提醒", "Save reminder")) {
                    let text = goal.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !text.isEmpty else { return }
                    jobs.insert(text, at: 0)
                    goal = ""
                    note = prefs.t("提醒已保存在这台设备。", "Reminder saved on this device.")
                    GleamNotify.request()
                    GleamNotify.taskFinished(title: "微光", body: text)
                }
                if !note.isEmpty {
                    Text(note).font(.footnote)
                }
            }
            Section(prefs.t("已保存", "Saved")) {
                if jobs.isEmpty {
                    Text(prefs.t("还没有提醒。", "No reminders yet."))
                        .foregroundStyle(.secondary)
                }
                ForEach(jobs, id: \.self) { job in
                    Text(job)
                }
            }
        }
        .navigationTitle(prefs.t("自动化", "Automation"))
    }
}

struct IOSSettingsView: View {
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    var focusModel = false
    @State private var apiKey = ""
    @State private var note = ""

    var body: some View {
        Form {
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
            Section(prefs.t("模型", "Model")) {
                GleamModelPresetForm(
                    providerID: $store.providerID,
                    planKind: $store.planKind,
                    model: $store.model,
                    baseURL: $store.baseURL,
                    apiKey: $apiKey,
                    keySaved: store.hasModelKey,
                    language: prefs.language,
                    preferOpenAIChat: true
                )
                Button(prefs.t("保存到钥匙串", "Save to Keychain")) {
                    do {
                        try store.saveModelSettings(apiKey: apiKey)
                        note = prefs.t("模型设置已保存。", "Model settings saved.")
                    } catch {
                        note = error.localizedDescription
                    }
                }
                if store.hasModelKey {
                    Text(prefs.t("钥匙串里已有模型密钥。", "A model key is already in the Keychain."))
                        .font(.footnote)
                }
            }
            Section(prefs.t("这台设备做不到的事", "Unavailable on this device")) {
                ForEach(IOSDesktopLimit.allCases) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.title(prefs.language))
                        Text(item.reason(prefs.language))
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            if !note.isEmpty {
                Text(note).font(.footnote)
            }
        }
        .navigationTitle(prefs.t("设置", "Settings"))
        .onAppear {
            apiKey = IOSKeychain.read(account: "model-api-key") ?? ""
        }
    }
}

struct IOSSafetyView: View {
    @EnvironmentObject private var prefs: IOSPreferences

    var body: some View {
        Form {
            Section(prefs.t("安全", "Safety")) {
                Text(prefs.t("本地优先。文件只在你选择后才会被读取。模型密钥保存在钥匙串。", "Local first. Files are read only after you pick them. The model key stays in the Keychain."))
            }
        }
        .navigationTitle(prefs.t("安全", "Safety"))
    }
}

struct IOSLimitsView: View {
    @EnvironmentObject private var prefs: IOSPreferences

    var body: some View {
        List(IOSDesktopLimit.allCases) { item in
            VStack(alignment: .leading, spacing: 4) {
                Text(item.title(prefs.language)).font(.body.weight(.medium))
                Text(item.reason(prefs.language)).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .navigationTitle(prefs.t("做不到的事", "Unavailable"))
    }
}
