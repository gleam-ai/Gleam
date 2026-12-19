package webui

import (
	"bytes"
	"encoding/json"
	"net/http"
	"regexp"
	"testing"

	"gleam/internal/harness/safety"
	"gleam/internal/tools/finance"
)

func TestLocalFinanceReviewContracts(t *testing.T) {
	const route = "/api/finance/review"
	h := LocalFinanceHandler("127.0.0.1:19102")
	page := localRequest(t, h, "GET", "/review", "", nil, nil)
	meta := regexp.MustCompile(`name="gleam-token" content="([^"]+)"`).FindStringSubmatch(page.Body.String())
	if len(meta) != 2 {
		t.Fatal("missing token")
	}
	token := meta[1]
	m := finance.Mapping{Format: "signed", Date: "date", Reference: "transaction_id", Currency: "CNY", Amount: "amount"}
	input := localFinanceRequest{Bank: []byte(localHeader + ",2026-01-01,1.00\n"), Book: []byte(localHeader + "CANARY,2026-01-01,1.00\n"), Confirm: true}
	call := func(server http.Handler, payload localFinanceRequest, status int) []byte {
		t.Helper()
		data, err := json.Marshal(payload)
		if err != nil {
			t.Fatal(err)
		}
		resp := localRequest(t, server, "POST", route, token, data, nil)
		if resp.Code != status || status != 200 && bytes.Contains(resp.Body.Bytes(), []byte("CANARY")) {
			t.Fatalf("unsafe response status %d want %d", resp.Code, status)
		}
		return resp.Body.Bytes()
	}
	same := input
	same.Book = bytes.Clone(same.Bank)
	call(h, same, 422)
	same.Plan = &finance.ReviewPlan{Bank: m, Book: m}
	call(h, same, 422)
	call(LocalFinanceHandler("127.0.0.1:19102"), input, 401)
	if bytes.Contains(call(h, input, 200), []byte("CANARY")) {
		t.Fatal("row data included in heading preview")
	}
	input.Preview = true
	if !bytes.Contains(call(h, input, 200), []byte("CANARY")) {
		t.Fatal("explicit local preview missing")
	}
	input.Preview = false
	input.Plan = &finance.ReviewPlan{Bank: m, Book: m}
	input.Confirm = false
	call(h, input, 403)
	input.Confirm = true
	result := struct {
		Report finance.ReviewReport `json:"report"`
		Audit  []safety.AuditEntry  `json:"audit"`
	}{}
	if json.Unmarshal(call(h, input, 200), &result) != nil || result.Report.Bank.Entries[0].State != "candidate" {
		t.Fatal("missing candidate")
	}
	if c := safety.VerifyAuditChain(result.Audit); !c.OK || c.Checked != 2 {
		t.Fatal("receipt")
	}
	log, _ := json.Marshal(result.Audit)
	if bytes.Contains(log, []byte("CANARY")) {
		t.Fatal("sensitive log")
	}
	input.Plan.Decisions = []finance.Decision{{Action: "confirm", Bank: 2, Book: 2, At: "2026-12-16T00:00:00Z", Reason: "voucher_checked"}}
	call(h, input, 422)
	input.Plan.SourceID = result.Report.SourceID
	if json.Unmarshal(call(h, input, 200), &result) != nil || result.Report.Manual != 1 {
		t.Fatal("missing review")
	}
	input.CSVDigest = "wrong"
	call(h, input, 409)
	input.CSVDigest = result.Report.Digest
	if table := call(h, input, 200); !bytes.Contains(table, []byte("manual")) {
		t.Fatal("verified CSV missing manual decision")
	}
	input.CSVDigest = ""
	input.Bank = append(input.Bank, '\n')
	call(h, input, 422)
	for _, bad := range []string{`{"confirm":true,"path":"CANARY"}`, `{"confirm":true,"plan":{"tool":"CANARY"}}`, `{"confirm":true,"plan":{"book":{"url":"CANARY"}}}`} {
		w := localRequest(t, h, "POST", route, token, []byte(bad), nil)
		if w.Code != 400 || bytes.Contains(w.Body.Bytes(), []byte("CANARY")) {
			t.Fatal("unexpected input accepted")
		}
	}
}
