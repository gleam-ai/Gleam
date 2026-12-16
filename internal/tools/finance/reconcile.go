package finance

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"gleam/internal/harness/registry"
	"gleam/internal/tools/toolutil"
	"gleam/pkg/types"
)

const (
	maxInputBytes     = 64 << 20
	previewLimit      = 200
	differenceFormula = "right - left"
)

var amountPattern = regexp.MustCompile(`^[+-]?\d+(?:\.\d{1,2})?$`)

// ledgerColumns is the single source of truth for the bank-reconciliation CSV
// header contract: parsing and the tool description both derive from it.
var ledgerColumns = []toolutil.ColumnSpec{
	{Canonical: "transaction_id", Aliases: []string{"transaction_id", "交易流水号", "交易编号", "交易号", "流水号", "单号"}},
	{Canonical: "date", Aliases: []string{"date", "日期", "交易日期", "记账日期", "入账日期"}},
	{Canonical: "amount", Aliases: []string{"amount", "金额", "交易金额", "发生额", "金额(元)", "金额（元）"}},
}

type Tools struct {
	roots []string
}

func New(roots ...string) *Tools {
	return &Tools{roots: append([]string(nil), roots...)}
}

func (t *Tools) Register(reg *registry.Registry) {
	reg.MustRegister(&reconcileTool{tools: t})
}

func (t *Tools) resolve(ctx context.Context, path string) (string, error) {
	return toolutil.ResolveInRoots(path, toolutil.RootsFrom(ctx, t.roots))
}

type reconcileTool struct {
	tools *Tools
}

func (t *reconcileTool) Name() string { return "finance.reconcile_csv" }
func (t *reconcileTool) Description() string {
	return "本地对账两份 CSV：按 transaction_id 匹配，比较金额与日期，输出差异 CSV 和统计 JSON；不会修改源文件；差额口径为右减左"
}
func (t *reconcileTool) Permission() types.Permission { return types.PermissionUserApproved }
func (t *reconcileTool) Schema() map[string]any {
	return toolutil.Schema("对账两份 CSV（列名须含 "+toolutil.DescribeColumns(ledgerColumns)+"；不区分大小写与首尾空格）",
		[]string{"left_csv", "right_csv", "output_dir"}, map[string]any{
			"left_csv":   toolutil.SchemaProp("左侧 CSV 路径（工作区内）", "string"),
			"right_csv":  toolutil.SchemaProp("右侧 CSV 路径（工作区内）", "string"),
			"output_dir": toolutil.SchemaProp("产出目录路径（工作区内，不存在时创建）", "string"),
		})
}

func (t *reconcileTool) Paths(ctx context.Context, args map[string]any) []string {
	paths := make([]string, 0, 3)
	for _, key := range []string{"left_csv", "right_csv", "output_dir"} {
		path := toolutil.Str(args, key)
		if path == "" {
			continue
		}
		if resolved, err := t.tools.resolve(ctx, path); err == nil {
			paths = append(paths, resolved)
		} else {
			paths = append(paths, path)
		}
	}
	return paths
}

type InputInfo struct {
	Path   string `json:"path"`
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
	Rows   int    `json:"rows"`
}

type Counts struct {
	Matched        int `json:"matched"`
	AmountMismatch int `json:"amount_mismatch"`
	DateMismatch   int `json:"date_mismatch"`
	OnlyInLeft     int `json:"only_in_left"`
	OnlyInRight    int `json:"only_in_right"`
	DuplicateID    int `json:"duplicate_id"`
}

type Totals struct {
	LeftCents         int64  `json:"left_cents"`
	RightCents        int64  `json:"right_cents"`
	DifferenceCents   int64  `json:"difference_cents"`
	DifferenceFormula string `json:"difference_formula"`
	LeftAmount        string `json:"left_amount"`
	RightAmount       string `json:"right_amount"`
	DifferenceAmount  string `json:"difference_amount"`
}

type Difference struct {
	TransactionID string `json:"transaction_id"`
	Status        string `json:"status"`
	LeftDate      string `json:"left_date,omitempty"`
	RightDate     string `json:"right_date,omitempty"`
	LeftAmount    string `json:"left_amount,omitempty"`
	RightAmount   string `json:"right_amount,omitempty"`
	LeftRow       int    `json:"left_row,omitempty"`
	RightRow      int    `json:"right_row,omitempty"`
}

type Result struct {
	SchemaVersion    int          `json:"schema_version"`
	Status           string       `json:"status"`
	Inputs           Inputs       `json:"inputs"`
	Outputs          Outputs      `json:"outputs"`
	Counts           Counts       `json:"counts"`
	Totals           Totals       `json:"totals"`
	Differences      []Difference `json:"differences_preview"`
	PreviewTruncated bool         `json:"preview_truncated"`
}

type Inputs struct {
	Left  InputInfo `json:"left"`
	Right InputInfo `json:"right"`
}

type Outputs struct {
	CSVPath  string `json:"csv_path"`
	JSONPath string `json:"json_path"`
}

type transaction struct {
	ID        string
	Date      string
	Amount    int64
	RowNumber int
}

type ledger struct {
	info  InputInfo
	byID  map[string][]transaction
	total int64
}

func (t *reconcileTool) Execute(ctx context.Context, args map[string]any) (any, error) {
	leftPath, err := t.tools.requirePath(ctx, args, "left_csv")
	if err != nil {
		return nil, err
	}
	rightPath, err := t.tools.requirePath(ctx, args, "right_csv")
	if err != nil {
		return nil, err
	}
	outputDir, err := t.tools.requirePath(ctx, args, "output_dir")
	if err != nil {
		return nil, err
	}
	if samePath(leftPath, rightPath) {
		return nil, fmt.Errorf("左右 CSV 不能是同一个文件")
	}
	leftInfo, err := os.Stat(leftPath)
	if err != nil {
		return nil, err
	}
	rightInfo, err := os.Stat(rightPath)
	if err != nil {
		return nil, err
	}
	if os.SameFile(leftInfo, rightInfo) {
		return nil, fmt.Errorf("左右 CSV 不能是同一个文件")
	}
	if samePath(leftPath, outputDir) || samePath(rightPath, outputDir) {
		return nil, fmt.Errorf("产出目录不能与输入文件相同")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	left, err := readLedger(ctx, leftPath)
	if err != nil {
		return nil, fmt.Errorf("左侧 CSV：%w", err)
	}
	right, err := readLedger(ctx, rightPath)
	if err != nil {
		return nil, fmt.Errorf("右侧 CSV：%w", err)
	}
	result, differences, err := compare(left, right)
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	outputs, err := writeOutputs(ctx, outputDir, differences, result)
	if err != nil {
		return nil, err
	}
	result.Outputs = outputs
	return result, nil
}

func (t *Tools) requirePath(ctx context.Context, args map[string]any, key string) (string, error) {
	path, err := toolutil.RequireStr(args, key)
	if err != nil {
		return "", err
	}
	return t.resolve(ctx, path)
}

func samePath(a, b string) bool {
	return strings.EqualFold(filepath.Clean(a), filepath.Clean(b))
}

func csvCell(value string) string {
	trimmed := strings.TrimLeft(value, " \t\r\n")
	if trimmed == "" {
		return value
	}
	switch trimmed[0] {
	case '=', '+', '-', '@':
		return "'" + value
	default:
		return value
	}
}

func readLedger(ctx context.Context, path string) (*ledger, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%s 不是普通文件", path)
	}
	if info.Size() > maxInputBytes {
		return nil, fmt.Errorf("文件超过 %d MiB 上限", maxInputBytes>>20)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxInputBytes {
		return nil, fmt.Errorf("文件超过 %d MiB 上限", maxInputBytes>>20)
	}
	sum := sha256.Sum256(data)
	out := &ledger{
		info: InputInfo{Path: path, Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])},
		byID: make(map[string][]transaction),
	}
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(data), "\ufeff")))
	header, err := reader.Read()
	if err != nil {
		if err == io.EOF {
			return nil, fmt.Errorf("文件为空")
		}
		return nil, err
	}
	return readLedgerRows(ctx, out, header, reader.Read)
}

func readLedgerRows(ctx context.Context, out *ledger, header []string, read func() ([]string, error)) (*ledger, error) {
	if err := toolutil.CheckDuplicateHeaders(header); err != nil {
		return nil, err
	}
	columns, err := toolutil.ResolveColumns(header, ledgerColumns)
	if err != nil {
		return nil, err
	}
	for rowNumber := 2; ; rowNumber++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		record, err := read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("第 %d 行：%w", rowNumber, err)
		}
		id := strings.TrimSpace(record[columns["transaction_id"]])
		if id == "" {
			return nil, fmt.Errorf("第 %d 行 transaction_id 为空", rowNumber)
		}
		date, err := normalizeDate(record[columns["date"]])
		if err != nil {
			return nil, fmt.Errorf("第 %d 行 date：%w", rowNumber, err)
		}
		amount, err := parseAmount(record[columns["amount"]])
		if err != nil {
			return nil, fmt.Errorf("第 %d 行 amount：%w", rowNumber, err)
		}
		tx := transaction{ID: id, Date: date, Amount: amount, RowNumber: rowNumber}
		out.byID[id] = append(out.byID[id], tx)
		out.info.Rows++
		if (amount > 0 && out.total > math.MaxInt64-amount) || (amount < 0 && out.total < math.MinInt64-amount) {
			return nil, fmt.Errorf("第 %d 行 amount：累计金额溢出", rowNumber)
		}
		out.total += amount
	}
	if out.info.Rows == 0 {
		return nil, fmt.Errorf("文件只有表头，没有数据行")
	}
	return out, nil
}

func normalizeDate(value string) (string, error) {
	value = strings.TrimSpace(value)
	for _, layout := range []string{"2006-01-02", "2006/1/2", "2006.1.2", "20060102"} {
		if parsed, err := time.Parse(layout, value); err == nil {
			return parsed.Format("2006-01-02"), nil
		}
	}
	return "", fmt.Errorf("日期 %q 无法识别（支持 YYYY-MM-DD、YYYY/M/D、YYYY.M.D、YYYYMMDD）", value)
}

func parseAmount(value string) (int64, error) {
	value = strings.TrimSpace(value)
	if !amountPattern.MatchString(value) {
		return 0, fmt.Errorf("金额 %q 不是有效十进制数（最多两位小数）", value)
	}
	negative := strings.HasPrefix(value, "-")
	value = strings.TrimPrefix(strings.TrimPrefix(value, "-"), "+")
	parts := strings.SplitN(value, ".", 2)
	whole := strings.TrimLeft(parts[0], "0")
	if whole == "" {
		whole = "0"
	}
	if len(whole) > 15 {
		return 0, fmt.Errorf("金额 %q 超出支持范围", value)
	}
	var wholeValue int64
	for _, digit := range whole {
		wholeValue = wholeValue*10 + int64(digit-'0')
	}
	cents := wholeValue * 100
	if len(parts) == 2 {
		fraction := parts[1]
		if len(fraction) == 1 {
			fraction += "0"
		}
		cents += int64(fraction[0]-'0')*10 + int64(fraction[1]-'0')
	}
	if negative {
		cents = -cents
	}
	return cents, nil
}

func formatAmount(cents int64) string {
	negative := cents < 0
	var magnitude uint64
	if negative {
		magnitude = -uint64(cents)
	} else {
		magnitude = uint64(cents)
	}
	value := fmt.Sprintf("%d.%02d", magnitude/100, magnitude%100)
	if negative {
		return "-" + value
	}
	return value
}

func compare(left, right *ledger) (*Result, []Difference, error) {
	if (left.total < 0 && right.total > math.MaxInt64+left.total) ||
		(left.total > 0 && right.total < math.MinInt64+left.total) {
		return nil, nil, fmt.Errorf("两侧合计差额（右减左）超出支持范围，请按期间拆分后重试")
	}
	difference := right.total - left.total
	result := &Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs:        Inputs{Left: left.info, Right: right.info},
		Totals: Totals{
			LeftCents: left.total, RightCents: right.total,
			DifferenceCents: difference, DifferenceFormula: differenceFormula,
			LeftAmount: formatAmount(left.total), RightAmount: formatAmount(right.total),
			DifferenceAmount: formatAmount(difference),
		},
	}
	ids := make(map[string]struct{}, len(left.byID)+len(right.byID))
	for id := range left.byID {
		ids[id] = struct{}{}
	}
	for id := range right.byID {
		ids[id] = struct{}{}
	}
	ordered := make([]string, 0, len(ids))
	for id := range ids {
		ordered = append(ordered, id)
	}
	sort.Strings(ordered)
	differences := make([]Difference, 0)
	for _, id := range ordered {
		lrows, rrows := left.byID[id], right.byID[id]
		status := ""
		switch {
		case len(lrows) > 1 || len(rrows) > 1:
			status = "duplicate_id"
			result.Counts.DuplicateID++
		case len(lrows) == 0:
			status = "only_in_right"
			result.Counts.OnlyInRight++
		case len(rrows) == 0:
			status = "only_in_left"
			result.Counts.OnlyInLeft++
		case lrows[0].Amount != rrows[0].Amount:
			status = "amount_mismatch"
			result.Counts.AmountMismatch++
		case lrows[0].Date != rrows[0].Date:
			status = "date_mismatch"
			result.Counts.DateMismatch++
		default:
			result.Counts.Matched++
			continue
		}
		diff := Difference{TransactionID: id, Status: status}
		if len(lrows) > 0 {
			diff.LeftDate, diff.LeftAmount, diff.LeftRow = lrows[0].Date, formatAmount(lrows[0].Amount), lrows[0].RowNumber
		}
		if len(rrows) > 0 {
			diff.RightDate, diff.RightAmount, diff.RightRow = rrows[0].Date, formatAmount(rrows[0].Amount), rrows[0].RowNumber
		}
		differences = append(differences, diff)
	}
	preview := differences
	if len(preview) > previewLimit {
		preview = preview[:previewLimit]
		result.PreviewTruncated = true
	}
	if preview == nil {
		preview = []Difference{}
	}
	result.Differences = preview
	return result, differences, nil
}

func writeOutputs(ctx context.Context, outputDir string, differences []Difference, result *Result) (Outputs, error) {
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return Outputs{}, err
	}
	stamp := time.Now().Format("20060102-150405")
	csvFile, err := os.CreateTemp(outputDir, "reconcile-"+stamp+"-*.csv")
	if err != nil {
		return Outputs{}, err
	}
	csvPath := csvFile.Name()
	jsonPath := ""
	cleanup := func() {
		_ = csvFile.Close()
		_ = os.Remove(csvPath)
		if jsonPath != "" {
			_ = os.Remove(jsonPath)
		}
	}
	writer := csv.NewWriter(csvFile)
	_ = writer.Write([]string{"transaction_id", "status", "left_date", "right_date", "left_amount", "right_amount", "left_row", "right_row"})
	for _, diff := range differences {
		_ = writer.Write([]string{
			csvCell(diff.TransactionID), diff.Status, diff.LeftDate, diff.RightDate,
			diff.LeftAmount, diff.RightAmount, fmt.Sprint(diff.LeftRow), fmt.Sprint(diff.RightRow),
		})
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := csvFile.Sync(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := csvFile.Close(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := ctx.Err(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	jsonFile, err := os.CreateTemp(outputDir, "reconcile-"+stamp+"-*.json")
	if err != nil {
		cleanup()
		return Outputs{}, err
	}
	jsonPath = jsonFile.Name()
	result.Outputs = Outputs{CSVPath: csvPath, JSONPath: jsonPath}
	jsonData, err := json.MarshalIndent(result, "", "  ")
	if err != nil {
		cleanup()
		return Outputs{}, err
	}
	if _, err := jsonFile.Write(append(jsonData, '\n')); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := jsonFile.Sync(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := jsonFile.Close(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	if err := ctx.Err(); err != nil {
		cleanup()
		return Outputs{}, err
	}
	return Outputs{CSVPath: csvPath, JSONPath: jsonPath}, nil
}
