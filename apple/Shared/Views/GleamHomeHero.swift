import SwiftUI

struct GleamHomeHero: View {
    @Environment(\.gleamPalette) private var palette
    var onPick: (GleamStarter) -> Void = { _ in }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 9) {
                GleamRay()
                Text(GleamCopy.homeEyebrow)
                    .font(.system(size: 11, weight: .medium))
                    .tracking(1.5)
                    .foregroundStyle(palette.foregroundMuted)
            }
            .padding(.bottom, 14)

            Text("把想法，照进现实。")
                .font(.system(size: 26, weight: .medium, design: .serif))
                .tracking(-1.2)
                .foregroundStyle(palette.foreground)
                .fixedSize(horizontal: false, vertical: true)

            Text(GleamCopy.homeDescription)
                .font(.system(size: 13))
                .foregroundStyle(palette.foregroundMuted)
                .lineSpacing(3)
                .padding(.top, 8)
                .lineLimit(2)
                .frame(maxWidth: 360, alignment: .leading)

            VStack(spacing: 0) {
                ForEach(GleamHome.starters) { starter in
                    Button {
                        onPick(starter)
                    } label: {
                        GleamStarterRow(starter: starter)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct GleamStarterRow: View {
    @Environment(\.gleamPalette) private var palette
    let starter: GleamStarter

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(starter.title)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(palette.foreground)
            Spacer(minLength: 12)
            Text(starter.detail)
                .font(.system(size: 11))
                .foregroundStyle(palette.foregroundMuted)
        }
        .padding(.vertical, 7)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(palette.borderSubtle)
                .frame(height: 1)
        }
        .accessibilityElement(children: .combine)
    }
}
