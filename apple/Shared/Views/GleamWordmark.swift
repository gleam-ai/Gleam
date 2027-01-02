import SwiftUI

struct GleamWordmark: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        HStack(spacing: 8) {
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .fill(palette.accent)
                .frame(width: 22, height: 22)
                .overlay {
                    Capsule()
                        .fill(palette.onAccent)
                        .frame(width: 12, height: 3)
                        .rotationEffect(.degrees(-28))
                }
            VStack(alignment: .leading, spacing: 0) {
                Text(GleamCopy.wordmark)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(palette.foreground)
                Text(GleamCopy.wordmarkSub)
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(palette.foregroundMuted)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Gleam 微光工作台")
    }
}

struct GleamRay: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        RoundedRectangle(cornerRadius: 1, style: .continuous)
            .fill(palette.accent)
            .frame(width: 18, height: 4)
            .rotationEffect(.degrees(-28))
            .accessibilityHidden(true)
    }
}
