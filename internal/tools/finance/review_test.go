package finance

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

const tableHead = "day,sum,id\n"

func decide(kind string, a, b int) Decision {
	return Decision{Action: kind, Bank: a, Book: b, At: "2026-11-12T15:00:00Z", Reason: map[string]string{"confirm": "voucher_checked", "reject": "different_transaction", "unmatched": "no_counterpart", "undo": "correction"}[kind]}
}
func TestReviewLifecycle(t *testing.T) {
	a := []byte(tableHead + "20261101,-123.45,A\n20261102,20,\n20261103,10,B\n20261103,1.001,C\n20261104,30,D\n20261104,30,D\n20261104,2,E\n20261104,3,F\n")
	b := []byte(tableHead + "20261101,-123.45,A\n20261102,20,X\n20261102,20,Y\n20261103,11,B\n20261104,60,D\n20261103,10,C\n20261104,-2,E\n20261105,3,F\n")
	plan := ReviewPlan{Bank: signedMap(), Book: signedMap()}
	run := func() ReviewReport {
		t.Helper()
		r, err := Review(t.Context(), a, b, plan)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	first := run()
	if first.Automatic != 1 || first.Manual != 0 || first.Exceptions != 1 || first.Delta != 2700 || first.Bank.Entries[1].CandidateCount != 2 {
		t.Fatal(first)
	}
	for i, want := range []string{"unique_reference", "multiple_candidates", "amount_mismatch", "invalid_amount", "many_to_one", "many_to_one", "direction_mismatch", "date_mismatch"} {
		if first.Bank.Entries[i].Reason != want {
			t.Errorf("%d %s", i, first.Bank.Entries[i].Reason)
		}
	}
	if first.Book.Entries[4].Reason != "one_to_many" || first.Book.Entries[5].Reason != "invalid_peer" {
		t.Error("invalid peer matching")
	}
	plan.SourceID = first.SourceID
	for _, bad := range []Decision{decide("confirm", 2, 2), decide("confirm", 3, 5), decide("confirm", 4, 5), decide("confirm", 7, 6), decide("confirm", -1, 4), decide("undo", 0, 0), decide("unmatched", 5, 0)} {
		plan.Decisions = []Decision{bad}
		if _, err := Review(t.Context(), a, b, plan); err == nil {
			t.Fatal("accepted invalid decision", bad)
		}
	}
	plan.Decisions = []Decision{decide("reject", 3, 3)}
	if got := run(); got.Bank.Entries[1].CandidateCount != 1 || got.Book.Entries[1].Reason != "rejected" {
		t.Fatal(got)
	}
	plan.Decisions = append(plan.Decisions, decide("confirm", 3, 4))
	if got := run(); got.Manual != 1 || got.Bank.Entries[1].Peer != 4 || got.Book.Entries[2].Peer != 3 || got.Delta != first.Delta {
		t.Fatal(got)
	}
	plan.Decisions = append(plan.Decisions, decide("confirm", 3, 3))
	if _, err := Review(t.Context(), a, b, plan); err == nil {
		t.Fatal("reused transaction")
	}
	plan.Decisions[2] = decide("undo", 0, 0)
	plan.Decisions = append(plan.Decisions, decide("unmatched", 3, 0))
	got := run()
	if got.Manual != 0 || got.Bank.Entries[1].State != "unmatched" || len(got.Decisions) != 4 || got.SourceID != first.SourceID || got.Digest == first.Digest || got.Digest != run().Digest {
		t.Fatal(got)
	}
	if _, err := Review(t.Context(), append(a, '\n'), b, plan); err == nil {
		t.Fatal("changed source")
	}
	plan.Book.Currency = "USD"
	if _, err := Review(t.Context(), a, b, plan); err == nil {
		t.Fatal("mixed currencies")
	}
}
func TestReviewManyCandidates(t *testing.T) {
	a := []byte(tableHead + strings.Repeat("20260101,1.00,\n", 1200))
	p := ReviewPlan{Bank: signedMap(), Book: signedMap()}
	if same, err := Review(t.Context(), a, a, p); err != ErrIdenticalSources || same.Digest != "" {
		t.Fatal("identical data produced a report")
	}
	b := []byte(tableHead + strings.Repeat("20260101,1.0,\n", 1200))
	r, err := Review(t.Context(), a, b, p)
	if err != nil || r.Automatic != 0 || r.Pending != 2400 || r.Bank.Entries[0].CandidateCount != 1200 || len(r.Bank.Entries[0].Candidates) != candidatePreview {
		t.Fatal(err)
	}
	p.SourceID = r.SourceID
	p.Decisions = []Decision{decide("reject", 2, 2), decide("confirm", 2, 1201), decide("confirm", 3, 2)}
	r, err = Review(t.Context(), a, b, p)
	if err != nil || r.Manual != 2 || r.Bank.Entries[4].CandidateCount != 1198 {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := Review(ctx, a, b, p); err == nil {
		t.Fatal("cancelled")
	}
}
func TestReviewUnrelatedReferencesAndPrecision(t *testing.T) {
	a := []byte(tableHead + "20260101,90071992547409.93,ABC\n")
	b := []byte(tableHead + "20260101,90071992547409.93,DEF\n")
	p := ReviewPlan{Bank: signedMap(), Book: signedMap()}
	r, err := Review(t.Context(), a, b, p)
	if err != nil || r.Automatic != 0 || r.Bank.Entries[0].CandidateCount != 0 || r.Delta != 0 {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(r)
	if !strings.Contains(string(raw), `"9007199254740993"`) {
		t.Fatal("unsafe JSON integer")
	}
	var x, y strings.Builder
	x.WriteString(tableHead)
	y.WriteString(tableHead)
	for i := 0; i < 60; i++ {
		fmt.Fprintf(&x, "20260101,-999999999999999.99,%d\n", i)
		fmt.Fprintf(&y, "20260101,999999999999999.99,%d\n", i)
	}
	if _, err := Review(t.Context(), []byte(x.String()), []byte(y.String()), p); err == nil {
		t.Fatal("delta overflow")
	}
}

func TestReviewRecordBound(t *testing.T) {
	// A small CSV can expand into a very large review and JSON report.
	const rows = 20000
	dense := []byte(tableHead + strings.Repeat(",,\n", rows))
	p := ReviewPlan{Bank: signedMap(), Book: signedMap()}
	short := []byte(tableHead + "20261201,1.00,ok\n")
	ok, err := Review(t.Context(), dense, short, p)
	if err != nil || ok.Exceptions != rows || len(ok.Bank.Entries) != rows {
		t.Fatalf("at limit: invalid rows=%d err=%v", ok.Exceptions, err)
	}
	oversize := append(dense, []byte("20261201,1.00,ok\n")...)
	bad, err := Review(t.Context(), short, oversize, p)
	if err == nil || err.Error() != "book_review_limit_20000" || bad.SourceID != "" || len(bad.Book.Entries) != 0 {
		t.Fatalf("over limit: rows=%d err=%v", len(bad.Book.Entries), err)
	}
}

func TestReviewCSVReferenceRoundTrip(t *testing.T) {
	a := []byte(tableHead + "20261101,10.10,+REF1\n20261101,2.10,'+REF1\n20261101,?,=1+1\n20261101,-2,\"@ref,quoted\"\n")
	b := []byte(tableHead + "20261101,10.10,+REF1\n20261101,2.10,'+REF1\n")
	r, err := Review(t.Context(), a, b, ReviewPlan{Bank: signedMap(), Book: signedMap()})
	if err != nil || r.Automatic != 2 || r.Exceptions != 1 {
		t.Fatalf("bad matches: %v %d %d", err, r.Automatic, r.Exceptions)
	}
	raw, err := r.ReviewCSV(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	rows, err := csv.NewReader(strings.NewReader(raw)).ReadAll()
	if err != nil || len(rows) != 7 {
		t.Fatalf("bad CSV: %v %d", err, len(rows))
	}
	if rows[1][3] != "'"+r.Bank.Entries[0].Reference || rows[2][3] != "''+REF1" || rows[3][3] != "'=1+1" || rows[3][5] != "" || rows[4][3] != "'@ref,quoted" || rows[4][5] != "-2.00" {
		t.Fatalf("reference or amount lost in export: %q", rows)
	}
}
