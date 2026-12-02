package agent

import "sort"

// RoleScopeEntry 是某个角色"声明工具范围"与"真实调用过的工具"的对照结果。
// Drift 不是风险判定，只是如实列出：这个角色名下的任务里，实际用到了
// roles.go 声明清单之外的工具。原因可能是角色设计本就宽松，也可能是
// 任务被用错角色执行——是否需要处理交给人看，本函数不下结论。
type RoleScopeEntry struct {
	RoleID    string   `json:"role_id"`
	RoleName  string   `json:"role_name"`
	Declared  []string `json:"declared"`
	Observed  []string `json:"observed"`
	Drift     []string `json:"drift,omitempty"`
	TaskCount int      `json:"task_count"`
}

// RoleScopeReport 扫描最近 limit 份已归档任务，按角色分组统计实际调用过
// 的工具，和 BuiltinRoles 里声明的 Tools 字段对照。只统计有角色归属的
// 任务；Tools 字段为空的角色（如 general）视为"不限定范围"，不参与
// drift 判定，只展示观察到的工具分布，避免把"本来就没设限"误报成异常。
func RoleScopeReport(dataDir string, limit int) ([]RoleScopeEntry, int, error) {
	archived, skipped, err := ListTaskResults(dataDir, limit)
	if err != nil {
		return nil, skipped, err
	}
	type acc struct {
		name      string
		declared  map[string]bool
		observed  map[string]bool
		taskCount int
	}
	byRole := map[string]*acc{}
	for _, g := range archived {
		if g == nil || g.Role == "" {
			continue
		}
		a, ok := byRole[g.Role]
		if !ok {
			role := FindRole(g.Role)
			declared := map[string]bool{}
			for _, t := range role.Tools {
				declared[t] = true
			}
			a = &acc{name: role.Name, declared: declared, observed: map[string]bool{}}
			byRole[g.Role] = a
		}
		a.taskCount++
		for _, st := range g.Steps {
			if st.Tool != "" {
				a.observed[st.Tool] = true
			}
		}
	}
	out := make([]RoleScopeEntry, 0, len(byRole))
	for roleID, a := range byRole {
		entry := RoleScopeEntry{RoleID: roleID, RoleName: a.name, TaskCount: a.taskCount}
		for t := range a.declared {
			entry.Declared = append(entry.Declared, t)
		}
		for t := range a.observed {
			entry.Observed = append(entry.Observed, t)
			if len(a.declared) > 0 && !a.declared[t] {
				entry.Drift = append(entry.Drift, t)
			}
		}
		sort.Strings(entry.Declared)
		sort.Strings(entry.Observed)
		sort.Strings(entry.Drift)
		out = append(out, entry)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].RoleID < out[j].RoleID })
	return out, skipped, nil
}
