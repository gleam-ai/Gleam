package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type ResponsesClient struct {
	BaseURL     string
	APIKey      string
	Model       string
	Temperature float64
	MaxTokens   int
	HTTP        *http.Client
	timeout     time.Duration
}

func NewResponses(baseURL, apiKey, model string, temperature float64, maxTokens int, timeout time.Duration) *ResponsesClient {
	return &ResponsesClient{
		BaseURL:     normalizeBase(baseURL, "/responses"),
		APIKey:      apiKey,
		Model:       model,
		Temperature: temperature,
		MaxTokens:   maxTokens,
		HTTP:        &http.Client{Transport: Transport()},
		timeout:     timeout,
	}
}

func (c *ResponsesClient) Name() string { return c.Model }

func (c *ResponsesClient) headers() map[string]string {
	h := map[string]string{}
	if c.APIKey != "" {
		h["Authorization"] = "Bearer " + c.APIKey
	}
	return h
}

type responsesPayload struct {
	Model           string             `json:"model"`
	Instructions    string             `json:"instructions,omitempty"`
	Input           []responsesMessage `json:"input"`
	Temperature     float64            `json:"temperature,omitempty"`
	MaxOutputTokens int                `json:"max_output_tokens,omitempty"`
	Stream          bool               `json:"stream,omitempty"`
}

type responsesMessage struct {
	Role    string           `json:"role"`
	Content []map[string]any `json:"content"`
}

func (c *ResponsesClient) payload(req ChatRequest, stream bool) responsesPayload {
	temp := req.Temperature
	if temp == 0 && !req.TemperatureSet {
		temp = c.Temperature
	}
	maxTok := req.MaxTokens
	if maxTok == 0 {
		maxTok = c.MaxTokens
	}
	in := make([]responsesMessage, 0, len(req.Messages))
	for _, m := range req.Messages {
		// The Responses API requires content type output_text on assistant
		// history items and rejects input_text there (strict OpenAI: 400).
		contentType := "input_text"
		if m.Role == RoleAssistant {
			contentType = "output_text"
		}
		in = append(in, responsesMessage{Role: m.Role, Content: []map[string]any{
			{"type": contentType, "text": m.Content},
		}})
	}
	return responsesPayload{
		Model: c.Model, Instructions: req.System, Input: in,
		Temperature: temp, MaxOutputTokens: maxTok, Stream: stream,
	}
}

type responsesOutput struct {
	Status string `json:"status"`
	Output []struct {
		Type    string `json:"type"`
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	} `json:"output"`
	OutputText string `json:"output_text"`
	Usage      *struct {
		InputTokens        int `json:"input_tokens"`
		OutputTokens       int `json:"output_tokens"`
		TotalTokens        int `json:"total_tokens"`
		InputTokensDetails *struct {
			CachedTokens int `json:"cached_tokens"`
		} `json:"input_tokens_details"`
	} `json:"usage"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func textFromOutput(raw []byte) (string, Usage, error) {
	var out responsesOutput
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", Usage{}, fmt.Errorf("%w: %w", ErrInvalidResponse, err)
	}
	if out.Error != nil {
		return "", Usage{}, fmt.Errorf("%w: %s", ErrProviderResponse, out.Error.Message)
	}
	switch out.Status {
	case "", "completed":
	case "incomplete":
		return "", Usage{}, fmt.Errorf("%w (incomplete)", ErrTruncated)
	case "failed", "cancelled":
		return "", Usage{}, fmt.Errorf("%w (%s)", ErrProviderResponse, out.Status)
	default:
		return "", Usage{}, ErrInvalidResponse
	}
	var u Usage
	if out.Usage != nil {
		u = Usage{PromptTokens: out.Usage.InputTokens, CompletionTokens: out.Usage.OutputTokens}
		if out.Usage.InputTokensDetails != nil {
			u.CachedTokens = out.Usage.InputTokensDetails.CachedTokens
		}
	}
	var b strings.Builder
	for _, item := range out.Output {
		for _, part := range item.Content {
			if part.Type == "output_text" {
				b.WriteString(part.Text)
			}
		}
	}
	if s := strings.TrimSpace(b.String()); s != "" {
		return s, u, nil
	}
	if s := strings.TrimSpace(out.OutputText); s != "" {
		return s, u, nil
	}
	return "", u, ErrEmptyResponse
}

func (c *ResponsesClient) Chat(ctx context.Context, req ChatRequest) (string, error) {
	if HasImages(req.Messages) {
		return "", ErrImagesUnsupported
	}
	ctx, cancel := withRequestTimeout(ctx, c.timeout)
	defer cancel()
	body, err := json.Marshal(c.payload(req, false))
	if err != nil {
		return "", err
	}
	raw, err := postJSON(ctx, c.HTTP, c.BaseURL+"/responses", c.headers(), body)
	if err != nil {
		return "", err
	}
	text, u, err := textFromOutput(raw)
	if err != nil {
		return "", err
	}
	ReportUsage(req, text, u)
	return text, nil
}

func (c *ResponsesClient) ChatStream(ctx context.Context, req ChatRequest, onDelta func(string)) (string, error) {
	if HasImages(req.Messages) {
		return "", ErrImagesUnsupported
	}
	body, err := json.Marshal(c.payload(req, true))
	if err != nil {
		return "", err
	}
	rc, err := openStream(ctx, c.HTTP, c.BaseURL+"/responses", c.headers(), body)
	if err != nil {
		return "", err
	}
	defer rc.Close()

	var full strings.Builder
	var u Usage
	type streamEvent struct {
		Type     string          `json:"type"`
		Message  string          `json:"message"`
		Delta    json.RawMessage `json:"delta"`
		Response *struct {
			Usage *struct {
				InputTokens        int `json:"input_tokens"`
				OutputTokens       int `json:"output_tokens"`
				InputTokensDetails *struct {
					CachedTokens int `json:"cached_tokens"`
				} `json:"input_tokens_details"`
			} `json:"usage"`
			Error *struct {
				Code    string `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
			IncompleteDetails *struct {
				Reason string `json:"reason"`
			} `json:"incomplete_details"`
		} `json:"response"`
	}
	err = streamJSON(ctx, rc, req, "responses", func(ev streamEvent) (streamState, error) {
		switch ev.Type {
		case "error":
			return streamMore, fmt.Errorf("流式响应错误: %s", ev.Message)
		case "response.output_text.delta":
			var delta string
			if err := json.Unmarshal(ev.Delta, &delta); err != nil {
				return streamMore, fmt.Errorf("文本增量格式错误：%w", err)
			}
			if delta != "" {
				full.WriteString(delta)
				if onDelta != nil {
					onDelta(delta)
				}
			}
		case "response.completed", "response.failed", "response.incomplete":
			if ev.Response != nil && ev.Response.Usage != nil {
				ru := ev.Response.Usage
				u = Usage{PromptTokens: ru.InputTokens, CompletionTokens: ru.OutputTokens}
				if ru.InputTokensDetails != nil {
					u.CachedTokens = ru.InputTokensDetails.CachedTokens
				}
			}
			if ev.Type == "response.failed" || ev.Type == "response.incomplete" {
				reason := ""
				if ev.Response != nil {
					if ev.Response.Error != nil {
						reason = strings.TrimSpace(ev.Response.Error.Message)
						if reason == "" {
							reason = ev.Response.Error.Code
						}
					}
					if reason == "" && ev.Response.IncompleteDetails != nil {
						reason = ev.Response.IncompleteDetails.Reason
					}
				}
				if reason == "" {
					reason = "未提供原因"
				}
				label := "失败"
				if ev.Type == "response.incomplete" {
					label = "不完整"
				}
				return streamMore, fmt.Errorf("流式响应%s: %s", label, reason)
			}
			return streamDone, nil
		}
		return streamMore, nil
	})
	if err != nil {
		return full.String(), err
	}
	if strings.TrimSpace(full.String()) == "" {
		return "", fmt.Errorf("流式响应为空: %w", ErrEmptyResponse)
	}
	ReportUsage(req, full.String(), u)
	return full.String(), nil
}

var _ Client = (*ResponsesClient)(nil)
