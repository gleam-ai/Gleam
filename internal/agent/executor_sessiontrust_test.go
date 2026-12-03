package agent

import (
	"context"
	"testing"
	"time"

	"gleam/internal/harness/safety"
	"gleam/pkg/types"
)

// Regression test for a CodeRabbit finding on PR #138: adding "computer_use"
// to safety.sessionTrustTools also activated the executor's tool-wide denial
// cache (state.grants.denied["tool:"+name]) for every risk level, not just
// the L1-downgraded case the comment next to that map entry describes.
// Rejecting one L2 call (e.g. a click) must not silently auto-deny a later,
// unrelated L2 call on the same tool without ever asking again -- L2 means
// "ask every single time".
func TestExecute_L2ToolDenialNotCachedAcrossIndependentCalls(t *testing.T) {
	reg := newTestRegistry()
	reg.MustRegister(&funcTool{name: "computer_use", perm: types.PermissionFullAccess,
		fn: func(context.Context, map[string]any) (any, error) { return "ok", nil },
	})
	n := &recordingNotifier{approveAll: false}
	e := &Executor{Reg: reg, Gate: safety.New("auto", nil, nil, nil, time.Second), Notifier: n, DataDir: t.TempDir()}
	res := e.Execute(context.Background(), types.Plan{Steps: []types.Step{
		{ID: "s1", Tool: "computer_use"},
		{ID: "s2", Tool: "computer_use"},
	}}, "t", "auto", false)

	if res.ByID["s1"].Status != types.StepFailed || res.ByID["s2"].Status != types.StepFailed {
		t.Fatalf("两次独立的 L2 调用在拒绝后都应失败，实际 %+v", res)
	}
	// Before the fix: rejecting s1 cached "tool:computer_use" as denied, so
	// s2 failed immediately without ever calling OnApproval -- only 1
	// prompt would show up here instead of 2.
	if len(n.approvals) != 2 {
		t.Fatalf("每次独立的 L2 调用都必须单独询问，即使前一次被拒绝；实际收到 %d 次审批请求（%+v）", len(n.approvals), n.approvals)
	}
}

// computer_use's screenshot action is downgraded to L1 and IS meant to be
// cached via session trust: rejecting one screenshot should short-circuit a
// later screenshot without re-asking. This is the case the sessionTrustTools
// comment actually describes, and must still work after the L2 fix above.
func TestExecute_L1ToolDenialStillCachedAcrossCalls(t *testing.T) {
	reg := newTestRegistry()
	reg.MustRegister(&funcTool{name: "computer_use", perm: types.PermissionUserApproved,
		fn: func(context.Context, map[string]any) (any, error) { return "ok", nil },
	})
	n := &recordingNotifier{approveAll: false}
	e := &Executor{Reg: reg, Gate: safety.New("auto", nil, nil, nil, time.Second), Notifier: n, DataDir: t.TempDir()}
	res := e.Execute(context.Background(), types.Plan{Steps: []types.Step{
		{ID: "s1", Tool: "computer_use"},
		{ID: "s2", Tool: "computer_use"},
	}}, "t", "auto", false)

	if res.ByID["s1"].Status != types.StepFailed || res.ByID["s2"].Status != types.StepFailed {
		t.Fatalf("两次 L1 调用在拒绝后都应失败，实际 %+v", res)
	}
	if len(n.approvals) != 1 {
		t.Fatalf("L1 的会话级信任拒绝应该被缓存，第二次不应再询问；实际收到 %d 次审批请求（%+v）", len(n.approvals), n.approvals)
	}
}
