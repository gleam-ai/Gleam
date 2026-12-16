package conversation

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"gleam/internal/atomicfile"
)

// ExportOptions configures how conversations are exported.
type ExportOptions struct {
	IncludeMetadata bool   // include created/updated timestamps
	SpaceID         string // export only conversations with this SpaceID
	Limit           int    // max conversations to export
}

// Export exports conversations to a JSON file.
func (s *Store) Export(path string, opts ExportOptions) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	// A JSON backup in the live store would itself be read as a conversation
	// on the next scan. Compare directory identities to cover aliases.
	dest, err := os.Stat(filepath.Dir(path))
	if err != nil {
		return fmt.Errorf("检查导出目录失败：%w", err)
	}
	store, err := os.Stat(s.dir)
	if err != nil {
		return fmt.Errorf("检查会话目录失败：%w", err)
	}
	if os.SameFile(dest, store) && strings.EqualFold(filepath.Ext(path), ".json") {
		return fmt.Errorf("请在会话存储目录之外保存 JSON 备份")
	}
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return fmt.Errorf("读取会话目录失败：%w", err)
	}

	var exportList []*Conversation
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}

		if opts.Limit > 0 && len(exportList) >= opts.Limit {
			break
		}
		c, err := s.readLocked(filepath.Join(s.dir, e.Name()))
		if err != nil {
			return fmt.Errorf("导出中止，请检查会话 %s：%w", e.Name(), err)
		}

		// Apply filters
		if opts.SpaceID != "" && c.SpaceID != opts.SpaceID {
			continue
		}

		exportList = append(exportList, c)
	}

	// Create export structure
	exportData := map[string]interface{}{
		"version":       1,
		"count":         len(exportList),
		"conversations": exportList,
	}

	// Marshal to JSON
	out, err := json.MarshalIndent(exportData, "", "  ")
	if err != nil {
		return fmt.Errorf("编码导出数据失败：%w", err)
	}

	// Write to file
	if err := atomicfile.Write(path, out, 0o644); err != nil {
		return fmt.Errorf("写入导出文件失败：%w", err)
	}

	return nil
}

// Import imports conversations from a JSON file.
// The entire input is validated before writing. A storage error returns
// the number of conversations already written, so callers can resume.
func (s *Store) Import(path string) (int, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, fmt.Errorf("读取导入文件失败：%w", err)
	}

	var importData struct {
		Version       int                `json:"version"`
		Count         *int               `json:"count"`
		Conversations []*ConversationRaw `json:"conversations"`
	}

	if err := json.Unmarshal(data, &importData); err != nil {
		return 0, fmt.Errorf("解析导入数据失败：%w", err)
	}

	if importData.Version != 1 {
		return 0, fmt.Errorf("不支持的导入格式版本 %d", importData.Version)
	}

	// A v1 exporter encodes an empty store as count=0, conversations=null.
	if importData.Conversations == nil && importData.Count == nil {
		return 0, fmt.Errorf("备份中缺少 conversations 列表，请重新导出")
	}
	if count := importData.Count; count != nil && *count != len(importData.Conversations) {
		return 0, fmt.Errorf("备份声明 %d 条会话，实际 %d 条，请检查备份是否完整", *count, len(importData.Conversations))
	}
	pending := make([]Conversation, len(importData.Conversations))
	for i, cr := range importData.Conversations {
		if cr == nil {
			return 0, fmt.Errorf("第 %d 条会话为空，请检查备份", i+1)
		}
		created, err := importTime(cr.CreatedAt)
		if err != nil {
			return 0, fmt.Errorf("第 %d 条会话 created_at 无效：%w", i+1, err)
		}
		updated, err := importTime(cr.UpdatedAt)
		if err != nil {
			return 0, fmt.Errorf("第 %d 条会话 updated_at 无效：%w", i+1, err)
		}
		pending[i] = Conversation{
			ID: NewImportID(cr.Title), Title: cr.Title, SpaceID: cr.SpaceID,
			Messages: cr.Messages, CreatedAt: created, UpdatedAt: updated,
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range pending {
		if err := s.writeLocked(&pending[i]); err != nil {
			return i, fmt.Errorf("导入第 %d 条会话失败，已写入 %d 条，请检查存储目录后只重试剩余记录：%w", i+1, i, err)
		}
	}
	return len(pending), nil
}

// ConversationRaw is the JSON structure for importing conversations.
type ConversationRaw struct {
	ID        string      `json:"id"`
	Title     string      `json:"title"`
	SpaceID   string      `json:"space_id,omitempty"`
	Messages  []Message   `json:"messages"`
	CreatedAt interface{} `json:"created_at"`
	UpdatedAt interface{} `json:"updated_at"`
}

// Older backups may omit timestamps, but malformed values must not
// silently turn into zero times when the backup is restored.
func importTime(value any) (time.Time, error) {
	if value == nil || value == "" {
		return time.Time{}, nil
	}
	if text, ok := value.(string); ok {
		if t, err := time.Parse(time.RFC3339, text); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("请使用 RFC3339 时间格式")
}
