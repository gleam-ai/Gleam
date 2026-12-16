package llm

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestStreamIntegrity(t *testing.T) {
	for _, tc := range []struct {
		protocol, delta, end, failure, reason string
	}{
		{"chat", `{"choices":[{"delta":{"content":"半句"}}]}`, "[DONE]",
			`{"choices":[{"finish_reason":"length"}]}`, "length"},
		{"responses", `{"type":"response.output_text.delta","delta":"半句"}`, `{"type":"response.completed"}`,
			`{"type":"error","message":"busy"}`, "busy"},
		{"anthropic", `{"type":"content_block_delta","delta":{"type":"text_delta","text":"半句"}}`, `{"type":"message_stop"}`,
			`{"type":"message_delta","delta":{"stop_reason":"max_tokens"}}`, "max_tokens"},
	} {
		for _, tt := range []struct{ name, tail, want string }{
			{"eof", "", "不完整"},
			{"invalid", "data: {\"secret\":\n\ndata: " + tc.end + "\n\n", "JSON"},
			{"failed", "data: " + tc.failure + "\n\ndata: " + tc.end + "\n\n", tc.reason},
			{"complete", "data: " + tc.end + "\n\n", ""},
		} {
			t.Run(tc.protocol+"/"+tt.name, func(t *testing.T) {
				var logs bytes.Buffer
				old := slog.Default()
				slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
				defer slog.SetDefault(old)
				srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
					w.Header().Set("Content-Type", "text/event-stream")
					fmt.Fprintf(w, ": keepalive\r\ndata: %s\r\n\r\n", tc.delta)
					w.(http.Flusher).Flush()
					fmt.Fprint(w, tt.tail)
				}))
				defer srv.Close()
				var client Client
				switch tc.protocol {
				case "chat":
					client = NewGLM(srv.URL, "", "m", 0, 0, 0)
				case "responses":
					client = NewResponses(srv.URL, "", "m", 0, 0, 0)
				case "anthropic":
					client = NewAnthropic(srv.URL, "", "m", 0, 0, 0)
				}
				var live strings.Builder
				text, err := client.ChatStream(t.Context(), ChatRequest{TaskID: "private-marker"}, func(s string) { live.WriteString(s) })
				if text != "半句" || live.String() != text {
					t.Fatalf("returned=%q live=%q", text, live.String())
				}
				if tt.want == "" {
					if err != nil {
						t.Fatal(err)
					}
					return
				}
				if err == nil || !strings.Contains(err.Error(), tt.want) {
					t.Fatalf("expected %q, got %v", tt.want, err)
				}
				if tt.name == "eof" && !errors.Is(err, io.ErrUnexpectedEOF) {
					t.Fatalf("missing unexpected EOF: %v", err)
				}
				log := logs.String()
				for _, field := range []string{"diagnostic_id=", "protocol=" + tc.protocol, "frame=", "reason="} {
					if !strings.Contains(log, field) {
						t.Fatalf("missing %q in log %s", field, log)
					}
				}
				_, suffix, _ := strings.Cut(log, "diagnostic_id=")
				id, _, _ := strings.Cut(suffix, " ")
				if id == "" || !strings.Contains(err.Error(), id) {
					t.Fatal("diagnostic ID must correlate the error and the warning")
				}
				if strings.Contains(log, "private-marker") || strings.Contains(log, "半句") || strings.Contains(log, "secret") {
					t.Fatalf("stream data in log: %s", log)
				}
				t.Log(strings.TrimSpace(log))
			})
		}
	}
}

func TestConcurrentStreamJitter(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		frame := "data: " + `{"choices":[{"delta":{"content":"完整"}}]}` + "\n\n"
		cut := strings.Index(frame, "完") + 1
		for i, part := range []string{frame[:cut], frame[cut:], "data: [DONE]\n\n"} {
			fmt.Fprint(w, part)
			w.(http.Flusher).Flush()
			time.Sleep(time.Duration(i+1) * time.Millisecond)
		}
	}))
	defer srv.Close()
	client := NewGLM(srv.URL, "", "m", 0, 0, 0)
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	for range 16 {
		wg.Go(func() {
			got, err := client.ChatStream(ctx, ChatRequest{}, nil)
			if err != nil || got != "完整" {
				t.Errorf("text=%q err=%v", got, err)
			}
		})
	}
	wg.Wait()
}

func TestChatRejectsIncompleteOutput(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/chat/completions":
			fmt.Fprint(w, `{"choices":[{"message":{"content":"partial"},"finish_reason":"length"}]}`)
		case "/responses":
			fmt.Fprint(w, `{"status":"incomplete","output_text":"partial"}`)
		case "/v1/messages":
			fmt.Fprint(w, `{"stop_reason":"max_tokens","content":[{"type":"text","text":"partial"}]}`)
		default:
			t.Errorf("unexpected endpoint %q", r.URL.Path)
		}
	}))
	defer srv.Close()
	for reason, client := range map[string]Client{
		"length":     NewGLM(srv.URL, "", "m", 0, 0, 0),
		"incomplete": NewResponses(srv.URL, "", "m", 0, 0, 0),
		"max_tokens": NewAnthropic(srv.URL, "", "m", 0, 0, 0),
	} {
		if _, err := client.Chat(t.Context(), ChatRequest{}); err == nil || !strings.Contains(err.Error(), reason) {
			t.Errorf("expected %s, got %v", reason, err)
		}
	}
}

func TestStreamFinishBeforeUsage(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, `data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}`)
		fmt.Fprintln(w, `data: {"choices":[],"usage":{"prompt_tokens":17,"completion_tokens":2}}`)
	}))
	defer srv.Close()
	u := captureUsage(t, func() {
		client := NewGLM(srv.URL, "", "m", 0, 0, 0)
		if got, err := client.ChatStream(t.Context(), ChatRequest{}, nil); err != nil || got != "ok" {
			t.Fatalf("text=%q err=%v", got, err)
		}
	})
	if u.PromptTokens != 17 || u.CompletionTokens != 2 || u.Estimated {
		t.Fatalf("usage=%+v", u)
	}
}
