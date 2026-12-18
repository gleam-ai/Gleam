package agent

import (
	"context"
	"errors"
	"strings"
	"time"

	"gleam/internal/config"
	"gleam/internal/llm"
)

// Keep upstream bodies, URLs and credentials out of diagnostics.
func probeFailure(ctx context.Context, err error) map[string]any {
	kind, message := "network", "无法连接，请检查接口地址、代理或网络设置"
	code := llm.StatusCode(err)
	switch {
	case errors.Is(err, context.Canceled):
		kind, message = "cancelled", "探测已取消"
	case errors.Is(err, context.DeadlineExceeded) || llm.IsStreamTimeout(err) || errors.Is(ctx.Err(), context.DeadlineExceeded):
		kind, message = "timeout", "请求超时，请检查模型服务和网络状况"
	case errors.Is(err, llm.ErrInvalidResponse):
		kind, message = "invalid_response", "响应格式无效，请核对 API 协议、地址和代理设置"
	case errors.Is(err, llm.ErrEmptyResponse):
		kind, message = "empty_response", "模型没有返回可用文本，请核对模型 ID 和输出限制"
	case errors.Is(err, llm.ErrTruncated):
		kind, message = "truncated", "输出被截断，请检查模型输出限制和推理模式"
	case errors.Is(err, llm.ErrFiltered):
		kind, message = "filtered", "服务拒绝返回内容，请检查模型的内容策略"
	case code >= 300 && code < 400:
		kind, message = "redirect", "接口发生重定向，请直接填写最终的 Base URL"
	case code == 401:
		kind, message = "auth", "认证失败，请检查密钥是否正确或已过期"
	case code == 403:
		kind, message = "permission", "没有访问权限，请核对账号、地域和套餐授权"
	case code == 404:
		kind, message = "not_found", "未找到接口或模型，请核对 Base URL 和模型 ID"
	case code == 429:
		kind, message = "rate_limited", "请求受限，请检查额度或稍后重试"
	case code >= 500:
		kind, message = "provider", "模型服务暂不可用，请稍后重试"
	case code > 0 || errors.Is(err, llm.ErrProviderResponse):
		kind, message = "api", "服务拒绝请求，请核对协议、模型和参数"
	}
	return map[string]any{"ok": false, "kind": kind, "message": message, "http_status": code}
}

func (a *Agent) TestLLMConnection(override map[string]any) map[string]any {
	return a.ProbeLLM(context.Background(), override, false)
}

func (a *Agent) ListLLMModels(override map[string]any) map[string]any {
	return a.ProbeLLM(context.Background(), override, true)
}

func (a *Agent) ProbeLLM(ctx context.Context, override map[string]any, list bool) map[string]any {
	cfg := a.Config()
	get := func(k string) string { v, _ := override[k].(string); return strings.TrimSpace(v) }
	invalid := func(message string) map[string]any {
		return map[string]any{"ok": false, "kind": "config", "message": message}
	}
	for _, k := range []string{"base_url", "model", "protocol", "provider_id", "plan", "model_id", "api_key"} {
		if v, ok := override[k]; ok {
			if _, valid := v.(string); !valid {
				return invalid(k + " 必须是文本")
			}
		}
	}
	if cfg.LLM.Provider == "mock" && get("base_url") == "" {
		out := map[string]any{"ok": true, "kind": "mock", "message": "当前为离线 Mock 模型，未发起真实网络调用"}
		if list {
			out["models"] = []llm.ModelInfo{}
		}
		return out
	}
	base, model, protocol, key, err := a.llmFormTarget(cfg, override)
	if err != nil {
		return invalid(err.Error())
	}
	if base == "" {
		return invalid("请填写 base_url 或选择厂商预设")
	}
	if !list && strings.TrimSpace(model) == "" {
		return invalid("模型 ID 不能为空，请选择或填写模型")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	ctx = llm.WithoutRetries(ctx)

	out := map[string]any{"ok": true, "kind": "ok", "base_url": base, "protocol": protocol}
	if list {
		models, err := llm.ListModels(ctx, protocol, base, key, 15*time.Second)
		if err != nil {
			return probeFailure(ctx, err)
		}
		out["count"], out["models"], out["message"] = len(models), models, "模型列表获取成功"
		return out
	}
	client := llm.New(protocol, base, key, model, 0.1, 64, 15)
	start := time.Now()
	reply, err := client.Chat(ctx, llm.ChatRequest{Messages: []llm.Message{{Role: llm.RoleUser, Content: "ping，请只回复 ok"}}})
	latency := time.Since(start).Milliseconds()
	if err != nil {
		failed := probeFailure(ctx, err)
		failed["latency_ms"] = latency
		return failed
	}
	if !strings.EqualFold(strings.TrimSpace(reply), "ok") {
		return map[string]any{"ok": false, "kind": "unexpected_reply", "message": "接口未按要求回复 ok，请检查模型、协议和代理设置", "latency_ms": latency}
	}
	out["latency_ms"], out["model"], out["message"], out["reply_preview"] = latency, model, "文本探测成功", "ok"
	return out
}

func (a *Agent) llmFormTarget(cfg *config.Config, override map[string]any) (string, string, string, string, error) {
	get := func(k string) string { v, _ := override[k].(string); return strings.TrimSpace(v) }
	provider, plan, base, model, protocol := cfg.LLM.ProviderID, cfg.LLM.Plan, cfg.LLM.BaseURL, cfg.LLM.Model, cfg.LLM.Protocol
	var entryKey string
	if id := get("model_id"); id != "" {
		idx := modelIndex(cfg, id)
		if idx < 0 {
			return "", "", "", "", errors.New("模型配置已不存在，请刷新后重新选择")
		}
		m := cfg.LLM.Models[idx]
		provider, plan, base, model, protocol, entryKey = m.ProviderID, m.Plan, m.BaseURL, m.Model, m.Protocol, m.APIKey
	}
	if next := get("provider_id"); next != "" && llm.FindProvider(next) == nil {
		return "", "", "", "", errors.New("未知厂商，请选择预设或使用自定义接口")
	}
	if _, ok := override["provider_id"]; ok && get("provider_id") != provider {
		provider, plan, base, model, protocol, entryKey = get("provider_id"), "", "", "", "", ""
	}
	if _, ok := override["plan"]; ok && get("plan") != plan {
		plan, base, protocol, entryKey = get("plan"), "", "", ""
	}
	if _, ok := override["base_url"]; ok {
		if get("base_url") != base {
			entryKey = ""
		}
		base = get("base_url")
	}
	if _, ok := override["protocol"]; ok {
		protocol = get("protocol")
	}
	if _, ok := override["model"]; ok {
		model = get("model")
	}
	if err := llm.ValidateTarget(provider, plan, base, protocol); err != nil {
		return "", "", "", "", err
	}
	base, model, protocol = llm.ResolveTarget(provider, plan, base, model, protocol)
	key, _ := LLMKeyFor(cfg, a.Creds, base, firstNonEmpty(get("api_key"), entryKey))
	return base, model, protocol, key, nil
}
