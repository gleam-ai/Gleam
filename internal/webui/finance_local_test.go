package webui

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"gleam/internal/harness/safety"
	"gleam/internal/tools/finance"
	"gleam/pkg/types"
)

const localHeader = "transaction_id,date,amount\n"

func localPayload(t *testing.T, approved bool) []byte {
	t.Helper()
	data, err := json.Marshal(localFinanceRequest{Confirm: approved, Bank: []byte(localHeader + "BANK_CANARY,2026-01-01,123.45\n"), Book: []byte(localHeader + "BOOK_CANARY,2026-01-01,70.00\n")})
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func localRequest(t *testing.T, handler http.Handler, method, path, token string, body []byte, change func(*http.Request)) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, "http://127.0.0.1:19102"+path, bytes.NewReader(body))
	req.RemoteAddr = "127.0.0.1:12345"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(TokenHeader, token)
	if change != nil {
		change(req)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("missing cache policy")
	}
	return w
}

func TestLocalFinanceIsolation(t *testing.T) {
	const route = "/api/finance/local"
	handler := LocalFinanceHandler("127.0.0.1:19102")
	page := localRequest(t, handler, "GET", "/", "", nil, nil)
	match := regexp.MustCompile(`name="gleam-token" content="([^"]+)"`).FindStringSubmatch(page.Body.String())
	if len(match) != 2 || !strings.Contains(page.Header().Get("Content-Security-Policy"), "connect-src 'self'") {
		t.Fatal("invalid local bootstrap")
	}
	token := match[1]
	data := localPayload(t, true)
	identical := []byte(localHeader + "CANARY,2026-01-02,1.00\n")
	same, err := json.Marshal(localFinanceRequest{Confirm: true, Bank: identical, Book: bytes.Clone(identical)})
	if err != nil {
		t.Fatal(err)
	}
	denied := localRequest(t, handler, "POST", route, token, same, nil)
	var response map[string]any
	if denied.Code != 422 || json.Unmarshal(denied.Body.Bytes(), &response) != nil || len(response) != 1 || response["error"] != finance.ErrIdenticalSources.Error() {
		t.Fatalf("identical sources returned %d %v", denied.Code, response)
	}
	ok := localRequest(t, handler, "POST", route, token, data, nil)
	var result localFinanceReport
	if ok.Code != 200 || json.Unmarshal(ok.Body.Bytes(), &result) != nil || result.Result.Totals.DifferenceAmount != "-53.45" {
		t.Fatalf("invalid report, status %d", ok.Code)
	}
	if len(result.Audit) != 2 || result.Audit[1].RequestID != result.RunID || result.Audit[0].Detail != result.Workspace || !safety.VerifyAuditChain(result.Audit).OK {
		t.Fatal("missing receipt")
	}
	for _, tc := range []struct {
		name    string
		server  http.Handler
		tok     string
		payload []byte
		change  func(*http.Request)
		code    int
	}{
		{"no token", handler, "", data, nil, 401},
		{"another workspace", LocalFinanceHandler("127.0.0.1:19102"), token, data, nil, 401},
		{"foreign origin", handler, token, data, func(r *http.Request) { r.Header.Set("Origin", "https://example.invalid") }, 403},
		{"remote peer", handler, token, data, func(r *http.Request) { r.RemoteAddr = "192.0.2.5:1212" }, 403},
		{"wrong host", handler, token, data, func(r *http.Request) { r.Host = "example.invalid" }, 403},
		{"not approved", handler, token, localPayload(t, false), nil, 403},
		{"extra path", handler, token, []byte(`{"confirm":true,"path":"BANK_CANARY"}`), nil, 400},
		{"unknown action", handler, token, []byte(`{"confirm":true,"tool":"shell"}`), nil, 400},
		{"trailing data", handler, token, append(bytes.Clone(data), ' ', '{', '}'), nil, 400},
		{"too large", handler, token, bytes.Repeat([]byte(" "), 3*finance.LocalCSVLimit+1), nil, 413},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := localRequest(t, tc.server, "POST", route, tc.tok, tc.payload, tc.change)
			if got.Code != tc.code || strings.Contains(got.Body.String(), "CANARY") {
				t.Fatalf("status %d, wanted %d", got.Code, tc.code)
			}
		})
	}
	for _, path := range []string{"/api/tools/call", "/api/chat", "/api/goals", "/api/feedback", "/api/mcp", "/api/models", "/api/memory", "/api/conversations", "/api/finance/runs/" + result.RunID, "/api/show-window", "/api/updates/check", "/api/files"} {
		for _, method := range []string{"GET", "POST"} {
			got := localRequest(t, handler, method, path, token, nil, nil)
			if got.Code != http.StatusNotFound {
				t.Errorf("%s %s status=%d", method, path, got.Code)
			}
		}
	}
}

func TestLocalFinanceAuditAndRecovery(t *testing.T) {
	s := newLocalFinance()
	gate, tool := s.gate, s.tool
	run := func(ctx context.Context, data []byte) *httptest.ResponseRecorder {
		r := httptest.NewRequestWithContext(ctx, "POST", "/api/finance/local", bytes.NewReader(data))
		w := httptest.NewRecorder()
		s.run(w, r)
		return w
	}
	ctx := context.Background()
	data := localPayload(t, true)
	raw := []byte(localHeader + "CANARY,2026-01-02,1.00\n")
	same, err := json.Marshal(localFinanceRequest{Confirm: true, Bank: raw, Book: bytes.Clone(raw)})
	if err != nil {
		t.Fatal(err)
	}
	if w := run(ctx, same); w.Code != 422 {
		t.Fatalf("unexpected status %d", w.Code)
	}
	if a := gate.RecentAudit(10); len(a) != 1 || a[0].Action != "denied" || a[0].Result != "identical_sources" {
		t.Fatal("expected only a denial without a completion record")
	}
	gate.SetToolPermission(tool.Name(), types.PermissionForbidden)
	if w := run(ctx, data); w.Code != 403 {
		t.Fatal("blocked decision ignored")
	}
	gate.ClearToolPermission(tool.Name())
	invalid, _ := json.Marshal(localFinanceRequest{Confirm: true, Bank: []byte(localHeader + "id,2026-01-01,CANARY\n"), Book: []byte("CANARY")})
	if w := run(ctx, invalid); w.Code != 422 || strings.Contains(w.Body.String(), "CANARY") {
		t.Fatal("input failure reported unsafely")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if w := run(cancelled, data); w.Body.Len() != 0 || gate.RecentAudit(1)[0].Result != "cancelled" {
		t.Fatal("cancelled work published a result")
	}
	if w := run(ctx, data); w.Code != 200 {
		t.Fatal("recovery failed")
	}
	audit, _ := json.Marshal(gate.RecentAudit(20))
	for _, secret := range []string{"CANARY", "123.45", "70.00", "2026-01-01"} {
		if bytes.Contains(audit, []byte(secret)) {
			t.Error("audit contains sensitive input")
		}
	}
}

func TestLocalFinanceBusyRequest(t *testing.T) {
	s := newLocalFinance()
	reader, writer := io.Pipe()
	defer reader.Close()
	defer writer.Close()
	req := httptest.NewRequest("POST", "/api/finance/local", reader)
	done := make(chan int, 1)
	go func() {
		w := httptest.NewRecorder()
		s.run(w, req)
		done <- w.Code
	}()
	// The pipe write completes only after the decoder has acquired the slot.
	if _, err := fmt.Fprint(writer, "{"); err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	s.run(w, httptest.NewRequest("POST", "/api/finance/local", bytes.NewReader(localPayload(t, true))))
	if w.Code != 429 {
		t.Fatalf("second request returned %d", w.Code)
	}
	writer.Close()
	if got := <-done; got != 400 {
		t.Fatalf("incomplete body returned %d", got)
	}
}
