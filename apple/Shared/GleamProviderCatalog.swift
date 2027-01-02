import Foundation

struct GleamPlanPreset: Identifiable, Hashable {
    var id: String { kind }
    var kind: String
    var label: String
    var baseURL: String
    var protocolName: String
}

struct GleamProviderPreset: Identifiable, Hashable {
    var id: String
    var name: String
    var recommended: Bool
    var plans: [GleamPlanPreset]
    var models: [String]
}

enum GleamProviderCatalog {
    static let customID = "custom"

    static let providers: [GleamProviderPreset] = [
        GleamProviderPreset(
            id: "tokendance",
            name: "TokenDance 词元跳动（聚合）",
            recommended: true,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://tokendance.space/gateway/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Anthropic 兼容入口",
                    baseURL: "https://tokendance.space/gateway/v1",
                    protocolName: "anthropic"
                ),
            ],
            models: ["qwen3.8-flash", "glm-5.3"]
        ),
        GleamProviderPreset(
            id: "deepseek",
            name: "DeepSeek 深度求索",
            recommended: true,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（快速版，OpenAI 兼容）",
                    baseURL: "https://api.deepseek.com/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "编程模式（旗舰版，复杂任务）",
                    baseURL: "https://api.deepseek.com/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["deepseek-v4-pro", "deepseek-flash"]
        ),
        GleamProviderPreset(
            id: "zhipu",
            name: "智谱 GLM",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://open.bigmodel.cn/api/paas/v4",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "GLM Coding Plan 编程套餐（OpenAI 兼容）",
                    baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Anthropic 兼容入口（Claude Code 同款）",
                    baseURL: "https://open.bigmodel.cn/api/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["glm-5.3", "glm-5.3-flash"]
        ),
        GleamProviderPreset(
            id: "zhipu-intl",
            name: "Z.ai（智谱国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.z.ai/api/paas/v4",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "GLM Coding Plan 编程套餐（OpenAI 兼容）",
                    baseURL: "https://api.z.ai/api/coding/paas/v4",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Anthropic 兼容入口（Claude Code 同款）",
                    baseURL: "https://api.z.ai/api/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["glm-5.3", "glm-5.3-flash"]
        ),
        GleamProviderPreset(
            id: "moonshot",
            name: "月之暗面 Kimi",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.moonshot.cn/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "Kimi Coding（Anthropic 兼容；托管版经 Kimi Code 登录自动配置）",
                    baseURL: "https://api.moonshot.cn/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["kimi-k3", "kimi-k2.7-code", "kimi-k2.7-code-highspeed", "kimi-k2.6"]
        ),
        GleamProviderPreset(
            id: "moonshot-intl",
            name: "Kimi（国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.moonshot.ai/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "Kimi Coding（Anthropic 兼容）",
                    baseURL: "https://api.moonshot.ai/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["kimi-k3", "kimi-k2.7-code", "kimi-k2.7-code-highspeed", "kimi-k2.6"]
        ),
        GleamProviderPreset(
            id: "qwen",
            name: "阿里云百炼（通义 Qwen）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "百炼 Coding Plan（Anthropic 兼容；Key 为 sk-sp- 开头，与按量不互通）",
                    baseURL: "https://coding.dashscope.aliyuncs.com/anthropic",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "百炼 Coding Plan（OpenAI 兼容；一个 Key 聚合千问/GLM/Kimi/MiniMax）",
                    baseURL: "https://coding.dashscope.aliyuncs.com/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["qwen3.8-max", "qwen3.7-plus", "qwen3.8-flash", "qwen3-coder-plus"]
        ),
        GleamProviderPreset(
            id: "qianwen",
            name: "千问AI平台（Qwen）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://maas.qianwenaiapi.com/compatible-mode/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "Token Plan 编程订阅（Anthropic 兼容）",
                    baseURL: "https://token-plan.maas.qianwenaiapi.com/apps/anthropic",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Token Plan 编程订阅（OpenAI 兼容）",
                    baseURL: "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["qwen3.8-max", "qwen3.7-plus", "qwen3.8-flash", "qwen3.7-max"]
        ),
        GleamProviderPreset(
            id: "volc",
            name: "火山方舟（豆包）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://ark.cn-beijing.volces.com/api/v3",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "方舟 Coding Plan（Anthropic 兼容，适配 Claude Code）",
                    baseURL: "https://ark.cn-beijing.volces.com/api/coding",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "方舟 Coding Plan（OpenAI 兼容入口）",
                    baseURL: "https://ark.cn-beijing.volces.com/api/coding/v3",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["doubao-seed-evolving", "doubao-seed-2.1-pro", "doubao-seed-2.1-lite", "doubao-seed-2.0-mini", "deepseek-v4-pro", "deepseek-v4.1-flash", "deepseek-v4-flash", "glm-5.3", "glm-5.3-flash", "kimi-k3", "kimi-k2.8-preview", "kimi-k2.7-code", "minimax-m3", "ark-code-latest"]
        ),
        GleamProviderPreset(
            id: "byteplus",
            name: "BytePlus ModelArk（字节国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://ark.ap-southeast.bytepluses.com/api/v3",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "ModelArk Coding Plan（Anthropic 兼容，适配 Claude Code）",
                    baseURL: "https://ark.ap-southeast.bytepluses.com/api/coding",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "ModelArk Coding Plan（OpenAI 兼容入口）",
                    baseURL: "https://ark.ap-southeast.bytepluses.com/api/coding/v3",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["dola-seed-2-1-turbo", "seed-2-0-pro", "seed-2-0-lite", "seed-2-0-mini", "seed-2-0-code", "deepseek-v4-1-flash", "deepseek-v4-pro", "deepseek-v4-flash", "glm-5-3-flash", "glm-5-2", "kimi-k2", "ark-code-latest"]
        ),
        GleamProviderPreset(
            id: "minimax",
            name: "MiniMax（国内站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容，国内站）",
                    baseURL: "https://api.minimaxi.com/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "MiniMax Coding Plan（Anthropic 兼容，国内站）",
                    baseURL: "https://api.minimaxi.com/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["MiniMax-M3.1-Flash-Preview", "MiniMax-M3", "MiniMax-M2.7", "MiniMax-M2.7-highspeed", "MiniMax-M2.5", "MiniMax-M2.5-highspeed", "MiniMax-M2.1", "MiniMax-M2.1-highspeed", "MiniMax-M2"]
        ),
        GleamProviderPreset(
            id: "minimax-intl",
            name: "MiniMax（国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容，国际站）",
                    baseURL: "https://api.minimax.io/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "MiniMax Coding Plan（Anthropic 兼容，国际站）",
                    baseURL: "https://api.minimax.io/anthropic",
                    protocolName: "anthropic"
                ),
            ],
            models: ["MiniMax-M3.1-Flash-Preview", "MiniMax-M3", "MiniMax-M2.7", "MiniMax-M2.7-highspeed", "MiniMax-M2.5", "MiniMax-M2.5-highspeed", "MiniMax-M2.1", "MiniMax-M2.1-highspeed", "MiniMax-M2"]
        ),
        GleamProviderPreset(
            id: "stepfun",
            name: "阶跃星辰 StepFun",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.stepfun.com/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["step-5-preview", "step-3.7-flash", "step-3.5-flash", "step-3.5-flash-2603", "step-router-v1"]
        ),
        GleamProviderPreset(
            id: "stepfun-intl",
            name: "StepFun（国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.stepfun.ai/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "Step Plan（Anthropic 兼容，适配 Claude Code）",
                    baseURL: "https://api.stepfun.ai/step_plan",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Step Plan（OpenAI 兼容入口）",
                    baseURL: "https://api.stepfun.ai/step_plan/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["step-5-preview", "step-3.7-flash", "step-3.5-flash", "step-3.5-flash-2603", "step-router-v1"]
        ),
        GleamProviderPreset(
            id: "qianfan",
            name: "百度千帆",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://qianfan.baidubce.com/v2",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["ernie-5.1", "ernie-5.0", "ernie-5.0-thinking-preview", "ernie-5.0-thinking-latest", "ernie-5.0-thinking-exp", "ernie-4.5-turbo-128k", "ernie-4.5-turbo-32k", "ernie-4.5-turbo-20260402", "ernie-4.5-turbo-vl", "ernie-4.5-turbo-vl-32k", "ernie-x1.1", "ernie-x1.1-preview", "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-pro-0813", "deepseek-v4-flash-0731", "qwen3.5-397b-a17b", "qwen3.5-122b-a10b", "qwen3.5-27b", "qwen3.5-35b-a3b", "glm-5.3-flash", "glm-5.3", "glm-5.2", "glm-5.1", "kimi-k2.6", "internvl3-38b"]
        ),
        GleamProviderPreset(
            id: "qianfan-intl",
            name: "百度千帆（国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.baiduqianfan.ai/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["ernie-5.1", "ernie-5.0", "ernie-4.5-turbo-128k", "ernie-4.5-turbo-32k", "deepseek-v4-pro", "deepseek-v4-pro-0813", "deepseek-v4-flash", "deepseek-v4-flash-0731", "deepseek-v3.2", "glm-5.2", "glm-5.2-fast", "glm-5.1", "glm-5", "kimi-k2.6", "mimo-v2.5"]
        ),
        GleamProviderPreset(
            id: "tokenhub",
            name: "腾讯云 TokenHub",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://tokenhub.tencentmaas.com/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "TokenHub Coding Plan（Anthropic 兼容，适配 Claude Code）",
                    baseURL: "https://api.lkeap.cloud.tencent.com/coding/anthropic",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "TokenHub Coding Plan（OpenAI 兼容入口）",
                    baseURL: "https://api.lkeap.cloud.tencent.com/coding/v3",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["hy4-preview", "hy3", "hy-mt2-pro", "hy-mt2-plus", "hy-mt2-lite", "deepseek-v4-pro", "deepseek-v4.1-flash", "deepseek-v4-flash", "glm-5.3", "glm-5.3-flash", "glm-5.2", "glm-5.1", "glm-5-turbo", "glm-5", "kimi-k3", "kimi-k2.8-preview", "kimi-k2.7-code", "kimi-k2.7-code-highspeed", "kimi-k2.6", "minimax-m3", "minimax-m2.7", "qwen3.5-plus", "qwen3.5-flash", "mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.5-pro", "step-5-preview"]
        ),
        GleamProviderPreset(
            id: "tokenhub-intl",
            name: "腾讯云 TokenHub（国际站）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://tokenhub-intl.tencentmaas.com/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "coding",
                    label: "Token Plan 订阅（Anthropic 兼容）",
                    baseURL: "https://tokenhub-intl.tencentcloudmaas.com/plan/anthropic",
                    protocolName: "anthropic"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Token Plan 订阅（OpenAI 兼容）",
                    baseURL: "https://tokenhub-intl.tencentcloudmaas.com/plan/v3",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["hy4-preview", "glm-5.3-flash", "glm-5.2", "kimi-k3", "kimi-k2.6", "deepseek-v4-pro-202606", "deepseek-v4-flash-202605", "minimax-m3", "mimo-v2.6-flash", "auto"]
        ),
        GleamProviderPreset(
            id: "openai",
            name: "OpenAI",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（Chat Completions）",
                    baseURL: "https://api.openai.com/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Responses API",
                    baseURL: "https://api.openai.com/v1",
                    protocolName: "openai_responses"
                ),
            ],
            models: ["gpt-4.1"]
        ),
        GleamProviderPreset(
            id: "anthropic",
            name: "Anthropic",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（Messages API）",
                    baseURL: "https://api.anthropic.com/v1",
                    protocolName: "anthropic"
                ),
            ],
            models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-1", "claude-sonnet-4-5"]
        ),
        GleamProviderPreset(
            id: "openrouter",
            name: "OpenRouter（聚合）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token",
                    baseURL: "https://openrouter.ai/api/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["openrouter/auto", "~openai/gpt-sol-latest", "~anthropic/claude-sonnet-latest"]
        ),
        GleamProviderPreset(
            id: "gemini",
            name: "Google Gemini",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview"]
        ),
        GleamProviderPreset(
            id: "xai",
            name: "xAI Grok",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.x.ai/v1",
                    protocolName: "openai_chat"
                ),
            ],
            models: ["grok-4.7"]
        ),
        GleamProviderPreset(
            id: "mulerouter",
            name: "MuleRouter（聚合）",
            recommended: false,
            plans: [
                GleamPlanPreset(
                    kind: "token",
                    label: "按量 Token（OpenAI 兼容）",
                    baseURL: "https://api.mulerouter.ai/v1",
                    protocolName: "openai_chat"
                ),
                GleamPlanPreset(
                    kind: "agent",
                    label: "Anthropic 兼容入口",
                    baseURL: "https://api.mulerouter.ai/v1",
                    protocolName: "anthropic"
                ),
            ],
            models: ["gpt-5.5", "gpt-5.4-mini", "gpt-5.4-nano", "grok-4", "grok-4-20-non-reasoning", "grok-code-fast-1", "qwen3.7-max", "qwen3.6-max-preview", "qwen3.6-plus", "qwen3.6-flash", "qwen3.5-plus", "qwen3.5-flash", "qwen3-max", "qwen3-max-thinking", "qwen-plus", "qwen-flash", "glm-5.1"]
        ),
    ]

    static func provider(id: String) -> GleamProviderPreset? {
        providers.first { $0.id == id }
    }

    static func match(providerName: String, baseURL: String) -> (providerID: String, planKind: String)? {
        let trimmedURL = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        for provider in providers {
            if provider.name == providerName || provider.id == providerName {
                if let plan = provider.plans.first(where: { $0.baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/")) == trimmedURL }) {
                    return (provider.id, plan.kind)
                }
                return (provider.id, provider.plans.first?.kind ?? "token")
            }
        }
        for provider in providers {
            if let plan = provider.plans.first(where: { $0.baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/")) == trimmedURL }) {
                return (provider.id, plan.kind)
            }
        }
        return nil
    }
}
