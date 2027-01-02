import SwiftUI

@main
struct GleamMacApp: App {
    @StateObject private var engine = GleamEngine()

    var body: some Scene {
        WindowGroup("微光") {
            GleamPaletteReader {
                MacRootView()
                    .environmentObject(engine)
            }
        }
        .defaultSize(width: 1280, height: 820)
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }
    }
}
