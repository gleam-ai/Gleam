import SwiftUI

@main
struct GleamMacApp: App {
    @StateObject private var engine = GleamEngine()
    @StateObject private var prefs = MacPreferences()

    var body: some Scene {
        WindowGroup("微光") {
            GleamPalettePreferenceReader(prefs: prefs) {
                MacRootView()
                    .environmentObject(engine)
                    .environmentObject(prefs)
            }
        }
        .defaultSize(width: 1280, height: 820)
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }
    }
}
