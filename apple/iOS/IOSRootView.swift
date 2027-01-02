import SwiftUI

enum IOSTab: String, Hashable {
    case workbench
    case finance
    case library
    case automation
}

struct IOSRootView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var tab: IOSTab = .workbench
    @State private var showProfile = false
    @State private var showModelForm = false

    var body: some View {
        TabView(selection: $tab) {
            Tab(prefs.t("工作台", "Home"), systemImage: "sparkle", value: IOSTab.workbench) {
                NavigationStack {
                    IOSWorkbenchView(showProfile: $showProfile, showModelForm: $showModelForm)
                }
            }
            Tab(prefs.t("财务", "Finance"), systemImage: "yensign.circle", value: IOSTab.finance) {
                NavigationStack { IOSFinanceView() }
            }
            Tab(prefs.t("资料", "Library"), systemImage: "books.vertical", value: IOSTab.library) {
                NavigationStack { IOSLibraryView() }
            }
            Tab(prefs.t("自动化", "Auto"), systemImage: "clock.arrow.2.circlepath", value: IOSTab.automation) {
                NavigationStack { IOSAutomationView() }
            }
        }
        .modifier(IOSPadTabStyle(enabled: sizeClass == .regular))
        .tint(palette.accent)
        .sheet(isPresented: $showProfile) {
            NavigationStack {
                IOSProfileView()
            }
        }
        .sheet(isPresented: $showModelForm) {
            NavigationStack {
                IOSSettingsView(focusModel: true)
            }
        }
        .onChange(of: store.needsModelForm) { _, needed in
            if needed {
                showModelForm = true
                store.needsModelForm = false
            }
        }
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
        }
        .navigationTitle(prefs.t("我的", "Profile"))
    }
}
