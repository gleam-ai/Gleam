package agent

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"gleam/internal/llm"
)

func TestProbeRejectsInvalidResponses(t *testing.T) {
	a := newBindingAgent(t)
	for _, tc := range []struct {
		protocol, body, kind string
		status               int
	}{
		{llm.ProtocolOpenAIChat, `{"choices":[{"message":{"content":"  "}}]}`, "empty_response", 200},
		{llm.ProtocolOpenAIChat, `{"choices":[{"message":{"content":"ok"}}]}trailing`, "invalid_response", 200},
		{llm.ProtocolOpenAIResponses, `{"status":"completed","output":[]}`, "empty_response", 200},
		{llm.ProtocolAnthropic, `{"content":[{"type":"text","text":" "}]}`, "empty_response", 200},
		{llm.ProtocolOpenAIChat, `{"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}`, "truncated", 200},
		{llm.ProtocolOpenAIChat, `{"choices":[{"finish_reason":"content_filter"}]}`, "filtered", 200},
		{llm.ProtocolOpenAIResponses, `{"status":"incomplete","output_text":"partial"}`, "truncated", 200},
		{llm.ProtocolAnthropic, `{"stop_reason":"max_tokens","content":[]}`, "truncated", 200},
		{llm.ProtocolOpenAIChat, `{"choices":[{"message":{"content":"unexpected secret-marker"}}]}`, "unexpected_reply", 200},
		{llm.ProtocolOpenAIChat, `{"error":{"message":"secret-marker"}}`, "api", 200},
		{llm.ProtocolAnthropic, `secret-marker`, "auth", 401},
		{llm.ProtocolOpenAIResponses, `secret-marker`, "permission", 403},
		{llm.ProtocolOpenAIChat, `secret-marker`, "not_found", 404},
		{llm.ProtocolOpenAIChat, `{`, "invalid_response", 200},
		{llm.ProtocolAnthropic, `{`, "invalid_response", 200},
		{llm.ProtocolOpenAIResponses, `{`, "invalid_response", 200},
	} {
		t.Run(tc.protocol+"/"+tc.kind, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				fmt.Fprint(w, tc.body)
			}))
			defer s.Close()
			res := a.TestLLMConnection(map[string]any{"protocol": tc.protocol, "base_url": s.URL, "model": "fixture", "api_key": "secret-marker"})
			if res["ok"] != false || res["kind"] != tc.kind || strings.Contains(fmt.Sprint(res), "secret-marker") {
				t.Errorf("expected %s without upstream content, got ok=%v kind=%v", tc.kind, res["ok"], res["kind"])
			}
		})
	}
}

func TestProbeSingleAttempt(t *testing.T) {
	a := newBindingAgent(t)
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(429)
		fmt.Fprint(w, "secret-marker")
	}))
	defer s.Close()
	for _, list := range []bool{false, true} {
		calls.Store(0)
		args := map[string]any{"base_url": s.URL, "model": "fixture", "protocol": "typo"}
		probe := func(ctx context.Context, kind string) {
			t.Helper()
			out := a.ProbeLLM(ctx, args, list)
			if out["kind"] != kind || out["ok"] != false || strings.Contains(fmt.Sprint(out), "secret-marker") {
				t.Errorf("want %s got kind=%v", kind, out["kind"])
			}
		}
		probe(context.Background(), "config")
		args["protocol"] = llm.ProtocolOpenAIChat
		args["provider_id"] = "deepseek"
		args["plan"] = "typo"
		probe(context.Background(), "config")
		args["plan"] = ""
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		probe(ctx, "cancelled")
		if calls.Load() != 0 {
			t.Fatal("invalid or cancelled probe reached server")
		}
		probe(context.Background(), "rate_limited")
		if calls.Load() != 1 {
			t.Errorf("expected one request, got %d", calls.Load())
		}
	}
}

func TestProbeRejectsRedirect(t *testing.T) {
	a := newBindingAgent(t)
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		http.Redirect(w, r, "/other", http.StatusTemporaryRedirect)
	}))
	defer s.Close()
	for _, list := range []bool{true, false} {
		for _, protocol := range []string{llm.ProtocolOpenAIChat, llm.ProtocolOpenAIResponses, llm.ProtocolAnthropic} {
			calls.Store(0)
			res := a.ProbeLLM(t.Context(), map[string]any{"base_url": s.URL, "model": "fixture", "protocol": protocol}, list)
			if calls.Load() != 1 || res["kind"] != "redirect" {
				t.Errorf("requests=%d kind=%v", calls.Load(), res["kind"])
			}
		}
	}
}

func TestModelEditPreservesOnlyUnchangedConnectionKey(t *testing.T) {
	a := newBindingAgent(t)
	a.Creds = nil
	original := map[string]any{"id": "local", "name": "local", "model": "m", "base_url": "http://127.0.0.1:1234/v1", "api_key": "fixture"}
	if _, err := a.ModelAdd(original); err != nil {
		t.Fatal(err)
	}
	delete(original, "api_key")
	original["name"] = "renamed"
	if _, err := a.ModelUpdate("local", original); err != nil {
		t.Fatal(err)
	}
	if a.Config().LLM.Models[0].APIKey != "fixture" {
		t.Fatal("lost key after rename")
	}
	original["base_url"] = "http://127.0.0.1:11434/v1"
	if _, err := a.ModelUpdate("local", original); err != nil {
		t.Fatal(err)
	}
	if a.Config().LLM.Models[0].APIKey != "" || a.Config().LLM.APIKey != "" {
		t.Fatal("retained key across endpoints")
	}
}
