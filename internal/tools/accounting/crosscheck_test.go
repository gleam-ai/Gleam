package accounting

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeCSV(t *testing.T, root, name, content string) string {
	t.Helper()
	path := filepath.Join(root, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func executeCross(t *testing.T, root, parent, sub string) *Result {
	t.Helper()
	tool := &crossCheckTool{tools: New(root)}
	out, err := tool.Execute(context.Background(), map[string]any{
		"parent_csv": parent, "subsidiary_csv": sub, "output_dir": "out",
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

func TestCrossCheckAcceptsChineseHeaders(t *testing.T) {
	root := t.TempDir()
	parentContent := "\ufeff往来编号,金额\nAR-001,100.00\nAR-002,-30.00\n"
	subContent := "往来单位编号,往来金额\nAR-001,-100.00\nAR-002,30.00\n"
	parent := writeCSV(t, root, "parent.csv", parentContent)
	sub := writeCSV(t, root, "subsidiary.csv", subContent)
	result := executeCross(t, root, parent, sub)
	if result.Counts.Matched != 2 || result.Counts.Mismatch != 0 || len(result.Differences) != 0 {
		t.Fatalf("中文表头勾稽结果不正确：%+v %+v", result.Counts, result.Differences)
	}
	afterParent, err := os.ReadFile(parent)
	if err != nil {
		t.Fatal(err)
	}
	afterSub, err := os.ReadFile(sub)
	if err != nil {
		t.Fatal(err)
	}
	if string(afterParent) != parentContent || string(afterSub) != subContent {
		t.Fatal("源文件内容或哈希在执行前后发生变化")
	}
}

func TestCrossCheckInvalidUTF8(t *testing.T) {
	root := t.TempDir()
	path := writeCSV(t, root, "invalid.csv", "counterparty_ref,amount\n\xff,1.00\n")
	if _, err := readLedger(t.Context(), path); err == nil || !strings.Contains(err.Error(), "UTF-8") {
		t.Fatalf("expected encoding error, got %v", err)
	}
}

func TestCrossCheckKeepsClassificationsWithoutAutoBalancing(t *testing.T) {
	root := t.TempDir()
	parent := writeCSV(t, root, "parent.csv", "counterparty_ref,amount\nP1,100.00\nP2,10.00\nP3,1.00\nP3,1.00\n")
	sub := writeCSV(t, root, "subsidiary.csv", "counterparty_ref,amount\nP1,-90.00\nS1,-5.00\n")
	result := executeCross(t, root, parent, sub)
	want := Counts{Mismatch: 1, OnlyInParent: 1, OnlyInSubsidiary: 1, DuplicateInParent: 1}
	if result.Counts != want {
		t.Fatalf("分类不正确：%+v", result.Counts)
	}
	var mismatch *CrossDiff
	for i := range result.Differences {
		if result.Differences[i].CounterpartyRef == "P1" {
			mismatch = &result.Differences[i]
		}
	}
	if mismatch == nil {
		t.Fatal("缺少 P1 差异记录")
	}
	if mismatch.Status != "mismatch" || mismatch.ParentAmount != "100.00" ||
		mismatch.SubsidiaryAmount != "-90.00" || mismatch.NetAmount != "10.00" {
		t.Fatalf("差异不应被自动调平：%+v", *mismatch)
	}
}

func TestCrossCheckRejectsInvalidInputs(t *testing.T) {
	tests := []struct {
		name, parent, want string
	}{
		{"empty", "", "文件为空"},
		{"header only", "counterparty_ref,amount\n", "没有数据行"},
		{"missing column", "往来编号\nAR-001\n", "缺少必需列"},
		{"invalid amount", "counterparty_ref,amount\nAR-001,1.234\n", "金额"},
		{"blank ref", "counterparty_ref,amount\n,1.00\n", "counterparty_ref 为空"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			root := t.TempDir()
			parent := writeCSV(t, root, "parent.csv", tt.parent)
			sub := writeCSV(t, root, "subsidiary.csv", "counterparty_ref,amount\nAR-001,-1.00\n")
			tool := &crossCheckTool{tools: New(root)}
			_, err := tool.Execute(context.Background(), map[string]any{
				"parent_csv": parent, "subsidiary_csv": sub, "output_dir": "out",
			})
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("错误 %v 不包含 %q", err, tt.want)
			}
			if !strings.Contains(err.Error(), "母公司账") {
				t.Fatalf("错误需包含侧别：%v", err)
			}
		})
	}
}

func TestCrossCheckRejectsAmbiguousHeaders(t *testing.T) {
	root := t.TempDir()
	parent := writeCSV(t, root, "parent.csv", "counterparty_ref,往来编号,amount\nP1,P1,1.00\n")
	sub := writeCSV(t, root, "subsidiary.csv", "counterparty_ref,amount\nP1,-1.00\n")
	tool := &crossCheckTool{tools: New(root)}
	_, err := tool.Execute(context.Background(), map[string]any{
		"parent_csv": parent, "subsidiary_csv": sub, "output_dir": "out",
	})
	if err == nil || !strings.Contains(err.Error(), "匹配到多列") || !strings.Contains(err.Error(), "往来编号") {
		t.Fatalf("歧义错误未列出命中列名：%v", err)
	}
	if !strings.Contains(err.Error(), "母公司账") {
		t.Fatalf("错误需包含侧别：%v", err)
	}
}

func TestCrossCheckSchemaMatchesRequiredColumns(t *testing.T) {
	tool := &crossCheckTool{}
	schema := tool.Schema()
	description, _ := schema["description"].(string)
	if !strings.Contains(description, "counterparty_ref") || !strings.Contains(description, "金额") {
		t.Fatalf("schema 描述缺少必需列：%q", description)
	}
	if strings.Contains(description, "date") {
		t.Fatalf("schema 不应声明未校验的 date 列：%q", description)
	}
	required, _ := schema["required"].([]string)
	want := []string{"parent_csv", "subsidiary_csv", "output_dir"}
	if len(required) != len(want) {
		t.Fatalf("required 参数不一致：%v", required)
	}
	for i := range want {
		if required[i] != want[i] {
			t.Fatalf("required 参数不一致：%v", required)
		}
	}
}
