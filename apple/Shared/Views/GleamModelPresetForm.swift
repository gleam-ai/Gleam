import SwiftUI

struct GleamModelPresetForm: View {
    @Binding var providerID: String
    @Binding var planKind: String
    @Binding var model: String
    @Binding var baseURL: String
    @Binding var apiKey: String
    var keySaved: Bool
    var language: GleamLanguage = .zh
    var preferOpenAIChat: Bool = false

    private var selectedProvider: GleamProviderPreset? {
        GleamProviderCatalog.provider(id: providerID)
    }

    var body: some View {
        Picker(t("厂商", "Provider"), selection: $providerID) {
            ForEach(GleamProviderCatalog.providers) { provider in
                Text(provider.recommended ? "\(provider.name) · \(t("推荐", "Recommended"))" : provider.name)
                    .tag(provider.id)
            }
            Text(t("自定义接口", "Custom endpoint")).tag(GleamProviderCatalog.customID)
        }
        .onChange(of: providerID) { _, _ in
            applyProviderDefaults()
        }

        if let provider = selectedProvider {
            Picker(t("套餐", "Plan"), selection: $planKind) {
                ForEach(provider.plans) { plan in
                    Text(plan.label).tag(plan.kind)
                }
            }
            .onChange(of: planKind) { _, _ in
                applyPlanDefaults()
            }

            Picker(t("模型", "Model"), selection: $model) {
                ForEach(provider.models, id: \.self) { item in
                    Text(item).tag(item)
                }
            }

            LabeledContent(t("接口地址", "Endpoint"), value: baseURL)
        } else {
            TextField(t("模型", "Model"), text: $model)
            TextField(t("接口地址", "Endpoint"), text: $baseURL)
        }

        SecureField("API Key", text: $apiKey)
        if keySaved {
            Text(t("钥匙串里已有模型密钥。", "A model key is already in the Keychain."))
                .foregroundStyle(.secondary)
        }
    }

    func applyProviderDefaults() {
        guard let provider = selectedProvider else { return }
        let plan = preferredPlan(in: provider)
        planKind = plan.kind
        baseURL = plan.baseURL
        if !provider.models.contains(model) {
            model = provider.models.first ?? model
        }
    }

    func applyPlanDefaults() {
        guard let provider = selectedProvider else { return }
        if let plan = provider.plans.first(where: { $0.kind == planKind }) ?? provider.plans.first {
            baseURL = plan.baseURL
        }
    }

    private func preferredPlan(in provider: GleamProviderPreset) -> GleamPlanPreset {
        if preferOpenAIChat, let plan = provider.plans.first(where: { $0.protocolName == "openai_chat" }) {
            return plan
        }
        return provider.plans.first ?? GleamPlanPreset(
            kind: "token",
            label: t("按量 Token", "Token"),
            baseURL: baseURL,
            protocolName: "openai_chat"
        )
    }

    private func t(_ zh: String, _ en: String) -> String {
        language == .en ? en : zh
    }
}
