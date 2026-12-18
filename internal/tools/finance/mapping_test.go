package finance

import (
	"context"
	"strings"
	"testing"
)

func signedMap() Mapping {
	return Mapping{Format: "signed", Date: "day", Amount: "sum", Currency: "CNY", Reference: "id"}
}

func TestMappedAmounts(t *testing.T) {
	m := signedMap()
	for _, tc := range []struct {
		raw  string
		want int64
		bad  bool
	}{
		{"0.10", 10, false}, {"(1,234.50)", -123450, false}, {"999999999999999.99", 99999999999999999, false},
		{"", 0, true}, {"0", 0, true}, {"3.141", 0, true}, {"(−4.1)", 0, true}, {"( +5 )", 0, true}, {"12,00", 0, true}, {"1e3", 0, true}, {"1000000000000000", 0, true},
	} {
		got, msg := m.amount(func(string) string { return tc.raw })
		if got != tc.want || (msg != "") != tc.bad {
			t.Fatalf("%q got %d %s", tc.raw, got, msg)
		}
	}
	m.Format = "direction"
	m.Direction = "side"
	m.InLabel = "收"
	m.OutLabel = "付"
	s, err := readSheet(t.Context(), []byte("id,day,sum,side\n1,20260101,2.01,付\n2,20260101,+2.01,付\n3,20260101,-1,收\n4,20260101,3,?\n5,20260101,0.01,收\n"), m)
	if err != nil || s.Net != -200 || s.Invalid != 3 || s.Entries[0].Direction != "out" {
		t.Fatal(s, err)
	}
}
func TestMappedColumnsAndOrigins(t *testing.T) {
	m := Mapping{Format: "debit_credit", Date: "日期", Incoming: "贷方", Outgoing: "借方", Currency: "CNY", CurrencyField: "币种", Memo: "说明"}
	raw := []byte("\ufeff日期,借方,贷方,币种,说明\r\n2026/1/1,0,10.21,CNY,\"multi\nline\"\n\n20260102,0.11,,CNY,x\n20260102,5,4,CNY,y\n20260102,-1,,CNY,z\n20261301,2,,CNY,bad\n")
	for _, kind := range []string{"debit_credit", "split"} {
		m.Format = kind
		for _, want := range []int64{1010, -1010} {
			s, err := readSheet(t.Context(), raw, m)
			if err != nil || s.Fields[1] != "借方" || s.Entries[1].Original[1] != "0.11" || s.Net != want || s.Invalid != 3 || len(s.Entries) != 5 || s.Entries[1].Line != 5 || s.Entries[1].Record != 3 || s.Entries[2].Problem != "two_amounts" {
				t.Fatal(s, err)
			}
			m.Incoming, m.Outgoing = m.Outgoing, m.Incoming
		}
	}
	if _, err := readSheet(t.Context(), []byte(strings.Replace(string(raw), "CNY", "USD", 1)), m); err == nil {
		t.Fatal("mixed currency")
	}
	m.Outgoing = m.Incoming
	if _, err := readSheet(t.Context(), raw, m); err == nil {
		t.Fatal("reused field")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := readSheet(ctx, []byte("day,sum,id\n20260101,1,1\n"), signedMap()); err != context.Canceled {
		t.Fatal("cancel")
	}
}
