package agent

import "sort"

// RoleScopeEntry compares a role's declared tools with those observed in its tasks.
// Drift reports observed tools outside that declaration; it is not a risk verdict.
type RoleScopeEntry struct {
	RoleID    string   `json:"role_id"`
	RoleName  string   `json:"role_name"`
	Declared  []string `json:"declared"`
	Observed  []string `json:"observed"`
	Drift     []string `json:"drift,omitempty"`
	TaskCount int      `json:"task_count"`
}

// RoleScopeReport groups observed tool calls from the latest limit archived tasks
// by role and compares them with BuiltinRoles. Roles with an empty tool list are
// unbounded, so their observed tools are reported without drift.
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
			declared := map[string]bool{}
			name := g.Role
			// FindRole falls back to the first builtin role for unknown IDs.
			// Do not attribute its tool list to a removed or renamed role.
			if HasRole(g.Role) {
				role := FindRole(g.Role)
				name = role.Name
				for _, t := range role.Tools {
					declared[t] = true
				}
			}
			a = &acc{name: name, declared: declared, observed: map[string]bool{}}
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
