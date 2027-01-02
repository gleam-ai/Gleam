import SwiftUI

@main
struct GleamMacApp: App {
    @StateObject private var engine = GleamEngine()
    @StateObject private var prefs = MacPreferences()
    @StateObject private var settingsSession = MacSettingsSession()

    var body: some Scene {
        WindowGroup("微光") {
            GleamPalettePreferenceReader(prefs: prefs) {
                MacRootView()
                    .environmentObject(engine)
                    .environmentObject(prefs)
                    .environmentObject(settingsSession)
            }
        }
        .defaultSize(width: 1280, height: 820)
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }

        Settings {
            GleamPalettePreferenceReader(prefs: prefs) {
                MacSettingsView()
                    .environmentObject(engine)
                    .environmentObject(prefs)
                    .environmentObject(settingsSession)
            }
        }
    }
}
