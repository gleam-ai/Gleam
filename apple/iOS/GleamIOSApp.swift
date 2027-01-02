import SwiftUI

@main
struct GleamIOSApp: App {
    @StateObject private var store = IOSStore()
    @StateObject private var prefs = IOSPreferences()

    var body: some Scene {
        WindowGroup {
            IOSPaletteReader(prefs: prefs) {
                IOSRootView()
                    .environmentObject(store)
                    .environmentObject(prefs)
            }
        }
    }
}
