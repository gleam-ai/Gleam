package finance

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"unicode/utf8"
)

// LocalCSVLimit bounds each in-memory input of the isolated two-file workspace.
const LocalCSVLimit = 2 << 20

var ErrIdenticalSources = errors.New("银行流水与账簿的文件内容完全相同，未执行核对。请选择两份不同来源的文件。 The bank statement and ledger are identical. Select two distinct files to reconcile.")

// ReconcileBytes runs the same column, money and matching rules as the file
// tool. It has no path parameters and never opens files or writes reports.
func ReconcileBytes(ctx context.Context, bank, book []byte) (*Result, error) {
	left, err := localLedger(ctx, bank)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New("无法读取银行流水，请检查 UTF-8 编码、表头、流水号、日期与金额")
	}
	right, err := localLedger(ctx, book)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New("无法读取账簿，请检查 UTF-8 编码、表头、流水号、日期与金额")
	}
	if left.info.SHA256 == right.info.SHA256 {
		return nil, ErrIdenticalSources
	}
	result, all, err := compare(left, right)
	if err != nil {
		return nil, errors.New("合计差额超出范围，请按期间拆分")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// There is no on-disk report for fetching the rest of a preview.
	result.Differences = all
	result.PreviewTruncated = false
	return result, nil
}

func localLedger(ctx context.Context, data []byte) (*ledger, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if len(data) == 0 || len(data) > LocalCSVLimit || !utf8.Valid(data) {
		return nil, errors.New("无效的 CSV")
	}
	sum := sha256.Sum256(data)
	out := &ledger{info: InputInfo{Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}, byID: make(map[string][]transaction)}
	r := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\ufeff"))))
	header, err := r.Read()
	if err != nil {
		return nil, err
	}
	return readLedgerRows(ctx, out, header, r.Read)
}
