package ledgercsv

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"time"
)

type Outputs struct {
	CSVPath  string `json:"csv_path"`
	JSONPath string `json:"json_path"`
}

func (out *Outputs) Write(ctx context.Context, dir, prefix string, result any, header []string, count int, row func(int) []string) (err error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("创建报告目录：%w", err)
	}
	pattern := prefix + "-" + time.Now().Format("20060102-150405") + "-*"
	table, err := os.CreateTemp(dir, pattern+".csv")
	if err != nil {
		return fmt.Errorf("创建差异 CSV：%w", err)
	}
	defer func() {
		if err != nil {
			_ = table.Close()
			_ = os.Remove(table.Name())
		}
	}()
	writer := csv.NewWriter(table)
	if err := writer.Write(header); err != nil {
		return fmt.Errorf("写入差异 CSV 表头：%w", err)
	}
	for i := range count {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := writer.Write(row(i)); err != nil {
			return fmt.Errorf("写入差异 CSV 第 %d 行：%w", i+2, err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return fmt.Errorf("写入差异 CSV：%w", err)
	}
	if err := table.Sync(); err != nil {
		return fmt.Errorf("差异 CSV 落盘：%w", err)
	}
	if err := table.Close(); err != nil {
		return fmt.Errorf("关闭差异 CSV：%w", err)
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	report, err := os.CreateTemp(dir, pattern+".json")
	if err != nil {
		return fmt.Errorf("创建统计 JSON：%w", err)
	}
	defer func() {
		if err != nil {
			_ = report.Close()
			_ = os.Remove(report.Name())
			*out = Outputs{}
		}
	}()
	*out = Outputs{CSVPath: table.Name(), JSONPath: report.Name()}
	enc := json.NewEncoder(report)
	enc.SetIndent("", "  ")
	if err := enc.Encode(result); err != nil {
		return fmt.Errorf("写入统计 JSON：%w", err)
	}
	if err := report.Sync(); err != nil {
		return fmt.Errorf("统计 JSON 落盘：%w", err)
	}
	if err := report.Close(); err != nil {
		return fmt.Errorf("关闭统计 JSON：%w", err)
	}
	return ctx.Err()
}
