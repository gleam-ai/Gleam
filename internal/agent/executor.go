package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"gleam/internal/harness/registry"
	"gleam/internal/harness/safety"
	"gleam/internal/tools/toolutil"
	"gleam/pkg/types"
)

type Executor struct {
	Reg            *registry.Registry
	Gate           *safety.Gate
	Notifier       Notifier
	MaxConcurrency int
	StepTimeout    time.Duration
	StepRetries    int
	Dedupe         bool
	MaxOutputRunes int
	DataDir        string
	Reviewer       Reviewer
	Goal           string
	OnUsage        func(taskID string, toolCalls, retries, deduped int)
	Carried        map[string]types.StepResult
	Sink           StepSink
	// Grants carries user-approved outside directories across replans of the
	// same task; nil starts a fresh boundary.
	Grants *pathGrants
	// Hooks are user-configured tool lifecycle hooks; nil = not configured.
	// pre_tool runs after the gate approves and right before execution
	// (exit 2 blocks), post_tool notifies after the finish.
	Hooks *HookRunner
	// Composer rewrites a reply step from the evidence its dependencies
	// returned; nil keeps the planned text as written (see ReplyComposer).
	Composer ReplyComposer
}

type StepSink interface {
	RecordStep(taskID string, r types.StepResult)
}

type Reviewer interface {
	Review(userGoal, tool string, args map[string]any) (approved bool, reason string)
}

func (e *Executor) reportUsage(taskID string, toolCalls, retries, deduped int) {
	if e == nil || e.OnUsage == nil {
		return
	}
	e.OnUsage(taskID, toolCalls, retries, deduped)
}

func (e *Executor) readOnly(tool types.Tool) bool {
	if tool == nil {
		return false
	}
	if e.Gate == nil {
		return tool.Permission() == types.PermissionReadOnly
	}
	return e.Gate.EffectivePermission(tool) == types.PermissionReadOnly
}

func (e *Executor) capOutput(v any, taskID, spillID string) any {
	if e.MaxOutputRunes <= 0 {
		return v
	}
	if s, ok := v.(string); ok {
		return e.fitRunes(s, taskID, spillID)
	}
	b, err := json.Marshal(v)
	if err != nil {
		return v
	}
	if len([]rune(string(b))) <= e.MaxOutputRunes {
		return v
	}
	return e.fitRunes(string(b), taskID, spillID)
}

const spillMinBudget = 160

const truncNoteMinBody = 80

func (e *Executor) fitRunes(s, taskID, spillID string) string {
	r := []rune(s)
	budget := e.MaxOutputRunes
	if len(r) <= budget {
		return s
	}
	if budget < spillMinBudget {
		return string(r[:budget])
	}
	note := e.truncNote(len(r), taskID, spillID, s)
	body := budget - len([]rune(note))
	if body < truncNoteMinBody {
		return string(r[:budget])
	}
	head := body * 3 / 5
	tail := body - head
	return string(r[:head]) + note + string(r[len(r)-tail:])
}

func (e *Executor) truncNote(total int, taskID, spillID, content string) string {
	if p, err := SpillOutput(e.DataDir, taskID, spillID, content); err == nil {
		return fmt.Sprintf("\n…[已截断：原始 %d 字。完整内容见 %s（临时文件，任务结束后可能被清理）]…\n", total, p)
	} else {
		return fmt.Sprintf("\n…[已截断：原始 %d 字。完整内容未能落盘（%v），请缩小读取范围或用 file.read 按路径精确取用]…\n", total, err)
	}
}

func stepFingerprint(tool string, args map[string]any) string {
	b, err := json.Marshal(args)
	if err != nil {
		return tool + "|<?>"
	}
	return tool + "|" + string(b)
}

type Result struct {
	Steps        []types.StepResult
	ByID         map[string]*types.StepResult
	ExecutedPlan types.Plan
	ReplyText    string
	// ReplyIncomplete records that the final reply was produced best-effort
	// while evidence was missing or references remained unresolved. Executor
	// owns this fact because it sees both degradation and dependency results.
	ReplyIncomplete bool
	Succeeded       int
	Failed          int
	Skipped         int
	Empty           int
	Total           int
	Carried         int
	Cancelled       bool
	PreImages       []preImage
}

type cachedCall struct {
	out     any
	outcome types.StepOutcome
	note    string
}

type execState struct {
	plan     types.Plan
	results  []types.StepResult
	finished []chan struct{}
	idxOf    map[string]int

	mu       sync.Mutex
	done     map[string]cachedCall
	failed   map[string]string
	inflight map[string]chan struct{}
	degraded map[string]bool // reply steps whose args got an injected placeholder

	grants *pathGrants
	snap   *snapshotter
}

func (s *execState) markDegraded(id string) {
	s.mu.Lock()
	if s.degraded == nil {
		s.degraded = map[string]bool{}
	}
	s.degraded[id] = true
	s.mu.Unlock()
}

func (s *execState) wasDegraded(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.degraded[id]
}

// replyDepsMissing reports whether a reply step had an upstream step that did
// not succeed. The model can write "done" without referencing the failed
// step at all, so checking only the injected placeholders is not enough.
func replyDepsMissing(step types.Step, state *execState) bool {
	for _, dep := range step.DependsOn {
		i, ok := state.idxOf[dep]
		if !ok {
			continue
		}
		dr := state.results[i]
		if dr.Status != types.StepSucceeded || dr.Outcome == types.OutcomeFailed {
			return true
		}
	}
	return false
}

func replyHasResidualRef(r types.StepResult) bool {
	out, ok := r.Output.(map[string]any)
	if !ok {
		return false
	}
	text, ok := out["text"].(string)
	return ok && hasRefs(text)
}

// Grants never outlive a task; write approval covers only the current step.
type pathGrants struct {
	approvalMu sync.Mutex
	mu         sync.Mutex
	reads      []string
	denied     map[string]bool
}

func (g *pathGrants) add(paths []string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.reads = appendRoots(g.reads, paths...)
}

func (g *pathGrants) roots(base []string, readOnly bool) []string {
	out := append([]string(nil), base...)
	if g == nil || !readOnly {
		return out
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	return appendRoots(out, g.reads...)
}

func appendRoots(roots []string, dirs ...string) []string {
	for _, d := range dirs {
		if strings.TrimSpace(d) == "" {
			continue
		}
		d = filepath.Clean(d)
		seen := false
		for _, have := range roots {
			if filepath.Clean(have) == d {
				seen = true
				break
			}
		}
		if !seen {
			roots = append(roots, d)
		}
	}
	return roots
}

func (s *execState) tryAcquire(fp string) (chan struct{}, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ch, ok := s.inflight[fp]; ok {
		return ch, false
	}
	ch := make(chan struct{})
	s.inflight[fp] = ch
	return ch, true
}

func (s *execState) release(fp string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ch, ok := s.inflight[fp]; ok {
		close(ch)
		delete(s.inflight, fp)
	}
}

func (s *execState) cacheLoad(fp string) (cachedCall, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.done[fp]
	return v, ok
}

func (s *execState) cacheStore(fp string, out any, outcome types.StepOutcome, note string) {
	s.mu.Lock()
	s.done[fp] = cachedCall{out: out, outcome: outcome, note: note}
	s.mu.Unlock()
}

func (s *execState) failedLoad(fp string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.failed[fp]
	return v, ok
}

func (s *execState) failedStore(fp, errMsg string) {
	s.mu.Lock()
	s.failed[fp] = errMsg
	s.mu.Unlock()
}

func (s *execState) resultOf(ctx context.Context, id string) (*types.StepResult, bool) {
	i, ok := s.idxOf[id]
	if !ok {
		return nil, false
	}
	select {
	case <-s.finished[i]:
	case <-ctx.Done():
		return nil, false
	}
	return &s.results[i], true
}

func (e *Executor) record(taskID string, r types.StepResult) {
	if e.Sink == nil {
		return
	}
	e.Sink.RecordStep(taskID, r)
}

func (e *Executor) Execute(ctx context.Context, plan types.Plan, taskID, mode string, preApproved bool) *Result {
	ctx = withTaskID(ctx, taskID)
	res := &Result{Total: len(plan.Steps), ByID: map[string]*types.StepResult{}}
	if res.Total == 0 {
		return res
	}
	res.ExecutedPlan = types.Plan{Goal: plan.Goal, EstimatedTime: plan.EstimatedTime}
	if err := types.ValidateStepGraph(plan.Steps); err != nil {
		now := time.Now()
		for _, st := range plan.Steps {
			r := types.StepResult{
				StepID: st.ID, Tool: st.Tool, Status: types.StepFailed,
				Error: fmt.Sprintf("计划依赖不合法: %v", err), ErrorKind: types.ErrParam,
				StartedAt: now, FinishedAt: now,
			}
			res.Steps = append(res.Steps, r)
			res.ByID[r.StepID] = &res.Steps[len(res.Steps)-1]
			res.Failed++
		}
		return res
	}

	state := &execState{
		plan:     plan,
		results:  make([]types.StepResult, res.Total),
		finished: make([]chan struct{}, res.Total),
		idxOf:    map[string]int{},
		done:     map[string]cachedCall{},
		failed:   map[string]string{},
		inflight: map[string]chan struct{}{},
		degraded: map[string]bool{},
		grants:   e.Grants,
		snap:     newSnapshotter(e.DataDir, taskID),
	}
	if state.grants == nil {
		state.grants = &pathGrants{}
	}
	for i := range state.finished {
		state.finished[i] = make(chan struct{})
	}
	for i, st := range plan.Steps {
		state.idxOf[st.ID] = i
	}

	carried := 0
	for i, st := range plan.Steps {
		prev, ok := e.Carried[st.ID]
		if !ok {
			continue
		}
		prev.StepID = st.ID
		prev.Tool = st.Tool
		prev.Carried = true
		state.results[i] = prev
		close(state.finished[i])
		e.record(taskID, state.results[i])
		carried++
	}

	conc := e.MaxConcurrency
	if conc <= 0 {
		conc = 8
	}
	sem := make(chan struct{}, conc)
	timeout := e.StepTimeout
	if timeout <= 0 {
		timeout = 30 * time.Second
	}

	var doneCount atomic.Int64
	doneCount.Store(int64(carried))
	var wg sync.WaitGroup
	total := int64(res.Total)
	notify := func(ev types.ProgressEvent) {
		if e.Notifier != nil {
			e.Notifier.OnProgress(ev)
		}
	}
	if carried > 0 {
		notify(progress(taskID, "execute",
			fmt.Sprintf("开始执行 %d 个步骤（前 %d 步沿用上次结果，不会重新执行）", total, carried), 10, "info"))
	} else {
		notify(progress(taskID, "execute", fmt.Sprintf("开始执行 %d 个步骤", total), 10, "info"))
	}

	for i := range plan.Steps {
		if _, ok := e.Carried[plan.Steps[i].ID]; ok {
			continue
		}
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			step := plan.Steps[i]

			var depFailed []string
			needsHuman := false
			for _, dep := range step.DependsOn {
				if _, exists := state.idxOf[dep]; !exists {
					continue
				}
				dr, _ := state.resultOf(ctx, dep)
				if ctx.Err() != nil {
					depFailed = append(depFailed, dep)
					break
				}
				if dr == nil || dr.Status != types.StepSucceeded {
					depFailed = append(depFailed, dep)
					if dr != nil && dr.ErrorKind == types.ErrNeedsHuman {
						needsHuman = true
					}
				}
			}
			// The reply is the terminal deliverable, not a side-effecting action:
			// a redundant exploration step failing must not swallow the answer the
			// other steps already gathered, so it runs best-effort with missing
			// evidence marked inline. A needs-human blocker (challenge page, login
			// wall) is the exception -- a hollow reply would mask a task that
			// genuinely needs the user, so the reply stays skipped and the handoff
			// path delivers the actionable next step instead.
			replyBestEffort := step.Tool == "reply" && !needsHuman
			if len(depFailed) > 0 && replyBestEffort {
				notify(progress(taskID, "execute",
					fmt.Sprintf("↪ %s 是最终答复，依赖未满足仍尽力产出", step.ID),
					progressPct(doneCount.Load(), total, 10, 80), "warn"))
			}
			if len(depFailed) > 0 && !replyBestEffort {
				state.results[i] = types.StepResult{
					StepID: step.ID, Tool: step.Tool, Status: types.StepSkipped,
					Error:     fmt.Sprintf("依赖步骤未成功: %s", strings.Join(depFailed, ", ")),
					StartedAt: time.Now(), FinishedAt: time.Now(),
				}
				close(state.finished[i])
				e.record(taskID, state.results[i])
				n := doneCount.Add(1)
				notify(progress(taskID, "execute", fmt.Sprintf("⏭ 跳过 %s（依赖未满足）", step.ID), progressPct(n, total, 10, 80), "warn"))
				e.emitTool(types.ToolEvent{
					TaskID: taskID, StepID: step.ID, Tool: step.Tool,
					Phase: types.ToolEnd, Title: step.Describe(),
					Status: types.ToolSkipped,
					Error:  fmt.Sprintf("依赖步骤未成功：%s", strings.Join(depFailed, ", ")),
				})
				return
			}
			if ctx.Err() != nil {
				state.results[i] = types.StepResult{
					StepID: step.ID, Tool: step.Tool, Status: types.StepSkipped,
					Error: "任务已取消", StartedAt: time.Now(), FinishedAt: time.Now(),
				}
				close(state.finished[i])
				e.record(taskID, state.results[i])
				n := doneCount.Add(1)
				notify(progress(taskID, "execute", fmt.Sprintf("⏭ 跳过 %s（任务已取消）", step.ID), progressPct(n, total, 10, 80), "warn"))
				e.emitTool(types.ToolEvent{
					TaskID: taskID, StepID: step.ID, Tool: step.Tool,
					Phase: types.ToolEnd, Title: step.Describe(),
					Status: types.ToolSkipped, Error: "任务已取消",
				})
				return
			}

			state.results[i] = e.runStepGuarded(ctx, state, step, taskID, mode, preApproved, timeout, sem)
			close(state.finished[i])
			e.record(taskID, state.results[i])

			n := doneCount.Add(1)
			r := state.results[i]
			icon, kind := "✅", "info"
			if r.Status == types.StepFailed {
				icon, kind = "❌", "error"
			}
			notify(progress(taskID, "execute",
				fmt.Sprintf("%s %s %s（%d/%d）", icon, step.ID, step.Describe(), n, total),
				progressPct(n, total, 10, 80), kind))
		}(i)
	}
	wg.Wait()

	for i := range state.results {
		r := state.results[i]
		res.Steps = append(res.Steps, r)
		res.ByID[r.StepID] = &res.Steps[i]
		if r.Tool == "reply" && r.Status == types.StepSucceeded && !res.ReplyIncomplete {
			if state.wasDegraded(r.StepID) || replyDepsMissing(plan.Steps[i], state) || replyHasResidualRef(r) {
				res.ReplyIncomplete = true
			}
		}
		if r.Carried {
			res.Carried++
		}
		switch {
		case r.Status == types.StepSucceeded && r.Outcome == types.OutcomeFailed:
			res.Failed++
		case r.Status == types.StepSucceeded:
			res.Succeeded++
			if r.Outcome == types.OutcomeEmpty {
				res.Empty++
			}
			if r.Tool == "reply" && res.ReplyText == "" {
				if m, ok := r.Output.(map[string]any); ok {
					if text, ok := m["text"].(string); ok {
						res.ReplyText = text
					}
				}
			}
		case r.Status == types.StepFailed:
			res.Failed++
		default:
			res.Skipped++
		}
		exec := types.Step{ID: r.StepID, Tool: r.Tool, DependsOn: plan.Steps[i].DependsOn, Description: plan.Steps[i].Description}
		if r.FinalArgs != nil {
			exec.Args = r.FinalArgs
		} else {
			exec.Args = plan.Steps[i].Args
		}
		res.ExecutedPlan.Steps = append(res.ExecutedPlan.Steps, exec)
	}
	if res.ReplyIncomplete {
		notify(progress(taskID, "execute", "⚠ 最终答复证据不完整或仍有未解析引用，本次不会判定为完成", 80, "warn"))
	}
	if ctx.Err() != nil {
		res.Cancelled = true
	} else {
		for _, r := range res.Steps {
			if r.Status == types.StepSkipped && strings.Contains(r.Error, "取消") {
				res.Cancelled = true
				break
			}
		}
	}
	PruneSpill(e.DataDir, spillMaxTasks)
	PruneSnapshots(e.DataDir, snapshotMaxTasks)
	res.PreImages = state.snap.records()
	return res
}

func (e *Executor) runStepGuarded(ctx context.Context, state *execState, step types.Step, taskID, mode string, preApproved bool, timeout time.Duration, sem chan struct{}) (r types.StepResult) {
	started := time.Now()
	defer func() {
		p := recover()
		if p == nil {
			return
		}
		r = types.StepResult{
			StepID:     step.ID,
			Tool:       step.Tool,
			Status:     types.StepFailed,
			ErrorKind:  types.ErrInternal,
			Error:      panicBrief(p),
			StartedAt:  started,
			FinishedAt: time.Now(),
		}
		r.DurationMS = r.FinishedAt.Sub(started).Milliseconds()
		e.emitTool(toolEndEvent(taskID, step, r))
	}()
	return e.runStep(ctx, state, step, taskID, mode, preApproved, timeout, sem)
}

func panicBrief(p any) string {
	lines := strings.Split(string(debug.Stack()), "\n")
	if len(lines) > 7 {
		lines = lines[:7]
	}
	return fmt.Sprintf("工具 panic: %v\n%s", p, strings.TrimRight(strings.Join(lines, "\n"), "\n"))
}

func (e *Executor) adjudicate(ctx context.Context, tool types.Tool, args map[string]any, preApproved, review bool) safety.Decision {
	dec := e.Gate.EvaluateStepIn(ctx, tool, args, preApproved)
	// A Blocked decision has no approval channel; it must never be handed to
	// the reviewer model, whose only possible effect here would be to flip
	// NeedApproval to true and accidentally open one. Check it ahead of the
	// other guards, not folded into them.
	if !review || dec.Blocked || dec.NeedApproval || dec.Risk == "low" || e.Reviewer == nil {
		return dec
	}
	if ok, why := e.Reviewer.Review(e.Goal, tool.Name(), args); !ok {
		if e.Gate != nil {
			e.Gate.Record(safety.AuditEntry{
				Tool: tool.Name(), Risk: dec.Risk, Action: "reviewed_block",
				Reason: "审核模型标记，已升级为人工确认", Detail: why,
			})
		}
		dec.NeedApproval = true
		dec.Reason = "审核模型认为这个动作超出了目标范围：" + why
	}
	return dec
}

func (e *Executor) awaitApproval(ctx context.Context, r *types.StepResult, taskID string, step types.Step, dec safety.Decision) (approved, cancelled bool) {
	args, err := json.Marshal(step.Args)
	if err != nil {
		r.Status, r.ErrorKind, r.Error = types.StepFailed, types.ErrParam, err.Error()
		return false, false
	}
	req := types.ApprovalRequest{
		TaskID: taskID,
		Plan:   []string{fmt.Sprintf("%s: %s", step.Tool, args)},
		Risk:   dec.Risk,
		Reason: dec.Reason,
		StepID: step.ID,
	}
	if e.Gate != nil {
		e.Gate.MarkPending(safety.PendingApproval{
			TaskID: taskID, StepID: step.ID, Tool: step.Tool,
			Risk: dec.Risk, Reason: dec.Reason,
		})
	}
	clearPending := func() {
		if e.Gate != nil {
			e.Gate.ClearPending(taskID, step.ID)
		}
	}
	respCh := make(chan types.ApprovalResponse, 1)
	if e.Notifier != nil {
		go func() { respCh <- e.Notifier.OnApproval(req) }()
	} else {
		respCh <- types.ApprovalResponse{Approved: false, Note: "无审批通道", Unattended: true}
	}
	actx, acancel := context.WithTimeout(ctx, e.Gate.ApprovalTimeoutDuration())
	var note string
	unattended := false
	select {
	case resp := <-respCh:
		approved, note, unattended = resp.Approved, resp.Note, resp.Unattended
	case <-actx.Done():
		if ctx.Err() != nil {
			r.Status = types.StepSkipped
			r.Error = "任务已取消"
			acancel()
			clearPending()
			return false, true
		}
		note = "审批超时，自动拒绝"
	}
	acancel()
	clearPending()
	if e.Gate != nil && approved {
		// Approving a network/privacy tool trusts it for the whole session;
		// file writes are not on the Gate allowlist, so approval still covers
		// only the current step.
		e.Gate.TrustForSession(step.Tool)
	}
	if e.Gate != nil {
		action := "approved"
		switch {
		case unattended:
			action = "unattended"
		case !approved:
			action = "denied"
		}
		// RequestID = step.ID：让留痕可以被精确追溯回具体那一次任务步骤，
		// 不是只能按工具名模糊归堆、靠时间段去猜是哪一次。
		e.Gate.Record(safety.AuditEntry{
			Tool: step.Tool, Risk: dec.Risk, Action: action, RequestID: step.ID,
			Reason: dec.Reason, Detail: note,
		})
	}
	if !approved {
		r.Status = types.StepFailed
		if unattended {
			r.Error = types.ErrStepUnattended.Error()
		} else {
			r.Error = types.ErrStepRejected.Error()
		}
		if note != "" {
			r.Error += "（" + note + "）"
		}
		r.ErrorKind = types.ErrPermission
	}
	return approved, false
}

func (e *Executor) runStep(ctx context.Context, state *execState, step types.Step, taskID, mode string, preApproved bool, timeout time.Duration, sem chan struct{}) types.StepResult {
	start := time.Now()
	r := types.StepResult{StepID: step.ID, Tool: step.Tool, Status: types.StepRunning, StartedAt: start}
	dispatched := false
	finalize := func() types.StepResult {
		r.FinishedAt = time.Now()
		r.DurationMS = time.Since(start).Milliseconds()
		if dispatched {
			e.emitTool(toolEndEvent(taskID, step, r))
		}
		return r
	}

	tool, ok := e.Reg.Get(step.Tool)
	if !ok {
		r.Status = types.StepFailed
		r.Error = fmt.Sprintf("工具 %q 不存在", step.Tool)
		r.ErrorKind = types.ErrNotFound
		return finalize()
	}

	// Pin the approval boundary at dispatch: the step may wait for its
	// semaphore slot while a workspace switch rewrites the live roots. The
	// task's grants overlay it so a directory the user already approved in
	// this task is not asked about again.
	baseRoots := toolutil.RootsFrom(ctx, nil)
	if baseRoots == nil && e.Gate != nil {
		baseRoots = e.Gate.RootSnapshot()
	}
	readOnlyTool := e.readOnly(tool)
	if len(baseRoots) > 0 {
		ctx = toolutil.WithRoots(ctx, state.grants.roots(baseRoots, readOnlyTool))
	}

	ctx = safety.WithMode(ctx, mode)
	// A reply synthesizes whatever evidence exists; a failed or missing upstream
	// step degrades to an inline placeholder instead of failing the whole answer.
	// Other tools keep strict substitution: a write that needs a failed read's
	// output must not run on a hole.
	bestEffort := step.Tool == "reply"
	args, err := substituteArgs(step.Args, func(ref string) (any, bool, error) {
		id, path := splitRef(ref)
		dep, ok := state.resultOf(ctx, id)
		if !ok {
			if ctx.Err() != nil {
				return nil, false, fmt.Errorf("任务已取消")
			}
			if bestEffort {
				state.markDegraded(step.ID)
				return fmt.Sprintf("（步骤 %s 无结果）", id), true, nil
			}
			return nil, false, fmt.Errorf("引用的步骤 %q 不存在", id)
		}
		if dep.Status != types.StepSucceeded || dep.Outcome == types.OutcomeFailed {
			if bestEffort {
				state.markDegraded(step.ID)
				return fmt.Sprintf("（步骤 %s 未成功：%s）", id, dep.Error), true, nil
			}
			return nil, false, fmt.Errorf("引用的步骤 %q 未成功执行", id)
		}
		v, ok := navigate(dep.Output, path)
		if !ok {
			if bestEffort {
				state.markDegraded(step.ID)
				return fmt.Sprintf("（步骤 %s 结果缺少字段 %s）", id, path), true, nil
			}
			return nil, false, fmt.Errorf("步骤 %q 的结果中不存在字段 %q", id, path)
		}
		return e.capOutput(v, taskID, id), true, nil
	})
	if err != nil {
		r.Status = types.StepFailed
		r.Error = err.Error()
		r.ErrorKind = types.ErrParam
		return finalize()
	}
	if step.Tool == "reply" {
		if text, ok := args["text"]; ok {
			if _, ok := text.(string); !ok {
				args["text"] = stringify(text)
			}
		}
		if len(step.DependsOn) > 0 || hasRefs(step.Args) {
			composeCtx, cancelCompose := context.WithTimeout(ctx, timeout)
			args = e.composeReply(composeCtx, args)
			cancelCompose()
		}
	}
	r.FinalArgs = args
	if err := toolutil.ValidateArgs(tool, args); err != nil {
		r.Status = types.StepFailed
		r.Error = fmt.Sprintf("工具 %s 参数不合法: %v", tool.Name(), err)
		r.ErrorKind = types.ErrParam
		return finalize()
	}

	if !func() bool {
		pre := preApproved && !hasRefs(step.Args)
		boundary := e.Gate.EvaluateStepIn(ctx, tool, args, pre)
		if len(boundary.Outside) > 0 || (boundary.NeedApproval && e.Gate.CanTrustForSession(tool.Name())) {
			// Concurrent steps recheck shared grants after the first answer arrives.
			state.grants.approvalMu.Lock()
			defer state.grants.approvalMu.Unlock()
			ctx = toolutil.WithRoots(ctx, state.grants.roots(baseRoots, readOnlyTool))
		}
		if ctx.Err() != nil {
			r.Status, r.Error = types.StepSkipped, "任务已取消"
			return false
		}
		dec := e.adjudicate(ctx, tool, args, pre, true)
		if dec.Blocked {
			if e.Gate != nil {
				e.Gate.Record(safety.AuditEntry{
					Tool: step.Tool, Risk: dec.Risk, Action: "blocked",
					Reason: dec.Reason, RequestID: step.ID,
				})
			}
			r.Status, r.ErrorKind, r.Error = types.StepFailed, types.ErrPermission, dec.Reason
			return false
		}
		var denialKeys []string
		for _, p := range dec.Outside {
			denialKeys = append(denialKeys, fmt.Sprintf("%t:%s", readOnlyTool, p))
		}
		// Session-trust denial caching only ever applies to the L1-
		// downgraded case (see sessionTrustTools in safety.go): computer_use
		// and browser_use are trusted for the session, but only their L1
		// actions (screenshot/navigate/read/close) reach that downgrade --
		// click/type stay at L2 ("high"). Caching a "tool:"+name denial for
		// an L2 rejection would silently auto-deny a later, unrelated L2
		// call (e.g. a second click) without ever asking again.
		if e.Gate.CanTrustForSession(tool.Name()) && dec.Risk != "high" {
			denialKeys = append(denialKeys, "tool:"+tool.Name())
		}
		state.grants.mu.Lock()
		denied := false
		for _, key := range denialKeys {
			denied = denied || state.grants.denied[key]
		}
		state.grants.mu.Unlock()
		if denied {
			r.Status, r.ErrorKind, r.Error = types.StepFailed, types.ErrPermission, types.ErrStepRejected.Error()
			return false
		}
		if dec.NeedApproval {
			resolved := step
			resolved.Args = args
			if approved, cancelled := e.awaitApproval(ctx, &r, taskID, resolved, dec); cancelled || !approved {
				if !cancelled && len(denialKeys) > 0 {
					state.grants.mu.Lock()
					if state.grants.denied == nil {
						state.grants.denied = map[string]bool{}
					}
					for _, key := range denialKeys {
						state.grants.denied[key] = true
					}
					state.grants.mu.Unlock()
				}
				return false
			}
		} else if dec.Risk != "low" && e.Gate != nil {
			e.Gate.Record(safety.AuditEntry{
				Tool: step.Tool, Risk: dec.Risk, Action: "auto", Reason: dec.Reason, RequestID: step.ID,
			})
		}
		if len(dec.Outside) > 0 {
			if readOnlyTool {
				state.grants.add(dec.Outside)
			}
			roots := state.grants.roots(baseRoots, readOnlyTool)
			ctx = toolutil.WithRoots(ctx, appendRoots(roots, dec.Outside...))
		}
		return true
	}() {
		return finalize()
	}

	dedupable := e.Dedupe && step.Tool != "reply"
	var fp string
	if dedupable {
		fp = stepFingerprint(step.Tool, args)
		if hit, ok := state.cacheLoad(fp); ok {
			r.Status = types.StepSucceeded
			r.Output = hit.out
			r.Outcome = hit.outcome
			r.Error = hit.note
			r.Deduped = true
			e.reportUsage(taskID, 0, 0, 1)
			if e.Notifier != nil {
				e.Notifier.OnProgress(progress(taskID, "execute",
					fmt.Sprintf("♻️ %s 复用前序相同调用，跳过重复执行", step.ID), 0, "info"))
			}
			return finalize()
		}
		if errMsg, ok := state.failedLoad(fp); ok {
			r.Status = types.StepFailed
			r.Error = fmt.Sprintf("与已失败的调用完全相同，已跳过（原因：%s）", types.Shorten(errMsg, 120))
			r.ErrorKind = types.ClassifyError(errMsg)
			r.Deduped = true
			e.reportUsage(taskID, 0, 0, 1)
			if e.Notifier != nil {
				e.Notifier.OnProgress(progress(taskID, "execute",
					fmt.Sprintf("⏭ %s 跳过重复的失败调用（%s）", step.ID, step.Describe()), 0, "warn"))
			}
			return finalize()
		}
		if ch, mine := state.tryAcquire(fp); !mine {
			select {
			case <-ch:
			case <-ctx.Done():
			}
			if hit, ok := state.cacheLoad(fp); ok {
				r.Status = types.StepSucceeded
				r.Output = hit.out
				r.Outcome = hit.outcome
				r.Error = hit.note
				r.Deduped = true
				e.reportUsage(taskID, 0, 0, 1)
				return finalize()
			}
			if errMsg, ok := state.failedLoad(fp); ok {
				r.Status = types.StepFailed
				r.Error = fmt.Sprintf("与已失败的调用完全相同，已跳过（原因：%s）", types.Shorten(errMsg, 120))
				r.ErrorKind = types.ClassifyError(errMsg)
				r.Deduped = true
				e.reportUsage(taskID, 0, 0, 1)
				return finalize()
			}
		} else {
			_ = ch
			defer state.release(fp)
		}
	}

	if tool.Permission() != types.PermissionReadOnly {
		state.snap.capture(ctx, step.ID, step.Tool, tool, args)
	}

	// pre_tool hook: runs only once the gate and dedupe have approved and
	// the step is really about to execute. Exit 2 blocks this call (it is
	// not stored in the dedupe cache -- a blocked call produced no result,
	// retrying is legal).
	if e.Hooks != nil {
		if reason := e.Hooks.PreTool(ctx, tool.Name(), args); reason != "" {
			r.Status = types.StepFailed
			r.Error = reason
			r.ErrorKind = types.ErrPermission
			return finalize()
		}
	}

	executed := false
	if e.Hooks != nil {
		// post_tool hook: registered before the <sem> release (LIFO, later defers
		// run first) so it actually executes after the semaphore is returned; it
		// fires at most once, and only for steps that really executed.
		defer func() {
			if executed {
				e.Hooks.PostTool(ctx, tool.Name(), args, r.Status == types.StepSucceeded, r.Error)
			}
		}()
	}

	dispatched = true
	e.emitTool(types.ToolEvent{
		TaskID:    taskID,
		StepID:    step.ID,
		Tool:      step.Tool,
		Phase:     types.ToolStart,
		Title:     step.Describe(),
		Detail:    toolDetail(args),
		Status:    "running",
		StartedAt: start,
	})

	select {
	case sem <- struct{}{}:
	case <-ctx.Done():
		r.Status = types.StepSkipped
		r.Error = "任务已取消"
		return finalize()
	}
	defer func() { <-sem }()
	if ctx.Err() != nil {
		r.Status = types.StepSkipped
		r.Error = "任务已取消"
		return finalize()
	}
	attempts := 1 + e.StepRetries
	if attempts < 1 {
		attempts = 1
	}
	for attempt := 1; ; attempt++ {
		e.reportUsage(taskID, 1, 0, 0)
		executed = true
		tctx, cancel := context.WithTimeout(ctx, timeout)
		out, err := tool.Execute(tctx, args)
		timedOut := ctx.Err() == nil && pastDeadline(tctx)
		cancel()
		if ctx.Err() != nil {
			r.Status = types.StepSkipped
			r.Error = "任务已取消"
			return finalize()
		}
		if err == nil {
			// A tool that finished right at the deadline still finished: the
			// result is real, so accept it instead of throwing it away and
			// re-running the work.
			r.Status = types.StepSucceeded
			r.Output = out
			r.Outcome = types.OutcomeOK
			// A previous timed-out attempt left its error on r; success must
			// clear it unconditionally, not only for OutcomeReporter tools.
			r.Error = ""
			r.ErrorKind = ""
			if rep, ok := tool.(types.OutcomeReporter); ok {
				if oc, note := rep.Outcome(args, out); oc != "" {
					r.Outcome = oc
					r.Error = note
					if oc == types.OutcomeFailed {
						r.ErrorKind = types.ClassifyError(note)
					}
				}
			}
			if dedupable && e.readOnly(tool) {
				state.cacheStore(fp, out, r.Outcome, r.Error)
			}
			r.Attempt = attempt
			r.Retried = attempt > 1
			return finalize()
		}
		r.Status = types.StepFailed
		r.Outcome = types.OutcomeFailed
		if timedOut {
			r.Error = fmt.Sprintf("步骤超时（%v）: %v", timeout, err)
			r.ErrorKind = types.ErrTimeout
		} else {
			r.Error = err.Error()
			r.ErrorKind = types.ClassifyError(r.Error)
			if dedupable {
				state.failedStore(fp, r.Error)
			}
			r.Attempt = attempt
			r.Retried = attempt > 1
			return finalize()
		}
		// Retrying a timed-out step is only safe when repeating it cannot
		// duplicate a side effect. A write/shell step may have completed its
		// work before the deadline; a second run would do it twice.
		if attempt >= attempts || !e.readOnly(tool) {
			if dedupable {
				state.failedStore(fp, r.Error)
			}
			r.Attempt = attempt
			r.Retried = attempt > 1
			return finalize()
		}
		e.reportUsage(taskID, 0, 1, 0)
		if e.Notifier != nil {
			e.Notifier.OnProgress(progress(taskID, "execute",
				fmt.Sprintf("⏳ %s 超时，自动重试（第 %d/%d 次）", step.ID, attempt, attempts-1), 0, "warn"))
		}
	}
}

// pastDeadline reads the deadline off the clock, not only off tctx.Err(). The
// cancellation that sets Err runs on a timer goroutine; under load it can run
// after the tool has already returned, and the late failure would then be
// filed as an ordinary error with the wrong ErrorKind instead of a timeout.
func pastDeadline(tctx context.Context) bool {
	if tctx.Err() != nil {
		return true
	}
	deadline, ok := tctx.Deadline()
	return ok && !time.Now().Before(deadline)
}

func substituteArgs(args map[string]any, resolve func(ref string) (any, bool, error)) (map[string]any, error) {
	if len(args) == 0 {
		return args, nil
	}
	return substMap(args, resolve)
}

func substMap(m map[string]any, resolve func(ref string) (any, bool, error)) (map[string]any, error) {
	out := make(map[string]any, len(m))
	for k, v := range m {
		sv, err := substValue(v, resolve)
		if err != nil {
			return nil, err
		}
		out[k] = sv
	}
	return out, nil
}

func substValue(v any, resolve func(ref string) (any, bool, error)) (any, error) {
	switch t := v.(type) {
	case string:
		if ref, ok := exactRef(t); ok {
			v, _, err := resolve(ref)
			return v, err
		}
		if strings.Contains(t, "{ref:") || strings.Contains(t, "$ref:") {
			return interpRef(t, resolve)
		}
		return t, nil
	case map[string]any:
		return substMap(t, resolve)
	case []any:
		arr := make([]any, 0, len(t))
		for _, item := range t {
			sv, err := substValue(item, resolve)
			if err != nil {
				return nil, err
			}
			arr = append(arr, sv)
		}
		return arr, nil
	default:
		return t, nil
	}
}

func exactRef(s string) (string, bool) {
	start, end, ref, ok := types.NextReference(s)
	if !ok || start != 0 || end != len(s) || !strings.HasPrefix(s, "$ref:") {
		return "", false
	}
	return ref, true
}

func hasRefs(v any) bool {
	switch t := v.(type) {
	case string:
		_, _, _, ok := types.NextReference(t)
		return ok
	case map[string]any:
		for _, item := range t {
			if hasRefs(item) {
				return true
			}
		}
	case []any:
		for _, item := range t {
			if hasRefs(item) {
				return true
			}
		}
	}
	return false
}

func splitRef(ref string) (id, path string) {
	if i := strings.Index(ref, "."); i >= 0 {
		return ref[:i], ref[i+1:]
	}
	return ref, ""
}

func navigate(v any, path string) (any, bool) {
	if path == "" {
		return v, true
	}
	parts := strings.Split(path, ".")
	for _, p := range parts {
		switch t := v.(type) {
		case map[string]any:
			if nv, ok := t[p]; ok {
				v = nv
				continue
			}
			return nil, false
		case []any:
			idx := 0
			if _, err := fmt.Sscanf(p, "%d", &idx); err != nil || idx < 0 || idx >= len(t) {
				return nil, false
			}
			v = t[idx]
			continue
		default:
			return nil, false
		}
	}
	return v, true
}

func interpRef(s string, resolve func(ref string) (any, bool, error)) (any, error) {
	var b strings.Builder
	for {
		start, end, ref, ok := types.NextReference(s)
		if !ok {
			b.WriteString(s)
			break
		}
		b.WriteString(s[:start])
		v, _, err := resolve(ref)
		if err != nil {
			return nil, err
		}
		b.WriteString(stringify(v))
		s = s[end:]
	}
	return b.String(), nil
}

func stringify(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Sprintf("%v", v)
	}
	return string(b)
}

func progress(taskID, phase, msg string, pct int, kind string) types.ProgressEvent {
	return types.ProgressEvent{TaskID: taskID, Phase: phase, Message: msg, Progress: pct, Kind: kind}
}

func progressPct(done, total int64, base, span int) int {
	if total == 0 {
		return base
	}
	return base + int(int64(span)*done/total)
}

func (e *Executor) emitTool(ev types.ToolEvent) {
	if e.Notifier == nil {
		return
	}
	if tn, ok := toolSink(e.Notifier); ok {
		tn.OnTool(ev)
	}
}

func toolEndEvent(taskID string, step types.Step, r types.StepResult) types.ToolEvent {
	ev := types.ToolEvent{
		TaskID:     taskID,
		StepID:     step.ID,
		Tool:       step.Tool,
		Phase:      types.ToolEnd,
		Title:      step.Describe(),
		Status:     types.ToolDone,
		StartedAt:  r.StartedAt,
		DurationMS: r.DurationMS,
	}
	switch {
	case r.Status == types.StepSkipped:
		ev.Status = types.ToolSkipped
	case r.Status == types.StepFailed:
		ev.Status = types.ToolFailed
	}
	ev.Error = types.Shorten(oneLine(r.Error), 160)
	ev.Detail = toolDetail(step.Args)
	if code, ok := exitCodeOf(r.Output); ok {
		ev.ExitCode = &code
	}
	return ev
}

func exitCodeOf(v any) (int, bool) {
	m, ok := v.(map[string]any)
	if !ok {
		return 0, false
	}
	switch x := m["exit_code"].(type) {
	case int:
		return x, true
	case int64:
		return int(x), true
	case float64:
		return int(x), true
	}
	return 0, false
}

var toolDetailKeys = []string{"path", "file", "file_path", "dir", "command", "cmd", "query", "pattern", "url", "name"}

func toolDetail(args map[string]any) string {
	if len(args) == 0 {
		return ""
	}
	for _, k := range toolDetailKeys {
		v, ok := args[k]
		if !ok {
			continue
		}
		if s := oneLine(scalarText(v)); s != "" {
			return types.Shorten(s, 120)
		}
	}
	return ""
}

func scalarText(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case bool, int, int64, float64:
		return fmt.Sprint(x)
	default:
		return ""
	}
}

func oneLine(s string) string {
	return strings.Join(strings.Fields(s), " ")
}
