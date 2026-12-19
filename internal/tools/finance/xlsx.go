package finance

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"slices"
	"strconv"
	"strings"
	"time"
)

var errWorkbook = errors.New("invalid_xlsx")
var errActive = errors.New("active_xlsx")
var errExpansion = errors.New("xlsx_limit")

// Parse only passive OOXML parts in memory. Never resolve a URI or extract a path.
func workbookParts(ctx context.Context, data []byte) (map[string][]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, errWorkbook
	}
	if len(z.File) > 256 {
		return nil, errExpansion
	}
	remaining := int64(16 << 20)
	parts := make(map[string][]byte)
	for _, f := range z.File {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if f.FileInfo().IsDir() {
			continue
		}
		name := strings.ToLower(f.Name)
		if strings.HasPrefix(name, "/") || strings.Contains(name, "\\") || !fs.ValidPath(name) || parts[name] != nil || f.Flags&1 != 0 {
			return nil, errWorkbook
		}
		if !strings.HasSuffix(name, ".xml") && !strings.HasSuffix(name, ".rels") || strings.HasPrefix(name, "xl/externallinks/") || strings.Contains(name, "vbaproject") {
			return nil, errActive
		}
		if f.UncompressedSize64 > uint64(remaining) || f.UncompressedSize64 > 200*f.CompressedSize64+65536 {
			return nil, errExpansion
		}
		r, err := f.Open()
		if err != nil {
			return nil, errWorkbook
		}
		raw, err := io.ReadAll(io.LimitReader(r, remaining+1))
		r.Close()
		if err != nil || int64(len(raw)) > remaining {
			return nil, errWorkbook
		}
		remaining -= int64(len(raw))
		if err = passiveXML(ctx, raw); err != nil {
			return nil, err
		}
		parts[name] = raw
	}
	if parts["[content_types].xml"] == nil {
		return nil, errWorkbook
	}
	return parts, nil
}

func passiveXML(ctx context.Context, data []byte) error {
	d := xml.NewDecoder(bytes.NewReader(data))
	depth, roots := 0, 0
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		token, err := d.Token()
		if err == io.EOF && roots == 1 && depth == 0 {
			return nil
		}
		if err != nil {
			return errWorkbook
		}
		switch el := token.(type) {
		case xml.Directive:
			return errActive
		case xml.EndElement:
			depth--
		case xml.StartElement:
			if depth == 0 {
				roots++
			}
			depth++
			if depth > 48 {
				return errExpansion
			}
			switch strings.ToLower(el.Name.Local) {
			case "f", "formula", "externalreference", "externalbook", "oleobject", "hyperlink", "connection", "ddelink":
				return errActive
			}
			for _, a := range el.Attr {
				switch strings.ToLower(a.Name.Local) {
				case "targetmode":
					if !strings.EqualFold(a.Value, "internal") {
						return errActive
					}
				case "target":
					if strings.ContainsAny(a.Value, ":\\") || strings.HasPrefix(a.Value, "//") {
						return errActive
					}
				case "contenttype":
					if strings.Contains(strings.ToLower(a.Value), "macroenabled") {
						return errActive
					}
				}
			}
		}
	}
}

type cellText struct {
	Text string `xml:"t"`
	Runs []struct {
		Text string `xml:"t"`
	} `xml:"r"`
}

func (s cellText) value() string {
	if len(s.Runs) == 0 {
		return s.Text
	}
	var b strings.Builder
	b.WriteString(s.Text)
	for _, r := range s.Runs {
		b.WriteString(r.Text)
	}
	return b.String()
}

func (t *importTable) workbook(ctx context.Context, data []byte, opt SourceOptions) error {
	if opt.Encoding != "" {
		return errors.New("choose_encoding")
	}
	parts, err := workbookParts(ctx, data)
	if err != nil {
		return err
	}
	var wb struct {
		XMLName    xml.Name `xml:"workbook"`
		Properties struct {
			NewEpoch bool `xml:"date1904,attr"`
		} `xml:"workbookPr"`
		Sheets []struct {
			Name string `xml:"name,attr"`
			ID   string `xml:"id,attr"`
		} `xml:"sheets>sheet"`
	}
	var rel struct {
		Items []struct {
			ID     string `xml:"Id,attr"`
			Target string `xml:"Target,attr"`
			Type   string `xml:"Type,attr"`
		} `xml:"Relationship"`
	}
	if xml.Unmarshal(parts["xl/workbook.xml"], &wb) != nil || xml.Unmarshal(parts["xl/_rels/workbook.xml.rels"], &rel) != nil || len(wb.Sheets) == 0 || len(wb.Sheets) > 64 {
		return errWorkbook
	}
	t.preview.Format = "XLSX"
	t.epoch1904 = wb.Properties.NewEpoch
	targets := map[string]string{}
	for _, r := range rel.Items {
		if !strings.HasSuffix(r.Type, "/worksheet") {
			continue
		}
		if r.ID == "" || r.Target == "" || targets[r.ID] != "" {
			return errWorkbook
		}
		name := strings.ToLower(r.Target)
		if !strings.HasPrefix(name, "/") {
			name = "xl/" + name
		}
		name = strings.TrimPrefix(name, "/")
		if !strings.HasPrefix(name, "xl/worksheets/") || parts[name] == nil {
			return errWorkbook
		}
		targets[r.ID] = name
	}
	for _, s := range wb.Sheets {
		if strings.TrimSpace(s.Name) == "" || len(s.Name) > 160 || targets[s.ID] == "" || slices.Contains(t.preview.Worksheets, s.Name) {
			return errWorkbook
		}
		t.preview.Worksheets = append(t.preview.Worksheets, s.Name)
	}
	if opt.Worksheet == "" {
		return nil
	}
	index := slices.Index(t.preview.Worksheets, opt.Worksheet)
	if index < 0 {
		return errors.New("choose_worksheet")
	}
	var shared struct {
		Strings []cellText `xml:"si"`
	}
	if raw := parts["xl/sharedstrings.xml"]; raw != nil && xml.Unmarshal(raw, &shared) != nil {
		return errWorkbook
	}
	stringsTable := make([]string, len(shared.Strings))
	for i, v := range shared.Strings {
		stringsTable[i] = v.value()
	}
	return t.sheetData(ctx, parts[targets[wb.Sheets[index].ID]], stringsTable, opt.HeaderLine)
}

type workbookRow struct {
	Line  int `xml:"r,attr"`
	Cells []struct {
		Ref    string   `xml:"r,attr"`
		Type   string   `xml:"t,attr"`
		Value  string   `xml:"v"`
		Inline cellText `xml:"is"`
	} `xml:"c"`
}

func (t *importTable) sheetData(ctx context.Context, raw []byte, shared []string, header int) error {
	d := xml.NewDecoder(bytes.NewReader(raw))
	last := 0
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		token, err := d.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return errWorkbook
		}
		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "row" {
			continue
		}
		var src workbookRow
		if d.DecodeElement(&src, &start) != nil || src.Line <= last || src.Line > 1048576 || len(src.Cells) > 256 {
			return errWorkbook
		}
		last = src.Line
		if last < header {
			continue
		}
		row := importRow{line: last}
		prev := 0
		for _, c := range src.Cells {
			col := 0
			ref := c.Ref
			for len(ref) > 0 && ref[0] >= 'A' && ref[0] <= 'Z' {
				col = 26*col + int(ref[0]-'A') + 1
				if col > 256 {
					return errExpansion
				}
				ref = ref[1:]
			}
			if col <= prev || ref != strconv.Itoa(last) {
				return fmt.Errorf("invalid_record_%d", last)
			}
			prev = col
			v := c.Value
			switch c.Type {
			case "s":
				i, err := strconv.Atoi(v)
				if err != nil || i < 0 || i >= len(shared) {
					return errWorkbook
				}
				v = shared[i]
			case "inlineStr":
				v = c.Inline.value()
			case "str", "d":
			case "n", "":
				if v != "" {
					if row.numeric == nil {
						row.numeric = make(map[int]bool)
					}
					row.numeric[col-1] = true
				}
			default:
				return fmt.Errorf("invalid_record_%d", last)
			}
			if v == "" {
				continue
			}
			for len(row.values) < col {
				row.values = append(row.values, "")
			}
			row.values[col-1] = v
		}
		if len(row.values) > 0 {
			if err = t.add(row, header, true); err != nil {
				return err
			}
		}
	}
	if len(t.preview.Fields) == 0 {
		return errors.New("invalid_header")
	}
	return nil
}

func serialDate(v string, epoch1904 bool) (string, error) {
	days, err := strconv.Atoi(v)
	if err != nil || days < 0 || days > 2958465 {
		return "", errWorkbook
	}
	base := time.Date(1904, 1, 1, 0, 0, 0, 0, time.UTC)
	if !epoch1904 {
		if days == 0 || days == 60 {
			return "", errWorkbook
		}
		base = time.Date(1899, 12, 31, 0, 0, 0, 0, time.UTC)
		if days > 60 {
			days--
		}
	}
	day := base.AddDate(0, 0, days)
	if day.Year() > 9999 {
		return "", errWorkbook
	}
	return day.Format("2006-01-02"), nil
}
