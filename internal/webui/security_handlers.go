package webui

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"gleam/internal/agent"
	"gleam/internal/harness/safety"
)

// toolTLP is a coarse local sensitivity label, not an external classification
// standard. It supports audit filtering based on customer, contract, or ledger
// data access, private local data, and outbound network requests.
func toolTLP(tool string) string {
	switch tool {
	case "finance.reconcile_csv", "legal.review_contract", "accounting.cross_ledger_check",
		"desktop.clipboard.read":
		return "red"
	case "web.fetch":
		return "amber"
	case "reply":
		return "green"
	default:
		// Local file, shell, schedule, and memory tools vary by arguments.
		return "amber"
	}
}

func (s *Server) handleSecurityAudit(w http.ResponseWriter, r *http.Request) {
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 200 {
			limit = n
		}
	}
	tlpFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("tlp")))
	var entries []map[string]any
	var lastAppendErr string
	var lastSyncWarning string
	var auditHalted bool
	if s.Agent != nil && s.Agent.Gate != nil {
		for _, e := range s.Agent.Gate.RecentAudit(limit) {
			tlp := toolTLP(e.Tool)
			if tlpFilter != "" && tlpFilter != "all" && tlpFilter != tlp {
				continue
			}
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
				// Legacy records predating the hash chain have empty hash fields.
				"hash":      e.Hash,
				"prev_hash": e.PrevHash,
				// TLP is a local filtering label, not an official compliance rating.
				"tlp": tlp,
			})
		}
		// Surface append failures instead of hiding them in memory.
		if err := s.Agent.Gate.LastAppendError(); err != nil {
			lastAppendErr = err.Error()
		}
		// A sync warning follows a successful write and hash-chain update; unlike
		// an append failure, it does not mean the record is absent from disk.
		if err := s.Agent.Gate.LastSyncWarning(); err != nil {
			lastSyncWarning = err.Error()
		}
		// A halted chain must be visible: new approvals are not being appended
		// until the failed append is repaired.
		if s.Agent.Gate.AuditHalted() {
			auditHalted = true
		}
	}
	if entries == nil {
		entries = []map[string]any{}
	}
	resp := map[string]any{"count": len(entries), "entries": entries}
	if lastAppendErr != "" {
		resp["last_append_error"] = lastAppendErr
	}
	if lastSyncWarning != "" {
		resp["last_sync_warning"] = lastSyncWarning
	}
	if auditHalted {
		resp["audit_halted"] = true
	}
	writeJSON(w, http.StatusOK, resp)
}

// handleSecurityAuditVerify recomputes the hash chain on every call.
//
// Verification boundaries:
//   - Configured files use strict loading; any malformed line fails verification.
//   - Memory is used only when no file is configured, never after a file read failure.
//   - Passing proves consistency among checked records, not the absence of whole-record
//     truncation at either end; there is no external anchor.
func (s *Server) handleSecurityAuditVerify(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil || s.Agent.Gate == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "checked": 0, "source": "none", "note": "审计组件未初始化"})
		return
	}
	path := s.Agent.Gate.AuditPath()
	var (
		entries []safety.AuditEntry
		source  string
	)
	if path != "" {
		loaded, err := safety.LoadAuditLogStrict(path)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok": false, "checked": 0, "source": "file",
				"note": fmt.Sprintf("配置的审计文件读取失败，无法校验：%v", err),
			})
			return
		}
		entries, source = loaded, "file"
	} else {
		entries, source = s.Agent.Gate.RecentAudit(200), "memory"
	}
	// Both loaders return newest first; VerifyAuditChain requires chronological order.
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
		note = fmt.Sprintf(
			"%d 条记录彼此哈希一致，检查范围内未发现被篡改痕迹；"+
				"本次校验无法确认文件开头或结尾是否有记录被整条移除。", result.Checked)
		if source == "memory" {
			note = "未配置落盘审计文件，本次仅校验内存中最近的记录，重启后这些记录不可复查。" + note
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": result.OK, "checked": result.Checked, "broken_at": result.BrokenAt, "note": note, "source": source,
	})
}

// handleSecurityRoleScope compares declared and observed role tools from archived
// tasks, alongside explicit user permission overrides. Drift describes observed
// calls, not inferred risk.
func (s *Server) handleSecurityRoleScope(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil {
		writeJSON(w, http.StatusOK, map[string]any{"roles": []any{}, "overrides": []any{}})
		return
	}
	limit := 200
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 500 {
			limit = n
		}
	}
	report, skipped, err := agent.RoleScopeReport(s.Agent.Config().DataDir, limit)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "角色范围统计失败：%v", err)
		return
	}
	overrides := []map[string]any{}
	if s.Agent.Gate != nil {
		for name, perm := range s.Agent.Gate.ListToolPermissionOverrides() {
			overrides = append(overrides, map[string]any{"tool": name, "permission": perm.String()})
		}
	}
	if report == nil {
		report = []agent.RoleScopeEntry{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"roles": report, "scanned_skipped": skipped, "overrides": overrides,
	})
}
