package toolutil

import (
	"fmt"
	"sort"
	"strings"
)

// ColumnSpec declares one canonical CSV field and every header spelling that
// may represent it. The alias list is the single source of truth for both
// header parsing and the column contract rendered into tool schemas, so the
// model-facing description cannot drift from what readLedger actually accepts.
type ColumnSpec struct {
	Canonical string
	Aliases   []string
}

func NormalizeHeader(name string) string {
	return strings.ToLower(strings.TrimSpace(name))
}

// CheckDuplicateHeaders rejects two columns with the same normalized name.
// Duplicate columns make every row ambiguous, so they fail before resolution.
func CheckDuplicateHeaders(header []string) error {
	seen := make(map[string]struct{}, len(header))
	for _, raw := range header {
		name := NormalizeHeader(raw)
		if _, ok := seen[name]; ok {
			return fmt.Errorf("第 1 行列名 %q 重复", name)
		}
		seen[name] = struct{}{}
	}
	return nil
}

// ResolveColumns maps each canonical field to its zero-based column index.
// A field that matches more than one column is rejected instead of guessing:
// silently picking the first hit would reconcile the wrong numbers.
// Headers not claimed by any spec are left alone so callers can still show the
// full raw record.
func ResolveColumns(header []string, specs []ColumnSpec) (map[string]int, error) {
	positions := make(map[string][]int, len(header))
	for i, raw := range header {
		name := NormalizeHeader(raw)
		positions[name] = append(positions[name], i)
	}
	resolved := make(map[string]int, len(specs))
	for _, spec := range specs {
		hits := make([]int, 0, 1)
		seen := make(map[int]struct{}, 1)
		for _, alias := range spec.Aliases {
			for _, i := range positions[NormalizeHeader(alias)] {
				if _, ok := seen[i]; ok {
					continue
				}
				seen[i] = struct{}{}
				hits = append(hits, i)
			}
		}
		sort.Ints(hits)
		switch len(hits) {
		case 0:
			return nil, fmt.Errorf("第 1 行缺少必需列 %q（可用表头：%s）", spec.Canonical, strings.Join(spec.Aliases, "、"))
		case 1:
			resolved[spec.Canonical] = hits[0]
		default:
			parts := make([]string, 0, len(hits))
			for _, i := range hits {
				parts = append(parts, fmt.Sprintf("第 %d 列 %q", i+1, strings.TrimSpace(header[i])))
			}
			return nil, fmt.Errorf("第 1 行字段 %q 匹配到多列：%s；无法确定使用哪一列", spec.Canonical, strings.Join(parts, "、"))
		}
	}
	return resolved, nil
}

// DescribeColumns renders the canonical names and accepted aliases for tool
// descriptions. Keeping it derived from the same specs prevents the schema
// text from advertising a different column set than the parser enforces.
func DescribeColumns(specs []ColumnSpec) string {
	parts := make([]string, 0, len(specs))
	for _, spec := range specs {
		aliases := make([]string, 0, len(spec.Aliases))
		for _, alias := range spec.Aliases {
			if alias != spec.Canonical {
				aliases = append(aliases, alias)
			}
		}
		if len(aliases) == 0 {
			parts = append(parts, spec.Canonical)
			continue
		}
		parts = append(parts, spec.Canonical+"（"+strings.Join(aliases, "、")+"）")
	}
	return strings.Join(parts, "；")
}
