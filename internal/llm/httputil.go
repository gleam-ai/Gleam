package llm

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

const maxBodyBytes = 16 << 20

var (
	ErrInvalidResponse  = errors.New("llm: 响应格式无效")
	ErrEmptyResponse    = errors.New("llm: 响应中无内容")
	ErrTruncated        = errors.New("llm: 模型输出不完整")
	ErrFiltered         = errors.New("llm: 模型输出被过滤")
	ErrProviderResponse = errors.New("llm: API 错误")
)

func readResponse(r io.Reader) ([]byte, error) {
	raw, err := io.ReadAll(io.LimitReader(r, maxBodyBytes+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxBodyBytes || !utf8.Valid(raw) {
		return nil, ErrInvalidResponse
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, ErrEmptyResponse
	}
	return raw, nil
}

// withRequestTimeout bounds non-streaming calls. Streaming calls must not use
// http.Client.Timeout: it covers the whole body read and cut long generations
// off mid-stream. They rely on scanStream's TTFB/stall watchers instead.
func withRequestTimeout(ctx context.Context, d time.Duration) (context.Context, context.CancelFunc) {
	if d <= 0 {
		return ctx, func() {}
	}
	return context.WithTimeout(ctx, d)
}

func StatusCode(err error) int {
	var se *statusError
	if errors.As(err, &se) {
		return se.code
	}
	return 0
}

func normalizeBase(base string, suffixes ...string) string {
	base = strings.TrimRight(base, "/")
	changed := true
	for changed {
		changed = false
		for _, s := range suffixes {
			if strings.HasSuffix(base, s) && len(base) > len(s) {
				base = strings.TrimSuffix(base, s)
				changed = true
			}
		}
	}
	return base
}

// A connection check must test the configured endpoint with a single attempt.
func sendRequest(hc *http.Client, req *http.Request) (*http.Response, error) {
	if !singleAttempt(req.Context()) {
		return hc.Do(req)
	}
	once := *hc
	once.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return once.Do(req)
}

func postJSONOnce(ctx context.Context, hc *http.Client, url string, headers map[string]string, body []byte) ([]byte, error) {
	noteEgress(url, len(body))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := sendRequest(hc, req)
	if err != nil {
		return nil, fmt.Errorf("llm: 请求失败: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &statusError{code: resp.StatusCode, msg: string(snippet)}
	}
	return readResponse(resp.Body)
}

func postJSON(ctx context.Context, hc *http.Client, url string, headers map[string]string, body []byte) ([]byte, error) {
	return DoWithRetry(ctx, DefaultRetryConfig, func(err error) bool { return retryable(ctx, err) }, func() ([]byte, error) {
		return postJSONOnce(ctx, hc, url, headers, body)
	})
}

func openStreamOnce(ctx context.Context, hc *http.Client, url string, headers map[string]string, body []byte) (io.ReadCloser, error) {
	noteEgress(url, len(body))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := sendRequest(hc, req)
	if err != nil {
		return nil, fmt.Errorf("llm: 请求失败: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		defer resp.Body.Close()
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &statusError{code: resp.StatusCode, msg: string(snippet)}
	}
	return resp.Body, nil
}

func openStream(ctx context.Context, hc *http.Client, url string, headers map[string]string, body []byte) (io.ReadCloser, error) {
	return DoWithRetry(ctx, DefaultRetryConfig, func(err error) bool { return retryable(ctx, err) }, func() (io.ReadCloser, error) {
		return openStreamOnce(ctx, hc, url, headers, body)
	})
}
