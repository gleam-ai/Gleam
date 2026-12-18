package finance

import (
	"context"
	"encoding/csv"
	"strconv"
	"strings"

	"gleam/internal/tools/ledgercsv"
)

// ReviewCSV is a presentation export. The JSON report remains the replay source.
func (r *ReviewReport) ReviewCSV(ctx context.Context) (string, error) {
	var out strings.Builder
	out.WriteString("\ufeff")
	w := csv.NewWriter(&out)
	if err := w.Write([]string{"side", "record", "line", "reference", "date", "amount", "currency", "state", "reason", "peer_record"}); err != nil {
		return "", err
	}
	for i, sheet := range []*Sheet{&r.Bank, &r.Book} {
		side := []string{"bank", "book"}[i]
		for _, row := range sheet.Entries {
			if err := ctx.Err(); err != nil {
				return "", err
			}
			var amount, peer string
			if row.Problem == "" {
				amount = ledgercsv.FormatAmount(row.Cents)
			}
			if row.Peer != 0 {
				peer = strconv.Itoa(row.Peer)
			}
			if err := w.Write([]string{side, strconv.Itoa(row.Record), strconv.Itoa(row.Line),
				ledgercsv.Cell(row.Reference), ledgercsv.Cell(row.Date), amount, ledgercsv.Cell(sheet.Mapping.Currency), row.State, row.Reason, peer}); err != nil {
				return "", err
			}
		}
	}
	w.Flush()
	return out.String(), w.Error()
}
