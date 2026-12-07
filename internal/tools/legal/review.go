package legal

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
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
	maxInputBytes = 32 << 20
	previewLimit  = 200
)

// Only the literal clause-number form matched by clauseHeaderPattern is
// recognized. Do not normalize number spellings or infer semantic equivalence.
var clauseHeaderPattern = regexp.MustCompile(`^第[〇零一二三四五六七八九十百千万亿\d]+条`)

type Tools struct {
	roots []string
}

func New(roots ...string) *Tools {
	return &Tools{roots: append([]string(nil), roots...)}
}

func (t *Tools) Register(reg *registry.Registry) {
	reg.MustRegister(&reviewTool{tools: t})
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

type reviewTool struct {
	tools *Tools
}

func (t *reviewTool) Name() string { return "legal.review_contract" }
func (t *reviewTool) Description() string {
	return "本地核对两份文本文件的条款编号（仅识别「第X条」格式的中文编号标题；" +
		"不做数字进制归一化、不做语义相似度匹配）：逐条判断条款编号是否同时存在于来文合同与本所标准条款、" +
		"正文是否逐字相同；输出差异 CSV 与统计 JSON；不会修改源文件；不对差异原因做任何推测"
}
func (t *reviewTool) Permission() types.Permission { return types.PermissionUserApproved }
func (t *reviewTool) Schema() map[string]any {
	return toolutil.Schema(
		"核对来文合同与本所标准条款（纯文本/Markdown，条款标题须为「第X条」格式）",
		[]string{"incoming_text", "playbook_text", "output_dir"},
		map[string]any{
			"incoming_text": toolutil.SchemaProp("来文合同文本路径（工作区内）", "string"),
			"playbook_text": toolutil.SchemaProp("本所标准条款文本路径（工作区内）", "string"),
			"output_dir":    toolutil.SchemaProp("产出目录路径（工作区内，不存在时创建）", "string"),
		})
}

func (t *reviewTool) Paths(ctx context.Context, args map[string]any) []string {
	paths := make([]string, 0, 3)
	for _, key := range []string{"incoming_text", "playbook_text", "output_dir"} {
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
	Path    string `json:"path"`
	Bytes   int64  `json:"bytes"`
	SHA256  string `json:"sha256"`
	Clauses int    `json:"clauses"`
}

type Counts struct {
	MatchedIdentical    int `json:"matched_identical"`
	MatchedDiffers      int `json:"matched_differs"`
	MissingInIncoming   int `json:"missing_in_incoming"`
	AddedInIncoming     int `json:"added_in_incoming"`
	DuplicateInIncoming int `json:"duplicate_in_incoming"`
	DuplicateInPlaybook int `json:"duplicate_in_playbook"`
}

type ClauseDiff struct {
	Number        string `json:"number"`
	Status        string `json:"status"`
	IncomingTitle string `json:"incoming_title,omitempty"`
	PlaybookTitle string `json:"playbook_title,omitempty"`
	IncomingRow   int    `json:"incoming_row,omitempty"`
	PlaybookRow   int    `json:"playbook_row,omitempty"`
}

type Inputs struct {
	Incoming InputInfo `json:"incoming"`
	Playbook InputInfo `json:"playbook"`
}

type Outputs struct {
	CSVPath  string `json:"csv_path"`
	JSONPath string `json:"json_path"`
}

type Result struct {
	SchemaVersion    int          `json:"schema_version"`
	Status           string       `json:"status"`
	Inputs           Inputs       `json:"inputs"`
	Outputs          Outputs      `json:"outputs"`
	Counts           Counts       `json:"counts"`
	Differences      []ClauseDiff `json:"differences_preview"`
	PreviewTruncated bool         `json:"preview_truncated"`
	// MatchingNote states the matcher's limits rather than leaving callers to infer them.
	MatchingNote string `json:"matching_note"`
	// EscalationLevel derives its three levels from counts alone. Concession
	// wording requires substantive human or model judgment about clause content.
	EscalationLevel string `json:"escalation_level"`
	EscalationNote  string `json:"escalation_note"`
}

type rawClause struct {
	Number string
	Title  string
	Row    int
	Body   string
	Text   string
}

type clauseSet struct {
	info     InputInfo
	byNumber map[string][]rawClause
}

func (t *reviewTool) Execute(ctx context.Context, args map[string]any) (any, error) {
	incomingPath, err := t.tools.requirePath(ctx, args, "incoming_text")
	if err != nil {
		return nil, err
	}
	playbookPath, err := t.tools.requirePath(ctx, args, "playbook_text")
	if err != nil {
		return nil, err
	}
	outputDir, err := t.tools.requirePath(ctx, args, "output_dir")
	if err != nil {
		return nil, err
	}
	if samePath(incomingPath, playbookPath) {
		return nil, fmt.Errorf("来文合同与本所标准条款不能是同一个文件")
	}
	incomingInfo, err := os.Stat(incomingPath)
	if err != nil {
		return nil, err
	}
	playbookInfo, err := os.Stat(playbookPath)
	if err != nil {
		return nil, err
	}
	if os.SameFile(incomingInfo, playbookInfo) {
		return nil, fmt.Errorf("来文合同与本所标准条款不能是同一个文件")
	}
	if samePath(incomingPath, outputDir) || samePath(playbookPath, outputDir) {
		return nil, fmt.Errorf("产出目录不能与输入文件相同")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	incoming, err := readClauses(ctx, incomingPath)
	if err != nil {
		return nil, fmt.Errorf("来文合同：%w", err)
	}
	playbook, err := readClauses(ctx, playbookPath)
	if err != nil {
		return nil, fmt.Errorf("本所标准条款：%w", err)
	}
	result, diffs, err := compareClauses(incoming, playbook)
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

func readClauses(ctx context.Context, path string) (*clauseSet, error) {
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
	out := &clauseSet{
		info:     InputInfo{Path: path, Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])},
		byNumber: make(map[string][]rawClause),
	}
	text := strings.TrimPrefix(string(data), "\ufeff")
	lines := strings.Split(text, "\n")

	var current *rawClause
	var bodyLines []string
	flush := func() {
		if current == nil {
			return
		}
		current.Body = strings.TrimSpace(strings.Join(bodyLines, "\n"))
		// Include the title line in comparisons: differences such as payment
		// amounts may appear there while Body is empty on both sides.
		current.Text = strings.TrimSpace(strings.TrimSpace(current.Title) + "\n" + current.Body)
		out.byNumber[current.Number] = append(out.byNumber[current.Number], *current)
	}
	for i, line := range lines {
		rowNumber := i + 1
		trimmedLeft := strings.TrimLeft(line, " \t\u3000")
		if m := clauseHeaderPattern.FindString(trimmedLeft); m != "" {
			flush()
			title := strings.TrimSpace(strings.TrimPrefix(trimmedLeft, m))
			title = strings.TrimLeft(title, "：: 　")
			current = &rawClause{Number: m, Title: title, Row: rowNumber}
			bodyLines = nil
			continue
		}
		if current != nil {
			bodyLines = append(bodyLines, line)
		}
		// Content before the first clause belongs to no clause body.
		if err := ctx.Err(); err != nil {
			return nil, err
		}
	}
	flush()

	if len(out.byNumber) == 0 {
		return nil, fmt.Errorf("未识别到任何「第X条」格式的条款标题，本工具目前只支持这种编号格式")
	}
	for _, rows := range out.byNumber {
		out.info.Clauses += len(rows)
	}
	return out, nil
}

func compareClauses(incoming, playbook *clauseSet) (*Result, []ClauseDiff, error) {
	result := &Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs:        Inputs{Incoming: incoming.info, Playbook: playbook.info},
		MatchingNote: "仅按「第X条」原始写法逐字匹配编号，不同数字进制或书写方式视为不同编号；" +
			"条款正文按逐字比较，不判断文字差异的实质含义",
	}
	numbers := make(map[string]struct{}, len(incoming.byNumber)+len(playbook.byNumber))
	for n := range incoming.byNumber {
		numbers[n] = struct{}{}
	}
	for n := range playbook.byNumber {
		numbers[n] = struct{}{}
	}
	ordered := make([]string, 0, len(numbers))
	for n := range numbers {
		ordered = append(ordered, n)
	}
	sort.Strings(ordered)

	differences := make([]ClauseDiff, 0)
	for _, number := range ordered {
		incRows := incoming.byNumber[number]
		pbRows := playbook.byNumber[number]
		status := ""
		switch {
		case len(incRows) > 1:
			status = "duplicate_in_incoming"
			result.Counts.DuplicateInIncoming++
		case len(pbRows) > 1:
			status = "duplicate_in_playbook"
			result.Counts.DuplicateInPlaybook++
		case len(incRows) == 0:
			status = "missing_in_incoming"
			result.Counts.MissingInIncoming++
		case len(pbRows) == 0:
			status = "added_in_incoming"
			result.Counts.AddedInIncoming++
		// Compare title plus body so differences on the title line cannot match.
		case incRows[0].Text == pbRows[0].Text:
			result.Counts.MatchedIdentical++
			continue
		default:
			status = "matched_differs"
			result.Counts.MatchedDiffers++
		}
		diff := ClauseDiff{Number: number, Status: status}
		if len(incRows) > 0 {
			diff.IncomingTitle, diff.IncomingRow = incRows[0].Title, incRows[0].Row
		}
		if len(pbRows) > 0 {
			diff.PlaybookTitle, diff.PlaybookRow = pbRows[0].Title, pbRows[0].Row
		}
		differences = append(differences, diff)
	}
	preview := differences
	if len(preview) > previewLimit {
		preview = preview[:previewLimit]
		result.PreviewTruncated = true
	}
	if preview == nil {
		preview = []ClauseDiff{}
	}
	result.Differences = preview
	result.EscalationLevel, result.EscalationNote = escalationFor(result.Counts)
	return result, differences, nil
}

// escalationFor derives routing levels from counts without interpreting content:
//   - Red: missing, modified, or duplicate standard clauses require partner approval.
//   - Yellow: only incoming additions require review of their acceptability.
//   - Green: identical clauses on both sides need no manual intervention.
func escalationFor(c Counts) (level, note string) {
	redTotal := c.MatchedDiffers + c.MissingInIncoming + c.DuplicateInIncoming + c.DuplicateInPlaybook
	switch {
	case redTotal > 0:
		return "escalate_partner", "存在条款缺失、文字改动或编号重复，强制升级到合伙人审批，不能由本人自行放行"
	case c.AddedInIncoming > 0:
		return "self_review", "来文新增了标准条款之外的内容，需本人复核确认是否可接受，不自动批准"
	default:
		return "auto_approve", "双边条款逐字一致，可自动批准"
	}
}

func writeOutputs(ctx context.Context, outputDir string, diffs []ClauseDiff, result *Result) (Outputs, error) {
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return Outputs{}, err
	}
	stamp := time.Now().Format("20060102-150405")
	csvFile, err := os.CreateTemp(outputDir, "legal-review-"+stamp+"-*.csv")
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
	_ = writer.Write([]string{"number", "status", "incoming_title", "playbook_title", "incoming_row", "playbook_row"})
	for _, d := range diffs {
		// Untrusted titles may look like spreadsheet formulas; escape them like Number.
		_ = writer.Write([]string{
			csvCell(d.Number), d.Status, csvCell(d.IncomingTitle), csvCell(d.PlaybookTitle),
			fmt.Sprint(d.IncomingRow), fmt.Sprint(d.PlaybookRow),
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
	jsonFile, err := os.CreateTemp(outputDir, "legal-review-"+stamp+"-*.json")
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
