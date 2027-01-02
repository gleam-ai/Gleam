import Combine
import SwiftUI

@MainActor
final class IOSPreferences: ObservableObject {
    @Published var theme: GleamThemeMode {
        didSet { UserDefaults.standard.set(theme.rawValue, forKey: "gleam.ios.theme") }
    }

    @Published var language: GleamLanguage {
        didSet { UserDefaults.standard.set(language.rawValue, forKey: "gleam.ios.language") }
    }

    init() {
        theme = GleamThemeMode(rawValue: UserDefaults.standard.string(forKey: "gleam.ios.theme") ?? "") ?? .system
        language = GleamLanguage(rawValue: UserDefaults.standard.string(forKey: "gleam.ios.language") ?? "") ?? .zh
    }

    var preferredScheme: ColorScheme? {
        switch theme {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }

    func t(_ zh: String, _ en: String) -> String {
        language == .en ? en : zh
    }
}

struct IOSPaletteReader<Content: View>: View {
    @Environment(\.colorScheme) private var systemScheme
    @ObservedObject var prefs: IOSPreferences
    @ViewBuilder var content: () -> Content

    var body: some View {
        let scheme = prefs.preferredScheme ?? systemScheme
        content()
            .environment(\.gleamPalette, GleamPalette(scheme: scheme))
            .tint(GleamPalette(scheme: scheme).accent)
            .preferredColorScheme(prefs.preferredScheme)
            .environmentObject(prefs)
    }
}
