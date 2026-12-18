package finance

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"

	"gleam/internal/tools/ledgercsv"
	"gleam/internal/tools/toolutil"
)

// Mapping is explicit on each side. For debit_credit the operator assigns the
// incoming and outgoing columns independently of the labels in the file.
type Mapping struct {
	Format        string `json:"format"`
	Currency      string `json:"currency"`
	CurrencyField string `json:"currency_field,omitempty"`
	Reference     string `json:"reference,omitempty"`
	Date          string `json:"date"`
	Amount        string `json:"amount,omitempty"`
	Direction     string `json:"direction,omitempty"`
	InLabel       string `json:"in_label,omitempty"`
	OutLabel      string `json:"out_label,omitempty"`
	Incoming      string `json:"incoming,omitempty"`
	Outgoing      string `json:"outgoing,omitempty"`
	Party         string `json:"party,omitempty"`
	Memo          string `json:"memo,omitempty"`
}

type Entry struct {
	Original       []string `json:"original"`
	Line           int      `json:"line"`
	Record         int      `json:"record"`
	Reference      string   `json:"reference,omitempty"`
	Date           string   `json:"date,omitempty"`
	Cents          int64    `json:"cents,string"`
	Direction      string   `json:"direction,omitempty"`
	Party          string   `json:"party,omitempty"`
	Memo           string   `json:"memo,omitempty"`
	Problem        string   `json:"problem,omitempty"`
	State          string   `json:"state"`
	Reason         string   `json:"reason"`
	Peer           int      `json:"peer,omitempty"`
	Candidates     []int    `json:"candidates,omitempty"`
	CandidateCount int      `json:"candidate_count,omitempty"`
}

type Sheet struct {
	Fields  []string  `json:"fields"`
	Source  InputInfo `json:"source"`
	Mapping Mapping   `json:"mapping"`
	Entries []Entry   `json:"entries"`
	Net     int64     `json:"net_cents,string"`
	Invalid int       `json:"invalid"`
}

var groupedAmount = regexp.MustCompile("^[+-]?[0-9]{1,3}(,[0-9]{3})+([.][0-9]{1,2})?$")

func mappedAmount(text string) (int64, error) {
	v := strings.TrimSpace(text)
	if strings.HasPrefix(v, "(") && strings.HasSuffix(v, ")") {
		inner := strings.TrimSpace(v[1 : len(v)-1])
		if strings.HasPrefix(inner, "+") || strings.HasPrefix(inner, "-") {
			return 0, errors.New("ambiguous amount")
		}
		v = "-" + inner
	}
	if groupedAmount.MatchString(v) {
		v = strings.ReplaceAll(v, ",", "")
	}
	return ledgercsv.ParseAmount(v)
}

func (m Mapping) indexes(header []string) (map[string]int, error) {
	all := make(map[string]int)
	for i, h := range header {
		all[h] = i
	}
	required := []string{m.Date}
	switch m.Format {
	case "signed", "direction":
		if m.Incoming != "" || m.Outgoing != "" {
			return nil, errors.New("mixed_mapping")
		}
		required = append(required, m.Amount)
		if m.Format == "direction" {
			required = append(required, m.Direction)
			if strings.TrimSpace(m.InLabel) == "" || strings.TrimSpace(m.OutLabel) == "" || strings.TrimSpace(m.InLabel) == strings.TrimSpace(m.OutLabel) {
				return nil, errors.New("direction_labels")
			}
		}
	case "split", "debit_credit":
		if m.Amount != "" {
			return nil, errors.New("mixed_mapping")
		}
		required = append(required, m.Incoming, m.Outgoing)
	default:
		return nil, errors.New("amount_format")
	}
	if m.Format != "direction" && (m.Direction != "" || m.InLabel != "" || m.OutLabel != "") {
		return nil, errors.New("mixed_mapping")
	}
	if m.Currency != "CNY" && m.Currency != "USD" && m.Currency != "EUR" {
		return nil, errors.New("currency_required")
	}
	for _, field := range []string{m.Reference, m.Party, m.Memo, m.CurrencyField} {
		if field != "" {
			required = append(required, field)
		}
	}
	ix := make(map[string]int)
	for _, field := range required {
		pos, ok := all[field]
		if !ok {
			return nil, errors.New("missing_column")
		}
		if _, ok := ix[field]; ok {
			return nil, errors.New("reused_column")
		}
		ix[field] = pos
	}
	return ix, nil
}

func (m Mapping) amount(value func(string) string) (int64, string) {
	if m.Format == "split" || m.Format == "debit_credit" {
		var sums [2]int64
		for i, name := range []string{m.Incoming, m.Outgoing} {
			s := value(name)
			if s == "" {
				continue
			}
			n, err := mappedAmount(s)
			if err != nil || n < 0 || strings.HasPrefix(s, "-") || strings.HasPrefix(s, "(") {
				return 0, "invalid_split"
			}
			sums[i] = n
		}
		if sums[0] != 0 && sums[1] != 0 {
			return 0, "two_amounts"
		}
		if sums[0] == sums[1] {
			return 0, "missing_direction"
		}
		return sums[0] - sums[1], ""
	}
	raw := value(m.Amount)
	n, err := mappedAmount(raw)
	if err != nil {
		return 0, "invalid_amount"
	}
	if n == 0 {
		return 0, "missing_direction"
	}
	if m.Format == "direction" {
		switch value(m.Direction) {
		case strings.TrimSpace(m.InLabel):
			if n < 0 {
				return 0, "direction_conflict"
			}
		case strings.TrimSpace(m.OutLabel):
			if strings.HasPrefix(raw, "+") {
				return 0, "direction_conflict"
			}
			if n > 0 {
				n = -n
			}
		default:
			return 0, "unknown_direction"
		}
	}
	return n, ""
}

// ReviewHeaders exposes only validated headings until a mapping is chosen.
func ReviewHeaders(bank, book []byte) ([][]string, error) {
	out := make([][]string, 2)
	for i, data := range [][]byte{bank, book} {
		_, h, err := mappedReader(data)
		if err != nil {
			return nil, fmt.Errorf("%s_%w", []string{"bank", "book"}[i], err)
		}
		out[i] = h
	}
	return out, nil
}

func mappedReader(data []byte) (*csv.Reader, []string, error) {
	if len(data) == 0 || len(data) > LocalCSVLimit || !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return nil, nil, errors.New("invalid_csv")
	}
	reader := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\ufeff"))))
	header, err := reader.Read()
	if err != nil || len(header) > 256 {
		return nil, nil, errors.New("invalid_header")
	}
	if toolutil.CheckDuplicateHeaders(header) != nil {
		return nil, nil, errors.New("duplicate_header")
	}
	for i, raw := range header {
		header[i] = strings.TrimSpace(raw)
		if header[i] == "" || len(header[i]) > 200 {
			return nil, nil, errors.New("invalid_header")
		}
	}
	return reader, header, nil
}

// ReviewRecordLimit bounds the per-record expansion into evidence and report data.
// The byte limit alone admits hundreds of thousands of near-empty rows.
const ReviewRecordLimit = 20000

func readSheet(ctx context.Context, data []byte, m Mapping) (Sheet, error) {
	var sheet Sheet
	reader, header, err := mappedReader(data)
	if err != nil {
		return sheet, err
	}
	sum := sha256.Sum256(data)
	sheet.Source = InputInfo{SHA256: hex.EncodeToString(sum[:]), Bytes: int64(len(data))}
	sheet.Mapping = m
	ix, err := m.indexes(header)
	if err != nil {
		return sheet, err
	}
	// Preserve only selected fields, in source order, without normalizing their contents.
	for _, name := range header {
		if _, ok := ix[name]; ok {
			sheet.Fields = append(sheet.Fields, name)
		}
	}
	for {
		if err := ctx.Err(); err != nil {
			return sheet, err
		}
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return sheet, fmt.Errorf("invalid_record_%d", sheet.Source.Rows+2)
		}
		if sheet.Source.Rows >= ReviewRecordLimit {
			return Sheet{}, fmt.Errorf("review_limit_%d", ReviewRecordLimit)
		}
		line, _ := reader.FieldPos(0)
		sheet.Source.Rows++
		value := func(field string) string {
			if field == "" {
				return ""
			}
			return strings.TrimSpace(row[ix[field]])
		}
		if m.CurrencyField != "" && strings.ToUpper(value(m.CurrencyField)) != m.Currency {
			return sheet, fmt.Errorf("currency_mismatch_%d", line)
		}
		item := Entry{Record: sheet.Source.Rows + 1, Line: line, Reference: value(m.Reference), Party: value(m.Party), Memo: value(m.Memo)}
		for _, name := range sheet.Fields {
			item.Original = append(item.Original, row[ix[name]])
		}
		item.Date, err = normalizeDate(value(m.Date))
		if err != nil {
			item.Problem = "invalid_date"
		} else {
			item.Cents, item.Problem = m.amount(value)
		}
		if item.Problem != "" {
			item.State = "invalid"
			item.Reason = item.Problem
			sheet.Invalid++
		} else {
			n := item.Cents
			if (n > 0 && sheet.Net > math.MaxInt64-n) || (n < 0 && sheet.Net < math.MinInt64-n) {
				return sheet, errors.New("net_overflow")
			}
			sheet.Net += n
			item.Direction = "in"
			if n < 0 {
				item.Direction = "out"
			}
		}
		sheet.Entries = append(sheet.Entries, item)
	}
	if sheet.Source.Rows == 0 {
		return sheet, errors.New("empty_sheet")
	}
	return sheet, nil
}
