import SwiftUI

@main
struct GleamMacApp: App {
    var body: some Scene {
        WindowGroup("微光") {
            GleamPaletteReader {
                MacRootView()
            }
        }
        .defaultSize(width: 1280, height: 820)
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }
    }
}
