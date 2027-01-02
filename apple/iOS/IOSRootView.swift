import SwiftUI

enum IOSTab: String, Hashable {
    case workbench
    case finance
    case library
    case automation
    case search
}

struct IOSRootView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var tab: IOSTab = .workbench
    @State private var showProfile = false

    var body: some View {
        TabView(selection: $tab) {
            Tab(prefs.t("工作台", "Workbench"), systemImage: "sparkle", value: IOSTab.workbench) {
                NavigationStack {
                    IOSWorkbenchView(showProfile: $showProfile)
                }
            }
            Tab(prefs.t("财务", "Finance"), systemImage: "yensign.circle", value: IOSTab.finance) {
                NavigationStack { IOSFinanceView() }
            }
            Tab(prefs.t("资料与能力", "Library"), systemImage: "books.vertical", value: IOSTab.library) {
                NavigationStack { IOSLibraryView() }
            }
            Tab(prefs.t("自动化", "Automation"), systemImage: "clock.arrow.2.circlepath", value: IOSTab.automation) {
                NavigationStack { IOSAutomationView() }
            }
            Tab(prefs.t("搜索", "Search"), systemImage: "magnifyingglass", value: IOSTab.search, role: .search) {
                NavigationStack { IOSSearchView() }
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .modifier(IOSPadTabStyle(enabled: sizeClass == .regular))
        .tint(palette.accent)
        .sheet(isPresented: $showProfile) {
            NavigationStack {
                IOSProfileView()
            }
        }
        .task { await store.probeEngine() }
    }
}

private struct IOSPadTabStyle: ViewModifier {
    var enabled: Bool

    func body(content: Content) -> some View {
        if enabled {
            content.tabViewStyle(.sidebarAdaptable)
        } else {
            content
        }
    }
}

struct IOSProfileView: View {
    @EnvironmentObject private var prefs: IOSPreferences

    var body: some View {
        List {
            NavigationLink(prefs.t("设置", "Settings")) { IOSSettingsView() }
            NavigationLink(prefs.t("安全", "Safety")) { IOSSafetyView() }
            NavigationLink(prefs.t("这台设备做不到的事", "What this device cannot do")) { IOSLimitsView() }
        }
        .navigationTitle(prefs.t("我的", "Profile"))
    }
}
