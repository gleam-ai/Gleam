import SwiftUI

struct GleamPlaceholderPage: View {
    @Environment(\.gleamPalette) private var palette
    let destination: GleamPrimaryDestination

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(destination.title)
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(palette.foreground)
            Text("骨架页。这一模块会在后续步骤接入现有功能。")
                .font(.system(size: 13))
                .foregroundStyle(palette.foregroundMuted)
            Spacer()
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(palette.background)
    }
}

