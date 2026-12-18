package accounting

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"gleam/internal/harness/registry"
	"gleam/internal/tools/ledgercsv"
	"gleam/internal/tools/toolutil"
	"gleam/pkg/types"
)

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

type InputInfo = ledgercsv.InputInfo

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

type Outputs = ledgercsv.Outputs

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
	if err := writeOutputs(ctx, outputDir, diffs, result); err != nil {
		return nil, err
	}
	return result, nil
}

func samePath(a, b string) bool {
	return strings.EqualFold(filepath.Clean(a), filepath.Clean(b))
}

func readLedger(ctx context.Context, path string) (*ledger, error) {
	data, info, err := ledgercsv.ReadSource(path)
	if err != nil {
		return nil, err
	}
	reader, err := ledgercsv.Reader(data)
	if err != nil {
		return nil, err
	}
	out := &ledger{info: info, byRef: make(map[string][]entry)}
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
		amount, err := ledgercsv.ParseAmount(record[columns["amount"]])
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
			diff.ParentAmount, diff.ParentRow = ledgercsv.FormatAmount(prows[0].Amount), prows[0].RowNumber
		}
		if len(srows) > 0 {
			diff.SubsidiaryAmount, diff.SubsidiaryRow = ledgercsv.FormatAmount(srows[0].Amount), srows[0].RowNumber
		}
		if len(prows) == 1 && len(srows) == 1 {
			diff.NetAmount = ledgercsv.FormatAmount(prows[0].Amount + srows[0].Amount)
		}
		differences = append(differences, diff)
	}
	result.Differences = differences
	if len(differences) > ledgercsv.PreviewLimit {
		result.Differences = slices.Clone(differences[:ledgercsv.PreviewLimit])
		result.PreviewTruncated = true
	}
	return result, differences, nil
}

func writeOutputs(ctx context.Context, outputDir string, diffs []CrossDiff, result *Result) error {
	header := []string{"counterparty_ref", "status", "parent_amount", "subsidiary_amount", "net_amount", "parent_row", "subsidiary_row"}
	return result.Outputs.Write(ctx, outputDir, "crosscheck", result, header, len(diffs), func(i int) []string {
		d := diffs[i]
		return []string{
			ledgercsv.Cell(d.CounterpartyRef), d.Status, d.ParentAmount, d.SubsidiaryAmount, d.NetAmount,
			fmt.Sprint(d.ParentRow), fmt.Sprint(d.SubsidiaryRow),
		}
	})
}
