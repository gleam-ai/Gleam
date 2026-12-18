package finance

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gleam/internal/tools/ledgercsv"
)

func TestFormatAmountAndDifferenceOverflow(t *testing.T) {
	if got := ledgercsv.FormatAmount(math.MinInt64); got != "-92233720368547758.08" {
		t.Fatalf("MinInt64 金额格式错误：%q", got)
	}
	_, _, err := compare(&ledger{total: math.MinInt64}, &ledger{total: math.MaxInt64})
	if err == nil {
		t.Fatal("差额溢出时应拒绝，而不是静默回绕")
	}
}

func TestReconcileDifferenceAtCentLimits(t *testing.T) {
	const header = "transaction_id,date,amount\n"
	for _, tc := range []struct {
		name, left, right string
		want              int64
		overflow          bool
	}{
		{"max", "-0.01", "233720368547758.06", math.MaxInt64, false},
		{"maxPlusOne", "-0.01", "233720368547758.07", 0, true},
		{"min", "0.01", "-233720368547758.07", math.MinInt64, false},
		{"minMinusOne", "0.01", "-233720368547758.08", 0, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			sign := ""
			if strings.HasPrefix(tc.right, "-") {
				sign = "-"
			}
			var right strings.Builder
			right.WriteString(header)
			for i := range 92 {
				fmt.Fprintf(&right, "A%d,2026-01-01,%s999999999999999.99\n", i, sign)
			}
			fmt.Fprintf(&right, "B,2026-01-01,%s0.92\nC,2026-01-01,%s\n", sign, tc.right)
			tool := &reconcileTool{tools: New(root)}
			out, err := tool.Execute(t.Context(), map[string]any{
				"left_csv":  writeCSV(t, root, "left.csv", header+"A,2026-01-01,"+tc.left+"\n"),
				"right_csv": writeCSV(t, root, "right.csv", right.String()), "output_dir": "out",
			})
			if tc.overflow {
				if err == nil || !strings.Contains(err.Error(), "差额") {
					t.Fatalf("expected difference overflow, got %v", err)
				}
				if _, err := os.Stat(filepath.Join(root, "out")); !os.IsNotExist(err) {
					t.Fatal("overflow produced output")
				}
				return
			}
			if err != nil || out.(*Result).Totals.DifferenceCents != tc.want {
				t.Fatalf("expected %d cents, err=%v", tc.want, err)
			}
		})
	}
}

func TestReconcileInvalidCellsShowLocationWithoutValue(t *testing.T) {
	for _, tc := range []struct{ field, date, amount, value, hint string }{
		{"amount", "2026-01-01", "not-an-amount", "not-an-amount", "小数"},
		{"amount", "2026-01-01", "1122334455667788", "1122334455667788", "范围"},
		{"date", "not-a-date", "2.00", "not-a-date", "YYYY"},
	} {
		t.Run(tc.field, func(t *testing.T) {
			root := t.TempDir()
			const header = "transaction_id,date,amount\n"
			left := writeCSV(t, root, "bank.csv", header+"a,2026-01-01,1.00\n")
			right := writeCSV(t, root, "book.csv", header+"a,2026-01-01,1.00\nb,"+tc.date+","+tc.amount+"\n")
			_, err := (&reconcileTool{tools: New(root)}).Execute(t.Context(), map[string]any{
				"left_csv": left, "right_csv": right, "output_dir": "out",
			})
			if err == nil || strings.Contains(err.Error(), tc.value) {
				t.Fatal("expected a validation error without the raw cell")
			}
			for _, part := range []string{"右侧", "第 3 行", tc.field, tc.hint} {
				if !strings.Contains(err.Error(), part) {
					t.Fatalf("validation error missing %q", part)
				}
			}
			if _, err := os.Stat(filepath.Join(root, "out")); !os.IsNotExist(err) {
				t.Fatal("invalid rows must not create a report")
			}
		})
	}
}

func TestReconcileInvalidUTF8(t *testing.T) {
	root := t.TempDir()
	path := writeCSV(t, root, "invalid.csv", "transaction_id,date,amount\n\xff,2026-01-01,1.00\n")
	if _, err := readLedger(t.Context(), path); err == nil || !strings.Contains(err.Error(), "UTF-8") {
		t.Fatalf("expected encoding error, got %v", err)
	}
}

func writeCSV(t *testing.T, root, name, content string) string {
	t.Helper()
	path := filepath.Join(root, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func execute(t *testing.T, root, left, right string) *Result {
	t.Helper()
	tool := &reconcileTool{tools: New(root)}
	out, err := tool.Execute(context.Background(), map[string]any{
		"left_csv": left, "right_csv": right, "output_dir": "out",
	})
	if err != nil {
		t.Fatal(err)
	}
	result, ok := out.(*Result)
	if !ok {
		t.Fatalf("结果类型为 %T", out)
	}
	return result
}

func TestReconcileDifferenceDirectionIsMachineReadable(t *testing.T) {
	root := t.TempDir()
	left := writeCSV(t, root, "left.csv", "transaction_id,date,amount\nA,2026-01-01,10.00\n")
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026-01-01,12.50\n")
	tool := &reconcileTool{tools: New(root)}
	if !strings.Contains(tool.Description(), "右减左") {
		t.Fatal("工具说明必须明确差额口径为右减左")
	}
	result := execute(t, root, left, right)
	encoded, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	var payload struct {
		Totals map[string]any `json:"totals"`
	}
	if err := json.Unmarshal(encoded, &payload); err != nil {
		t.Fatal(err)
	}
	if got := payload.Totals["difference_formula"]; got != "right - left" {
		t.Fatalf("difference_formula = %v, want right - left", got)
	}
}

func TestReconcileClassifiesDifferencesAndPreservesSources(t *testing.T) {
	root := t.TempDir()
	left := writeCSV(t, root, "left.csv", "transaction_id,date,amount\nA,2026-01-01,10.00\nB,2026-01-02,20.00\nC,2026-01-03,30.00\nD,2026-01-04,40.00\nE,2026-01-05,50.00\nF,2026-01-06,60.00\n")
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026/1/1,10.00\nB,2026-01-02,21.00\nC,2026.1.4,30.00\nE,2026-01-05,50.00\nF,2026-01-06,60.00\nF,2026-01-07,70.00\nG,2026-01-08,80.00\n")
	beforeLeft, _ := os.ReadFile(left)
	beforeRight, _ := os.ReadFile(right)

	result := execute(t, root, left, right)
	if result.Counts != (Counts{Matched: 2, AmountMismatch: 1, DateMismatch: 1, OnlyInLeft: 1, OnlyInRight: 1, DuplicateID: 1}) {
		t.Fatalf("分类不正确：%+v", result.Counts)
	}
	if result.Totals != (Totals{LeftCents: 21000, RightCents: 32100, DifferenceCents: 11100, DifferenceFormula: "right - left", LeftAmount: "210.00", RightAmount: "321.00", DifferenceAmount: "111.00"}) {
		t.Fatalf("合计不正确：%+v", result.Totals)
	}
	if result.Inputs.Left.Rows != 6 || result.Inputs.Right.Rows != 7 || len(result.Inputs.Left.SHA256) != 64 {
		t.Fatalf("输入溯源不完整：%+v", result.Inputs)
	}
	afterLeft, _ := os.ReadFile(left)
	afterRight, _ := os.ReadFile(right)
	if string(beforeLeft) != string(afterLeft) || string(beforeRight) != string(afterRight) {
		t.Fatal("源文件被修改")
	}

	data, err := os.ReadFile(result.Outputs.JSONPath)
	if err != nil {
		t.Fatal(err)
	}
	var persisted Result
	if err := json.Unmarshal(data, &persisted); err != nil {
		t.Fatal(err)
	}
	if persisted.Outputs != result.Outputs || persisted.Outputs.CSVPath == "" || persisted.Outputs.JSONPath == "" {
		t.Fatalf("JSON 未保存产出路径：%+v", persisted.Outputs)
	}
	file, err := os.Open(result.Outputs.CSVPath)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	rows, err := csv.NewReader(file).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 6 {
		t.Fatalf("差异 CSV 应为表头加 5 条差异，实际 %d 行", len(rows))
	}
}

func TestReconcileUsesIntegerCents(t *testing.T) {
	root := t.TempDir()
	left := writeCSV(t, root, "left.csv", "transaction_id,date,amount\nA,20260101,0.1\nB,2026-01-01,-0.2\n")
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026-01-01,0.10\nB,2026-01-01,-0.20\n")
	result := execute(t, root, left, right)
	if result.Counts.Matched != 2 || result.Totals.DifferenceCents != 0 {
		t.Fatalf("金额精度丢失：%+v %+v", result.Counts, result.Totals)
	}
}

func TestReconcileRejectsInvalidInputs(t *testing.T) {
	tests := []struct {
		name, left, right, want string
	}{
		{"empty", "", "transaction_id,date,amount\nA,2026-01-01,1\n", "文件为空"},
		{"header only", "transaction_id,date,amount\n", "transaction_id,date,amount\nA,2026-01-01,1\n", "没有数据行"},
		{"missing column", "id,date,amount\nA,2026-01-01,1\n", "transaction_id,date,amount\nA,2026-01-01,1\n", "缺少必需列"},
		{"invalid amount", "transaction_id,date,amount\nA,2026-01-01,1.234\n", "transaction_id,date,amount\nA,2026-01-01,1\n", "金额"},
		{"invalid date", "transaction_id,date,amount\nA,not-a-date,1\n", "transaction_id,date,amount\nA,2026-01-01,1\n", "日期"},
		{"blank id", "transaction_id,date,amount\n,2026-01-01,1\n", "transaction_id,date,amount\nA,2026-01-01,1\n", "transaction_id 为空"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			root := t.TempDir()
			left := writeCSV(t, root, "left.csv", tt.left)
			right := writeCSV(t, root, "right.csv", tt.right)
			tool := &reconcileTool{tools: New(root)}
			_, err := tool.Execute(context.Background(), map[string]any{"left_csv": left, "right_csv": right, "output_dir": "out"})
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("错误 %v 不包含 %q", err, tt.want)
			}
			if _, statErr := os.Stat(filepath.Join(root, "out")); !os.IsNotExist(statErr) {
				t.Fatal("失败输入不应创建产出目录")
			}
		})
	}
}

func TestReconcileRejectsOutsideRootAndSameInput(t *testing.T) {
	root := t.TempDir()
	path := writeCSV(t, root, "input.csv", "transaction_id,date,amount\nA,2026-01-01,1\n")
	tool := &reconcileTool{tools: New(root)}
	_, err := tool.Execute(context.Background(), map[string]any{"left_csv": path, "right_csv": path, "output_dir": "out"})
	if err == nil || !strings.Contains(err.Error(), "同一个文件") {
		t.Fatalf("同文件应拒绝：%v", err)
	}
	other := writeCSV(t, t.TempDir(), "other.csv", "transaction_id,date,amount\nA,2026-01-01,1\n")
	_, err = tool.Execute(context.Background(), map[string]any{"left_csv": path, "right_csv": other, "output_dir": "out"})
	if err == nil || !strings.Contains(err.Error(), "超出允许的工作区范围") {
		t.Fatalf("越界路径应拒绝：%v", err)
	}
}

func TestReconcileRejectsFileAliases(t *testing.T) {
	for _, kind := range []string{"symlink", "hardlink"} {
		t.Run(kind, func(t *testing.T) {
			root := t.TempDir()
			path := writeCSV(t, root, "input.csv", "transaction_id,date,amount\nA,2026-01-01,1\n")
			alias := filepath.Join(root, "alias.csv")
			var err error
			if kind == "symlink" {
				err = os.Symlink(path, alias)
			} else {
				err = os.Link(path, alias)
			}
			if err != nil {
				if kind == "symlink" {
					t.Skipf("当前环境不支持符号链接：%v", err)
				}
				t.Fatal(err)
			}
			tool := &reconcileTool{tools: New(root)}
			_, err = tool.Execute(context.Background(), map[string]any{
				"left_csv": path, "right_csv": alias, "output_dir": "out",
			})
			if err == nil || !strings.Contains(err.Error(), "同一个文件") {
				t.Fatalf("文件别名应拒绝：%v", err)
			}
		})
	}
}

func TestReconcileEscapesFormulaCells(t *testing.T) {
	root := t.TempDir()
	var input strings.Builder
	writer := csv.NewWriter(&input)
	if err := writer.Write([]string{"transaction_id", "date", "amount"}); err != nil {
		t.Fatal(err)
	}
	ids := []string{"=1+1", "+SUM(A1:A2)", "-1+2", "@SUM(A1:A2)", "+REF1", "'+REF1", "''+REF1", "'plain", "'=1+1", "'中文,编号", "A001"}
	if got := ledgercsv.Cell(" \t=1+1"); got != "' \t=1+1" {
		t.Fatalf("前导空白后的公式前缀也应转义：%q", got)
	}
	for _, id := range ids {
		if err := writer.Write([]string{id, "2026-01-01", "1.00"}); err != nil {
			t.Fatal(err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		t.Fatal(err)
	}
	left := writeCSV(t, root, "left.csv", input.String())
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nMATCH,2026-01-01,1.00\n")
	result := execute(t, root, left, right)
	data, err := os.ReadFile(result.Outputs.CSVPath)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := csv.NewReader(strings.NewReader(string(data))).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if result.Counts.OnlyInLeft != len(ids) || len(rows) != len(ids)+2 {
		t.Fatalf("lost distinct references: %+v", result.Counts)
	}
	got := make(map[string]bool, len(ids))
	for i, row := range rows[1:] {
		if got[row[0]] || ledgercsv.Reference(row[0]) != result.Differences[i].TransactionID || strings.ContainsAny(row[0][:1], "=+-@") {
			t.Fatalf("unsafe or ambiguous identifier %q from %q", row[0], result.Differences[i].TransactionID)
		}
		got[row[0]] = true
	}
	for _, id := range ids {
		want := id
		if id != "A001" {
			want = "'" + id
		}
		if !got[want] {
			t.Fatalf("交易号 %q 的 CSV 单元格应为 %q", id, want)
		}
	}
}

func TestReconcileAcceptsChineseHeaders(t *testing.T) {
	root := t.TempDir()
	leftContent := "\ufeff交易流水号,交易日期,金额\nA,2026-01-01,10.00\nB,2026/1/2,20.00\n"
	rightContent := "交易编号,记账日期,交易金额\nA,20260101,10.00\nB,2026.1.2,20.00\n"
	left := writeCSV(t, root, "left.csv", leftContent)
	right := writeCSV(t, root, "right.csv", rightContent)
	result := execute(t, root, left, right)
	if result.Counts.Matched != 2 || result.Totals.DifferenceCents != 0 || result.Totals.LeftCents != 3000 {
		t.Fatalf("中文表头对账结果不正确：%+v %+v", result.Counts, result.Totals)
	}
	afterLeft, err := os.ReadFile(left)
	if err != nil {
		t.Fatal(err)
	}
	afterRight, err := os.ReadFile(right)
	if err != nil {
		t.Fatal(err)
	}
	if string(afterLeft) != leftContent || string(afterRight) != rightContent {
		t.Fatal("源文件内容或哈希在执行前后发生变化")
	}
}

func TestReconcileRejectsAmbiguousAndMissingChineseColumns(t *testing.T) {
	tests := []struct {
		name, left, want string
	}{
		{
			"alias collision",
			"transaction_id,交易编号,date,amount\nA,A2,2026-01-01,1.00\n",
			"匹配到多列",
		},
		{
			"missing chinese column",
			"交易流水号,交易日期\nA,2026-01-01\n",
			"缺少必需列",
		},
		{
			"duplicate header",
			"transaction_id,date,amount,金额\nA,2026-01-01,1.00,2.00\n",
			"匹配到多列",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			root := t.TempDir()
			left := writeCSV(t, root, "left.csv", tt.left)
			right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026-01-01,1.00\n")
			tool := &reconcileTool{tools: New(root)}
			_, err := tool.Execute(context.Background(), map[string]any{
				"left_csv": left, "right_csv": right, "output_dir": "out",
			})
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("错误 %v 不包含 %q", err, tt.want)
			}
			if !strings.Contains(err.Error(), "左侧 CSV") || !strings.Contains(err.Error(), "第 1 行") {
				t.Fatalf("错误需包含侧别与行号：%v", err)
			}
		})
	}
	root := t.TempDir()
	ambiguous := writeCSV(t, root, "left.csv", "transaction_id,交易编号,date,amount\nA,A2,2026-01-01,1.00\n")
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026-01-01,1.00\n")
	tool := &reconcileTool{tools: New(root)}
	_, err := tool.Execute(context.Background(), map[string]any{
		"left_csv": ambiguous, "right_csv": right, "output_dir": "out",
	})
	if err == nil || !strings.Contains(err.Error(), "交易编号") {
		t.Fatalf("歧义错误需列出命中列名：%v", err)
	}
}

func TestReconcileCancellationLeavesNoOutput(t *testing.T) {
	root := t.TempDir()
	left := writeCSV(t, root, "left.csv", "transaction_id,date,amount\nA,2026-01-01,1\n")
	right := writeCSV(t, root, "right.csv", "transaction_id,date,amount\nA,2026-01-01,1\n")
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	tool := &reconcileTool{tools: New(root)}
	_, err := tool.Execute(ctx, map[string]any{"left_csv": left, "right_csv": right, "output_dir": "out"})
	if err == nil {
		t.Fatal("已取消任务应失败")
	}
	if _, statErr := os.Stat(filepath.Join(root, "out")); !os.IsNotExist(statErr) {
		t.Fatal("已取消任务不应留下产出")
	}
}

func TestReconcileLimitsPreviewButWritesAllDifferences(t *testing.T) {
	root := t.TempDir()
	var left, right strings.Builder
	left.WriteString("transaction_id,date,amount\nMATCH,2026-01-01,1\n")
	right.WriteString("transaction_id,date,amount\nMATCH,2026-01-01,1\n")
	for i := 0; i < 205; i++ {
		fmt.Fprintf(&left, "ONLY-%03d,2026-01-01,1\n", i)
	}
	leftPath := writeCSV(t, root, "left.csv", left.String())
	rightPath := writeCSV(t, root, "right.csv", right.String())
	result := execute(t, root, leftPath, rightPath)
	if len(result.Differences) != ledgercsv.PreviewLimit || !result.PreviewTruncated || result.Counts.OnlyInLeft != 205 {
		t.Fatalf("预览截断不正确：%d %v %+v", len(result.Differences), result.PreviewTruncated, result.Counts)
	}
	data, err := os.ReadFile(result.Outputs.CSVPath)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := csv.NewReader(strings.NewReader(string(data))).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 206 {
		t.Fatalf("完整差异应写 205 行，实际 %d", len(rows)-1)
	}
}
