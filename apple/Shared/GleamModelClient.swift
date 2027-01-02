import Foundation

struct GleamModelConfig: Equatable {
    var providerName: String
    var baseURL: String
    var model: String
}

enum GleamModelClient {
    static let defaultConfig = GleamModelConfig(
        providerName: "TokenDance 词元跳动（聚合）",
        baseURL: "https://tokendance.space/gateway/v1",
        model: "qwen3.8-flash"
    )

    static func chat(prompt: String, apiKey: String, config: GleamModelConfig) async throws -> String {
        let root = config.baseURL.hasSuffix("/") ? String(config.baseURL.dropLast()) : config.baseURL
        guard let url = URL(string: root + "/chat/completions") else {
            throw GleamFinanceError.message("模型地址无效。")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        let body: [String: Any] = [
            "model": config.model,
            "messages": [
                ["role": "system", "content": "你是微光。用简洁中文回答。"],
                ["role": "user", "content": prompt],
            ],
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 || status == 403 {
            throw GleamFinanceError.message("还没有可用的模型密钥。请在模型设置里填写 API Key。")
        }
        if status >= 400 {
            throw GleamFinanceError.message("模型请求没有完成。请检查模型设置后重试。")
        }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let choices = json?["choices"] as? [[String: Any]]
        let message = choices?.first?["message"] as? [String: Any]
        if let content = message?["content"] as? String, !content.isEmpty {
            return content
        }
        throw GleamFinanceError.message("模型返回了空结果。")
    }
}
