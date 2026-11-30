package types

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// NextReference locates the next whole-value or interpolated step reference.
func NextReference(s string) (start, end int, ref string, ok bool) {
	const brace = "{ref:"
	const dollar = "$ref:"
	for offset := 0; offset < len(s); {
		b := strings.Index(s[offset:], brace)
		d := strings.Index(s[offset:], dollar)
		if b < 0 && d < 0 {
			break
		}
		if d >= 0 && (b < 0 || d < b) {
			start = offset + d
			i := start + len(dollar)
			end = i
			for end < len(s) {
				r, size := utf8.DecodeRuneInString(s[end:])
				if !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '_' && r != '.' && r != '-' {
					break
				}
				end += size
			}
			if end > i {
				return start, end, s[i:end], true
			}
			offset = i
			continue
		}
		start = offset + b
		i := start + len(brace)
		close := strings.IndexByte(s[i:], '}')
		if close < 0 {
			offset = start + 1
			continue
		}
		end = i + close + 1
		if end > i+1 && !strings.ContainsRune(s[i:end-1], '{') {
			return start, end, s[i : end-1], true
		}
		offset = start + 1
	}
	return 0, 0, "", false
}
