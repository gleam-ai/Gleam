package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func fixtureResponse(protocol string, step int) string {
	key := []int{7, 19, 0}[step]
	switch protocol {
	case ProtocolOpenAIChat:
		if step == 2 {
			return `{"choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"{\"result\":83}"}}]}`
		}
		return fmt.Sprintf(`{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"tool_calls":[{"id":"id-%d","type":"function","function":{"name":"gleam_lookup","arguments":"{\"key\":%d}"}}]}}]}`, step, key)
	case ProtocolOpenAIResponses:
		if step == 2 {
			return `{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"{\"result\":83}"}]}]}`
		}
		return fmt.Sprintf(`{"status":"completed","output":[{"type":"function_call","id":"item-%d","call_id":"id-%d","name":"gleam_lookup","arguments":"{\"key\":%d}"}]}`, step, step, key)
	default:
		if step == 2 {
			return `{"stop_reason":"end_turn","content":[{"type":"text","text":"{\"result\":83}"}]}`
		}
		return fmt.Sprintf(`{"stop_reason":"tool_use","content":[{"type":"tool_use","id":"id-%d","name":"gleam_lookup","input":{"key":%d}}]}`, step, key)
	}
}

func TestToolCheckAcrossProtocols(t *testing.T) {
	for _, tc := range []struct{ protocol, path, field, limit, auth string }{
		{ProtocolOpenAIChat, "/v1/chat/completions", "messages", "max_tokens", "Authorization"},
		{ProtocolOpenAIResponses, "/v1/responses", "input", "max_output_tokens", "Authorization"},
		{ProtocolAnthropic, "/v1/messages", "messages", "max_tokens", "x-api-key"},
	} {
		t.Run(tc.protocol, func(t *testing.T) {
			var hits, egress atomic.Int32
			SetEgressHook(func(host string, n int) {
				if host != "" && n > 0 {
					egress.Add(1)
				}
			})
			defer SetEgressHook(nil)
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				step := int(hits.Add(1)) - 1
				if r.Method != "POST" || r.URL.Path != tc.path || !strings.HasSuffix(r.Header.Get(tc.auth), "fixture-only") || step > 2 {
					t.Error("unexpected request")
					w.WriteHeader(400)
					return
				}
				var body map[string]any
				if json.NewDecoder(r.Body).Decode(&body) != nil || body["model"] != "fixture" || body[tc.limit] != float64(512) {
					t.Error("wrong payload or token budget")
					w.WriteHeader(400)
					return
				}
				history, _ := body[tc.field].([]any)
				tools, _ := body["tools"].([]any)
				if len(tools) != 1 || len(history) != 1+2*step {
					t.Error("unexpected tools or history size")
					w.WriteHeader(400)
					return
				}
				tool := tools[0].(map[string]any)
				schemaField := "parameters"
				if tc.protocol == ProtocolOpenAIChat {
					tool = tool["function"].(map[string]any)
				}
				if tc.protocol == ProtocolAnthropic {
					schemaField = "input_schema"
				}
				schema := tool[schemaField].(map[string]any)
				if tool["name"] != "gleam_lookup" || schema["additionalProperties"] != false || schema["required"].([]any)[0] != "key" || schema["properties"].(map[string]any)["key"].(map[string]any)["type"] != "integer" {
					t.Error("missing argument constraint")
				}
				for i := 0; i < step; i++ {
					call := history[1+2*i].(map[string]any)
					result := history[2+2*i].(map[string]any)
					id := fmt.Sprintf("id-%d", i)
					var ref, returned any
					switch tc.protocol {
					case ProtocolOpenAIChat:
						if call["role"] != "assistant" || call["tool_calls"].([]any)[0].(map[string]any)["id"] != id || result["role"] != "tool" {
							t.Error("lost chat history")
						}
						ref, returned = result["tool_call_id"], result["content"]
					case ProtocolOpenAIResponses:
						if call["type"] != "function_call" || call["call_id"] != id || result["type"] != "function_call_output" || body["store"] != false {
							t.Error("wrong Responses history")
						}
						ref, returned = result["call_id"], result["output"]
					case ProtocolAnthropic:
						block := result["content"].([]any)[0].(map[string]any)
						if call["role"] != "assistant" || result["role"] != "user" || block["type"] != "tool_result" {
							t.Error("wrong Messages history")
						}
						ref, returned = block["tool_use_id"], block["content"]
					}
					if ref != id || returned != []string{"19", "83"}[i] {
						t.Error("missing tool result or call ID")
					}
				}
				reply := fixtureResponse(tc.protocol, step)
				usage := `"usage":{"input_tokens":11,"output_tokens":2},`
				switch tc.protocol {
				case ProtocolOpenAIChat:
					usage = `"usage":{"prompt_tokens":11,"completion_tokens":2},`
				case ProtocolAnthropic:
					usage = `"usage":{"input_tokens":7,"output_tokens":2,"cache_creation_input_tokens":1,"cache_read_input_tokens":3},`
				}
				fmt.Fprint(w, "{"+usage+reply[1:])
			}))
			defer srv.Close()
			got := CheckModelTools(t.Context(), New(tc.protocol, srv.URL+"/v1", "fixture-only", "fixture", 0, 0, 3))
			if got.InputTokens != 33 || got.OutputTokens != 6 || got.UsageReports != 3 {
				t.Errorf("wrong usage: %+v", got)
			}
			if !got.OK || got.Requests != 3 || got.Calls != 2 || got.Protocol != tc.protocol || hits.Load() != 3 || egress.Load() != 3 {
				t.Fatalf("result=%+v hits=%d ledger=%d", got, hits.Load(), egress.Load())
			}
		})
	}
}

func TestToolCheckStopsBeforeExecutingUntrustedInstructions(t *testing.T) {
	for _, tc := range []struct {
		name, protocol string
		step, status   int
		from, to       string
	}{
		{"unexpected tool", ProtocolOpenAIChat, 0, 200, "gleam_lookup", "other_tool"},
		{"non-integer", ProtocolOpenAIChat, 0, 200, ":7}", ":7.5}"},
		{"duplicate argument", ProtocolAnthropic, 0, 200, `"key":7`, `"key":42,"key":7`},
		{"extra argument", ProtocolAnthropic, 0, 200, `"key":7`, `"private":"marker","key":7`},
		{"parallel calls", ProtocolAnthropic, 0, 200, `"content":[`, `"content":[{"type":"tool_use","id":"extra","name":"gleam_lookup"},`},
		{"missing id", ProtocolOpenAIResponses, 0, 200, "id-0", ""},
		{"reused id", ProtocolOpenAIResponses, 1, 200, "id-1", "id-0"},
		{"wrong second input", ProtocolAnthropic, 1, 200, ":19}", ":7}"},
		{"incomplete", ProtocolOpenAIResponses, 1, 200, "completed", "incomplete"},
		{"truncated", ProtocolOpenAIChat, 2, 200, `"stop"`, `"length"`},
		{"wrong answer", ProtocolAnthropic, 2, 200, ":83}", ":92}"},
		{"quota", ProtocolOpenAIChat, 0, 429, "", ""},
		{"redirect", ProtocolAnthropic, 0, 307, "", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var hits atomic.Int32
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				step := int(hits.Add(1)) - 1
				if step > tc.step {
					t.Error("request after failure")
					w.WriteHeader(400)
					return
				}
				reply := fixtureResponse(tc.protocol, step)
				if step == tc.step {
					if tc.status != 200 {
						if tc.status == 307 {
							w.Header().Set("Location", "/elsewhere")
						}
						w.WriteHeader(tc.status)
						reply = "private-marker"
					} else {
						reply = strings.Replace(reply, tc.from, tc.to, 1)
					}
				}
				fmt.Fprint(w, reply)
			}))
			defer s.Close()
			got := CheckModelTools(t.Context(), New(tc.protocol, s.URL, "private-marker", "fixture", 0, 0, 3))
			text, _ := json.Marshal(got)
			if got.OK || got.Requests != tc.step+1 || int(hits.Load()) != tc.step+1 || got.Calls != tc.step || strings.Contains(string(text), "marker") {
				t.Fatalf("wrong outcome kind=%s requests=%d calls=%d", got.Kind, got.Requests, got.Calls)
			}
		})
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if got := CheckModelTools(ctx, NewGLM("http://127.0.0.1:1", "", "fixture", 0, 0, 0)); got.OK || got.Requests != 0 {
		t.Fatal("cancelled test sent traffic")
	}
	if got := CheckModelTools(t.Context(), NewMock()); got.OK || got.Requests != 0 {
		t.Fatal("mock cannot establish real tool support")
	}
}
