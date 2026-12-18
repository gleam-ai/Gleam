package finance

import (
	"context"
	"encoding/json"
	"math"
	"strings"
	"testing"
)

func TestPrivateLedgerTotals(t *testing.T) {
	for _, tc := range []struct {
		left, right int64
		shouldFail  bool
	}{
		{math.MinInt64, 0, true}, {-1, math.MaxInt64, true}, {1, math.MinInt64, true},
		{math.MinInt64, -1, false}, {math.MaxInt64, -1, false},
	} {
		_, _, err := compare(&ledger{total: tc.left}, &ledger{total: tc.right})
		if (err != nil) != tc.shouldFail {
			t.Errorf("right=%d left=%d, err=%v", tc.right, tc.left, err)
		}
	}
}

func TestPrivateLedgerReport(t *testing.T) {
	const header = "交易号,日期,金额\n"
	bank := []byte("\ufeff" + header + "unique,2026-02-01,0.10\nonly,2026-02-01,0.20\n")
	book := []byte(header + "unique,2026/2/1,0.10\n")
	if r, err := ReconcileBytes(t.Context(), bank, append([]byte{}, bank...)); err != ErrIdenticalSources || r != nil {
		t.Fatal("a copy was accepted as an independent ledger")
	}
	r, err := ReconcileBytes(context.Background(), bank, book)
	if err != nil {
		t.Fatal(err)
	}
	if r.Totals.LeftAmount != "0.30" || r.Totals.DifferenceAmount != "-0.20" || r.Counts.Matched != 1 || r.Counts.OnlyInLeft != 1 || len(r.Differences) != 1 || r.Differences[0].LeftRow != 3 {
		t.Fatalf("%+v", r)
	}
	if r.Inputs.Left.Path != "" || r.Inputs.Right.Path != "" || r.Outputs.CSVPath != "" || r.Outputs.JSONPath != "" || len(r.Inputs.Left.SHA256) != 64 {
		t.Fatal("unexpected file metadata")
	}
	var many strings.Builder
	many.WriteString(header)
	for i := 0; i < 212; i++ {
		many.WriteRune(rune('中' + i))
		many.WriteString(",2026-02-01,1.00\n")
	}
	all, err := ReconcileBytes(context.Background(), []byte(many.String()), book)
	if err != nil || all.PreviewTruncated || len(all.Differences) != 213 {
		t.Fatalf("missing rows: %v, %v", all, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if r, err := ReconcileBytes(ctx, bank, book); err == nil || r != nil {
		t.Fatal("cancelled run published data")
	}
	for _, data := range [][]byte{nil, {0xff}, []byte(header + "row,2026-02-01,CANARY_CARD\n"), make([]byte, LocalCSVLimit+1)} {
		if r, err := ReconcileBytes(context.Background(), data, book); err == nil || r != nil || strings.Contains(err.Error(), "CANARY_CARD") {
			t.Fatal("invalid CSV discloses input or returned a result")
		}
	}
	b, err := json.Marshal(r)
	if err != nil || strings.Contains(string(b), "CANARY_CARD") {
		t.Fatal("cross-run content")
	}
}
