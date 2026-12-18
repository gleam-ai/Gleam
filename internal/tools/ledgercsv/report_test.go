package ledgercsv

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
)

func TestReportFailureCleansBothFiles(t *testing.T) {
	for _, stage := range []string{"cancel", "encode"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			var out Outputs
			err := out.Write(ctx, dir, "test", make(chan int), []string{"id"}, 2, func(i int) []string {
				if stage == "cancel" {
					cancel()
				}
				return []string{"row"}
			})
			if stage == "cancel" && !errors.Is(err, context.Canceled) {
				t.Fatalf("expected cancellation, got %v", err)
			}
			if stage == "encode" && (err == nil || !strings.Contains(err.Error(), "统计 JSON")) {
				t.Fatalf("expected JSON failure, got %v", err)
			}
			if files, err := os.ReadDir(dir); err != nil || len(files) != 0 || out != (Outputs{}) {
				t.Fatalf("leftover files=%v outputs=%+v err=%v", files, out, err)
			}
		})
	}
}

func TestConcurrentReports(t *testing.T) {
	dir := t.TempDir()
	var wg sync.WaitGroup
	const workers = 12
	for i := range workers {
		wg.Go(func() {
			id := fmt.Sprint(i)
			var out Outputs
			err := out.Write(t.Context(), dir, "reconcile", &out, []string{"id"}, 1, func(int) []string {
				return []string{id}
			})
			if err != nil {
				t.Error(err)
				return
			}
			var saved Outputs
			data, err := os.ReadFile(out.JSONPath)
			if err != nil || json.Unmarshal(data, &saved) != nil || saved != out {
				t.Errorf("report %s: saved=%+v out=%+v err=%v", id, saved, out, err)
				return
			}
			file, err := os.Open(saved.CSVPath)
			if err != nil {
				t.Error(err)
				return
			}
			defer file.Close()
			records, err := csv.NewReader(file).ReadAll()
			if err != nil || len(records) != 2 || records[1][0] != id {
				t.Errorf("report %s: rows=%v err=%v", id, records, err)
			}
		})
	}
	wg.Wait()
	if files, err := os.ReadDir(dir); err != nil || len(files) != 2*workers {
		t.Fatalf("files=%d err=%v", len(files), err)
	}
}
