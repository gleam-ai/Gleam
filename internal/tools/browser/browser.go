// Package browser provides the browser-use tool: real browser automation via
// the Chrome DevTools Protocol (CDP) through chromedp, driving a Chrome/Edge/
// Chromium already installed on this machine. It never bundles or downloads
// its own browser binary (系统方案 A-04 本地优先；不新增重依赖/安装包体积).
//
// This closes 系统方案 D11's "browser use" gap: the repo previously had only
// web.fetch (plain HTTP fetch, no JS rendering, no login state). Mirrors
// computer_use's honesty discipline (C-11): when no browser executable is
// found, every call fails with an explicit reason -- it never silently
// degrades to a fake success.
package browser

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/chromedp/chromedp"

	"gleam/internal/atomicfile"
	"gleam/internal/tools/toolutil"
	"gleam/pkg/types"
)

const maxReadTextLen = 20 * 1024

// BrowserUse implements types.Tool for CDP-driven browser automation. A
// single instance keeps one persistent browser session across calls (so
// navigate -> read -> click -> type can act on the same page); "close" ends
// it explicitly and a later call starts a fresh one.
type BrowserUse struct {
	mode     string // "direct" | "mock" | "unavailable"
	execPath string
	timeout  time.Duration

	OnEgress func(host string, nbytes int)

	// mu guards only session creation/teardown (browserCtx/allocCancel).
	// actionMu serializes the actions themselves (navigate/read/click/
	// typeText/screenshot) so a navigate on one goroutine cannot interleave
	// with a read's three separate chromedp calls on another -- the
	// executor runs independent steps concurrently up to MaxConcurrency, so
	// two steps can legitimately call the same BrowserUse instance at once.
	// Lock order is always actionMu then mu (ensureSession is called while
	// holding actionMu); never the reverse, to avoid a deadlock.
	mu            sync.Mutex
	actionMu      sync.Mutex
	allocCancel   context.CancelFunc
	browserCtx    context.Context
	browserCancel context.CancelFunc
}

// NewBrowserUse creates the tool and detects a local browser automatically.
// GLEAM_BROWSER_PATH overrides detection; GLEAM_BROWSER_MODE=mock forces the
// never-executes mock path regardless of what is installed.
func NewBrowserUse() *BrowserUse {
	path := detectBrowserExecutable()
	mode := "direct"
	if strings.EqualFold(strings.TrimSpace(os.Getenv("GLEAM_BROWSER_MODE")), "mock") {
		mode = "mock"
	} else if path == "" {
		mode = "unavailable"
	}
	return &BrowserUse{mode: mode, execPath: path, timeout: 30 * time.Second}
}

// detectBrowserExecutable looks for an already-installed Chrome/Edge/Chromium:
// an explicit override, then common install paths per OS, then PATH. It never
// downloads anything -- an empty return means "ask the user to install one or
// point GLEAM_BROWSER_PATH at it", not "fetch one automatically".
func detectBrowserExecutable() string {
	if p := strings.TrimSpace(os.Getenv("GLEAM_BROWSER_PATH")); p != "" {
		return p
	}
	var candidates []string
	switch runtime.GOOS {
	case "windows":
		candidates = []string{
			`C:\Program Files\Google\Chrome\Application\chrome.exe`,
			`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`,
			`C:\Program Files\Microsoft\Edge\Application\msedge.exe`,
			`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`,
		}
		if home, err := os.UserHomeDir(); err == nil {
			candidates = append(candidates, filepath.Join(home, `AppData\Local\Google\Chrome\Application\chrome.exe`))
		}
	case "darwin":
		candidates = []string{
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
			"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
			"/Applications/Chromium.app/Contents/MacOS/Chromium",
		}
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c
		}
	}
	for _, name := range []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "msedge", "chrome"} {
		if p, err := exec.LookPath(name); err == nil {
			return p
		}
	}
	return ""
}

func (b *BrowserUse) Name() string { return "browser_use" }

func (b *BrowserUse) Description() string {
	return "浏览器自动化：真实启动本机已安装的 Chrome/Edge/Chromium 打开网页、读取正文、按 CSS 选择器点击或输入文本、截图。" +
		"不是 HTTP 抓取：网页需要 JS 渲染、登录态或反爬验证时用它，而不是 web.fetch。" +
		"典型顺序：navigate 打开 -> read 确认内容 -> 需要交互时 click/type -> 完成后 close 释放资源。"
}

// Permission defaults to L2 (full_access): click/type inject real input into
// a real page, mirroring computer_use's screen-input-injection stance in
// 系统方案 §5.7/§5.10 -- every call must ask, never bypassable via session
// trust or a whole-plan pre-approval.
func (b *BrowserUse) Permission() types.Permission { return types.PermissionFullAccess }

// PermissionForArgs downgrades navigate/read/screenshot/close to L1: they
// observe or manage the session but do not act on page content, so they can
// be approved once per session like computer_use's screenshot (see
// sessionTrustTools in internal/harness/safety). click/type keep the L2
// default.
func (b *BrowserUse) PermissionForArgs(args map[string]any) types.Permission {
	switch strings.ToLower(toolutil.Str(args, "action")) {
	case "navigate", "read", "screenshot", "close":
		return types.PermissionUserApproved
	}
	return types.PermissionFullAccess
}

func (b *BrowserUse) Health() map[string]any {
	switch b.mode {
	case "mock":
		return map[string]any{"available": false, "mode": "mock", "mock": true, "reason": "mock 模式仅演练链路，不真实启动浏览器（GLEAM_BROWSER_MODE=mock）"}
	case "unavailable":
		return map[string]any{"available": false, "mode": "unavailable", "mock": false, "reason": "未在本机找到 Chrome/Edge/Chromium，可设置 GLEAM_BROWSER_PATH 指向可执行文件，或安装其一"}
	default:
		return map[string]any{"available": true, "mode": "direct", "mock": false, "exec_path": b.execPath}
	}
}

func (b *BrowserUse) Schema() map[string]any {
	return toolutil.Schema("浏览器自动化：打开网页、读取正文、按选择器点击/输入、截图", []string{"action"}, map[string]any{
		"action": map[string]any{
			"type":        "string",
			"description": "动作：navigate 打开网址；read 读取当前页标题/网址/正文；click 按 CSS 选择器点击；type 按 CSS 选择器输入文本；screenshot 截图当前页面（返回 PNG 路径）；close 关闭浏览器会话释放资源",
			"enum":        []string{"navigate", "read", "click", "type", "screenshot", "close"},
		},
		"url":      toolutil.SchemaProp("navigate：要打开的网址（http/https）", "string"),
		"selector": toolutil.SchemaProp("click/type：目标元素的 CSS 选择器", "string"),
		"text":     toolutil.SchemaProp("type：要输入的文本", "string"),
	})
}

func (b *BrowserUse) Execute(ctx context.Context, args map[string]any) (any, error) {
	action := strings.ToLower(toolutil.Str(args, "action"))
	switch b.mode {
	case "unavailable":
		return nil, fmt.Errorf("未找到可用的浏览器（Chrome/Edge/Chromium），browser_use 不可用；可设置 GLEAM_BROWSER_PATH 指向可执行文件，或安装 Chrome/Edge 后重试")
	case "mock":
		// Honesty discipline (C-11): never fake a result, say plainly that
		// nothing ran.
		return map[string]any{"action": action, "mode": "mock", "executed": false,
			"note": "mock 模式仅演练链路，未真实启动浏览器（GLEAM_BROWSER_MODE=mock）"}, nil
	}
	switch action {
	case "navigate":
		rawURL, err := toolutil.RequireStr(args, "url")
		if err != nil {
			return nil, err
		}
		return b.navigate(ctx, rawURL)
	case "read":
		return b.read(ctx)
	case "click":
		selector, err := toolutil.RequireStr(args, "selector")
		if err != nil {
			return nil, err
		}
		return b.click(ctx, selector)
	case "type":
		selector, err := toolutil.RequireStr(args, "selector")
		if err != nil {
			return nil, err
		}
		text := toolutil.Str(args, "text")
		if strings.TrimSpace(text) == "" {
			return nil, fmt.Errorf("type 需要非空 text")
		}
		return b.typeText(ctx, selector, text)
	case "screenshot":
		return b.screenshot(ctx)
	case "close":
		return b.closeSession()
	default:
		return nil, fmt.Errorf("未知动作 %q（可选 navigate|read|click|type|screenshot|close）", action)
	}
}

// ensureSession lazily starts one persistent browser for this tool instance
// and reuses it across calls. The returned context has no deadline of its
// own -- each action wraps it with its own context.WithTimeout(b.timeout)
// so a slow page cannot hang a later unrelated call.
//
// Known limitation: because the session context is rooted at
// context.Background() rather than the caller's ctx, cancelling the calling
// task does not itself interrupt an in-flight chromedp action; only this
// action's own timeout will. Documented here rather than silently assumed
// away -- fixing it needs a small helper to race the two contexts, left for
// a follow-up rather than guessed at blind.
//
// Session creation itself IS bounded (unlike the actions above): a startup
// watchdog cancels initialization on timeout or caller cancellation, so a
// hung Chrome launch cannot block forever under the held mu (which would
// also wedge closeSession). The watchdog only covers this call -- once
// ensureSession returns, the persistent browserCtx has no further deadline
// of its own, which is what the limitation above still describes.
//
// CodeRabbit correction: the watchdog must never cancel a context that was
// itself passed to chromedp.Do for the actual launch. chromedp's lazy
// initialization starts Chrome with exec.CommandContext using exactly the
// context given to Do -- a context derived from browserCtx and cancelled
// after a SUCCESSFUL launch (e.g. via a deferred cancel on function return)
// would kill the just-started browser process even though browserCtx is
// meant to outlive this call. So Do runs directly on browserCtx; the
// watchdog's only two actions are both "abort a launch that is not
// succeeding" (timeout or caller cancel), which is exactly when cancelling
// is the correct outcome anyway.
func (b *BrowserUse) ensureSession(ctx context.Context) (context.Context, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.browserCtx != nil {
		return b.browserCtx, nil
	}
	opts := append(chromedp.DefaultExecAllocatorOptions[:], chromedp.ExecPath(b.execPath))
	allocCtx, allocCancel := chromedp.NewExecAllocator(context.Background(), opts...)
	browserCtx, browserCancel := chromedp.NewContext(allocCtx)
	// Run(ctx) with no action is gone in this chromedp version; Do(ctx) with
	// zero steps still starts the browser and opens the tab (chromedp
	// docs/MIGRATION.md, "generic action API"). Runs on browserCtx itself --
	// not a derived context this function might cancel on return -- see the
	// doc above for why.
	done := make(chan error, 1)
	go func() { done <- chromedp.Do(browserCtx) }()
	var err error
	select {
	case err = <-done:
	case <-time.After(b.timeout):
		err = fmt.Errorf("启动超时（%v）", b.timeout)
	case <-ctx.Done():
		err = ctx.Err()
	}
	if err != nil {
		// Only reached on timeout/cancel/failure: cancelling here aborts a
		// launch that did not succeed, never one that did.
		browserCancel()
		allocCancel()
		return nil, fmt.Errorf("启动浏览器失败: %w", err)
	}
	b.allocCancel = allocCancel
	b.browserCtx, b.browserCancel = browserCtx, browserCancel
	return browserCtx, nil
}

func (b *BrowserUse) closeSession() (any, error) {
	// actionMu first: must not run while a navigate/read/click/etc is
	// mid-flight on another goroutine, or that call's chromedp.Run/Do would
	// race a context being cancelled out from under it.
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.browserCancel != nil {
		b.browserCancel()
	}
	if b.allocCancel != nil {
		b.allocCancel()
	}
	b.browserCtx, b.browserCancel, b.allocCancel = nil, nil, nil
	return map[string]any{"action": "close", "executed": true}, nil
}

func (b *BrowserUse) navigate(ctx context.Context, rawURL string) (any, error) {
	// Serializes against every other action on this instance (see actionMu
	// doc on the struct): ensureSession below takes mu internally, so lock
	// order here is always actionMu -> mu, never reversed.
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	if !strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://") {
		return nil, fmt.Errorf("navigate 仅支持 http/https 地址，收到 %q", rawURL)
	}
	sessionCtx, err := b.ensureSession(ctx)
	if err != nil {
		return nil, err
	}
	runCtx, cancel := context.WithTimeout(sessionCtx, b.timeout)
	defer cancel()
	if b.OnEgress != nil {
		host := rawURL
		if u, perr := url.Parse(rawURL); perr == nil && u.Host != "" {
			host = u.Host
		}
		b.OnEgress(host, len(rawURL))
	}
	// Do runs a step with no value, Run runs one Action[T] and returns its
	// value -- Navigate is the former, Title the latter (chromedp
	// docs/API.md example 1).
	if err := chromedp.Do(runCtx, chromedp.Navigate(rawURL)); err != nil {
		return nil, fmt.Errorf("打开网页失败: %w", err)
	}
	title, err := chromedp.Run(runCtx, chromedp.Title())
	if err != nil {
		return nil, fmt.Errorf("打开网页后读取标题失败: %w", err)
	}
	return map[string]any{"action": "navigate", "executed": true, "url": rawURL, "title": title}, nil
}

func (b *BrowserUse) read(ctx context.Context) (any, error) {
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	sessionCtx, err := b.ensureSession(ctx)
	if err != nil {
		return nil, err
	}
	runCtx, cancel := context.WithTimeout(sessionCtx, b.timeout)
	defer cancel()
	// Run takes exactly one Action[T] and returns its value (chromedp
	// docs/API.md) -- three separate reads, not one call filling three
	// out-pointers the way the old API did.
	title, err := chromedp.Run(runCtx, chromedp.Title())
	if err != nil {
		return nil, fmt.Errorf("读取标题失败: %w", err)
	}
	pageURL, err := chromedp.Run(runCtx, chromedp.Location())
	if err != nil {
		return nil, fmt.Errorf("读取网址失败: %w", err)
	}
	text, err := chromedp.Run(runCtx, chromedp.Text(chromedp.CSS("body")))
	if err != nil {
		return nil, fmt.Errorf("读取正文失败: %w", err)
	}
	text = strings.TrimSpace(text)
	truncated := false
	if len(text) > maxReadTextLen {
		// Cut at the nearest preceding rune boundary, the same discipline
		// web.fetch already applies (internal/tools/web/web.go): a byte
		// slice through the middle of a multi-byte UTF-8 character (a page
		// that is mostly CJK text hits this on almost every call) produces
		// invalid UTF-8 and a visibly broken trailing character.
		end := maxReadTextLen
		for end > 0 && !utf8.RuneStart(text[end]) {
			end--
		}
		text = text[:end]
		truncated = true
	}
	return map[string]any{
		"action": "read", "executed": true,
		"url": pageURL, "title": title, "text": text, "truncated": truncated,
	}, nil
}

func (b *BrowserUse) click(ctx context.Context, selector string) (any, error) {
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	sessionCtx, err := b.ensureSession(ctx)
	if err != nil {
		return nil, err
	}
	runCtx, cancel := context.WithTimeout(sessionCtx, b.timeout)
	defer cancel()
	// Click is an Action[Void] (goes in Do). CSS(selector) replaces the old
	// (selector string, ByQuery) pair -- the lookup is chosen by the
	// selector's type now, not a separate option (chromedp
	// docs/MIGRATION.md "typed selectors").
	if err := chromedp.Do(runCtx, chromedp.Click(chromedp.CSS(selector))); err != nil {
		return nil, fmt.Errorf("点击失败（选择器 %q）: %w", selector, err)
	}
	return map[string]any{"action": "click", "executed": true, "selector": selector}, nil
}

func (b *BrowserUse) typeText(ctx context.Context, selector, text string) (any, error) {
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	sessionCtx, err := b.ensureSession(ctx)
	if err != nil {
		return nil, err
	}
	runCtx, cancel := context.WithTimeout(sessionCtx, b.timeout)
	defer cancel()
	// SendKeys is an Action[Void]; same CSS(selector) typed-lookup change as click.
	if err := chromedp.Do(runCtx, chromedp.SendKeys(chromedp.CSS(selector), text)); err != nil {
		return nil, fmt.Errorf("输入失败（选择器 %q）: %w", selector, err)
	}
	return map[string]any{"action": "type", "executed": true, "selector": selector, "chars": len([]rune(text))}, nil
}

func (b *BrowserUse) screenshot(ctx context.Context) (any, error) {
	b.actionMu.Lock()
	defer b.actionMu.Unlock()
	sessionCtx, err := b.ensureSession(ctx)
	if err != nil {
		return nil, err
	}
	runCtx, cancel := context.WithTimeout(sessionCtx, b.timeout)
	defer cancel()
	// CaptureScreenshot() is now Action[[]byte]; Run returns the bytes
	// instead of filling a pointer (chromedp docs/MIGRATION.md).
	buf, err := chromedp.Run(runCtx, chromedp.CaptureScreenshot())
	if err != nil {
		return nil, fmt.Errorf("截图失败: %w", err)
	}
	dir := filepath.Join(os.TempDir(), "gleam-browser-screenshots")
	// 0700/0600, not 0755/0644: os.TempDir() is shared on Unix, and
	// os.WriteFile/os.MkdirAll apply the given mode before umask, so a
	// world-readable 0755 directory with 0644 files would let any other
	// local user read a screenshot of an authenticated page. atomicfile.Write
	// is also required here independently (scripts/check-atomic-write.py),
	// not just a hardening nice-to-have.
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	// MkdirAll only applies the mode to a directory it actually creates; if
	// an earlier run of this tool (or an older build, before this fix) left
	// the directory behind at 0755, a bare MkdirAll call here would not
	// tighten it. Chmod explicitly so an existing loose directory gets
	// corrected too, not just a freshly created one.
	if err := os.Chmod(dir, 0o700); err != nil {
		return nil, fmt.Errorf("收紧截图目录权限失败: %w", err)
	}
	path := filepath.Join(dir, fmt.Sprintf("browser-%d.png", time.Now().UnixNano()))
	if err := atomicfile.Write(path, buf, 0o600); err != nil {
		return nil, fmt.Errorf("保存截图失败: %w", err)
	}
	return map[string]any{"action": "screenshot", "executed": true, "path": path}, nil
}
