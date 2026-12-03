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
	// lastHash 是链上最后一条记录的哈希，只在持有 auditMu 时读写。
	lastHash string
	// lastAppendErr/failedAppends 记录落盘失败的情况：失败的记录不会推进
	// lastHash（否则后续记录会引用一条文件里实际不存在的哈希），但也不能
	// 直接丢弃——留在这里供人工发现与恢复，不混入哈希链参与校验。
	lastAppendErr error
	failedAppends []AuditEntry
	// lastSyncWarning 记录"数据已写入但未确认落盘持久化"的最近一次 Sync
	// 错误，和 lastAppendErr（数据根本没写入）分开追踪——这两者的严重
	// 程度不同：前者只是极小概率在硬件断电时丢失这一条，正常重启能看到
	// 它；后者是这条记录从未进入文件，必须阻止哈希链往前走。
	lastSyncWarning error
	// pendingRecovery/pendingRecoveryOffset 记录一次失败追加等待修复的
	// 状态：pendingRecoveryOffset 是尝试写入前观察到的文件大小（截断点），
	// pendingRecovery 是没能确认落盘的那条记录本身。非 nil 时代表审计
	// 文件处于"待修复"，下一次 Record 调用会先尝试修复它——截断回这个
	// 边界、整条重写——修复不成功就不让新记录越过这个缺口继续推进哈希链。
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
	// Hash/PrevHash 构成一条可验证的哈希链：每条记录的 Hash 由 PrevHash
	// 与本条其余字段算出，篡改或删除任意一条都会让后续哈希对不上。
	// 早于本功能上线的历史记录没有这两个字段，验证时单独标注为"链外历史"，
	// 不会被误报成被篡改。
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
// deliberately conservative list of the catastrophic patterns 系统方案 §5.7
// names explicitly (rm -rf /, format, shutdown, reg delete). It is not a
// general danger-word scanner -- a broad scan would both over-block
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

// ListToolPermissionOverrides 返回用户在设置里手动调整过的工具权限覆盖
// （只含显式设置过的条目，不含工具自身默认权限）。角色范围面板据此展示
// "策略覆盖"，不重新发明一套记忆机制——这里就是 toolPerm 本身。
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
	// 续接哈希链：读已存在文件的最后一条记录的 Hash，作为本次运行的链起点，
	// 这样跨重启也能验证连续性，不会被误判成"链在重启处断开"。
	// 只在当前还没有任何记录（g.lastHash 为空）时才回填，避免覆盖本次运行
	// 已经记录过的真实哈希。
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
	// LoadAuditLog 按最新在前返回（与 RecentAudit 的顺序一致），
	// 所以从下标 0 开始找到的第一条就是时间上最新的一条。
	for _, e := range entries {
		if e.Hash != "" {
			return e.Hash
		}
	}
	return ""
}

// computeAuditHash 把上一条哈希与本条记录的全部持久化字段拼接后取 SHA-256。
// 每个字段前缀 8 字节大端长度，而不是用分隔符分隔——分隔符方案在字段本身
// 可能包含该分隔符时会产生哈希碰撞（例如 Reason="r", Detail="x\x1fy" 与
// Reason="r\x1fx", Detail="y" 会拼出完全相同的输入，而 Detail 恰好是审批
// 备注这种用户可自由输入的字段）；长度前缀不存在这种歧义。
// ElapsedMS/Egress/EgressBytes 也纳入哈希——此前漏掉这三个字段，意味着
// 篡改耗时或出网记录不会让校验失败，这与"完整性校验"的名字不符。
// 故意不纳入 Hash/PrevHash 自身，否则无法在算出 Hash 之前使用它。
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
		// 上一次追加失败、还没被确认落盘：在接受任何新记录之前先尝试
		// 修复它——截断回那次尝试之前的文件边界（撤销可能写入的半截
		// 内容），再整条重写一次。只有修复成功，哈希链才重新接受新
		// 记录；否则新记录会越过一个未修复的缺口继续往前推，让磁盘
		// 文件和哈希链永久对不上。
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
		// 哈希顺序必须和落盘顺序一致：在释放锁之前完成写入，不能先算完
		// 哈希就放开锁——否则两个并发的 Record 调用可能按 A、B 顺序算出
		// 哈希，却按 B、A 顺序写入文件，让哈希链在磁盘上"看起来"断裂，
		// 而代码本身其实没有被篡改。
		written, boundary, syncErr, err := g.appendAuditLineLocked(path, e)
		if !written {
			// 落盘失败：绝不让 lastHash 往前走，否则下一条成功写入的记录
			// 会引用一条实际上不存在于文件里的哈希，造成永久性断链。
			// 记住这次尝试前的文件边界与这条记录本身，下一次 Record
			// 调用会先尝试修复它；同时也留一份到 failedAppends 供人工
			// 核实——它从未被真正持久化。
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
			// Write 已经成功，字节已经在文件里；Sync 只是没能确认"硬件
			// 断电也不丢"这层更强的持久化保证，不代表这条记录没被记上。
			// 必须继续推进 lastHash——如果在这里也当失败处理，磁盘上会
			// 出现一条"没被哈希链追踪"的记录，下一条成功记录引用的
			// PrevHash 就对不上它，校验会误报链条断裂。
			g.lastSyncWarning = syncErr
		}
	}
	g.lastHash = e.Hash
	g.audit = append(g.audit, e)
	if len(g.audit) > auditCap {
		g.audit = append([]AuditEntry(nil), g.audit[len(g.audit)-auditCap:]...)
	}
}

// LastAppendError 返回最近一次落盘失败的错误（从未失败过则为 nil）——
// 磁盘写失败不该只悄悄留在内存里，调用方可以用它来提示用户。
func (g *Gate) LastAppendError() error {
	if g == nil {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.lastAppendErr
}

// AuditHalted 报告是否存在一次尚未修复的失败追加。为真时，Record 每次
// 调用都会先尝试修复它（截断回记录的边界、整条重写），不会让新记录越过
// 这个缺口继续推进哈希链；新记录在修复成功之前仍能在 FailedAppends 里
// 看到。底层磁盘故障一旦解除，下一次 Record 调用会自动修复并恢复正常，
// 不需要额外的人工重置动作。
func (g *Gate) AuditHalted() bool {
	if g == nil {
		return false
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.pendingRecovery != nil
}

// LastSyncWarning 返回最近一次"数据已写入但未确认落盘持久化"的 Sync 错误
// （从未出现过则为 nil）。这类异常不影响哈希链的逻辑一致性——记录已经
// 推进了 lastHash、也在展示列表里——只代表失去了"硬件断电也不丢"这层
// 更强的持久化保证，值得暴露给用户，但不等同于记录丢失。
func (g *Gate) LastSyncWarning() error {
	if g == nil {
		return nil
	}
	g.auditMu.Lock()
	defer g.auditMu.Unlock()
	return g.lastSyncWarning
}

// FailedAppends 返回因落盘失败而未进入哈希链、仍留存待人工核实的记录。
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

// appendAuditLineLocked 必须在持有 auditMu 时调用：把哈希计算和落盘写入
// 绑定在同一把锁下，确保并发的 Record 调用在磁盘上的落盘顺序永远和它们
// 算哈希的顺序一致。返回真实错误而不是静默吞掉——调用方据此决定是否推进
// lastHash，写失败时绝不能假装"已经记上了"。
//
// written 和 syncErr 是两种不同严重程度的结果，必须分开返回：Write 成功
// 后字节已经进入文件，任何读取者（包括重启后的 LoadAuditLog）都会看到它；
// Sync 失败只是丢失了"硬件断电也不丢数据"这一层更强的持久化保证，不代表
// 这条记录没被记上。如果把 Sync 失败也当作整体失败处理、不推进 lastHash，
// 磁盘文件里就会出现一条"没被哈希链追踪"的记录，下一条成功记录会引用
// 错误的 PrevHash，校验时报告链条断裂——而实际上没有任何人篡改过任何东西。
//
// boundary 是尝试写入前观察到的文件大小：写入失败时，调用方把它记下来
// 作为将来修复这次失败追加的截断点——截断回这里就能撤销任何可能已经
// 写入的半截字节，再重新完整写一次。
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

// recoverFailedAppendLocked 必须在持有 auditMu 时调用：修复一次失败的
// 追加——先把文件截断回那次尝试之前记录的边界（撤销任何可能已经写入的
// 半截字节），再把这条记录完整重写一次并 Sync。成功后这条记录才真正
// 算进了持久化文件，可以重新加入哈希链。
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

// AuditChainResult 是哈希链验证的结果：OK 为假时，BrokenAt 指出按时间正序
// （先后发生顺序）数第几条开始对不上——不是"第几条被改了"的确诊，只是
// "从这条起，链条就接不上了"，具体是这条被改还是它前面的被改，仍需人工核对。
type AuditChainResult struct {
	OK       bool `json:"ok"`
	Checked  int  `json:"checked"`
	BrokenAt int  `json:"broken_at,omitempty"`
}

// VerifyAuditChain 校验一段按时间正序排列的留痕记录。早于哈希链功能上线的
// 历史记录（Hash 为空）不参与校验，只统计它们之后、真正带哈希的那一段；
// 没有任何带哈希的记录时返回 OK=true、Checked=0，诚实表示"无可验证内容"，
// 不是"验证通过"的断言。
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

// LoadAuditLogStrict 是 LoadAuditLog 的严格版本，专供完整性校验使用：
// 遇到任何一行解析失败就立即报错返回，不像 LoadAuditLog 那样为了展示
// 友好而悄悄跳过坏行。用在校验场景下，静默跳过意味着文件尾部如果有一条
// 记录被写坏成非法 JSON，校验器压根看不到它，却仍然可能报告"全部通过"。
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
	// Detail 字段（审批备注）理论上可以很大，json.Marshal 对 <、>、& 这类
	// 字符还会再膨胀（每个字符变成 6 字节转义），最坏情况下一行可能远超
	// 1MiB；上限设太小会让一条合法的大备注被误判成"这一行解析失败"，
	// 牵连到本来完全正常的整段校验。16MiB 留出远超常见用量的余量。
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
