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
	var lastAppendErr string
	var lastSyncWarning string
	var auditHalted bool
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
		// 落盘失败不该只悄悄留在内存里：暴露出来，让调用方至少能提示用户
		// "审计留痕最近写盘失败过"，而不是假装一切正常。
		if err := s.Agent.Gate.LastAppendError(); err != nil {
			lastAppendErr = err.Error()
		}
		// Sync 失败和真正的写失败严重程度不同——这条记录已经真实写入文件、
		// 推进了哈希链，只是没能确认"硬件断电也不丢"这层更强的持久化
		// 保证，单独暴露，不要和 last_append_error 混在一起误导用户。
		if err := s.Agent.Gate.LastSyncWarning(); err != nil {
			lastSyncWarning = err.Error()
		}
		// AuditHalted 为真代表上一次追加失败还没被自动修复——新审批
		// 记录暂时没在往哈希链里真正累积，这个状态必须让用户看得到，
		// 而不是只在服务端日志里留个痕迹。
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

// handleSecurityAuditVerify 对哈希链做真实的重新计算校验，不是读一个预先
// 存好的"已验证"标记位——每次调用都重新算一遍。
//
// 两条诚实边界（均来自真实审查意见，不是自己编的免责声明）：
//  1. 配置了落盘文件时，只用严格加载器读取；任何一行解析失败都直接报告
//     校验失败，绝不悄悄跳过坏行后对剩余部分说"通过"。
//  2. 没有配置落盘文件时，才退回到内存里最近的记录，并在结果里诚实标注
//     来源是 memory——不会在文件读不出来的时候悄悄切换过去，让"文件读
//     不出来"和"校验通过"被混在一起报告。
//  3. 校验通过时的措辞只覆盖"检查过的这段记录彼此哈希一致"，不断言
//     "没有任何记录被整条删除"——本校验没有外部锚点，无法确认文件开头
//     或结尾是否有记录被整条移除，必须把这条边界写进结果里。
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
	// LoadAuditLogStrict 与 RecentAudit 都按"最新在前"返回；VerifyAuditChain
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
