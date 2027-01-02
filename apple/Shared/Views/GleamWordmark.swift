import SwiftUI

struct GleamMarkImage: View {
    var size: CGFloat = 22

    var body: some View {
        Image("GleamMark")
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

struct GleamWordmark: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        HStack(spacing: 8) {
            GleamMarkImage(size: 22)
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
