import SwiftUI

enum GleamTaskStatus: String, CaseIterable, Identifiable {
    case running
    case awaitingApproval
    case failed
    case partial
    case stopped
    case succeeded

    var id: String { rawValue }

    var label: String {
        switch self {
        case .running: "处理中"
        case .awaitingApproval: "待批准"
        case .failed: "失败"
        case .partial: "部分完成"
        case .stopped: "已停止"
        case .succeeded: "成功"
        }
    }

    /// Loudness from GLEAM-APP-DESIGN: failure/approval loud, running medium, done quiet.
    var loudness: GleamLoudness {
        switch self {
        case .failed, .awaitingApproval: .loud
        case .running: .medium
        case .partial, .stopped, .succeeded: .quiet
        }
    }
}

enum GleamLoudness {
    case loud
    case medium
    case quiet
}

enum GleamScore {
    static let lowThreshold = 70

    static func isWarning(_ score: Int) -> Bool {
        score < lowThreshold
    }
}

struct GleamStatusLabel: View {
    @Environment(\.gleamPalette) private var palette
    let status: GleamTaskStatus

    var body: some View {
        HStack(spacing: 6) {
            statusMark
            Text(status.label)
                .font(.system(size: 11, weight: .medium))
        }
        .foregroundStyle(foreground)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var statusMark: some View {
        switch status {
        case .running:
            GleamRunningBreath()
        case .awaitingApproval:
            Circle()
                .stroke(palette.warning, lineWidth: 1.5)
                .frame(width: 8, height: 8)
        case .failed:
            Circle()
                .fill(palette.destructive)
                .frame(width: 8, height: 8)
        case .partial, .stopped, .succeeded:
            Image(systemName: "checkmark")
                .font(.system(size: 8, weight: .semibold))
                .foregroundStyle(palette.foregroundFaint)
        }
    }

    private var foreground: Color {
        switch status.loudness {
        case .loud:
            status == .failed ? palette.destructive : palette.warning
        case .medium:
            palette.stateRun
        case .quiet:
            palette.foregroundFaint
        }
    }
}

/// 1.8s box-shadow breath from `08-ia.css` `@keyframes status-breathe`.
struct GleamRunningBreath: View {
    @Environment(\.gleamPalette) private var palette
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded = false

    var body: some View {
        Circle()
            .fill(palette.stateRun)
            .frame(width: 7, height: 7)
            .overlay {
                Circle()
                    .stroke(palette.stateRun.opacity(expanded ? 0 : 0.34), lineWidth: 2)
                    .scaleEffect(expanded ? 2.4 : 1)
            }
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) {
                    expanded = true
                }
            }
            .accessibilityHidden(true)
    }
}

struct GleamScoreRing: View {
    @Environment(\.gleamPalette) private var palette
    let score: Int

    var body: some View {
        ZStack {
            Circle()
                .stroke(ringColor, lineWidth: 2)
            Text("\(score)")
                .font(.system(size: 10, weight: .semibold).monospacedDigit())
                .foregroundStyle(GleamScore.isWarning(score) ? palette.foreground : palette.foregroundFaint)
        }
        .frame(width: 28, height: 28)
        .accessibilityLabel("分数 \(score)")
    }

    private var ringColor: Color {
        GleamScore.isWarning(score) ? palette.warning : palette.foregroundFaint
    }
}
