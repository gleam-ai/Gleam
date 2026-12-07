package webui

import (
	"bufio"
	"crypto/rand"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"gleam/internal/tools/accounting"
	"gleam/internal/tools/finance"
	"gleam/internal/tools/toolutil"
)

const (
	financeRunsMax        = 64
	financePageDefault    = 20
	financePageMax        = 100
	financeSourceMaxBytes = 64 << 20
)

var financeRunIDPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)

// financeRun is one successful run held in server memory. It stores paths,
// digests and counts only - never difference bodies, source rows or full
// reports - and it does not survive a restart.
type financeRun struct {
	ID               string
	Kind             string
	CreatedAt        time.Time
	Roots            []string
	Inputs           []financeRunInput
	CSVPath          string
	JSONPath         string
	Summary          any
	DifferencesTotal int
}

type financeRunInput struct {
	Side   string
	Path   string
	SHA256 string
	Rows   int
}

type financeRunStore struct {
	mu   sync.Mutex
	runs map[string]*financeRun
}

func newFinanceRunStore() *financeRunStore {
	return &financeRunStore{runs: map[string]*financeRun{}}
}

func (st *financeRunStore) add(run *financeRun) {
	if st == nil || run == nil {
		return
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	for len(st.runs) >= financeRunsMax {
		oldestID := ""
		var oldest time.Time
		for id, candidate := range st.runs {
			if oldestID == "" || candidate.CreatedAt.Before(oldest) {
				oldestID, oldest = id, candidate.CreatedAt
			}
		}
		delete(st.runs, oldestID)
	}
	st.runs[run.ID] = run
}

func (st *financeRunStore) get(id string) *financeRun {
	if st == nil || !financeRunIDPattern.MatchString(id) {
		return nil
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.runs[id]
}

// registerFinanceRun records only successful reconcile/cross-check results and
// returns a run ID. Results whose paths fall outside the current workspace roots
// are not registered, so the runs API cannot be used to bypass the sandbox.
func (s *Server) registerFinanceRun(out any) string {
	if s.financeRuns == nil {
		return ""
	}
	run := s.buildFinanceRun(out)
	if run == nil {
		return ""
	}
	run.ID = newFinanceRunID()
	if run.ID == "" {
		return ""
	}
	s.financeRuns.add(run)
	return run.ID
}

func (s *Server) buildFinanceRun(out any) *financeRun {
	roots := s.financeRunRoots()
	if len(roots) == 0 {
		return nil
	}
	switch v := out.(type) {
	case *finance.Result:
		if v == nil {
			return nil
		}
		inputs := []financeRunInput{
			{Side: "left", Path: v.Inputs.Left.Path, SHA256: v.Inputs.Left.SHA256, Rows: v.Inputs.Left.Rows},
			{Side: "right", Path: v.Inputs.Right.Path, SHA256: v.Inputs.Right.SHA256, Rows: v.Inputs.Right.Rows},
		}
		if !financeRunPathsAllowed(roots, inputs, v.Outputs.CSVPath, v.Outputs.JSONPath) {
			return nil
		}
		counts := v.Counts
		return &financeRun{
			Kind:      "reconcile",
			CreatedAt: time.Now(),
			Roots:     roots,
			Inputs:    inputs,
			CSVPath:   v.Outputs.CSVPath,
			JSONPath:  v.Outputs.JSONPath,
			Summary: reconcileRunSummary{
				SchemaVersion: v.SchemaVersion,
				Status:        v.Status,
				Inputs:        v.Inputs,
				Outputs:       v.Outputs,
				Counts:        v.Counts,
				Totals:        v.Totals,
			},
			DifferencesTotal: counts.AmountMismatch + counts.DateMismatch + counts.OnlyInLeft +
				counts.OnlyInRight + counts.DuplicateID,
		}
	case *accounting.Result:
		if v == nil {
			return nil
		}
		inputs := []financeRunInput{
			{Side: "parent", Path: v.Inputs.Parent.Path, SHA256: v.Inputs.Parent.SHA256, Rows: v.Inputs.Parent.Rows},
			{Side: "subsidiary", Path: v.Inputs.Subsidiary.Path, SHA256: v.Inputs.Subsidiary.SHA256, Rows: v.Inputs.Subsidiary.Rows},
		}
		if !financeRunPathsAllowed(roots, inputs, v.Outputs.CSVPath, v.Outputs.JSONPath) {
			return nil
		}
		counts := v.Counts
		return &financeRun{
			Kind:      "crosscheck",
			CreatedAt: time.Now(),
			Roots:     roots,
			Inputs:    inputs,
			CSVPath:   v.Outputs.CSVPath,
			JSONPath:  v.Outputs.JSONPath,
			Summary: crossCheckRunSummary{
				SchemaVersion: v.SchemaVersion,
				Status:        v.Status,
				Inputs:        v.Inputs,
				Outputs:       v.Outputs,
				Counts:        v.Counts,
				MatchingNote:  v.MatchingNote,
			},
			DifferencesTotal: counts.Mismatch + counts.OnlyInParent + counts.OnlyInSubsidiary +
				counts.DuplicateInParent + counts.DuplicateInSubsidiary,
		}
	}
	return nil
}

func (s *Server) financeRunRoots() []string {
	if s.Agent == nil {
		return nil
	}
	if s.Agent.FileTools != nil {
		if roots := s.Agent.FileTools.Roots(); len(roots) > 0 {
			return append([]string(nil), roots...)
		}
	}
	if ws := strings.TrimSpace(s.Agent.Config().Workspace); ws != "" {
		return []string{ws}
	}
	return nil
}

type reconcileRunSummary struct {
	SchemaVersion int             `json:"schema_version"`
	Status        string          `json:"status"`
	Inputs        finance.Inputs  `json:"inputs"`
	Outputs       finance.Outputs `json:"outputs"`
	Counts        finance.Counts  `json:"counts"`
	Totals        finance.Totals  `json:"totals"`
}

type crossCheckRunSummary struct {
	SchemaVersion int                `json:"schema_version"`
	Status        string             `json:"status"`
	Inputs        accounting.Inputs  `json:"inputs"`
	Outputs       accounting.Outputs `json:"outputs"`
	Counts        accounting.Counts  `json:"counts"`
	MatchingNote  string             `json:"matching_note"`
}

func financeRunPathsAllowed(roots []string, inputs []financeRunInput, outputs ...string) bool {
	for _, in := range inputs {
		if in.Path == "" {
			return false
		}
		if _, err := toolutil.ResolveInRoots(in.Path, roots); err != nil {
			return false
		}
	}
	for _, path := range outputs {
		if path == "" {
			return false
		}
		if _, err := toolutil.ResolveInRoots(path, roots); err != nil {
			return false
		}
	}
	return true
}

func newFinanceRunID() string {
	var buf [16]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return ""
	}
	return hex.EncodeToString(buf[:])
}

func (s *Server) handleFinanceRunGet(w http.ResponseWriter, r *http.Request) {
	run := s.financeRuns.get(r.PathValue("run_id"))
	if run == nil {
		writeErr(w, 404, "运行不存在")
		return
	}
	writeJSON(w, 200, map[string]any{
		"id":                run.ID,
		"kind":              run.Kind,
		"created_at":        run.CreatedAt,
		"differences_total": run.DifferencesTotal,
		"summary":           run.Summary,
	})
}

type financeDifferencePage struct {
	RunID         string              `json:"run_id"`
	Columns       []string            `json:"columns"`
	Total         int                 `json:"total"`
	FilteredTotal int                 `json:"filtered_total"`
	Page          int                 `json:"page"`
	PageSize      int                 `json:"page_size"`
	Items         []map[string]string `json:"items"`
}

func (s *Server) handleFinanceRunDifferences(w http.ResponseWriter, r *http.Request) {
	run := s.financeRuns.get(r.PathValue("run_id"))
	if run == nil {
		writeErr(w, 404, "运行不存在")
		return
	}
	page, err := parsePageNumber(r.URL.Query().Get("page"), 1)
	if err != nil {
		writeErr(w, 400, "%v", err)
		return
	}
	pageSize, err := parsePageNumber(r.URL.Query().Get("page_size"), financePageDefault)
	if err != nil || pageSize > financePageMax {
		writeErr(w, 400, "page_size 必须在 1 到 %d 之间", financePageMax)
		return
	}
	// Reject offsets that would overflow int64. Without this check a huge page
	// wraps to a small positive start and silently pages into unrelated rows.
	if int64(page-1) > (math.MaxInt64-int64(pageSize))/int64(pageSize) {
		writeErr(w, 400, "page 超出可处理范围")
		return
	}
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	query := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))

	if _, err := toolutil.ResolveInRoots(run.CSVPath, run.Roots); err != nil {
		writeErr(w, 403, "差异文件不在允许的工作区范围")
		return
	}
	file, err := os.Open(run.CSVPath)
	if err != nil {
		writeErr(w, 404, "差异文件不存在")
		return
	}
	defer file.Close()

	reader := csv.NewReader(bufio.NewReaderSize(file, 64<<10))
	header, err := reader.Read()
	if err != nil {
		writeErr(w, 500, "差异文件为空或无法解析")
		return
	}
	pageOut := financeDifferencePage{
		RunID: run.ID, Columns: header, Page: page, PageSize: pageSize,
		Items: []map[string]string{},
	}
	start := int64(page-1) * int64(pageSize)
	end := start + int64(pageSize)
	var filtered int64
	for {
		record, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			writeErr(w, 500, "差异文件第 %d 行无法解析", pageOut.Total+2)
			return
		}
		pageOut.Total++
		if status != "" && cellAt(record, 1) != status {
			continue
		}
		if query != "" && !strings.Contains(strings.ToLower(cellAt(record, 0)), query) {
			continue
		}
		if filtered >= start && filtered < end {
			item := make(map[string]string, len(header))
			for i, name := range header {
				item[name] = cellAt(record, i)
			}
			pageOut.Items = append(pageOut.Items, item)
		}
		filtered++
	}
	pageOut.FilteredTotal = int(filtered)
	writeJSON(w, 200, pageOut)
}

func cellAt(record []string, i int) string {
	if i < 0 || i >= len(record) {
		return ""
	}
	return record[i]
}

func parsePageNumber(raw string, fallback int) (int, error) {
	if strings.TrimSpace(raw) == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 {
		return 0, fmt.Errorf("页码参数必须是正整数")
	}
	return value, nil
}

func (s *Server) handleFinanceRunSource(w http.ResponseWriter, r *http.Request) {
	run := s.financeRuns.get(r.PathValue("run_id"))
	if run == nil {
		writeErr(w, 404, "运行不存在")
		return
	}
	side := strings.TrimSpace(r.URL.Query().Get("side"))
	input, ok := run.input(side)
	if !ok {
		writeErr(w, 400, "side 必须是 %s", run.sideList())
		return
	}
	row, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("row")))
	if err != nil || row < 2 {
		writeErr(w, 400, "row 必须是大于等于 2 的正整数")
		return
	}
	info, err := os.Stat(input.Path)
	if err != nil || !info.Mode().IsRegular() {
		writeErr(w, 404, "源文件不存在或不可读")
		return
	}
	if info.Size() > financeSourceMaxBytes {
		writeErr(w, 413, "源文件超过 %d MiB 上限", financeSourceMaxBytes>>20)
		return
	}
	if _, err := toolutil.ResolveInRoots(input.Path, run.Roots); err != nil {
		writeErr(w, 403, "源文件不在允许的工作区范围")
		return
	}
	sum, err := fileSHA256(input.Path)
	if err != nil {
		writeErr(w, 500, "无法校验源文件")
		return
	}
	if !strings.EqualFold(sum, input.SHA256) {
		writeJSON(w, 409, map[string]any{
			"error": "源文件 SHA-256 已变化，拒绝返回可能错位的记录",
			"code":  "source_changed",
		})
		return
	}
	header, values, err := readCSVRecord(input.Path, row)
	if err != nil {
		writeErr(w, 404, "%v", err)
		return
	}
	writeJSON(w, 200, map[string]any{
		"run_id": run.ID,
		"side":   side,
		"row":    row,
		"sha256": sum,
		"header": header,
		"values": values,
	})
}

func (run *financeRun) input(side string) (financeRunInput, bool) {
	for _, candidate := range run.Inputs {
		if candidate.Side == side {
			return candidate, true
		}
	}
	return financeRunInput{}, false
}

func (run *financeRun) sideList() string {
	sides := make([]string, 0, len(run.Inputs))
	for _, input := range run.Inputs {
		sides = append(sides, input.Side)
	}
	sort.Strings(sides)
	return strings.Join(sides, "、")
}

func fileSHA256(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func readCSVRecord(path string, row int) (header, values []string, err error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	defer file.Close()
	reader := csv.NewReader(bufio.NewReaderSize(file, 64<<10))
	header, err = reader.Read()
	if err != nil {
		return nil, nil, fmt.Errorf("源文件为空或无法解析")
	}
	for number := 2; ; number++ {
		record, err := reader.Read()
		if err == io.EOF {
			return nil, nil, fmt.Errorf("第 %d 行不存在", row)
		}
		if err != nil {
			return nil, nil, fmt.Errorf("源文件第 %d 行无法解析", number)
		}
		if number == row {
			return header, record, nil
		}
	}
}

func (s *Server) handleFinanceRunDownload(w http.ResponseWriter, r *http.Request) {
	run := s.financeRuns.get(r.PathValue("run_id"))
	if run == nil {
		writeErr(w, 404, "运行不存在")
		return
	}
	kind := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("kind")))
	var path, contentType string
	switch kind {
	case "csv":
		path, contentType = run.CSVPath, "text/csv; charset=utf-8"
	case "json":
		path, contentType = run.JSONPath, "application/json; charset=utf-8"
	default:
		writeErr(w, 400, "kind 必须是 csv 或 json")
		return
	}
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		writeErr(w, 404, "产物文件不存在或不可读")
		return
	}
	if _, err := toolutil.ResolveInRoots(path, run.Roots); err != nil {
		writeErr(w, 403, "产物文件不在允许的工作区范围")
		return
	}
	file, err := os.Open(path)
	if err != nil {
		writeErr(w, 404, "产物文件不存在或不可读")
		return
	}
	defer file.Close()
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", downloadDisposition(filepath.Base(path)))
	http.ServeContent(w, r, filepath.Base(path), info.ModTime(), file)
}

func downloadDisposition(name string) string {
	ext := strings.ToLower(filepath.Ext(name))
	if ext != ".csv" && ext != ".json" {
		ext = ""
	}
	return fmt.Sprintf(`attachment; filename=%q; filename*=UTF-8''%s`,
		"finance-report"+ext, url.PathEscape(name))
}
