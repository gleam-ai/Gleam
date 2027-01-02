import SwiftUI

/// Liquid Glass is reserved for navigation and controls.
/// Content cards keep the current quiet opaque surfaces.
enum GleamMaterialRole {
    case navigation
    case control
    case content
}

struct GleamGlassControl<S: Shape>: ViewModifier {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.gleamPalette) private var palette
    var shape: S

    func body(content: Content) -> some View {
        if reduceTransparency {
            content
                .background(palette.card, in: shape)
                .overlay(shape.stroke(palette.border, lineWidth: 1))
        } else {
            content
                .glassEffect(.regular, in: shape)
        }
    }
}

extension View {
    func gleamControlGlass(cornerRadius: CGFloat = 14) -> some View {
        modifier(GleamGlassControl(shape: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)))
    }

    func gleamQuietSurface(cornerRadius: CGFloat = 10) -> some View {
        modifier(GleamQuietSurface(cornerRadius: cornerRadius))
    }
}

private struct GleamQuietSurface: ViewModifier {
    @Environment(\.gleamPalette) private var palette
    var cornerRadius: CGFloat

    func body(content: Content) -> some View {
        content
            .background(palette.card, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(palette.borderSubtle, lineWidth: 1)
            )
    }
}
