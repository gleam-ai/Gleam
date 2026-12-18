package ledgercsv

import (
	"bytes"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"strings"
	"unicode/utf8"
)

const MaxInputBytes = 64 << 20
const PreviewLimit = 200

var ErrTooLarge = fmt.Errorf("文件超过 %d MiB 上限，请拆分后重试", MaxInputBytes>>20)

type InputInfo struct {
	Path   string `json:"path"`
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
	Rows   int    `json:"rows"`
}

func ReadSource(path string) ([]byte, InputInfo, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, InputInfo{}, err
	}
	if !info.Mode().IsRegular() {
		return nil, InputInfo{}, fmt.Errorf("%s 不是普通文件", path)
	}
	if info.Size() > MaxInputBytes {
		return nil, InputInfo{}, ErrTooLarge
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, InputInfo{}, err
	}
	defer file.Close()
	data := make([]byte, info.Size()+1)
	n, err := io.ReadFull(file, data)
	if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
		return nil, InputInfo{}, err
	}
	if n > MaxInputBytes {
		return nil, InputInfo{}, ErrTooLarge
	}
	if int64(n) != info.Size() {
		return nil, InputInfo{}, errors.New("读取时文件大小变化，请等待写入结束后重试")
	}
	data = data[:n]
	sum := sha256.Sum256(data)
	return data, InputInfo{Path: path, Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}, nil
}

func Reader(data []byte) (*csv.Reader, error) {
	if !utf8.Valid(data) {
		return nil, errors.New("CSV 编码无效，请另存为 UTF-8 后重试")
	}
	return csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\ufeff")))), nil
}

var amountPattern = regexp.MustCompile(`^[+-]?\d+(?:\.\d{1,2})?$`)

func ParseAmount(value string) (int64, error) {
	value = strings.TrimSpace(value)
	if !amountPattern.MatchString(value) {
		return 0, errors.New("金额格式无效，请填写十进制数字（最多两位小数）")
	}
	negative := strings.HasPrefix(value, "-")
	value = strings.TrimPrefix(strings.TrimPrefix(value, "-"), "+")
	whole, fraction, hasFraction := strings.Cut(value, ".")
	whole = strings.TrimLeft(whole, "0")
	if whole == "" {
		whole = "0"
	}
	if len(whole) > 15 {
		return 0, errors.New("金额超出支持范围，整数部分最多 15 位")
	}
	var wholeValue int64
	for _, digit := range whole {
		wholeValue = wholeValue*10 + int64(digit-'0')
	}
	cents := wholeValue * 100
	if hasFraction {
		if len(fraction) == 1 {
			fraction += "0"
		}
		cents += int64(fraction[0]-'0')*10 + int64(fraction[1]-'0')
	}
	if negative {
		cents = -cents
	}
	return cents, nil
}

func FormatAmount(cents int64) string {
	negative := cents < 0
	var magnitude uint64
	if negative {
		magnitude = -uint64(cents)
	} else {
		magnitude = uint64(cents)
	}
	value := fmt.Sprintf("%d.%02d", magnitude/100, magnitude%100)
	if negative {
		return "-" + value
	}
	return value
}

func Cell(value string) string {
	trimmed := strings.TrimLeft(value, " \t\r\n")
	if trimmed == "" {
		return value
	}
	switch trimmed[0] {
	case '=', '+', '-', '@', '\'':
		return "'" + value
	default:
		return value
	}
}

// Reference reverses exactly one layer of Cell escaping on this run's report.
func Reference(cell string) string {
	if raw, ok := strings.CutPrefix(cell, "'"); ok && Cell(raw) == cell {
		return raw
	}
	return cell
}
