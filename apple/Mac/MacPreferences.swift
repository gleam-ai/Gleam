import Combine
import SwiftUI

enum GleamThemeMode: String, CaseIterable, Identifiable {
    case system
    case light
    case dark

    var id: String { rawValue }
}

@MainActor
final class MacPreferences: ObservableObject {
    @Published var theme: GleamThemeMode {
        didSet { UserDefaults.standard.set(theme.rawValue, forKey: "gleam.theme") }
    }

    @Published var language: GleamLanguage {
        didSet { UserDefaults.standard.set(language.rawValue, forKey: "gleam.language") }
    }

    init() {
        theme = GleamThemeMode(rawValue: UserDefaults.standard.string(forKey: "gleam.theme") ?? "") ?? .light
        language = GleamLanguage(rawValue: UserDefaults.standard.string(forKey: "gleam.language") ?? "") ?? .zh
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

struct GleamPalettePreferenceReader<Content: View>: View {
    @Environment(\.colorScheme) private var systemScheme
    @ObservedObject var prefs: MacPreferences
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
