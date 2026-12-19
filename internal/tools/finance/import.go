package finance

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"gleam/internal/tools/toolutil"
	"golang.org/x/text/encoding/simplifiedchinese"
)

// SourceOptions is part of the mapping fingerprint. Nil preserves existing CSV reports.
type SourceOptions struct {
	Encoding    string `json:"encoding,omitempty"`
	Worksheet   string `json:"worksheet,omitempty"`
	HeaderLine  int    `json:"header_line,omitempty"`
	SerialDates bool   `json:"serial_dates,omitempty"`
}

type SourcePreview struct {
	Format     string     `json:"format"`
	Worksheets []string   `json:"worksheets,omitempty"`
	Fields     []string   `json:"fields,omitempty"`
	Lines      []int      `json:"lines,omitempty"`
	Sample     [][]string `json:"sample,omitempty"`
}

type importRow struct {
	values  []string
	line    int
	numeric map[int]bool
}

type importTable struct {
	rows      []importRow
	preview   SourcePreview
	epoch1904 bool
	cells     int
	size      int
}

var scientificID = regexp.MustCompile("^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)[Ee][+-]?[0-9]+$")

// ReviewHeaders keeps the original UTF-8 heading-only API.
func ReviewHeaders(bank, book []byte) ([][]string, error) {
	previews, err := PreviewSources(context.Background(), bank, book, [2]SourceOptions{})
	if err != nil {
		return nil, err
	}
	if len(previews[0].Fields) == 0 || len(previews[1].Fields) == 0 {
		return nil, errors.New("choose_worksheet")
	}
	return [][]string{previews[0].Fields, previews[1].Fields}, nil
}

func PreviewSources(ctx context.Context, bank, book []byte, options [2]SourceOptions) ([]SourcePreview, error) {
	out := make([]SourcePreview, 2)
	for i, data := range [][]byte{bank, book} {
		t, err := loadTable(ctx, data, options[i])
		if err != nil {
			return nil, fmt.Errorf("%s_%w", []string{"bank", "book"}[i], err)
		}
		out[i] = t.preview
	}
	return out, nil
}

func loadTable(ctx context.Context, data []byte, opt SourceOptions) (importTable, error) {
	var t importTable
	if err := ctx.Err(); err != nil {
		return t, err
	}
	if len(data) == 0 || len(data) > LocalCSVLimit {
		return t, errors.New("invalid_csv")
	}
	if opt.HeaderLine < 0 || opt.HeaderLine > 1048576 {
		return t, errors.New("invalid_header")
	}
	var err error
	if bytes.HasPrefix(data, []byte("PK\x03\x04")) {
		err = t.workbook(ctx, data, opt)
	} else {
		err = t.csv(ctx, data, opt)
	}
	if err != nil {
		return importTable{}, err
	}
	if len(t.preview.Fields) == 0 && len(t.preview.Worksheets) == 0 {
		return t, errors.New("invalid_header")
	}
	return t, nil
}

func (t *importTable) add(row importRow, headerLine int, sparse bool) error {
	if row.line < headerLine {
		return nil
	}
	p := &t.preview
	if len(row.values) > 256 {
		return fmt.Errorf("invalid_record_%d", row.line)
	}
	if len(p.Fields) == 0 {
		if headerLine > 0 && row.line != headerLine {
			return errors.New("invalid_header")
		}
		for _, h := range row.values {
			h = strings.TrimSpace(h)
			if h == "" || len(h) > 200 {
				return errors.New("invalid_header")
			}
			p.Fields = append(p.Fields, h)
		}
		if toolutil.CheckDuplicateHeaders(p.Fields) != nil {
			return errors.New("duplicate_header")
		}
		return nil
	}
	if sparse && len(row.values) < len(p.Fields) {
		row.values = append(row.values, make([]string, len(p.Fields)-len(row.values))...)
	}
	if len(row.values) != len(p.Fields) {
		return fmt.Errorf("invalid_record_%d", row.line)
	}
	if slices.EqualFunc(p.Fields, row.values, func(a, b string) bool { return strings.EqualFold(a, strings.TrimSpace(b)) }) {
		return fmt.Errorf("repeated_header_%d", row.line)
	}
	if len(t.rows) >= ReviewRecordLimit {
		return fmt.Errorf("review_limit_%d", ReviewRecordLimit)
	}
	t.cells += len(row.values)
	for _, v := range row.values {
		t.size += len(v)
	}
	if t.cells > 600000 || t.size > 8<<20 {
		return errors.New("table_limit")
	}
	t.rows = append(t.rows, row)
	if len(p.Sample) < 3 {
		p.Lines = append(p.Lines, row.line)
		p.Sample = append(p.Sample, row.values)
	}
	return nil
}

func (t *importTable) csv(ctx context.Context, data []byte, opt SourceOptions) error {
	if opt.Worksheet != "" || opt.SerialDates || bytes.IndexByte(data, 0) >= 0 {
		return errors.New("invalid_csv")
	}
	bom := bytes.HasPrefix(data, []byte("\ufeff"))
	switch opt.Encoding {
	case "", "utf8":
		if !utf8.Valid(data) {
			return errors.New("choose_encoding")
		}
		t.preview.Format = "UTF-8"
		if bom {
			data = data[3:]
			t.preview.Format += " BOM"
		}
	case "gb18030", "gbk":
		if bom {
			return errors.New("choose_encoding")
		}
		codec := simplifiedchinese.GB18030
		if opt.Encoding == "gbk" {
			codec = simplifiedchinese.GBK
		}
		decoded, err := codec.NewDecoder().Bytes(data)
		if err != nil || bytes.Contains(decoded, []byte("\ufffd")) {
			return errors.New("choose_encoding")
		}
		data = decoded
		t.preview.Format = strings.ToUpper(opt.Encoding)
	default:
		return errors.New("choose_encoding")
	}
	r := csv.NewReader(bytes.NewReader(data))
	r.FieldsPerRecord = -1
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		values, err := r.Read()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			var parse *csv.ParseError
			if errors.As(err, &parse) {
				return fmt.Errorf("invalid_record_%d", parse.Line)
			}
			return errors.New("invalid_csv")
		}
		line, _ := r.FieldPos(0)
		if err = t.add(importRow{values: values, line: line}, opt.HeaderLine, false); err != nil {
			return err
		}
	}
}
