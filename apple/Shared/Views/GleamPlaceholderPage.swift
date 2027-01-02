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

struct GleamQuietStatusSamples: View {
    @Environment(\.gleamPalette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            sample(title: "整理工作区", status: .succeeded, score: 92)
            sample(title: "项目复盘", status: .running, score: nil)
            sample(title: "合同审查", status: .succeeded, score: 62)
        }
    }

    private func sample(title: String, status: GleamTaskStatus, score: Int?) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(palette.foreground)
                GleamStatusLabel(status: status)
            }
            Spacer()
            if let score {
                GleamScoreRing(score: score)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .gleamQuietSurface(cornerRadius: 8)
    }
}
