import Foundation

enum GleamLanguage: String, CaseIterable, Identifiable {
    case zh
    case en

    var id: String { rawValue }
}

enum GleamThemeMode: String, CaseIterable, Identifiable {
    case system
    case light
    case dark

    var id: String { rawValue }
}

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
        title(language: .zh)
    }

    func title(language: GleamLanguage) -> String {
        switch (self, language) {
        case (.workbench, .zh): "工作台"
        case (.finance, .zh): "财务"
        case (.library, .zh): "资料与能力"
        case (.automation, .zh): "自动化"
        case (.safety, .zh): "安全"
        case (.settings, .zh): "设置"
        case (.workbench, .en): "Workbench"
        case (.finance, .en): "Finance"
        case (.library, .en): "Library"
        case (.automation, .en): "Automation"
        case (.safety, .en): "Safety"
        case (.settings, .en): "Settings"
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
    var prompt: String
}

enum GleamHome {
    static let starters: [GleamStarter] = [
        .init(title: "整理工作区", detail: "文件归档 · 生成索引", prompt: "整理当前工作区的文件，按类型归档并生成一份索引"),
        .init(title: "项目复盘", detail: "进度分析 · 风险提醒", prompt: "分析最近的项目进度，提炼风险并给出下一步行动"),
        .init(title: "快速研究", detail: "阅读文档 · 输出简报", prompt: "阅读当前目录的文档，提炼关键结论并整理成简报"),
        .init(title: "财税对账", detail: "交易核对 · 差异明细", prompt: "使用财税对账专员核对两份交易 CSV。请确认左侧文件、右侧文件和产出目录；输入列为 transaction_id、date、amount，源文件只读，完成后给出差异统计和产出路径。"),
        .init(title: "合同审查", detail: "条款比对 · 差异升级", prompt: "使用合同审查专员核对来文合同与本所标准条款。请确认来文文件、标准条款文件和产出目录；条款标题须为「第X条」格式，源文件只读，完成后给出条款差异统计和升级路由建议。"),
        .init(title: "集团内审", detail: "跨账套勾稽 · 差异复核", prompt: "使用集团内审专员核对母公司与子公司往来科目的勾稽关系。请确认两侧凭证文件和产出目录；勾稽平的判定是双边金额之和为零，不是相等，源文件只读，完成后给出勾稽差异统计。"),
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

enum GleamPermission: String, CaseIterable, Identifiable {
    case ask
    case auto
    case full

    var id: String { rawValue }

    var title: String {
        switch self {
        case .ask: "询问审批"
        case .auto: "自动审批"
        case .full: "完全访问"
        }
    }

    /// Engine `mode` field. 完全访问 still submits `auto`, matching the web composer.
    var engineMode: String {
        switch self {
        case .ask: "plan_first"
        case .auto, .full: "auto"
        }
    }
}
