package webui

import (
	"fmt"
	"net/http"
	"strconv"

	"gleam/internal/harness/safety"
)

func (s *Server) handleSecurityAudit(w http.ResponseWriter, r *http.Request) {
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 200 {
			limit = n
		}
	}
	var entries []map[string]any
	if s.Agent != nil && s.Agent.Gate != nil {
		for _, e := range s.Agent.Gate.RecentAudit(limit) {
			entries = append(entries, map[string]any{
				"time":       e.Time,
				"tool":       e.Tool,
				"request_id": e.RequestID,
				"risk":       e.Risk,
				"action":     e.Action,
				"reason":     e.Reason,
				"detail":     e.Detail,
				"result":     e.Result,
				"elapsed_ms": e.ElapsedMS,
				// hash/prev_hash 是哈希链功能补充的真实字段，早于该功能的历史
				// 记录没有值，前端据此区分"链外历史"与"可验证"两种状态。
				"hash":      e.Hash,
				"prev_hash": e.PrevHash,
			})
		}
	}
	if entries == nil {
		entries = []map[string]any{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"count": len(entries), "entries": entries})
}

// handleSecurityAuditVerify 对哈希链做真实的重新计算校验，不是读一个预先
// 存好的"已验证"标记位——每次调用都重新算一遍。
func (s *Server) handleSecurityAuditVerify(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil || s.Agent.Gate == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "checked": 0, "note": "审计组件未初始化"})
		return
	}
	var entries []safety.AuditEntry
	if path := s.Agent.Gate.AuditPath(); path != "" {
		if loaded, err := safety.LoadAuditLog(path, 0); err == nil {
			entries = loaded
		}
	}
	if entries == nil {
		entries = s.Agent.Gate.RecentAudit(200)
	}
	// LoadAuditLog 与 RecentAudit 都按"最新在前"返回；VerifyAuditChain
	// 要求按时间正序输入，这里原地反转一次。
	for i, j := 0, len(entries)-1; i < j; i, j = i+1, j-1 {
		entries[i], entries[j] = entries[j], entries[i]
	}
	result := safety.VerifyAuditChain(entries)
	var note string
	switch {
	case result.Checked == 0:
		note = "没有可验证的带哈希记录（可能全部是哈希链功能上线前的历史数据）"
	case !result.OK:
		note = fmt.Sprintf("从正序第 %d 条起哈希对不上；不代表一定是这一条被改——也可能是它之前的记录被动过", result.BrokenAt+1)
	default:
		note = fmt.Sprintf("%d 条记录哈希链验证通过，未发现被篡改痕迹", result.Checked)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": result.OK, "checked": result.Checked, "broken_at": result.BrokenAt, "note": note,
	})
}
