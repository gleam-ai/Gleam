import SwiftUI

struct IOSLibraryView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var prefs: IOSPreferences

    private var items: [(String, String)] {
        [
            (prefs.t("记忆", "Memory"), prefs.t("检索本机记下的偏好与事实。没有引擎时只显示说明。", "Search remembered facts. Without an engine this stays explanatory.")),
            (prefs.t("网页作品", "Web works"), prefs.t("iOS 不能打开任意工作区路径。", "iOS cannot open arbitrary workspace paths.")),
            (prefs.t("使用回顾", "Usage review"), prefs.t("查看这台设备上的任务历史。", "See task history on this device.")),
            (prefs.t("技能", "Skills"), prefs.t("技能由引擎提供。引擎未连接时不能运行。", "Skills come from the engine and cannot run while it is unreachable.")),
            (prefs.t("工具", "Tools"), prefs.t("桌面工具在 iOS 上不可用，原因见限制页。", "Desktop tools are unavailable on iOS. See the limits page.")),
            (prefs.t("扩展目录", "Catalog"), prefs.t("不能用 npx 或 uvx 启动本地 MCP。", "Local MCP cannot be started with npx or uvx.")),
            (prefs.t("内容分析", "Content analysis"), prefs.t("需要可连接的引擎和模型，否则不会假装分析完成。", "Needs a reachable engine and model. It will not fake a finished analysis.")),
        ]
    }

    var body: some View {
        List(items, id: \.0) { item in
            VStack(alignment: .leading, spacing: 4) {
                Text(item.0).font(.body.weight(.medium))
                Text(item.1).font(.footnote).foregroundStyle(palette.foregroundMuted)
            }
            .padding(.vertical, 4)
        }
        .navigationTitle(prefs.t("资料与能力", "Library"))
    }
}

struct IOSAutomationView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(prefs.t("自动化", "Automation"))
                    .font(.title2.weight(.semibold))
                Text(store.engineReachable
                     ? prefs.t("已连接引擎，可以查看定时任务。", "Engine connected. Schedules can be listed.")
                     : prefs.t("定时任务由桌面引擎执行。这台设备现在连不上引擎，所以不会假装任务已经排上。", "Schedules run on the desktop engine. No engine is reachable, so nothing is pretended to be scheduled."))
                    .font(.subheadline)
                    .foregroundStyle(palette.foregroundMuted)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(palette.background)
        .navigationTitle(prefs.t("自动化", "Automation"))
    }
}

struct IOSSettingsView: View {
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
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
            Section(prefs.t("模型凭据", "Model credentials")) {
                SecureField("API Key", text: $apiKey)
                Button(prefs.t("存入钥匙串", "Save to Keychain")) {
                    do {
                        try IOSKeychain.save(apiKey, account: "model-api-key")
                        note = prefs.t("已写入钥匙串。没有可连接的引擎时，模型仍然不会被调用。", "Saved to Keychain. The model is still not called unless an engine is reachable.")
                    } catch {
                        note = error.localizedDescription
                    }
                }
                if IOSKeychain.read(account: "model-api-key") != nil {
                    Text(prefs.t("钥匙串里已有模型密钥。", "A model key is already in the Keychain."))
                        .font(.footnote)
                }
            }
            Section(prefs.t("引擎", "Engine")) {
                TextField(prefs.t("引擎地址，可留空", "Engine address, optional"), text: $store.engineHost)
                SecureField(prefs.t("引擎口令", "Engine token"), text: $store.engineToken)
                Button(prefs.t("保存并探测", "Save and probe")) {
                    UserDefaults.standard.set(store.engineHost, forKey: "gleam.ios.engineHost")
                    try? IOSKeychain.save(store.engineToken, account: "engine-token")
                    Task { await store.probeEngine() }
                }
                Text(store.engineNote).font(.footnote)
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
        List {
            Text(prefs.t("本地优先。iOS 上的写入和导入都要你主动选择文件。", "Local first. On iOS, files are used only after you pick them."))
            NavigationLink(prefs.t("这台设备做不到的事", "What this device cannot do")) { IOSLimitsView() }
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
            .padding(.vertical, 4)
        }
        .navigationTitle(prefs.t("做不到的事", "Unavailable"))
    }
}
