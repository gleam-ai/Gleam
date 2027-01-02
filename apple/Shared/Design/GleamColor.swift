import SwiftUI

enum GleamHex {
    static func color(_ hex: UInt32, opacity: Double = 1) -> Color {
        Color(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }
}

/// Semantic colors aligned with `internal/webui/static/12-workspace.css`.
struct GleamPalette: Equatable {
    var scheme: ColorScheme

    var accent: Color {
        scheme == .dark ? GleamHex.color(0x4CC38A) : GleamHex.color(0x0E6B4F)
    }

    var accentStrong: Color {
        scheme == .dark ? GleamHex.color(0x6ED9A4) : GleamHex.color(0x0A4F3B)
    }

    var onAccent: Color {
        scheme == .dark ? GleamHex.color(0x06281C) : .white
    }

    var background: Color {
        scheme == .dark ? GleamHex.color(0x0F1310) : GleamHex.color(0xF7F8F5)
    }

    var card: Color {
        scheme == .dark ? GleamHex.color(0x161B17) : .white
    }

    var inset: Color {
        scheme == .dark ? GleamHex.color(0x0B0F0C) : GleamHex.color(0xF2F4F1)
    }

    var muted: Color {
        scheme == .dark ? GleamHex.color(0x232A24) : GleamHex.color(0xE7EBE6)
    }

    var foreground: Color {
        scheme == .dark ? GleamHex.color(0xE9EFE9) : GleamHex.color(0x1A211E)
    }

    var foregroundMuted: Color {
        scheme == .dark ? GleamHex.color(0xA5B1A8) : GleamHex.color(0x5F6B66)
    }

    var foregroundFaint: Color {
        scheme == .dark ? GleamHex.color(0x7F8B82) : GleamHex.color(0x7A8681)
    }

    var border: Color {
        scheme == .dark ? GleamHex.color(0x303831) : GleamHex.color(0xDFE4DF)
    }

    var borderSubtle: Color {
        scheme == .dark
            ? Color(red: 235 / 255, green: 242 / 255, blue: 236 / 255, opacity: 0.09)
            : Color(red: 24 / 255, green: 33 / 255, blue: 28 / 255, opacity: 0.08)
    }

    var hover: Color {
        scheme == .dark
            ? Color(red: 235 / 255, green: 242 / 255, blue: 236 / 255, opacity: 0.06)
            : Color(red: 24 / 255, green: 33 / 255, blue: 28 / 255, opacity: 0.05)
    }

    var navSelection: Color {
        accent.opacity(scheme == .dark ? 0.12 : 0.10)
    }

    var stateRun: Color {
        scheme == .dark ? GleamHex.color(0x06B6D4) : GleamHex.color(0x0E7490)
    }

    var warning: Color {
        scheme == .dark ? GleamHex.color(0xEAB264) : GleamHex.color(0x8A5608)
    }

    var destructive: Color {
        scheme == .dark ? GleamHex.color(0xF05B5B) : GleamHex.color(0xC03232)
    }

    var successQuiet: Color {
        foregroundFaint
    }
}

private struct GleamPaletteKey: EnvironmentKey {
    static let defaultValue = GleamPalette(scheme: .light)
}

extension EnvironmentValues {
    var gleamPalette: GleamPalette {
        get { self[GleamPaletteKey.self] }
        set { self[GleamPaletteKey.self] = newValue }
    }
}

struct GleamPaletteReader<Content: View>: View {
    @Environment(\.colorScheme) private var colorScheme
    @ViewBuilder var content: () -> Content

    var body: some View {
        content()
            .environment(\.gleamPalette, GleamPalette(scheme: colorScheme))
            .tint(GleamPalette(scheme: colorScheme).accent)
    }
}
