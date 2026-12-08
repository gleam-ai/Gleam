package safety

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"gleam/internal/tools/toolutil"
	"gleam/pkg/types"
)

type Gate struct {
	mu              sync.RWMutex
	Mode            string
	TrustedTools    map[string]bool
	TrustedPaths    []string
	WorkspaceRoots  []string
	ApprovalTimeout time.Duration
	toolPerm        map[string]types.Permission
	sessionTrusted  map[string]bool
	auditMu         sync.Mutex
	audit           []AuditEntry
	auditPath       string
	// lastHash is read and written only while holding auditMu.
	lastHash string
	// Failed appends do not advance lastHash, which would reference a hash
	// absent from disk. Retain them outside the chain for investigation and recovery.
	lastAppendErr error
	failedAppends []AuditEntry
	// lastSyncWarning tracks writes not confirmed durable by Sync, separately
	// from appends that never entered the file and must stop the chain.
	lastSyncWarning error
	// pendingRecoveryOffset is the pre-write file size used as the truncation
	// point. Until Record repairs the incomplete append, new records must not
	// advance the chain across the gap.
	pendingRecovery       *AuditEntry
	pendingRecoveryOffset int64
	pendingMu             sync.Mutex
	pending               []PendingApproval
	pendingPath           string
}

func New(mode string, trustedTools, trustedPaths, workspaceRoots []string, approvalTimeout time.Duration) *Gate {
	if mode == "" {
		mode = "auto"
	}
	if approvalTimeout <= 0 {
		approvalTimeout = 5 * time.Minute
	}
	tt := map[string]bool{}
	for _, t := range trustedTools {
		tt[t] = true
	}
	var tp []string
	addPath := func(p string) {
		if p == "" {
			return
		}
		if abs, err := filepath.Abs(p); err == nil {
			tp = append(tp, filepath.Clean(abs))
		} else {
			tp = append(tp, filepath.Clean(p))
		}
	}
	for _, p := range trustedPaths {
		addPath(p)
	}
	for _, p := range workspaceRoots {
		addPath(p)
	}
	return &Gate{
		Mode:            mode,
		TrustedTools:    tt,
		TrustedPaths:    tp,
		WorkspaceRoots:  workspaceRoots,
		ApprovalTimeout: approvalTimeout,
		toolPerm:        map[string]types.Permission{},
		sessionTrusted:  map[string]bool{},
	}
}

// sessionTrustTools is the allowlist of sensitive tools that are trusted for
// the rest of the session after one approval. They reach the network or read
// local private data, but repeated use does not widen the blast radius; a
// prompt every time only trains the user to click allow. File writes are not
// on the list: permanent approval would turn an overreach into silent
// behavior.
var sessionTrustTools = map[string]bool{
	"web.fetch":              true,
	"desktop.clipboard.read": true,
	"memory.save":            true,
	"prompt.run":             true,
	"agent.delegate":         true,
	// computer_use's screenshot action is downgraded to L1 via its
	// PermissionForArgs (see internal/agent/tools/cua); trusting the tool for
	// the session only ever reaches that downgraded case. click/type_text/
	// open_app stay at the tool's L2 default, which this map cannot bypass --
	// risk=="high" returns mandatory approval before the trusted-tool check
	// in evaluate() is even reached.
	"computer_use": true,
	// Same split for browser_use (internal/tools/browser): navigate/read/
	// screenshot/close are downgraded to L1 via PermissionForArgs and can be
	// trusted for the session once approved; click/type stay at L2 and this
	// map cannot reach them for the same reason as computer_use above.
	"browser_use": true,
}

func (g *Gate) CanTrustForSession(name string) bool {
	return sessionTrustTools[name]
}

// TrustForSession applies only to allowlisted tools and reports whether the
// trust was actually recorded.
func (g *Gate) TrustForSession(name string) bool {
	if !g.CanTrustForSession(name) {
		return false
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	g.sessionTrusted[name] = true
	return true
}

type Decision struct {
	NeedApproval bool
	Risk         string
	Reason       string
	// Blocked marks an L3 hard block: the Gate refuses the call outright and
	// no approval channel exists for it. A caller must never route a Blocked
	// decision through the approval flow -- check this before NeedApproval.
	Blocked bool
	// Approved paths become exact execution roots, never their parent directories.
	Outside []string
}

type AuditEntry struct {
	Time        time.Time `json:"time"`
	Tool        string    `json:"tool"`
	RequestID   string    `json:"request_id,omitempty"`
	Risk        string    `json:"risk"`
	Action      string    `json:"action"`
	Reason      string    `json:"reason"`
	Detail      string    `json:"detail,omitempty"`
	Result      string    `json:"result,omitempty"`
	ElapsedMS   int64     `json:"elapsed_ms,omitempty"`
	Egress      string    `json:"egress,omitempty"`
	EgressBytes int       `json:"egress_bytes,omitempty"`
	// Hash/PrevHash form a verifiable chain: Hash covers PrevHash and the
	// remaining fields, so modifying or deleting a record breaks later links.
	// Pre-chain history lacks these fields and is excluded from verification.
	Hash     string `json:"hash,omitempty"`
	PrevHash string `json:"prev_hash,omitempty"`
}

const auditCap = 200

type modeKey struct{}

func WithMode(ctx context.Context, mode string) context.Context {
	if mode == "" {
		return ctx
	}
	return context.WithValue(ctx, modeKey{}, mode)
}

func (g *Gate) Evaluate(t types.Tool, args map[string]any) Decision {
	return g.evaluate(context.Background(), t, args, false)
}

func (g *Gate) EvaluateStep(t types.Tool, args map[string]any, preApproved bool) Decision {
	return g.evaluate(context.Background(), t, args, preApproved)
}

func (g *Gate) EvaluateStepIn(ctx context.Context, t types.Tool, args map[string]any, preApproved bool) Decision {
	return g.evaluate(ctx, t, args, preApproved)
}

func (g *Gate) evaluate(ctx context.Context, t types.Tool, args map[string]any, preApproved bool) Decision {
	perm := g.permissionFor(t, args)
	paths := g.pathsOf(ctx, t, args)
	// L3 hard block runs before anything else and before the permission
	// class is even consulted: it has no approval channel, so it cannot be
	// softened by preApproved, session trust, or a tool's own declared
	// class. Read and write are both covered here -- unlike filterSensitive
	// below (which still allows access after one approval, e.g. editing a
	// legitimate .env), everything matched here has no legitimate reason
	// for an agent to touch at all.
	if blocked := g.filterForbidden(ctx, paths); len(blocked) > 0 {
		return Decision{Blocked: true, Risk: "blocked", Reason: "触碰系统禁止访问的路径（无审批通道）：" + briefPaths(blocked)}
	}
	if ca, ok := t.(types.CommandAware); ok {
		if cmd := strings.TrimSpace(ca.Command(args)); cmd != "" {
			if why := forbiddenCommand(cmd); why != "" {
				return Decision{Blocked: true, Risk: "blocked", Reason: "命令被硬性拦截（无审批通道）：" + why}
			}
		}
	}
	// A tool that declares PermissionForbidden itself must be refused the
	// same way a path/command hard-block is -- never softened by
	// preApproved, session trust, or falling through to the "medium risk"
	// default below. No current tool returns this (the real L3 enforcement
	// is the two checks above), but the class's own contract promises no
	// approval channel exists for it, so a future tool returning it must
	// not silently slip through here.
	if perm == types.PermissionForbidden {
		return Decision{Blocked: true, Risk: "blocked", Reason: fmt.Sprintf("工具 %s 的权限等级为禁止访问（L3），没有审批通道", t.Name())}
	}
	outside := g.filterOutside(ctx, paths)
	sensitive := g.filterSensitive(ctx, paths)

	if perm == types.PermissionReadOnly {
		if len(outside) == 0 && len(sensitive) == 0 {
			return Decision{NeedApproval: false, Risk: "low", Reason: "只读操作"}
		}
		// Reading outside the workspace is still a data-access decision: the
		// user picks a workspace, not "whatever path the model names". Ask
		// once here; approval widens the read boundary for this task. A whole
		// plan already approved with the same paths is that one answer.
		if preApproved && len(sensitive) == 0 {
			return Decision{NeedApproval: false, Risk: "medium", Reason: "计划已获用户批准", Outside: outside}
		}
		all := mergePaths(outside, sensitive)
		reason := "只读访问工作区外的路径：" + briefPaths(outside)
		switch {
		case len(sensitive) > 0 && len(outside) > 0:
			reason = "只读访问工作区外或敏感文件：" + briefPaths(all)
		case len(sensitive) > 0:
			reason = "读取敏感文件需要确认：" + briefPaths(sensitive)
		}
		return Decision{NeedApproval: true, Risk: "medium", Reason: reason, Outside: all}
	}

	g.mu.RLock()
	trustedTool := g.TrustedTools[t.Name()] || g.sessionTrusted[t.Name()]
	mode := g.Mode
	g.mu.RUnlock()
	if requested, ok := ctx.Value(modeKey{}).(string); ok {
		mode = requested
	}

	risk := "medium"
	if perm == types.PermissionFullAccess {
		risk = "high"
	}

	if risk == "high" {
		return Decision{NeedApproval: true, Risk: risk, Reason: "高风险操作，必须人工确认", Outside: outside}
	}

	if trustedTool && len(outside) == 0 && len(sensitive) == 0 {
		return Decision{NeedApproval: false, Risk: risk, Reason: fmt.Sprintf("工具 %s 在信任白名单中", t.Name())}
	}

	if preApproved && len(sensitive) == 0 {
		return Decision{NeedApproval: false, Risk: risk, Reason: "计划已获用户批准", Outside: outside}
	}

	if mode == "plan_first" || mode == "interactive" {
		return Decision{NeedApproval: true, Risk: risk, Reason: fmt.Sprintf("%s 模式下所有写操作都需要确认", mode), Outside: outside}
	}

	if _, ok := t.(types.PathAware); ok {
		if len(paths) == 0 {
			return Decision{NeedApproval: true, Risk: risk, Reason: "无法确认操作路径，需要人工确认"}
		}
		if len(outside) > 0 || len(sensitive) > 0 {
			all := mergePaths(outside, sensitive)
			reason := "路径在工作区外：" + briefPaths(outside)
			switch {
			case len(sensitive) > 0 && len(outside) > 0:
				reason = "路径在工作区外或属于敏感文件：" + briefPaths(all)
			case len(sensitive) > 0:
				reason = "敏感文件需要确认：" + briefPaths(sensitive)
			}
			return Decision{NeedApproval: true, Risk: risk, Reason: reason, Outside: all}
		}
		return Decision{NeedApproval: false, Risk: risk, Reason: "操作路径均在信任路径内"}
	}
	// No paths to inspect means the prompt cannot be narrowed, so it stays.
	// "Full access" lifts the path restriction, it does not lift the one-time
	// confirmation for tools that read private data (clipboard) or reach the
	// network. Those become quiet after the first approval via TrustForSession,
	// so say so: otherwise the prompt reads like it will repeat forever.
	reason := "无法确认操作范围，需要人工确认"
	if g.CanTrustForSession(t.Name()) {
		reason += "（批准后本会话不再询问该工具）"
	}
	return Decision{NeedApproval: true, Risk: risk, Reason: reason}
}

// filterSensitive returns paths that look like credentials or private keys,
// even when they sit inside a trusted workspace root. They still use the same
// one-time approval path: the point is to stop silent reads, not to make a
// legitimate .env edit impossible.
func (g *Gate) filterSensitive(ctx context.Context, paths []string) []string {
	if len(paths) == 0 {
		return nil
	}
	// SetWorkspaceRoots mutates TrustedPaths under g.mu; snapshot it before
	// reading so a workspace switch cannot race this check.
	g.mu.RLock()
	trusted := append([]string(nil), g.TrustedPaths...)
	g.mu.RUnlock()
	roots := toolutil.RootsFrom(ctx, trusted)
	if len(roots) == 0 {
		return nil
	}
	var out []string
	for _, p := range paths {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if !filepath.IsAbs(p) {
			p = filepath.Join(roots[0], p)
		}
		p = filepath.Clean(p)
		// Paths outside the roots already require approval; adding them here
		// would only duplicate the prompt and the reason text.
		if _, err := toolutil.ResolveInRoots(p, roots); err != nil {
			continue
		}
		if sensitivePath(p) {
			out = append(out, p)
		}
	}
	return out
}

// sensitivePath is deliberately conservative: names that almost always hold
// credentials, private keys, or registry tokens. Matching files are still
// readable after one approval; this only prevents a silent read.
func sensitivePath(p string) bool {
	norm := strings.ToLower(strings.ReplaceAll(p, "\\", "/"))
	base := filepath.Base(norm)
	switch base {
	case ".env", ".netrc", ".npmrc", ".pypirc", ".git-credentials",
		"id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", "credentials":
		return true
	}
	if strings.HasPrefix(base, ".env.") {
		return true
	}
	switch filepath.Ext(base) {
	case ".pem", ".key", ".p12", ".pfx", ".keystore", ".jks":
		return true
	}
	for _, seg := range []string{"/.ssh", "/.gnupg", "/.aws", "/.kube", "/.docker"} {
		if strings.Contains(norm, seg+"/") || strings.HasSuffix(norm, seg) {
			return true
		}
	}
	return false
}

// forbiddenPath is the L3 hard-block list. It deliberately does NOT repeat
// anything sensitivePath already covers (id_rsa/.pem/.key/~/.ssh/~/.gnupg/
// etc.) -- those are already a tested, intentional L2 design (approve once,
// then readable; see TestGate_SensitiveFileNeedsApprovalInsideWorkspace),
// because an agent can have a legitimate one-time reason to touch an SSH
// key (e.g. a git push the user asked for). Promoting them to L3 here would
// silently override that existing contract instead of adding a new one.
// This list only adds paths that had no prior representation at all: a
// browser's cookie store, and the OS's own core directories.
func forbiddenPath(p string) bool {
	norm := strings.ToLower(strings.ReplaceAll(p, "\\", "/"))
	base := filepath.Base(norm)
	switch base {
	case "cookies", "cookies.sqlite":
		// Chrome/Edge's Cookies file has no extension and Firefox's does;
		// both only count as the forbidden browser cookie store inside a
		// recognizable browser profile tree -- otherwise an unrelated
		// project file happening to be named "cookies" would be blocked for
		// no reason.
		if strings.Contains(norm, "/user data/") || strings.Contains(norm, "/profiles/") {
			return true
		}
	}
	for _, root := range []string{"c:/windows", "/etc", "/boot", "/system", "/private/etc", "/library/keychains"} {
		if norm == root || strings.HasPrefix(norm, root+"/") {
			return true
		}
	}
	return false
}

// filterForbidden anchors relative paths the same way filterSensitive does
// and returns the ones that match forbiddenPath. Unlike filterSensitive it
// does not require the path to already resolve inside a trusted root first --
// an L3 path is forbidden everywhere, not just inside the workspace.
func (g *Gate) filterForbidden(ctx context.Context, paths []string) []string {
	if len(paths) == 0 {
		return nil
	}
	roots := toolutil.RootsFrom(ctx, nil)
	var out []string
	for _, p := range paths {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if !filepath.IsAbs(p) && len(roots) > 0 {
			p = filepath.Join(roots[0], p)
		}
		p = filepath.Clean(p)
		if forbiddenPath(p) {
			out = append(out, p)
		}
	}
	return out
}

// rootDeletePattern matches "rm -rf /", "rm -rf /*" and "rm -rf ~" only when
// the target is the root/home itself (end of string, whitespace, or a lone
// trailing "*") -- NOT a plain substring match, which would also hard-block
// an entirely legitimate "rm -rf /home/user/project/node_modules" just for
// starting with "/". A false positive here has no recourse (no approval
// channel), so this one pattern gets the precise check; the other L3
// patterns below are specific enough already that a plain substring is safe.
var rootDeletePattern = regexp.MustCompile(`rm\s+-rf\s+(/|~)(\*|\s|$)`)

// shellSeparatorPattern splits a command line into the sub-commands a shell
// would actually run: ";", "&&", "||", "|", and a literal newline all start
// a new command position -- `sh -c` treats a newline as a statement
// separator exactly like ";". This MUST run on the string before
// strings.Fields collapses whitespace: Fields treats "\n" as ordinary
// whitespace, so collapsing first (as an earlier version of this function
// did) silently erases the one separator this pattern exists to find --
// "echo ready\nshutdown -h now" would collapse to "echo ready shutdown -h
// now" as a single piece, which does not start with "shutdown".
var shellSeparatorPattern = regexp.MustCompile(`[;&|\n]+`)

// forbiddenCommandPrefixes are matched against the START of each
// sub-command only (via strings.HasPrefix), never as a substring anywhere
// in the line. A plain substring match would hard-block things with no
// recourse that are not the dangerous command at all: "grep shutdown
// logs.txt", "cat reg delete notes.txt" -- the word only in argument or
// filename position, with the real command being grep/cat. Matching at the
// start of a sub-command still catches it chained with other commands
// ("echo hi; shutdown -h now"), because splitting runs first.
var forbiddenCommandPrefixes = []struct{ sub, why string }{
	{"mkfs", "格式化文件系统"},
	{"dd if=/dev/zero of=/dev/", "覆写磁盘设备"},
	{"dd if=/dev/random of=/dev/", "覆写磁盘设备"},
	{"format c:", "格式化系统盘"},
	{"shutdown", "关机/重启指令"},
	{"reg delete", "删除注册表项"},
	{"del /s /q c:\\windows", "删除系统目录"},
	{"rd /s /q c:\\windows", "删除系统目录"},
}

// forbiddenCommand is the L3 lexical check for shell-like tools: a short,
// deliberately conservative list of catastrophic patterns (rm -rf /, format,
// shutdown, reg delete). It is not a general danger-word scanner -- a broad scan
// would both over-block
// legitimate work (e.g. "rm -rf ./node_modules") and give a false sense of
// completeness against deliberate rephrasing. Anything not on this short
// list still goes through the normal L1/L2 approval path.
func forbiddenCommand(cmd string) string {
	lower := strings.ToLower(cmd)
	// The fork-bomb signature IS the shell metacharacters it contains
	// (";", "&", "|"), so splitting on those first would destroy the very
	// thing being matched -- checked on the whole (whitespace-collapsed)
	// string instead, same as before. Its exact literal form has no
	// realistic false-positive path (unlike "shutdown" or "mkfs", nobody's
	// filename or log line reads ":(){ :|:& };:").
	if strings.Contains(strings.Join(strings.Fields(lower), " "), ":(){ :|:& };:") {
		return "fork 炸弹"
	}
	for _, raw := range shellSeparatorPattern.Split(lower, -1) {
		// Collapse internal whitespace AFTER splitting on real command
		// boundaries, never before -- see shellSeparatorPattern's doc.
		sub := strings.Join(strings.Fields(raw), " ")
		if sub == "" {
			continue
		}
		if rootDeletePattern.MatchString(sub + " ") {
			return "删除根目录或用户主目录"
		}
		for _, p := range forbiddenCommandPrefixes {
			if strings.HasPrefix(sub, p.sub) {
				return p.why
			}
		}
	}
	return ""
}

func mergePaths(a, b []string) []string {
	var out []string
	seen := map[string]bool{}
	for _, p := range append(append([]string(nil), a...), b...) {
		if seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, p)
	}
	return out
}

func (g *Gate) pathsOf(ctx context.Context, t types.Tool, args map[string]any) []string {
	pa, ok := t.(types.PathAware)
	if !ok {
		return nil
	}
	return pa.Paths(ctx, args)
}

// filterOutside returns the absolute paths that no current root covers.
// Relative inputs are anchored the way tools anchor them (first root), so the
// approval names the same location the tool will touch.
func (g *Gate) filterOutside(ctx context.Context, paths []string) []string {
	if len(paths) == 0 {
		return nil
	}
	roots := toolutil.RootsFrom(ctx, nil)
	var out []string
	for _, p := range paths {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if filepath.IsAbs(p) {
			p = filepath.Clean(p)
		} else if len(roots) > 0 {
			p = filepath.Clean(filepath.Join(roots[0], p))
		}
		if len(roots) > 0 {
			if _, err := toolutil.ResolveInRoots(p, roots); err == nil {
				continue
			}
		} else if g.pathTrusted(p) {
			continue
		}
		if real, err := toolutil.CanonicalPath(p); err == nil {
			p = real
		}
		out = append(out, p)
	}
	return out
}

func briefPaths(paths []string) string {
	const max = 3
	if len(paths) <= max {
		return strings.Join(paths, "、")
	}
	return strings.Join(paths[:max], "、") + fmt.Sprintf(" 等 %d 个路径", len(paths))
}

func (g *Gate) pathTrusted(p string) bool {
	if strings.TrimSpace(p) == "" {
		return false
	}
	p = filepath.Clean(p)
	g.mu.RLock()
	hasRoots := len(g.WorkspaceRoots) > 0
	trusted := append([]string(nil), g.TrustedPaths...)
	g.mu.RUnlock()
	if !filepath.IsAbs(p) {
		if !hasRoots {
			return false
		}
		// Relative paths are applied by each tool against its own root; one
		// that climbs out is not covered by any root and needs a human.
		return p != ".." && !strings.HasPrefix(p, ".."+string(filepath.Separator))
	}
	for _, root := range trusted {
		if pathWithin(root, p) {
			return true
		}
	}
	return false
}

func pathWithin(root, path string) bool {
	root = filepath.Clean(root)
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return false
	}
	return rel == "." || (!strings.HasPrefix(rel, "..") && !filepath.IsAbs(rel))
}

func (g *Gate) DescribePaths(ctx context.Context, t types.Tool, args map[string]any) []string {
	if pa, ok := t.(types.PathAware); ok {
		return pa.Paths(ctx, args)
	}
	return nil
}

func (g *Gate) SetMode(mode string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.Mode = mode
}

func (g *Gate) SetApprovalTimeout(d time.Duration) {
	if d <= 0 {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	g.ApprovalTimeout = d
}

func (g *Gate) SetWorkspaceRoots(roots []string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	old := map[string]bool{}
	for _, p := range g.WorkspaceRoots {
		old[filepath.Clean(p)] = true
	}
	kept := g.TrustedPaths[:0]
	for _, p := range g.TrustedPaths {
		if !old[filepath.Clean(p)] {
			kept = append(kept, p)
		}
	}
	g.WorkspaceRoots = append([]string(nil), roots...)
	g.TrustedPaths = append(kept, roots...)
}

// RootSnapshot copies the current boundary so a task can pin it for its whole
// lifetime; readers must not observe a later workspace switch.
func (g *Gate) RootSnapshot() []string {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return append([]string(nil), g.WorkspaceRoots...)
}

func (g *Gate) ApprovalTimeoutDuration() time.Duration {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.ApprovalTimeout
}

func (g *Gate) SetToolPermission(name string, perm types.Permission) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.toolPerm == nil {
		g.toolPerm = map[string]types.Permission{}
	}
	g.toolPerm[name] = perm
}

func (g *Gate) ClearToolPermission(name string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.toolPerm, name)
}

func (g *Gate) SetToolPermissions(perms map[string]types.Permission) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.toolPerm == nil {
		g.toolPerm = map[string]types.Permission{}
	}
	for name, perm := range perms {
		g.toolPerm[name] = perm
	}
}

func (g *Gate) OverrideOf(name string) (types.Permission, bool) {
	g.mu.RLock()
	defer g.mu.RUnlock()
	p, ok := g.toolPerm[name]
	return p, ok
}

// ListToolPermissionOverrides returns explicit user-configured permission
// overrides, excluding tool defaults.
func (g *Gate) ListToolPermissionOverrides() map[string]types.Permission {
	g.mu.RLock()
	defer g.mu.RUnlock()
	out := make(map[string]types.Permission, len(g.toolPerm))
	for k, v := range g.toolPerm {
		out[k] = v
	}
	return out
}

func (g *Gate) SetAuditPath(p string) {
	if g == nil {
		return
	}
	g.auditMu.Lock()
	g.auditPath = p
	g.auditMu.Unlock()
	// Resume from the existing chain tip only when this process has no
	// records, preserving continuity across restarts.
	last := lastHashFromFile(p)
	if last == "" {
		return
	}
	g.auditMu.Lock()
	if g.lastHash == "" {
		g.lastHash = last
	}
	g.auditMu.Unlock()
}

func lastHashFromFile(path string) string {
	entries, err := LoadAuditLog(path, 0)
	if err != nil || len(entries) == 0 {
		return ""
	}
	// LoadAuditLog returns newest first, matching RecentAudit.
	for _, e := range entries {
		if e.Hash != "" {
			return e.Hash
		}
	}
	return ""
}

// computeAuditHash hashes PrevHash and every other persisted field with SHA-256.
// Each field uses an 8-byte big-endian length prefix rather than a delimiter,
// which could occur inside user-supplied values and create ambiguous inputs.
// ElapsedMS, Egress, and EgressBytes are covered so tampering with those fields
// also fails verification. Hash and PrevHash themselves are excluded by definition.
func computeAuditHash(prevHash string, e AuditEntry) string {
	h := sha256.New()
	write := func(s string) {
		var lenBuf [8]byte
		binary.BigEndian.PutUint64(lenBuf[:], uint64(len(s)))
		h.Write(lenBuf[:])
		h.Write([]byte(s))
	}
	write(prevHash)
	write(e.Time.UTC().Format(time.RFC3339Nano))
	write(e.Tool)
	write(e.RequestID)
	write(e.Risk)
	write(e.Action)
	write(e.Reason)
	write(e.Detail)
	write(e.Result)
	write(fmt.Sprintf("%d", e.ElapsedMS))
	write(e.Egress)
	write(fmt.Sprintf("%d", e.EgressBytes))
	return hex.EncodeToString(h.Sum(nil))
}

func (g *Gate) AuditPath() string {
	if g == nil {
		return ""
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.auditPath
}

func (g *Gate) Record(e AuditEntry) {
	if g == nil {
		return
	}
	if e.Time.IsZero() {
		e.Time = time.Now()
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()

	path := g.auditPath
	if path != "" && g.pendingRecovery != nil {
		// Before accepting a new record, truncate any partial failed append at
		// its recorded boundary and rewrite it in full. Until recovery succeeds,
		// advancing the chain would leave disk and chain permanently inconsistent.
		if err := recoverFailedAppendLocked(path, g.pendingRecoveryOffset, *g.pendingRecovery); err != nil {
			g.lastAppendErr = err
			g.failedAppends = append(g.failedAppends, e)
			if len(g.failedAppends) > auditCap {
				g.failedAppends = append([]AuditEntry(nil), g.failedAppends[len(g.failedAppends)-auditCap:]...)
			}
			return
		}
		recovered := *g.pendingRecovery
		g.pendingRecovery = nil
		g.lastHash = recovered.Hash
		g.audit = append(g.audit, recovered)
		if len(g.audit) > auditCap {
			g.audit = append([]AuditEntry(nil), g.audit[len(g.audit)-auditCap:]...)
		}
	}

	prev := g.lastHash
	e.PrevHash = prev
	e.Hash = computeAuditHash(prev, e)

	if path != "" {
		// Keep hashing and disk writes in one order under the lock; otherwise
		// concurrent records could hash A then B but persist B then A.
		written, boundary, syncErr, err := g.appendAuditLineLocked(path, e)
		if !written {
			// Never advance lastHash after a failed write: the next successful
			// record would reference a hash absent from disk. Retain the boundary
			// and record for recovery and investigation.
			g.lastAppendErr = err
			g.pendingRecovery = &e
			g.pendingRecoveryOffset = boundary
			g.failedAppends = append(g.failedAppends, e)
			if len(g.failedAppends) > auditCap {
				g.failedAppends = append([]AuditEntry(nil), g.failedAppends[len(g.failedAppends)-auditCap:]...)
			}
			return
		}
		if syncErr != nil {
			// A successful Write is already durable enough for readers; Sync
			// only adds the power-loss guarantee. Keep lastHash advancing or the
			// next record would reference a PrevHash missing from disk.
			g.lastSyncWarning = syncErr
		}
	}
	g.lastHash = e.Hash
	g.audit = append(g.audit, e)
	if len(g.audit) > auditCap {
		g.audit = append([]AuditEntry(nil), g.audit[len(g.audit)-auditCap:]...)
	}
}

// LastAppendError returns the latest write failure, if any, so callers can
// surface it instead of hiding it in memory.
func (g *Gate) LastAppendError() error {
	if g == nil {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.lastAppendErr
}

// AuditHalted reports an unrepaired failed append. Each Record retries recovery;
// until it succeeds, new records remain in FailedAppends without advancing the
// chain. Recovery resumes automatically once the underlying disk fault clears.
func (g *Gate) AuditHalted() bool {
	if g == nil {
		return false
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.pendingRecovery != nil
}

// LastSyncWarning returns the latest Sync failure after a successful write.
// The record remains in the file and chain; only the stronger power-loss
// durability guarantee is unavailable, so this is not equivalent to data loss.
func (g *Gate) LastSyncWarning() error {
	if g == nil {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.lastSyncWarning
}

// FailedAppends returns records not persisted into the hash chain, retained for
// investigation.
func (g *Gate) FailedAppends() []AuditEntry {
	if g == nil {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return append([]AuditEntry(nil), g.failedAppends...)
}

func (g *Gate) RecordEgress(kind, host string, nbytes int) {
	if g == nil || host == "" || kind == "" {
		return
	}
	g.Record(AuditEntry{
		Tool:        kind,
		Action:      "egress",
		Reason:      fmt.Sprintf("数据出网：%s（%d 字节）", host, nbytes),
		Egress:      kind + ":" + host,
		EgressBytes: nbytes,
	})
}

// appendAuditLineLocked must be called with auditMu held so hashing and disk
// order stay identical for concurrent Record calls. Return errors so callers
// can avoid advancing lastHash after a failed write.
//
// Separate written from syncErr: Write success makes the record visible to all
// readers, while Sync failure only loses the power-loss durability guarantee.
// Treating the latter as a failed append would leave the file with an untracked
// record and break the chain without any tampering.
//
// boundary records the pre-write file size so recovery can truncate partial
// bytes and rewrite the complete record.
func (g *Gate) appendAuditLineLocked(path string, e AuditEntry) (written bool, boundary int64, syncErr error, err error) {
	data, err := json.Marshal(e)
	if err != nil {
		return false, 0, nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return false, 0, nil, err
	}
	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return false, 0, nil, err
	}
	defer f.Close()
	if info, statErr := f.Stat(); statErr == nil {
		boundary = info.Size()
	}
	if _, err := f.Write(append(data, '\n')); err != nil {
		return false, boundary, nil, err
	}
	return true, boundary, f.Sync(), nil
}

// recoverFailedAppendLocked must be called with auditMu held. Truncate the
// partial append at its recorded boundary, rewrite the record in full, and Sync
// before it can rejoin the chain.
func recoverFailedAppendLocked(path string, boundary int64, e AuditEntry) error {
	data, err := json.Marshal(e)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	if err := f.Truncate(boundary); err != nil {
		return err
	}
	if _, err := f.Seek(boundary, io.SeekStart); err != nil {
		return err
	}
	if _, err := f.Write(append(data, '\n')); err != nil {
		return err
	}
	return f.Sync()
}

// AuditChainResult reports the first chronological entry whose link fails.
// BrokenAt does not identify which record was modified: that record or an
// earlier one may have changed.
type AuditChainResult struct {
	OK       bool `json:"ok"`
	Checked  int  `json:"checked"`
	BrokenAt int  `json:"broken_at,omitempty"`
}

// VerifyAuditChain checks chronologically ordered entries. Pre-chain records
// without hashes are excluded. No hashed records means OK=true, Checked=0,
// signifying nothing to verify rather than a successful integrity check.
func VerifyAuditChain(entries []AuditEntry) AuditChainResult {
	start := 0
	for start < len(entries) && entries[start].Hash == "" {
		start++
	}
	if start >= len(entries) {
		return AuditChainResult{OK: true, Checked: 0}
	}
	prev := entries[start].PrevHash
	for i := start; i < len(entries); i++ {
		e := entries[i]
		if e.Hash == "" || e.Hash != computeAuditHash(prev, e) {
			return AuditChainResult{OK: false, Checked: i - start, BrokenAt: i}
		}
		prev = e.Hash
	}
	return AuditChainResult{OK: true, Checked: len(entries) - start}
}

func LoadAuditLog(path string, n int) ([]AuditEntry, error) {
	if path == "" {
		return nil, nil
	}
	f, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	defer f.Close()
	var out []AuditEntry
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var e AuditEntry
		if json.Unmarshal([]byte(line), &e) == nil {
			out = append(out, e)
		}
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	if n > 0 && len(out) > n {
		out = out[:n]
	}
	return out, nil
}

// LoadAuditLogStrict is for integrity verification: unlike the display-friendly
// LoadAuditLog, it fails on any malformed line so corrupt records cannot be
// silently skipped before reporting success.
func LoadAuditLogStrict(path string) ([]AuditEntry, error) {
	if path == "" {
		return nil, nil
	}
	f, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	defer f.Close()
	var out []AuditEntry
	sc := bufio.NewScanner(f)
	// Large approval details and JSON escaping can make a line far exceed 1 MiB.
	// A smaller limit would reject valid records; 16 MiB leaves ample headroom.
	sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
	lineNo := 0
	for sc.Scan() {
		lineNo++
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var e AuditEntry
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			return nil, fmt.Errorf("第 %d 行无法解析，文件可能已损坏：%w", lineNo, err)
		}
		out = append(out, e)
	}
	if err := sc.Err(); err != nil {
		return nil, fmt.Errorf("读取审计文件失败（可能被截断）：%w", err)
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out, nil
}

func (g *Gate) RecentAudit(n int) []AuditEntry {
	if g == nil || n <= 0 {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	if n > len(g.audit) {
		n = len(g.audit)
	}
	out := make([]AuditEntry, 0, n)
	for i := len(g.audit) - 1; i >= len(g.audit)-n; i-- {
		out = append(out, g.audit[i])
	}
	return out
}

type EgressStat struct {
	Kind  string   `json:"kind"`
	Count int      `json:"count"`
	Hosts []string `json:"hosts"`
	Bytes int      `json:"bytes"`
}

type EgressReport struct {
	Stats   []EgressStat `json:"stats"`
	Scanned int          `json:"scanned"`
	Cap     int          `json:"cap"`
}

func (g *Gate) EgressStats() EgressReport {
	rep := EgressReport{Cap: auditCap, Stats: []EgressStat{}}
	if g == nil {
		return rep
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	rep.Scanned = len(g.audit)
	byKind := map[string]*EgressStat{}
	seen := map[string]map[string]bool{}
	for _, e := range g.audit {
		if e.Action != "egress" {
			continue
		}
		st, ok := byKind[e.Tool]
		if !ok {
			st = &EgressStat{Kind: e.Tool, Hosts: []string{}}
			byKind[e.Tool] = st
			seen[e.Tool] = map[string]bool{}
		}
		st.Count++
		st.Bytes += e.EgressBytes
		if host := strings.TrimPrefix(e.Egress, e.Tool+":"); host != "" && host != e.Egress {
			if !seen[e.Tool][host] {
				seen[e.Tool][host] = true
				st.Hosts = append(st.Hosts, host)
			}
		}
	}
	for _, st := range byKind {
		sort.Strings(st.Hosts)
		rep.Stats = append(rep.Stats, *st)
	}
	sort.Slice(rep.Stats, func(i, j int) bool { return rep.Stats[i].Kind < rep.Stats[j].Kind })
	return rep
}

func (g *Gate) EffectivePermission(t types.Tool) types.Permission {
	return g.effectivePermission(t)
}

// permissionFor is the class a concrete call is judged by. A tool may lower
// its own class for arguments without the gated side effect, but only when the
// user has not pinned the tool to a class of their own.
func (g *Gate) permissionFor(t types.Tool, args map[string]any) types.Permission {
	perm := g.effectivePermission(t)
	if _, overridden := g.OverrideOf(t.Name()); overridden {
		return perm
	}
	ap, ok := t.(types.ArgPermission)
	if !ok {
		return perm
	}
	if p := ap.PermissionForArgs(args); p < perm {
		return p
	}
	return perm
}

func (g *Gate) effectivePermission(t types.Tool) types.Permission {
	g.mu.RLock()
	defer g.mu.RUnlock()
	if p, ok := g.toolPerm[t.Name()]; ok {
		return p
	}
	return t.Permission()
}
