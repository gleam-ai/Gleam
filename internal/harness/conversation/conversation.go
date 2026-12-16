package conversation

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"gleam/internal/atomicfile"
	"gleam/pkg/types"
)

var (
	ErrInvalidID = errors.New("非法会话 ID")
	ErrNotFound  = errors.New("会话不存在")
)

type Message struct {
	Role      string    `json:"role"`
	Content   string    `json:"content"`
	TaskID    string    `json:"task_id,omitempty"`
	Mode      string    `json:"mode,omitempty"`
	Status    string    `json:"status,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

type Conversation struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	SpaceID   string    `json:"space_id,omitempty"`
	Messages  []Message `json:"messages"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Summary struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	SpaceID   string    `json:"space_id,omitempty"`
	Preview   string    `json:"preview"`
	Count     int       `json:"count"`
	UpdatedAt time.Time `json:"updated_at"`
}

const maxTitleRunes = 24

const DefaultSpaceID = "default"

type Store struct {
	dir string
	mu  sync.Mutex
}

func Open(dataDir string) (*Store, error) {
	dir := filepath.Join(dataDir, "conversations")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("创建会话目录失败: %w", err)
	}
	s := &Store{dir: dir}
	if err := s.migrateLegacy(); err != nil {
		return nil, fmt.Errorf("迁移历史会话失败: %w", err)
	}
	return s, nil
}

func (s *Store) migrateLegacy() error {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return err
	}
	skipped := 0
	failed := 0
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		path := filepath.Join(s.dir, e.Name())
		c, err := s.readLocked(path)
		if err != nil {
			skipped++
			continue
		}
		if strings.TrimSpace(c.SpaceID) != "" {
			continue
		}
		c.SpaceID = DefaultSpaceID
		if err := writeConversation(path, c); err != nil {
			failed++
		}
	}
	if failed > 0 {
		slog.Warn("conversation.migrate.failed", "unwritten", failed)
	}
	if skipped > 0 {
		slog.Warn("conversation.migrate.skip", "unreadable", skipped)
	}
	return nil
}

func (s *Store) path(id string) (string, error) {
	if id == "" || strings.ContainsAny(id, `/\`) || id != strings.Map(safeRune, id) {
		return "", ErrInvalidID
	}
	return filepath.Join(s.dir, id+".json"), nil
}

func safeRune(r rune) rune {
	if (r >= 'a' && r <= 'f') || (r >= '0' && r <= '9') {
		return r
	}
	return -1
}

func NewImportID(_ string) string {
	return types.NewID()
}

func (s *Store) Create(spaceIDs ...string) (*Conversation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	spaceID := DefaultSpaceID
	if len(spaceIDs) > 0 && strings.TrimSpace(spaceIDs[0]) != "" {
		spaceID = strings.TrimSpace(spaceIDs[0])
	}
	now := time.Now()
	c := &Conversation{ID: types.NewID(), Title: "新对话", SpaceID: spaceID, CreatedAt: now, UpdatedAt: now}
	if err := s.writeLocked(c); err != nil {
		return nil, err
	}
	return c, nil
}

func (s *Store) Get(id string) (*Conversation, error) {
	p, err := s.path(id)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readLocked(p)
}

func (s *Store) List(spaceIDs ...string) ([]Summary, error) {
	filter := ""
	if len(spaceIDs) > 0 {
		filter = strings.TrimSpace(spaceIDs[0])
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, fmt.Errorf("读取会话目录失败: %w", err)
	}
	var out []Summary
	skipped := 0
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		c, err := s.readLocked(filepath.Join(s.dir, e.Name()))
		if err != nil {
			skipped++
			continue
		}
		sid := c.SpaceID
		if sid == "" {
			sid = DefaultSpaceID
		}
		if filter != "" && sid != filter {
			continue
		}
		summary := summarize(c)
		summary.SpaceID = sid
		out = append(out, summary)
	}
	if skipped > 0 {
		slog.Warn("conversation.list.skip", "unreadable", skipped)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func (s *Store) CountBySpace() (map[string]int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, err
	}
	counts := map[string]int{}
	skipped := 0
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		c, err := s.readLocked(filepath.Join(s.dir, e.Name()))
		if err != nil {
			skipped++
			continue
		}
		sid := c.SpaceID
		if sid == "" {
			sid = DefaultSpaceID
		}
		counts[sid]++
	}
	if skipped > 0 {
		slog.Warn("conversation.count.skip", "unreadable", skipped)
	}
	return counts, nil
}

func (s *Store) ReassignSpace(fromID, toID string) (int, error) {
	if strings.TrimSpace(toID) == "" {
		toID = DefaultSpaceID
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return 0, err
	}
	// Validate the source before moving anything. The caller deletes the
	// space only after a successful move. An I/O error is safe to retry
	// because already moved records no longer belong to the source.
	var pending []*Conversation
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		p := filepath.Join(s.dir, e.Name())
		c, err := s.readLocked(p)
		if err != nil {
			return 0, fmt.Errorf("尚未迁移会话，请检查 %s 后重试：%w", e.Name(), err)
		}
		sid := c.SpaceID
		if sid == "" {
			sid = DefaultSpaceID
		}
		if sid == fromID {
			pending = append(pending, c)
		}
	}
	for moved, c := range pending {
		c.SpaceID = toID
		c.UpdatedAt = time.Now()
		if err := s.writeLocked(c); err != nil {
			return moved, fmt.Errorf("已迁移 %d 条会话，写入 %s 失败：%w", moved, c.ID, err)
		}
	}
	return len(pending), nil
}

func (s *Store) Append(id string, msg Message) (*Conversation, error) {
	p, err := s.path(id)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	c, err := s.readLocked(p)
	if err != nil {
		return nil, err
	}
	if msg.CreatedAt.IsZero() {
		msg.CreatedAt = time.Now()
	}
	c.Messages = append(c.Messages, msg)
	c.UpdatedAt = msg.CreatedAt
	if (c.Title == "" || c.Title == "新对话") && msg.Role == "user" {
		c.Title = titleFrom(msg.Content)
	}
	if err := s.writeLocked(c); err != nil {
		return nil, err
	}
	return c, nil
}

func (s *Store) Rename(id, title string) (*Conversation, error) {
	p, err := s.path(id)
	if err != nil {
		return nil, err
	}
	title = strings.TrimSpace(strings.ReplaceAll(title, "\n", " "))
	if title == "" {
		title = "未命名对话"
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	c, err := s.readLocked(p)
	if err != nil {
		return nil, err
	}
	c.Title = truncate(title, maxTitleRunes)
	c.UpdatedAt = time.Now()
	if err := s.writeLocked(c); err != nil {
		return nil, err
	}
	return c, nil
}

func (s *Store) Delete(id string) error {
	p, err := s.path(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.Remove(p); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("删除会话失败: %w", err)
	}
	return nil
}

func (s *Store) readLocked(p string) (*Conversation, error) {
	b, err := os.ReadFile(p)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("读取会话失败: %w", err)
	}
	var c Conversation
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, fmt.Errorf("会话文件损坏: %w", err)
	}
	// A later write uses the embedded ID. Never let a stale or empty ID
	// redirect that write to another record, including during migration.
	if expected, err := s.path(c.ID); err != nil || expected != p {
		return nil, fmt.Errorf("会话 ID 与文件名不一致，请检查原始文件：%w", ErrInvalidID)
	}
	return &c, nil
}

func (s *Store) writeLocked(c *Conversation) error {
	path, err := s.path(c.ID)
	if err != nil {
		return err
	}
	return writeConversation(path, c)
}

func writeConversation(path string, c *Conversation) error {
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return fmt.Errorf("编码会话失败: %w", err)
	}
	if err := atomicfile.Write(path, b, 0o644); err != nil {
		return fmt.Errorf("写入会话失败: %w", err)
	}
	return nil
}

func summarize(c *Conversation) Summary {
	sum := Summary{ID: c.ID, Title: c.Title, Count: len(c.Messages), UpdatedAt: c.UpdatedAt}
	if len(c.Messages) > 0 {
		last := c.Messages[len(c.Messages)-1]
		sum.Preview = truncate(strings.TrimSpace(stripNewlines(last.Content)), 40)
	}
	return sum
}

func titleFrom(content string) string {
	return truncate(strings.TrimSpace(stripNewlines(content)), maxTitleRunes)
}

func stripNewlines(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' || r == '\t' {
			return ' '
		}
		return r
	}, s)
}

func truncate(s string, n int) string {
	if n <= 0 {
		return ""
	}
	cut, count := 0, 0
	for i := range s {
		if count == n {
			return s[:cut] + "…"
		}
		if count == n-1 {
			cut = i
		}
		count++
	}
	return s
}
