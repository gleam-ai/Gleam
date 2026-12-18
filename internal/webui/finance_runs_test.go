package webui

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"gleam/internal/tools/accounting"
	"gleam/internal/tools/finance"
	"gleam/pkg/types"
)

type stubResultTool struct {
	name   string
	result any
	next   func() any
}

func (t *stubResultTool) Name() string        { return t.name }
func (t *stubResultTool) Description() string { return "test stub" }
func (t *stubResultTool) Schema() map[string]any {
	return map[string]any{"type": "object", "properties": map[string]any{}}
}
func (t *stubResultTool) Permission() types.Permission { return types.PermissionReadOnly }
func (t *stubResultTool) Execute(context.Context, map[string]any) (any, error) {
	if t.next != nil {
		return t.next(), nil
	}
	return t.result, nil
}

func writeRunFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func shaOf(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:])
}

func (f *fixture) registerStubRun(t *testing.T, tool *stubResultTool) string {
	t.Helper()
	f.agent.Reg.Replace(tool)
	out := f.call(http.MethodPost, "/api/tools/call", map[string]any{"name": tool.Name(), "args": map[string]any{}})
	runID, _ := out["finance_run_id"].(string)
	if runID == "" {
		t.Fatalf("工具调用未返回 finance_run_id：%v", out)
	}
	return runID
}

func (f *fixture) getRaw(t *testing.T, path string) (int, http.Header, []byte) {
	t.Helper()
	resp, err := http.Get(f.ts.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp.StatusCode, resp.Header, body
}

type differencePageResponse struct {
	RunID         string              `json:"run_id"`
	Columns       []string            `json:"columns"`
	Total         int                 `json:"total"`
	FilteredTotal int                 `json:"filtered_total"`
	Page          int                 `json:"page"`
	PageSize      int                 `json:"page_size"`
	Items         []map[string]string `json:"items"`
}

type sourceResponse struct {
	RunID  string   `json:"run_id"`
	Side   string   `json:"side"`
	Row    int      `json:"row"`
	Header []string `json:"header"`
	Values []string `json:"values"`
}

func readDifferencePage(t *testing.T, f *fixture, path string) differencePageResponse {
	t.Helper()
	status, _, body := f.getRaw(t, path)
	if status != http.StatusOK {
		t.Fatalf("GET %s -> %d: %s", path, status, body)
	}
	var page differencePageResponse
	if err := json.Unmarshal(body, &page); err != nil {
		t.Fatal(err)
	}
	return page
}

func TestFinanceRunRegistryPaginationAndDownload(t *testing.T) {
	f := newFixture(t, nil)
	left := "transaction_id,date,amount\nA,2026-01-01,10.00\nB,2026-01-02,20.00\n"
	right := "transaction_id,date,amount\nA,2026-01-01,10.00\nB,2026-01-02,25.00\n"
	writeRunFile(t, filepath.Join(f.ws, "left.csv"), left)
	writeRunFile(t, filepath.Join(f.ws, "right.csv"), right)

	var diffCSV strings.Builder
	diffCSV.WriteString("transaction_id,status,left_date,right_date,left_amount,right_amount,left_row,right_row\n")
	for i := 0; i < 250; i++ {
		status := "amount_mismatch"
		if i%2 == 1 {
			status = "date_mismatch"
		}
		id := fmt.Sprintf("T%04d", i)
		if i == 0 {
			id = "ALPHA-777"
		}
		fmt.Fprintf(&diffCSV, "%s,%s,2026-01-01,2026-01-02,1.00,2.00,%d,%d\n", id, status, i+2, i+2)
	}
	csvPath := filepath.Join(f.ws, "out", "diff.csv")
	jsonPath := filepath.Join(f.ws, "out", "report.json")
	writeRunFile(t, csvPath, diffCSV.String())
	writeRunFile(t, jsonPath, `{"schema_version":1}`)

	result := &finance.Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs: finance.Inputs{
			Left:  finance.InputInfo{Path: filepath.Join(f.ws, "left.csv"), SHA256: shaOf(left), Rows: 2},
			Right: finance.InputInfo{Path: filepath.Join(f.ws, "right.csv"), SHA256: shaOf(right), Rows: 2},
		},
		Outputs: finance.Outputs{CSVPath: csvPath, JSONPath: jsonPath},
		Counts:  finance.Counts{AmountMismatch: 125, DateMismatch: 125},
		Totals: finance.Totals{
			LeftCents: 3000, RightCents: 3500, DifferenceCents: 500,
			DifferenceFormula: "right - left", LeftAmount: "30.00", RightAmount: "35.00", DifferenceAmount: "5.00",
		},
	}
	runID := f.registerStubRun(t, &stubResultTool{name: "finance.reconcile_csv", result: result})

	status, _, body := f.getRaw(t, "/api/finance/runs/"+runID)
	if status != http.StatusOK {
		t.Fatalf("运行摘要 -> %d: %s", status, body)
	}
	var summary struct {
		ID               string         `json:"id"`
		Kind             string         `json:"kind"`
		DifferencesTotal int            `json:"differences_total"`
		Summary          map[string]any `json:"summary"`
	}
	if err := json.Unmarshal(body, &summary); err != nil {
		t.Fatal(err)
	}
	if summary.ID != runID || summary.Kind != "reconcile" || summary.DifferencesTotal != 250 {
		t.Fatalf("运行摘要不正确：%+v", summary)
	}
	if summary.Summary["totals"].(map[string]any)["difference_amount"] != "5.00" {
		t.Fatalf("摘要缺少合计金额：%v", summary.Summary)
	}

	page := readDifferencePage(t, f, "/api/finance/runs/"+runID+"/differences?page=1&page_size=100")
	if page.Total != 250 || page.FilteredTotal != 250 || len(page.Items) != 100 || page.Items[0]["transaction_id"] != "ALPHA-777" {
		t.Fatalf("首页分页不正确：%+v", page)
	}
	last := readDifferencePage(t, f, "/api/finance/runs/"+runID+"/differences?page=3&page_size=100")
	if len(last.Items) != 50 || last.Page != 3 {
		t.Fatalf("末页分页不正确：%+v", last)
	}
	filtered := readDifferencePage(t, f, "/api/finance/runs/"+runID+"/differences?status=date_mismatch&page_size=100")
	if filtered.FilteredTotal != 125 || len(filtered.Items) != 100 {
		t.Fatalf("状态筛选不正确：%+v", filtered)
	}
	searched := readDifferencePage(t, f, "/api/finance/runs/"+runID+"/differences?q=alpha")
	if searched.FilteredTotal != 1 || searched.Items[0]["transaction_id"] != "ALPHA-777" {
		t.Fatalf("编号搜索不正确：%+v", searched)
	}
	if code, _, body := f.getRaw(t, "/api/finance/runs/"+runID+"/differences?page_size=101"); code != http.StatusBadRequest {
		t.Fatalf("超限 page_size -> %d: %s", code, body)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/differences?page=0"); code != http.StatusBadRequest {
		t.Fatalf("非法页码未被拒绝：%d", code)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/differences?page=9223372036854775807"); code != http.StatusBadRequest {
		t.Fatalf("超出范围的页码未被拒绝：%d", code)
	}

	csvBytes, err := os.ReadFile(csvPath)
	if err != nil {
		t.Fatal(err)
	}
	code, headers, body := f.getRaw(t, "/api/finance/runs/"+runID+"/download?kind=csv")
	if code != http.StatusOK || string(body) != string(csvBytes) {
		t.Fatalf("CSV 下载内容不一致：%d", code)
	}
	if headers.Get("X-Content-Type-Options") != "nosniff" || headers.Get("Cache-Control") != "no-store" ||
		!strings.HasPrefix(headers.Get("Content-Type"), "text/csv") ||
		!strings.HasPrefix(headers.Get("Content-Disposition"), "attachment") {
		t.Fatalf("下载响应头不正确：%v", headers)
	}
	jsonBytes, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatal(err)
	}
	code, _, body = f.getRaw(t, "/api/finance/runs/"+runID+"/download?kind=json")
	if code != http.StatusOK || string(body) != string(jsonBytes) {
		t.Fatalf("JSON 下载内容不一致：%d", code)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/download?kind=exe"); code != http.StatusBadRequest {
		t.Fatalf("非法下载类型未被拒绝：%d", code)
	}

	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+strings.Repeat("a", 32)); code != http.StatusNotFound {
		t.Fatalf("伪造运行 ID 未被拒绝：%d", code)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/not-a-run"); code != http.StatusNotFound {
		t.Fatalf("畸形运行 ID 未被拒绝：%d", code)
	}
	if len(f.mock.Calls) != 0 {
		t.Fatalf("财务浏览接口触发了 LLM 调用：%d", len(f.mock.Calls))
	}
}

func TestFinanceRunSourceChecksumAndValidation(t *testing.T) {
	f := newFixture(t, nil)
	left := "\ufeff\"transaction_id\",date,amount\nA,2026-01-01,10.00\nB,2026-01-02,20.00\nC,2026-01-03,30.00\n"
	right := "transaction_id,date,amount\nA,2026-01-01,10.00\n"
	leftPath := filepath.Join(f.ws, "left.csv")
	writeRunFile(t, leftPath, left)
	writeRunFile(t, filepath.Join(f.ws, "right.csv"), right)
	csvPath := filepath.Join(f.ws, "out", "diff.csv")
	jsonPath := filepath.Join(f.ws, "out", "report.json")
	writeRunFile(t, csvPath, "transaction_id,status\nA,amount_mismatch\n")
	writeRunFile(t, jsonPath, "{}")
	result := &finance.Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs: finance.Inputs{
			Left:  finance.InputInfo{Path: leftPath, SHA256: shaOf(left), Rows: 3},
			Right: finance.InputInfo{Path: filepath.Join(f.ws, "right.csv"), SHA256: shaOf(right), Rows: 1},
		},
		Outputs: finance.Outputs{CSVPath: csvPath, JSONPath: jsonPath},
		Counts:  finance.Counts{AmountMismatch: 1},
	}
	runID := f.registerStubRun(t, &stubResultTool{name: "finance.reconcile_csv", result: result})

	status, _, body := f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=left&row=4")
	if status != http.StatusOK {
		t.Fatalf("源行读取 -> %d: %s", status, body)
	}
	var source sourceResponse
	if err := json.Unmarshal(body, &source); err != nil {
		t.Fatal(err)
	}
	if source.RunID != runID || source.Side != "left" || source.Values[0] != "C" || len(source.Header) != 3 || source.Header[0] != "transaction_id" {
		t.Fatalf("源行内容不正确：%+v", source)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=left&row=1"); code != http.StatusBadRequest {
		t.Fatalf("表头行未被拒绝：%d", code)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=middle&row=2"); code != http.StatusBadRequest {
		t.Fatalf("非法侧别未被拒绝：%d", code)
	}
	if code, _, _ := f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=left&row=99"); code != http.StatusNotFound {
		t.Fatalf("不存在行未被拒绝：%d", code)
	}

	writeRunFile(t, leftPath, left+"D,2026-01-04,40.00\n")
	status, _, body = f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=left&row=2")
	if status != http.StatusConflict || !strings.Contains(string(body), "source_changed") {
		t.Fatalf("源文件变化未被拒绝：%d %s", status, body)
	}
}

func TestCrossCheckRunRegistryAndSource(t *testing.T) {
	f := newFixture(t, nil)
	parent := "counterparty_ref,amount\nAR-1,100.00\n"
	sub := "counterparty_ref,amount\nAR-1,-90.00\n"
	parentPath := filepath.Join(f.ws, "parent.csv")
	writeRunFile(t, parentPath, parent)
	writeRunFile(t, filepath.Join(f.ws, "subsidiary.csv"), sub)
	csvPath := filepath.Join(f.ws, "out", "cross.csv")
	jsonPath := filepath.Join(f.ws, "out", "cross.json")
	writeRunFile(t, csvPath, "counterparty_ref,status,net_amount\nAR-1,mismatch,10.00\n")
	writeRunFile(t, jsonPath, "{}")
	result := &accounting.Result{
		SchemaVersion: 1,
		Status:        "ok",
		Inputs: accounting.Inputs{
			Parent:     accounting.InputInfo{Path: parentPath, SHA256: shaOf(parent), Rows: 1},
			Subsidiary: accounting.InputInfo{Path: filepath.Join(f.ws, "subsidiary.csv"), SHA256: shaOf(sub), Rows: 1},
		},
		Outputs:      accounting.Outputs{CSVPath: csvPath, JSONPath: jsonPath},
		Counts:       accounting.Counts{Mismatch: 1},
		MatchingNote: "不自动配平",
	}
	runID := f.registerStubRun(t, &stubResultTool{name: "accounting.cross_ledger_check", result: result})

	status, _, body := f.getRaw(t, "/api/finance/runs/"+runID)
	if status != http.StatusOK {
		t.Fatalf("往来运行摘要 -> %d: %s", status, body)
	}
	var summary struct {
		Kind             string         `json:"kind"`
		DifferencesTotal int            `json:"differences_total"`
		Summary          map[string]any `json:"summary"`
	}
	if err := json.Unmarshal(body, &summary); err != nil {
		t.Fatal(err)
	}
	if summary.Kind != "crosscheck" || summary.DifferencesTotal != 1 || summary.Summary["matching_note"] != "不自动配平" {
		t.Fatalf("往来运行摘要不正确：%+v", summary)
	}
	page := readDifferencePage(t, f, "/api/finance/runs/"+runID+"/differences")
	if page.Total != 1 || page.Items[0]["status"] != "mismatch" {
		t.Fatalf("往来差异分页不正确：%+v", page)
	}
	status, _, body = f.getRaw(t, "/api/finance/runs/"+runID+"/source?side=parent&row=2")
	if status != http.StatusOK || !strings.Contains(string(body), "\"values\":[\"AR-1\",\"100.00\"]") {
		t.Fatalf("往来源行读取不正确：%d %s", status, body)
	}
}

func TestFinanceRunsStayIsolatedUnderConcurrency(t *testing.T) {
	f := newFixture(t, nil)
	build := func(tag string) (string, *finance.Result) {
		left := "transaction_id,date,amount\n" + tag + ",2026-01-01,1.00\n"
		right := "transaction_id,date,amount\n" + tag + ",2026-01-01,1.00\n"
		leftPath := filepath.Join(f.ws, "left-"+tag+".csv")
		rightPath := filepath.Join(f.ws, "right-"+tag+".csv")
		writeRunFile(t, leftPath, left)
		writeRunFile(t, rightPath, right)
		csvPath := filepath.Join(f.ws, "out", "diff-"+tag+".csv")
		jsonPath := filepath.Join(f.ws, "out", "report-"+tag+".json")
		writeRunFile(t, csvPath, "transaction_id,status\nONLY-"+tag+",amount_mismatch\n")
		writeRunFile(t, jsonPath, "{}")
		return csvPath, &finance.Result{
			SchemaVersion: 1,
			Status:        "ok",
			Inputs: finance.Inputs{
				Left:  finance.InputInfo{Path: leftPath, SHA256: shaOf(left), Rows: 1},
				Right: finance.InputInfo{Path: rightPath, SHA256: shaOf(right), Rows: 1},
			},
			Outputs: finance.Outputs{CSVPath: csvPath, JSONPath: jsonPath},
			Counts:  finance.Counts{AmountMismatch: 1},
		}
	}
	_, first := build("one")
	_, second := build("two")
	var counter int64
	stub := &stubResultTool{
		name: "finance.reconcile_csv",
		next: func() any {
			if atomic.AddInt64(&counter, 1) == 1 {
				return first
			}
			return second
		},
	}
	f.agent.Reg.Replace(stub)
	out := f.call(http.MethodPost, "/api/tools/call", map[string]any{"name": stub.Name(), "args": map[string]any{}})
	runOne := out["finance_run_id"].(string)
	out = f.call(http.MethodPost, "/api/tools/call", map[string]any{"name": stub.Name(), "args": map[string]any{}})
	runTwo := out["finance_run_id"].(string)

	var wg sync.WaitGroup
	for _, tc := range []struct{ runID, marker string }{{runOne, "ONLY-one"}, {runTwo, "ONLY-two"}} {
		for i := 0; i < 8; i++ {
			wg.Add(1)
			go func(runID, marker string) {
				defer wg.Done()
				status, _, body := f.getRaw(t, "/api/finance/runs/"+runID+"/differences?page_size=5")
				if status != http.StatusOK {
					t.Errorf("并发分页 %s -> %d", runID, status)
					return
				}
				var page differencePageResponse
				if err := json.Unmarshal(body, &page); err != nil {
					t.Error(err)
					return
				}
				if page.RunID != runID || len(page.Items) != 1 || page.Items[0]["transaction_id"] != marker {
					t.Errorf("运行 %s 串用了其他产物：%+v", runID, page)
				}
			}(tc.runID, tc.marker)
		}
	}
	wg.Wait()
	if len(f.mock.Calls) != 0 {
		t.Fatalf("并发浏览触发了 LLM 调用：%d", len(f.mock.Calls))
	}
}
