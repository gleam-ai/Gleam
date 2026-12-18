package agent

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"gleam/internal/llm"
	"gleam/pkg/types"
)

// Exercise each catalog path locally. A preset is never itself a network target.
func TestCatalogWireContracts(t *testing.T) {
	a := newBindingAgent(t)
	var lists, probes, streams int
	for _, p := range llm.Providers {
		for _, plan := range p.Plans {
			t.Run(p.ID+"/"+plan.Kind, func(t *testing.T) {
				u, err := url.Parse(plan.BaseURL)
				if err != nil || u.Hostname() == "" || u.Scheme != "https" {
					t.Fatalf("invalid preset for %s", p.ID)
				}
				base := strings.TrimRight(u.Path, "/")
				listPath := base + "/models"
				postPath := base + "/chat/completions"
				field := "messages"
				switch plan.Protocol {
				case llm.ProtocolAnthropic:
					v := strings.TrimSuffix(base, "/v1") + "/v1"
					listPath = v + "/models"
					postPath = v + "/messages"
				case llm.ProtocolOpenAIResponses:
					postPath = base + "/responses"
					field = "input"
				case llm.ProtocolOpenAIChat:
				default:
					t.Fatalf("uncovered protocol %q", plan.Protocol)
				}
				sent := make(chan string, 1)
				srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					bearer, key := r.Header.Get("Authorization"), r.Header.Get("x-api-key")
					if plan.Protocol == llm.ProtocolAnthropic {
						if key != "fixture" || bearer != "" || r.Header.Get("anthropic-version") == "" {
							t.Error("wrong Messages authentication")
						}
					} else if bearer != "Bearer fixture" || key != "" {
						t.Error("wrong bearer authentication")
					}
					w.Header().Set("Content-Type", "application/json")
					if r.Method == "GET" && r.URL.Path == listPath {
						fmt.Fprint(w, `{"data":[{"id":"first","owned_by":"test"},{"name":"second"}]}`)
						return
					}
					if r.Method != "POST" || r.URL.Path != postPath {
						t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
						w.WriteHeader(404)
						return
					}
					var body map[string]any
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body[field] == nil {
						t.Error("missing chat input")
					}
					id, _ := body["model"].(string)
					if id == "" {
						t.Error("missing model id")
					}
					select {
					case sent <- id:
					default:
						t.Error("unexpected repeated POST")
					}
					if body["stream"] == true {
						checkHistory(t, body[field], plan.Protocol)
						writeCatalogStream(w, plan.Protocol, "o", "k")
						return
					}
					switch plan.Protocol {
					case llm.ProtocolOpenAIChat:
						fmt.Fprint(w, `{"choices":[{"message":{"content":"ok"}}]}`)
					case llm.ProtocolAnthropic:
						fmt.Fprint(w, `{"content":[{"type":"text","text":"OK"}]}`)
					case llm.ProtocolOpenAIResponses:
						fmt.Fprint(w, `{"status":"completed","output_text":"ok"}`)
					}
				}))
				defer srv.Close()
				form := map[string]any{"provider_id": p.ID, "plan": plan.Kind, "base_url": srv.URL + base, "api_key": "fixture"}
				result := a.ListLLMModels(form)
				models, _ := result["models"].([]llm.ModelInfo)
				if result["ok"] != true || len(models) != 2 || models[1].ID != "second" || models[1].OwnedBy != "" || result["protocol"] != plan.Protocol {
					t.Fatalf("model list parsing failed, kind=%v", result["kind"])
				}
				lists++
				for _, model := range p.Models {
					form["model"] = model
					res := a.TestLLMConnection(form)
					var got string
					select {
					case got = <-sent:
					default:
					}
					if got != model || res["ok"] != true || res["protocol"] != plan.Protocol || res["model"] != model || res["reply_preview"] != "ok" {
						t.Errorf("%s: unexpected result kind=%v", model, res["kind"])
					}
					probes++
					client := llm.New(plan.Protocol, srv.URL+base, "fixture", model, 0.1, 64, 5)
					var deltas strings.Builder
					req := llm.ChatRequest{Messages: []llm.Message{
						{Role: llm.RoleUser, Content: "first"},
						{Role: llm.RoleAssistant, Content: "reply"},
						{Role: llm.RoleUser, Content: "next"},
					}}
					reply, err := client.ChatStream(t.Context(), req, func(s string) { deltas.WriteString(s) })
					select {
					case got = <-sent:
					default:
						got = ""
					}
					if err != nil || got != model || reply != "ok" || deltas.String() != reply {
						t.Fatalf("%s: streaming history failed: %v", model, err)
					}
					streams++
					t.Logf("MOCK PASS\t%s\t%s\t%s\t%s\t%s", p.ID, plan.Kind, plan.Protocol, model, plan.BaseURL)
				}
			})
		}
	}
	t.Logf("Mock contracts: providers=%d lists=%d text probes=%d streams=%d", len(llm.Providers), lists, probes, streams)
}

func checkHistory(t *testing.T, raw any, protocol string) {
	t.Helper()
	history, _ := raw.([]any)
	if len(history) != 3 {
		t.Errorf("expected three turns, got %d", len(history))
		return
	}
	for i, want := range []string{"first", "reply", "next"} {
		item, _ := history[i].(map[string]any)
		role, contentType := "user", "input_text"
		if i == 1 {
			role, contentType = "assistant", "output_text"
		}
		text := item["content"]
		if protocol == llm.ProtocolOpenAIResponses {
			blocks, _ := text.([]any)
			if len(blocks) != 1 {
				t.Error("missing Responses content")
				continue
			}
			part, _ := blocks[0].(map[string]any)
			if part["type"] != contentType {
				t.Errorf("unexpected Responses content type at %d", i)
			}
			text = part["text"]
		}
		if item["role"] != role || text != want {
			t.Errorf("unexpected history at %d", i)
		}
	}
}

func writeCatalogStream(w http.ResponseWriter, protocol string, chunks ...string) {
	w.Header().Set("Content-Type", "text/event-stream")
	for _, delta := range chunks {
		switch protocol {
		case llm.ProtocolOpenAIChat:
			fmt.Fprintf(w, "data: {\"choices\":[{\"delta\":{\"content\":%q}}]}\n\n", delta)
		case llm.ProtocolOpenAIResponses:
			fmt.Fprintf(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":%q}\n\n", delta)
		case llm.ProtocolAnthropic:
			fmt.Fprintf(w, "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":%q}}\n\n", delta)
		}
		w.(http.Flusher).Flush()
	}
	switch protocol {
	case llm.ProtocolOpenAIChat:
		fmt.Fprint(w, "data: [DONE]\n\n")
	case llm.ProtocolOpenAIResponses:
		fmt.Fprint(w, "data: {\"type\":\"response.completed\"}\n\n")
	case llm.ProtocolAnthropic:
		fmt.Fprint(w, "data: {\"type\":\"message_stop\"}\n\n")
	}
}

// Gleam provides the tools. This covers its JSON planner, not vendor-native tool calling.
func TestAgentAcrossWireProtocols(t *testing.T) {
	for _, protocol := range []string{llm.ProtocolOpenAIChat, llm.ProtocolOpenAIResponses, llm.ProtocolAnthropic} {
		t.Run(protocol, func(t *testing.T) {
			f := newFixture(t, nil)
			var plans, reviews atomic.Int32
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				raw, err := io.ReadAll(r.Body)
				var req struct {
					Stream bool `json:"stream"`
				}
				if err != nil || json.Unmarshal(raw, &req) != nil {
					t.Error("missing Agent request")
					w.WriteHeader(400)
					return
				}
				switch {
				case req.Stream && strings.Contains(string(raw), llm.MarkerPlan):
					plans.Add(1)
					writeCatalogStream(w, protocol,
						`{"steps":[{"id":"s1","description":"write","tool":"file.write","args":{"path":"result.txt","content":"sample-123"}},`,
						`{"id":"s2","description":"read","tool":"file.read","args":{"path":"result.txt"},"depends_on":["s1"]},`,
						`{"id":"s3","description":"finish","tool":"reply","args":{"text":"verified"}}],"estimated_time":"short"}`)
				case !req.Stream && strings.Contains(string(raw), llm.MarkerReflect):
					reviews.Add(1)
					if !strings.Contains(string(raw), "sample-123") {
						t.Error("missing result in reflection context")
					}
					reply := reflectScript(95, "done", "verified").Texts[0]
					w.Header().Set("Content-Type", "application/json")
					switch protocol {
					case llm.ProtocolOpenAIChat:
						fmt.Fprintf(w, "{\"choices\":[{\"message\":{\"content\":%q}}]}", reply)
					case llm.ProtocolOpenAIResponses:
						fmt.Fprintf(w, "{\"output\":[{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":%q}]}]}", reply)
					case llm.ProtocolAnthropic:
						fmt.Fprintf(w, "{\"content\":[{\"type\":\"text\",\"text\":%q}]}", reply)
					}
				default:
					t.Error("unexpected request")
					w.WriteHeader(400)
				}
			}))
			defer srv.Close()
			f.a.LLM = llm.New(protocol, srv.URL, "fixture", "test", 0, 512, 5)
			result := f.a.RunGoal(t.Context(), types.GoalRequest{Goal: "Write sample-123 to result.txt and read it back"})
			data, err := os.ReadFile(filepath.Join(f.ws, "result.txt"))
			if err != nil || string(data) != "sample-123" || result.Status != types.GoalSuccess || result.Score != 95 || result.Summary != "verified" || plans.Load() != 1 || reviews.Load() != 1 {
				t.Fatalf("file=%v status=%s steps=%d score=%d plans=%d reviews=%d", err, result.Status, len(result.Steps), result.Score, plans.Load(), reviews.Load())
			}
		})
	}
}
