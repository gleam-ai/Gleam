package conversation

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

// Full-text conversation search. Deliberately index-free: a single machine
// holds a few hundred conversation files at most, so a full scan finishes in
// milliseconds and buys "zero invalidation, live on every write" -- an index
// is the stateful burden here.

// SearchHit is one search match: a conversation plus match statistics and
// context excerpts.
type SearchHit struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	SpaceID         string    `json:"space_id,omitempty"`
	UpdatedAt       time.Time `json:"updated_at"`
	Count           int       `json:"count"`            // weighted hits, with title occurrences counted twice
	MatchedMessages []int     `json:"matched_messages"` // indexes of matching messages (0-based)
	Excerpts        []string  `json:"excerpts"`         // context excerpts, at most 3
}

const (
	searchDefaultLimit = 20
	searchMaxLimit     = 100
	// excerptRadius is how many characters the excerpt takes on each side of
	// the first matched term.
	excerptRadius = 60
	// maxExcerpts is how many excerpts one conversation may return.
	maxExcerpts = 3
)

// Search full-text searches every conversation. The query is split on
// whitespace into terms with AND semantics (every term must appear), matched
// case-insensitively as substrings against title + all message content (for
// Chinese this means whole-word containment). Ordering is deterministic:
// hit count desc, then updated time desc, then ID asc as the tiebreaker.
func (s *Store) Search(query string, limit int) ([]SearchHit, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return nil, fmt.Errorf("检索词不能为空")
	}
	terms := strings.Fields(strings.ToLower(query))
	if limit <= 0 {
		limit = searchDefaultLimit
	}
	if limit > searchMaxLimit {
		limit = searchMaxLimit
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, fmt.Errorf("读取会话目录失败: %w", err)
	}
	skipped := 0
	hits := make([]SearchHit, 0, 8)
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		c, err := s.readLocked(filepath.Join(s.dir, e.Name()))
		if err != nil {
			skipped++
			continue
		}
		hit, ok := matchConversation(c, terms)
		if !ok {
			continue
		}
		hit.SpaceID = c.SpaceID
		if hit.SpaceID == "" {
			hit.SpaceID = DefaultSpaceID
		}
		hits = append(hits, hit)
	}
	if skipped > 0 {
		slog.Warn("conversation.search.skip", "unreadable", skipped)
	}
	sort.Slice(hits, func(i, j int) bool {
		if hits[i].Count != hits[j].Count {
			return hits[i].Count > hits[j].Count
		}
		if !hits[i].UpdatedAt.Equal(hits[j].UpdatedAt) {
			return hits[i].UpdatedAt.After(hits[j].UpdatedAt)
		}
		return hits[i].ID < hits[j].ID
	})
	if len(hits) > limit {
		hits = hits[:limit]
	}
	return hits, nil
}

// A term may occur anywhere in the conversation, including a different
// message from the other terms. Only the title gets double weight.
func matchConversation(c *Conversation, terms []string) (SearchHit, bool) {
	ascii := true
	for _, term := range terms {
		if len(term) != utf8.RuneCountInString(term) {
			ascii = false
			break
		}
	}
	seen := make([]bool, len(terms))
	score := func(lower string) int {
		total := 0
		for i, term := range terms {
			if n := strings.Count(lower, term); n > 0 {
				seen[i] = true
				total += n
			}
		}
		return total
	}

	hit := SearchHit{ID: c.ID, Title: c.Title, UpdatedAt: c.UpdatedAt}
	if n := score(strings.ToLower(c.Title)); n > 0 {
		hit.Count = 2 * n
		hit.Excerpts = append(hit.Excerpts, "标题："+c.Title)
	}
	for i, m := range c.Messages {
		lower := lowerForSearch(m.Content, ascii)
		n := score(lower)
		if n == 0 {
			continue
		}
		hit.Count += n
		hit.MatchedMessages = append(hit.MatchedMessages, i)
		if len(hit.Excerpts) < maxExcerpts {
			hit.Excerpts = append(hit.Excerpts,
				fmt.Sprintf("消息#%d（%s）：%s", i, m.Role, excerpt(m.Content, lower, terms)))
		}
	}
	for _, found := range seen {
		if !found {
			return SearchHit{}, false
		}
	}
	return hit, hit.Count > 0
}

// Only U+0130 and U+212A lowercase from non-ASCII to ASCII. For ASCII queries the
// rest of a UTF-8 message can stay untouched, including its byte offsets.
func lowerForSearch(s string, ascii bool) string {
	if !ascii || strings.Contains(s, "İ") || strings.Contains(s, "K") {
		return strings.ToLower(s)
	}
	var buf strings.Builder
	start := 0
	for i := 0; i < len(s); i++ {
		if c := s[i]; c >= 'A' && c <= 'Z' {
			if start == 0 {
				buf.Grow(len(s))
			}
			buf.WriteString(s[start:i])
			buf.WriteByte(c + 'a' - 'A')
			start = i + 1
		}
	}
	if start == 0 {
		return s
	}
	buf.WriteString(s[start:])
	return buf.String()
}

func excerpt(content, lower string, terms []string) string {
	best := len(lower)
	for _, term := range terms {
		if i := strings.Index(lower, term); i >= 0 {
			best = min(best, i)
		}
	}
	// Case folding may change the byte offset but preserves the rune count.
	center := utf8.RuneCountInString(lower[:best])
	// Walk only as far as the right edge. A message can be much larger
	// than the returned window.
	start, end := 0, len(content)
	pos := 0
	for offset := range content {
		if pos == center-excerptRadius {
			start = offset
		}
		if pos == center+excerptRadius {
			end = offset
			break
		}
		pos++
	}
	out := content[start:end]
	if start > 0 {
		out = "…" + out
	}
	if end < len(content) {
		out += "…"
	}
	return strings.TrimSpace(stripNewlines(out))
}
