package finance

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"fmt"
	"strings"
	"testing"

	"golang.org/x/text/encoding/simplifiedchinese"
)

func workbookFixture(t *testing.T, extra string, part string, data string) []byte {
	t.Helper()
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	files := map[string]string{
		"[Content_Types].xml":        "<Types/>",
		"xl/workbook.xml":            `<workbook xmlns:r="urn:r"><sheets><sheet name="说明" r:id="notes"/><sheet name="流水" r:id="data"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="notes" Type="urn:x/worksheet" Target="worksheets/notes.xml"/><Relationship Id="data" Type="urn:x/worksheet" Target="/xl/worksheets/a.xml"/></Relationships>`,
		"xl/sharedStrings.xml":       `<sst><si><r><t>000</t></r><r><t>1234567890123456789</t></r></si></sst>`,
		"xl/worksheets/notes.xml":    "<worksheet><sheetData>" + extra + "</sheetData></worksheet>",
		"xl/worksheets/a.xml": `<worksheet><sheetData>
 <row r="2"><c r="A2" t="inlineStr"><is><t>id</t></is></c><c r="B2" t="inlineStr"><is><t>day</t></is></c><c r="C2" t="inlineStr"><is><t>sum</t></is></c></row>
 <row r="7"><c r="A7" t="s"><v>0</v></c><c r="B7"><v>61</v></c><c r="C7"><v>12.30</v></c></row>
 <row r="9"><c r="A9"><v>1234567890123456</v></c><c r="B9"><v>61</v></c><c r="C9"><v>999</v></c></row>
 </sheetData></worksheet>`,
	}
	if part != "" {
		files[part] = data
	}
	for name, body := range files {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestReviewHeaderCompatibility(t *testing.T) {
	raw := []byte("\ufeff编号,日期,金额\n000012,2026-02-01,1\n")
	cols, err := ReviewHeaders(raw, raw)
	if err != nil || len(cols) != 2 || cols[0][0] != "编号" || len(cols[1]) != 3 {
		t.Fatal(cols, err)
	}
}

func TestReviewWorkbookEvidence(t *testing.T) {
	raw := workbookFixture(t, "", "", "")
	book := []byte("id,day,sum\n0001234567890123456789,19000301,12.3\n")
	choices, err := PreviewSources(t.Context(), raw, book, [2]SourceOptions{})
	if err != nil || len(choices[0].Worksheets) != 2 || len(choices[0].Fields) != 0 {
		t.Fatal(choices, err)
	}
	plan := ReviewPlan{Bank: signedMap(), Book: signedMap()}
	if _, err = Review(t.Context(), raw, book, plan); err == nil {
		t.Fatal("missing sheet accepted")
	}
	plan.Bank.Import = &SourceOptions{Worksheet: "流水", SerialDates: true}
	r, err := Review(t.Context(), raw, book, plan)
	if err != nil {
		t.Fatal(err)
	}
	first := r.Bank.Entries[0]
	if r.Automatic != 1 || first.Line != 7 || first.Record != 2 || first.Reference != "0001234567890123456789" || first.Original[1] != "61" || first.Date != "1900-03-01" || r.Delta != 0 || r.Bank.Net != 1230 || r.Bank.Entries[1].Problem != "ambiguous_reference" || r.Bank.Source.SHA256 != fmt.Sprintf("%x", sha256.Sum256(raw)) {
		t.Fatal(r)
	}
	plan.SourceID = r.SourceID
	plan.Bank.Import.SerialDates = false
	if _, err = Review(t.Context(), raw, book, plan); err == nil || err.Error() != "source_changed" {
		t.Fatal(err)
	}
	if _, err = serialDate("60", false); err == nil {
		t.Fatal("nonexistent leap day accepted")
	}
	if date, err := serialDate("0", true); err != nil || date != "1904-01-01" {
		t.Fatal(date, err)
	}
}

func TestReviewRejectsActiveAndOversizeWorkbook(t *testing.T) {
	for _, tc := range []struct {
		extra, part, data string
		want              error
	}{
		{"<f>1+2</f>", "", "", errActive},
		{"", "xl/worksheets/_rels/a.xml.rels", `<Relationships><Relationship TargetMode="External" Target="https://example.invalid/"/></Relationships>`, errActive},
		{"", "xl/vbaProject.bin", "placeholder", errActive},
		{"", "xl/other.xml", "<t>" + strings.Repeat("x", 1<<20) + "</t>", errExpansion},
		{"", "../untrusted.xml", "<t/>", errWorkbook},
	} {
		raw := workbookFixture(t, tc.extra, tc.part, tc.data)
		if _, err := loadTable(t.Context(), raw, SourceOptions{Worksheet: "流水"}); err != tc.want {
			t.Fatalf("part %q got %v want %v", tc.part, err, tc.want)
		}
	}
	if _, err := loadTable(t.Context(), make([]byte, LocalCSVLimit+1), SourceOptions{}); err == nil {
		t.Fatal("oversize accepted")
	}
}

func TestReviewLegacyEncodingsAndPhysicalLines(t *testing.T) {
	for _, name := range []string{"gbk", "gb18030"} {
		codec := simplifiedchinese.GBK
		suffix := "中文"
		if name == "gb18030" {
			codec = simplifiedchinese.GB18030
			suffix += "𠀀"
		}
		raw, err := codec.NewEncoder().Bytes([]byte("虚构银行\nid,day,sum,memo\n\n0007,2026/1/2,\"(1,020.03)\"," + suffix + "\n1.234E+19,20260101,2,编号不确定\n"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err = loadTable(t.Context(), raw, SourceOptions{}); err == nil {
			t.Fatal("guessed encoding")
		}
		m := signedMap()
		m.Memo = "memo"
		m.Import = &SourceOptions{Encoding: name, HeaderLine: 2}
		s, err := readSheet(t.Context(), raw, m)
		if err != nil || s.Entries[0].Line != 4 || s.Entries[0].Reference != "0007" || s.Entries[0].Memo != suffix || s.Net != -102003 || s.Invalid != 1 || s.Entries[1].Problem != "ambiguous_reference" {
			t.Fatal(s, err)
		}
	}
	for _, row := range []string{"id,day,sum", "x,20260101"} {
		_, err := readSheet(t.Context(), []byte("id,day,sum\n\n"+row+"\n"), signedMap())
		if err == nil || !strings.HasSuffix(err.Error(), "_3") {
			t.Fatal(err)
		}
	}
}
