import Foundation

enum GleamPlainError {
    static func sentence(_ raw: String) -> String {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return "请求没有完成。" }
        if isMissingKey(text) {
            return "还没有可用的模型密钥。请在模型设置里填写 API Key。"
        }
        if text.contains("{") || text.contains("HTTP ") {
            return "模型请求没有完成。请检查模型设置后重试。"
        }
        return text
    }

    static func isMissingKey(_ raw: String) -> Bool {
        let lower = raw.lowercased()
        return raw.contains("401")
            || raw.contains("Authorization")
            || raw.contains("身份验证")
            || raw.contains("未收到")
            || lower.contains("api key")
            || lower.contains("api_key")
            || raw.contains("未配置")
            || raw.contains("缺少") && raw.contains("密钥")
    }
}
