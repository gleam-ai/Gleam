package safety

import (
	"context"
	"testing"
	"time"

	"gleam/pkg/types"
)

// cmdTool is a minimal types.Tool + types.CommandAware stub for exercising
// the shell-command L3 hard block without pulling in the real shell.Tool.
type cmdTool struct {
	name string
	perm types.Permission
}

func (c *cmdTool) Name() string {
	return c.name
}

func (c *cmdTool) Description() string {
	return "fake shell"
}

func (c *cmdTool) Schema() map[string]any {
	return map[string]any{"type": "object"}
}

func (c *cmdTool) Permission() types.Permission {
	return c.perm
}

func (c *cmdTool) Execute(context.Context, map[string]any) (any, error) {
	return "ok", nil
}

func (c *cmdTool) Command(args map[string]any) string {
	v, _ := args["command"].(string)
	return v
}

func TestGate_ForbiddenPathBlocksBrowserCookieStore(t *testing.T) {
	// A genuinely new L3 case: sensitivePath never covered browser cookie
	// databases at all, so there is no prior approve-once contract to
	// conflict with here (unlike id_rsa/.pem, which stay L2 -- see
	// TestGate_OrdinaryWorkspaceFileNotForbidden's sibling assertions in
	// sensitive_test.go for why those are deliberately NOT in this list).
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &fakeTool{name: "file.read", perm: types.PermissionReadOnly}
	path := `D:\ws\AppData\Local\Google\Chrome\User Data\Default\Cookies`
	d := g.Evaluate(tool, map[string]any{"path": path})
	if !d.Blocked {
		t.Fatalf("浏览器 cookie 库应被 L3 硬拦截: %+v", d)
	}
	if d.NeedApproval {
		t.Error("Blocked 的决策不应同时要求审批：没有审批通道")
	}
	if d.Risk != "blocked" {
		t.Errorf("risk = %s, want blocked", d.Risk)
	}
}

func TestGate_ForbiddenPathBlocksCoreOSDirectory(t *testing.T) {
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &fakeTool{name: "file.read", perm: types.PermissionReadOnly}
	d := g.Evaluate(tool, map[string]any{"path": `C:\Windows\System32\drivers\etc\hosts`})
	if !d.Blocked {
		t.Fatalf("系统核心目录应被 L3 硬拦截: %+v", d)
	}
}

func TestGate_OrdinaryWorkspaceFileNotForbidden(t *testing.T) {
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &fakeTool{name: "file.read", perm: types.PermissionReadOnly}
	d := g.Evaluate(tool, map[string]any{"path": `D:\ws\report.csv`})
	if d.Blocked {
		t.Fatalf("普通工作区文件不应被硬拦截: %+v", d)
	}
}

func TestGate_ForbiddenCommandBlocksRootDelete(t *testing.T) {
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &cmdTool{name: "shell.exec", perm: types.PermissionFullAccess}
	d := g.Evaluate(tool, map[string]any{"command": "rm -rf /"})
	if !d.Blocked {
		t.Fatalf("rm -rf / 应被 L3 硬拦截: %+v", d)
	}
	if d.NeedApproval {
		t.Error("Blocked 的决策不应同时要求审批")
	}
}

func TestGate_ForbiddenCommandDoesNotBlockAbsolutePathCleanup(t *testing.T) {
	// A real false-positive risk: deleting an absolute path inside a project
	// is routine, and must stay on the normal L2 approval path, not get
	// hard-blocked just for starting with "/".
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &cmdTool{name: "shell.exec", perm: types.PermissionFullAccess}
	d := g.Evaluate(tool, map[string]any{"command": "rm -rf /home/user/project/node_modules"})
	if d.Blocked {
		t.Fatalf("删除具体绝对路径不应被硬拦截: %+v", d)
	}
	if !d.NeedApproval {
		t.Error("shell.exec 仍应走 L2 强制审批")
	}
}

func TestGate_ForbiddenCommandDoesNotBlockOrdinaryCommand(t *testing.T) {
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &cmdTool{name: "shell.exec", perm: types.PermissionFullAccess}
	d := g.Evaluate(tool, map[string]any{"command": "npm run build"})
	if d.Blocked {
		t.Fatalf("普通命令不应被硬拦截: %+v", d)
	}
}

func TestForbiddenCommand_MatchesDocumentedPatterns(t *testing.T) {
	cases := []string{
		"rm -rf /",
		"rm -rf /*",
		"rm -rf ~",
		"mkfs.ext4 /dev/sda1",
		"dd if=/dev/zero of=/dev/sda",
		"format c: /q",
		"shutdown /r /t 0",
		"reg delete HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run /f",
	}
	for _, c := range cases {
		if forbiddenCommand(c) == "" {
			t.Errorf("forbiddenCommand(%q) 应命中硬拦截，实际未命中", c)
		}
	}
}

func TestForbiddenCommand_LeavesOrdinaryCommandsAlone(t *testing.T) {
	cases := []string{
		"npm run build",
		"rm -rf ./node_modules",
		"rm -rf dist",
		"rm -rf /home/user/project/node_modules",
		"git log --format=oneline",
		// CodeRabbit regression on PR #138: these matched before the
		// command-position fix because forbiddenCommand used a plain
		// strings.Contains over the whole line -- "shutdown"/"mkfs"/
		// "reg delete" appearing anywhere (including inside another
		// command's argument or a filename) hard-blocked an ordinary,
		// harmless read with no approval channel to recover through.
		"grep shutdown logs.txt",
		"cat reg delete notes.txt",
		"ls mkfs-notes.md",
	}
	for _, c := range cases {
		if why := forbiddenCommand(c); why != "" {
			t.Errorf("forbiddenCommand(%q) 不应命中硬拦截，却命中了：%s", c, why)
		}
	}
}

func TestForbiddenCommand_StillCatchesChainedCommands(t *testing.T) {
	// Command-position matching must not lose the ability to catch a real
	// dangerous command chained after a harmless one -- only matching
	// arguments-as-commands should be excluded, not compound shell lines.
	cases := []string{
		"echo hi; shutdown -h now",
		"echo hi && shutdown -h now",
		"echo hi | shutdown -h now",
	}
	for _, c := range cases {
		if forbiddenCommand(c) == "" {
			t.Errorf("forbiddenCommand(%q) 应命中硬拦截（链式命令里真实的 shutdown），实际未命中", c)
		}
	}
}

func TestForbiddenCommand_NewlineSeparatedCommandStillCaught(t *testing.T) {
	// CodeRabbit regression on PR #138's second review round: an earlier
	// version collapsed whitespace (which absorbs "\n") BEFORE splitting on
	// shell separators, so a newline-joined command never produced a split
	// boundary -- "echo ready\nshutdown -h now" collapsed into one piece
	// that starts with "echo", not "shutdown", and slipped through. sh -c
	// treats a bare newline as a statement separator exactly like ";".
	cases := []string{
		"echo ready\nshutdown -h now",
		"echo ready\n\nshutdown -h now",
	}
	for _, c := range cases {
		if forbiddenCommand(c) == "" {
			t.Errorf("forbiddenCommand(%q) 应命中硬拦截（换行分隔的真实 shutdown），实际未命中", c)
		}
	}
}

func TestGate_PermissionForbiddenToolAlwaysBlocked(t *testing.T) {
	// A tool that itself declares PermissionForbidden must be refused
	// unconditionally, even when preApproved=true (a whole-plan
	// pre-approval) -- the class's contract is "no approval channel",
	// which must not be bypassable by skipping the per-step prompt.
	g := New("auto", nil, nil, []string{`D:\ws`}, time.Minute)
	tool := &fakeTool{name: "forbidden.tool", perm: types.PermissionForbidden}
	d := g.EvaluateStep(tool, map[string]any{}, true)
	if !d.Blocked {
		t.Fatalf("PermissionForbidden 的工具即使 preApproved=true 也应被硬拦截: %+v", d)
	}
	if d.NeedApproval {
		t.Error("Blocked 的决策不应同时要求审批")
	}
}
