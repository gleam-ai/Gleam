package conversation

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestImportWriteFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "backup.json")
	src := newStore(t)
	mustConvo(t, src, "", Message{Role: "user", Content: "hello"})
	if err := src.Export(path, ExportOptions{}); err != nil {
		t.Fatal(err)
	}
	dst := newStore(t)
	if err := os.Remove(dst.dir); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dst.dir, []byte("occupied"), 0o600); err != nil {
		t.Fatal(err)
	}
	if n, err := dst.Import(path); n != 0 || err == nil || !strings.Contains(err.Error(), "1") {
		t.Fatalf("expected failure at conversation 1, got count=%d err=%v", n, err)
	}
}

func TestExportCorruptConversationPreservesBackup(t *testing.T) {
	s := newStore(t)
	c := mustConvo(t, s, "", Message{Role: "user", Content: "保留这条消息"})
	path := filepath.Join(t.TempDir(), "backup.json")
	if err := s.Export(path, ExportOptions{}); err != nil {
		t.Fatal(err)
	}
	before := loadFile(path)
	if err := os.WriteFile(filepath.Join(s.dir, c.ID+".json"), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := s.Export(path, ExportOptions{}); err == nil || !strings.Contains(err.Error(), c.ID) {
		t.Fatalf("expected corrupt conversation ID, got %v", err)
	}
	if string(loadFile(path)) != string(before) {
		t.Fatal("export replaced a good backup with an incomplete one")
	}
	if _, err := s.ReassignSpace(DefaultSpaceID, "other"); err == nil || !strings.Contains(err.Error(), c.ID) {
		t.Fatalf("expected failed move to identify corrupt conversation, got %v", err)
	}
}

// TestExportImport tests the conversation export/import functionality.
func TestExportImport(t *testing.T) {
	// Setup two stores: source and destination
	srcDir := t.TempDir()
	dstDir := t.TempDir()

	src, err := Open(srcDir)
	if err != nil {
		t.Fatalf("Open source store: %v", err)
	}

	dst, err := Open(dstDir)
	if err != nil {
		t.Fatalf("Open destination store: %v", err)
	}

	// Create test conversations in source store
	c1, _ := src.Create()
	src.Append(c1.ID, Message{Role: "user", Content: "Hello", CreatedAt: time.Now()})
	src.Append(c1.ID, Message{Role: "assistant", Content: "Hi there!", CreatedAt: time.Now()})

	c2, _ := src.Create()
	src.Append(c2.ID, Message{Role: "user", Content: "Test message", CreatedAt: time.Now()})

	// Export to file
	exportPath := filepath.Join(t.TempDir(), "export.json")
	if err := src.Export(exportPath, ExportOptions{}); err != nil {
		t.Fatalf("Export: %v", err)
	}

	// Verify export file exists and has content
	data, err := os.ReadFile(exportPath)
	if err != nil {
		t.Fatal("Read export file:", err)
	}
	if !strings.Contains(string(data), "Hello") {
		t.Error("Export doesn't contain expected content")
	}

	// Import into destination store
	imported, err := dst.Import(exportPath)
	if err != nil {
		t.Fatalf("Import: %v", err)
	}

	// Should import all 2 conversations
	if imported != 2 {
		t.Errorf("Imported=%d, want 2", imported)
	}

	// Verify destination has the data
	list, err := dst.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}

	if len(list) != 2 {
		t.Errorf("Destination has %d conversations, want 2", len(list))
	}
}

// TestImportAssignsUsableIDs guards against imported conversations landing with
// an empty ID: they cannot be opened from the list, and ReassignSpace writes
// them all to the same ".json" file, overwriting each other.
func TestImportAssignsUsableIDs(t *testing.T) {
	src, _ := Open(t.TempDir())
	c1, _ := src.Create()
	src.Append(c1.ID, Message{Role: "user", Content: "第一条", CreatedAt: time.Now()})
	c2, _ := src.Create()
	src.Append(c2.ID, Message{Role: "user", Content: "第二条", CreatedAt: time.Now()})

	exportPath := filepath.Join(t.TempDir(), "export.json")
	if err := src.Export(exportPath, ExportOptions{}); err != nil {
		t.Fatalf("Export: %v", err)
	}

	dst, _ := Open(t.TempDir())
	if _, err := dst.Import(exportPath); err != nil {
		t.Fatalf("Import: %v", err)
	}

	list, err := dst.List()
	if err != nil || len(list) != 2 {
		t.Fatalf("List = %d 条, err=%v，应为 2", len(list), err)
	}
	for _, sum := range list {
		if sum.ID == "" {
			t.Fatal("导入的会话 ID 为空：列表打不开、移动空间会互相覆盖")
		}
		c, err := dst.Get(sum.ID)
		if err != nil || len(c.Messages) != 1 {
			t.Fatalf("Get(%q) err=%v，导入的会话必须能按 ID 打开且消息完整", sum.ID, err)
		}
	}

	if _, err := dst.ReassignSpace(DefaultSpaceID, "space-x"); err != nil {
		t.Fatalf("ReassignSpace: %v", err)
	}
	after, _ := dst.List()
	if len(after) != 2 {
		t.Fatalf("移动空间后剩 %d 条，导入会话不得塌缩成一个文件", len(after))
	}
	for _, sum := range after {
		if _, err := dst.Get(sum.ID); err != nil {
			t.Fatalf("移动空间后 Get(%q) 失败: %v", sum.ID, err)
		}
	}
}

// TestExportWithFilters tests export filtering by SpaceID and Limit.
func TestExportWithFilters(t *testing.T) {
	storeDir := t.TempDir()
	s, _ := Open(storeDir)

	// Create conversations with different SpaceIDs
	_, _ = s.Create("space-a")
	_, _ = s.Create("space-b")
	_, _ = s.Create("space-a")

	// Export only space-a
	exportPath := filepath.Join(t.TempDir(), "filter-test.json")
	opts := ExportOptions{
		SpaceID: "space-a",
		Limit:   1,
	}
	if err := s.Export(exportPath, opts); err != nil {
		t.Fatalf("Export with filters: %v", err)
	}

	var result struct {
		Count int `json:"count"`
	}
	if err := json.Unmarshal(loadFile(exportPath), &result); err != nil {
		t.Fatal(err)
	}

	if result.Count != 1 {
		t.Errorf("Filtered count=%d, want 1", result.Count)
	}
}

// TestImportInvalidFormat tests error handling for invalid imports.
func TestImportInvalidFormat(t *testing.T) {
	storeDir := t.TempDir()
	s, _ := Open(storeDir)

	// Invalid JSON
	badJSON := filepath.Join(t.TempDir(), "invalid.json")
	os.WriteFile(badJSON, []byte(`{invalid json}`), 0o644)

	if _, err := s.Import(badJSON); err == nil {
		t.Error("Expected error for invalid JSON")
	}

	// Wrong version
	badVersion := filepath.Join(t.TempDir(), "badversion.json")
	os.WriteFile(badVersion, []byte(`{"version":99,"count":0,"conversations":[]}`), 0o644)

	if _, err := s.Import(badVersion); err == nil {
		t.Error("Expected error for unsupported version")
	}
}

// Helper functions
func loadFile(path string) []byte {
	data, _ := os.ReadFile(path)
	return data
}

func TestImportValidatesWholeBackupBeforeWriting(t *testing.T) {
	for name, data := range map[string]string{
		"missing list":  `{"version":1}`,
		"wrong count":   `{"version":1,"count":2,"conversations":[{"title":"good"}]}`,
		"null entry":    `{"version":1,"conversations":[{"title":"good"},null]}`,
		"bad timestamp": `{"version":1,"conversations":[{"title":"good"},{"created_at":"yesterday"}]}`,
	} {
		t.Run(name, func(t *testing.T) {
			s := newStore(t)
			path := filepath.Join(t.TempDir(), "backup.json")
			if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
				t.Fatal(err)
			}
			if n, err := s.Import(path); err == nil || n != 0 {
				t.Fatalf("imported %d, err=%v", n, err)
			}
			if entries, err := os.ReadDir(s.dir); err != nil || len(entries) != 0 {
				t.Fatalf("partial write: %v, err=%v", entries, err)
			}
		})
	}
}

func TestImportLegacyV1(t *testing.T) {
	s := newStore(t)
	path := filepath.Join(t.TempDir(), "backup.json")
	if err := s.Export(path, ExportOptions{}); err != nil {
		t.Fatal(err)
	}
	if n, err := s.Import(path); err != nil || n != 0 {
		t.Fatalf("empty v1 backup: %d, %v", n, err)
	}
	const data = `{"version":1,"conversations":[{"title":"old","created_at":"2025-04-03T01:02:03+08:00"}]}`
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	if n, err := s.Import(path); n != 1 || err != nil {
		t.Fatalf("count omitted: %d, %v", n, err)
	}
	list, err := s.List()
	if err != nil || len(list) != 1 {
		t.Fatalf("list: %v, %v", list, err)
	}
	c, err := s.Get(list[0].ID)
	if err != nil || c.CreatedAt.Format(time.RFC3339) != "2025-04-03T01:02:03+08:00" {
		t.Fatalf("lost timestamp: %+v, %v", c, err)
	}
}

func TestStorePreservesDamagedRecords(t *testing.T) {
	for _, data := range []string{"null", "{}", `{"id":"abc"}`} {
		t.Run(data, func(t *testing.T) {
			dir := t.TempDir()
			s, err := Open(dir)
			if err != nil {
				t.Fatal(err)
			}
			if err := s.writeLocked(&Conversation{ID: "abc", Title: "first", SpaceID: "work"}); err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(s.dir, "def.json")
			if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
				t.Fatal(err)
			}
			s, err = Open(dir)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := s.Rename("def", "changed"); err == nil {
				t.Error("renamed a damaged record")
			}
			if n, err := s.ReassignSpace("work", DefaultSpaceID); err == nil || n != 0 {
				t.Errorf("reassignment moved %d before detecting damage, err=%v", n, err)
			}
			if c, err := s.Get("abc"); err != nil || c.Title != "first" || c.SpaceID != "work" {
				t.Errorf("unrelated record changed: %+v, err=%v", c, err)
			}
			if got, err := os.ReadFile(path); err != nil || string(got) != data {
				t.Errorf("damaged input was rewritten: %q, %v", got, err)
			}
		})
	}
}

func TestExportCannotReplaceStoreRecord(t *testing.T) {
	s := newStore(t)
	c := mustConvo(t, s, "", Message{Role: "user", Content: "unchanged"})
	path := filepath.Join(s.dir, c.ID+".json")
	if err := s.Export(path, ExportOptions{}); err == nil {
		t.Fatal("export targeted a live conversation")
	}
	if got, err := s.Get(c.ID); err != nil || got.ID != c.ID || len(got.Messages) != 1 {
		t.Fatalf("original lost: %+v, %v", got, err)
	}
}

func TestExportDuringImport(t *testing.T) {
	s := newStore(t)
	dir := t.TempDir()
	input := filepath.Join(dir, "input.json")
	const batch = 12
	data := `{"version":1,"conversations":[` + strings.Repeat(`{"title":"a"},`, batch-1) + `{"title":"b"}]}`
	if err := os.WriteFile(input, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	start := make(chan struct{})
	var wg sync.WaitGroup
	wg.Go(func() {
		<-start
		if n, err := s.Import(input); err != nil || n != batch {
			t.Errorf("import: %d, %v", n, err)
		}
	})
	for i := range 8 {
		wg.Go(func() {
			<-start
			out := filepath.Join(dir, fmt.Sprintf("snapshot-%d.json", i))
			if err := s.Export(out, ExportOptions{}); err != nil {
				t.Error(err)
				return
			}
			var snapshot struct {
				Count         int
				Conversations []Conversation
			}
			if err := json.Unmarshal(loadFile(out), &snapshot); err != nil {
				t.Error(err)
				return
			}
			if snapshot.Count != len(snapshot.Conversations) || (snapshot.Count != 0 && snapshot.Count != batch) {
				t.Errorf("partial snapshot: count=%d, actual=%d", snapshot.Count, len(snapshot.Conversations))
			}
		})
	}
	close(start)
	wg.Wait()
	if list, err := s.List(); err != nil || len(list) != batch {
		t.Fatalf("final count=%d, err=%v", len(list), err)
	}
}
