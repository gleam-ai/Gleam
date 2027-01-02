import Foundation

enum GleamCopy {
    static let wordmark = "Gleam"
    static let wordmarkSub = "微光"
    static let homeEyebrow = "一点微光，开始做事"
    static let homeTitle = "把想法，照进现实。"
    static let homeDescription = "从一件具体的事开始。微光帮你读资料、写代码、处理工作，过程与结果都可回看。"
    static let composerHeading = "交给微光"
    static let composerHint = "描述目标，再开始"
    static let composerPlaceholder = "一切从这里开始… 描述任务，或输入 @ 引用"
    static let newTask = "新任务"
    static let searchCommands = "搜索与命令"
    static let taskRecords = "任务记录"
    static let workspace = "工作区"
    static let roleLabel = "工作角色"
    static let defaultRole = "通用助手"
}

enum GleamPrimaryDestination: String, CaseIterable, Identifiable, Hashable {
    case workbench
    case finance
    case library
    case automation
    case safety
    case settings

    var id: String { rawValue }

    var title: String {
        switch self {
        case .workbench: "工作台"
        case .finance: "财务"
        case .library: "资料与能力"
        case .automation: "自动化"
        case .safety: "安全"
        case .settings: "设置"
        }
    }

    var symbol: String {
        switch self {
        case .workbench: "sparkle"
        case .finance: "yensign.circle"
        case .library: "books.vertical"
        case .automation: "clock.arrow.2.circlepath"
        case .safety: "checkmark.shield"
        case .settings: "gearshape"
        }
    }
}

struct GleamStarter: Identifiable, Hashable {
    var id: String { title }
    var title: String
    var detail: String
}

enum GleamHome {
    static let starters: [GleamStarter] = [
        .init(title: "整理工作区", detail: "文件归档 · 生成索引"),
        .init(title: "项目复盘", detail: "进度分析 · 风险提醒"),
        .init(title: "快速研究", detail: "阅读文档 · 输出简报"),
        .init(title: "财税对账", detail: "交易核对 · 差异明细"),
        .init(title: "合同审查", detail: "条款比对 · 差异升级"),
        .init(title: "集团内审", detail: "跨账套勾稽 · 差异复核"),
    ]
}

enum GleamTaskMode: String, CaseIterable, Identifiable {
    case chat
    case work
    case code

    var id: String { rawValue }

    var title: String {
        switch self {
        case .chat: "对话"
        case .work: "工作"
        case .code: "编程"
        }
    }
}
