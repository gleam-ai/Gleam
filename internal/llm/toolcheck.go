package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// ToolCheck reports protocol evidence only. It never contains provider output.
type ToolCheck struct {
	OK           bool   `json:"ok"`
	Protocol     string `json:"protocol"`
	Kind         string `json:"kind"`
	Message      string `json:"message"`
	Requests     int    `json:"requests"`
	Calls        int    `json:"calls"`
	HTTPStatus   int    `json:"http_status,omitempty"`
	InputTokens  int64  `json:"input_tokens"`
	OutputTokens int64  `json:"output_tokens"`
	UsageReports int    `json:"usage_reports"`
}

const lookupTool = "gleam_lookup"
const toolPrompt = `Call gleam_lookup exactly twice, one call per turn. Start with key 7. Use the first result as the second integer key. After the second result, return only a JSON object with a single integer field "result" equal to the second result.`

type checkEndpoint struct {
	protocol, endpoint string
	headers            map[string]string
	http               *http.Client
}

func toolEndpoint(c Client) checkEndpoint {
	switch v := c.(type) {
	case *GLMClient:
		return checkEndpoint{ProtocolOpenAIChat, v.BaseURL + "/chat/completions", modelHeaders(ProtocolOpenAIChat, v.APIKey), v.HTTP}
	case *ResponsesClient:
		return checkEndpoint{ProtocolOpenAIResponses, v.BaseURL + "/responses", v.headers(), v.HTTP}
	case *AnthropicClient:
		return checkEndpoint{ProtocolAnthropic, v.endpoint(), v.headers(), v.HTTP}
	}
	return checkEndpoint{}
}

// CheckModelTools runs a fixed two-step lookup. It cannot reach the agent's registry.
func CheckModelTools(ctx context.Context, c Client) ToolCheck {
	e := toolEndpoint(c)
	r := ToolCheck{Protocol: e.protocol}
	fail := func(kind, msg string) ToolCheck { r.Kind, r.Message = kind, msg; return r }
	if e.http == nil {
		return fail("unavailable", "当前客户端无法验证原生工具调用，请先选择真实模型")
	}
	u, err := url.Parse(e.endpoint)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || strings.TrimSpace(c.Name()) == "" {
		return fail("config", "请核对模型 ID 和接口地址")
	}
	ip, _ := netip.ParseAddr(u.Hostname())
	local := strings.EqualFold(u.Hostname(), "localhost") || ip.IsLoopback()
	if !local && e.headers["Authorization"] == "" && e.headers["x-api-key"] == "" {
		return fail("unavailable", "请先为远程模型配置密钥")
	}
	if u.Scheme != "https" && !(local && u.Scheme == "http") {
		return fail("config", "请使用 HTTPS 或本机回环地址进行诊断")
	}
	hc := *e.http
	hc.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	if tr, ok := hc.Transport.(*http.Transport); local && ok {
		direct := tr.Clone()
		direct.Proxy = nil
		defer direct.CloseIdleConnections()
		hc.Transport = direct
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	history := []any{map[string]any{"role": "user", "content": toolPrompt}}
	var lastID string
	sequence := [...]int{7, 19, 83}
	for round, want := range sequence {
		if ctx.Err() != nil {
			return fail("cancelled", "诊断已取消或超时")
		}
		body, err := json.Marshal(toolPayload(e.protocol, c.Name(), history))
		if err != nil || len(body) > 64<<10 {
			return fail("limit", "工具调用上下文过大，已停止诊断")
		}
		r.Requests++
		raw, err := postJSONOnce(ctx, &hc, e.endpoint, e.headers, body)
		if err != nil {
			r.HTTPStatus = StatusCode(err)
			switch {
			case errors.Is(err, context.Canceled):
				return fail("cancelled", "诊断已取消")
			case errors.Is(err, context.DeadlineExceeded):
				return fail("timeout", "诊断超时，请检查模型与网络")
			case r.HTTPStatus >= 300 && r.HTTPStatus < 400:
				return fail("redirect", "请直接填写模型接口的最终地址")
			case r.HTTPStatus == 401 || r.HTTPStatus == 403:
				return fail("auth", "请检查密钥、模型与套餐权限")
			case r.HTTPStatus == 429:
				return fail("rate_limited", "请求受限，请检查额度或稍后再试")
			case r.HTTPStatus > 0:
				return fail("provider", "服务未接受请求，请核对协议、模型和工具参数支持")
			default:
				return fail("network", "请求失败，请核对模型地址和网络设置")
			}
		}
		var envelope checkEnvelope
		if len(raw) > 64<<10 || !utf8.Valid(raw) || json.Unmarshal(raw, &envelope) != nil || envelope.Error != nil {
			return fail("response", "响应不是有效的工具调用结果，请核对协议")
		}
		if usage := envelope.Usage; usage != nil {
			in, out := usage.Input, usage.Output
			if e.protocol == ProtocolOpenAIChat {
				in, out = usage.Prompt, usage.Completion
			}
			if in != nil && out != nil {
				input := int64(*in)
				if e.protocol == ProtocolAnthropic {
					input += int64(usage.CacheRead) + int64(usage.CacheWrite)
				}
				if *in < 0 || *out < 0 || usage.CacheRead < 0 || usage.CacheWrite < 0 {
					return fail("usage", "模型返回的用量无效，已停止诊断")
				}
				r.InputTokens += input
				r.OutputTokens += int64(*out)
				r.UsageReports++
			}
		}
		final := round == len(sequence)-1
		turn, ok := envelope.decode(e.protocol, final)
		if !ok {
			return fail("sequence", "未收到完整的单次工具调用或结束消息，请核对工具支持和输出限制")
		}
		if final {
			if !singleInt(turn.answer, "result", want) {
				return fail("answer", "模型未正确返回第二次工具结果")
			}
			r.OK, r.Kind, r.Message = true, "ok", "已验证两轮原生工具调用及结果回传"
			return r
		}
		if strings.TrimSpace(turn.id) == "" || turn.id == lastID || turn.name != lookupTool || !singleInt(turn.args, "key", want) {
			return fail("call", "工具名、调用编号或参数不符合约定，已停止诊断")
		}
		lastID = turn.id
		history = append(history, turn.items...)
		history = append(history, turn.result(e.protocol, strconv.Itoa(sequence[round+1])))
		r.Calls++
	}
	return fail("limit", "超过诊断请求上限")
}

func singleInt(raw []byte, field string, want int) bool {
	if !json.Valid(raw) {
		return false
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	start, _ := d.Token()
	if start != json.Delim('{') {
		return false
	}
	name, _ := d.Token()
	var n int
	return name == field && d.Decode(&n) == nil && n == want && !d.More()
}

func toolPayload(protocol, model string, history []any) map[string]any {
	schema := map[string]any{"type": "object", "properties": map[string]any{"key": map[string]string{"type": "integer"}}, "required": []string{"key"}, "additionalProperties": false}
	tool := map[string]any{"name": lookupTool, "description": "Return one integer for the supplied synthetic key."}
	body := map[string]any{"model": model, "tools": []any{tool}}
	if protocol == ProtocolOpenAIResponses {
		body["input"], body["max_output_tokens"], body["store"] = history, 512, false
		body["include"] = []string{"reasoning.encrypted_content"}
		tool["type"], tool["parameters"] = "function", schema
	} else {
		body["messages"], body["max_tokens"] = history, 512
		if protocol == ProtocolAnthropic {
			tool["input_schema"] = schema
		} else {
			tool["parameters"] = schema
			body["tools"] = []any{map[string]any{"type": "function", "function": tool}}
		}
	}
	return body
}

type checkEnvelope struct {
	Error *json.RawMessage `json:"error"`
	Usage *struct {
		CacheRead  int32  `json:"cache_read_input_tokens"`
		CacheWrite int32  `json:"cache_creation_input_tokens"`
		Prompt     *int32 `json:"prompt_tokens"`
		Completion *int32 `json:"completion_tokens"`
		Input      *int32 `json:"input_tokens"`
		Output     *int32 `json:"output_tokens"`
	} `json:"usage"`
	Choices []struct {
		Finish  string          `json:"finish_reason"`
		Message json.RawMessage `json:"message"`
	} `json:"choices"`
	Status  string            `json:"status"`
	Output  []json.RawMessage `json:"output"`
	Stop    string            `json:"stop_reason"`
	Content []json.RawMessage `json:"content"`
}

type checkTurn struct {
	id, name     string
	args, answer []byte
	items        []any
}

func (e checkEnvelope) decode(protocol string, final bool) (checkTurn, bool) {
	var t checkTurn
	switch protocol {
	case ProtocolOpenAIChat:
		if len(e.Choices) != 1 {
			return t, false
		}
		choice := e.Choices[0]
		var msg struct {
			Role, Content string
			Calls         []struct {
				ID, Type string
				Function struct{ Name, Arguments string }
			} `json:"tool_calls"`
		}
		if json.Unmarshal(choice.Message, &msg) != nil || msg.Role != "assistant" {
			return t, false
		}
		if final {
			t.answer = []byte(msg.Content)
			return t, choice.Finish == "stop" && len(msg.Calls) == 0
		}
		if choice.Finish != "tool_calls" || len(msg.Calls) != 1 || msg.Calls[0].Type != "function" {
			return t, false
		}
		call := msg.Calls[0]
		t.id, t.name, t.args = call.ID, call.Function.Name, []byte(call.Function.Arguments)
		t.items = []any{choice.Message}
		return t, true
	case ProtocolOpenAIResponses:
		if e.Status != "completed" {
			return t, false
		}
		for _, raw := range e.Output {
			var item struct {
				Type, Role, Name, Arguments string
				CallID                      string `json:"call_id"`
				Content                     []struct{ Type, Text string }
			}
			if json.Unmarshal(raw, &item) != nil {
				return t, false
			}
			switch item.Type {
			case "function_call":
				if final || t.args != nil {
					return t, false
				}
				t.id, t.name, t.args = item.CallID, item.Name, []byte(item.Arguments)
			case "message":
				if item.Role != "assistant" {
					return t, false
				}
				for _, part := range item.Content {
					if part.Type != "output_text" {
						return t, false
					}
					t.answer = append(t.answer, part.Text...)
				}
			case "reasoning":
			default:
				return t, false
			}
			t.items = append(t.items, raw)
		}
	case ProtocolAnthropic:
		if (final && e.Stop != "end_turn") || (!final && e.Stop != "tool_use") {
			return t, false
		}
		for _, raw := range e.Content {
			var block struct {
				Type, ID, Name, Text string
				Input                json.RawMessage
			}
			if json.Unmarshal(raw, &block) != nil {
				return t, false
			}
			switch block.Type {
			case "tool_use":
				if final || t.args != nil || block.Input == nil {
					return t, false
				}
				t.id, t.name, t.args = block.ID, block.Name, block.Input
			case "text":
				t.answer = append(t.answer, block.Text...)
			case "thinking", "redacted_thinking":
			default:
				return t, false
			}
		}
		t.items = []any{map[string]any{"role": "assistant", "content": e.Content}}
	}
	return t, final && len(t.answer) > 0 || !final && t.args != nil
}

func (t checkTurn) result(protocol, output string) any {
	switch protocol {
	case ProtocolOpenAIResponses:
		return map[string]any{"type": "function_call_output", "call_id": t.id, "output": output}
	case ProtocolAnthropic:
		block := map[string]any{"type": "tool_result", "tool_use_id": t.id, "content": output}
		return map[string]any{"role": "user", "content": []any{block}}
	default:
		return map[string]any{"role": "tool", "tool_call_id": t.id, "content": output}
	}
}
