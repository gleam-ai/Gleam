/* Finance workspace: runs local, deterministic CSV reconciliation and renders
   the result. Amounts are shown exactly as the tool returns them (integer
   cents); the front end never sums or reformats them. */
(() => {
  'use strict';

  const TASKS = {
    reconcile: {
      tool: 'finance.reconcile_csv',
      title: '银行流水对账',
      fields: [
        ['left_csv', 'fin-rec-left', '左侧 CSV'],
        ['right_csv', 'fin-rec-right', '右侧 CSV'],
        ['output_dir', 'fin-rec-out', '产出目录'],
      ],
    },
    crosscheck: {
      tool: 'accounting.cross_ledger_check',
      title: '集团往来核对',
      fields: [
        ['parent_csv', 'fin-cross-parent', '母公司往来 CSV'],
        ['subsidiary_csv', 'fin-cross-subsidiary', '子公司往来 CSV'],
        ['output_dir', 'fin-cross-out', '产出目录'],
      ],
    },
  };

  const RECONCILE_COUNTS = [
    ['matched', '匹配'],
    ['amount_mismatch', '金额不一致'],
    ['date_mismatch', '日期不一致'],
    ['only_in_left', '仅左侧有'],
    ['only_in_right', '仅右侧有'],
    ['duplicate_id', '流水号重复'],
  ];

  const CROSS_COUNTS = [
    ['matched', '勾稽匹配'],
    ['mismatch', '勾稽不平'],
    ['only_in_parent', '仅母公司有'],
    ['only_in_subsidiary', '仅子公司有'],
    ['duplicate_in_parent', '母公司重复'],
    ['duplicate_in_subsidiary', '子公司重复'],
  ];

  const STATUS_LABELS = {
    matched: '匹配',
    amount_mismatch: '金额不一致',
    date_mismatch: '日期不一致',
    only_in_left: '仅左侧有',
    only_in_right: '仅右侧有',
    duplicate_id: '流水号重复',
    mismatch: '勾稽不平',
    only_in_parent: '仅母公司有',
    only_in_subsidiary: '仅子公司有',
    duplicate_in_parent: '母公司重复',
    duplicate_in_subsidiary: '子公司重复',
  };

  const SIDE_LABELS = {
    left: '左侧',
    right: '右侧',
    parent: '母公司',
    subsidiary: '子公司',
  };

  const PHASES = {
    submitting: ['info', '准备中', '正在提交本地核对任务…'],
    waiting: ['warn', '等待审批', '请在下方批准本次本地工具调用'],
    running: ['info', '执行中', '本地确定性计算进行中，请稍候…'],
    success: ['ok', '完成', '核对完成'],
    denied: ['danger', '已拒绝', '本次操作未执行，源文件未改动'],
    timeout: ['warn', '审批超时', '服务端已自动拒绝，本次操作未执行'],
    cancelled: ['info', '已取消', '已撤销本次请求，源文件未改动'],
    failed: ['danger', '失败', '核对未完成，请检查文件与列名'],
  };

  const state = {
    bound: false,
    workspace: '',
    task: 'reconcile',
    current: null,
    runs: [],
  };

  const byId = (id) => document.getElementById(id);

  function mount() {
    if (!byId('finance-shell')) return;
    if (!state.bound) {
      bind();
      state.bound = true;
    }
    refreshWorkspace();
  }

  function bind() {
    const tabs = document.querySelector('.finance-tabs');
    document.querySelectorAll('[data-finance-task]').forEach((btn) => {
      btn.addEventListener('click', () => setTask(btn.dataset.financeTask));
    });
    tabs.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const order = ['reconcile', 'crosscheck'];
      const step = event.key === 'ArrowRight' ? 1 : order.length - 1;
      const next = order[(order.indexOf(state.task) + step) % order.length];
      event.preventDefault();
      setTask(next);
      document.querySelector(`[data-finance-task="${next}"]`).focus();
    });

    byId('fin-form').addEventListener('submit', runTask);
    byId('fin-cancel').addEventListener('click', cancelCurrent);
    byId('fin-rec-swap').addEventListener('click', swapReconcileFiles);

    byId('finance-shell').addEventListener('click', (event) => {
      const pick = event.target.closest('[data-finance-pick]');
      if (pick) {
        pickPath(pick.dataset.financePick, pick.dataset.financeKind || 'file');
        return;
      }
      const browse = event.target.closest('[data-finance-browse]');
      if (browse) {
        openBrowser(
          browse.dataset.financeBrowse,
          browse.dataset.financeKind || 'file',
        );
      }
    });

    window.addEventListener('gleam:approval-resolved', (event) =>
      onApprovalResolved(event.detail),
    );

    setTask('reconcile');
  }

  function setTask(task) {
    if (!TASKS[task]) return;
    state.task = task;
    document.querySelectorAll('[data-finance-task]').forEach((btn) => {
      const active = btn.dataset.financeTask === task;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-finance-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.financePanel !== task;
    });
  }

  async function refreshWorkspace() {
    const chip = byId('fin-ws-chip');
    const pathEl = byId('fin-ws-path');
    state.workspace = '';
    updateAvailability();
    try {
      const ws = await api('GET', '/api/workspace');
      state.workspace = (ws.workspace || '').trim();
    } catch (err) {
      state.workspace = '';
      setChip(chip, 'danger', '工作区读取失败');
      pathEl.textContent = err.message;
      updateAvailability();
      return;
    }
    if (state.workspace) {
      setChip(chip, 'ok', '工作区已连接');
      pathEl.textContent = state.workspace;
      pathEl.title = state.workspace;
      for (const id of ['fin-rec-out', 'fin-cross-out']) {
        const input = byId(id);
        if (!input.value.trim()) input.value = 'finance-reports';
      }
    } else {
      setChip(chip, 'warn', '未设置工作区');
      pathEl.textContent =
        '请先在「设置」中选择工作区目录；财务任务只能读写工作区内的文件。';
      pathEl.removeAttribute('title');
    }
    updateAvailability();
  }

  function setChip(node, tone, text) {
    node.dataset.tone = tone;
    node.textContent = text;
  }

  function updateAvailability() {
    const busy = Boolean(state.current && state.current.active);
    const run = byId('fin-run');
    run.disabled = busy || !state.workspace;
    run.textContent = busy ? '核对中…' : '开始核对';
    byId('fin-cancel').hidden = !busy;
  }

  function swapReconcileFiles() {
    const left = byId('fin-rec-left');
    const right = byId('fin-rec-right');
    const tmp = left.value;
    left.value = right.value;
    right.value = tmp;
    toast('已交换左右两侧文件，差额口径仍为右减左', 'info', 2500);
  }

  async function pickPath(inputId, kind) {
    if (!state.workspace) {
      toast('请先在设置中选择工作区', 'error');
      return;
    }
    const desktop = window.gleamDesktop;
    if (!desktop || typeof desktop.showOpenDialog !== 'function') {
      openBrowser(inputId, kind);
      return;
    }
    const options =
      kind === 'dir'
        ? { properties: ['openDirectory', 'createDirectory'] }
        : {
            properties: ['openFile'],
            filters: [{ name: 'CSV 文件', extensions: ['csv'] }],
          };
    try {
      const paths = await desktop.showOpenDialog(options);
      if (paths && paths[0]) {
        byId(inputId).value = toWorkspacePath(paths[0]);
      }
    } catch (err) {
      toast('打开文件选择器失败：' + err.message, 'error');
    }
  }

  function openBrowser(inputId, kind) {
    if (!state.workspace) {
      toast('请先在设置中选择工作区', 'error');
      return;
    }
    let cwd = startDir(inputId, kind);
    Modal.open(kind === 'dir' ? '选择产出目录' : '选择 CSV 文件', (box) => {
      const head = el('div', 'finance-browser-head');
      const up = el('button', 'btn btn-secondary btn-sm', '上一级');
      up.type = 'button';
      const crumb = el('span', 'finance-browser-path');
      head.append(up, crumb);

      const list = el('div', 'finance-browser-list');
      const hint = el('p', 'field-hint');
      const actions = el('div', 'modal-actions');

      if (kind === 'dir') {
        const use = el('button', 'btn btn-primary', '使用当前目录');
        use.type = 'button';
        use.addEventListener('click', () => {
          byId(inputId).value = toWorkspacePath(cwd);
          Modal.close();
        });
        actions.appendChild(use);
      }
      const cancel = el('button', 'btn btn-secondary', '取消');
      cancel.type = 'button';
      cancel.addEventListener('click', Modal.close);
      actions.appendChild(cancel);

      box.append(head, list, hint, actions);

      const load = async (path) => {
        list.innerHTML = '';
        hint.textContent = '正在读取目录…';
        try {
          const res = await api('POST', '/api/tools/call', {
            name: 'file.list',
            args: { path },
          });
          const output = res.output || {};
          cwd = output.path || path;
          crumb.textContent = workspaceLabel(cwd);
          crumb.title = cwd;
          const entries = Array.isArray(output.entries) ? output.entries : [];
          const rows = entries
            .filter(
              (entry) =>
                entry.is_dir || (kind === 'file' && /\.csv$/i.test(entry.name)),
            )
            .sort(
              (a, b) =>
                Number(b.is_dir) - Number(a.is_dir) ||
                a.name.localeCompare(b.name),
            );
          if (!rows.length) {
            hint.textContent =
              kind === 'dir'
                ? '当前目录没有子目录，可直接使用此目录。'
                : '当前目录没有 CSV 文件。';
          } else {
            hint.textContent =
              kind === 'dir'
                ? '进入子目录，或点击「使用当前目录」。'
                : '点击 CSV 文件填入路径。';
          }
          for (const entry of rows) {
            const row = el('button', 'finance-browser-row');
            row.type = 'button';
            const name = el(
              'span',
              'finance-browser-name',
              entry.name + (entry.is_dir ? '/' : ''),
            );
            row.appendChild(name);
            if (!entry.is_dir) {
              row.appendChild(
                el(
                  'span',
                  'finance-browser-size',
                  formatBytes(entry.size || 0),
                ),
              );
            }
            if (entry.is_dir) {
              row.addEventListener('click', () =>
                load(joinPath(cwd, entry.name)),
              );
            } else {
              row.addEventListener('click', () => {
                byId(inputId).value = toWorkspacePath(
                  joinPath(cwd, entry.name),
                );
                Modal.close();
              });
            }
            list.appendChild(row);
          }
        } catch (err) {
          if (path !== state.workspace) {
            load(state.workspace);
            return;
          }
          hint.textContent = err.message;
        }
      };

      up.addEventListener('click', () => {
        const parent = parentPath(cwd);
        if (parent && parent !== cwd) load(parent);
      });
      load(cwd);
    });
  }

  function startDir(inputId, kind) {
    const raw = byId(inputId).value.trim();
    const base = raw || state.workspace;
    const abs = isAbsolute(base) ? base : joinPath(state.workspace, base);
    const dir = kind === 'dir' ? abs : parentPath(abs);
    return withinWorkspace(dir) ? dir : state.workspace;
  }

  function workspaceLabel(path) {
    const rel = toWorkspacePath(path);
    if (rel === path) return path;
    return rel === '.' ? '工作区根目录' : rel;
  }

  async function runTask(event) {
    event.preventDefault();
    if (state.current && state.current.active) return;
    const task = TASKS[state.task];
    const args = {};
    const missing = [];
    let firstEmpty = null;
    for (const [key, inputId, label] of task.fields) {
      const value = byId(inputId).value.trim();
      if (!value) {
        missing.push(label);
        if (!firstEmpty) firstEmpty = byId(inputId);
      } else {
        args[key] = value;
      }
    }
    if (!state.workspace) {
      toast('请先在设置中选择工作区', 'error');
      return;
    }
    if (missing.length) {
      toast('请先填写：' + missing.join('、'), 'error');
      if (firstEmpty) firstEmpty.focus();
      return;
    }
    for (const key of [
      'left_csv',
      'right_csv',
      'parent_csv',
      'subsidiary_csv',
    ]) {
      if (args[key] && !/\.csv$/i.test(args[key])) {
        toast('请选择 .csv 文件：' + args[key], 'error');
        return;
      }
    }

    const reqID = crypto.randomUUID();
    const controller = new AbortController();
    state.current = {
      kind: state.task,
      reqID,
      controller,
      approvalID: '',
      resolving: false,
      active: true,
      phase: 'submitting',
    };
    byId('fin-result').hidden = true;
    renderProgress('submitting');
    showApproval(false);
    updateAvailability();

    const current = state.current;
    current.recovery = setTimeout(recoverApproval, 800, current, 0);
    try {
      const res = await api(
        'POST',
        '/api/tools/call',
        { name: task.tool, args, request_id: reqID },
        { signal: controller.signal },
      );
      state.current.active = false;
      state.current.phase = 'success';
      const output = res.output || {};
      const total = differencesTotal(state.current.kind, output.counts);
      renderProgress(
        'success',
        total
          ? `核对完成，共发现 ${total} 条差异待复核`
          : '核对完成，未发现差异',
      );
      const run = {
        run_id: res.finance_run_id || '',
        kind: state.current.kind,
        at: new Date(),
        output,
      };
      state.runs.unshift(run);
      if (state.runs.length > 20) state.runs.pop();
      renderResult(run);
      renderRuns();
    } catch (err) {
      state.current.active = false;
      const message = String((err && err.message) || '未知错误');
      let phase = 'failed';
      if (controller.signal.aborted) phase = 'cancelled';
      else if (/审批超时|超时.*自动拒绝/.test(message)) phase = 'timeout';
      else if (/操作被拒绝|自动拒绝|请求已取消|已拒绝/.test(message))
        phase = 'denied';
      state.current.phase = phase;
      const detail =
        phase === 'failed'
          ? PHASES.failed[2] + '：' + message
          : PHASES[phase][2];
      renderProgress(phase, detail);
    } finally {
      stopRecovery(current);
      if (state.current) state.current.active = false;
      updateAvailability();
      showApproval(false);
    }
  }

  function cancelCurrent() {
    const current = state.current;
    if (!current || !current.active) return;
    stopRecovery(current);
    current.controller.abort();
    current.phase = 'cancelled';
    renderProgress('cancelled');
  }

  function renderProgress(phase, detail) {
    const preset = PHASES[phase] || PHASES.failed;
    byId('fin-progress').hidden = false;
    setChip(byId('fin-progress-chip'), preset[0], preset[1]);
    byId('fin-progress-text').textContent = detail || preset[2];
  }

  // A direct call may reach the server before the event stream is connected.
  // Recover the pending decision by request ID without resubmitting the tool.
  function stopRecovery(current) {
    clearTimeout(current.recovery);
    current.lookup?.abort();
    current.lookup = null;
  }

  function needsApprovalCheck(current) {
    return (
      state.current === current &&
      current.active &&
      current.phase === 'submitting' &&
      !current.controller.signal.aborted
    );
  }

  async function recoverApproval(current, attempt) {
    if (!needsApprovalCheck(current) || current.lookup) return;
    const lookup = new AbortController();
    current.lookup = lookup;
    const deadline = setTimeout(() => lookup.abort(), 2000);
    try {
      const { approvals } = await api('GET', '/api/approvals', undefined, {
        signal: lookup.signal,
      });
      if (current.lookup !== lookup || !needsApprovalCheck(current)) return;
      const pending = approvals?.find(
        (ap) => ap.request_id === current.reqID && !ap.task_id,
      );
      if (!lookup.signal.aborted && pending && claimApproval(pending)) return;
    } catch {
      // A failed read says nothing about the original tool call.
    } finally {
      clearTimeout(deadline);
      if (current.lookup === lookup) current.lookup = null;
    }
    if (!needsApprovalCheck(current)) return;
    if (attempt < 2) {
      current.recovery = setTimeout(
        recoverApproval,
        800 * (attempt + 1),
        current,
        attempt + 1,
      );
      return;
    }
    renderProgress(
      'failed',
      '未能获取审批状态。原请求仍在等待，请恢复连接后重新查询，或取消本次核对。',
    );
    const retry = el('button', 'btn btn-secondary', '重新查询审批');
    retry.type = 'button';
    retry.addEventListener(
      'click',
      () => {
        if (!needsApprovalCheck(current)) return;
        showApproval(false);
        renderProgress('submitting', '正在重新查询原请求的审批状态…');
        recoverApproval(current, 0);
      },
      { once: true },
    );
    byId('fin-approval').replaceChildren(retry);
    showApproval(true);
  }

  function claimApproval(approval) {
    const current = state.current;
    if (
      !current?.active ||
      !approval?.id ||
      approval.task_id ||
      approval.request_id !== current.reqID
    )
      return false;
    if (current.phase !== 'submitting' || current.controller.signal.aborted)
      return true;
    stopRecovery(current);
    current.approvalID = approval.id;
    current.phase = 'waiting';
    renderProgress('waiting');
    renderApproval(approval);
    return true;
  }

  function renderApproval(approval) {
    const box = byId('fin-approval');
    box.innerHTML = '';
    box.hidden = false;

    box.appendChild(
      el('h3', 'finance-approval-title', '需要你批准一次本地工具调用'),
    );
    const plan = Array.isArray(approval.plan) ? approval.plan : [];
    if (plan.length) {
      const list = el('ul', 'finance-approval-plan');
      for (const line of plan) list.appendChild(el('li', null, line));
      box.appendChild(list);
    }
    if (approval.risk) {
      box.appendChild(el('p', 'field-hint', '风险等级：' + approval.risk));
    }
    if (approval.reason) {
      box.appendChild(el('p', 'field-hint', approval.reason));
    }

    const actions = el('div', 'finance-approval-actions');
    const approve = el('button', 'btn btn-primary', '批准并执行');
    approve.type = 'button';
    const deny = el('button', 'btn btn-secondary', '拒绝');
    deny.type = 'button';
    approve.addEventListener('click', () =>
      resolveApproval(true, approve, deny),
    );
    deny.addEventListener('click', () => resolveApproval(false, approve, deny));
    actions.append(approve, deny);
    box.appendChild(actions);
  }

  async function resolveApproval(approved, approveBtn, denyBtn) {
    const current = state.current;
    if (!current || !current.approvalID) return;
    current.resolving = true;
    approveBtn.disabled = true;
    denyBtn.disabled = true;
    try {
      await api(
        'POST',
        '/api/approvals/' + encodeURIComponent(current.approvalID),
        {
          approved,
          note: approved ? '在财务工作台批准' : '在财务工作台拒绝',
        },
      );
      if (
        state.current !== current ||
        !current.active ||
        current.controller.signal.aborted
      )
        return;
      showApproval(false);
      if (approved) {
        current.phase = 'running';
        renderProgress('running', '已批准，本地核对执行中…');
      } else {
        current.phase = 'denied';
        renderProgress('denied');
      }
    } catch (err) {
      toast('审批提交失败：' + err.message, 'error');
      approveBtn.disabled = false;
      denyBtn.disabled = false;
    } finally {
      current.resolving = false;
    }
  }

  function onApprovalResolved(info) {
    const current = state.current;
    if (
      !current?.active ||
      !info ||
      info.id !== current.approvalID ||
      current.controller.signal.aborted
    )
      return;
    showApproval(false);
    if (!current.resolving && current.phase === 'waiting') {
      renderProgress('running', '审批已处理，等待本地核对返回…');
    }
  }

  function showApproval(visible) {
    const box = byId('fin-approval');
    if (!box) return;
    box.hidden = !visible;
    if (!visible) box.innerHTML = '';
  }

  function renderResult(run) {
    const output = run.output || {};
    const counts = output.counts || {};
    const total = differencesTotal(run.kind, counts);
    const body = byId('fin-result-body');
    body.innerHTML = '';
    byId('fin-result').hidden = false;

    const head = el('div', 'finance-result-head');
    const chip = el(
      'span',
      'status-chip',
      total ? `${total} 条差异待复核` : '全部一致',
    );
    chip.dataset.tone = total ? 'warn' : 'ok';
    head.append(
      chip,
      el(
        'span',
        'finance-result-kind',
        TASKS[run.kind] ? TASKS[run.kind].title : run.kind,
      ),
      el('span', 'finance-result-time', formatTime(run.at)),
    );
    body.appendChild(head);

    body.appendChild(section('输入文件', inputFacts(run.kind, output.inputs)));
    if (run.kind === 'reconcile') {
      body.appendChild(section('金额合计', totalsFacts(output.totals)));
    }
    body.appendChild(section('差异统计', countGrid(run.kind, counts)));
    if (run.kind === 'crosscheck' && output.matching_note) {
      body.appendChild(
        section('勾稽口径', el('p', 'finance-note', output.matching_note)),
      );
    }
    body.appendChild(
      section('产出位置', outputFacts(output.outputs, run.run_id)),
    );
    body.appendChild(differenceExplorer(run, output));
    body.appendChild(
      el(
        'p',
        'finance-disclaimer',
        '结果由本地确定性计算生成，仅供人工复核，不构成审计结论。页面不保存文件内容，刷新后本次运行列表清空。',
      ),
    );
  }

  function inputFacts(kind, inputs) {
    const items =
      kind === 'reconcile'
        ? [
            ['左侧', inputs && inputs.left],
            ['右侧', inputs && inputs.right],
          ]
        : [
            ['母公司', inputs && inputs.parent],
            ['子公司', inputs && inputs.subsidiary],
          ];
    const dl = el('dl', 'finance-facts');
    for (const [label, info] of items) {
      if (!info) continue;
      dl.appendChild(el('dt', null, label));
      const dd = el('dd');
      dd.append(el('code', 'finance-path', info.path || '—'), ' · ');
      dd.appendChild(
        el(
          'span',
          'field-hint',
          `${info.rows || 0} 行 · ${formatBytes(info.bytes)}`,
        ),
      );
      dl.appendChild(dd);
      dl.appendChild(el('dt', null, 'SHA-256'));
      dl.appendChild(el('dd', null, info.sha256 || '—'));
    }
    return dl;
  }

  function totalsFacts(totals) {
    if (!totals) return el('p', 'field-hint', '没有合计信息。');
    return factList([
      ['左侧合计', amount(totals.left_amount), 'finance-amount'],
      ['右侧合计', amount(totals.right_amount), 'finance-amount'],
      ['差额（右减左）', amount(totals.difference_amount), 'finance-amount'],
      ['口径', totals.difference_formula || '右减左', null],
    ]);
  }

  function outputFacts(outputs, runID) {
    const rows = [
      ['差异 CSV', (outputs && outputs.csv_path) || '—', 'finance-path'],
      ['统计 JSON', (outputs && outputs.json_path) || '—', 'finance-path'],
    ];
    if (runID) rows.push(['运行 ID', runID, 'finance-run-id']);
    return factList(rows);
  }

  function factList(rows) {
    const dl = el('dl', 'finance-facts');
    for (const [label, value, cls] of rows) {
      dl.appendChild(el('dt', null, label));
      dl.appendChild(el('dd', cls, value));
    }
    return dl;
  }

  function countGrid(kind, counts) {
    const labels = kind === 'reconcile' ? RECONCILE_COUNTS : CROSS_COUNTS;
    const grid = el('div', 'finance-count-grid');
    for (const [key, label] of labels) {
      const cell = el('div', 'finance-count');
      cell.appendChild(
        el('span', 'finance-count-value', String(counts[key] || 0)),
      );
      cell.appendChild(el('span', 'finance-count-label', label));
      grid.appendChild(cell);
    }
    return grid;
  }

  function differenceExplorer(run, output) {
    const st = ensureDiffState(run);
    const panel = el('div', 'finance-diff');
    const toolbar = el('div', 'finance-diff-toolbar');

    const filter = el('select', 'input finance-filter');
    filter.setAttribute('aria-label', '按差异状态筛选');
    const allStatuses = el('option', null, '全部状态');
    allStatuses.value = '';
    filter.appendChild(allStatuses);
    for (const [key, label] of statusOptions(run.kind)) {
      const option = el('option', null, label);
      option.value = key;
      filter.appendChild(option);
    }
    filter.value = st.status;

    const search = el('input', 'input finance-search');
    search.type = 'search';
    search.placeholder =
      run.kind === 'reconcile' ? '搜索流水号' : '搜索往来编号';
    search.setAttribute('aria-label', search.placeholder);
    search.value = st.q;

    const size = el('select', 'input finance-page-size');
    size.setAttribute('aria-label', '每页显示条数');
    for (const n of [20, 50, 100]) {
      const option = el('option', null, `${n} 条/页`);
      option.value = String(n);
      size.appendChild(option);
    }
    size.value = String(st.pageSize);

    const actions = el('div', 'finance-diff-actions');
    addDiffActions(actions, run, output);

    toolbar.append(filter, search, size, actions);

    const tableWrap = el('div', 'finance-table-wrap');
    const statusLine = el('p', 'field-hint finance-diff-status');
    statusLine.setAttribute('role', 'status');
    statusLine.setAttribute('aria-live', 'polite');
    const footer = el('div', 'finance-diff-footer');
    const prev = el('button', 'btn btn-secondary btn-sm', '上一页');
    prev.type = 'button';
    prev.setAttribute('aria-label', '上一页差异');
    const next = el('button', 'btn btn-secondary btn-sm', '下一页');
    next.type = 'button';
    next.setAttribute('aria-label', '下一页差异');
    const pageInfo = el('span', 'finance-diff-page');
    footer.append(prev, pageInfo, next);

    const load = async () => {
      const data = run.run_id
        ? await fetchDiffPage(run, st)
        : localDiffPage(run, st);
      const pages = Math.max(
        1,
        Math.ceil((data.filtered_total || 0) / (data.page_size || st.pageSize)),
      );
      if (st.page > pages) {
        st.page = pages;
        return load();
      }
      return data;
    };

    const refresh = async () => {
      st.loading = true;
      statusLine.textContent = '正在读取差异…';
      try {
        st.data = await load();
        statusLine.textContent = run.run_id
          ? ''
          : '本次运行未在服务端登记，仅显示前 200 条预览；完整差异见 CSV。';
      } catch (err) {
        st.data = null;
        statusLine.textContent = `差异读取失败：${err.message}`;
      } finally {
        st.loading = false;
        renderDiffTable(run, tableWrap, st);
        renderDiffFooter(footer, pageInfo, prev, next, st);
      }
    };

    let timer = null;
    filter.addEventListener('change', () => {
      st.status = filter.value;
      st.page = 1;
      refresh();
    });
    size.addEventListener('change', () => {
      st.pageSize = Number(size.value) || 20;
      st.page = 1;
      refresh();
    });
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        st.q = search.value.trim();
        st.page = 1;
        refresh();
      }, 250);
    });
    prev.addEventListener('click', () => {
      if (st.page > 1) {
        st.page -= 1;
        refresh();
      }
    });
    next.addEventListener('click', () => {
      if (st.data && st.page < diffPages(st)) {
        st.page += 1;
        refresh();
      }
    });

    panel.append(toolbar, tableWrap, footer, statusLine);
    refresh();
    return section('差异明细', panel);
  }

  function ensureDiffState(run) {
    if (!run.diff) {
      run.diff = {
        page: 1,
        pageSize: 20,
        status: '',
        q: '',
        loading: false,
        data: null,
      };
    }
    return run.diff;
  }

  function fetchDiffPage(run, st) {
    const qs = new URLSearchParams({
      page: String(st.page),
      page_size: String(st.pageSize),
    });
    if (st.status) qs.set('status', st.status);
    if (st.q) qs.set('q', st.q);
    return api(
      'GET',
      `/api/finance/runs/${encodeURIComponent(run.run_id)}/differences?${qs}`,
    );
  }

  function localDiffPage(run, st) {
    const output = run.output || {};
    const all = Array.isArray(output.differences_preview)
      ? output.differences_preview
      : [];
    let rows = all;
    if (st.status) rows = rows.filter((row) => row.status === st.status);
    const query = st.q.toLowerCase();
    if (query) {
      rows = rows.filter((row) =>
        String(row.transaction_id ?? row.counterparty_ref ?? '')
          .toLowerCase()
          .includes(query),
      );
    }
    const start = (st.page - 1) * st.pageSize;
    return {
      columns: diffColumns(run.kind).map((column) => column.key),
      total: differencesTotal(run.kind, output.counts || {}),
      filtered_total: rows.length,
      page: st.page,
      page_size: st.pageSize,
      items: rows.slice(start, start + st.pageSize).map((row) => {
        const item = {};
        for (const [key, value] of Object.entries(row)) {
          item[key] = String(value);
        }
        return item;
      }),
    };
  }

  function diffPages(st) {
    const data = st.data;
    if (!data) return 1;
    return Math.max(
      1,
      Math.ceil((data.filtered_total || 0) / (data.page_size || st.pageSize)),
    );
  }

  function renderDiffTable(run, wrap, st) {
    wrap.innerHTML = '';
    if (!st.data) {
      wrap.appendChild(el('p', 'field-hint', '差异读取失败或尚未加载。'));
      return;
    }
    const items = st.data.items || [];
    if (!items.length) {
      wrap.appendChild(
        el(
          'p',
          'field-hint',
          (st.data.total || 0) === 0
            ? '没有差异行。'
            : '没有符合筛选条件的差异行。',
        ),
      );
      return;
    }
    const columns = diffColumns(run.kind);
    const table = el('table', 'finance-table');
    const thead = el('thead');
    const headRow = el('tr');
    headRow.appendChild(el('th', null, '#'));
    for (const column of columns) {
      headRow.appendChild(el('th', null, column.label));
    }
    thead.appendChild(headRow);
    const tbody = el('tbody');
    const offset = ((st.data.page || 1) - 1) * (st.data.page_size || 20);
    items.forEach((item, index) => {
      const tr = el('tr');
      tr.appendChild(el('td', 'num', String(offset + index + 1)));
      for (const column of columns) {
        const raw = item[column.key];
        if (column.side) {
          const td = el('td', 'num');
          const row = Number(raw);
          if (Number.isSafeInteger(row) && row >= 2 && String(row) === raw) {
            const link = el('button', 'finance-src-link', raw);
            link.type = 'button';
            link.title = `查看${SIDE_LABELS[column.side]}源文件第 ${raw} 行`;
            link.setAttribute('aria-label', link.title);
            link.addEventListener('click', () =>
              openSource(run, column.side, raw),
            );
            td.appendChild(link);
          } else {
            td.textContent = '—';
          }
          tr.appendChild(td);
          continue;
        }
        const value = column.map
          ? column.map(raw)
          : raw === undefined || raw === ''
            ? '—'
            : String(raw);
        tr.appendChild(el('td', column.num ? 'num' : null, value));
      }
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
  }

  function renderDiffFooter(footer, pageInfo, prev, next, st) {
    const data = st.data;
    if (!data) {
      footer.hidden = true;
      return;
    }
    footer.hidden = false;
    const pages = diffPages(st);
    pageInfo.textContent = `第 ${data.page || 1} / ${pages} 页 · 共 ${
      data.filtered_total || 0
    } 条`;
    prev.disabled = (data.page || 1) <= 1;
    next.disabled = (data.page || 1) >= pages;
  }

  function addDiffActions(actions, run, output) {
    const outputs = output.outputs || {};
    if (run.run_id && outputs.csv_path) {
      actions.appendChild(
        downloadLink(
          '下载差异 CSV',
          `/api/finance/runs/${encodeURIComponent(run.run_id)}/download?kind=csv`,
        ),
      );
      actions.appendChild(
        downloadLink(
          '下载完整 JSON',
          `/api/finance/runs/${encodeURIComponent(run.run_id)}/download?kind=json`,
        ),
      );
    }
    if (outputs.csv_path) {
      const copy = el('button', 'btn btn-secondary btn-sm', '复制 CSV 路径');
      copy.type = 'button';
      copy.addEventListener('click', () => copyText(outputs.csv_path));
      actions.appendChild(copy);
    }
    if (!actions.childNodes.length) {
      actions.appendChild(el('span', 'field-hint', '完整报告见产出目录。'));
    }
  }

  function downloadLink(label, path) {
    const link = el('a', 'btn btn-secondary btn-sm', label);
    link.href = withToken(path);
    link.download = '';
    return link;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('已复制输出路径', 'success', 2200);
    } catch (_) {
      toast('复制失败，请手动选择路径', 'error', 3000);
    }
  }

  function openSource(run, side, row) {
    const label = SIDE_LABELS[side] || side;
    Modal.open(`源行 · ${label}第 ${esc(String(row))} 行`, (box) => {
      const wrap = el('div', 'finance-source');
      wrap.appendChild(sourceMeta(run, side, row));
      const body = el('div', 'finance-source-body');
      body.appendChild(el('p', 'field-hint', '正在校验源文件…'));
      wrap.appendChild(body);
      const actions = el('div', 'modal-actions');
      const close = el('button', 'btn btn-secondary', '关闭');
      close.type = 'button';
      close.addEventListener('click', Modal.close);
      actions.appendChild(close);
      wrap.appendChild(actions);
      box.appendChild(wrap);
      loadSource(run, side, row, body);
    });
  }

  function sourceMeta(run, side, row) {
    const info =
      (run.output && run.output.inputs && run.output.inputs[side]) || {};
    const dl = el('dl', 'finance-facts');
    const file = el('dd');
    file.appendChild(el('code', 'finance-path', info.path || '—'));
    dl.append(el('dt', null, '源文件'), file);
    dl.append(el('dt', null, '记录序号'), el('dd', null, `第 ${row} 行`));
    return dl;
  }

  async function loadSource(run, side, row, body) {
    if (!run.run_id) {
      body.innerHTML = '';
      body.appendChild(
        el(
          'p',
          'field-hint',
          '本次运行未在服务端登记，无法按位置读取源行；请直接打开源文件核对。',
        ),
      );
      return;
    }
    body.innerHTML = '';
    body.appendChild(el('p', 'field-hint', '正在校验源文件…'));
    try {
      const record = await api(
        'GET',
        `/api/finance/runs/${encodeURIComponent(
          run.run_id,
        )}/source?side=${encodeURIComponent(side)}&row=${encodeURIComponent(
          row,
        )}`,
      );
      body.innerHTML = '';
      body.appendChild(sourceRecord(record));
    } catch (err) {
      body.innerHTML = '';
      if (/已变化|source_changed/.test(err.message)) {
        body.appendChild(
          el(
            'p',
            'finance-source-warn',
            '源文件 SHA-256 已变化，请重新核对。为避免错位，这里不展示当前文件内容。',
          ),
        );
      } else {
        body.appendChild(el('p', 'field-hint', `读取源行失败：${err.message}`));
      }
    }
  }

  function sourceRecord(record) {
    const frag = document.createDocumentFragment();
    const table = el('table', 'finance-table finance-source-table');
    const thead = el('thead');
    const headRow = el('tr');
    for (const name of record.header || []) {
      headRow.appendChild(el('th', null, String(name).replace(/^\uFEFF/, '')));
    }
    thead.appendChild(headRow);
    const tbody = el('tbody');
    const tr = el('tr', 'finance-source-target');
    for (const value of record.values || []) {
      tr.appendChild(el('td', null, value === '' ? '—' : value));
    }
    tbody.appendChild(tr);
    table.append(thead, tbody);
    const wrap = el('div', 'finance-table-wrap');
    wrap.appendChild(table);
    frag.appendChild(wrap);
    frag.appendChild(
      el(
        'p',
        'field-hint',
        `已校验与核对时一致：${(record.sha256 || '').slice(0, 16)}…`,
      ),
    );
    return frag;
  }

  function diffColumns(kind) {
    if (kind === 'reconcile') {
      return [
        { key: 'transaction_id', label: '流水号' },
        { key: 'status', label: '状态', map: statusLabel },
        { key: 'left_date', label: '左日期' },
        { key: 'right_date', label: '右日期' },
        { key: 'left_amount', label: '左金额', num: true },
        { key: 'right_amount', label: '右金额', num: true },
        { key: 'left_row', label: '左行', num: true, side: 'left' },
        { key: 'right_row', label: '右行', num: true, side: 'right' },
      ];
    }
    return [
      { key: 'counterparty_ref', label: '往来编号' },
      { key: 'status', label: '状态', map: statusLabel },
      { key: 'parent_amount', label: '母公司金额', num: true },
      { key: 'subsidiary_amount', label: '子公司金额', num: true },
      { key: 'net_amount', label: '净额', num: true },
      { key: 'parent_row', label: '母公司行', num: true, side: 'parent' },
      {
        key: 'subsidiary_row',
        label: '子公司行',
        num: true,
        side: 'subsidiary',
      },
    ];
  }

  function statusOptions(kind) {
    return (kind === 'reconcile' ? RECONCILE_COUNTS : CROSS_COUNTS).filter(
      ([key]) => key !== 'matched',
    );
  }

  function section(title, content) {
    const wrap = el('section', 'finance-result-section');
    wrap.appendChild(el('h3', 'finance-result-heading', title));
    wrap.appendChild(content);
    return wrap;
  }

  function renderRuns() {
    const wrap = byId('fin-runs');
    const list = byId('fin-runs-list');
    if (!state.runs.length) {
      wrap.hidden = true;
      list.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    list.innerHTML = '';
    for (const run of state.runs) {
      const item = el('div', 'finance-run-item');
      const main = el('div', 'finance-run-main');
      main.appendChild(
        el(
          'span',
          'finance-run-title',
          TASKS[run.kind] ? TASKS[run.kind].title : run.kind,
        ),
      );
      main.appendChild(el('span', 'finance-run-time', formatTime(run.at)));
      const total = differencesTotal(run.kind, run.output && run.output.counts);
      const chip = el(
        'span',
        'status-chip',
        total ? `${total} 条差异` : '全部一致',
      );
      chip.dataset.tone = total ? 'warn' : 'ok';
      main.appendChild(chip);
      if (run.run_id) {
        const id = el('code', 'finance-run-id', run.run_id.slice(0, 8));
        id.title = run.run_id;
        main.appendChild(id);
      }
      const view = el('button', 'btn btn-secondary btn-sm', '查看摘要');
      view.type = 'button';
      view.addEventListener('click', () => {
        renderResult(run);
        byId('fin-result').scrollIntoView({ block: 'nearest' });
      });
      item.append(main, view);
      list.appendChild(item);
    }
  }

  function differencesTotal(kind, counts) {
    if (!counts) return 0;
    const keys =
      kind === 'reconcile'
        ? [
            'amount_mismatch',
            'date_mismatch',
            'only_in_left',
            'only_in_right',
            'duplicate_id',
          ]
        : [
            'mismatch',
            'only_in_parent',
            'only_in_subsidiary',
            'duplicate_in_parent',
            'duplicate_in_subsidiary',
          ];
    let total = 0;
    for (const key of keys) {
      const value = Number(counts[key]);
      if (Number.isFinite(value)) total += value;
    }
    return total;
  }

  function statusLabel(status) {
    return STATUS_LABELS[status] || status || '—';
  }

  function amount(value) {
    return value === undefined || value === null || value === ''
      ? '—'
      : String(value);
  }

  function formatTime(date) {
    return new Date(date).toLocaleString('zh-CN', { hour12: false });
  }

  function formatBytes(size) {
    const n = Number(size);
    if (!Number.isFinite(n) || n < 0) return '大小未知';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function isAbsolute(path) {
    return /^([a-zA-Z]:[\\/]|[\\/]{2}|\/)/.test(path);
  }

  function joinPath(base, name) {
    if (!base) return name;
    return String(base).replace(/[\\/]+$/, '') + '/' + name;
  }

  function parentPath(path) {
    const p = String(path).replace(/[\\/]+$/, '');
    const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    if (idx <= 0) return p;
    return p.slice(0, idx);
  }

  function toWorkspacePath(path) {
    const ws = state.workspace.replace(/\\/g, '/').replace(/\/+$/, '');
    const p = String(path).replace(/\\/g, '/');
    if (ws && (p === ws || p.startsWith(ws + '/'))) {
      return p.slice(ws.length).replace(/^\/+/, '') || '.';
    }
    return path;
  }

  function withinWorkspace(path) {
    const ws = state.workspace.replace(/\\/g, '/').replace(/\/+$/, '');
    const p = String(path).replace(/\\/g, '/');
    return Boolean(ws) && (p === ws || p.startsWith(ws + '/'));
  }

  window.Finance = { mount, claimApproval };
})();
