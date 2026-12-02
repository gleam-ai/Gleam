package webui

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"gleam/internal/agent"
	"gleam/internal/harness/safety"
)

// toolTLP 是我们自己对工具类别敏感度的判断，不是任何外部数据分级标准
// （如 Purview TLP）的复制——目的是给审计时间轴里已经真实发生的调用
// 贴一个粗粒度标签，方便按敏感度筛选，而不是凭空发明一套"数据分级"
// 场景。分级依据：是否直接触碰客户/合同/账套身份数据、是否读取剪贴板
// 这类内容不可预知的本机私有数据、是否对外发起网络请求。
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
		// file.*/shell.*/schedule.*/memory.* 等：留在本机，具体敏感度因
		// 参数而异，无法只凭工具名一刀切，归入默认档而不是臆断。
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
				// hash/prev_hash 是哈希链功能补充的真实字段，早于该功能的历史
				// 记录没有值，前端据此区分"链外历史"与"可验证"两种状态。
				"hash":      e.Hash,
				"prev_hash": e.PrevHash,
				// tlp 是本文件自定义的粗粒度敏感度标签，仅用于筛选展示，
				// 不是任何官方合规分级结果。
				"tlp": tlp,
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

// handleSecurityRoleScope 对照每个角色在 roles.go 里声明的工具范围，和
// 最近归档任务里这个角色实际调用过的工具——落差（drift）是真实发生过
// 的调用，不是推测。同时附上用户手动调整过的工具权限覆盖（策略覆盖），
// 两者合起来是银行垂类原型里"Agent 权限治理"场景在单机单用户架构下
// 的诚实对应版本：没有多租户、没有具名身份目录，只有"这个角色本该做
// 什么、实际做了什么"。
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
