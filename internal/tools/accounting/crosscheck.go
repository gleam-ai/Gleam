package accounting

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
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
	maxInputBytes = 64 << 20
	previewLimit  = 200
)

var amountPattern = regexp.MustCompile(`^[+-]?\d+(?:\.\d{1,2})?$`)

// ledgerColumns is the single source of truth for the intercompany CSV header
// contract: parsing and the tool description both derive from it. Intercompany
// reconciliation matches on counterparty_ref and amount; date is optional.
var ledgerColumns = []toolutil.ColumnSpec{
	{Canonical: "counterparty_ref", Aliases: []string{"counterparty_ref", "往来编号", "往来单位编号", "对方单位编号", "往来科目编号"}},
	{Canonical: "amount", Aliases: []string{"amount", "金额", "往来金额", "发生额", "金额(元)", "金额（元）"}},
}

type Tools struct {
	roots []string
}

func New(roots ...string) *Tools {
	return &Tools{roots: append([]string(nil), roots...)}
}

func (t *Tools) Register(reg *registry.Registry) {
	reg.MustRegister(&crossCheckTool{tools: t})
}

func (t *Tools) resolve(ctx context.Context, path string) (string, error) {
	return toolutil.ResolveInRoots(path, toolutil.RootsFrom(ctx, t.roots))
}

func (t *Tools) requirePath(ctx context.Context, args map[string]any, key string) (string, error) {
	path, err := toolutil.RequireStr(args, key)
	if err != nil {
		return "", err
	}
	return t.resolve(ctx, path)
}

type crossCheckTool struct {
	tools *Tools
}

func (t *crossCheckTool) Name() string { return "accounting.cross_ledger_check" }
func (t *crossCheckTool) Description() string {
	return "本地核对集团母公司与子公司两套账的往来科目勾稽：按 counterparty_ref 匹配双边记录，" +
		"要求双边金额之和为零（母公司记应收、子公司记应付，符号相反、绝对值相等才算勾稽平）；" +
		"不自动配平、不取平均值掩盖差异，差异与缺失方均保留双边凭证供人工复核；不会修改源文件"
}
func (t *crossCheckTool) Permission() types.Permission { return types.PermissionUserApproved }
func (t *crossCheckTool) Schema() map[string]any {
	return toolutil.Schema(
		"核对母公司账与子公司账的往来科目（列名须含 "+toolutil.DescribeColumns(ledgerColumns)+"；"+
			"金额按本方记账方向填写正负号，母公司应收记正、子公司应付记负，或反之，只要双边方向相反）",
		[]string{"parent_csv", "subsidiary_csv", "output_dir"},
		map[string]any{
			"parent_csv":     toolutil.SchemaProp("母公司往来科目 CSV 路径（工作区内）", "string"),
			"subsidiary_csv": toolutil.SchemaProp("子公司往来科目 CSV 路径（工作区内）", "string"),
			"output_dir":     toolutil.SchemaProp("产出目录路径（工作区内，不存在时创建）", "string"),
		})
}

func (t *crossCheckTool) Paths(ctx context.Context, args map[string]any) []string {
	paths := make([]string, 0, 3)
	for _, key := range []string{"parent_csv", "subsidiary_csv", "output_dir"} {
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
	Matched               int `json:"matched"`
	Mismatch              int `json:"mismatch"`
	OnlyInParent          int `json:"only_in_parent"`
	OnlyInSubsidiary      int `json:"only_in_subsidiary"`
	DuplicateInParent     int `json:"duplicate_in_parent"`
	DuplicateInSubsidiary int `json:"duplicate_in_subsidiary"`
}

type CrossDiff struct {
	CounterpartyRef  string `json:"counterparty_ref"`
	Status           string `json:"status"`
	ParentAmount     string `json:"parent_amount,omitempty"`
	SubsidiaryAmount string `json:"subsidiary_amount,omitempty"`
	NetAmount        string `json:"net_amount,omitempty"`
	ParentRow        int    `json:"parent_row,omitempty"`
	SubsidiaryRow    int    `json:"subsidiary_row,omitempty"`
}

type Inputs struct {
	Parent     InputInfo `json:"parent"`
	Subsidiary InputInfo `json:"subsidiary"`
}

type Outputs struct {
	CSVPath  string `json:"csv_path"`
	JSONPath string `json:"json_path"`
}

type Result struct {
	SchemaVersion    int         `json:"schema_version"`
	Status           string      `json:"status"`
	Inputs           Inputs      `json:"inputs"`
	Outputs          Outputs     `json:"outputs"`
	Counts           Counts      `json:"counts"`
	Differences      []CrossDiff `json:"differences_preview"`
	PreviewTruncated bool        `json:"preview_truncated"`
	// MatchingNote limits the result to whether each pair sums to zero; it
	// neither diagnoses accounting causes nor adjusts either side to balance.
	MatchingNote string `json:"matching_note"`
}

type entry struct {
	Ref       string
	Amount    int64
	RowNumber int
}

type ledger struct {
	info  InputInfo
	byRef map[string][]entry
}

func (t *crossCheckTool) Execute(ctx context.Context, args map[string]any) (any, error) {
	parentPath, err := t.tools.requirePath(ctx, args, "parent_csv")
	if err != nil {
		return nil, err
	}
	subPath, err := t.tools.requirePath(ctx, args, "subsidiary_csv")
	if err != nil {
		return nil, err
	}
	outputDir, err := t.tools.requirePath(ctx, args, "output_dir")
	if err != nil {
		return nil, err
	}
	if samePath(parentPath, subPath) {
		return nil, fmt.Errorf("母公司账与子公司账不能是同一个文件")
	}
	parentInfo, err := os.Stat(parentPath)
	if err != nil {
		return nil, err
	}
	subInfo, err := os.Stat(subPath)
	if err != nil {
		return nil, err
	}
	if os.SameFile(parentInfo, subInfo) {
		return nil, fmt.Errorf("母公司账与子公司账不能是同一个文件")
	}
	if samePath(parentPath, outputDir) || samePath(subPath, outputDir) {
		return nil, fmt.Errorf("产出目录不能与输入文件相同")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	parent, err := readLedger(ctx, parentPath)
	if err != nil {
		return nil, fmt.Errorf("母公司账：%w", err)
	}
	sub, err := readLedger(ctx, subPath)
	if err != nil {
		return nil, fmt.Errorf("子公司账：%w", err)
	}
	result, diffs, err := crossCheck(parent, sub)
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	outputs, err := writeOutputs(ctx, outputDir, diffs, result)
	if err != nil {
		return nil, err
	}
	result.Outputs = outputs
	return result, nil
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
		info:  InputInfo{Path: path, Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])},
		byRef: make(map[string][]entry),
	}
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(data), "\ufeff")))
	header, err := reader.Read()
	if err != nil {
		if err == io.EOF {
			return nil, fmt.Errorf("文件为空")
		}
		return nil, err
	}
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
		record, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("第 %d 行：%w", rowNumber, err)
		}
		ref := strings.TrimSpace(record[columns["counterparty_ref"]])
		if ref == "" {
			return nil, fmt.Errorf("第 %d 行 counterparty_ref 为空", rowNumber)
		}
		amount, err := parseAmount(record[columns["amount"]])
		if err != nil {
			return nil, fmt.Errorf("第 %d 行 amount：%w", rowNumber, err)
		}
		out.byRef[ref] = append(out.byRef[ref], entry{Ref: ref, Amount: amount, RowNumber: rowNumber})
		out.info.Rows++
	}
	if out.info.Rows == 0 {
		return nil, fmt.Errorf("文件只有表头，没有数据行")
	}
	return out, nil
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

// crossCheck matches records by counterparty_ref and checks for a zero sum only
// when exactly one record exists on each side. Duplicate references remain
// unmatched: summing them would impose a balancing assumption the design forbids.
func crossCheck(parent, sub *ledger) (*Result, []CrossDiff, error) {
	result := &Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs:        Inputs{Parent: parent.info, Subsidiary: sub.info},
		MatchingNote: "只在母公司与子公司各恰好一条同编号记录时才核对金额之和是否为零；" +
			"任一边同编号出现多条时标记为重复，不猜测配对关系、不加总后再判断",
	}
	refs := make(map[string]struct{}, len(parent.byRef)+len(sub.byRef))
	for ref := range parent.byRef {
		refs[ref] = struct{}{}
	}
	for ref := range sub.byRef {
		refs[ref] = struct{}{}
	}
	ordered := make([]string, 0, len(refs))
	for ref := range refs {
		ordered = append(ordered, ref)
	}
	sort.Strings(ordered)

	differences := make([]CrossDiff, 0)
	for _, ref := range ordered {
		prows := parent.byRef[ref]
		srows := sub.byRef[ref]
		status := ""
		switch {
		case len(prows) > 1:
			status = "duplicate_in_parent"
			result.Counts.DuplicateInParent++
		case len(srows) > 1:
			status = "duplicate_in_subsidiary"
			result.Counts.DuplicateInSubsidiary++
		case len(prows) == 0:
			status = "only_in_subsidiary"
			result.Counts.OnlyInSubsidiary++
		case len(srows) == 0:
			status = "only_in_parent"
			result.Counts.OnlyInParent++
		default:
			net := prows[0].Amount + srows[0].Amount
			if net == 0 {
				result.Counts.Matched++
				continue
			}
			status = "mismatch"
			result.Counts.Mismatch++
		}
		diff := CrossDiff{CounterpartyRef: ref, Status: status}
		if len(prows) > 0 {
			diff.ParentAmount, diff.ParentRow = formatAmount(prows[0].Amount), prows[0].RowNumber
		}
		if len(srows) > 0 {
			diff.SubsidiaryAmount, diff.SubsidiaryRow = formatAmount(srows[0].Amount), srows[0].RowNumber
		}
		if len(prows) == 1 && len(srows) == 1 {
			diff.NetAmount = formatAmount(prows[0].Amount + srows[0].Amount)
		}
		differences = append(differences, diff)
	}
	preview := differences
	if len(preview) > previewLimit {
		preview = preview[:previewLimit]
		result.PreviewTruncated = true
	}
	if preview == nil {
		preview = []CrossDiff{}
	}
	result.Differences = preview
	return result, differences, nil
}

func writeOutputs(ctx context.Context, outputDir string, diffs []CrossDiff, result *Result) (Outputs, error) {
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return Outputs{}, err
	}
	stamp := time.Now().Format("20060102-150405")
	csvFile, err := os.CreateTemp(outputDir, "crosscheck-"+stamp+"-*.csv")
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
	_ = writer.Write([]string{"counterparty_ref", "status", "parent_amount", "subsidiary_amount", "net_amount", "parent_row", "subsidiary_row"})
	for _, d := range diffs {
		_ = writer.Write([]string{
			csvCell(d.CounterpartyRef), d.Status, d.ParentAmount, d.SubsidiaryAmount, d.NetAmount,
			fmt.Sprint(d.ParentRow), fmt.Sprint(d.SubsidiaryRow),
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
	jsonFile, err := os.CreateTemp(outputDir, "crosscheck-"+stamp+"-*.json")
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
