package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

type GLMClient struct {
	BaseURL        string
	APIKey         string
	Model          string
	Temperature    float64
	MaxTokens      int
	EnableThinking *bool
	HTTP           *http.Client
	timeout        time.Duration
	noStreamUsage  atomic.Bool
}

func NewGLM(baseURL, apiKey, model string, temperature float64, maxTokens int, timeout time.Duration) *GLMClient {
	return &GLMClient{
		BaseURL:     normalizeBase(baseURL, "/chat/completions"),
		APIKey:      apiKey,
		Model:       model,
		Temperature: temperature,
		MaxTokens:   maxTokens,
		HTTP:        &http.Client{Transport: Transport()},
		timeout:     timeout,
	}
}

func (c *GLMClient) Name() string { return c.Model }

type chatMessage struct {
	Role             string `json:"role"`
	Content          string `json:"content"`
	ReasoningContent string `json:"reasoning_content,omitempty"`
}

// chatRequestMessage mirrors chatMessage but Content is any: with image
// attachments the OpenAI chat protocol expects an array of content parts
// instead of a plain string. Responses always come back as text.
type chatRequestMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"`
}

type chatRequestPayload struct {
	Model          string               `json:"model"`
	Messages       []chatRequestMessage `json:"messages"`
	Temperature    float64              `json:"temperature"`
	MaxTokens      int                  `json:"max_tokens,omitempty"`
	Stream         bool                 `json:"stream"`
	StreamOptions  *streamOptions       `json:"stream_options,omitempty"`
	EnableThinking *bool                `json:"enable_thinking,omitempty"`
}

type streamOptions struct {
	IncludeUsage bool `json:"include_usage"`
}

type chatChoice struct {
	Message      *chatMessage `json:"message"`
	Delta        *chatMessage `json:"delta"`
	FinishReason string       `json:"finish_reason"`
}

type chatUsage struct {
	PromptTokens         int `json:"prompt_tokens"`
	CompletionTokens     int `json:"completion_tokens"`
	TotalTokens          int `json:"total_tokens"`
	PromptCacheHitTokens int `json:"prompt_cache_hit_tokens"`
	PromptTokensDetails  *struct {
		CachedTokens int `json:"cached_tokens"`
	} `json:"prompt_tokens_details"`
}

func (u *chatUsage) cached() int {
	if u == nil {
		return 0
	}
	if u.PromptCacheHitTokens > 0 {
		return u.PromptCacheHitTokens
	}
	if u.PromptTokensDetails != nil {
		return u.PromptTokensDetails.CachedTokens
	}
	return 0
}

func (u *chatUsage) toUsage() Usage {
	if u == nil {
		return Usage{}
	}
	return Usage{
		PromptTokens:     u.PromptTokens,
		CompletionTokens: u.CompletionTokens,
		CachedTokens:     u.cached(),
	}
}

type chatResponse struct {
	Choices []chatChoice `json:"choices"`
	Usage   *chatUsage   `json:"usage"`
	Error   *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (c *GLMClient) buildMessages(req ChatRequest) []chatRequestMessage {
	msgs := make([]chatRequestMessage, 0, len(req.Messages)+1)
	if req.System != "" {
		msgs = append(msgs, chatRequestMessage{Role: RoleSystem, Content: req.System})
	}
	for _, m := range req.Messages {
		if len(m.Images) == 0 {
			msgs = append(msgs, chatRequestMessage{Role: m.Role, Content: m.Content})
			continue
		}
		parts := make([]map[string]any, 0, len(m.Images)+1)
		if m.Content != "" {
			parts = append(parts, map[string]any{"type": "text", "text": m.Content})
		}
		for _, img := range m.Images {
			url := img.URL
			if url == "" && img.Data != "" {
				mime := img.MIME
				if mime == "" {
					mime = "image/png"
				}
				url = "data:" + mime + ";base64," + img.Data
			}
			if url == "" {
				continue
			}
			parts = append(parts, map[string]any{"type": "image_url", "image_url": map[string]any{"url": url}})
		}
		msgs = append(msgs, chatRequestMessage{Role: m.Role, Content: parts})
	}
	return msgs
}

func (c *GLMClient) payload(req ChatRequest, stream bool) chatRequestPayload {
	temp := req.Temperature
	if temp == 0 && !req.TemperatureSet {
		temp = c.Temperature
	}
	maxTok := req.MaxTokens
	if maxTok == 0 {
		maxTok = c.MaxTokens
	}
	p := chatRequestPayload{
		Model:          c.Model,
		Messages:       c.buildMessages(req),
		Temperature:    temp,
		MaxTokens:      maxTok,
		Stream:         stream,
		EnableThinking: c.EnableThinking,
	}
	if stream && !c.noStreamUsage.Load() {
		p.StreamOptions = &streamOptions{IncludeUsage: true}
	}
	return p
}

type statusError struct {
	code int
	msg  string
}

func (e *statusError) Error() string {
	return fmt.Sprintf("llm: HTTP %d: %s", e.code, e.msg)
}

func (c *GLMClient) post(ctx context.Context, payload chatRequestPayload) (*http.Response, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("llm: 序列化请求失败: %w", err)
	}
	return DoWithRetry(ctx, DefaultRetryConfig, func(err error) bool { return retryable(ctx, err) }, func() (*http.Response, error) {
		return c.do(ctx, body)
	})
}

func retryable(ctx context.Context, err error) bool {
	if ctx.Err() != nil || errors.Is(err, ErrInvalidResponse) || errors.Is(err, ErrEmptyResponse) {
		return false
	}
	var se *statusError
	if errors.As(err, &se) {
		return se.code == http.StatusTooManyRequests ||
			se.code == http.StatusBadGateway ||
			se.code == http.StatusServiceUnavailable ||
			se.code == http.StatusGatewayTimeout
	}
	return true
}

func (c *GLMClient) do(ctx context.Context, body []byte) (*http.Response, error) {
	noteEgress(c.BaseURL+"/chat/completions", len(body))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if c.APIKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	resp, err := sendRequest(c.HTTP, httpReq)
	if err != nil {
		return nil, fmt.Errorf("llm: 请求失败: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		defer resp.Body.Close()
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &statusError{code: resp.StatusCode, msg: strings.TrimSpace(string(snippet))}
	}
	return resp, nil
}

func (c *GLMClient) Chat(ctx context.Context, req ChatRequest) (string, error) {
	ctx, cancel := withRequestTimeout(ctx, c.timeout)
	defer cancel()
	resp, err := c.post(ctx, c.payload(req, false))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, err := readResponse(resp.Body)
	if err != nil {
		return "", err
	}
	var cr chatResponse
	if err := json.Unmarshal(raw, &cr); err != nil {
		return "", fmt.Errorf("%w: %w", ErrInvalidResponse, err)
	}
	if cr.Error != nil {
		return "", fmt.Errorf("%w: %s", ErrProviderResponse, cr.Error.Message)
	}
	var u Usage
	if cr.Usage != nil {
		u = cr.Usage.toUsage()
	}
	for _, ch := range cr.Choices {
		if err := checkStopReason(ch.FinishReason); err != nil {
			if ch.Message != nil {
				return ch.Message.Content, err
			}
			return "", err
		}
		if ch.Message != nil {
			if strings.TrimSpace(ch.Message.Content) == "" {
				return "", ErrEmptyResponse
			}
			ReportUsage(req, ch.Message.Content, u)
			return ch.Message.Content, nil
		}
	}
	return "", ErrEmptyResponse
}

func (c *GLMClient) ChatStream(ctx context.Context, req ChatRequest, onDelta func(string)) (string, error) {
	resp, err := c.post(ctx, c.payload(req, true))
	if err != nil {
		if c.wantsStreamUsage() && rejectedStreamOptions(err) {
			c.noStreamUsage.Store(true)
			resp, err = c.post(ctx, c.payload(req, true))
		}
		if err != nil {
			return "", err
		}
	}
	defer resp.Body.Close()

	var full strings.Builder
	var streamUsage *chatUsage
	err = streamJSON(ctx, resp.Body, req, "chat", func(cr chatResponse) (streamState, error) {
		if cr.Error != nil {
			msg := strings.TrimSpace(cr.Error.Message)
			if msg == "" {
				msg = "未提供原因"
			}
			return streamMore, fmt.Errorf("流式响应错误: %s", msg)
		}
		if cr.Usage != nil {
			streamUsage = cr.Usage
		}
		state := streamMore
		for _, ch := range cr.Choices {
			if ch.FinishReason != "" {
				if err := checkStopReason(ch.FinishReason); err != nil {
					return streamMore, err
				}
				state = streamUsagePending
			}
			if ch.Delta == nil {
				continue
			}
			// ReasoningContent is internal chain-of-thought, not the deliverable.
			// The live deltas below already skip it, so the returned text must
			// match: appending it here leaked reasoning prose into answers,
			// skill output and plan JSON (eval A3). A response that produced
			// only reasoning (budget exhausted) now correctly reads as empty.
			if ch.Delta.Content != "" {
				full.WriteString(ch.Delta.Content)
				if onDelta != nil {
					onDelta(ch.Delta.Content)
				}
			}
		}
		return state, nil
	})
	if err != nil {
		return full.String(), err
	}
	if strings.TrimSpace(full.String()) == "" {
		return "", fmt.Errorf("流式响应为空: %w", ErrEmptyResponse)
	}
	ReportUsage(req, full.String(), streamUsage.toUsage())
	return full.String(), nil
}

func (c *GLMClient) wantsStreamUsage() bool { return !c.noStreamUsage.Load() }

func rejectedStreamOptions(err error) bool {
	var se *statusError
	if !errors.As(err, &se) {
		return false
	}
	return se.code == http.StatusBadRequest || se.code == http.StatusUnprocessableEntity
}
