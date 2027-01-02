import SwiftUI

@main
struct GleamIOSApp: App {
    var body: some Scene {
        WindowGroup {
            GleamPaletteReader {
                IOSRootView()
            }
        }
    }
}
