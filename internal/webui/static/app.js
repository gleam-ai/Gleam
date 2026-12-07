'use strict';

const GLEAM_TOKEN =
  (document.querySelector('meta[name="gleam-token"]') || {}).content || '';
const isOwnAPI = (u) => {
  try {
    const x = new URL(u, location.href);
    return x.origin === location.origin && x.pathname.startsWith('/api/');
  } catch {
    return false;
  }
};
const withToken = (u) => {
  if (!GLEAM_TOKEN || !isOwnAPI(u)) return u;
  const x = new URL(u, location.href);
  x.searchParams.set('token', GLEAM_TOKEN);
  return x.pathname + x.search;
};
(function installTokenTransport() {
  if (!GLEAM_TOKEN) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url =
      typeof input === 'string' ? input : (input && input.url) || String(input);
    if (!isOwnAPI(url)) return nativeFetch(input, init);
    const headers = new Headers(
      init.headers || (input instanceof Request ? input.headers : undefined),
    );
    headers.set('X-Gleam-Token', GLEAM_TOKEN);
    return nativeFetch(input, { ...init, headers });
  };
  const NativeEventSource = window.EventSource;
  if (NativeEventSource) {
    const Wrapped = function (url, cfg) {
      return new NativeEventSource(withToken(url), cfg);
    };
    Wrapped.prototype = NativeEventSource.prototype;
    Wrapped.CONNECTING = 0;
    Wrapped.OPEN = 1;
    Wrapped.CLOSED = 2;
    window.EventSource = Wrapped;
  }
})();

const ICONS = {
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z"/></svg>',
  zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 4.5v15l13-7.5-13-7.5z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  spinner:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="spin"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};

// ROLE_ICON_SVG 给角色选择器每一项配一个线描图标,风格与上面 ICONS 一致
// （24x24、currentColor、stroke-width 2、圆端点），不是另起一套视觉语言。
// 没有命中的角色 id 落到 default：一个中性圆圈，不会因为新增角色忘记
// 加图标而整行渲染缺失。
const ROLE_ICON_SVG = {
  general:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="3.3"/><path d="M5 20c0-3.6 3-5.8 7-5.8s7 2.2 7 5.8"/></svg>',
  analyst:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V13M10 20V6M16 20v-9"/><path d="M2 20h20"/></svg>',
  writer:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
  coder:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18-5-6 5-6M15 6l5 6-5 6"/></svg>',
  pm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="15" rx="2"/><path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/><path d="M9 12h6M9 16h6"/></svg>',
  researcher: ICONS.search,
  ops: ICONS.gear,
  finance_reconciler:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="1.2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
  legal_contract_reviewer:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="1.2"/><path d="m9 13 2 2 4-4"/></svg>',
  group_ledger_auditor:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 8l10 5 10-5-10-5z"/><path d="M2 13l10 5 10-5"/></svg>',
  default:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>',
};

const shorten = (s, n) => {
  const r = [...String(s == null ? '' : s)];
  return r.length <= n
    ? r.join('')
    : r.slice(0, n).join('') + String.fromCharCode(0x2026);
};
const PERM_LABELS = {
  readonly: '只读放行',
  user_approved: '需我批准',
  full_access: '完全访问',
};

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );

async function api(method, url, body, extra = {}) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (extra.signal) opts.signal = extra.signal;
  if (method === 'POST' && url === '/api/tools/call') {
    body = { ...body, request_id: body?.request_id || crypto.randomUUID() };
  }
  if (body !== undefined) opts.body = JSON.stringify(body);
  let resp;
  try {
    resp = await fetch(url, opts);
  } catch {
    throw new Error('连不上本机的 Gleam 服务，请确认它仍在运行');
  }
  let data = null;
  try {
    data = await resp.json();
  } catch {}
  if (!resp.ok) {
    const e = new Error((data && data.error) || `HTTP ${resp.status}`);
    e.status = resp.status;
    throw e;
  }
  return data;
}

function loadError(wrap, err, retry) {
  if (!wrap) return;
  wrap.innerHTML = '';
  const box = el('div', 'empty empty--error');
  box.innerHTML = `${ICONS.alert || ''}<div class="empty-title">没能加载</div><p class="empty-desc">${esc(err && err.message ? err.message : String(err || ''))}</p>`;
  if (retry) {
    const b = el('button', 'btn btn-secondary btn-sm', '重试');
    b.type = 'button';
    b.addEventListener('click', retry);
    box.appendChild(b);
  }
  wrap.appendChild(box);
}

function toast(text, kind = 'info', ms = 4500) {
  const region = $('#toast-region');
  const t = el('div', `toast toast--${kind}`, text);
  t.title = '点击关闭';
  t.addEventListener('click', () => t.remove());
  region.appendChild(t);
  while (region.children.length > 4) region.firstChild.remove();
  setTimeout(() => {
    t.classList.add('toast--leaving');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

const Modal = (() => {
  const stack = [];
  const overlay = $('#modal-overlay');
  const box = $('#modal');
  box.tabIndex = -1;

  function focusables(root) {
    return [
      ...root.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter(
      (e) =>
        !e.closest('[hidden], [inert]') &&
        e.getClientRects().length > 0 &&
        getComputedStyle(e).visibility !== 'hidden',
    );
  }
  function focusFirst() {
    const first = focusables(box).find(
      (e) => !e.classList.contains('modal-close'),
    );
    (first || box).focus();
  }
  function trapFocus(root, e) {
    if (e.key !== 'Tab') return;
    const items = focusables(root);
    if (!items.length) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!root.contains(active) || active === root) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
  function open(titleHTML, buildContent, onCancel) {
    const parent = stack[stack.length - 1];
    if (parent) {
      parent.content = [...box.childNodes];
      box.replaceChildren();
    }
    const session = {
      content: null,
      returnFocus: document.activeElement,
      cancelHook: onCancel || null,
    };
    const handle = {
      close: () => close(false, session),
      settle: (fn) => settle(fn, session),
      isCurrent: () => stack[stack.length - 1] === session,
    };
    stack.push(session);
    box.innerHTML =
      `<div class="modal-head"><h2 class="modal-title" id="modal-title">${titleHTML}</h2>` +
      `<button class="modal-close" type="button" aria-label="关闭">✕</button></div>`;
    box.querySelector('.modal-close').addEventListener('click', handle.close);
    buildContent(box);
    overlay.hidden = false;
    focusFirst();
    return handle;
  }
  function close(byButton, owner) {
    const session = stack[stack.length - 1];
    if (!session || (owner && session !== owner)) return false;
    stack.pop();
    box.replaceChildren();
    const parent = stack[stack.length - 1];
    if (parent) {
      box.append(...(parent.content || []));
      parent.content = null;
    } else {
      overlay.hidden = true;
    }
    if (session.returnFocus && session.returnFocus.isConnected)
      session.returnFocus.focus();
    else if (parent) focusFirst();
    const cancel = session.cancelHook;
    session.cancelHook = null;
    if (!byButton && cancel) cancel();
    return true;
  }
  function settle(fn, owner) {
    const session = stack[stack.length - 1];
    if (!session || (owner && session !== owner)) return false;
    session.cancelHook = null;
    if (!close(true, owner)) return false;
    fn();
    return true;
  }
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close(false);
  });
  document.addEventListener('keydown', (e) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(false);
    } else {
      trapFocus(box, e);
    }
  });
  return { open, close: () => close(false), settle, trapFocus };
})();

const Popovers = (() => {
  const reg = new Map();
  function register(id, close) {
    reg.set(id, close);
  }
  function closeOthers(id) {
    reg.forEach((close, k) => {
      if (k !== id) close();
    });
  }
  function closeAll() {
    reg.forEach((close) => close());
  }
  return { register, closeOthers, closeAll };
})();
window.addEventListener('resize', () => Popovers.closeAll());

function anchorPopover(pop, btn, gap = 8) {
  pop.hidden = false;
  pop.style.position = 'absolute';
  pop.style.right = 'auto';
  pop.style.bottom = 'auto';
  const w = pop.offsetWidth,
    h = pop.offsetHeight;
  const cb = pop.offsetParent || document.body;
  const cbr = cb.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const left = Math.max(
    4 - cbr.left,
    Math.min(b.left - cbr.left, window.innerWidth - w - 4 - cbr.left),
  );
  let top = b.top - gap - h - cbr.top;
  if (b.top - h - gap < 4) top = b.bottom + gap - cbr.top;
  top = Math.max(
    4 - cbr.top,
    Math.min(top, window.innerHeight - h - 4 - cbr.top),
  );
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
}

function confirmModal(
  message,
  title = '请确认',
  { okText = '确定', danger = false } = {},
) {
  return new Promise((resolve) => {
    const dialog = Modal.open(
      esc(title),
      (box) => {
        const p = el('p', 'modal-text');
        p.textContent = message;
        box.appendChild(p);
        const actions = el('div', 'modal-actions');
        const cancel = el('button', 'btn btn-secondary', '取消');
        const ok = el(
          'button',
          danger ? 'btn btn-danger' : 'btn btn-primary',
          okText,
        );
        cancel.addEventListener('click', () =>
          dialog.settle(() => resolve(false)),
        );
        ok.addEventListener('click', () => dialog.settle(() => resolve(true)));
        actions.appendChild(cancel);
        actions.appendChild(ok);
        box.appendChild(actions);
      },
      () => resolve(false),
    );
  });
}

function alertModal(message, title = '提示') {
  return new Promise((resolve) => {
    const dialog = Modal.open(
      esc(title),
      (box) => {
        const p = el('p', 'modal-text');
        p.textContent = message;
        box.appendChild(p);
        const actions = el('div', 'modal-actions');
        const ok = el('button', 'btn btn-primary', '我知道了');
        ok.addEventListener('click', () => dialog.settle(resolve));
        actions.appendChild(ok);
        box.appendChild(actions);
      },
      resolve,
    );
  });
}

function promptModal(label, oldValue = '', title = '请输入') {
  return new Promise((resolve) => {
    const dialog = Modal.open(
      esc(title),
      (box) => {
        const lab = el('label', 'field-label', label);
        const input = el('input', 'input');
        input.value = oldValue || '';
        box.appendChild(lab);
        box.appendChild(input);
        const actions = el('div', 'modal-actions');
        const cancel = el('button', 'btn btn-secondary', '取消');
        const ok = el('button', 'btn btn-primary', '保存');
        const done = (val) => dialog.settle(() => resolve(val));
        cancel.addEventListener('click', () => done(null));
        ok.addEventListener('click', () => done(input.value.trim()));
        input.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') done(input.value.trim());
        });
        actions.appendChild(cancel);
        actions.appendChild(ok);
        box.appendChild(actions);
        setTimeout(() => {
          input.focus();
          input.select();
        }, 0);
      },
      () => resolve(null),
    );
  });
}

const MODULES = [
  {
    id: 'goals',
    title: '工作台',
    desc: '任务、对话与执行记录',
    area: 'goals',
    keywords: 'home tasks 目标 光迹',
    load: loadGoals,
  },
  {
    id: 'finance',
    title: '财务',
    desc: '银行流水对账与集团往来核对',
    area: 'finance',
    keywords: 'finance 财务 对账 往来 核销',
    load: () => {
      if (window.Finance) window.Finance.mount();
    },
  },
  {
    id: 'library',
    title: '资料与能力',
    desc: '记住的资料、可用的工具、留下的成果',
    area: 'library',
    keywords: 'library 资料 能力',
    load: renderLibrary,
  },
  {
    id: 'memory',
    title: '记忆',
    desc: '检索和整理微光记住的偏好与事实',
    area: 'library',
    section: '资料与产出',
    keywords: 'memory 长期',
    load: () => {
      initMemoryOnce();
      LocalImport.renderMemory();
    },
  },
  {
    id: 'sites',
    title: '网页作品',
    desc: '从模板开始，查看工作区里的网页',
    area: 'library',
    section: '资料与产出',
    keywords: 'sites 站点 网页',
    load: loadSites,
  },
  {
    id: 'growth',
    title: '使用回顾',
    desc: '查看本机任务记录与使用统计',
    area: 'library',
    section: '资料与产出',
    keywords: 'growth 成长 回顾',
    load: () => loadGrowth(),
  },
  {
    id: 'skills',
    title: '技能',
    desc: '管理已经安装的可复用工作方法',
    area: 'library',
    section: '工具与扩展',
    keywords: 'skills 技能',
    load: () => loadSkills(),
  },
  {
    id: 'tools',
    title: '工具',
    desc: '查看可调用的工具和执行权限',
    area: 'library',
    section: '工具与扩展',
    keywords: 'tools 工具 权限',
    load: () => loadTools(),
  },
  {
    id: 'market',
    title: '扩展目录',
    desc: '查找并安装技能与 MCP 连接器',
    area: 'library',
    section: '工具与扩展',
    keywords: 'market 市场 插件 mcp',
    load: () => loadMarket(),
  },
  {
    id: 'geo',
    title: '内容分析',
    desc: '检查内容在生成式搜索中的可读性',
    area: 'library',
    section: '工具与扩展',
    keywords: 'geo 生成式 引擎 优化',
    load: () => loadGEO(),
  },
  {
    id: 'schedules',
    title: '自动化',
    desc: '按时间或计划执行任务',
    area: 'schedules',
    keywords: 'schedule 定时 计划 日程',
    load: () => loadSchedules(),
  },
  {
    id: 'safety',
    title: '安全',
    desc: '门控、审批与审计记录',
    area: 'safety',
    keywords: 'safety 安全 审计 审批',
    load: () => {},
  },
  {
    id: 'settings',
    title: '设置',
    desc: '模型、连接、外观与快捷键',
    area: 'settings',
    keywords: 'settings 设置 偏好',
    load: () => {
      loadSettingsProfile();
      return loadSettings();
    },
  },
];

function renderLibrary() {
  const root = $('#library-sections');
  root.replaceChildren();
  const sections = [...new Set(MODULES.map((m) => m.section).filter(Boolean))];
  sections.forEach((name) => {
    const section = el('section', 'library-section');
    section.appendChild(el('h2', 'library-section-title', name));
    MODULES.filter((m) => m.section === name).forEach((m) => {
      const button = el('button', 'library-entry');
      button.type = 'button';
      button.dataset.goto = m.id;
      const text = el('span', 'library-entry-text');
      text.append(el('strong', '', m.title), el('small', '', m.desc));
      const arrow = el('span', 'library-entry-arrow', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      button.append(text, arrow);
      section.appendChild(button);
    });
    root.appendChild(section);
  });
}

function showView(name) {
  const module = MODULES.find((m) => m.id === name);
  const view = $('#view-' + name);
  if (!module || !view) return;
  ShellLayout.closeHistory();
  document
    .querySelectorAll('.view')
    .forEach((v) => v.classList.remove('active'));
  document.documentElement.dataset.view = name;
  document.documentElement.dataset.area = module.area;
  view.classList.add('active');
  document.querySelectorAll('.primary-nav [data-goto]').forEach((button) => {
    if (button.dataset.goto === module.area)
      button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const trail = $('#module-trail');
  trail.hidden = module.area !== 'library' || name === 'library';
  $('#module-current').textContent = module.title;
  module.load();
  $('#home-back').hidden = name === 'goals';
}

$('#home-back').addEventListener('click', () => showView('goals'));

// Quick starts are part of the empty state (#goals-empty), and the feed is
// rebuilt wholesale by resetFeedToEmpty; per-node handlers would be lost on
// rebuild, so delegate the click once.
document.addEventListener('click', (e) => {
  const card = e.target.closest('.quick-card');
  if (!card) return;
  goalInput.value = card.dataset.prompt || '';
  const task = card.dataset.task;
  const taskBtn = [
    ...document.querySelectorAll('#task-seg button[data-task]'),
  ].find((b) => b.dataset.task === task);
  if (taskBtn) taskBtn.click();
  if (card.dataset.role) {
    selectRole(card.dataset.role, card.dataset.roleName);
  }
  autoResize();
  goalInput.focus();
});

let connIsUp = true;
function setConn(state) {
  if (state === 'up') {
    connIsUp = true;
  } else if (state === 'down' && connIsUp) {
    connIsUp = false;
    toast('连接暂时中断，正在自动重连…', 'warning', 4000);
  }
}

const tasks = new Map();
let currentMode = 'auto';
let currentTask = 'work';
// 引导流程里选过垂类角色的话，这台机器下次打开直接用那个角色——
// 本机 localStorage 持久化，和 gleam-onboarding-done 同一套边界，不跨设备同步。
let currentRole = localStorage.getItem('gleam-default-role') || 'general';

const PERM_FRIENDLY = {
  auto: '自动审批',
  plan_first: '请我批准',
  interactive: '请我批准',
  full_access: '完全访问',
};
let currentPermLabel = 'auto';
const TASK_LABEL = { chat: '对话', work: '工作', code: '编程' };

function setPerm(mode, label) {
  // Both the auto-approve and full-access entries persist mode=auto; only the
  // latter is the dangerous switch, so the confirmation keys off the label.
  if (label !== 'full_access') {
    _doSetPerm(mode, label);
    return;
  }
  PermWarning.show().then((confirmed) => {
    if (!confirmed) {
      _doSetPerm(currentMode, currentPermLabel, false);
      return;
    }
    _doSetPerm(mode, label);
    toast(
      '已切换到“完全访问”：路径不设限，敏感工具仍会确认一次',
      'warning',
      5000,
    );
  });
}

$('#perm-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-perm]');
  if (!btn) return;
  setPerm(btn.dataset.perm, btn.dataset.permLabel);
});

$('#task-seg').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-task]');
  if (!btn) return;
  currentTask = btn.dataset.task;
  if (currentTask !== 'chat' && attachedImages.length) {
    clearImages();
    toast('图片附件仅支持对话模式，已移除', 'warning');
  }
  document
    .querySelectorAll('#task-seg button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  $('#new-chat-btn').hidden = currentTask !== 'chat';
  goalInput.placeholder = composerPlaceholder();
});

let llmUnusable = false;

function composerPlaceholder() {
  if (llmUnusable)
    return '还没有可用的模型：先去「设置 → 模型」选厂商并填入密钥';
  if (typeof viewingConvo !== 'undefined' && viewingConvo)
    return '继续当前会话…';
  return currentTask === 'chat'
    ? '随便聊点什么…'
    : currentTask === 'code'
      ? '描述要改的代码或要修的问题，例如：修复 smoke.sh 里的编码问题'
      : '一切从这里开始… 描述任务，或输入 @ 引用';
}

const goalInput = $('#goal-input');
goalInput.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (!mentionPop.hidden && e.key === 'Escape') {
    onMentionKey(e);
    return;
  }
  if (
    !mentionPop.hidden &&
    mentionState.items.length &&
    (e.key === 'Enter' ||
      e.key === 'Tab' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowUp')
  ) {
    onMentionKey(e);
    return;
  }
  if (e.key !== 'Enter' || e.shiftKey) return;
  const ctrlMode =
    typeof Keymap !== 'undefined' && Keymap.sendMode() === 'ctrlEnter';
  if (ctrlMode && !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  submitGoal();
});
let composerH = 0;
function applyComposerH() {
  if (composerH > 0) {
    goalInput.style.flex = 'none';
    goalInput.style.maxHeight = 'none';
    goalInput.style.height = composerH + 'px';
    goalInput.style.overflowY = 'auto';
  } else {
    goalInput.style.flex = '';
    goalInput.style.maxHeight = '';
    goalInput.style.height = '';
    goalInput.style.overflowY = '';
  }
}
function autoResize() {
  if (composerH > 0) return;
  goalInput.style.height = 'auto';
  goalInput.style.height = Math.min(goalInput.scrollHeight, 200) + 'px';
}
goalInput.addEventListener('input', autoResize);

(() => {
  const grip = $('#composer-grip');
  if (!grip) return;
  let drag = null;
  grip.addEventListener('pointerdown', (e) => {
    drag = { y: e.clientY, h: goalInput.getBoundingClientRect().height };
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('is-dragging');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const max = Math.round(window.innerHeight * 0.6);
    composerH = Math.round(
      Math.max(56, Math.min(drag.h + (drag.y - e.clientY), max)),
    );
    applyComposerH();
  });
  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    grip.classList.remove('is-dragging');
    try {
      grip.releasePointerCapture(e.pointerId);
    } catch {}
    UIPrefs.set({ composerH });
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);
  grip.addEventListener('dblclick', () => {
    composerH = 0;
    UIPrefs.set({ composerH: 0 });
    applyComposerH();
    autoResize();
  });
})();

setTimeout(() => {
  composerH = Number(UIPrefs.get().composerH) || 0;
  applyComposerH();
  autoResize();
}, 0);
$('#goal-submit').addEventListener('click', submitGoal);

const voiceBtn = $('#cp-voice');
if (voiceBtn) {
  voiceBtn.addEventListener('click', () => VoiceInput.toggle());
  setTimeout(() => {
    voiceBtn.hidden = !VoiceInput.supported;
  }, 0);
}

const goalCtxMenu = $('#goal-ctx-menu');
function showGoalCtxMenu(x, y) {
  if (!goalCtxMenu) return;
  goalCtxMenu.hidden = false;
  const w = goalCtxMenu.offsetWidth,
    h = goalCtxMenu.offsetHeight;
  const left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - h - 8));
  goalCtxMenu.style.left = left + 'px';
  goalCtxMenu.style.top = top + 'px';
}
function hideGoalCtxMenu() {
  if (goalCtxMenu) goalCtxMenu.hidden = true;
}
Popovers.register('ctx', hideGoalCtxMenu);
goalInput.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  Popovers.closeOthers('ctx');
  showGoalCtxMenu(e.clientX, e.clientY);
});
document.addEventListener('click', (e) => {
  if (!goalCtxMenu || goalCtxMenu.hidden) return;
  if (!e.target.closest('#goal-ctx-menu')) hideGoalCtxMenu();
});
if (goalCtxMenu) {
  goalCtxMenu.addEventListener('click', (e) => {
    const item = e.target.closest('[data-ctx]');
    if (!item) return;
    const action = item.dataset.ctx;
    if (window.gleamDesktop && window.gleamDesktop.edit) {
      window.gleamDesktop.edit(action).catch(() => {});
    } else {
      try {
        document.execCommand(action);
      } catch {}
    }
    hideGoalCtxMenu();
  });
}

let chatStickBottom = true;
(function bindChatStick() {
  const sc = $('#chat-scroll');
  if (!sc) return;
  sc.addEventListener(
    'scroll',
    () => {
      chatStickBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
    },
    { passive: true },
  );
})();
function scrollToBottom(smooth = true) {
  const sc = $('#chat-scroll');
  if (!sc || !chatStickBottom) return;
  sc.scrollTo({ top: sc.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

let PROVIDER = 'glm';
let API_KEY_SET = false;
let goalSubmitting = false;

async function submitGoal() {
  if (goalSubmitting) return;
  const displayGoal = goalInput.value.trim();
  if (displayGoal.length < 2) {
    toast('请先描述目标', 'error');
    goalInput.focus();
    return;
  }
  // Snapshot the draft: the user may keep typing or switch mode/conversation
  // while the create request is in flight.
  const submitted = {
    goal: displayGoal,
    mode: currentMode,
    task: currentTask,
    role: currentTask === 'code' ? 'coder' : currentRole,
    site: siteMode,
    refs: refs.map((r) => ({
      kind: r.kind,
      label: r.label,
      value: r.refText,
    })),
    images: attachedImages.slice(),
  };
  chatStickBottom = true;
  const btn = $('#goal-submit');
  goalSubmitting = true;
  btn.disabled = true;
  try {
    if (PROVIDER !== 'mock' && !API_KEY_SET) {
      const go = await confirmModal(
        '还没有填写模型 API Key，现在不填的话 AI 无法回复。要现在去填写吗？（密钥只保存在本机，下次免填）',
        '需要配置模型密钥',
        { okText: '去填写' },
      );
      if (go) {
        showView('settings');
        setTimeout(() => {
          switchSettingsTab?.('llm');
          $('#set-api-key').focus();
        }, 300);
      }
      return;
    }
    const convo = await ensureConvo();
    const convoId = convo ? convo.id : undefined;
    const inConvoView = viewingConvo;
    const goalText =
      submitted.site && !/index\.html/i.test(submitted.goal)
        ? submitted.goal + SITE_SUFFIX
        : submitted.goal;
    const payload = {
      goal: goalText,
      mode: submitted.mode,
      task_mode: submitted.task,
      role: submitted.role,
      conversation_id: convoId,
      references: submitted.refs,
    };
    if (submitted.images.length) {
      payload.images = submitted.images.map((im) => ({
        mime: im.mime,
        data: im.data,
      }));
    }
    const result = await api('POST', '/api/goals', payload);
    if (result.warning) {
      toast(result.warning, 'error', 8000);
    }
    const task_id = result.task_id;
    if (goalInput.value.trim() === displayGoal) {
      goalInput.value = '';
      autoResize();
    }
    if (refsMatch(submitted.refs)) clearRefs();
    if (
      attachedImages.length === submitted.images.length &&
      attachedImages.every((im, i) => im === submitted.images[i])
    )
      clearImages();
    // The completion event can beat this response. Recreating a running
    // bubble/card now would leave a stop button that no later event retires.
    if (finishedTasks.has(task_id)) {
      if (!viewingConvo) await ensureTask(task_id);
    } else if (viewingConvo && currentConvo && currentConvo.id === convoId) {
      appendLiveConvoTurn(displayGoal, task_id, submitted.task, {
        images: submitted.images,
      });
    } else if (!viewingConvo) {
      const info = {
        task_id,
        goal: displayGoal,
        mode: submitted.mode,
        task_mode: submitted.task,
        status: 'running',
        events: [],
      };
      renderTaskCard(info, true);
    }
    // A late response for an already-finished task must not announce "submitted"
    // after the completion toast has already fired.
    if (!finishedTasks.has(task_id)) toast('目标已提交', 'success');
  } catch (err) {
    // Agent admission is single-task on purpose, but "busy" is not a useful
    // dead end: offer to stop the running task and retry.
    if (err && err.status === 409) {
      const stop = await confirmModal(
        '有一个任务还在运行。先停止它，再提交这次目标吗？',
        '智能体正忙',
        { okText: '停止并重试' },
      );
      if (stop) {
        try {
          const { goals } = await api('GET', '/api/goals');
          const running = (goals || []).find((g) => g.status === 'running');
          if (running && running.task_id) {
            await api('POST', `/api/goals/${running.task_id}/cancel`);
            toast('已请求停止，请稍后重新提交', 'info');
          } else {
            toast('没找到正在运行的任务，请稍后重试', 'warning');
          }
        } catch (e) {
          toast('停止失败：' + e.message, 'error');
        }
      }
      return;
    }
    toast(`提交失败：${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    goalSubmitting = false;
    goalInput.focus();
  }
}

function refsMatch(snapshot) {
  if (refs.length !== snapshot.length) return false;
  return refs.every((r, i) => {
    const s = snapshot[i];
    return r.kind === s.kind && r.label === s.label && r.refText === s.value;
  });
}

const plusBtn = $('#plus-btn');
const plusMenu = $('#plus-menu');

function togglePlus(open) {
  const show = open ?? plusMenu.hidden;
  if (show) {
    Popovers.closeOthers('plus');
    anchorPopover(plusMenu, plusBtn);
  } else {
    plusMenu.hidden = true;
  }
  plusBtn.setAttribute('aria-expanded', String(show));
}
Popovers.register('plus', () => togglePlus(false));
plusBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  togglePlus();
});
plusMenu.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => togglePlus(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') togglePlus(false);
});

plusMenu.addEventListener('click', (e) => {
  const item = e.target.closest('button[data-plus]');
  if (!item) return;
  togglePlus(false);
  const act = item.dataset.plus;
  if (act === 'file') openFilePicker();
  else if (act === 'image') pickImages();
  else if (act === 'folder') openWorkspaceDialog();
  else if (act === 'goal') openGoalPicker();
  else if (act === 'plan')
    setPerm(currentMode === 'plan_first' ? 'auto' : 'plan_first');
  else if (act === 'plugin') openPluginPicker();
  else if (act === 'mention') {
    goalInput.focus();
    insertAtCursor('@');
  } else if (act === 'browser') BrowserPane.toggle();
  else if (act === 'site') {
    setSiteMode(!siteMode);
    goalInput.focus();
  }
});

function insertAtCursor(text) {
  const ta = goalInput;
  const start = ta.selectionStart,
    end = ta.selectionEnd;
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
  ta.selectionStart = ta.selectionEnd = start + text.length;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

const refs = [];
const refsBox = $('#composer-refs');

const REF_KIND_CN = {
  file: '文件',
  goal: '目标',
  skill: '技能',
  mcp: '插件',
  memory: '记忆',
};

function renderRefs() {
  refsBox.hidden = refs.length === 0 && !siteMode;
  refsBox.innerHTML = '';
  if (siteMode) refsBox.appendChild(siteChip());
  refs.forEach((r, i) => {
    const chip = el('span', 'ref-chip');
    chip.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${r.kind === 'file' ? '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M13 2v7h7"/>' : r.kind === 'skill' ? '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/>' : '<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5V18c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8V5.5"/>'}</svg><span class="ref-kind">${esc(REF_KIND_CN[r.kind] || r.kind)}</span><span class="ref-label" title="${esc(r.label)}">${esc(r.label)}</span>`;
    const x = el('button', 'ref-x');
    x.type = 'button';
    x.setAttribute('aria-label', '移除引用');
    x.innerHTML =
      '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    x.addEventListener('click', () => {
      refs.splice(i, 1);
      renderRefs();
    });
    chip.appendChild(x);
    refsBox.appendChild(chip);
  });
}

function addRef(kind, label, refText) {
  const id = kind + ':' + label;
  if (refs.some((r) => r.id === id)) return;
  refs.push({ id, kind, label, refText });
  renderRefs();
}

function clearRefs() {
  refs.length = 0;
  siteMode = false;
  paintSiteSub();
  renderRefs();
}

const attachedImages = [];
const imagesBox = $('#composer-images');
const imageInput = $('#image-input');
const IMAGE_MIME_OK = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function pickImages() {
  if (currentTask !== 'chat') {
    toast(
      '图片附件目前仅支持对话模式；工作/编程模式可用 image.understand 工具读图',
      'error',
      6000,
    );
    return;
  }
  imageInput.click();
}

function renderImageChips() {
  imagesBox.hidden = attachedImages.length === 0;
  imagesBox.innerHTML = '';
  attachedImages.forEach((im, i) => {
    const chip = el('span', 'img-chip');
    const thumb = el('img', 'img-chip-thumb');
    thumb.src = `data:${im.mime};base64,${im.data}`;
    thumb.alt = im.name;
    chip.appendChild(thumb);
    const label = el('span', 'img-chip-name', im.name);
    label.title = im.name;
    chip.appendChild(label);
    const x = el('button', 'ref-x');
    x.type = 'button';
    x.setAttribute('aria-label', '移除图片');
    x.innerHTML =
      '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    x.addEventListener('click', () => {
      attachedImages.splice(i, 1);
      renderImageChips();
    });
    chip.appendChild(x);
    imagesBox.appendChild(chip);
  });
}

function clearImages() {
  attachedImages.length = 0;
  renderImageChips();
}

imageInput.addEventListener('change', () => {
  const files = [...imageInput.files];
  imageInput.value = '';
  for (const f of files) {
    if (attachedImages.length >= 4) {
      toast('最多附 4 张图片', 'error');
      break;
    }
    if (!IMAGE_MIME_OK.has(f.type)) {
      toast(`不支持的图片格式：${f.name}（仅 PNG/JPEG/WebP/GIF）`, 'error');
      continue;
    }
    if (f.size > 4 * 1024 * 1024) {
      toast(`图片超过 4MB：${f.name}`, 'error');
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result);
      attachedImages.push({
        mime: f.type,
        data: s.slice(s.indexOf(',') + 1),
        name: f.name,
      });
      renderImageChips();
    };
    reader.readAsDataURL(f);
  }
});

let siteMode = false;
const SITE_SUFFIX =
  '\n\n（站点：产出放在当前工作区 sites/ 下的一个新文件夹里，用简短的英文文件夹名，入口是 index.html；HTML 和 CSS 写在同一个文件里，不依赖外部资源，用浏览器直接打开就能看。）';
function siteChip() {
  const chip = el('span', 'ref-chip ref-chip--site');
  chip.innerHTML =
    '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg><span class="ref-label">站点</span>';
  chip.title = '做出来的网页会放进工作区 sites/，并出现在「站点」页';
  const x = el('button', 'ref-x');
  x.type = 'button';
  x.setAttribute('aria-label', '移除站点');
  x.innerHTML =
    '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  x.addEventListener('click', () => setSiteMode(false));
  chip.appendChild(x);
  return chip;
}
function setSiteMode(on) {
  const was = siteMode;
  siteMode = !!on;
  if (siteMode && currentTask === 'chat')
    document.querySelector('#task-seg button[data-task="work"]')?.click();
  paintSiteSub();
  renderRefs();
  const tpl = document.querySelector('#goals-empty .site-tpl');
  if (tpl) {
    if (siteMode) {
      if (!tpl.innerHTML.trim()) SiteTemplates.paint(tpl);
      else tpl.hidden = false;
    } else tpl.hidden = true;
  }
  if (siteMode && !was) goalInput.focus();
}
function paintSiteSub() {
  const sub = document.getElementById('plus-site-sub');
  if (sub)
    sub.textContent = siteMode
      ? '已开启 · 再点一次取消'
      : '做一个能直接打开的网页';
}

function openGoalPicker() {
  Modal.open('引用一个历史目标', (box) => {
    const list = el('div', 'row-list');
    box.appendChild(
      el('p', 'field-hint', '引用目标只提供背景，不会自动重新执行原任务。'),
    );
    box.appendChild(list);
    const all = [...tasks.values()];
    if (!all.length)
      list.innerHTML = '<p class="field-hint">还没有历史目标。</p>';
    all.forEach((t) => {
      const row = el('button', 'ws-row');
      row.type = 'button';
      row.innerHTML = `<div class="row-main"><div class="row-title">${esc(t.info.goal)}</div><div class="row-sub">${esc(STATUS_LABEL[t.info.status] || t.info.status)}</div></div>`;
      row.addEventListener('click', () => {
        addRef('goal', t.info.goal, '@goal:' + t.info.task_id);
        Modal.close();
      });
      list.appendChild(row);
    });
  });
}

async function openPluginPicker() {
  Modal.open('引用一个插件', (box) => {
    const list = el('div', 'row-list');
    box.appendChild(
      el('p', 'field-hint', '这里引用已安装的能力；需要新插件时前往市场安装。'),
    );
    box.appendChild(list);
    Promise.all([api('GET', '/api/skills'), api('GET', '/api/mcp')])
      .then(([skills, mcp]) => {
        const items = [
          ...(skills.skills || []).map((s) => ({
            kind: 'skill',
            name: s.name,
            sub: `${s.disabled ? '已停用 · ' : ''}${s.description || '技能'}`,
          })),
          ...(mcp.mcp || []).map((s) => ({
            kind: 'plugin',
            name: s.name,
            sub: `${!s.enabled ? '已停用' : s.connected ? '已连接' : '未连接'} · ${s.tools || 0} 个工具`,
          })),
        ];
        if (!items.length) {
          list.innerHTML =
            '<p class="field-hint">还没有已安装插件或技能，可前往市场添加。</p>';
          return;
        }
        items.forEach((item) => {
          const row = el('button', 'ws-row');
          row.type = 'button';
          row.innerHTML = `<div class="row-main"><div class="row-title">${esc(item.name)}</div><div class="row-sub">${esc(item.sub)}</div></div><span class="badge badge--mode">${esc(item.kind)}</span>`;
          row.addEventListener('click', () => {
            addRef(item.kind, item.name, '@' + item.kind + ':' + item.name);
            Modal.close();
          });
          list.appendChild(row);
        });
      })
      .catch(() => {
        list.innerHTML =
          '<p class="field-hint">插件列表暂时不可用，请稍后重试。</p>';
      });
  });
}

function openFilePicker() {
  Modal.open('选择要引用的文件', (box) => {
    const wrap = el('div');
    wrap.innerHTML = `
      <p class="field-hint" style="margin: 0 0 var(--space-3);">从工作区选择文件，选中后以 @ 引用插入目标。也可输入关键词模糊搜索。</p>
      <div class="field" style="margin-bottom: var(--space-3);">
        <label class="field-label">搜索文件名</label>
        <div style="display:flex; gap: var(--space-2);">
          <input class="input" id="fp-search" placeholder="如：report、*.md" autocomplete="off">
          <button class="btn btn-secondary btn-sm" id="fp-go">搜索</button>
        </div>
      </div>
      <div class="ws-crumb" id="fp-crumb"></div>
      <div id="fp-list" style="max-height: 280px; overflow: auto;"></div>`;
    box.appendChild(wrap);

    let cwd = '';
    async function browse(path) {
      const list = $('#fp-list');
      let ws;
      try {
        ws = await api('GET', '/api/workspace');
      } catch (err) {
        list.innerHTML = `<p class="field-hint" style="margin:0;color:var(--color-destructive);">${esc(err.message)}</p>`;
        return;
      }
      cwd = path || ws.workspace || '.';
      const crumb = $('#fp-crumb');
      crumb.innerHTML = '';
      if (cwd !== (ws.workspace || '')) {
        const up = el('button', 'btn btn-secondary btn-sm', '上一级');
        up.addEventListener('click', () => browse(parentOf(cwd, ws.workspace)));
        crumb.appendChild(up);
      }
      crumb.appendChild(el('span', null, relPath(cwd, ws.workspace) || cwd));
      list.innerHTML = '<div class="skeleton" style="height:48px"></div>';
      try {
        const res = await api('POST', '/api/tools/call', {
          name: 'file.list',
          args: { path: cwd },
        });
        const entries = (res.output?.entries || []).filter(
          (e) => !e.name.startsWith('.'),
        );
        entries.sort(
          (a, b) => b.is_dir - a.is_dir || a.name.localeCompare(b.name),
        );
        list.innerHTML = '';
        if (!entries.length)
          list.innerHTML =
            '<p class="field-hint" style="margin:0;">此目录为空</p>';
        const base = cwd.replace(/[\/\\]+$/, '');
        entries.forEach((e) => {
          const full =
            base + (/[\/\\]/.test(base.slice(-1)) ? '' : '/') + e.name;
          const row = el('div', 'ws-row');
          row.innerHTML = `<div class="row-main"><div class="row-title"><span class="file-kind">${e.is_dir ? '目录' : '文件'}</span> ${esc(e.name)}</div>${e.is_dir ? '' : `<div class="row-sub">${esc(full)}</div>`}</div>`;
          row.addEventListener('click', () => {
            if (e.is_dir) browse(full);
            else {
              Modal.close();
              addFileRef(full);
            }
          });
          list.appendChild(row);
        });
      } catch (err) {
        list.innerHTML = `<p class="field-hint" style="margin:0;color:var(--color-destructive);">${esc(err.message)}</p>`;
      }
    }

    function parentOf(path, root) {
      if (path === root) return root;
      const parts = path.replace(/[\/\\]+$/, '').split(/[\/\\]/);
      parts.pop();
      const parent = parts.join('/') || root;
      return parent.length >= (root || '').length ? parent : root;
    }

    async function search(q) {
      if (!q) {
        browse('');
        return;
      }
      const ws = await api('GET', '/api/workspace');
      const root = ws.workspace || '.';
      try {
        const res = await api('POST', '/api/tools/call', {
          name: 'file.search',
          args: { root, pattern: '*' + q + '*' },
        });
        // file.search 返回 { root, pattern, count, files: [路径字符串] }
        const hits = res.output?.files || [];
        const list = $('#fp-list');
        $('#fp-crumb').innerHTML =
          `<span>搜索 "${esc(q)}" · ${hits.length} 个结果</span>`;
        list.innerHTML = '';
        if (!hits.length) {
          list.innerHTML =
            '<p class="field-hint" style="margin:0;">没有匹配文件</p>';
          return;
        }
        hits.slice(0, 50).forEach((p) => {
          const name = String(p)
            .replace(/[\/\\]+$/, '')
            .split(/[\/\\]/)
            .pop();
          const row = el('div', 'ws-row');
          row.innerHTML = `<div class="row-main"><div class="row-title"><span class="file-kind">文件</span> ${esc(name)}</div><div class="row-sub">${esc(p)}</div></div>`;
          row.addEventListener('click', () => {
            Modal.close();
            addFileRef(p);
          });
          list.appendChild(row);
        });
      } catch (err) {
        toast('搜索失败：' + err.message, 'error');
      }
    }

    $('#fp-go').addEventListener('click', () =>
      search($('#fp-search').value.trim()),
    );
    $('#fp-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') search($('#fp-search').value.trim());
    });

    const actions = el('div', 'modal-actions');
    const closeBtn = el('button', 'btn btn-secondary', '取消');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', Modal.close);
    actions.appendChild(closeBtn);
    box.appendChild(actions);

    browse('');
    setTimeout(() => $('#fp-search').focus(), 60);
  });
}

async function addFileRef(absPath) {
  // 工作区相对路径更短更可读
  let label = absPath;
  try {
    const ws = await api('GET', '/api/workspace');
    if (ws.workspace && absPath.startsWith(ws.workspace)) {
      const rel = absPath.slice(ws.workspace.length).replace(/^[\/\\]+/, '');
      if (rel) label = rel;
    }
  } catch {
    /* 用绝对路径兜底 */
  }
  addRef('file', label, '@' + absPath);
  toast('已引用文件：' + label, 'success', 2500);
}
// Chat mode runs no tools: the model is told to hand local-file work over to
// work/code mode. Accepting a folder reference here would create a chip that
// can never be acted on, so block it at the single mutation point.
function folderRefsBlocked() {
  if (currentTask !== 'chat') return false;
  toast(
    '文件夹分析需要「工作」或「编程」模式：先切换模式再添加',
    'error',
    6000,
  );
  return true;
}

async function addFolderRef(absPath) {
  if (folderRefsBlocked()) return;
  let label = absPath;
  try {
    const ws = await api('GET', '/api/workspace');
    if (ws.workspace && absPath.startsWith(ws.workspace)) {
      const rel = absPath.slice(ws.workspace.length).replace(/^[\/\\]+/, '');
      if (rel) label = rel;
    }
  } catch {
    /* 用绝对路径兜底 */
  }
  addRef('folder', label, '@folder:' + absPath);
  toast('已引用文件夹：' + label, 'success', 2500);
}

/* 系统文件/文件夹选择器：桌面端走 Electron dialog，浏览器兜底用隐藏的 <input> */
function pickSystemFile() {
  if (window.gleamDesktop && window.gleamDesktop.showOpenDialog) {
    window.gleamDesktop
      .showOpenDialog({ properties: ['openFile'] })
      .then((paths) => {
        if (paths && paths[0]) addFileRef(paths[0]);
      })
      .catch((err) => toast('选择文件失败：' + err.message, 'error'));
    return;
  }
  // 浏览器兜底：无法拿到完整路径，但至少能引用文件名
  const input = document.createElement('input');
  input.type = 'file';
  input.style.display = 'none';
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) {
      addRef('file', file.name, '@file:' + file.name);
      toast('已引用文件：' + file.name, 'success', 2500);
    }
    input.remove();
  });
  document.body.appendChild(input);
  input.click();
}
function pickSystemFolder() {
  if (folderRefsBlocked()) return;
  if (window.gleamDesktop && window.gleamDesktop.showOpenDialog) {
    window.gleamDesktop
      .showOpenDialog({ properties: ['openDirectory'] })
      .then((paths) => {
        if (paths && paths[0]) addFolderRef(paths[0]);
      })
      .catch((err) => toast('选择文件夹失败：' + err.message, 'error'));
    return;
  }
  // 浏览器兜底：webkitdirectory 拿不到完整路径
  const input = document.createElement('input');
  input.type = 'file';
  input.style.display = 'none';
  input.webkitdirectory = true;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) {
      addRef('folder', file.name, '@folder:' + file.name);
      toast('已引用文件夹：' + file.name, 'success', 2500);
    }
    input.remove();
  });
  document.body.appendChild(input);
  input.click();
}

/* ---------- @ 自动补全 ---------- */
const mentionPop = $('#mention-pop');
const mentionState = { active: false, items: [], idx: -1, query: '' };

goalInput.addEventListener('input', (e) => onMentionInput());
goalInput.addEventListener('blur', () => setTimeout(() => closeMention(), 180));

function getMentionQuery() {
  const pos = goalInput.selectionStart;
  const before = goalInput.value.slice(0, pos);
  const m = before.match(/@([^\s@]*)$/);
  return m ? { at: m.index, q: m[1] } : null;
}

let mentionTimer = null;
let mentionRequest = 0;
function onMentionInput() {
  const mq = getMentionQuery();
  if (!mq) {
    closeMention();
    return;
  }
  mentionState.query = mq.q;
  clearTimeout(mentionTimer);
  const request = ++mentionRequest;
  mentionTimer = setTimeout(() => fetchMentions(mq.q, request), 120);
}

async function fetchMentions(q, request) {
  const results = [];
  try {
    // 文件
    const ws = await api('GET', '/api/workspace');
    if (q.length >= 1) {
      const res = await api('POST', '/api/tools/call', {
        name: 'file.search',
        args: { root: ws.workspace || '.', pattern: '*' + q + '*' },
      });
      (res.output?.files || []).slice(0, 6).forEach((p) => {
        const name = String(p)
          .replace(/[\/\\]+$/, '')
          .split(/[\/\\]/)
          .pop();
        results.push({
          kind: 'file',
          label: relPath(p, ws.workspace),
          title: name,
          ref: '@' + p,
        });
      });
    }
    // 技能
    if (q.length >= 0) {
      const { skills } = await api('GET', '/api/skills');
      (skills || [])
        .filter((s) => s.name.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 4)
        .forEach((s) => {
          results.push({
            kind: 'skill',
            label: s.name,
            title: s.name,
            ref: '@skill:' + s.name,
          });
        });
    }
    // 记忆
    if (q.length >= 2) {
      const { hits } = await api(
        'GET',
        '/api/memory?q=' + encodeURIComponent(q),
      );
      (hits || []).slice(0, 3).forEach((h) => {
        results.push({
          kind: 'memory',
          label: shorten(h.content, 30),
          title: h.content,
          ref: '@memory:' + h.id,
        });
      });
    }
  } catch {
    /* 静默降级 */
  }
  if (request === mentionRequest && getMentionQuery()?.q === q)
    renderMentions(results);
}

function relPath(abs, ws) {
  // file.search 返回反斜杠路径、ws.workspace 是正斜杠——不归一 startsWith 永远失配，
  // @提及弹层就会把整条绝对路径怼到用户眼前（2026-09-23 QA 报告 M1）。
  const a = String(abs).replace(/\\/g, '/');
  const w = String(ws || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  if (w && a.startsWith(w + '/')) {
    const r = a.slice(w.length + 1);
    return r || abs;
  }
  return abs;
}

function renderMentions(items) {
  mentionState.items = items;
  mentionState.idx = items.length ? 0 : -1;
  if (!items.length) {
    mentionPop.innerHTML =
      '<div class="mention-empty">没有匹配项 — 直接输入路径或继续描述</div>';
    mentionPop.hidden = false;
    return;
  }
  // 分组
  const groups = {};
  items.forEach((it) => {
    (groups[it.kind] = groups[it.kind] || []).push(it);
  });
  const order = ['file', 'skill', 'memory'];
  const labels = { file: '文件', skill: '技能', memory: '记忆' };
  const flat = [];
  mentionPop.innerHTML = '';
  order.forEach((k) => {
    if (!groups[k]) return;
    const g = el('div', 'mention-group', labels[k]);
    mentionPop.appendChild(g);
    groups[k].forEach((it) => {
      const idx = flat.length;
      flat.push(it);
      const btn = el('button', 'mention-item');
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      const icon =
        k === 'file'
          ? '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M13 2v7h7"/>'
          : k === 'skill'
            ? '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/>'
            : '<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5V18c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8V5.5"/>';
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${icon}</svg><span class="m-title">${esc(it.label)}</span><span class="m-sub">${esc(labels[k])}</span>`;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => pickMention(it));
      mentionPop.appendChild(btn);
    });
  });
  mentionState.items = flat;
  mentionState.idx = 0;
  highlightMention();
  mentionPop.hidden = false;
}

function highlightMention() {
  const btns = mentionPop.querySelectorAll('.mention-item');
  btns.forEach((b, i) =>
    b.setAttribute('aria-selected', String(i === mentionState.idx)),
  );
  if (btns[mentionState.idx])
    btns[mentionState.idx].scrollIntoView({ block: 'nearest' });
}

function onMentionKey(e) {
  if (mentionPop.hidden) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMention();
    return;
  }
  if (!mentionState.items.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    mentionState.idx = (mentionState.idx + 1) % mentionState.items.length;
    highlightMention();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    mentionState.idx =
      (mentionState.idx - 1 + mentionState.items.length) %
      mentionState.items.length;
    highlightMention();
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault();
    pickMention(mentionState.items[mentionState.idx]);
  }
}

function pickMention(it) {
  const mq = getMentionQuery();
  if (!mq) {
    closeMention();
    return;
  }
  const before = goalInput.value.slice(0, mq.at);
  const after = goalInput.value.slice(goalInput.selectionStart);
  // 在 @ 引用后补一个空格，并把文件作为芯片
  goalInput.value = before + '@' + it.label + ' ' + after;
  const caret = (before + '@' + it.label + ' ').length;
  goalInput.selectionStart = goalInput.selectionEnd = caret;
  closeMention();
  goalInput.focus();
  // 所有引用都进入结构化请求；芯片只是让用户确认当前上下文。
  addRef(it.kind, it.label, it.ref);
}

function closeMention() {
  mentionRequest++;
  clearTimeout(mentionTimer);
  mentionPop.hidden = true;
  mentionState.items = [];
  mentionState.idx = -1;
}
/* 任务卡渲染 */
const STATUS_LABEL = {
  running: '运行中',
  success: '已完成',
  partial: '部分完成',
  failed: '失败',
  cancelled: '已取消',
};

// 审批卡只有在任务还活着时才算"需要处理"。任务已经定格（成功/失败/取消）却还留着一张
// "需要你的批准"，是在向用户要一个已经不存在的决定——超时自动拒绝、或在另一个窗口里批掉，
// 都会留下这种残留，而徽标、工作台标题、现场栏三处会同时跟着说谎。
function approvalCardOf(task) {
  if (!task || (task.info && task.info.status !== 'running')) return null;
  return task.card.querySelector('.approval-card');
}

function taskGroup(task) {
  if (approvalCardOf(task)) return 'attention';
  if (task.info.status === 'running') return 'active';
  if (task.info.status === 'failed' || task.info.status === 'partial')
    return 'attention';
  return 'done';
}

// 失败分流只做最粗一档：鉴权类 vs 其他。当前 100% 真实故障（HTTP 401）落在
// 鉴权类；匹配不上走"其他"默认给重新填写。不做分类树——一档覆盖全部真实
// 场景，复杂分类只会养活永远不会走到的分支。
const FAIL_AUTH_RE = /401|403|Authentication|unauthorized|invalid.{0,20}key/i;
function failKind(error) {
  return FAIL_AUTH_RE.test(error || '') ? 'auth' : 'other';
}
function failSummary(error) {
  if (failKind(error) === 'auth')
    return '模型鉴权失败：API Key 无效、过期或未填写';
  const line = (error || '').split('\n').find((l) => l.trim());
  return line ? line.trim().slice(0, 60) : '任务失败';
}

// What to do next after a failure. Reads only what the engine already
// computed in structured form -- failure_breakdown (failed steps counted by
// error kind) and the reflector's suggestion -- never the error text: the
// text carries no reliable structure (GLEAM-APP-DESIGN section 6.6).
// At most one line per kind is shown, so a failure stays a record and does
// not turn into a wall of advice.
const FAIL_NEXT_ORDER = [
  'permission',
  'needs_human',
  'timeout',
  'not_found',
  'param',
  'format',
  'business',
  'upstream',
  'internal',
  'unknown',
];
const FAIL_NEXT = {
  permission:
    '有步骤没通过审批：重新发送后在审批卡上点「允许」，或在「工具」页调整该工具的权限。',
  needs_human: '有步骤需要你亲自处理：按卡片上的提示操作后再试。',
  timeout: '有步骤超时：把目标拆小后重试，或在配置里调大 step_timeout_secs。',
  not_found: '有步骤找不到对象：确认目标里的文件、路径或字段确实存在。',
  param: '有步骤参数不对：核对目标里的文件名与字段名后重试。',
  format: '有步骤拿到的结果格式不对：展开技术详情，看是哪一步的产出出了问题。',
  business: '工具返回了业务错误：展开技术详情，按原文提示处理后重试。',
  upstream: '模型或网络一侧出错：检查网络与模型配置后重试。',
  internal:
    '引擎内部错误：展开技术详情查看原文，可用 gleam replay 回放这次任务。',
  unknown: '展开技术详情查看原文；可从「执行详情」回看每一步的结果。',
};
function failNextSteps(result) {
  const out = [];
  const bd = (result && result.failure_breakdown) || {};
  let top = '';
  for (const kind of FAIL_NEXT_ORDER) {
    if (bd[kind] > 0 && (!top || bd[kind] > bd[top])) top = kind;
  }
  if (top && FAIL_NEXT[top])
    out.push({ label: '下一步', text: FAIL_NEXT[top] });
  const sugg =
    result && typeof result.suggestion === 'string'
      ? result.suggestion.trim()
      : '';
  if (sugg) out.push({ label: '自检建议', text: sugg });
  return out;
}
function failNextHTML(result) {
  return failNextSteps(result)
    .map(
      (s) =>
        `<p class="fail-note-text fail-next"><span class="fail-note-label">${esc(s.label)}</span>${esc(s.text)}</p>`,
    )
    .join('');
}

function refreshWorkbench() {
  const all = [...tasks.values()];
  const counts = { all: all.length, active: 0, done: 0, attention: 0 };
  all.forEach((task) => {
    counts[taskGroup(task)]++;
  });

  const attention = counts.attention;

  const feed = $('#goal-feed');
  // Conversation view owns the feed: task cards live in `tasks` and must not be
  // re-mounted here, or another conversation's card appears in this thread.
  // On the start screen the cards stay mounted but hidden; the sidebar is the
  // record surface, so approval and progress state still has a home.
  if (!viewingConvo) {
    all.forEach((task) => feed.appendChild(task.card));
  }

  LiveRail.summary(counts, attention);
  paintConvoStatus();
}

// 运行中卡片的耗时读数：与 LiveRail 同源（都从 started_at 算），回答"还要等多久"
// 这一眼。没有运行中的任务就停表——后台常驻 interval 是白烧 CPU。
// 定型后由 applyResult 摘掉槽位，交棒给"用时"统计。
let elapsedTimer = null;
function paintElapsed() {
  for (const t of tasks.values()) {
    if (t.info.status !== 'running') continue;
    const span = t.card.querySelector('[data-role="elapsed"]');
    if (!span) continue;
    const from = Date.parse(t.info.started_at || '') || Date.now();
    const s = Math.max(0, Math.round((Date.now() - from) / 1000));
    span.textContent =
      s >= 60
        ? `已运行 ${Math.floor(s / 60)} 分 ${s % 60} 秒`
        : `已运行 ${s} 秒`;
  }
}
function ensureElapsedTicker() {
  if (elapsedTimer) return;
  paintElapsed();
  elapsedTimer = setInterval(() => {
    const running = [...tasks.values()].some(
      (t) => t.info.status === 'running',
    );
    if (!running) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
      return;
    }
    paintElapsed();
  }, 1000);
}

function statusBadge(status) {
  const s = STATUS_LABEL[status] || status;
  return `<span class="badge badge--${esc(status)}">${esc(s)}</span>`;
}

// 完成态"安静"的例外线：低于这条线的自评分要在环上留信号。
// Reflect 机制的存在意义就是让用户知道哪次结果不该直接信——
// 把 52/100 和 96/100 渲染得一样，等于把自评系统藏起来。
// 70 是产品判断（"明显低于默认期望"的一档），不是统计值；
// 信号只给数字色 + warn 描边，底色/对勾/标题全静。
const SCORE_LOW = 70;
function scoreRing(score) {
  const clamped = Math.max(0, Math.min(100, score));
  const cls = clamped >= SCORE_LOW ? '' : 'score-ring--warn';
  const offset = 100 - clamped;
  return `<svg class="score-ring ${cls}" viewBox="0 0 36 36" role="img" aria-label="完成度 ${clamped} / 100">
    <circle class="ring-bg" cx="18" cy="18" r="15.9"/>
    <circle class="ring-fg" cx="18" cy="18" r="15.9" stroke-dasharray="100" stroke-dashoffset="${offset}"/>
    <text x="18" y="18" text-anchor="middle" dy=".35em">${clamped}</text>
  </svg>`;
}

// mountStopButton 给运行中的任务一个明确的"停止"：目标是后台跑的（关掉页面不中断），
// 没有入口就只能等它自己跑完——一个会循环重试的目标可以一直烧 token。
// 停止入口挂在给定容器里。卡片和会话气泡都要能中止：会话模式下 .goal-card 是
// display:none 的，只在卡片上挂按钮等于运行中的对话没有停止按钮。
function mountStopButton(host, taskID, status) {
  if (!host) return;
  const btn = host.querySelector('[data-act="cancel"]');
  if (status !== 'running') {
    if (btn) btn.remove();
    return;
  }
  if (btn) return;
  const stop = el('button', 'btn btn-ghost btn-sm goal-stop');
  stop.type = 'button';
  stop.dataset.act = 'cancel';
  stop.textContent = '停止';
  stop.title = '请求停止这个目标：已跑完的步骤保留，结果照常写回';
  stop.addEventListener('click', async () => {
    stop.disabled = true;
    try {
      await api('POST', '/api/goals/' + encodeURIComponent(taskID) + '/cancel');
      toast('已请求停止，收尾后会把结果写在原处', 'info');
    } catch (err) {
      stop.disabled = false;
      toast(`停止失败：${err.message}`, 'error');
    }
  });
  host.appendChild(stop);
}

function renderTaskCard(info, prepend) {
  // A snapshot requested before completion must not undo the terminal event.
  const existing = tasks.get(info.task_id);
  if (info.status === 'running' && isTaskFinished(info.task_id)) {
    if (existing) return existing;
    info = { ...info, status: finishedTasks.get(info.task_id) };
  }
  if (info.status && info.status !== 'running')
    markTaskFinished(info.task_id, info.status);
  if (existing) {
    // 卡片可能因为切到会话视图而被摘出 feed：回来时必须重新挂上，
    // 否则运行中的任务只活在 tasks 里，屏幕上没有可以审批的那张卡。
    // 但会话视图只画本会话的气泡，其它任务不能借这里挤进来。
    if (!existing.card.isConnected && !viewingConvo)
      $('#goal-feed').appendChild(existing.card);
    existing.info = info;
    if (existing.slots.process)
      existing.slots.process.open = !info.status || info.status === 'running';
    const badge = existing.card.querySelector('.goal-meta .badge');
    if (badge) badge.outerHTML = statusBadge(info.status);
    mountStopButton(
      existing.card.querySelector('.goal-meta'),
      existing.info.task_id,
      existing.info.status,
    );
    syncCardProgress(existing, info);
    if (info.result) applyResult(info.task_id, info.result);
    return existing;
  }
  const card = el('article', 'card goal-card card--glass');
  card.dataset.taskId = info.task_id;

  const head = el('div', 'goal-head');
  const main = el('div');
  main.style.flex = '1';
  main.appendChild(el('p', 'goal-text', info.goal));
  const meta = el('div', 'goal-meta');
  // 后台触发（定时任务）没有安全模式记录，宁可缺这个徽标，也不替它编一个"请我批准"
  const modeLabel = PERM_FRIENDLY[info.mode] || '';
  const roleLabel = info.role_name || '';
  const taskLabel = TASK_LABEL[info.task_mode] || '';
  const runLabel = [modeLabel, taskLabel].filter(Boolean).join(' · ');
  meta.innerHTML = `${statusBadge(info.status)}${roleLabel ? `<span class="badge badge--role" data-role="role">${esc(roleLabel)}</span>` : ''}${runLabel ? `<span class="badge badge--mode">${esc(runLabel)}</span>` : ''}<span class="stat">${esc((info.task_id || '').slice(0, 8))}</span><span class="stat" data-role="elapsed"></span>`;
  main.appendChild(meta);
  head.appendChild(main);
  const ringSlot = el('div');
  ringSlot.dataset.role = 'ring';
  head.appendChild(ringSlot);
  card.appendChild(head);

  const timeline = el('div', 'timeline');
  timeline.dataset.role = 'timeline';
  timeline.setAttribute('role', 'log');
  // Process is evidence, not the headline. Running cards keep it open so the
  // user can watch; completed cards fold it (GLEAM-APP-DESIGN §1/§9).
  const process = el('details', 'goal-process');
  process.open = !info.status || info.status === 'running';
  process.appendChild(el('summary', 'goal-process-head', '过程'));
  process.appendChild(timeline);

  const errSlot = el('div');
  errSlot.hidden = true;
  errSlot.dataset.role = 'error';
  const checkSlot = el('div');
  checkSlot.hidden = true;
  checkSlot.dataset.role = 'checks';
  const reconcileSlot = el('div');
  reconcileSlot.hidden = true;
  reconcileSlot.dataset.role = 'reconcile';
  const legalSlot = el('div');
  legalSlot.hidden = true;
  legalSlot.dataset.role = 'legal';
  const crossCheckSlot = el('div');
  crossCheckSlot.hidden = true;
  crossCheckSlot.dataset.role = 'crosscheck';
  const changeSlot = el('div');
  changeSlot.hidden = true;
  changeSlot.dataset.role = 'changes';
  const slots = {
    summary: el('div', 'goal-summary'),
    approval: el('div'),
    suggestion: el('div'),
    skill: el('div'),
    error: errSlot,
    checks: checkSlot,
    reconcile: reconcileSlot,
    legal: legalSlot,
    crosscheck: crossCheckSlot,
    changes: changeSlot,
    process,
  };
  card.appendChild(slots.approval);
  card.appendChild(slots.error);
  card.appendChild(slots.summary);
  card.appendChild(slots.reconcile);
  card.appendChild(slots.legal);
  card.appendChild(slots.crosscheck);
  card.appendChild(slots.checks);
  card.appendChild(slots.changes);
  card.appendChild(process);
  card.appendChild(slots.suggestion);
  card.appendChild(slots.skill);

  const feed = $('#goal-feed');
  // The hero stays mounted on the start screen: the home layout is the hero
  // plus composer, while cards remain an off-screen state holder.
  if (!viewingConvo) {
    if (prepend && feed.firstChild) feed.insertBefore(card, feed.firstChild);
    else feed.appendChild(card);
  }

  tasks.set(info.task_id, { info, card, slots });
  mountStopButton(card.querySelector('.goal-meta'), info.task_id, info.status);
  ensureElapsedTicker();
  syncCardProgress(tasks.get(info.task_id), info);
  (info.events || []).forEach((ev) => {
    if (ev.type !== 'progress') applyEvent(info.task_id, ev.type, ev.data);
  });
  if (info.result) applyResult(info.task_id, info.result);
  refreshWorkbench();
  scrollToBottom(false);
  return tasks.get(info.task_id);
}

// renderChecks 渲染验收清单：做了什么承诺、逐条验到哪一步。
// "完成"应该是可核对的，而不是一个孤零零的分数——分数是生成者自己给的，清单是逐条判的。
function renderChecks(t, result) {
  const slot = t.slots && t.slots.checks;
  if (!slot) return;
  const acc = Array.isArray(result.acceptance) ? result.acceptance : [];
  const checks = Array.isArray(result.checks) ? result.checks : [];
  if (!acc.length && !checks.length) {
    slot.hidden = true;
    return;
  }
  const byName = new Map(checks.map((c) => [c.criterion, c]));
  const rows = (acc.length ? acc : checks.map((c) => c.criterion)).map(
    (criterion) => {
      const c = byName.get(criterion) || {};
      const state =
        c.passed === true ? 'ok' : c.passed === false ? 'miss' : 'unknown';
      const mark = state === 'ok' ? '✓' : state === 'miss' ? '✗' : '·';
      const note = c.note ? `<div class="check-note">${esc(c.note)}</div>` : '';
      return `<li class="check-item check-item--${state}"><span class="check-mark">${mark}</span>
      <div><div class="check-text">${esc(criterion)}</div>${note}</div></li>`;
    },
  );
  const passed = checks.filter((c) => c.passed === true).length;
  const head = checks.length
    ? `验收清单 ${passed}/${checks.length} 项通过`
    : '验收清单';
  // 失败卡默认收起逐条清单：失败本身已经在卡片上写清楚了，细节点开再看。
  // 用户展开过就保持展开，别在进度重绘时把视线折回去。
  const failed =
    t.info && (t.info.status === 'failed' || t.info.status === 'partial');
  const current = slot.querySelector('details');
  const open = !failed || (current && current.open);
  slot.innerHTML = `<details class="checks"${open ? ' open' : ''}><summary class="checks-head">${head}</summary><ul class="check-list">${rows.join('')}</ul></details>`;
  slot.hidden = false;
}

// CH_KIND 把后端枚举译成人话（M3 的口径：界面不裸奔枚举）。
// 兜底用"动过"而不是把英文原样吐出去：后端加一种类型时，界面少一个分支是难免的，
// 但那一行仍然必须说清"这里动过一个路径"，只是说不出是哪一类。
const CH_KIND = {
  added: '新建',
  modified: '修改',
  deleted: '删除',
  dir: '建目录',
  moved: '移动',
  touched: '动过',
};

function chBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  return (v / 1048576).toFixed(1) + ' MB';
}

// renderChanges 渲染"本次改动"：动了哪些路径、现在多大、能不能退回去。
//
// 这一区存在的理由是**核对不了的那半边**：验收清单说"承诺的事做到了"，
// 但用户真正会问的是"我的盘上被写了什么、我能不能不认账"。
// 所以每一行都必须带一个可点的出口（对比 / 还原），退不回去的则直接把原因摆出来，
// 而不是留一个按下去什么也不会发生的按钮。
//
// 卡片与「执行详情」弹层共用 renderChangesInto：改动清单的形态只有一处定义，
// 两个入口各自渲染一份就会早晚漂移成两套说法。
function renderChanges(t, result) {
  const slot = t.slots && t.slots.changes;
  if (!slot) return;
  renderChangesInto(slot, t.info.task_id, result && result.changes);
}

function renderChangesInto(slot, taskID, raw) {
  const rows = Array.isArray(raw) ? raw : [];
  slot.innerHTML = '';
  if (!rows.length) {
    slot.hidden = true;
    return;
  }
  const box = el('div', 'changes');
  const head = el('div', 'changes-head');
  const canBack = rows.filter((c) => c.reversible).length;
  head.textContent = `本次改动 ${rows.length} 个路径`;
  const stat = el('span', 'stat', `可还原 ${canBack}/${rows.length}`);
  stat.title =
    '可还原 = 动这个文件之前留过一份内容；没留住的退不回去，也不假装退得回去';
  head.appendChild(document.createTextNode(' · '));
  head.appendChild(stat);
  box.appendChild(head);

  const list = el('ul', 'change-list');
  rows.forEach((c) => list.appendChild(changeRow(taskID, c)));
  box.appendChild(list);
  slot.appendChild(box);
  slot.hidden = false;
}

function changeRow(taskID, c) {
  const li = el(
    'li',
    `change-item change-item--${CH_KIND[c.kind] ? c.kind : 'touched'}`,
  );
  const kind = el('span', 'change-kind', CH_KIND[c.kind] || CH_KIND.touched);
  const path = el('span', 'change-path', relPath(c.path, spaceState.workspace));
  path.title = c.path + (c.tool ? ` · 由 ${c.tool} 改的` : '');
  const meta = el('span', 'change-meta');
  // 改动前多大 → 现在多大：只报一个数会漏掉"其实是覆盖写"这件事
  meta.textContent = c.prev_bytes
    ? `${chBytes(c.prev_bytes)} → ${chBytes(c.bytes)}`
    : chBytes(c.bytes);
  meta.title =
    c.ok === false && c.note ? `产物核对没过：${c.note}` : c.note || '';
  li.append(kind, path, meta);

  const acts = el('div', 'change-acts');
  if (c.reverted) {
    acts.appendChild(el('span', 'change-done', '已还原'));
  }
  if (c.reversible) {
    const diff = el('button', 'btn btn-ghost btn-sm', '对比');
    diff.type = 'button';
    diff.addEventListener('click', () => openChangeDiff(taskID, c.path));
    const back = el('button', 'btn btn-ghost btn-sm', '还原');
    back.type = 'button';
    back.addEventListener('click', () => revertChange(taskID, c));
    acts.append(diff, back);
  } else if (!c.reverted) {
    const why = el('span', 'change-blocked', '不可还原');
    why.title = c.blocked || '写前内容未留存，无法还原';
    acts.appendChild(why);
  }
  li.appendChild(acts);
  return li;
}

// openChangeDiff 拉「写前 → 现在」的行级对比并就地展示。
//
// 弹层骨架**同步**建好（含关闭按钮和一行"加载中"），内容到了再填：
// Modal 的初始焦点在 buildContent 返回的那一刻就定了，异步建骨架会让这个弹层
// 一打开没有任何焦点，键盘用户按 Esc 之前那段路等于没有入口。
function openChangeDiff(taskID, path) {
  Modal.open('写前对比', (box) => {
    const wrap = el('div');
    const legend = el('div', 'diff-legend', '加载中…');
    const body = el('div');
    const actions = el('div', 'modal-actions');
    const close = el('button', 'btn btn-secondary', '关闭');
    close.type = 'button';
    close.addEventListener('click', Modal.close);
    actions.appendChild(close);
    wrap.append(legend, body, actions);
    box.appendChild(wrap);

    api(
      'GET',
      `/api/goals/${encodeURIComponent(taskID)}/diff?path=${encodeURIComponent(path)}`,
    )
      .then((d) => fillDiff(legend, body, d, path))
      .catch((err) => {
        legend.textContent = '';
        body.appendChild(el('div', 'modal-text', `拿不到对比：${err.message}`));
      });
  });
}

function fillDiff(legend, body, d, requestPath) {
  const diff = d.diff || {};
  const lines = Array.isArray(diff.lines) ? diff.lines : [];
  legend.textContent =
    `${relPath(d.path || requestPath, spaceState.workspace)}` +
    ` · ${chBytes(d.before_bytes)} → ${chBytes(d.after_bytes)}` +
    ` · +${diff.added || 0} −${diff.deleted || 0}`;
  if (!lines.length) {
    body.appendChild(
      el(
        'div',
        'modal-text',
        diff.note || '前后没有行级差异（内容一样，或只有体量变化）',
      ),
    );
    return;
  }
  const pre = el('div', 'diff');
  pre.setAttribute('role', 'region');
  pre.setAttribute('aria-label', '写前与现在的逐行对比');
  lines.forEach((l) => {
    const row = el('div', `diff-line diff-line--${l.kind}`);
    row.appendChild(el('span', 'diff-no', l.no ? String(l.no) : ''));
    row.appendChild(
      el(
        'span',
        'diff-sign',
        l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : '',
      ),
    );
    row.appendChild(el('span', 'diff-text', l.text));
    pre.appendChild(row);
  });
  body.appendChild(pre);
  if (diff.note) body.appendChild(el('div', 'diff-note', diff.note));
}

// revertChange 把一条路径退回到本次任务开始之前。
//
// 二次确认必须点名路径：这一按下去覆盖的是**用户自己的文件**，
// 而"取消"在界面上从来不该是危险动作。
async function revertChange(taskID, c) {
  const name = relPath(c.path, spaceState.workspace);
  const pair = c.kind === 'moved' ? '（一次移动涉及的两个路径会一起退回）' : '';
  const ok = await confirmModal(
    `把「${name}」退回到这次任务开始前的样子？${pair}当前内容不会保留。`,
    '还原改动',
    { okText: '还原', danger: true },
  );
  if (!ok) return;
  try {
    const res = await api(
      'POST',
      `/api/goals/${encodeURIComponent(taskID)}/revert`,
      { path: c.path },
    );
    const notes = (res.reverted || []).map((r) => r.note).join('；');
    if (notes) toast(notes, 'success');
    (res.failed || []).forEach((f) => toast(`没能还原：${f}`, 'error', 9000));
    // 清单从服务端回来，不在前端拼"还原后应该长什么样"：
    // 同一件事有两处算法，就早晚会出现刷新前后两个说法。
    await refreshTaskResult(taskID);
  } catch (err) {
    toast(`还原失败：${err.message}`, 'error', 9000);
  }
}

// refreshTaskResult 重新拉一次任务详情并定格到卡片上（还原之后清单变了样）。
async function refreshTaskResult(taskID) {
  try {
    const info = await api('GET', '/api/goals/' + encodeURIComponent(taskID));
    if (info && info.result) applyResult(taskID, info.result);
  } catch (err) {
    toast(`改动已提交，但清单没刷新到最新：${err.message}`, 'error', 9000);
  }
}

/* 过程呈现（渐进披露）：
   旧版把每条进度都刷成「45% · …」长流水，噪声大。现在：
   - 阶段推进（规划/复盘/预算等）各占一句里程碑短句，同阶段连续事件原地更新；
   - 执行步骤明细收进折叠块，汇总句为「执行工具 N 次，其中 M 次失败」，结束后自动收起。 */
const PHASE_CN = {
  plan: '规划',
  execute: '执行',
  reflect: '复盘',
  budget: '预算',
  context: '上下文',
  delegate: '委派',
  done: '完成',
};

function demoteMilestone(live) {
  if (live && live.state === 'active') {
    live.el.className = 'timeline-item timeline-item--done';
    live.state = 'done';
  }
}

function renderProgressLine(t, tl, data) {
  if (data.phase === 'delegate' && data.kind === 'llm') {
    const run = ensureRunSection(t, tl);
    if (!t.delegateEl) {
      t.delegateEl = el('div', 'tl-run-item');
      t.delegateEl.appendChild(el('span', 'tl-kind', PHASE_CN.delegate));
      run.list.appendChild(t.delegateEl);
    }
    t.delegateEl.appendChild(document.createTextNode(data.message || ''));
    return;
  }
  t.delegateEl = null;
  const msg = (data.message || '').trim();
  if (data.phase === 'execute' && msg && !msg.startsWith('开始执行')) {
    addRunStep(t, tl, data, msg);
    return;
  }
  addMilestone(t, tl, data, msg);
}

function addMilestone(t, tl, data, msg) {
  demoteMilestone(t.msLive);
  const cn = PHASE_CN[data.phase] || data.phase;
  const state =
    data.kind === 'error' ? 'error' : data.kind === 'warn' ? 'warn' : 'active';
  const live = t.msLive;
  // 同阶段且仍是最末一行：原地更新，不重复刷屏
  if (live && live.phase === data.phase && tl.lastElementChild === live.el) {
    live.el.className = `timeline-item timeline-item--${state}`;
    live.el.innerHTML = `<span class="tl-kind">${esc(cn)}</span>${esc(msg || cn)}`;
    live.state = state;
    return;
  }
  const item = el(
    'div',
    `timeline-item timeline-item--${state} timeline-item--new`,
  );
  item.innerHTML = `<span class="tl-kind">${esc(cn)}</span>${esc(msg || cn)}`;
  tl.appendChild(item);
  while (tl.children.length > 40) tl.firstChild.remove();
  t.msLive = { phase: data.phase, el: item, state };
}

function ensureRunSection(t, tl) {
  if (t.run) return t.run;
  demoteMilestone(t.msLive);
  t.msLive = null;
  const section = el('details', 'tl-run');
  section.open = true;
  const sum = el('summary');
  const list = el('div', 'tl-run-list');
  section.append(sum, list);
  tl.appendChild(section);
  t.run = { section, sum, list, runs: 0, fails: 0 };
  paintRunSummary(t.run, true);
  return t.run;
}

function addRunStep(t, tl, data, msg) {
  const p = ensureRunSection(t, tl);
  if (msg.startsWith('✅')) p.runs++;
  else if (msg.startsWith('❌')) {
    p.runs++;
    p.fails++;
  }
  const item = el(
    'div',
    `tl-run-item${data.kind === 'error' ? ' tl-run-item--error' : data.kind === 'warn' ? ' tl-run-item--warn' : ''}`,
  );
  item.textContent = msg;
  p.list.appendChild(item);
  while (p.list.children.length > 80) p.list.firstChild.remove();
  paintRunSummary(p, true);
}

function paintRunSummary(p, running) {
  const bits = [
    p.runs
      ? `执行工具 ${p.runs} 次`
      : running && !p.settled
        ? '正在执行…'
        : '执行记录',
  ];
  if (p.fails) bits.push(`其中 ${p.fails} 次失败`);
  // running 只代表「本次事件到达时仍在跑」；定格（settled）后不再回弹"进行中"——
  // 偶有 progress 事件晚于 completed 到达，否则已完成的卡会重新挂上"进行中"（2026-09-24 交互走查）
  p.sum.textContent =
    bits.join('，') + (running && !p.settled && p.runs ? ' · 进行中' : '');
}

// settleRunSection 任务结束后定格汇总；有失败时保持展开，方便直接看到红的那行
function settleRunSection(t) {
  if (!t.run) return;
  t.run.settled = true;
  t.run.section.open = t.run.fails > 0;
  paintRunSummary(t.run, false);
}

// ensureTask 保证目标卡存在（SSE 事件可能早于 submit 响应到达）。
// 并发调用合并为一次拉取；无法从服务端补拉时返回 null。
const ensureJobs = new Map();
async function ensureTask(taskID) {
  const cached = tasks.get(taskID);
  if (cached) return cached;
  if (ensureJobs.has(taskID)) return ensureJobs.get(taskID);
  const job = (async () => {
    try {
      const info = await api('GET', '/api/goals/' + taskID);
      return tasks.get(taskID) || renderTaskCard(info, true);
    } catch {
      return null;
    } finally {
      ensureJobs.delete(taskID);
    }
  })();
  ensureJobs.set(taskID, job);
  return job;
}

function progressState(target) {
  return (target.progress ||= { seq: 0, pending: new Map() });
}

function drainProgress(target, render) {
  const p = progressState(target);
  while (p.pending.has(p.seq + 1)) {
    const data = p.pending.get(++p.seq);
    p.pending.delete(p.seq);
    render(data);
  }
}

function receiveProgress(target, data, render) {
  if (!data.seq) return;
  const p = progressState(target);
  if (data.seq <= p.seq || p.pending.has(data.seq)) return;
  p.pending.set(data.seq, data);
  drainProgress(target, render);
  if (p.pending.size) void refreshProgress(data.task_id);
}

function syncProgress(target, info, render, setChat) {
  const p = progressState(target);
  const seq = info.progress_seq || 0;
  if (seq < p.seq) return;
  for (const ev of info.events || []) {
    const d = ev.data;
    if (ev.type !== 'progress' || !d || d.seq <= p.seq || d.seq > seq) continue;
    if (d.phase !== 'chat' || d.kind !== 'llm') render(d);
  }
  p.seq = seq;
  for (const n of p.pending.keys()) if (n <= seq) p.pending.delete(n);
  setChat(info.chat_text || '');
  drainProgress(target, render);
}

const progressJobs = new Map();
async function refreshProgress(taskID) {
  if (isTaskFinished(taskID) || progressJobs.has(taskID)) return;
  const job = (async () => {
    try {
      const info = await api('GET', '/api/goals/' + taskID);
      if (isTaskFinished(taskID)) return;
      renderTaskCard(info, false);
      if (info.status !== 'running') {
        if (convoLive.has(taskID))
          convoComplete(
            taskID,
            info.result || { task_id: taskID, status: info.status },
          );
      } else replayLiveProgress(taskID, info);
    } catch {
      // Reconnect or the next snapshot can retry a failed recovery.
    } finally {
      progressJobs.delete(taskID);
    }
  })();
  progressJobs.set(taskID, job);
  return job;
}

function setCardChat(t, text) {
  t.streamBuf = text;
  if (!text || t.info.status !== 'running') return;
  const sum = t.slots.summary;
  sum.classList.add('streaming');
  sum.dataset.typed = text;
  sum.innerHTML = renderMarkdown(text);
}

function renderCardProgress(t, data) {
  if (data.phase === 'chat') {
    if (data.kind === 'llm') setCardChat(t, (t.streamBuf || '') + data.message);
    return;
  }
  const tl = t.card.querySelector('[data-role="timeline"]');
  renderProgressLine(t, tl, data);
  tl.scrollTop = tl.scrollHeight;
}

function syncCardProgress(t, info) {
  syncProgress(
    t,
    info,
    (d) => renderCardProgress(t, d),
    (text) => setCardChat(t, text),
  );
}

function applyEvent(taskID, type, data) {
  const t = tasks.get(taskID);
  if (!t) return;
  if ((type === 'progress' || type === 'approval') && isTaskFinished(taskID))
    return;
  const tl = t.slots ? t.card.querySelector('[data-role="timeline"]') : null;
  if (!tl) return;
  if (type === 'progress') {
    receiveProgress(t, data, (d) => renderCardProgress(t, d));
    scrollToBottom();
  } else if (type === 'approval') {
    renderApproval(t, data);
    scrollToBottom();
  } else if (type === 'suggestion') {
    const isGEO =
      typeof data.text === 'string' && data.text.startsWith('GEO 优化建议');
    const c = el('div', 'callout callout--suggestion');
    c.innerHTML = `${ICONS.bulb}<div class="callout-body"><div class="callout-title">${isGEO ? 'GEO 优化建议' : '主动提议'}</div>${esc(data.text)}</div>`;
    if (isGEO) {
      const go = el(
        'button',
        'btn btn-secondary btn-sm geo-goto',
        '在 GEO 板块查看',
      );
      go.addEventListener('click', () => showView('geo'));
      c.querySelector('.callout-body').appendChild(go);
    }
    t.slots.suggestion.replaceChildren(c);
    scrollToBottom();
  } else if (type === 'suggest_skill') {
    renderSkillSuggestion(t, data);
    scrollToBottom();
  } else if (type === 'tool') {
    const key = [
      data.step_id || '',
      data.tool || '',
      data.phase || '',
      data.status || '',
    ].join('|');
    if (
      [...tl.querySelectorAll('[data-tool-key]')].some(
        (n) => n.dataset.toolKey === key,
      )
    )
      return;
    const row = el('div', 'callout');
    row.dataset.toolKey = key;
    const label = data.phase === 'start' ? '调用' : '完成';
    const bits = [];
    if (typeof data.exit_code === 'number') bits.push('exit ' + data.exit_code);
    if (data.duration_ms) bits.push((data.duration_ms / 1000).toFixed(1) + 's');
    const meta = bits.length
      ? `<div class="callout-meta">${esc(bits.join(' · '))}</div>`
      : '';
    const text = data.error || data.detail || data.title || '';
    row.innerHTML = `<div class="callout-body"><div class="callout-title">${esc(label)} ${esc(data.tool || '工具')}</div><div>${esc(text)}</div>${meta}</div>`;
    tl.appendChild(row);
    tl.scrollTop = tl.scrollHeight;
  }
}

function renderApproval(t, ap) {
  // 幂等：同一 approval id 已渲染/已处理过就直接跳过（避免 SSE 重连 / ensureTask 重放导致重复）
  if (!ap || !ap.id) return;
  if (t.card.querySelector(`[data-approval-id="${ap.id}"]`)) return;
  if (t.resolvedApprovals && t.resolvedApprovals.has(ap.id)) return;
  // 已完成/已取消的任务不再渲染审批
  if (t.info.status && t.info.status !== 'running') return;

  const riskCls = ap.risk === 'high' ? 'risk-high' : 'risk-medium';
  const box = el('div', 'approval-card');
  box.dataset.approvalId = ap.id;
  // whole_plan 由后端标注：true 表示这次批准会放行剩余的整份计划，不只是当前一步。
  // 后端目前只有这一个字段可用，不假装支持"仅本次/永久记住"之类的范围选择——
  // 没有持久化记忆的按钮点了也不会生效，点了却不生效比不做更糟。
  const scopeNote = ap.whole_plan
    ? '<div class="approval-scope approval-scope--whole">批准后将放行剩余的整份计划，不仅是这一步</div>'
    : '<div class="approval-scope">批准仅放行这一步，后续步骤仍会逐一请求确认</div>';
  box.innerHTML = `
    <div class="approval-head">${ICONS.alert}<span class="approval-title">需要你的批准</span><span class="badge badge--${riskCls}">${ap.risk === 'high' ? '高风险' : '中风险'}</span></div>
    <ul class="approval-list">${(ap.plan || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    ${ap.reason ? `<div class="approval-reason">${esc(ap.reason)}</div>` : ''}
    ${scopeNote}
    <div class="approval-actions">
      <button class="btn btn-primary btn-sm" data-act="approve">${ICONS.check} 批准执行</button>
      <button class="btn btn-secondary btn-sm" data-act="deny">${ICONS.x} 拒绝</button>
    </div>`;
  box
    .querySelector('[data-act="approve"]')
    .addEventListener('click', () => resolveApproval(ap.id, true, box, t));
  box
    .querySelector('[data-act="deny"]')
    .addEventListener('click', () => resolveApproval(ap.id, false, box, t));
  t.slots.approval.replaceChildren(box);
  refreshWorkbench();
}

async function resolveApproval(id, approved, box, task) {
  // A second click would hit the 404 of an already-decided request: lock while
  // in flight, release on failure.
  if (box.dataset.busy) return;
  box.dataset.busy = '1';
  try {
    await api('POST', `/api/approvals/${id}`, {
      approved,
      note: approved ? '' : '用户拒绝',
    });
    const note = el(
      'div',
      'approval-resolved',
      approved ? '✓ 已批准' : '✗ 已拒绝',
    );
    box.classList.remove('approval-card');
    box.removeAttribute('data-approval-id');
    box.replaceChildren(note);
    // 会话里的审批卡清掉指针，否则同一任务的下一张审批会被旧卡片挡住。
    for (const live of convoLive.values()) {
      if (live.approvalEl === box) live.approvalEl = null;
    }
    if (task) {
      task.resolvedApprovals = task.resolvedApprovals || new Set();
      task.resolvedApprovals.add(id);
    }
    refreshWorkbench();
    // 主区卡里批掉的审批，现场栏①区与折叠徽章要跟着撤——否则用户会在两个地方
    // 看到同一个待办的不同状态（面板说还有，竖签说没了，或反过来）。
    LiveRail.refresh();
  } catch (err) {
    delete box.dataset.busy;
    toast(err.message, 'error');
  }
}

// The server broadcasts every decision so a card decided in another tab does not
// stay clickable here. The deciding tab has already dropped the id, so it is a no-op.
function retireApproval(id) {
  if (!id) return;
  document.querySelectorAll(`[data-approval-id="${id}"]`).forEach((box) => {
    if (!box.classList.contains('approval-card')) return;
    box.classList.remove('approval-card');
    box.removeAttribute('data-approval-id');
    box.replaceChildren(el('div', 'approval-resolved', '该审批已结束'));
  });
  for (const live of convoLive.values()) {
    if (live.approvalEl?.dataset.approvalId === id) {
      live.approvalEl.remove();
      live.approvalEl = null;
    }
  }
  refreshWorkbench();
  LiveRail.refresh();
}

// renderStandaloneApproval 渲染工具页直调产生的独立审批卡（无任务归属）。
// 挂在目标流顶部，批准/拒绝与任务内审批走同一裁决接口。
function renderStandaloneApproval(ap) {
  if (!ap || !ap.id) return;
  // 底部终端发起的 shell.exec：审批就地画在终端里，不跳去目标视图
  if (typeof Terminal !== 'undefined' && Terminal.claimApproval(ap)) return;
  const feed = $('#goal-feed');
  if (feed.querySelector(`[data-approval-id="${ap.id}"]`)) return;

  const riskCls = ap.risk === 'high' ? 'risk-high' : 'risk-medium';
  const box = el('div', 'approval-card standalone-approval');
  box.dataset.approvalId = ap.id;
  box.innerHTML = `
    <div class="approval-head">${ICONS.alert}<span class="approval-title">工具调用需要批准</span><span class="badge badge--${riskCls}">${ap.risk === 'high' ? '高风险' : '中风险'}</span></div>
    <ul class="approval-list">${(ap.plan || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    ${ap.reason ? `<div class="approval-reason">${esc(ap.reason)}</div>` : ''}
    <div class="approval-actions">
      <button class="btn btn-primary btn-sm" data-act="approve">${ICONS.check} 批准执行</button>
      <button class="btn btn-secondary btn-sm" data-act="deny">${ICONS.x} 拒绝</button>
    </div>`;
  box
    .querySelector('[data-act="approve"]')
    .addEventListener('click', () => resolveApproval(ap.id, true, box, null));
  box
    .querySelector('[data-act="deny"]')
    .addEventListener('click', () => resolveApproval(ap.id, false, box, null));
  feed.prepend(box);
  // 用户可能停留在其它视图，弹提示引导
  toast('工具调用需要你的批准，请前往目标视图处理', 'info');
}

// ask_user broadcasts a question and waits up to 5 minutes on the server.
// Without a card the user never sees it and the task always times out.
function renderQuestion(q) {
  if (!q || !q.id) return;
  const feed = $('#goal-feed');
  if (!feed) return;
  if (
    [...feed.querySelectorAll('[data-question-id]')].some(
      (n) => n.dataset.questionId === q.id,
    )
  )
    return;
  const box = el('div', 'approval-card standalone-question');
  box.dataset.questionId = q.id;
  box.innerHTML = `
    <div class="approval-head">${ICONS.bulb}<span class="approval-title">需要你回答</span></div>
    <div class="approval-reason">${esc(q.question || '')}</div>
    <div class="approval-actions question-choices"></div>
    <div class="approval-actions">
      <input class="input" type="text" maxlength="2000" aria-label="你的回答" placeholder="或直接输入答案" />
      <button class="btn btn-primary btn-sm" data-act="send">提交</button>
    </div>`;
  const controls = () => [...box.querySelectorAll('button, input')];
  const submit = async (payload) => {
    if (box.dataset.busy) return;
    box.dataset.busy = '1';
    controls().forEach((n) => (n.disabled = true));
    try {
      await api('POST', `/api/questions/${encodeURIComponent(q.id)}`, payload);
      retireQuestion(q.id, '已提交回答');
    } catch (err) {
      delete box.dataset.busy;
      controls().forEach((n) => (n.disabled = false));
      toast('提交失败：' + err.message, 'error');
    }
  };
  const choices = Array.isArray(q.choices) ? q.choices : [];
  const choiceBox = box.querySelector('.question-choices');
  choices.forEach((choice) => {
    const b = el('button', 'btn btn-secondary btn-sm', String(choice));
    b.type = 'button';
    b.addEventListener('click', () => submit({ choice: String(choice) }));
    choiceBox.appendChild(b);
  });
  const input = box.querySelector('input');
  const send = box.querySelector('[data-act="send"]');
  send.addEventListener('click', () => {
    const text = (input.value || '').trim();
    if (!text) {
      toast('请输入回答或选择一个选项', 'warning');
      input.focus();
      return;
    }
    submit({ free_text: text });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') send.click();
  });
  // The feed grows downwards, so prepending put the prompt above the message
  // that triggered it, often off-screen. Append where the conversation actually
  // is, then scroll just enough to make it visible.
  feed.appendChild(box);
  box.scrollIntoView({ block: 'nearest' });
  toast('Gleam 有一个问题需要你回答', 'info');
}

function retireQuestion(id, note) {
  if (!id) return;
  document.querySelectorAll('[data-question-id]').forEach((box) => {
    if (box.dataset.questionId !== id) return;
    box.classList.remove('approval-card');
    box.removeAttribute('data-question-id');
    box.replaceChildren(el('div', 'approval-resolved', note || '该问题已结束'));
  });
}

// View switches and feed clears wipe the question card while the server still
// waits for an answer. Same source of truth as approvals: GET /api/questions --
// retire the dead ones, redraw the live ones (renderQuestion is idempotent).
async function refreshQuestions() {
  try {
    const { questions } = await api('GET', '/api/questions');
    const list = questions || [];
    const alive = new Set(list.map((q) => q.id));
    document.querySelectorAll('[data-question-id]').forEach((box) => {
      if (alive.has(box.dataset.questionId)) return;
      box.classList.remove('approval-card');
      box.removeAttribute('data-question-id');
      box.replaceChildren(el('div', 'approval-resolved', '该问题已结束'));
    });
    for (const q of list) renderQuestion(q);
  } catch {}
}

const todoCards = new Map();
function renderTodos(d) {
  if (!d || !d.task_id) return;
  // Once settled the list is archived in the task record; a late snapshot must
  // not sprout a fresh card.
  if (isTaskFinished(d.task_id)) return;
  const feed = $('#goal-feed');
  if (!feed) return;
  let box = todoCards.get(d.task_id);
  if (!box || !box.isConnected) {
    box = el('div', 'approval-card todo-card');
    box.dataset.todoTask = d.task_id;
    feed.prepend(box);
    todoCards.set(d.task_id, box);
  }
  const items = Array.isArray(d.items) ? d.items : [];
  box.innerHTML = `<div class="approval-head">${ICONS.check}<span class="approval-title">任务清单</span><span class="badge">${items.length}</span></div>`;
  const list = el('ul', 'approval-list');
  items.forEach((it) => {
    const status = String(it.status || '');
    const mark = /done|complete|success/i.test(status)
      ? '✓ '
      : /progress|doing|active/i.test(status)
        ? '→ '
        : '· ';
    list.appendChild(el('li', null, mark + String(it.text || '')));
  });
  box.appendChild(list);
}

// Refetch the approval list to refresh the rail's pending section and badges.
async function refreshApprovals() {
  try {
    const { approvals } = await api('GET', '/api/approvals');
    LiveRail.approvals(approvals);
  } catch {
    // On failure keep the rail's last known state; no error toast.
  }
}

const RECONCILE_LABELS = {
  matched: '匹配',
  amount_mismatch: '金额差异',
  date_mismatch: '日期差异',
  only_in_left: '仅左侧',
  only_in_right: '仅右侧',
  duplicate_id: '重复交易号',
};

function reconcileAmount(totals, key) {
  if (totals && typeof totals[key + '_amount'] === 'string') {
    return totals[key + '_amount'];
  }
  const cents = totals && totals[key + '_cents'];
  return Number.isSafeInteger(cents)
    ? (cents / 100).toFixed(2)
    : '精度不可安全展示';
}

// 最小 RFC4180 解析：仅处理引号转义、逗号分隔、\r\n，不是完整方言兼容。
// 用途是把对账工具已经给出的真实行号映射回原始文件内容做展示核对，
// 不是重新计算对账结果——结果仍以后端 finance.reconcile_csv 的输出为准。
// 已知局限：文件中出现完全空行时，本解析会把它算成一行空字段，
// 和后端 encoding/csv 的处理可能不完全一致；偏差只影响展示定位，
// 不会影响已经由工具算好的差异结论。
function parseCsvRows(content) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\r') {
      // skip, 等待配对的 \n
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// 溯源弹窗：点击差异行上的"左侧/右侧第 X 行"时，用 file.read 工具实时读取
// 原始 CSV 并展示目标行上下文——不是让模型复述内容，是真的去读磁盘文件。
async function openSourcePreview(path, rowNumber, sideLabel) {
  if (!path || !rowNumber) return;
  let loadingEl;
  const dialog = Modal.open(
    `溯源 · ${esc(sideLabel || '')}第 ${rowNumber} 行`,
    (box) => {
      loadingEl = el('p', 'modal-text', '正在读取原始文件…');
      box.appendChild(loadingEl);
    },
    () => {},
  );
  const renderInto = (node) => {
    if (!dialog.isCurrent() || !loadingEl.isConnected) return;
    loadingEl.replaceWith(node);
  };
  try {
    const res = await api('POST', '/api/tools/call', {
      name: 'file.read',
      args: { path },
    });
    const content = res.output && res.output.content;
    if (typeof content !== 'string' || !content) {
      renderInto(el('p', 'modal-text', '原始文件内容为空。'));
      return;
    }
    const rows = parseCsvRows(content);
    const targetIdx = rowNumber - 1;
    if (targetIdx < 0 || targetIdx >= rows.length) {
      renderInto(
        el(
          'p',
          'modal-text',
          '行号超出当前文件范围（文件可能已被修改），不做猜测定位。',
        ),
      );
      return;
    }
    const header = rows[0] || [];
    const wrap = el('div', 'source-preview');
    wrap.appendChild(el('p', 'source-preview-path', path));
    const table = el('table', 'reconcile-table source-preview-table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    headRow.appendChild(document.createElement('th'));
    header.forEach((h) => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    const CONTEXT = 2;
    const startIdx = Math.max(1, targetIdx - CONTEXT);
    const endIdx = Math.min(rows.length - 1, targetIdx + CONTEXT);
    for (let i = startIdx; i <= endIdx; i++) {
      const tr = document.createElement('tr');
      if (i === targetIdx) tr.className = 'source-preview-row--target';
      const lineTd = document.createElement('td');
      lineTd.className = 'source-preview-lineno';
      lineTd.textContent = String(i + 1);
      tr.appendChild(lineTd);
      header.forEach((_, colIdx) => {
        const td = document.createElement('td');
        td.textContent = (rows[i] && rows[i][colIdx]) ?? '';
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    wrap.appendChild(
      el(
        'p',
        'source-preview-hint',
        `仅展示目标行上下 ${CONTEXT} 行，内容来自工具实时读取磁盘文件。`,
      ),
    );
    renderInto(wrap);
  } catch (err) {
    renderInto(
      el(
        'p',
        'modal-text',
        '无法读取原始文件：' + (err && err.message ? err.message : String(err)),
      ),
    );
  }
}

// 某一次对账步骤的审计留痕：按 step_id 精确匹配 Gate 记录的 request_id，
// 不是把"这个工具"的所有历史记录都扔给用户去自己辨认是不是这一次。
async function openReconcileAudit(stepID) {
  let bodyEl;
  Modal.open(
    '审计留痕 · 本次对账',
    (box) => {
      bodyEl = el('div');
      bodyEl.appendChild(el('p', 'modal-text', '正在读取…'));
      box.appendChild(bodyEl);
    },
    () => {},
  );
  try {
    const data = await api('GET', '/api/security/audit?limit=200');
    const all = Array.isArray(data.entries) ? data.entries : [];
    const mine = all.filter((e) => e.request_id === stepID);
    bodyEl.replaceChildren();
    if (!mine.length) {
      bodyEl.appendChild(
        el(
          'p',
          'modal-text',
          '最近 200 条留痕里没有找到这一次的记录——可能已被滚动淘汰，不代表没有发生过审批。',
        ),
      );
      return;
    }
    bodyEl.innerHTML = auditEntriesHTML(mine);
  } catch (err) {
    bodyEl.replaceChildren(
      el(
        'p',
        'modal-text',
        '读取失败：' + (err && err.message ? err.message : String(err)),
      ),
    );
  }
}

function renderReconciliation(t, result) {
  const slot = t.slots && t.slots.reconcile;
  if (!slot) return;
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const step = [...steps]
    .reverse()
    .find(
      (s) => s.tool === 'finance.reconcile_csv' && s.status === 'succeeded',
    );
  const data = step && step.output;
  if (!data && result.role !== 'finance_reconciler') {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  slot.hidden = false;
  slot.replaceChildren();
  const panel = el('section', 'reconcile-panel');
  panel.setAttribute('aria-label', '财税对账结果');
  const head = el('div', 'reconcile-head');
  const headMain = el('div', 'reconcile-head-main');
  headMain.appendChild(el('div', 'reconcile-title', '对账结果'));
  headMain.appendChild(el('span', 'reconcile-verified', '工具实测'));
  head.appendChild(headMain);
  // 审计留痕入口：精确对应这一次 finance.reconcile_csv 的审批记录（按 step_id
  // 精确匹配，不是按工具名模糊归堆、也不是按时间段去猜）。
  if (step && step.step_id) {
    const auditBtn = el(
      'button',
      'btn btn-secondary btn-sm reconcile-audit-btn',
      '审计留痕',
    );
    auditBtn.type = 'button';
    auditBtn.addEventListener('click', () => openReconcileAudit(step.step_id));
    head.appendChild(auditBtn);
  }
  panel.appendChild(head);
  if (!data || !data.counts || !data.totals) {
    panel.appendChild(
      el(
        'p',
        'reconcile-empty',
        result.status === 'failed'
          ? '本次未生成对账结果；修正输入或权限后重试。'
          : '本次没有可核验的对账工具结果，不能把模型描述当作对账统计。',
      ),
    );
    slot.appendChild(panel);
    return;
  }

  const stats = el('div', 'reconcile-stats');
  Object.entries(RECONCILE_LABELS).forEach(([key, label]) => {
    const item = el('div', 'reconcile-stat');
    item.appendChild(el('strong', null, String(data.counts[key] ?? 0)));
    item.appendChild(el('span', null, label));
    stats.appendChild(item);
  });
  panel.appendChild(stats);

  const totals = el('div', 'reconcile-totals');
  [
    ['左侧合计', reconcileAmount(data.totals, 'left')],
    ['右侧合计', reconcileAmount(data.totals, 'right')],
    [
      '差额' +
        (data.totals.difference_formula === 'right - left'
          ? '（右 − 左）'
          : ''),
      reconcileAmount(data.totals, 'difference'),
    ],
  ].forEach(([label, value]) => {
    const item = el('div');
    item.appendChild(el('span', null, label));
    item.appendChild(el('strong', null, value));
    totals.appendChild(item);
  });
  panel.appendChild(totals);
  panel.appendChild(
    el(
      'p',
      'reconcile-unit',
      '金额沿用 CSV 原始单位，精确到分；币种请人工确认。',
    ),
  );

  const source = el('details', 'reconcile-details');
  source.appendChild(el('summary', null, '输入溯源'));
  ['left', 'right'].forEach((side) => {
    const info = data.inputs && data.inputs[side];
    if (!info) return;
    const line = el('div', 'reconcile-source');
    line.appendChild(el('span', null, side === 'left' ? '左侧' : '右侧'));
    line.appendChild(el('code', null, String(info.path || '')));
    line.appendChild(
      el(
        'small',
        null,
        `${info.rows ?? 0} 行 · SHA-256 ${info.sha256 || '缺失'}`,
      ),
    );
    source.appendChild(line);
  });
  panel.appendChild(source);

  // 差异明细清单：三色分级，逐项可追溯到左右两侧的行号，
  // 不做"自动配平"或取平均值——只把差异列清楚，方向交给人判断。
  const diffs = Array.isArray(data.differences_preview)
    ? data.differences_preview
    : [];
  if (diffs.length) {
    const list = el('div', 'reconcile-diff-list');
    const listHead = el('div', 'reconcile-diff-head');
    listHead.appendChild(
      el(
        'span',
        'reconcile-diff-title',
        `差异明细（${diffs.length}${data.preview_truncated ? '，已截断预览' : ''}）`,
      ),
    );
    list.appendChild(listHead);

    const LEVEL_BY_STATUS = {
      matched: 'ok',
      amount_mismatch: 'red',
      date_mismatch: 'warn',
      only_in_left: 'red',
      only_in_right: 'red',
      duplicate_id: 'red',
    };
    const SHOWN_LIMIT = 20;
    let expanded = false;

    const more = el('button', 'reconcile-diff-more');
    more.type = 'button';

    function renderRows() {
      list.querySelectorAll('.reconcile-diff-row').forEach((n) => n.remove());
      const shown = expanded ? diffs : diffs.slice(0, SHOWN_LIMIT);
      shown.forEach((d) => {
        const level = LEVEL_BY_STATUS[d.status] || 'warn';
        const row = el('div', 'reconcile-diff-row');
        row.dataset.level = level;
        row.appendChild(el('span', 'reconcile-diff-dot'));
        const body = el('div', 'reconcile-diff-body');
        const idLine = el('div');
        idLine.appendChild(
          el('span', 'reconcile-diff-id', d.transaction_id || ''),
        );
        idLine.appendChild(
          el(
            'span',
            'reconcile-diff-status',
            RECONCILE_LABELS[d.status] || d.status,
          ),
        );
        body.appendChild(idLine);
        const detail = el('div', 'reconcile-diff-detail');
        let hasDetail = false;
        const sep = () => {
          if (hasDetail) detail.appendChild(document.createTextNode(' · '));
          hasDetail = true;
        };
        // 行号可点击溯源到原始文件，不是普通文字——没有来源的标记只是猜测。
        if (d.left_row) {
          sep();
          const link = el(
            'span',
            'reconcile-src-link',
            `左侧第 ${d.left_row} 行`,
          );
          link.addEventListener('click', () =>
            openSourcePreview(data.inputs.left.path, d.left_row, '左侧·'),
          );
          detail.appendChild(link);
        }
        if (d.right_row) {
          sep();
          const link = el(
            'span',
            'reconcile-src-link',
            `右侧第 ${d.right_row} 行`,
          );
          link.addEventListener('click', () =>
            openSourcePreview(data.inputs.right.path, d.right_row, '右侧·'),
          );
          detail.appendChild(link);
        }
        if (d.left_amount || d.right_amount) {
          sep();
          detail.appendChild(
            document.createTextNode(
              `${d.left_amount || '—'} → ${d.right_amount || '—'}`,
            ),
          );
        }
        if (hasDetail) body.appendChild(detail);
        row.appendChild(body);
        list.insertBefore(row, more);
      });
    }

    more.textContent = expanded
      ? '收起'
      : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
    more.hidden = diffs.length <= SHOWN_LIMIT;
    more.addEventListener('click', () => {
      expanded = !expanded;
      more.textContent = expanded
        ? '收起'
        : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
      renderRows();
    });
    list.appendChild(more);
    renderRows();

    const redCount = diffs.filter(
      (d) => (LEVEL_BY_STATUS[d.status] || 'warn') === 'red',
    ).length;
    if (redCount > 0) {
      const note = el('div', 'reconcile-diff-note');
      note.appendChild(el('span', null, '⚠'));
      const text = el('span');
      text.innerHTML = `<strong>${redCount} 项差异需要人工判断方向</strong>，系统不会自动配平或取平均值掩盖差异。`;
      note.appendChild(text);
      list.appendChild(note);
    }
    panel.appendChild(list);
  }

  const outputs = el('div', 'reconcile-outputs');
  outputs.appendChild(el('span', null, '产出文件'));
  if (data.outputs && data.outputs.csv_path) {
    const csv = el('code', null, String(data.outputs.csv_path));
    csv.title = '完整差异 CSV';
    outputs.appendChild(csv);
  }
  if (data.outputs && data.outputs.json_path) {
    const json = el('code', null, String(data.outputs.json_path));
    json.title = '可追溯统计 JSON';
    outputs.appendChild(json);
  }
  panel.appendChild(outputs);

  const differences = Array.isArray(data.differences_preview)
    ? data.differences_preview
    : [];
  panel.appendChild(el('h3', 'reconcile-subtitle', '差异明细'));
  if (!differences.length) {
    panel.appendChild(el('p', 'reconcile-empty', '没有差异记录。'));
  } else {
    const table = el('table', 'reconcile-table');
    const thead = document.createElement('thead');
    const header = document.createElement('tr');
    ['交易号', '分类', '左侧', '右侧'].forEach((label) => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      header.appendChild(th);
    });
    thead.appendChild(header);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    differences.forEach((diff) => {
      const row = document.createElement('tr');
      const idTd = document.createElement('td');
      idTd.textContent = String(diff.transaction_id || '');
      row.appendChild(idTd);
      const statusTd = document.createElement('td');
      statusTd.textContent =
        RECONCILE_LABELS[diff.status] || String(diff.status || '未知');
      statusTd.dataset.status = String(diff.status || '');
      row.appendChild(statusTd);
      // 行号做成可点击溯源，而不是纯文字——点开就是真实文件内容，不是复述。
      const sideTd = (rowNum, amount, date, path, label) => {
        const td = document.createElement('td');
        if (!rowNum) {
          td.textContent = '—';
          return td;
        }
        td.appendChild(
          document.createTextNode(`${amount || '—'} · ${date || '—'} · `),
        );
        const link = el('span', 'reconcile-src-link', `第 ${rowNum} 行`);
        link.addEventListener('click', () =>
          openSourcePreview(path, rowNum, label),
        );
        td.appendChild(link);
        return td;
      };
      row.appendChild(
        sideTd(
          diff.left_row,
          diff.left_amount,
          diff.left_date,
          data.inputs.left.path,
          '左侧·',
        ),
      );
      row.appendChild(
        sideTd(
          diff.right_row,
          diff.right_amount,
          diff.right_date,
          data.inputs.right.path,
          '右侧·',
        ),
      );
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    panel.appendChild(table);
  }
  if (data.preview_truncated) {
    panel.appendChild(
      el(
        'p',
        'reconcile-truncated',
        '预览仅展示前 200 条；完整差异以上方 CSV 为准。',
      ),
    );
  }
  slot.appendChild(panel);
}

const LEGAL_LABELS = {
  matched_identical: '双边一致',
  matched_differs: '文字不同',
  missing_in_incoming: '来文缺失',
  added_in_incoming: '来文新增',
  duplicate_in_incoming: '来文重复编号',
  duplicate_in_playbook: '标准条款重复编号',
};
// 三色映射对应升级路径，不是装饰：
// 绿=双边逐字一致，不需要人看；黄=来文新增条款，需要留意但不是必须拦截；
// 红=标准条款缺失/文字被改/编号重复，必须有人判断，不自动下结论。
const LEGAL_LEVEL_BY_STATUS = {
  matched_identical: 'ok',
  added_in_incoming: 'warn',
  matched_differs: 'red',
  missing_in_incoming: 'red',
  duplicate_in_incoming: 'red',
  duplicate_in_playbook: 'red',
};

// 升级路由链：三级固定顺序（自动批准→法务复核→合伙人审批），只高亮后端
// 真实算出的那一档，不是前端自己猜一个风险分数出来摆设。
const ESCALATION_CHAIN = [
  { level: 'auto_approve', label: '自动批准' },
  { level: 'self_review', label: '法务复核' },
  { level: 'escalate_partner', label: '合伙人审批' },
];
function buildEscalationChain(level, note) {
  const wrap = el('div', 'escalation-chain');
  const row = el('div', 'escalation-chain-row');
  ESCALATION_CHAIN.forEach((step, i) => {
    const node = el('span', 'escalation-step', step.label);
    if (step.level === level) node.classList.add('escalation-step--current');
    row.appendChild(node);
    if (i < ESCALATION_CHAIN.length - 1) {
      row.appendChild(el('span', 'escalation-arrow', '→'));
    }
  });
  wrap.appendChild(row);
  if (note) {
    wrap.appendChild(el('p', 'escalation-note', note));
  }
  if (!level) {
    wrap.hidden = true;
  }
  return wrap;
}

function renderLegalReview(t, result) {
  const slot = t.slots && t.slots.legal;
  if (!slot) return;
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const step = [...steps]
    .reverse()
    .find(
      (s) => s.tool === 'legal.review_contract' && s.status === 'succeeded',
    );
  const data = step && step.output;
  if (!data && result.role !== 'legal_contract_reviewer') {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  slot.hidden = false;
  slot.replaceChildren();
  const panel = el('section', 'reconcile-panel');
  panel.setAttribute('aria-label', '合同审查结果');
  const head = el('div', 'reconcile-head');
  const headMain = el('div', 'reconcile-head-main');
  headMain.appendChild(el('div', 'reconcile-title', '条款核对结果'));
  headMain.appendChild(el('span', 'reconcile-verified', '工具实测'));
  head.appendChild(headMain);
  if (step && step.step_id) {
    const auditBtn = el(
      'button',
      'btn btn-secondary btn-sm reconcile-audit-btn',
      '审计留痕',
    );
    auditBtn.type = 'button';
    auditBtn.addEventListener('click', () => openReconcileAudit(step.step_id));
    head.appendChild(auditBtn);
  }
  panel.appendChild(head);
  if (!data || !data.counts) {
    panel.appendChild(
      el(
        'p',
        'reconcile-empty',
        result.status === 'failed'
          ? '本次未生成条款核对结果；修正输入或权限后重试。'
          : '本次没有可核验的条款核对工具结果，不能把模型描述当作审查完成。',
      ),
    );
    slot.appendChild(panel);
    return;
  }
  if (data.matching_note) {
    panel.appendChild(el('p', 'reconcile-empty', data.matching_note));
  }

  const stats = el('div', 'reconcile-stats');
  Object.entries(LEGAL_LABELS).forEach(([key, label]) => {
    const item = el('div', 'reconcile-stat');
    item.appendChild(el('strong', null, String(data.counts[key] ?? 0)));
    item.appendChild(el('span', null, label));
    stats.appendChild(item);
  });
  panel.appendChild(stats);

  panel.appendChild(
    buildEscalationChain(data.escalation_level, data.escalation_note),
  );

  const diffs = Array.isArray(data.differences_preview)
    ? data.differences_preview
    : [];
  if (diffs.length) {
    const list = el('div', 'reconcile-diff-list');
    const listHead = el('div', 'reconcile-diff-head');
    listHead.appendChild(
      el(
        'span',
        'reconcile-diff-title',
        `差异明细（${diffs.length}${data.preview_truncated ? '，已截断预览' : ''}）`,
      ),
    );
    list.appendChild(listHead);

    const SHOWN_LIMIT = 20;
    let expanded = false;
    const more = el('button', 'reconcile-diff-more');
    more.type = 'button';

    function renderRows() {
      list.querySelectorAll('.reconcile-diff-row').forEach((n) => n.remove());
      const shown = expanded ? diffs : diffs.slice(0, SHOWN_LIMIT);
      shown.forEach((d) => {
        const level = LEGAL_LEVEL_BY_STATUS[d.status] || 'warn';
        const row = el('div', 'reconcile-diff-row');
        row.dataset.level = level;
        row.appendChild(el('span', 'reconcile-diff-dot'));
        const body = el('div', 'reconcile-diff-body');
        const idLine = el('div');
        idLine.appendChild(el('span', 'reconcile-diff-id', d.number || ''));
        idLine.appendChild(
          el(
            'span',
            'reconcile-diff-status',
            LEGAL_LABELS[d.status] || d.status,
          ),
        );
        body.appendChild(idLine);
        const parts = [];
        if (d.incoming_title) parts.push(`来文：${d.incoming_title}`);
        if (d.playbook_title) parts.push(`标准：${d.playbook_title}`);
        if (parts.length)
          body.appendChild(
            el('div', 'reconcile-diff-detail', parts.join(' · ')),
          );
        row.appendChild(body);
        list.insertBefore(row, more);
      });
    }

    more.textContent = expanded
      ? '收起'
      : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
    more.hidden = diffs.length <= SHOWN_LIMIT;
    more.addEventListener('click', () => {
      expanded = !expanded;
      more.textContent = expanded
        ? '收起'
        : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
      renderRows();
    });
    list.appendChild(more);
    renderRows();

    const redCount = diffs.filter(
      (d) => (LEGAL_LEVEL_BY_STATUS[d.status] || 'warn') === 'red',
    ).length;
    if (redCount > 0) {
      const note = el('div', 'reconcile-diff-note');
      note.appendChild(el('span', null, '⚠'));
      const text = el('span');
      text.innerHTML = `<strong>${redCount} 项差异需要人工判断</strong>，本工具不判断条款文字差异的法律含义。`;
      note.appendChild(text);
      list.appendChild(note);
    }
    panel.appendChild(list);
  } else {
    panel.appendChild(
      el('p', 'reconcile-empty', '没有差异记录：双边条款逐字一致。'),
    );
  }

  const outputs = el('div', 'reconcile-outputs');
  outputs.appendChild(el('span', null, '产出文件'));
  if (data.outputs && data.outputs.csv_path) {
    const csv = el('code', null, String(data.outputs.csv_path));
    csv.title = '完整差异 CSV';
    outputs.appendChild(csv);
  }
  if (data.outputs && data.outputs.json_path) {
    const json = el('code', null, String(data.outputs.json_path));
    json.title = '可追溯统计 JSON';
    outputs.appendChild(json);
  }
  panel.appendChild(outputs);
  if (data.preview_truncated) {
    panel.appendChild(
      el(
        'p',
        'reconcile-truncated',
        '预览仅展示前 200 条；完整差异以上方 CSV 为准。',
      ),
    );
  }
  slot.appendChild(panel);
}

const CROSSCHECK_LABELS = {
  matched: '勾稽平',
  mismatch: '勾稽不平',
  only_in_parent: '仅母公司',
  only_in_subsidiary: '仅子公司',
  duplicate_in_parent: '母公司重复编号',
  duplicate_in_subsidiary: '子公司重复编号',
};
// 三色映射：绿=双边之和为零；黄不适用于本垂类——勾稽场景没有"轻微留意"
// 这一档，只有平/不平的二元事实，所以除"勾稽平"外全部归红，强制人工复核，
// 不做自动配平、不取平均值掩盖差异（呼应设计规范 §3.4 的硬性规定）。
const CROSSCHECK_LEVEL_BY_STATUS = {
  matched: 'ok',
  mismatch: 'red',
  only_in_parent: 'red',
  only_in_subsidiary: 'red',
  duplicate_in_parent: 'red',
  duplicate_in_subsidiary: 'red',
};

function renderCrossCheck(t, result) {
  const slot = t.slots && t.slots.crosscheck;
  if (!slot) return;
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const step = [...steps]
    .reverse()
    .find(
      (s) =>
        s.tool === 'accounting.cross_ledger_check' && s.status === 'succeeded',
    );
  const data = step && step.output;
  if (!data && result.role !== 'group_ledger_auditor') {
    slot.hidden = true;
    slot.replaceChildren();
    return;
  }
  slot.hidden = false;
  slot.replaceChildren();
  const panel = el('section', 'reconcile-panel');
  panel.setAttribute('aria-label', '跨账套勾稽结果');
  const head = el('div', 'reconcile-head');
  const headMain = el('div', 'reconcile-head-main');
  headMain.appendChild(el('div', 'reconcile-title', '跨账套勾稽结果'));
  headMain.appendChild(el('span', 'reconcile-verified', '工具实测'));
  head.appendChild(headMain);
  if (step && step.step_id) {
    const auditBtn = el(
      'button',
      'btn btn-secondary btn-sm reconcile-audit-btn',
      '审计留痕',
    );
    auditBtn.type = 'button';
    auditBtn.addEventListener('click', () => openReconcileAudit(step.step_id));
    head.appendChild(auditBtn);
  }
  panel.appendChild(head);
  if (!data || !data.counts) {
    panel.appendChild(
      el(
        'p',
        'reconcile-empty',
        result.status === 'failed'
          ? '本次未生成勾稽结果；修正输入或权限后重试。'
          : '本次没有可核验的勾稽工具结果，不能把模型描述当作核对完成。',
      ),
    );
    slot.appendChild(panel);
    return;
  }
  if (data.matching_note) {
    panel.appendChild(el('p', 'reconcile-empty', data.matching_note));
  }

  const stats = el('div', 'reconcile-stats');
  Object.entries(CROSSCHECK_LABELS).forEach(([key, label]) => {
    const item = el('div', 'reconcile-stat');
    item.appendChild(el('strong', null, String(data.counts[key] ?? 0)));
    item.appendChild(el('span', null, label));
    stats.appendChild(item);
  });
  panel.appendChild(stats);

  const diffs = Array.isArray(data.differences_preview)
    ? data.differences_preview
    : [];
  if (diffs.length) {
    const list = el('div', 'reconcile-diff-list');
    const listHead = el('div', 'reconcile-diff-head');
    listHead.appendChild(
      el(
        'span',
        'reconcile-diff-title',
        `差异明细（${diffs.length}${data.preview_truncated ? '，已截断预览' : ''}）`,
      ),
    );
    list.appendChild(listHead);

    const SHOWN_LIMIT = 20;
    let expanded = false;
    const more = el('button', 'reconcile-diff-more');
    more.type = 'button';

    function renderRows() {
      list.querySelectorAll('.reconcile-diff-row').forEach((n) => n.remove());
      const shown = expanded ? diffs : diffs.slice(0, SHOWN_LIMIT);
      shown.forEach((d) => {
        const level = CROSSCHECK_LEVEL_BY_STATUS[d.status] || 'red';
        const row = el('div', 'reconcile-diff-row');
        row.dataset.level = level;
        row.appendChild(el('span', 'reconcile-diff-dot'));
        const body = el('div', 'reconcile-diff-body');
        const idLine = el('div');
        idLine.appendChild(
          el('span', 'reconcile-diff-id', d.counterparty_ref || ''),
        );
        idLine.appendChild(
          el(
            'span',
            'reconcile-diff-status',
            CROSSCHECK_LABELS[d.status] || d.status,
          ),
        );
        body.appendChild(idLine);
        const parts = [];
        if (d.parent_amount) parts.push(`母公司：${d.parent_amount}`);
        if (d.subsidiary_amount) parts.push(`子公司：${d.subsidiary_amount}`);
        if (d.net_amount) parts.push(`勾稽净额：${d.net_amount}`);
        if (parts.length)
          body.appendChild(
            el('div', 'reconcile-diff-detail', parts.join(' · ')),
          );
        row.appendChild(body);
        list.insertBefore(row, more);
      });
    }

    more.textContent = expanded
      ? '收起'
      : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
    more.hidden = diffs.length <= SHOWN_LIMIT;
    more.addEventListener('click', () => {
      expanded = !expanded;
      more.textContent = expanded
        ? '收起'
        : `还有 ${Math.max(diffs.length - SHOWN_LIMIT, 0)} 条，点击展开`;
      renderRows();
    });
    list.appendChild(more);
    renderRows();

    const redCount = diffs.filter(
      (d) => (CROSSCHECK_LEVEL_BY_STATUS[d.status] || 'red') === 'red',
    ).length;
    if (redCount > 0) {
      const note = el('div', 'reconcile-diff-note');
      note.appendChild(el('span', null, '⚠'));
      const text = el('span');
      text.innerHTML = `<strong>${redCount} 项勾稽不平需要人工判断</strong>，系统不会自动配平或取平均值掩盖差异。`;
      note.appendChild(text);
      list.appendChild(note);
    }
    panel.appendChild(list);
  } else {
    panel.appendChild(
      el('p', 'reconcile-empty', '没有差异记录：双边往来科目勾稽全部平账。'),
    );
  }

  const outputs = el('div', 'reconcile-outputs');
  outputs.appendChild(el('span', null, '产出文件'));
  if (data.outputs && data.outputs.csv_path) {
    const csv = el('code', null, String(data.outputs.csv_path));
    csv.title = '完整差异 CSV';
    outputs.appendChild(csv);
  }
  if (data.outputs && data.outputs.json_path) {
    const json = el('code', null, String(data.outputs.json_path));
    json.title = '可追溯统计 JSON';
    outputs.appendChild(json);
  }
  panel.appendChild(outputs);
  if (data.preview_truncated) {
    panel.appendChild(
      el(
        'p',
        'reconcile-truncated',
        '预览仅展示前 200 条；完整差异以上方 CSV 为准。',
      ),
    );
  }
  slot.appendChild(panel);
}

function applyResult(taskID, result) {
  markTaskFinished(taskID, result && result.status);
  // The list is a running-progress artifact: drop it once the task settles, or
  // every run piles another card onto the top of the feed.
  const todoBox = todoCards.get(taskID);
  if (todoBox) {
    todoBox.remove();
    todoCards.delete(taskID);
  }
  const t = tasks.get(taskID);
  if (!t) return;
  if (t.slots.process) t.slots.process.open = false;
  t.info.status = result.status;
  t.info.result = result;
  if (result.role_name) {
    t.info.role = result.role;
    t.info.role_name = result.role_name;
    const meta = t.card.querySelector('.goal-meta');
    let roleBadge = meta && meta.querySelector('[data-role="role"]');
    if (meta && !roleBadge) {
      roleBadge = el('span', 'badge badge--role');
      roleBadge.dataset.role = 'role';
      meta.insertBefore(roleBadge, meta.querySelector('.badge--mode'));
    }
    if (roleBadge) roleBadge.textContent = result.role_name;
  }
  // 任务定格了，卡片上还没裁决的审批就地失效：留着两个按钮等于邀请用户去点一个
  // 已经不存在的决定（在另一个窗口批掉、或超时被自动拒绝，都会走到这一步）。
  t.card.querySelectorAll('.approval-card').forEach((box) => {
    box.classList.remove('approval-card');
    box.removeAttribute('data-approval-id');
    box.replaceChildren(
      el('div', 'approval-resolved', '本轮已结束，未等到你的决定'),
    );
  });
  const badge = t.card.querySelector('.goal-meta .badge');
  if (badge) badge.outerHTML = statusBadge(result.status);
  const ringSlot = t.card.querySelector('[data-role="ring"]');
  if (
    ringSlot &&
    (result.status === 'success' ||
      result.status === 'partial' ||
      result.status === 'failed')
  ) {
    ringSlot.innerHTML = scoreRing(result.score);
    // "刚完成"的瞬时反馈：成功环绿 6 秒后退回中性。success 绿只在这一刻
    // 和 LiveRail 步骤里出现，不做列表常驻——已完成是背景，不是新闻。
    if (result.status === 'success') {
      const ring = ringSlot.firstElementChild;
      if (ring) {
        ring.classList.add('score-ring--just');
        setTimeout(() => ring.classList.remove('score-ring--just'), 6000);
      }
    }
  }
  // 定型后运行读数交棒给用时统计：两个都在等于同一个信息说两遍
  const elapsed = t.card.querySelector('[data-role="elapsed"]');
  if (elapsed) elapsed.remove();
  // 模型来源（tier 4，最弱一级）：来自任务自带的 ConfigSnapshot，不是猜的。
  // 运行中的任务没有快照，只有定格后才有——没有就不渲染，不留空格。
  const snap = result.config_snapshot;
  if (snap && snap.model) {
    const meta = t.card.querySelector('.goal-meta');
    let modelStat = meta && meta.querySelector('[data-role="model"]');
    if (meta && !modelStat) {
      modelStat = el('span', 'stat');
      modelStat.dataset.role = 'model';
      meta.appendChild(modelStat);
    }
    if (modelStat) modelStat.textContent = snap.model;
  }
  // 失败原因必须可见（此前 error 只存在于数据里，用户看不到）。
  // 分级：一行白话摘要 + 可展开的原文技术详情。原文一字不删——
  // HTTP 401 那段完整收在 <pre> 里，展开就能照着排查。
  const errSlot = t.card.querySelector('[data-role="error"]');
  if (errSlot) {
    if (result.error) {
      // 横幅已经给了失败摘要与动作，卡片只留一行记录：状态标签在 meta 行，
      // 这里不再重复"失败原因"标题，部分完成才需要"未达标说明"把语义补回来。
      const label =
        result.status === 'partial'
          ? '<span class="fail-note-label">未达标说明</span>'
          : '';
      errSlot.innerHTML = `<div class="fail-note">${ICONS.alert}<div class="fail-note-body"><p class="fail-note-text">${label}${esc(failSummary(result.error))}</p>${failNextHTML(result)}<details class="fail-detail"><summary>技术详情</summary><pre class="fail-raw">${esc(result.error)}</pre></details></div></div>`;
      errSlot.hidden = false;
    } else {
      errSlot.hidden = true;
    }
  }
  // 用时统计（开始/结束时间齐全且已结束时显示）
  if (result.started_at && result.finished_at) {
    const dur =
      (new Date(result.finished_at) - new Date(result.started_at)) / 1000;
    if (Number.isFinite(dur) && dur >= 0) {
      const label =
        dur >= 90
          ? `用时 ${Math.round(dur / 60)} 分钟`
          : `用时 ${dur.toFixed(1)} 秒`;
      const meta = t.card.querySelector('.goal-meta');
      let stat = meta.querySelector('[data-role="duration"]');
      if (!stat) {
        stat = el('span', 'stat');
        stat.dataset.role = 'duration';
        meta.appendChild(stat);
      }
      stat.textContent = label;
    }
  }
  // 消耗统计：这次任务花了多少（模型调用 + token + 工具执行）
  const u = result.usage;
  if (u && (u.llm_calls || u.tool_calls)) {
    const meta2 = t.card.querySelector('.goal-meta');
    let stat = meta2 && meta2.querySelector('[data-role="usage"]');
    if (meta2 && !stat) {
      stat = el('span', 'stat');
      stat.dataset.role = 'usage';
      meta2.appendChild(stat);
    }
    if (stat) {
      const tokens = (u.prompt_tokens || 0) + (u.completion_tokens || 0);
      const approx = (u.estimated_calls || 0) > 0 ? '≈' : '';
      const tools = u.tool_calls ? ` · ${u.tool_calls} 次工具` : '';
      stat.textContent = `${approx}${formatTokens(tokens)} tokens · ${u.llm_calls} 次调用${tools}`;
      // 缓存命中率：输入里有多少是复用服务端前缀缓存的（命中部分按折扣计价）。
      // 它反映提示词布局是否缓存友好；厂商不返回该字段时保持沉默，不假装是 0%。
      const cached = u.cached_tokens || 0;
      const rate =
        u.prompt_tokens > 0 && cached > 0
          ? `；缓存命中 ${Math.round((cached / u.prompt_tokens) * 100)}%（${formatTokens(cached)} tokens）`
          : '';
      stat.title =
        `输入 ${u.prompt_tokens} / 输出 ${u.completion_tokens} token` +
        (u.retries ? `；${u.retries} 次重试` : '') +
        rate +
        ((u.estimated_calls || 0) > 0
          ? '（≈ 表示部分调用未返回用量，按字数估算）'
          : '');
    }
  }
  // 任务结束：工具执行折叠块定格汇总句并收起
  settleRunSection(t);
  renderChecks(t, result);
  // 改动清单与验收清单同时定格：前者答"我的盘上被写了什么、能不能不认账"，
  // 只在「执行详情」弹层渲染会让 README 那句"任务卡上列"落空。
  renderChanges(t, result);
  renderReconciliation(t, result);
  renderLegalReview(t, result);
  renderCrossCheck(t, result);
  // 回复渲染：对话模式已流式实时输出的内容，收尾时定格为最终结果（失败则保留已流出部分），不再重播打字机
  const summaryEl = t.slots.summary;
  const text = result.summary || '';
  if (t.streamBuf != null) {
    const finalText = text || t.streamBuf;
    summaryEl.classList.remove('streaming');
    summaryEl.dataset.typed = finalText;
    summaryEl.innerHTML = renderMarkdown(finalText);
    t.streamBuf = null;
  } else if (summaryEl.dataset.typed !== text) {
    summaryEl.dataset.typed = text;
    typeInto(summaryEl, text);
  }
  const stopBtn = t.card.querySelector('[data-act="cancel"]');
  if (stopBtn) stopBtn.remove();
  refreshWorkbench();
  scrollToBottom();
}

// typeInto 打字机式渐进渲染文本（每 16ms 两个字符，视觉上像正在回复）。
function typeInto(elm, text) {
  if (!text || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    elm.innerHTML = renderMarkdown(text);
    return;
  }
  if (elm._typer) clearInterval(elm._typer);
  elm.textContent = '';
  let i = 0;
  elm._typer = setInterval(() => {
    i = Math.min(text.length, i + 2);
    elm.textContent = text.slice(0, i);
    if (i >= text.length) {
      clearInterval(elm._typer);
      elm._typer = null;
      // 打字完成后用 Markdown 渲染替换纯文本
      elm.innerHTML = renderMarkdown(text);
    }
  }, 16);
}

// 极简 Markdown 渲染器：覆盖桌面聊天输出最常见语法。
// 支持：代码块/行内代码、加粗、斜体、删除线、标题、无序/有序列表、链接、引用、水平线、表格、段落、重点标记。
// 输入文本先转义再按 Markdown 语法转 HTML，保证 XSS 安全。
function renderMarkdown(src) {
  if (!src) return '';
  // 1. 先按行切分，提取代码块（避免对代码块内容做行内转换）
  const blocks = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf = [];
  const htmlParts = [];
  const pushBlock = (html) => {
    htmlParts.push(html);
  };

  const lines = src.split(/\r?\n/);
  let i = 0;
  const listStack = []; // [{tag:'ul'|'ol'}]
  let paraBuf = [];
  let quoteBuf = [];
  let tableBuf = [];

  const flushList = () => {
    while (listStack.length) {
      const { tag } = listStack.pop();
      htmlParts.push(`</${tag}>`);
    }
  };
  const flushPara = () => {
    if (!paraBuf.length) return;
    const text = paraBuf.join(' ');
    htmlParts.push(`<p>${inlineMd(text)}</p>`);
    paraBuf = [];
  };
  const flushQuote = () => {
    if (!quoteBuf.length) return;
    htmlParts.push(
      `<blockquote>${quoteBuf.map((q) => `<p>${inlineMd(q)}</p>`).join('')}</blockquote>`,
    );
    quoteBuf = [];
  };
  const flushTable = () => {
    if (!tableBuf.length) return;
    const header = tableBuf[0];
    const aligns = tableBuf[1];
    // 不是合法表格（缺分隔行）：按普通段落输出，避免吞掉含 | 的正文
    if (tableBuf.length < 2 || !/^\|?[\s:|-]+\|?[\s:|-]*$/.test(aligns)) {
      tableBuf.forEach((row) => paraBuf.push(row));
      tableBuf = [];
      flushPara();
      return;
    }
    const cells = splitTableRow(header);
    const alignsCells = splitTableRow(aligns);
    const alignOf = (idx) => {
      const a = (alignsCells[idx] || '').trim();
      if (a.startsWith(':') && a.endsWith(':')) return 'center';
      if (a.endsWith(':')) return 'right';
      return 'left';
    };
    let t = '<table><thead><tr>';
    cells.forEach((c, idx) => {
      t += `<th style="text-align:${alignOf(idx)}">${inlineMd(c)}</th>`;
    });
    t += '</tr></thead><tbody>';
    for (let r = 2; r < tableBuf.length; r++) {
      t += '<tr>';
      splitTableRow(tableBuf[r]).forEach((c, idx) => {
        t += `<td style="text-align:${alignOf(idx)}">${inlineMd(c)}</td>`;
      });
      t += '</tr>';
    }
    t += '</tbody></table>';
    htmlParts.push(t);
    tableBuf = [];
  };

  for (; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // 代码块围栏
    if (trimmed.startsWith('```')) {
      if (inCode) {
        htmlParts.push(
          `<pre><code class="lang-${escAttr(codeLang)}">${escHtml(codeBuf.join('\n'))}</code></pre>`,
        );
        inCode = false;
        codeBuf = [];
        codeLang = '';
      } else {
        flushPara();
        flushList();
        flushQuote();
        flushTable();
        inCode = true;
        codeLang = trimmed.slice(3).trim();
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    if (!trimmed) {
      flushPara();
      flushList();
      flushQuote();
      flushTable();
      continue;
    }

    if (trimmed.includes('|') && !trimmed.startsWith('!')) {
      flushPara();
      flushList();
      flushQuote();
      tableBuf.push(trimmed);
      continue;
    } else if (tableBuf.length) {
      flushTable();
    }

    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      flushPara();
      flushList();
      flushQuote();
      const level = hMatch[1].length;
      pushBlock(`<h${level}>${inlineMd(hMatch[2])}</h${level}>`);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushPara();
      flushList();
      flushQuote();
      pushBlock('<hr>');
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushPara();
      flushList();
      flushTable();
      quoteBuf.push(trimmed.replace(/^>\s?/, ''));
      continue;
    } else if (quoteBuf.length) {
      flushQuote();
    }

    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      flushQuote();
      flushTable();
      if (!listStack.length || listStack[listStack.length - 1].tag !== 'ul') {
        flushList();
        listStack.push({ tag: 'ul' });
        htmlParts.push('<ul>');
      }
      htmlParts.push(`<li>${inlineMd(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushPara();
      flushQuote();
      flushTable();
      if (!listStack.length || listStack[listStack.length - 1].tag !== 'ol') {
        flushList();
        listStack.push({ tag: 'ol' });
        htmlParts.push('<ol>');
      }
      htmlParts.push(`<li>${inlineMd(olMatch[1])}</li>`);
      continue;
    }
    if (listStack.length && !ulMatch && !olMatch) {
      flushList();
    }

    paraBuf.push(trimmed);
  }
  flushPara();
  flushList();
  flushQuote();
  flushTable();
  if (inCode && codeBuf.length) {
    htmlParts.push(
      `<pre><code class="lang-${escAttr(codeLang)}">${escHtml(codeBuf.join('\n'))}</code></pre>`,
    );
  }
  return htmlParts.join('');
}

function splitTableRow(row) {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function inlineMd(text) {
  if (!text) return '';
  // Inline code is literal: set it aside before escaping and emphasis, so
  // `__init__` cannot be reinterpreted as bold and its content stays copyable.
  const code = [];
  let s = String(text).replace(/`([^`\n]+)`/g, (_, body) => {
    code.push(`<code>${escHtml(body)}</code>`);
    return `\u0000${code.length - 1}\u0000`;
  });
  s = escHtml(s);
  // The captures are already escaped (including & -> &amp;); escaping them a
  // second time in the attribute turned every query string & into &amp;amp;.
  s = s.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (_, alt, url, title) =>
      `<img src="${safeHref(url)}" alt="${alt}"${title ? ` title="${title}"` : ''} loading="lazy">`,
  );
  s = s.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (_, txt, url, title) =>
      `<a href="${safeHref(url)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${title}"` : ''}>${txt}</a>`,
  );
  // Bare links: http(s) addresses pasted directly by the user/model must be
  // clickable too. The alternation keeps generated <a> whole (no nested
  // anchors) and other tags intact (never touch href/src), picking up only
  // bare addresses outside tags; trailing ASCII punctuation is not part of
  // the address.
  s = s.replace(
    /(<a\b[^>]*>[\s\S]*?<\/a>)|(<[^>]+>)|(https?:\/\/[A-Za-z0-9\-._~:/?#@!$&'*+,;=%[\]]+)/g,
    (m, anchor, tag, url) => {
      if (anchor || tag) return m;
      const href = url.replace(/[.,;:!?]+$/, '');
      return `<a href="${safeHref(href)}" target="_blank" rel="noopener noreferrer">${href}</a>${url.slice(href.length)}`;
    },
  );
  // Emphasis passes must swallow whole tags first: otherwise the underscores
  // in two <a target="_blank"> pair up across tags via _..._ and cut the
  // attribute in half with <em> (the more links, the easier it blows up).
  s = s.replace(/(<[^>]+>)|\*\*([^*]+)\*\*/g, (m, tag, body) =>
    tag ? m : `<strong>${body}</strong>`,
  );
  s = s.replace(/(<[^>]+>)|__([^_]+)__/g, (m, tag, body) =>
    tag ? m : `<strong>${body}</strong>`,
  );
  s = s.replace(
    /(<[^>]+>)|(^|[^*])\*([^*\n]+)\*(?!\*)/g,
    (m, tag, pre, body) => (tag ? m : `${pre}<em>${body}</em>`),
  );
  s = s.replace(/(<[^>]+>)|(^|[^_])_([^_\n]+)_(?!_)/g, (m, tag, pre, body) =>
    tag ? m : `${pre}<em>${body}</em>`,
  );
  s = s.replace(/(<[^>]+>)|~~([^~]+)~~/g, (m, tag, body) =>
    tag ? m : `<del>${body}</del>`,
  );
  s = s.replace(/(<[^>]+>)|==([^=]+)==/g, (m, tag, body) =>
    tag ? m : `<mark>${body}</mark>`,
  );
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => code[Number(i)] || '');
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function escAttr(s) {
  return escHtml(s).replace(/`/g, '&#96;');
}

function safeHref(url) {
  const u = String(url).trim();
  if (/^(?:https?:|mailto:|#|\/)/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.\-]*:/i.test(u)) return '#';
  return u;
}

function renderSkillSuggestion(t, data) {
  const sk = data.skill;
  if (!sk) return;
  const c = el('div', 'callout callout--skill');
  const body = el('div', 'callout-body');
  body.innerHTML = `<div class="callout-title">可固化为技能「${esc(sk.name)}」</div>本次任务包含 ${(sk.steps || []).length} 个步骤，保存后可一键复用。`;
  const btn = el('button', 'btn btn-secondary btn-sm', '保存为技能');
  btn.addEventListener('click', () => openSkillSaveDialog(sk));
  c.appendChild(body);
  c.appendChild(btn);
  t.slots.skill.replaceChildren(c);
}

async function loadGoals() {
  const seq = ++convoLoadSeq;
  if (viewingConvo) {
    setThreadMode(false);
    currentConvo = null;
    $('#goals-title').textContent = '目标';
  }
  // The workbench always opens on the start screen: task records live in the
  // sidebar, so the feed is reset to the hero before cards are loaded.
  $('#goal-feed').innerHTML = '';
  resetFeedToEmpty('', '', { home: true });
  // The clear also wipes the question card while the server still waits:
  // redraw it once.
  refreshQuestions();
  try {
    const { goals } = await api('GET', '/api/goals');
    if (seq !== convoLoadSeq || viewingConvo) return;
    (goals || [])
      .slice()
      .reverse()
      .forEach((info) => renderTaskCard(info, false));
  } catch {}
}

function sseData(e) {
  try {
    return JSON.parse(e.data);
  } catch {
    return null;
  }
}

// Compression is reported as ordinary planner progress, not a dedicated event.
// Match the notice text so the water level refreshes on every style's wording.
function isContextNote(message) {
  return (
    typeof message === 'string' &&
    /摘要|自动压缩|上下文窗口|压缩早期上下文|上下文已压缩|携带的对话收紧/.test(
      message,
    )
  );
}

let sseConnection = null;
let sseOpened = false;
function connectSSE() {
  if (sseConnection) {
    sseConnection.close();
    sseConnection = null;
  }
  const es = new EventSource('/api/events');
  sseConnection = es;
  es.onopen = () => {
    setConn('up');
    // Events are not replayed while disconnected; resync from the server
    // once after reconnecting.
    if (sseOpened) resyncAfterReconnect().catch(() => {});
    sseOpened = true;
  };
  es.onerror = () => {
    setConn('down');
    // Native EventSource only auto-reconnects while CONNECTING; once CLOSED
    // (e.g. sidecar restart) it stays silent forever -- revive it ourselves.
    if (es.readyState === EventSource.CLOSED) {
      setTimeout(() => {
        if (sseConnection === es) connectSSE();
      }, 3000);
    }
  };
  es.addEventListener('progress', async (e) => {
    const d = sseData(e);
    if (!d || !d.task_id) return;
    if (d.phase === 'context' || isContextNote(d.message)) loadContext();
    if (isTaskFinished(d.task_id)) return;
    const t = await ensureTask(d.task_id);
    if (!t || isTaskFinished(d.task_id)) return;
    if (!d.seq || d.seq > progressState(t).seq) LiveRail.observe(d);
    if (
      viewingConvo &&
      currentConvo &&
      t.info.conversation_id === currentConvo.id &&
      !convoLive.has(d.task_id)
    ) {
      appendLiveConvoTurn(t.info.goal, d.task_id, t.info.task_mode);
      replayLiveProgress(d.task_id, t.info);
    }
    applyEvent(d.task_id, 'progress', d);
    const live = convoLive.get(d.task_id);
    if (live)
      receiveProgress(live, d, (data) => renderConvoProgress(live, data));
  });
  es.addEventListener('approval', async (e) => {
    const ap = sseData(e);
    if (!ap || isTaskFinished(ap.task_id)) return;
    // The finance workspace claims approval cards by request_id; other views
    // keep their existing handling.
    window.dispatchEvent(new CustomEvent('gleam:approval', { detail: ap }));
    if (!ap.task_id) {
      LiveRail.approval(ap);
      renderStandaloneApproval(ap);
      return;
    }
    const t = await ensureTask(ap.task_id);
    if (!t || isTaskFinished(ap.task_id)) return;
    LiveRail.approval(ap);
    if (viewingConvo) {
      if (!convoLive.has(ap.task_id)) {
        if (!currentConvo || t.info.conversation_id !== currentConvo.id) {
          toast('有新的审批请求，请在左侧任务记录中打开对应对话', 'info');
          return;
        }
        appendLiveConvoTurn(t.info.goal, ap.task_id, t.info.task_mode);
        replayLiveProgress(ap.task_id, t.info);
      }
      convoApproval(ap);
      return;
    }
    renderApproval(t, ap);
  });
  es.addEventListener('approval_resolved', (e) => {
    const d = sseData(e);
    if (d && d.id) retireApproval(d.id);
    if (d)
      window.dispatchEvent(
        new CustomEvent('gleam:approval-resolved', { detail: d }),
      );
  });
  es.addEventListener('question', (e) => {
    const d = sseData(e);
    if (d && d.id) renderQuestion(d);
  });
  es.addEventListener('question_resolved', (e) => {
    const d = sseData(e);
    if (d && d.id) retireQuestion(d.id, '该问题已结束');
  });
  es.addEventListener('todos', (e) => {
    const d = sseData(e);
    if (!d || !d.task_id) return;
    // The conversation feed belongs to the current thread: another task's
    // list must not be injected into it.
    if (viewingConvo && !tasks.has(d.task_id)) return;
    renderTodos(d);
  });
  es.addEventListener('tool', async (e) => {
    const d = sseData(e);
    if (!d || !d.task_id || isTaskFinished(d.task_id)) return;
    if (viewingConvo && !tasks.has(d.task_id)) return;
    await ensureTask(d.task_id);
    applyEvent(d.task_id, 'tool', d);
  });
  es.addEventListener('completed', async (e) => {
    const r = sseData(e);
    if (!r) return;
    markTaskFinished(r.task_id, r.status);
    LiveRail.result(r);
    loadCues().catch(() => {});
    if (tasks.has(r.task_id)) applyResult(r.task_id, r);
    // A live bubble can outlive the view it was created in; retire it even
    // when the user is looking at the workbench, or its stop button survives
    // the task and reappears on the next visit.
    if (convoLive.has(r.task_id)) convoComplete(r.task_id, r);
    if (viewingConvo) {
      if (r.status === 'success')
        toast(`目标完成（${r.score}/100）`, 'success');
      else if (r.status !== 'cancelled')
        toast(
          `目标${STATUS_LABEL[r.status] || r.status}（${r.score}/100）`,
          r.status === 'failed' ? 'error' : 'info',
        );
      return;
    }
    await ensureTask(r.task_id);
    applyResult(r.task_id, r);
    if (r.status === 'success') toast(`目标完成（${r.score}/100）`, 'success');
    else if (r.status !== 'cancelled')
      toast(
        `目标${STATUS_LABEL[r.status] || r.status}（${r.score}/100）`,
        r.status === 'failed' ? 'error' : 'info',
      );
  });
  es.addEventListener('task_done', async (e) => {
    const d = sseData(e);
    if (!d || !d.task_id) return;
    const ok = d.result && d.result.status === 'success';
    const state = d.title && d.origin ? d.title.slice(d.origin.length) : '';
    const body =
      state && d.line && d.line.startsWith(state + '：')
        ? d.line.slice(state.length + 1)
        : d.line;
    toast(
      `${d.title || '后台任务'}${body ? '：' + body : ''}`,
      ok ? 'success' : 'error',
      8000,
    );
    loadSchedules().catch(() => {});
    loadCues().catch(() => {});
    if (!viewingConvo) loadGoals().catch(() => {});
  });
  es.addEventListener('suggestion', async (e) => {
    const d = sseData(e);
    if (!d || !d.task_id) return;
    if (viewingConvo && !tasks.has(d.task_id)) return;
    await ensureTask(d.task_id);
    applyEvent(d.task_id, 'suggestion', d);
    if (typeof d.text === 'string' && d.text.startsWith('GEO 优化建议')) {
      loadGEO().catch(() => {});
    }
  });
  es.addEventListener('suggest_skill', async (e) => {
    const d = sseData(e);
    if (!d || !d.task_id) return;
    if (viewingConvo && !tasks.has(d.task_id)) return;
    await ensureTask(d.task_id);
    applyEvent(d.task_id, 'suggest_skill', d);
  });
}

// SSE does not replay events missed while disconnected, so resync from the
// server after reconnecting: running tasks, finished replies on disk, and
// approvals raised during the outage all need to be replayed from current
// server state, or the UI stays frozen on the last frame before the drop.
async function resyncAfterReconnect() {
  const viewSeq = convoLoadSeq;
  const completionVersion = taskCompletionVersion;
  loadCues().catch(() => {});
  loadSchedules().catch(() => {});
  loadContext();
  // Question cards are global, not invalidated by view switches: run this
  // before the viewSeq early-returns.
  refreshQuestions();
  let goals = [];
  let goalsLoaded = false;
  try {
    goals = (await api('GET', '/api/goals')).goals || [];
    goalsLoaded = true;
  } catch {}
  if (viewSeq !== convoLoadSeq) return;

  const inConvo = !!(viewingConvo && currentConvo);
  if (inConvo) {
    const convoId = currentConvo.id;
    try {
      const c = await api(
        'GET',
        `/api/conversations/${encodeURIComponent(convoId)}`,
      );
      // The user may have switched away during the resync; a late response
      // must not overwrite the new view.
      if (
        viewSeq !== convoLoadSeq ||
        !currentConvo ||
        currentConvo.id !== convoId
      )
        return;
      // A history response read before an SSE completion lacks its reply.
      if (completionVersion === taskCompletionVersion) renderConvoMessages(c);
      if (c.title && c.title !== currentConvo.title) {
        currentConvo.title = c.title;
        $('#goals-title').textContent = c.title;
      }
    } catch {}
    if (viewSeq !== convoLoadSeq) return;
    recoverConvoTasks(convoId, goals);
    loadConvoList(convoId);
  } else if (goals.length) {
    for (const info of goals) {
      if (tasks.has(info.task_id)) {
        // Full idempotent refresh: status badge, stop button, result slots.
        // Assigning info alone left a running badge on a finished task.
        renderTaskCard(info, false);
      } else if (info.status === 'running') {
        renderTaskCard(info, true);
      }
    }
  }

  // A card can outlive the engine process that owned it (update, crash). The
  // server's list is authoritative: anything still shown as running but no
  // longer known there will never send a completion event.
  if (goalsLoaded) {
    const known = new Set(goals.map((g) => g.task_id));
    const lost = '服务已重启，这个任务没能继续。已完成的步骤仍保留在笔记里。';
    for (const [id, t] of tasks) {
      if (t.info.status !== 'running' || known.has(id)) continue;
      applyResult(id, {
        task_id: id,
        status: 'failed',
        score: 0,
        error: lost,
      });
    }
    for (const id of [...convoLive.keys()]) {
      if (known.has(id)) continue;
      convoComplete(id, { task_id: id, status: 'failed', error: lost });
    }
  }

  try {
    const { approvals } = await api('GET', '/api/approvals');
    if (viewSeq !== convoLoadSeq) return;
    const list = (approvals || []).filter((ap) => !isTaskFinished(ap.task_id));
    LiveRail.approvals(list);
    // Approvals decided or timed out during the outage send no event back, so
    // stale cards still on the page must be invalidated in place; otherwise
    // the user clicks approve on a decision that no longer exists.
    const alive = new Set(list.map((ap) => ap.id));
    document.querySelectorAll('[data-approval-id]').forEach((box) => {
      if (alive.has(box.dataset.approvalId)) return;
      box.classList.remove('approval-card');
      box.removeAttribute('data-approval-id');
      box.replaceChildren(el('div', 'approval-resolved', '该审批已失效'));
    });
    for (const live of convoLive.values()) {
      if (
        live.approvalEl &&
        !alive.has(live.approvalEl.dataset.approvalId || '')
      )
        live.approvalEl = null;
    }
    const goalById = new Map(goals.map((g) => [g.task_id, g]));
    for (const ap of list) {
      if (viewSeq !== convoLoadSeq) return;
      if (isTaskFinished(ap.task_id)) continue;
      if (!ap.task_id) {
        renderStandaloneApproval(ap);
        continue;
      }
      if (inConvo) {
        const live = convoLive.get(ap.task_id);
        const goal = goalById.get(ap.task_id);
        const belongs = goal && goal.conversation_id === currentConvo.id;
        if (!belongs && !(live && live.convoId === currentConvo.id)) continue;
        if (!live && belongs)
          appendLiveConvoTurn(goal.goal, ap.task_id, goal.task_mode, {
            skipUser: true,
          });
        convoApproval(ap);
        continue;
      }
      const t = await ensureTask(ap.task_id);
      if (t) renderApproval(t, ap);
    }
  } catch {}
}

function bindSegmented(sel) {
  const root = $(sel);
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    root
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  });
}
bindSegmented('#set-style');
bindSegmented('#set-safety-mode');

function segValue(sel) {
  const btn = $(sel + ' button[aria-pressed="true"]');
  return btn ? btn.dataset.val : '';
}
function setSegValue(sel, val) {
  $(sel)
    .querySelectorAll('button')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.val === val)),
    );
}
function numValue(id) {
  const v = parseInt($('#' + id).value, 10);
  return Number.isFinite(v) ? v : undefined;
}
function floatValue(id) {
  const v = parseFloat($('#' + id).value);
  return Number.isFinite(v) ? v : undefined;
}

async function loadSettings() {
  await loadProviders();
  try {
    const s = await api('GET', '/api/settings');
    fillSettingsFields(s);
    syncRuntimeState(s);
    loadContext();
    loadAudit().catch(() => {});
    loadRoleScope().catch(() => {});
    loadConnections().catch(() => {});
  } catch (err) {
    toast(`加载设置失败：${err.message}`, 'error');
  }
}

const AUDIT_LABEL = {
  denied: '已拦截',
  approved: '已放行',
  auto: '自动放行',
  reviewed_block: '审核模型加拦',
  // blocked：L3 硬拦截，系统层面直接拒绝，从未进入过审批环节。
  blocked: '系统硬拦截',
  manual_revert: '用户手动还原',
};

// TLP_LABEL 是本地对工具敏感度的粗粒度判断，不是官方合规分级（见
// security_handlers.go 的 toolTLP 注释），只用来在留痕列表里加一个
// 可筛选的小标。
const TLP_LABEL = { red: '高敏感', amber: '内部', green: '可对外' };

// auditTlpFilter 记录当前选中的筛选芯片，'all' 表示不筛选。
let auditTlpFilter = 'all';
// auditRequestSeq 给每次 loadAudit 调用发一个递增号；请求返回时只有
// 序号仍是"最新一次"才允许更新界面——避免快速切换筛选芯片时，后发
// 先至的旧请求用过期结果覆盖了新筛选已经显示的内容（成功/空状态/
// 错误三种结果都要受这个保护，不止是成功路径）。
let auditRequestSeq = 0;

function auditEntriesHTML(list) {
  return list
    .map((e) => {
      const blocked =
        e.action === 'denied' ||
        e.action === 'reviewed_block' ||
        e.action === 'blocked';
      const t = e.time
        ? new Date(e.time).toLocaleString('zh-CN', { hour12: false })
        : '';
      const detail = e.detail
        ? `<div class="audit-detail">${esc(e.detail)}</div>`
        : '';
      // 只展示哈希片段用于肉眼核对，不是让用户去背整条哈希；
      // 没有 hash 字段的是功能上线前的历史记录，诚实标注"链外历史"。
      const hashLine = e.hash
        ? `<div class="audit-hash">${esc(e.hash.slice(0, 12))}…</div>`
        : `<div class="audit-hash audit-hash--legacy">链外历史</div>`;
      const tlpLine = e.tlp
        ? `<span class="audit-tlp" data-tlp="${esc(e.tlp)}">${esc(TLP_LABEL[e.tlp] || e.tlp)}</span>`
        : '';
      return `<div class="audit-item${blocked ? ' audit-item--block' : ''}">
        <div class="audit-head">
          <span class="audit-action">${esc(AUDIT_LABEL[e.action] || e.action)}</span>
          <code>${esc(e.tool)}</code>
          <span class="audit-risk">${esc(e.risk || '')}</span>
          ${tlpLine}
          ${hashLine}
        </div>
        <div class="audit-reason">${esc(e.reason || '')}</div>
        ${detail}
        <div class="audit-time">${esc(t)}</div>
      </div>`;
    })
    .join('');
}

async function loadAudit() {
  const box = $('#audit-list');
  if (!box) return;
  const seq = ++auditRequestSeq;
  const filterAtRequest = auditTlpFilter;
  const stillCurrent = () => seq === auditRequestSeq;
  try {
    const qs =
      filterAtRequest && filterAtRequest !== 'all'
        ? `&tlp=${encodeURIComponent(filterAtRequest)}`
        : '';
    const data = await api('GET', `/api/security/audit?limit=30${qs}`);
    if (!stillCurrent()) return;
    const list = data.entries || [];
    if (!list.length) {
      // 筛选是在服务端"最近 30 条"范围内做的，不是全量留痕里筛选——
      // 空状态必须点出这个边界，否则"没有高敏感记录"会被误读成
      // "从未发生过高敏感操作"，而真实情况可能只是它排在 30 条之外。
      box.innerHTML =
        filterAtRequest !== 'all'
          ? '<p class="empty-hint">最近 30 条留痕里没有这个分级，换一个分级看看，或点"全部"——更早的记录未参与本次筛选。</p>'
          : '<p class="empty-hint">暂无留痕。被拦截、被放行或被审核模型标记的操作会记录在这里。</p>';
      return;
    }
    box.innerHTML = auditEntriesHTML(list);
  } catch (err) {
    if (!stillCurrent()) return;
    box.innerHTML = `<p class="empty-hint">加载留痕失败：${esc(err.message)}</p>`;
  }
}

function bindAuditTlpFilter() {
  const row = $('#audit-tlp-filter');
  if (!row) return;
  row.querySelectorAll('.tlp-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      auditTlpFilter = btn.dataset.tlp || 'all';
      row.querySelectorAll('.tlp-chip').forEach((b) => {
        const selected = b === btn;
        b.classList.toggle('tlp-chip--sel', selected);
        // aria-pressed 是读屏软件识别"当前选中哪个分级"的唯一依据——
        // 纯 CSS class 的高亮对它不可见。
        b.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
      loadAudit();
    });
  });
}
bindAuditTlpFilter();

// roleScopeHTML 把"角色声明的工具范围"和"该角色名下任务实际调用过的
// 工具"对照展示；declared 为空的角色（如 general）视为不限定范围，
// 不展示 drift 提示，只列出观察到的工具，避免把"本来没设限"误报成异常。
// roles 为空但 overrides 非空时（用户在设置里调整过工具权限，但还没
// 跑过任何带角色归档的任务）不能提前 return——那样会把已经存在的
// 策略覆盖信息也一起藏起来，让用户以为自己什么都没配置过。
function roleScopeHTML(data) {
  const roles = data.roles || [];
  const overrides = data.overrides || [];
  const cards = !roles.length
    ? '<p class="empty-hint">暂无已归档的带角色任务，先跑几个任务后再看。</p>'
    : roles
        .map((r) => {
          const declared = r.declared || [];
          const observed = r.observed || [];
          const drift = r.drift || [];
          const declaredLine = declared.length
            ? `<div class="role-scope-row">声明范围：<strong>${declared.map(esc).join('、')}</strong></div>`
            : '';
          const observedLine = `<div class="role-scope-row">实际调用：<strong>${observed.map(esc).join('、') || '（无）'}</strong></div>`;
          let tail;
          if (!declared.length) {
            tail =
              '<div class="role-scope-unbounded">该角色没有声明工具清单，视为不限定范围，不做落差判定。</div>';
          } else if (drift.length) {
            tail = `<div class="role-scope-drift">⚠ 超出声明范围：${drift.map(esc).join('、')}——不代表一定有问题，但值得看一眼任务记录。</div>`;
          } else {
            tail =
              '<div class="role-scope-unbounded">实际调用都在声明范围内。</div>';
          }
          return `<div class="role-scope-card">
        <div class="role-scope-head">
          <span class="role-scope-name">${esc(r.role_name)}</span>
          <span class="role-scope-count">${r.task_count} 个任务</span>
        </div>
        ${declaredLine}
        ${observedLine}
        ${tail}
      </div>`;
        })
        .join('');
  const overrideRows = overrides.length
    ? `<div class="role-scope-overrides">
        <div class="role-scope-row" style="margin-bottom:4px"><strong>策略覆盖</strong>（你在设置里手动调整过的工具权限）</div>
        ${overrides
          .map(
            (o) =>
              `<div class="role-scope-override-row"><code>${esc(o.tool)}</code><span>${esc(PERM_LABELS[o.permission] || o.permission)}</span></div>`,
          )
          .join('')}
      </div>`
    : '';
  return cards + overrideRows;
}

async function loadRoleScope() {
  const box = $('#role-scope-list');
  if (!box) return;
  try {
    const data = await api('GET', '/api/security/role-scope?limit=200');
    box.innerHTML = roleScopeHTML(data);
  } catch (err) {
    box.innerHTML = `<p class="empty-hint">加载角色范围失败：${esc(err.message)}</p>`;
  }
}
if ($('#role-scope-refresh'))
  $('#role-scope-refresh').addEventListener('click', () => loadRoleScope());

const CX_FIELD_LABEL = [
  ['target', '通到哪'],
  ['trigger', '谁能触发'],
  ['leaves', '会离开本机'],
  ['trace', '留痕在哪'],
  ['off', '想关掉动哪里'],
];

const langQS = () =>
  document.documentElement.getAttribute('lang') === 'en' ? '?lang=en' : '';

async function loadConnections() {
  const box = $('#cx-conn-list');
  if (!box) return;
  const scope = $('#cx-conn-scope');
  try {
    const data = await api('GET', '/api/connections' + langQS());
    if (scope) scope.textContent = data.egressScope || '';
    const rows = data.rows || [];
    if (!rows.length) {
      box.innerHTML = '<p class="empty-hint">没有查到任何常驻边界。</p>';
      return;
    }
    box.innerHTML = rows.map(connectionRow).join('');
  } catch (err) {
    if (scope) scope.textContent = '';
    box.innerHTML = `<p class="empty-hint">加载台账失败：${esc(err.message)}</p>`;
  }
}

function connectionRow(r) {
  const fields = CX_FIELD_LABEL.filter(([key]) => r[key])
    .map(
      ([key, label]) =>
        `<div class="cx-field"><dt>${label}</dt><dd>${esc(r[key])}</dd></div>`,
    )
    .join('');
  const badges = [
    `<span class="cx-badge cx-badge--${esc(r.kind)}">${esc(r.kindText)}</span>`,
  ];
  if (r.untraced)
    badges.push('<span class="cx-badge cx-badge--untraced">查不到痕迹</span>');
  const stats = r.stats ? `<p class="cx-stats">${esc(r.stats)}</p>` : '';
  const alert = r.alert ? `<p class="cx-alert">${esc(r.alert)}</p>` : '';
  const cls = ['cx-item', 'cx-item--' + esc(r.kind)];
  if (r.alert) cls.push('cx-item--warn');
  return `<div class="${cls.join(' ')}">
    <div class="cx-head">
      <span class="cx-title">${esc(r.title)}</span>
      ${badges.join('')}
      <span class="cx-status">${esc(r.status)}</span>
    </div>
    <dl class="cx-fields">${fields}</dl>
    ${stats}${alert}
  </div>`;
}

let cueGoals = new Map();
let cueDeckSuppressed = false;
let cueDeckHasContent = false;

// One owner for deck visibility: thread-mode suppression and data-driven
// emptiness used to fight over inline display vs the hidden attribute.
function applyCueDeckVisibility() {
  const deck = $('#cu-deck');
  if (deck) deck.hidden = cueDeckSuppressed || !cueDeckHasContent;
}

async function loadCues() {
  const deck = $('#cu-deck');
  if (!deck) return;
  try {
    renderCues(await api('GET', '/api/cues' + langQS()));
  } catch (err) {
    cueGoals = new Map();
    cueDeckHasContent = true;
    applyCueDeckVisibility();
    $('#cu-scope').textContent = `候补目标读不出来：${err.message}`;
    $('#cu-list').innerHTML = '';
    $('#cu-tail').textContent = '';
    $('#cu-note').textContent = '';
    $('#cu-restore').hidden = true;
  }
}

function renderCues(led) {
  const rows = led.rows || [];
  const sup = led.suppressed || [];
  // A scan only proves the archive was read, not that there is anything to say:
  // with no rows, suppressed entries, or read warning the deck holds empty space.
  const silent = !rows.length && !sup.length && !led.note;
  cueDeckHasContent = !silent;
  applyCueDeckVisibility();
  if (silent) return;

  $('#cu-scope').textContent = led.coverage || '';
  $('#cu-note').textContent = led.note || '';
  $('#cu-tail').textContent = led.truncated || '';
  cueGoals = new Map(rows.map((r) => [r.id, r.goal || '']));
  $('#cu-list').innerHTML = rows.map(cueCard).join('');

  const box = $('#cu-restore');
  box.hidden = !sup.length;
  $('#cu-restore-count').textContent = String(sup.length);
  $('#cu-restore-list').innerHTML = sup.map(cueRestoredRow).join('');
  if (!sup.length) {
    $('#cu-restore-list').hidden = true;
    $('#cu-restore-toggle').setAttribute('aria-expanded', 'false');
  }
}

function cueCard(r) {
  const ev = (r.evidence || []).map((s) => `<li>${esc(s)}</li>`).join('');
  const seen = r.last_seen
    ? `<span class="cue-seen">最近一次 ${esc(r.last_seen)}</span>`
    : '';
  return `<article class="cue-card" data-id="${esc(r.id)}">
    <div class="cue-card-head">
      <span class="cue-badge">${esc(r.signal_text || r.signal)}</span>
      <h3 class="cue-card-title">${esc(r.title)}</h3>
    </div>
    <p class="cue-why">${esc(r.why)}</p>
    ${ev ? `<ul class="cue-evidence">${ev}</ul>` : ''}
    <p class="cue-goal" title="采纳时填进输入区的就是这句话">${esc(r.goal)}</p>
    <div class="cue-actions">
      <button class="btn btn-primary btn-sm" type="button" data-act="adopt"
        title="把这句话填进下方输入区——按回车才会开始跑">填进输入区</button>
      <button class="btn btn-secondary btn-sm" type="button" data-act="dismiss"
        title="按下去之后不再提这一条，可以在下面的「已按下」里撤销">别再提</button>
      ${seen}
    </div>
  </article>`;
}

function cueRestoredRow(s) {
  return `<div class="cue-restored" data-fp="${esc(s.fingerprint)}">
    <span class="cue-restored-reason">${esc(s.reason_text || s.reason)}</span>
    <span class="cue-restored-label">${esc(s.title || s.goal || s.fingerprint)}</span>
    <button class="btn btn-ghost btn-sm" type="button" data-act="unsuppress">撤销</button>
  </div>`;
}

function adoptCue(id) {
  const goal = cueGoals.get(id) || '';
  if (!goal) {
    toast('这张卡已经不成立了（历史变了），重新拉一次', 'warning');
    loadCues().catch(() => {});
    return;
  }
  goalInput.value = goal;
  autoResize();
  goalInput.focus();
  toast('已填进输入区。还没有开始跑——按回车才会提交', 'info', 6000);
  api('POST', `/api/cues/${encodeURIComponent(id)}/adopt`, {})
    .catch((err) => {
      toast(
        `这句话已填好，但没能记下「已采纳」：${err.message}`,
        'warning',
        6000,
      );
    })
    .finally(() => loadCues().catch(() => {}));
}

function dismissCue(id) {
  api('POST', `/api/cues/${encodeURIComponent(id)}/dismiss`, {})
    .catch((err) => {
      if (err.status === 404)
        toast('这张卡已经不成立了，重新拉一次', 'warning');
      else toast(`记下「别再提」失败：${err.message}`, 'error');
    })
    .finally(() => loadCues().catch(() => {}));
}

function unsuppressCue(fp) {
  api('POST', '/api/cues/unsuppress', { fingerprint: fp })
    .catch((err) => toast(`撤销失败：${err.message}`, 'error'))
    .finally(() => loadCues().catch(() => {}));
}

$('#cu-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  const card = e.target.closest('.cue-card');
  if (!btn || !card) return;
  const id = card.dataset.id;
  if (btn.dataset.act === 'adopt') adoptCue(id);
  else if (btn.dataset.act === 'dismiss') dismissCue(id);
});

$('#cu-restore-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act="unsuppress"]');
  const row = e.target.closest('.cue-restored');
  if (!btn || !row) return;
  unsuppressCue(row.dataset.fp);
});

$('#cu-restore-toggle').addEventListener('click', () => {
  const list = $('#cu-restore-list');
  list.hidden = !list.hidden;
  $('#cu-restore-toggle').setAttribute('aria-expanded', String(!list.hidden));
});

$('#cu-refresh').addEventListener('click', () => loadCues().catch(() => {}));

window.addEventListener('langchange', () => {
  loadConnections().catch(() => {});
  loadCues().catch(() => {});
});

const CTX_WINDOW_PRESETS = ['0', '128000', '200000', '400000', '1000000'];
function syncCtxWindowCustom() {
  const sel = $('#set-context-window'),
    wrap = $('#set-context-window-custom-wrap');
  if (!sel || !wrap) return;
  wrap.hidden = sel.value !== 'custom';
}
function paintCtxWindow(value) {
  const sel = $('#set-context-window');
  if (!sel) return;
  const v = String(value || 0);
  if (CTX_WINDOW_PRESETS.includes(v)) {
    sel.value = v;
  } else {
    sel.value = 'custom';
    if ($('#set-context-window-custom'))
      $('#set-context-window-custom').value = v;
  }
  syncCtxWindowCustom();
}
function ctxWindowValue() {
  const sel = $('#set-context-window');
  if (!sel) return undefined;
  return sel.value === 'custom'
    ? numValue('set-context-window-custom')
    : Number(sel.value);
}
if ($('#set-context-window'))
  $('#set-context-window').addEventListener('change', syncCtxWindowCustom);

function fillSettingsFields(s) {
  $('#set-name').value = s.persona?.name || 'Gleam';
  setSegValue('#set-style', s.persona?.style || 'efficient');
  setSegValue('#set-safety-mode', s.safety?.mode || 'auto');
  _doSetPerm(s.safety?.mode || 'auto', s.safety?.mode || 'auto', false);
  $('#set-approval-timeout').value = s.safety?.approval_timeout_seconds;
  $('#set-max-replans').value = s.agent?.max_replans;
  $('#set-max-steps').value = s.agent?.max_steps;
  $('#set-step-timeout').value = s.agent?.step_timeout_seconds;
  $('#set-step-retries').value = s.agent?.step_retries;
  $('#set-done-threshold').value = s.agent?.done_threshold;
  $('#set-max-concurrency').value = s.agent?.max_concurrency;
  $('#set-context-compress').checked = !!s.agent?.context_compress;
  $('#set-skill-optimize').checked = !!s.agent?.skill_auto_optimize;
  $('#set-dedupe-calls').checked = s.agent?.dedupe_calls !== false;
  $('#set-max-llm-calls').value = s.agent?.max_llm_calls_per_task ?? 0;
  $('#set-max-tokens-task').value = s.agent?.max_tokens_per_task ?? 0;
  $('#set-max-duration').value = s.agent?.max_task_duration_seconds ?? 0;
  $('#set-stuck-threshold').value = s.agent?.stuck_threshold ?? 0;
  $('#set-max-output-runes').value = s.agent?.max_output_runes ?? 0;
  $('#set-max-tool-schemas').value = s.agent?.max_tool_schemas ?? 0;
  $('#set-chat-acceptance').checked = s.agent?.chat_acceptance !== false;
  $('#set-ai-review').checked = s.safety?.ai_review !== false;
  $('#set-short-cap').value = s.memory?.short_term_capacity;
  $('#set-max-items').value = s.memory?.max_items;
  if (s.llm) {
    $('#set-provider').value = s.llm.provider_id || '';
    fillPlans();
    if (s.llm.provider_id) $('#set-plan').value = s.llm.plan || 'token';
    $('#set-protocol').value = s.llm.protocol || 'openai_chat';
    $('#set-model').value = s.llm.model || '';
    if ($('#set-fast-model'))
      $('#set-fast-model').value = s.llm.fast_model || '';
    if ($('#set-tiers')) $('#set-tiers').value = formatTiers(s.llm.tiers);
    $('#set-base-url').value = s.llm.base_url || '';
    $('#set-api-key').value = '';
    $('#set-temperature').value = s.llm.temperature;
    $('#set-max-tokens').value = s.llm.max_tokens;
    if ($('#set-context-window')) paintCtxWindow(s.llm.context_window || 0);
    $('#set-llm-timeout').value = s.llm.timeout_seconds;
  }
}

let PROVIDERS = [];
let providersBound = false;
async function loadProviders() {
  const sel = $('#set-provider');
  sel.innerHTML = '<option value="" disabled>厂商列表加载中…</option>';
  try {
    const { providers } = await api('GET', '/api/providers');
    PROVIDERS = providers || [];
  } catch {
    PROVIDERS = [];
  }
  sel.innerHTML =
    '<option value="">自定义 / 手动填写</option>' +
    PROVIDERS.map(
      (p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`,
    ).join('');
  if (!providersBound) {
    providersBound = true;
    sel.addEventListener('change', fillPlans);
    $('#set-plan').addEventListener('change', applyPreset);
  }
}

function fillPlans() {
  const p = PROVIDERS.find((x) => x.id === $('#set-provider').value);
  const planSel = $('#set-plan');
  if (!p) {
    planSel.innerHTML = '<option value="">—</option>';
    planSel.disabled = true;
    return;
  }
  planSel.disabled = false;
  planSel.innerHTML = p.plans
    .map(
      (pl) =>
        `<option value="${esc(pl.kind)}">${esc(pl.label || pl.kind)}</option>`,
    )
    .join('');
  applyPreset();
}

function applyPreset() {
  const p = PROVIDERS.find((x) => x.id === $('#set-provider').value);
  if (!p) return;
  const kind = $('#set-plan').value;
  const pl = p.plans.find((x) => x.kind === kind) || p.plans[0];
  if (pl) {
    $('#set-base-url').value = pl.base_url;
    // When a plan has no default model, fall back to the vendor's first model;
    // never clear the field and silently keep the old vendor's model.
    $('#set-model').value = pl.model || (p.models || [])[0] || '';
    $('#set-protocol').value = pl.protocol;
  }
}
function switchSettingsTab(stab) {
  const tab = document.querySelector(`.settings-tab[data-stab="${stab}"]`);
  if (tab) tab.click();
}
document.querySelectorAll('.settings-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const stab = tab.dataset.stab;
    document.querySelectorAll('.settings-tab').forEach((t) => {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', String(t === tab));
    });
    document.querySelectorAll('.settings-panel').forEach((p) => {
      const show = p.dataset.stab === stab;
      p.classList.toggle('active', show);
      p.hidden = !show;
    });
    if (stab === 'go') loadGoStatus();
    if (stab === 'memory') loadContext();
  });
});

$('#settings-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  let any = false;
  document.querySelectorAll('.settings-nav .settings-tab').forEach((tab) => {
    const panel = document.querySelector(
      `.settings-panel[data-stab="${tab.dataset.stab}"]`,
    );
    const hay = (
      tab.textContent +
      ' ' +
      (panel ? panel.textContent : '')
    ).toLowerCase();
    const hit = !q || hay.includes(q);
    tab.hidden = !hit;
    any = any || hit;
  });
  document
    .querySelectorAll('.settings-nav .settings-group-label')
    .forEach((lab) => {
      let n = lab.nextElementSibling,
        vis = false;
      while (n && n.classList.contains('settings-tab')) {
        if (!n.hidden) vis = true;
        n = n.nextElementSibling;
      }
      lab.hidden = !vis;
    });
  $('#settings-search-empty').hidden = any;
  if (q && any) {
    const cur = document.querySelector('.settings-nav .settings-tab.active');
    if (cur && cur.hidden)
      document
        .querySelector('.settings-nav .settings-tab:not([hidden])')
        .click();
  }
});

async function loadSettingsProfile() {
  $('#sp-name').textContent = $('#me-name').textContent || '我的';
  $('#sp-sub').textContent = $('#me-sub').textContent || '本地模式';
  try {
    const { stats } = await api('GET', '/api/growth');
    if (!stats) return;
    $('#sp-tasks').textContent = stats.total_tasks || 0;
    $('#sp-skills').textContent = stats.total_skills || 0;
    $('#sp-streak').textContent = stats.recent_streak || 0;
    $('#sp-week').textContent = stats.week_tokens
      ? formatTokens(stats.week_tokens)
      : '—';
  } catch {}
}

function syncRuntimeState(s) {
  if (!s) return;
  if (s.llm) {
    PROVIDER = s.llm.provider || 'glm';
    API_KEY_SET = !!s.llm.api_key_set;
    const host = s.llm.api_key_host || '';
    const curHost = s.llm.api_key_host_cur || '';
    const keyInput = $('#set-api-key');
    if (API_KEY_SET) {
      keyInput.placeholder = curHost
        ? `已设置，仅发往 ${curHost}；留空表示不修改`
        : '已设置，留空表示不修改';
    } else if (host) {
      keyInput.placeholder = `已存的密钥属于 ${host}，换厂商需重新填写`;
    } else {
      keyInput.placeholder = '未设置';
    }
    const clearBtn = $('#set-clear-key');
    if (clearBtn) clearBtn.hidden = !(API_KEY_SET || host);
  }
  ComposerMeta.model(s);
}

const LLM_TEST_HINTS = {
  auth: '鉴权失败（401/403）：检查 API Key 是否正确或已过期',
  not_found: '找不到地址或模型（404）：核对 API 端点与模型名',
  rate_limited: '被限流（429）：稍后再试',
  provider: '厂商侧故障（5xx）：服务暂不可用，稍后再试',
  api: 'API 返回错误',
  timeout: '连接超时（15 秒）：检查网络或 API 端点',
  network: '网络不通：检查端点地址、代理或防火墙',
  config: '配置不完整：先选择厂商或填写模型名',
};

async function testLLM() {
  const btn = $('#set-test-llm');
  const out = $('#llm-test-result');
  if (!btn || !out) return;
  btn.disabled = true;
  out.hidden = false;
  out.className = 'llm-test-result testing';
  out.textContent = '正在探测…';
  const body = {
    provider_id: $('#set-provider').value,
    plan: $('#set-plan').value || '',
    protocol: $('#set-protocol').value,
    base_url: $('#set-base-url').value.trim(),
    model: $('#set-model').value.trim(),
  };
  const key = $('#set-api-key').value.trim();
  if (key) body.api_key = key;
  try {
    const r = await api('POST', '/api/llm/test', body);
    if (r.ok) {
      const lat = Number.isFinite(r.latency_ms) ? ` · ${r.latency_ms}ms` : '';
      out.textContent =
        r.kind === 'mock' ? 'Mock 模型：未发起真实网络调用' : `连接成功${lat}`;
      out.className = 'llm-test-result ok';
    } else {
      out.textContent =
        (LLM_TEST_HINTS[r.kind] || '连接失败') +
        (r.message ? `（${r.message}）` : '');
      out.className = 'llm-test-result fail';
    }
  } catch (err) {
    out.textContent = `测试请求失败：${err.message}`;
    out.className = 'llm-test-result fail';
  } finally {
    btn.disabled = false;
  }
}

async function fetchModels() {
  const btn = $('#set-fetch-models');
  const out = $('#llm-test-result');
  if (!btn) return;
  btn.disabled = true;
  if (out) {
    out.hidden = false;
    out.className = 'llm-test-result testing';
    out.textContent = '正在拉取模型列表…';
  }
  const body = {
    provider_id: $('#set-provider').value,
    plan: $('#set-plan').value || '',
    protocol: $('#set-protocol').value,
    base_url: $('#set-base-url').value.trim(),
  };
  const key = $('#set-api-key').value.trim();
  if (key) body.api_key = key;
  try {
    const r = await api('POST', '/api/llm/models', body);
    const dl = $('#model-list');
    if (r.ok && dl && Array.isArray(r.models)) {
      dl.replaceChildren(
        ...r.models.map((m) => {
          const opt = document.createElement('option');
          opt.value = m.id;
          if (m.display_name) opt.label = m.id + '（' + m.display_name + '）';
          return opt;
        }),
      );
      if (out) {
        out.textContent =
          r.kind === 'mock'
            ? 'Mock 模型：没有在线模型列表'
            : `已获取 ${r.count} 个模型，模型框可直接点选`;
        out.className = 'llm-test-result ok';
      }
    } else if (out) {
      out.textContent =
        (LLM_TEST_HINTS[r.kind] || '获取失败') +
        (r.message ? `（${r.message}）` : '');
      out.className = 'llm-test-result fail';
    }
  } catch (err) {
    if (out) {
      out.textContent = `拉取请求失败：${err.message}`;
      out.className = 'llm-test-result fail';
    }
  } finally {
    btn.disabled = false;
  }
}

let clearKeyArmedAt = 0;
let clearKeyTimer = null;
async function clearAPIKey() {
  const btn = $('#set-clear-key');
  if (!btn) return;
  if (Date.now() - clearKeyArmedAt > 4000) {
    clearKeyArmedAt = Date.now();
    btn.textContent = '再点一次确认清除';
    btn.classList.add('btn-armed');
    clearTimeout(clearKeyTimer);
    clearKeyTimer = setTimeout(() => {
      btn.textContent = '清除密钥';
      btn.classList.remove('btn-armed');
    }, 4000);
    return;
  }
  clearTimeout(clearKeyTimer);
  btn.textContent = '清除密钥';
  btn.classList.remove('btn-armed');
  clearKeyArmedAt = 0;
  await saveModule(
    'set-clear-key',
    { llm: { clear_api_key: true } },
    {
      onSuccess: () => {
        $('#set-api-key').value = '';
        const out2 = $('#llm-test-result');
        if (out2) {
          out2.hidden = true;
          out2.textContent = '';
        }
        toast('API Key 已清除', 'success');
      },
    },
  );
}

function inputLabel(id) {
  const l = document.querySelector(`label[for="${id}"]`);
  return l ? l.textContent.trim() : id;
}

async function saveModule(btnId, patch, opts = {}) {
  const btn = $('#' + btnId);
  if (!btn) return;
  const blank = (opts.numeric || []).filter((id) => {
    const e = $('#' + id);
    return e && !e.value.trim();
  });
  if (blank.length) {
    toast(`${blank.map(inputLabel).join('、')}：还没填数值`, 'error', 6000);
    $('#' + blank[0]).focus();
    return;
  }
  btn.disabled = true;
  try {
    await api('POST', '/api/settings', patch);
    toast(`${opts.label || '设置'}已保存并生效`, 'success');
    try {
      const s = await api('GET', '/api/settings');
      if (s.llm) fillSettingsFields(s);
      syncRuntimeState(s);
    } catch {}
    if (opts.onSuccess) opts.onSuccess();
    if (opts.reloadContext) loadContext();
  } catch (err) {
    toast(`保存失败：${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function savePersona() {
  await saveModule(
    'set-save-persona',
    {
      persona: {
        name: $('#set-name').value.trim(),
        style: segValue('#set-style'),
      },
    },
    { label: '人设设置' },
  );
}

async function saveSafety() {
  const mode = segValue('#set-safety-mode');
  await saveModule(
    'set-save-safety',
    {
      safety: {
        mode,
        approval_timeout_seconds: numValue('set-approval-timeout'),
        ai_review: $('#set-ai-review').checked,
      },
    },
    {
      label: '安全设置',
      numeric: ['set-approval-timeout'],
      onSuccess: () => _doSetPerm(mode, mode, false),
    },
  );
}

async function saveEngine() {
  await saveModule(
    'set-save-engine',
    {
      agent: {
        max_replans: numValue('set-max-replans'),
        max_steps: numValue('set-max-steps'),
        step_timeout_seconds: numValue('set-step-timeout'),
        step_retries: numValue('set-step-retries'),
        done_threshold: numValue('set-done-threshold'),
        max_concurrency: numValue('set-max-concurrency'),
        context_compress: $('#set-context-compress').checked,
        skill_auto_optimize: $('#set-skill-optimize').checked,
        dedupe_calls: $('#set-dedupe-calls').checked,
        max_llm_calls_per_task: numValue('set-max-llm-calls'),
        max_tokens_per_task: numValue('set-max-tokens-task'),
        max_task_duration_seconds: numValue('set-max-duration'),
        stuck_threshold: numValue('set-stuck-threshold'),
        max_output_runes: numValue('set-max-output-runes'),
        max_tool_schemas: numValue('set-max-tool-schemas'),
        chat_acceptance: $('#set-chat-acceptance').checked,
      },
    },
    {
      label: '引擎设置',
      reloadContext: true,
      numeric: [
        'set-max-replans',
        'set-max-steps',
        'set-step-timeout',
        'set-step-retries',
        'set-done-threshold',
        'set-max-concurrency',
        'set-max-llm-calls',
        'set-max-tokens-task',
        'set-max-duration',
        'set-stuck-threshold',
        'set-max-output-runes',
        'set-max-tool-schemas',
      ],
    },
  );
}

async function saveMemory() {
  await saveModule(
    'set-save-memory',
    {
      memory: {
        short_term_capacity: numValue('set-short-cap'),
        max_items: numValue('set-max-items'),
      },
    },
    {
      label: '记忆设置',
      numeric: ['set-short-cap', 'set-max-items'],
      reloadContext: true,
    },
  );
}

async function saveLLM() {
  const modelId = ($('#set-model').value || '').trim();
  if (!modelId) {
    toast('模型 ID 不能为空：请填写要使用的模型', 'error', 6000);
    $('#set-model').focus();
    return;
  }
  const parsed = $('#set-tiers')
    ? parseTiers($('#set-tiers').value)
    : { tiers: undefined, bad: [] };
  if (parsed.bad.length) {
    toast(
      `档位有 ${parsed.bad.length} 行无效，本次未保存：${parsed.bad.join('；')}`,
      'error',
      6000,
    );
    return;
  }
  if (
    $('#set-context-window') &&
    $('#set-context-window').value === 'custom' &&
    !($('#set-context-window-custom').value || '').trim()
  ) {
    toast('上下文窗口：选了「自定义」，但还没填数值', 'error', 6000);
    $('#set-context-window-custom').focus();
    return;
  }
  const patch = {
    llm: {
      provider_id: $('#set-provider').value,
      plan: $('#set-provider').value ? $('#set-plan').value || 'token' : '',
      protocol: $('#set-protocol').value,
      base_url: $('#set-base-url').value.trim(),
      model: $('#set-model').value.trim(),
      fast_model: $('#set-fast-model')
        ? $('#set-fast-model').value.trim()
        : undefined,
      tiers: parsed.tiers,
      temperature: floatValue('set-temperature'),
      max_tokens: numValue('set-max-tokens'),
      timeout_seconds: numValue('set-llm-timeout'),
      context_window: ctxWindowValue(),
    },
  };
  const key = $('#set-api-key').value.trim();
  if (key) patch.llm.api_key = key;
  const numeric = ['set-temperature', 'set-max-tokens', 'set-llm-timeout'];
  if ($('#set-context-window')?.value === 'custom') {
    numeric.push('set-context-window-custom');
  }
  await saveModule('set-save-llm', patch, {
    label: '模型设置',
    numeric,
    onSuccess: () => {
      $('#set-api-key').value = '';
    },
  });
}

async function verifyAuditChain() {
  const btn = $('#audit-verify');
  const out = $('#audit-verify-result');
  if (!out) return;
  if (btn) btn.disabled = true;
  out.hidden = false;
  out.textContent = '正在重新计算哈希链…';
  out.dataset.state = '';
  try {
    const data = await api('GET', '/api/security/audit/verify');
    out.textContent = (data.ok ? '✓ ' : '⚠ ') + (data.note || '');
    out.dataset.state = data.ok ? 'ok' : 'broken';
  } catch (err) {
    out.textContent = '验证失败：' + err.message;
    out.dataset.state = 'broken';
  } finally {
    if (btn) btn.disabled = false;
  }
}

if ($('#audit-refresh'))
  $('#audit-refresh').addEventListener('click', () => loadAudit());
if ($('#audit-verify'))
  $('#audit-verify').addEventListener('click', () => verifyAuditChain());
if ($('#cx-conn-refresh'))
  $('#cx-conn-refresh').addEventListener('click', () => loadConnections());

$('#set-save-persona').addEventListener('click', savePersona);
$('#set-save-safety').addEventListener('click', saveSafety);
$('#set-save-engine').addEventListener('click', saveEngine);
$('#set-save-memory').addEventListener('click', saveMemory);
$('#set-save-llm').addEventListener('click', saveLLM);
if ($('#set-test-llm')) $('#set-test-llm').addEventListener('click', testLLM);
if ($('#set-fetch-models'))
  $('#set-fetch-models').addEventListener('click', fetchModels);
if ($('#set-clear-key'))
  $('#set-clear-key').addEventListener('click', clearAPIKey);

function renderContext(ctx) {
  ComposerMeta.context(ctx);
  const stats = $('#context-stats');
  if (!ctx.enabled) {
    stats.textContent = '自动压缩已关闭';
    $('#context-summary').hidden = true;
    return;
  }
  const saved =
    ctx.est_tokens_saved > 0 ? ` · 已省约 ${ctx.est_tokens_saved} tokens` : '';
  stats.textContent = `窗口内 ${ctx.short_turns}/${ctx.short_cap} 轮 · 待压缩 ${ctx.overflow} 轮 · 摘要 ${ctx.summary_chars} 字${saved}`;
  const pre = $('#context-summary');
  if (ctx.summary) {
    pre.textContent = ctx.summary;
    pre.hidden = false;
  } else {
    pre.hidden = true;
  }
}

async function loadContext() {
  try {
    renderContext(await api('GET', '/api/context'));
  } catch {}
}

$('#context-compress').addEventListener('click', async () => {
  const btn = $('#context-compress');
  btn.disabled = true;
  try {
    const { compressed, context } = await api('POST', '/api/context/compress');
    toast(
      compressed ? '已压缩早期上下文' : '没有待压缩的早期对话',
      compressed ? 'success' : 'info',
    );
    renderContext(context);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

$('#context-clear').addEventListener('click', async () => {
  if (
    !(await confirmModal(
      '清空滚动摘要与待压缩历史？短期记忆与长期记忆不受影响。',
      '清空摘要',
      { okText: '清空', danger: true },
    ))
  )
    return;
  try {
    const { context } = await api('POST', '/api/context/clear');
    toast('摘要已清空', 'success');
    renderContext(context);
  } catch (err) {
    toast(err.message, 'error');
  }
});

const ComposerMeta = (() => {
  const modelBtn = $('#cp-model');
  const ctxBtn = $('#cp-context');
  if (!modelBtn || !ctxBtn)
    return { model: () => {}, context: () => {}, live: () => {} };

  const modelName = $('#cp-model-name');
  const modelPop = $('#cp-model-pop');
  const modelCur = $('#cp-model-cur');
  const modelProv = $('#cp-model-provider');
  const modelList = $('#cp-model-list');
  const modelFetchBtn = $('#cp-model-fetch');
  const meterFill = $('#cp-meter-fill');
  const pctEl = $('#cp-context-pct');
  const badge = $('#cp-context-badge');
  const ctxPop = $('#cp-context-pop');
  const ctxRead = $('#cp-context-read');
  const compressBtn = $('#cp-context-compress');

  let modelsList = [];
  let llmCfg = null;
  let fetched = [];
  let fetchedFor = '';
  let liveModel = '';
  let liveModelId = '';
  let lastCtx = null;

  const TIER_CN = {
    economy: '经济',
    coding: '编程',
    office: '办公',
    reasoning: '推理',
  };
  const PLAN_CN = { token: '按量', coding: '编程套餐', agent: '智能体套餐' };

  function setOpen(which) {
    [
      [modelBtn, modelPop, 'model'],
      [ctxBtn, ctxPop, 'context'],
    ].forEach(([btn, pop, id]) => {
      const show = btn === which;
      if (show) {
        Popovers.closeOthers(id);
        anchorPopover(pop, btn);
      } else {
        pop.hidden = true;
      }
      btn.setAttribute('aria-expanded', String(show));
    });
  }
  const closeAll = () => setOpen(null);
  Popovers.register('model', closeAll);
  Popovers.register('context', closeAll);
  document.addEventListener('click', closeAll);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });
  [modelPop, ctxPop].forEach((pop) =>
    pop.addEventListener('click', (e) => e.stopPropagation()),
  );
  modelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const show = modelPop.hidden;
    closeAll();
    if (show) {
      setOpen(modelBtn);
      loadModels().then(() => {
        paintModelList();
        anchorPopover(modelPop, modelBtn);
      });
      paintModelList();
      anchorPopover(modelPop, modelBtn);
    }
  });
  ctxBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const show = ctxPop.hidden;
    closeAll();
    if (show) {
      setOpen(ctxBtn);
      paintContextPanel(lastCtx);
      anchorPopover(ctxPop, ctxBtn);
      loadContext();
    }
  });

  async function loadModels() {
    try {
      const r = await api('GET', '/api/models');
      modelsList = r && Array.isArray(r.models) ? r.models : [];
      // Two entries may share a model name; the server's active id is the only
      // reliable way to know which one the next task will use.
      if (r && r.active && r.active.id) {
        liveModelId = r.active.id;
        liveModel = r.active.model || '';
      } else if (r) {
        liveModelId = '';
      }
    } catch {
      modelsList = [];
    }
    return modelsList;
  }

  function activeEntry() {
    if (liveModelId) {
      const byId = modelsList.find((x) => x.id === liveModelId);
      if (byId) return byId;
    }
    const id = liveModel || '';
    if (id) {
      const same = modelsList.filter((x) => x.model === id || x.id === id);
      if (same.length === 1) return same[0];
    }
    return modelsList.find((x) => x.is_default) || modelsList[0] || null;
  }

  function paintModelChip() {
    const entry = activeEntry();
    const m = entry ? entry.model || entry.id : '';
    const isMock =
      (llmCfg && llmCfg.provider === 'mock') || PROVIDER === 'mock';
    const noKey = !isMock && entry && entry.api_key_set === false;
    const unusable = !isMock && (!m || noKey);
    if (llmUnusable !== unusable) {
      llmUnusable = unusable;
      goalInput.placeholder = composerPlaceholder();
    }
    modelName.textContent = isMock
      ? '演示模型'
      : unusable
        ? '未配置模型'
        : shorten(m, 18);
    modelName.title = isMock
      ? '离线演示模型：不发起真实网络调用'
      : unusable
        ? '还没有可用的模型：去「设置 → 模型」选一个厂商并填入密钥'
        : noKey
          ? m + ' · 没填密钥，现在跑不了'
          : m;
    const tagEl = $('#cp-model-tag');
    if (tagEl) {
      let tag = '';
      if (isMock) tag = 'mock';
      else if (entry && entry.is_default) tag = '默认';
      else if (entry && entry.is_fast) tag = '辅助';
      tagEl.textContent = tag;
      tagEl.hidden = !tag;
    }
    modelCur.textContent = m || '未配置';
    const bits = [];
    if (entry) {
      const pv = PROVIDERS.find((x) => x.id === entry.provider_id);
      bits.push(pv ? pv.name : entry.provider_id || '自定义');
    }
    if (entry && entry.plan) bits.push(PLAN_CN[entry.plan] || entry.plan);
    if (entry && entry.api_key_set === false) bits.push('无密钥');
    modelProv.textContent = bits.join(' · ');
    modelBtn.dataset.tone = unusable ? 'warn' : '';
  }

  function fetchScope() {
    const entry = activeEntry();
    return entry
      ? [
          entry.id,
          entry.provider_id || '',
          entry.plan || '',
          entry.base_url || '',
        ].join('|')
      : '';
  }

  function paintModelList() {
    modelList.replaceChildren();
    const active = activeEntry();
    const activeId = active ? active.id : '';
    modelsList.forEach((entry) => {
      const b = el('button', 'plus-item');
      b.type = 'button';
      const isCur = entry.id === activeId;
      if (isCur) b.setAttribute('aria-current', 'true');
      const pv = PROVIDERS.find((x) => x.id === entry.provider_id);
      const vendorName = pv ? pv.name : entry.provider_id || '自定义';
      b.appendChild(el('span', null, entry.model || entry.id));
      const subParts = [vendorName];
      if (entry.is_default) subParts.push('默认');
      if (entry.is_fast) subParts.push('辅助');
      if (entry.api_key_set === false) subParts.push('无密钥');
      b.appendChild(
        el('span', 'plus-sub', isCur ? '使用中' : subParts.join(' · ')),
      );
      b.disabled = isCur;
      b.addEventListener('click', () => switchModel(entry.id));
      modelList.appendChild(b);
    });
    const configured = new Set(modelsList.map((x) => x.model));
    const extra =
      fetchedFor === fetchScope()
        ? fetched.filter((m) => !configured.has(m))
        : [];
    if (extra.length) {
      modelList.appendChild(
        el('div', 'cp-pop-note', '厂商账号里还有这些模型，点一下换上去：'),
      );
      extra.forEach((name) => {
        const b = el('button', 'plus-item');
        b.type = 'button';
        b.appendChild(el('span', null, name));
        b.appendChild(
          el(
            'span',
            'plus-sub',
            active ? '拉取到的模型' : '先添加一个模型条目',
          ),
        );
        b.disabled = !active;
        b.addEventListener('click', () => useFetchedModel(name));
        modelList.appendChild(b);
      });
    }
    if (!modelsList.length && !extra.length) {
      modelList.appendChild(
        el(
          'div',
          'cp-pop-note',
          '本机还没有已配置的模型。去设置里添加一个，或拉取厂商模型列表。',
        ),
      );
    }
  }

  async function switchModel(id) {
    closeAll();
    const prevName = liveModel;
    const prevId = liveModelId;
    const entry = modelsList.find((x) => x.id === id);
    if (entry) {
      liveModelId = entry.id;
      liveModel = entry.model || entry.id;
    }
    paintModelChip();
    paintModelList();
    try {
      const r = await api(
        'POST',
        `/api/models/${encodeURIComponent(id)}/activate`,
      );
      const active = r && r.active;
      if (r && Array.isArray(r.models)) modelsList = r.models;
      if (active) {
        liveModelId = active.id || id;
        liveModel = active.model || liveModelId;
        if (llmCfg) {
          llmCfg.provider = active.provider_id || llmCfg.provider;
          llmCfg.model = active.model || llmCfg.model;
          llmCfg.api_key_set = active.api_key_set;
        }
        PROVIDER = active.provider_id || PROVIDER;
        API_KEY_SET = !!active.api_key_set;
      }
      toast(`已切到 ${liveModel || id}，下一个任务开始用它`, 'success');
    } catch (err) {
      liveModel = prevName;
      liveModelId = prevId;
      paintModelChip();
      toast(`切换模型失败：${err.message}`, 'error');
    }
    paintModelList();
  }

  async function useFetchedModel(name) {
    const entry = activeEntry();
    closeAll();
    if (!entry || !entry.id) {
      toast('先添加一个模型条目，再从拉取结果里切换', 'info');
      return;
    }
    try {
      const r = await api(
        'PUT',
        `/api/models/${encodeURIComponent(entry.id)}`,
        {
          name: entry.name || entry.model || name,
          provider_id: entry.provider_id || '',
          plan: entry.plan || '',
          protocol: entry.protocol || '',
          base_url: entry.base_url || '',
          model: name,
          is_default: !!entry.is_default,
          is_fast: !!entry.is_fast,
        },
      );
      if (r && Array.isArray(r.models)) modelsList = r.models;
      if (r && r.model) {
        liveModelId = r.model.id || entry.id;
        liveModel = r.model.model || name;
      }
      paintModelChip();
      toast(`已切到 ${liveModel || name}，下一个任务开始用它`, 'success');
    } catch (err) {
      paintModelChip();
      toast(`切换模型失败：${err.message}`, 'error');
    }
    if (!modelPop.hidden) paintModelList();
  }

  modelFetchBtn.addEventListener('click', async () => {
    modelFetchBtn.disabled = true;
    const old = modelFetchBtn.textContent;
    modelFetchBtn.textContent = '拉取中…';
    fetched = [];
    fetchedFor = '';
    try {
      const r = await api('POST', '/api/llm/models', {});
      if (r.ok && Array.isArray(r.models)) {
        fetched = r.models.map((m) => m.id).filter(Boolean);
        fetchedFor = fetchScope();
        toast(
          `已拉取 ${r.count || fetched.length} 个模型，点一下就切`,
          'success',
        );
      } else {
        toast(
          (LLM_TEST_HINTS[r.kind] || '拉取失败') +
            (r.message ? `（${r.message}）` : ''),
          'error',
        );
      }
    } catch (err) {
      toast(`拉取失败：${err.message}`, 'error');
    } finally {
      modelFetchBtn.disabled = false;
      modelFetchBtn.textContent = old;
      paintModelList();
    }
  });

  $('#cp-model-goto').addEventListener('click', () => {
    closeAll();
    showView('settings');
    switchSettingsTab('llm');
  });

  const kTok = (n) => (n >= 1000 ? Math.round(n / 1000) + 'k' : String(n || 0));

  const windowSourceLabel = {
    manual: '你手填的',
    table: '内置表',
    default: '兜底值',
  };

  function paintMeter(ctx) {
    if (!ctx || typeof ctx.window_pct !== 'number') {
      pctEl.textContent = '—';
      ctxBtn.dataset.ready = 'false';
      meterFill.style.width = '0%';
      delete meterFill.dataset.level;
      badge.hidden = true;
      ctxBtn.title = '上下文窗口读数不可用';
      return;
    }
    const pct = ctx.window_pct;
    ctxBtn.dataset.ready = 'true';
    meterFill.style.width = pct + '%';
    meterFill.dataset.level = pct >= 90 ? 'high' : pct >= 60 ? 'warn' : 'fresh';
    pctEl.textContent = pct + '%';
    badge.hidden = !ctx.overflow;
    badge.textContent = String(ctx.overflow || 0);
    badge.title = ctx.overflow ? `待压缩 ${ctx.overflow} 轮` : '';
    ctxBtn.dataset.full = pct >= 100 ? 'true' : 'false';
    const src = windowSourceLabel[ctx.window_source] || '来源未知';
    ctxBtn.title =
      (ctx.enabled ? '' : '自动压缩已关闭 · ') +
      `上下文窗口占用 ${pct}%（模型窗口 ${kTok(ctx.window_tokens)}，${src}；` +
      `最近一次请求 ${ctx.prompt_tokens} tokens${ctx.prompt_estimated ? '，估算' : ''}）`;
  }

  function paintContextPanel(ctx) {
    if (!ctx) return;
    if (ctx.enabled) delete ctxRead.dataset.off;
    else ctxRead.dataset.off = 'true';
    const saved =
      ctx.est_tokens_saved > 0
        ? ` · 累计已省约 ${ctx.est_tokens_saved} tokens`
        : '';
    const bar = $('#cp-context-bar');
    const pct = ctx.window_pct || 0;
    if (bar) {
      bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
      bar.dataset.level = pct >= 90 ? 'high' : pct >= 60 ? 'warn' : 'fresh';
    }
    const src = windowSourceLabel[ctx.window_source] || '来源未知';
    ctxRead.textContent = ctx.enabled
      ? `占用 ${pct}% · 模型窗口 ${kTok(ctx.window_tokens)}（${src}，${ctx.window_note || ''}）` +
        ` · 最近一次请求 ${ctx.prompt_tokens} tokens${ctx.prompt_estimated ? '（估算）' : ''}` +
        ` · 下一轮带 ${ctx.carry_turns} 轮最近对话` +
        ` · 短期窗口 ${ctx.short_turns}/${ctx.short_cap} 轮，待压缩 ${ctx.overflow} 轮${saved}`
      : `自动压缩已关闭：短期窗口 ${ctx.short_turns}/${ctx.short_cap} 轮，窗口外的对话不会被摘要接住，水位越线时也不会自动收紧`;
    const note = $('#cp-context-note');
    if (note && typeof ctx.compress_end_pct === 'number') {
      note.textContent =
        '占用是「最近一次请求的输入 ÷ 模型窗口」。溢出窗口的旧对话随时汇总成摘要，不会丢；' +
        `占用到 ${ctx.compress_end_pct}%（任务已结束）或 ${ctx.compress_mid_pct}%（任务进行中）时会自动收紧下一轮携带的对话，压完接着把任务做完。`;
    }
  }

  compressBtn.addEventListener('click', async () => {
    compressBtn.disabled = true;
    try {
      const { compressed, context } = await api(
        'POST',
        '/api/context/compress',
      );
      toast(
        compressed ? '已压缩早期上下文' : '没有待压缩的早期对话',
        compressed ? 'success' : 'info',
      );
      renderContext(context);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      compressBtn.disabled = false;
    }
  });

  $('#cp-context-goto').addEventListener('click', () => {
    closeAll();
    showView('settings');
    switchSettingsTab('memory');
  });

  return {
    model: (s) => {
      if (s && s.llm) llmCfg = s.llm;
      loadModels().then(() => {
        paintModelChip();
        if (!modelPop.hidden) paintModelList();
      });
    },
    context: (ctx) => {
      lastCtx = ctx;
      paintMeter(ctx);
      if (!ctxPop.hidden) paintContextPanel(ctx);
    },
    live: (id) => {
      if (!id) return;
      liveModel = id;
      if (modelsList.length === 0) {
        loadModels().then(() => {
          paintModelChip();
          if (!modelPop.hidden) paintModelList();
        });
      } else {
        paintModelChip();
        if (!modelPop.hidden) paintModelList();
      }
    },
  };
})();

setInterval(() => {
  fetch('/api/heartbeat', { method: 'POST' }).catch(() => {});
}, 5000);

const GO_SOURCE_LABEL = {
  PATH: '系统 PATH',
  'common-path': '常见安装目录',
  GOROOT: 'GOROOT 环境变量',
  'user-specified': '你指定的路径',
  'gleam-managed': 'Gleam 自带（tools/go）',
};
function goSourceText(code) {
  if (!code) return '系统 PATH';
  return GO_SOURCE_LABEL[code] || code;
}

async function loadGoStatus(customPath) {
  const body = $('#go-status-body');
  if (!body) return;
  body.innerHTML = '<div class="skeleton" style="height:48px"></div>';
  try {
    const url = customPath
      ? '/api/go-status?path=' + encodeURIComponent(customPath)
      : '/api/go-status';
    const st = await api('GET', url);
    renderGoStatus(st);
  } catch (err) {
    body.innerHTML =
      '<p class="field-hint" style="color:var(--color-destructive);">检测失败：' +
      esc(err.message) +
      '</p>';
  }
}

function renderGoStatus(st) {
  const body = $('#go-status-body');
  if (!body) return;
  if (st.found) {
    body.innerHTML =
      '<div class="row" style="padding: var(--space-3) 0; align-items:center;">' +
      '<div class="row-main"><div class="row-title" style="color: var(--color-accent);">' +
      ICONS.check +
      ' Go 已检测到</div>' +
      '<div class="row-sub">' +
      esc(st.version || st.path) +
      '</div>' +
      '<div class="row-sub">来源: ' +
      esc(goSourceText(st.source)) +
      ' · ' +
      esc(st.root || st.bin_dir || '') +
      '</div></div></div>';
  } else {
    body.innerHTML =
      '<div class="row" style="padding: var(--space-3) 0; align-items:center;">' +
      '<div class="row-main"><div class="row-title">' +
      ICONS.alert +
      ' 未检测到 Go 工具链</div>' +
      '<div class="row-sub">构建技能插件、从源码编译 Gleam 需要 Go 1.22+。请在下方填写路径或运行安装脚本。</div></div>' +
      '<button class="btn btn-primary btn-sm" id="go-install-btn">安装 Go</button></div>';
    const ib = $('#go-install-btn');
    if (ib) ib.addEventListener('click', () => installGoGuided());
  }
}

async function installGoGuided() {
  Modal.open('安装 Go 工具链', (box) => {
    const wrap = el('div');
    wrap.innerHTML =
      '<p class="field-hint" style="margin: 0 0 var(--space-3);">' +
      'Gleam 会依次尝试国内镜像拉取 Go 1.23.4（约 80MB），校验官方 sha256 后解压到 ' +
      'Gleam 自己的 <code class="inline-code">tools/go</code> 目录，不动机器全局 PATH。</p>' +
      '<p class="field-hint" style="margin: 0 0 var(--space-3);">也可以手动装好 Go 后，在下方填写路径检测。</p>';
    box.appendChild(wrap);
    const actions = el('div', 'modal-actions');
    const cancel = el('button', 'btn btn-secondary', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', Modal.close);
    const install = el(
      'button',
      'btn btn-primary',
      ICONS.zap + ' 自动下载安装',
    );
    install.type = 'button';
    install.addEventListener('click', async () => {
      install.innerHTML = ICONS.spinner + ' 下载并解压中…';
      install.disabled = true;
      try {
        const res = await api('POST', '/api/go-status/install', {});
        if (res.found) {
          renderGoStatus(res);
          toast('Go 已就绪：' + (res.version || ''), 'success', 6000);
          Modal.close();
        } else if (res.message) {
          wrap.innerHTML =
            '<div class="callout callout--warn" style="margin: 0 0 var(--space-3);">' +
            ICONS.alert +
            '<div><div class="row-title">自动安装没成功</div>' +
            '<div class="row-sub">' +
            esc(res.message) +
            '</div></div></div>' +
            '<ol style="margin: 0 0 var(--space-3) var(--space-4); padding-left: var(--space-4); line-height: 2;">' +
            '<li>检查网络或代理后点「重试」；也可以换一个镜像源再试。</li>' +
            '<li>或跑安装脚本：<br><code class="inline-code">powershell -ExecutionPolicy Bypass -File scripts/install.ps1</code></li>' +
            '<li>或手动下载 Go：<br><a href="' +
            esc(res.download || 'https://go.dev/dl/') +
            '" target="_blank" style="color:var(--color-accent);">' +
            esc(res.download || 'https://go.dev/dl/') +
            '</a></li>' +
            '<li>装好后在下方填路径点「检测」</li>' +
            '</ol>';
          const pathDiv = el('div', 'field');
          pathDiv.innerHTML =
            '<label class="field-label" for="go-path-input2">Go 安装路径</label>' +
            '<div style="display:flex; gap: var(--space-2);">' +
            '<input class="input" id="go-path-input2" placeholder="C:\\Go">' +
            '<button class="btn btn-primary btn-sm" id="go-path-check2">检测</button></div>';
          wrap.appendChild(pathDiv);
          $('#go-path-check2').addEventListener('click', async () => {
            const p = $('#go-path-input2').value.trim();
            if (!p) return;
            try {
              const st = await api(
                'GET',
                '/api/go-status?path=' + encodeURIComponent(p),
              );
              if (st.found) {
                renderGoStatus(st);
                toast('Go 检测成功！', 'success');
                Modal.close();
              } else {
                toast('未在此路径找到 go.exe，请检查路径', 'error');
              }
            } catch (e) {
              toast(e.message, 'error');
            }
          });
          toast(res.message, 'info', 6000);
        }
      } catch (err) {
        toast('操作失败：' + err.message, 'error');
      } finally {
        install.disabled = false;
        install.innerHTML = ICONS.zap + ' 重试';
      }
    });
    actions.appendChild(cancel);
    actions.appendChild(install);
    box.appendChild(actions);
  });
}

$('#go-path-check')?.addEventListener('click', () => {
  const p = $('#go-path-input').value.trim();
  loadGoStatus(p);
});
$('#go-path-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const p = $('#go-path-input').value.trim();
    loadGoStatus(p);
  }
});

function wsShort(path) {
  if (!path) return '不指定工作区';
  const parts = String(path)
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

async function loadWorkspace() {
  try {
    const ws = await api('GET', '/api/workspace');
    renderWorkspace(ws);
  } catch {}
}

function renderWorkspace(ws) {
  const path = (ws && ws.workspace) || '';
  const branch = (ws && ws.git_branch) || '';
  const label = path ? '工作区 · ' + wsShort(path) : '不指定工作区';
  const foot = $('#composer-ws-text');
  if (foot) {
    foot.textContent = label;
    foot.title = path;
  }
  const chipBtn = $('#composer-ws');
  if (chipBtn) chipBtn.classList.toggle('composer-foot--active', !!path);
  const branchWrap = $('#composer-ws-branch');
  const branchText = $('#composer-ws-branch-text');
  if (branchWrap && branchText) {
    branchWrap.hidden = !branch;
    branchText.textContent = branch;
  }
}

async function chooseWorkspace(path) {
  try {
    const ws = await api('POST', '/api/workspace', { path });
    renderWorkspace(ws);
    toast(`工作区已切换：${wsShort(ws.workspace)}`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function clearWorkspace() {
  try {
    const ws = await api('POST', '/api/workspace/clear');
    renderWorkspace(ws);
    toast('已改为不指定工作区', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function closeWorkspaceMenu() {
  const m = document.getElementById('ws-menu');
  if (m) m.remove();
  const btn = $('#composer-ws');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  document.removeEventListener('mousedown', onWsMenuOutside, true);
  document.removeEventListener('keydown', onWsMenuKey, true);
}
function onWsMenuOutside(e) {
  const m = document.getElementById('ws-menu');
  if (m && !m.contains(e.target) && !e.target.closest('#composer-ws'))
    closeWorkspaceMenu();
}
function onWsMenuKey(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeWorkspaceMenu();
  }
}
Popovers.register('ws', closeWorkspaceMenu);

async function openWorkspaceMenu() {
  const btn = $('#composer-ws');
  if (!btn) return;
  if (document.getElementById('ws-menu')) {
    closeWorkspaceMenu();
    return;
  }

  let ws = { workspace: '', recents: [], git_branch: '' };
  try {
    ws = await api('GET', '/api/workspace');
  } catch {}

  const menu = el('div', 'ws-menu');
  menu.id = 'ws-menu';
  menu.setAttribute('role', 'menu');

  const cur = ws.workspace ? wsShort(ws.workspace) : '不指定工作区';
  const head = el('div', 'ws-menu-head');
  head.innerHTML = `<div class="ws-menu-label">当前工作区</div><div class="ws-menu-current">${esc(cur)}</div>`;
  menu.appendChild(head);

  const recents = (ws.recents || []).filter((r) => r !== ws.workspace);
  if (recents.length) {
    menu.appendChild(el('div', 'ws-menu-label ws-menu-label--sep', '历史'));
    recents.forEach((r) => {
      const row = el('button', 'ws-menu-item');
      row.type = 'button';
      row.setAttribute('role', 'menuitem');
      row.innerHTML =
        `<span class="ws-menu-ico">${WS_ICON.folder}</span>` +
        `<span class="ws-menu-main"><span class="ws-menu-name">${esc(wsShort(r))}</span>` +
        `<span class="ws-menu-sub">${esc(r)}</span></span>`;
      row.addEventListener('click', () => {
        closeWorkspaceMenu();
        chooseWorkspace(r);
      });
      menu.appendChild(row);
    });
  }

  const mkAction = (icon, name, sub, fn) => {
    const b = el('button', 'ws-menu-item ws-menu-item--action');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.innerHTML =
      `<span class="ws-menu-ico">${icon}</span>` +
      `<span class="ws-menu-main"><span class="ws-menu-name">${esc(name)}</span>` +
      (sub ? `<span class="ws-menu-sub">${esc(sub)}</span>` : '') +
      '</span>';
    b.addEventListener('click', fn);
    return b;
  };

  menu.appendChild(el('div', 'ws-menu-sep'));
  menu.appendChild(
    mkAction(WS_ICON.folderAdd, '新建工作区…', '选一个文件夹作为工作区', () => {
      closeWorkspaceMenu();
      openNewWorkspaceDialog();
    }),
  );
  if (ws.workspace) {
    menu.appendChild(
      mkAction(WS_ICON.none, '不指定工作区', '文件操作不受工作区限制', () => {
        closeWorkspaceMenu();
        clearWorkspace();
      }),
    );
  }

  document.body.appendChild(menu);
  btn.setAttribute('aria-expanded', 'true');
  Popovers.closeOthers('ws');
  anchorPopover(menu, btn, 6);

  document.addEventListener('mousedown', onWsMenuOutside, true);
  document.addEventListener('keydown', onWsMenuKey, true);
}

const WS_ICON = {
  folder:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
  folderAdd:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M12 11v5M9.5 13.5h5"/></svg>',
  none: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 8.5 7 7M15.5 8.5l-7 7"/></svg>',
};

const WS_ICON_MARKUP = [
  '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
  '<path d="M4 8h13v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/>',
  '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  '<path d="M3.5 8 12 4l8.5 4v8L12 20l-8.5-4z"/><path d="M3.5 8 12 12l8.5-4M12 12v8"/>',
  '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  '<path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9c0 5-12 3-12 8"/>',
  '<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/>',
  '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.4"/>',
  '<path d="M9.5 4h5v2.5h2.5V12h-2.5v2.5h-5V12H7V6.5h2.5z"/>',
  '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 3v-4.6A7.5 7.5 0 1 1 20 11.5z"/>',
  '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 14.5a4 4 0 0 0 6.4 0"/><path d="M9.5 9.8h.01M14.5 9.8h.01"/>',
  '<path d="M12 3a9 9 0 1 0 0 18 1.7 1.7 0 0 0 1.3-2.8 1.7 1.7 0 0 1 1.3-2.8h1.8A5.6 5.6 0 0 0 22 9.8C22 6 17.5 3 12 3z"/>',
  '<path d="M9.5 14h5l.5 4H9zM10.5 14V9.5a1.5 1.5 0 0 1 3 0V14M12 4v1.5"/>',
  '<path d="M10 3v6l-4.5 8A2 2 0 0 0 7.2 20h9.6a2 2 0 0 0 1.7-3L14 9V3M9 3h6"/>',
  '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
  '<path d="M4 5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M14 3v6h6"/>',
  '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5z"/><circle cx="12" cy="12" r="3"/>',
  '<path d="m12 3 2.6 5.6 6.1.8-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.4l6.1-.8z"/>',
];
const WS_COLORS = [
  '#2f6b4f',
  '#3aa46a',
  '#3b78d8',
  '#e0912f',
  '#e0524f',
  '#d5529b',
  '#7d5bd6',
  '#4a63c8',
  '#e0a52f',
  '#dd7a45',
  '#2fa79b',
  '#3b8fd8',
  '#6b7280',
  '#26292e',
  '#9a7fe0',
  '#4f9e6b',
];

function wsMetaStore() {
  try {
    return (
      JSON.parse(localStorage.getItem('gleam.workspace.meta') || '{}') || {}
    );
  } catch {
    return {};
  }
}
function wsMetaOf(path) {
  return wsMetaStore()[path] || {};
}
function saveWsMeta(path, patch) {
  try {
    const all = wsMetaStore();
    all[path] = Object.assign({}, all[path], patch);
    localStorage.setItem('gleam.workspace.meta', JSON.stringify(all));
  } catch {}
}

function openNewWorkspaceDialog() {
  Modal.open('新建工作区', (box) => {
    let picked = '';
    let touchedName = false;
    let iconIdx = -1;
    let colorIdx = 0;

    const wrap = el('div', 'wsnew');
    wrap.innerHTML =
      '<div class="wsnew-field">' +
      '<div class="wsnew-label-row"><span class="wsnew-label">源文件夹</span>' +
      '<button type="button" class="wsnew-add" id="wsnew-add" hidden>+ 添加</button></div>' +
      '<div id="wsnew-src"></div>' +
      '</div>' +
      '<div class="wsnew-field">' +
      '<label class="wsnew-label" for="wsnew-name">工作区名称</label>' +
      '<input class="input wsnew-input" id="wsnew-name" type="text" placeholder="输入名称..." autocomplete="off">' +
      '</div>' +
      '<div class="wsnew-field">' +
      '<div class="wsnew-label">工作区图标</div>' +
      '<div class="wsnew-icons" id="wsnew-icons" role="radiogroup" aria-label="工作区图标"></div>' +
      '</div>' +
      '<div class="wsnew-field">' +
      '<div class="wsnew-label">工作区颜色</div>' +
      '<div class="wsnew-colors" id="wsnew-colors" role="radiogroup" aria-label="工作区颜色"></div>' +
      '</div>';
    box.appendChild(wrap);

    const actions = el('div', 'modal-actions');
    const cancel = el('button', 'btn btn-secondary', '取消');
    cancel.type = 'button';
    const create = el('button', 'btn btn-primary', '创建');
    create.type = 'button';
    create.disabled = true;
    actions.appendChild(cancel);
    actions.appendChild(create);
    box.appendChild(actions);

    const srcBox = $('#wsnew-src');
    const addBtn = $('#wsnew-add');
    const nameInput = $('#wsnew-name');

    const iconsBox = $('#wsnew-icons');
    WS_ICON_MARKUP.forEach((mk, i) => {
      const b = el('button', 'wsnew-icon');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.innerHTML =
        '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" ' +
        'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        mk +
        '</svg>';
      b.addEventListener('click', () => {
        iconIdx = i;
        paintIcons();
      });
      iconsBox.appendChild(b);
    });
    function paintIcons() {
      [...iconsBox.children].forEach((b, i) =>
        b.setAttribute('aria-checked', String(i === iconIdx)),
      );
    }

    const colorBox = $('#wsnew-colors');
    WS_COLORS.forEach((c, i) => {
      const b = el('button', 'wsnew-color');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.style.setProperty('--c', c);
      b.innerHTML = '<span></span>';
      b.addEventListener('click', () => {
        colorIdx = i;
        paintColors();
      });
      colorBox.appendChild(b);
    });
    function paintColors() {
      [...colorBox.children].forEach((b, i) =>
        b.setAttribute('aria-checked', String(i === colorIdx)),
      );
    }

    function paintSrc() {
      if (!picked) {
        addBtn.hidden = true;
        srcBox.innerHTML =
          '<button type="button" class="wsnew-drop" id="wsnew-drop">' +
          '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M12 11v5M9.5 13.5h5"/></svg>' +
          '<span>点击添加可读写文件夹</span></button>';
        srcBox
          .querySelector('#wsnew-drop')
          .addEventListener('click', pickFolder);
      } else {
        addBtn.hidden = false;
        srcBox.innerHTML =
          '<div class="wsnew-chip">' +
          '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>' +
          '<span class="wsnew-chip-name">' +
          esc(wsShort(picked)) +
          '</span>' +
          '<span class="wsnew-chip-badge">可读写</span>' +
          '<button type="button" class="wsnew-chip-x" id="wsnew-chip-x" aria-label="移除该文件夹">✕</button></div>';
        srcBox.querySelector('#wsnew-chip-x').addEventListener('click', () => {
          picked = '';
          paintSrc();
        });
      }
      create.disabled = !picked;
    }

    async function pickFolder() {
      const d = window.gleamDesktop;
      if (!d || typeof d.showOpenDialog !== 'function') {
        toast('这里没有系统文件夹选择器，请在桌面应用里新建工作区。', 'info');
        return;
      }
      let paths = [];
      try {
        paths = await d.showOpenDialog({
          properties: ['openDirectory', 'createDirectory'],
          title: '选择工作区文件夹',
        });
      } catch (err) {
        toast('打开系统选择器失败：' + err.message, 'error');
        return;
      }
      const p = Array.isArray(paths) ? paths[0] : paths;
      if (!p) return;
      picked = p;
      if (!touchedName) nameInput.value = wsShort(p);
      const meta = wsMetaOf(p);
      if (typeof meta.icon === 'number') iconIdx = meta.icon;
      if (typeof meta.color === 'number') colorIdx = meta.color;
      paintIcons();
      paintColors();
      paintSrc();
    }

    addBtn.addEventListener('click', pickFolder);
    nameInput.addEventListener('input', () => {
      touchedName = true;
    });
    cancel.addEventListener('click', () => Modal.settle(() => {}));
    create.addEventListener('click', async () => {
      if (!picked) return;
      const wsName = nameInput.value.trim() || wsShort(picked);
      saveWsMeta(picked, {
        icon: iconIdx,
        color: colorIdx,
        name: wsName,
      });
      Modal.settle(() => {});
      try {
        const view = await api('POST', '/api/spaces', {
          name: wsName,
          path: picked,
        });
        spaceState.activeId = view.active_id || spaceState.activeId;
        spaceState.spaces = view.spaces || [];
        if (view.workspace) renderWorkspace({ workspace: view.workspace });
        await loadConvoList(currentConvo && currentConvo.id);
        toast(`工作区已创建：${wsName}`, 'success');
      } catch (err) {
        toast(`创建失败：${err.message}`, 'error');
      }
    });

    paintIcons();
    paintColors();
    paintSrc();
  });
}

$('#composer-ws').addEventListener('click', () => openWorkspaceMenu());
function openWorkspaceDialog() {
  openWorkspaceMenu();
}

let currentConvo = null;
let viewingConvo = false;
let convoLoadSeq = 0;
const convoLive = new Map();
// Terminal task IDs seen on this page (bounded). The submit HTTP response can
// arrive after the completed event; the response path consults this so it does
// not resurrect a running card or conversation bubble.
const finishedTasks = new Map();
const FINISHED_TASK_CAP = 200;
let taskCompletionVersion = 0;
function markTaskFinished(taskID, status) {
  if (!taskID || !status || status === 'running') return;
  if (finishedTasks.get(taskID) !== status) taskCompletionVersion++;
  finishedTasks.delete(taskID);
  finishedTasks.set(taskID, status);
  while (finishedTasks.size > FINISHED_TASK_CAP) {
    finishedTasks.delete(finishedTasks.keys().next().value);
  }
}

function isTaskFinished(taskID) {
  const status = tasks.get(taskID)?.info.status;
  return finishedTasks.has(taskID) || !!(status && status !== 'running');
}

const CONVO_ICONS = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
  del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
};

async function ensureConvo() {
  if (currentConvo) return currentConvo;
  const c = await api('POST', '/api/conversations', {
    space_id:
      (typeof spaceState !== 'undefined' && spaceState.activeId) || 'default',
  });
  currentConvo = c;
  await enterConvoView(c, { create: true });
  return c;
}

const spaceState = { activeId: 'default', spaces: [], workspace: '' };
const SPACE_EXPAND_KEY = 'gleam.space.expanded';

const SPACE_ICONS = {
  chevron:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
  del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

function loadExpandedSpaces() {
  try {
    const raw = localStorage.getItem(SPACE_EXPAND_KEY);
    return raw === null ? null : new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}
function saveExpandedSpaces(set) {
  try {
    localStorage.setItem(SPACE_EXPAND_KEY, JSON.stringify([...set]));
  } catch {}
}

async function loadSpaces() {
  try {
    const view = await api('GET', '/api/spaces');
    spaceState.activeId = view.active_id || 'default';
    spaceState.spaces = view.spaces || [];
    spaceState.workspace = view.workspace || '';
    if (view.workspace) renderWorkspace({ workspace: view.workspace });
  } catch {
    spaceState.spaces = [];
  }
  return spaceState;
}

let convoListSeq = 0;
async function loadConvoList(activeId) {
  const root = $('#convo-list');
  // Two refreshes can overlap (task completion + manual navigation). Build the
  // new list off-document and let only the latest call publish it; clearing
  // before the await let both append and produced duplicate space groups.
  const seq = ++convoListSeq;

  await loadSpaces();
  let items = [];
  try {
    const res = await api('GET', '/api/conversations');
    items = res.conversations || [];
  } catch {
    items = [];
  }
  if (seq !== convoListSeq) return;

  const bySpace = new Map();
  spaceState.spaces.forEach((sp) => bySpace.set(sp.id, []));
  items.forEach((it) => {
    const sid = it.space_id || 'default';
    if (!bySpace.has(sid)) bySpace.set(sid, []);
    bySpace.get(sid).push(it);
  });

  const frag = document.createDocumentFragment();
  if (!spaceState.spaces.length) {
    frag.appendChild(el('div', 'convo-empty', '还没有空间'));
    root.replaceChildren(frag);
    return;
  }

  let expanded = loadExpandedSpaces();
  if (expanded === null) {
    expanded = new Set(spaceState.activeId ? [spaceState.activeId] : []);
    saveExpandedSpaces(expanded);
  }
  const currentConvoId = activeId || (currentConvo && currentConvo.id);

  spaceState.spaces.forEach((sp) => {
    const list = bySpace.get(sp.id) || [];
    const isActive = sp.id === spaceState.activeId;
    const open = expanded.has(sp.id);
    frag.appendChild(
      spaceGroupEl(sp, list, { open, active: isActive, currentConvoId }),
    );
  });
  root.replaceChildren(frag);
  paintConvoStatus();
}

function spaceGroupEl(sp, list, opts) {
  const group = el(
    'div',
    'space-group' + (opts.open ? ' open' : '') + (opts.active ? ' active' : ''),
  );
  group.dataset.spaceId = sp.id;

  const head = el('div', 'space-group-head');
  head.title = sp.path ? `绑定文件夹：${sp.path}` : sp.name;
  const toggle = el('button', 'space-group-toggle');
  toggle.type = 'button';

  const chevron = el('span', 'space-chevron');
  chevron.innerHTML = SPACE_ICONS.chevron;
  const dot = el('span', 'space-dot');
  const name = el('span', 'space-name', sp.name || '未命名空间');
  const count = el('span', 'space-count', String(list.length));

  const ops = el('span', 'space-group-ops');
  const addBtn = el('button', 'space-op');
  addBtn.type = 'button';
  addBtn.innerHTML = SPACE_ICONS.add;
  addBtn.title = '在此空间新建对话';
  addBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startNewConvo(sp.id);
  });
  const editBtn = el('button', 'space-op');
  editBtn.type = 'button';
  editBtn.innerHTML = SPACE_ICONS.edit;
  editBtn.title = '重命名空间';
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    renameSpace(sp.id, sp.name);
  });
  ops.appendChild(addBtn);
  ops.appendChild(editBtn);
  if (!sp.is_default) {
    const delBtn = el('button', 'space-op');
    delBtn.type = 'button';
    delBtn.innerHTML = SPACE_ICONS.del;
    delBtn.title = '删除空间（对话移入默认空间）';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSpace(sp.id, sp.name, list.length);
    });
    ops.appendChild(delBtn);
  }

  toggle.appendChild(chevron);
  toggle.appendChild(dot);
  toggle.appendChild(name);
  toggle.appendChild(count);
  head.appendChild(toggle);
  head.appendChild(ops);

  const body = el('div', 'space-group-body');
  if (list.length) {
    list.forEach((it) =>
      body.appendChild(convoItemEl(it, it.id === opts.currentConvoId)),
    );
  } else {
    body.appendChild(el('div', 'space-group-empty', '暂无对话'));
  }

  head.addEventListener('click', () => toggleSpace(sp.id, group));

  group.appendChild(head);
  group.appendChild(body);
  return group;
}

async function toggleSpace(spaceId, groupEl) {
  const expanded = loadExpandedSpaces() || new Set();
  const willOpen = !groupEl.classList.contains('open');
  if (willOpen) {
    groupEl.classList.add('open');
    expanded.add(spaceId);
  } else {
    groupEl.classList.remove('open');
    expanded.delete(spaceId);
  }
  saveExpandedSpaces(expanded);

  if (spaceId !== spaceState.activeId) {
    try {
      const view = await api(
        'POST',
        `/api/spaces/${encodeURIComponent(spaceId)}/activate`,
      );
      spaceState.activeId = view.active_id || spaceId;
      if (view.workspace) renderWorkspace({ workspace: view.workspace });
      await loadConvoList(currentConvo && currentConvo.id);
    } catch (err) {
      toast(`切换空间失败：${err.message}`, 'error');
    }
  }
}

async function renameSpace(id, oldName) {
  Modal.open('重命名微光空间', (box) => {
    const input = document.createElement('input');
    input.className = 'input';
    input.type = 'text';
    input.value = oldName || '';
    input.maxLength = 30;
    box.appendChild(input);
    const actions = el('div', 'modal-actions');
    const cancel = el('button', 'btn btn-secondary', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', Modal.close);
    const ok = el('button', 'btn btn-primary', '保存');
    ok.type = 'button';
    ok.addEventListener('click', async () => {
      const name = input.value.trim();
      if (!name) {
        toast('名称不能为空', 'info');
        return;
      }
      try {
        const view = await api(
          'PATCH',
          `/api/spaces/${encodeURIComponent(id)}`,
          { name },
        );
        spaceState.spaces = view.spaces || spaceState.spaces;
        Modal.close();
        await loadConvoList(currentConvo && currentConvo.id);
        toast('空间已重命名', 'success');
      } catch (err) {
        toast(`重命名失败：${err.message}`, 'error');
      }
    });
    actions.appendChild(cancel);
    actions.appendChild(ok);
    box.appendChild(actions);
    setTimeout(() => input.focus(), 50);
  });
}

async function deleteSpace(id, name, count) {
  const msg =
    count > 0
      ? `删除空间「${name}」？其中 ${count} 个对话会移入「默认空间」，不会丢失。`
      : `确定删除空间「${name}」？`;
  if (!(await confirmModal(msg, '删除空间', { okText: '删除', danger: true })))
    return;
  try {
    const view = await api('DELETE', `/api/spaces/${encodeURIComponent(id)}`);
    spaceState.activeId = view.active_id || 'default';
    spaceState.spaces = view.spaces || [];
    if (view.workspace) renderWorkspace({ workspace: view.workspace });
    await loadConvoList(currentConvo && currentConvo.id);
    toast('空间已删除，对话已移入默认空间', 'success');
  } catch (err) {
    toast(`删除失败：${err.message}`, 'error');
  }
}

$('#space-new').addEventListener('click', openNewWorkspaceDialog);

function convoItemEl(it, active) {
  const item = el('div', 'convo-item' + (active ? ' active' : ''));
  item.dataset.convoId = it.id;
  item.title = it.title;
  const open = el('button', 'convo-item-main');
  open.type = 'button';
  const title = el('span', 'convo-item-title', it.title || '新对话');
  open.appendChild(title);
  const ops = el('span', 'convo-item-ops');
  const edit = el('button', 'convo-op');
  edit.type = 'button';
  edit.innerHTML = CONVO_ICONS.edit;
  edit.title = '重命名';
  edit.addEventListener('click', (e) => {
    e.stopPropagation();
    renameConvo(it.id, it.title);
  });
  const del = el('button', 'convo-op convo-op--del');
  del.type = 'button';
  del.innerHTML = CONVO_ICONS.del;
  del.title = '删除';
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteConvo(it.id, it.title);
  });
  ops.appendChild(edit);
  ops.appendChild(del);
  item.appendChild(open);
  item.appendChild(ops);
  item.addEventListener('click', () => {
    // showView would reload the goals module and tear down thread mode just
    // before reopening another conversation, racing the switch.
    if (!(viewingConvo && $('#view-goals').classList.contains('active')))
      showView('goals');
    openConvo(it.id);
  });
  return item;
}

// The sidebar is the task record now, so each conversation carries the state of
// its latest task. Completions are the quiet default; failures, approvals and
// running work get the loud tags.
const CONVO_TAG = {
  running: { label: '处理中', tone: 'running' },
  attention: { label: '待批准', tone: 'attention' },
  failed: { label: '失败', tone: 'failed' },
  partial: { label: '部分完成', tone: 'partial' },
  cancelled: { label: '已停止', tone: 'cancelled' },
  success: { label: '成功', tone: 'success' },
};

function convoTagState(task) {
  if (approvalCardOf(task)) return 'attention';
  const status = task.info.status;
  return CONVO_TAG[status] ? status : '';
}

function paintConvoStatus() {
  const latest = new Map();
  for (const task of tasks.values()) {
    const convoId = task.info.conversation_id;
    if (!convoId) continue;
    const at =
      Date.parse(
        (task.info.result && task.info.result.finished_at) ||
          task.info.started_at ||
          '',
      ) || 0;
    const prev = latest.get(convoId);
    if (!prev || at >= prev.at) latest.set(convoId, { task, at });
  }
  document.querySelectorAll('#convo-list .convo-item').forEach((item) => {
    const hit = latest.get(item.dataset.convoId || '');
    const entry = hit && CONVO_TAG[convoTagState(hit.task)];
    if (!entry) {
      const stale = item.querySelector('.convo-status');
      if (stale) stale.remove();
      delete item.dataset.status;
      return;
    }
    let tag = item.querySelector('.convo-status');
    if (!tag) {
      tag = el('span', 'convo-status');
      const ops = item.querySelector('.convo-item-ops');
      item.insertBefore(tag, ops || null);
    }
    tag.textContent = entry.label;
    tag.dataset.status = entry.tone;
    item.dataset.status = entry.tone;
  });
}

function setThreadMode(on) {
  viewingConvo = on;
  const sec = $('#view-goals');
  sec.classList.toggle('thread-mode', on);
  sec.classList.toggle('is-home', !on);
  goalInput.placeholder = composerPlaceholder();
  // command-deck / quick-launch were retired with the old home layout (their
  // DOM is gone), so only cue-deck is looked up. Visibility has a single owner.
  cueDeckSuppressed = on;
  applyCueDeckVisibility();
}

const HOME_EMPTY = $('#goals-empty').cloneNode(true);

function resetFeedToEmpty(title, desc, opts = {}) {
  const feed = $('#goal-feed');
  if (opts.home) {
    feed.replaceChildren(HOME_EMPTY.cloneNode(true));
    return;
  }
  const empty = el('div', 'empty home-hero home-hero--task');
  empty.id = 'goals-empty';
  empty.innerHTML =
    `<h1 class="empty-title">${esc(title)}</h1><p class="empty-desc">${esc(desc)}</p>` +
    '<section class="site-tpl" aria-label="站点模板" hidden></section>';
  feed.replaceChildren(empty);
}

async function enterConvoView(c, opts = {}) {
  convoLoadSeq++;
  currentConvo = c;
  setThreadMode(true);
  $('#goals-title').textContent = c.title || '新对话';
  if (opts.create) {
    resetFeedToEmpty(
      '可以直接开口说了',
      '说出你想推进的事，Gleam 会边听边整理这轮会话的上下文。',
    );
  }
  await loadConvoList(c.id);
  refreshWorkbench();
}

async function startNewConvo(spaceId) {
  ShellLayout.closeHistory();
  const running = [...tasks.values()].filter(
    (t) => t.info.status === 'running',
  ).length;
  if (running > 0) {
    toast(`还有 ${running} 个目标正在执行，完成后再开始新对话`, 'info');
    return;
  }
  try {
    if (spaceId && spaceId !== spaceState.activeId) {
      const view = await api(
        'POST',
        `/api/spaces/${encodeURIComponent(spaceId)}/activate`,
      );
      spaceState.activeId = view.active_id || spaceId;
      if (view.workspace) renderWorkspace({ workspace: view.workspace });
    }
    convoLoadSeq++;
    currentConvo = null;
    showView('goals');
    goalInput.focus();
  } catch (err) {
    toast(`新建对话失败：${err.message}`, 'error');
  }
}

async function openConvo(id) {
  const seq = ++convoLoadSeq;
  try {
    const c = await api(
      'POST',
      `/api/conversations/${encodeURIComponent(id)}/activate`,
    );
    // A slow response must not overwrite a later click; only the latest
    // selection wins.
    if (seq !== convoLoadSeq) return;
    currentConvo = c;
    setThreadMode(true);
    $('#goals-title').textContent = c.title || '新对话';
    renderConvoMessages(c);
    // Reopening a conversation only restores archived messages. A task that is
    // still running has no assistant message yet, so rebuild its live bubble
    // (with the stop control) from the server's task list.
    void attachRunningTasksToConvo(c.id);
    await loadConvoList(c.id);
    goalInput.focus();
  } catch (err) {
    if (seq !== convoLoadSeq) return;
    toast(`打开对话失败：${err.message}`, 'error');
  }
}

async function exitConvoToWorkbench() {
  setThreadMode(false);
  currentConvo = null;
  $('#goals-title').textContent = '目标';
  tasks.clear();
  await loadGoals();
}

function renderConvoMessages(c) {
  const feed = $('#goal-feed');
  feed.innerHTML = '';
  const msgs = c.messages || [];
  if (!msgs.length) {
    resetFeedToEmpty('这是一个空对话', '在下方输入第一条消息开始。');
  } else {
    msgs.forEach((m) => feed.appendChild(convoBubble(m)));
  }
  // A reply persisted to the conversation means the task is over; its live
  // node should leave to avoid showing it twice.
  const persisted = new Set(
    msgs
      .filter((m) => m.role === 'assistant' && m.task_id)
      .map((m) => m.task_id),
  );
  for (const m of msgs) {
    if (m.role === 'assistant' && m.task_id)
      markTaskFinished(m.task_id, m.status || 'success');
  }
  for (const [taskID, live] of convoLive) {
    if (persisted.has(taskID)) {
      if (live.approvalEl) live.approvalEl.remove();
      convoLive.delete(taskID);
      continue;
    }
    if (live.convoId && live.convoId !== c.id) continue;
    if (isTaskFinished(taskID)) {
      const info = tasks.get(taskID)?.info;
      convoComplete(
        taskID,
        info?.result || {
          task_id: taskID,
          status: finishedTasks.get(taskID) || info?.status,
        },
      );
    }
    feed.appendChild(live.wrap);
    if (live.approvalEl) feed.appendChild(live.approvalEl);
  }
  scrollToBottom(false);
  refreshWorkbench();
  // Rebuilding the thread wipes the global question card: redraw from the
  // server so the task doesn't wait out the timeout.
  refreshQuestions();
}

function appendMsgActs(bodyEl, m) {
  const acts = el('div', 'msg-acts');
  if (m.mode && m.mode !== 'chat') {
    const more = el('button', 'msg-detail');
    more.type = 'button';
    more.textContent = '查看执行详情';
    more.addEventListener('click', () => openTaskDetail(m.task_id));
    acts.appendChild(more);
  }
  bodyEl.appendChild(acts);
}

function convoBubble(m) {
  const wrap = el(
    'div',
    `msg msg--${m.role === 'user' ? 'user' : 'assistant'}`,
  );
  const body = el('div', 'msg-body');
  const content = el('div', 'msg-content');
  content.innerHTML = renderMarkdown(m.content || '');
  body.appendChild(content);
  if (m.images && m.images.length) {
    const strip = el('div', 'msg-images');
    m.images.forEach((im) => {
      const img = el('img', 'msg-image');
      img.src = im.url || `data:${im.mime};base64,${im.data}`;
      img.alt = im.name || '附图';
      img.loading = 'lazy';
      strip.appendChild(img);
    });
    body.appendChild(strip);
  }
  if (m.role === 'assistant' && m.task_id) {
    appendMsgActs(body, m);
    // 历史对话重新打开时走的是归档消息渲染路径（这个函数），和实时完成
    // 路径（convoComplete）是两条不同入口——此前只有这条路径漏了对账/
    // 合同审查/跨账套勾稽三个结果面板，重新打开后它们会直接消失。
    restoreResultPanels(body, m.task_id);
  }
  if (m.role === 'assistant' && m.status && m.status !== 'success') {
    const tag = el(
      'span',
      `msg-status msg-status--${esc(m.status)}`,
      STATUS_LABEL[m.status] || m.status,
    );
    body.appendChild(tag);
  }
  wrap.appendChild(body);
  return wrap;
}

// restoreResultPanels 给归档对话里的一条助手消息补齐三个结果面板——这些
// 面板需要完整任务结果（steps、role），而历史消息对象本身只带轻量字段，
// 所以单独向 /api/goals/{taskID} 取一次已经存好的结果，不重新跑工具。
async function restoreResultPanels(bodyEl, taskID) {
  let info;
  try {
    info = await api('GET', '/api/goals/' + taskID);
  } catch {
    return;
  }
  const result = info && info.result;
  if (!result) return;
  const t = { slots: {} };
  const makeSlot = (role) => {
    const slot = el('div');
    slot.hidden = true;
    bodyEl.appendChild(slot);
    t.slots[role] = slot;
  };
  makeSlot('reconcile');
  makeSlot('legal');
  makeSlot('crosscheck');
  renderReconciliation(t, result);
  renderLegalReview(t, result);
  renderCrossCheck(t, result);
}

async function openTaskDetail(taskID) {
  try {
    const info = await api('GET', '/api/goals/' + taskID);
    Modal.open(`执行详情 · ${esc((info.goal || '').slice(0, 40))}`, (box) => {
      const meta = el('div', 'field-hint');
      const score =
        info.result && Number.isFinite(info.result.score)
          ? info.result.score
          : '—';
      meta.textContent = `${STATUS_LABEL[info.status] || info.status} · 完成度 ${score}/100`;
      box.appendChild(meta);
      if (info.result && info.result.summary) {
        const s = el('div', 'msg-content');
        s.style.margin = '8px 0';
        s.innerHTML = renderMarkdown(info.result.summary);
        box.appendChild(s);
      }
      if (info.result && info.result.error) {
        const e = el('div', 'callout callout--error', info.result.error);
        box.appendChild(e);
      }
      // The recovery buttons sit right below: the next step is said here, in
      // the same structured form the task card uses, so the two never differ.
      const next = failNextHTML(info.result);
      if (next) {
        const n = el('div', 'fail-next-block');
        n.innerHTML = next;
        box.appendChild(n);
      }
      const chSlot = el('div');
      renderChangesInto(chSlot, taskID, info.result && info.result.changes);
      box.appendChild(chSlot);
      const steps = (info.result && info.result.steps) || [];
      if (steps.length) {
        const wrap = el('details', 'tl-steps');
        wrap.innerHTML =
          '<summary class="tl-sum">执行步骤（点击展开/收起）</summary>';
        const list = el('div', 'timeline');
        steps.forEach((st) => {
          const it = el('div', 'timeline-item');
          let readable = '';
          if (typeof st.output === 'string') readable = st.output;
          else if (
            st.output &&
            typeof st.output === 'object' &&
            typeof st.output.text === 'string'
          )
            readable = st.output.text;
          it.innerHTML = `<span class="tl-kind">${esc(st.tool || '步骤')}</span>${esc(readable || st.error || st.status || '')}`;
          if (st.output != null && typeof st.output === 'object') {
            if (
              typeof st.output.url === 'string' &&
              st.output.url.startsWith('/api/images/')
            ) {
              const img = el('img', 'step-image');
              img.src = st.output.url;
              img.alt = '生成的图片';
              img.loading = 'lazy';
              it.appendChild(img);
            }
            const d = document.createElement('details');
            d.className = 'tl-raw';
            d.innerHTML = `<summary>查看原始输出</summary><pre>${esc(JSON.stringify(st.output, null, 2))}</pre>`;
            it.appendChild(d);
          }
          list.appendChild(it);
        });
        wrap.appendChild(list);
        box.appendChild(wrap);
      }
      // The home feed no longer lists failed tasks, so recovery has to stay
      // reachable from the detail view that the conversation points at.
      if (info.status === 'failed' || info.status === 'partial') {
        const acts = el('div', 'modal-actions');
        const auth =
          failKind((info.result && info.result.error) || '') === 'auth';
        if (auth) {
          const config = el(
            'button',
            'btn btn-primary btn-sm',
            '去配置 API Key',
          );
          config.type = 'button';
          config.addEventListener('click', () => {
            Modal.close();
            showView('settings');
            setTimeout(() => {
              const snap = info.result && info.result.config_snapshot;
              const pid = snap && snap.provider;
              const sel = $('#set-provider');
              if (pid && sel && [...sel.options].some((o) => o.value === pid)) {
                sel.value = pid;
                sel.dispatchEvent(new Event('change'));
              }
              switchSettingsTab?.('llm');
              $('#set-api-key')?.focus();
            }, 300);
          });
          acts.appendChild(config);
        }
        const retry = el(
          'button',
          auth ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm',
          '重新填写',
        );
        retry.type = 'button';
        retry.addEventListener('click', () => {
          Modal.close();
          if (!viewingConvo) showView('goals');
          goalInput.value = info.goal || '';
          autoResize();
          goalInput.focus();
        });
        acts.appendChild(retry);
        acts.appendChild(
          el('span', 'field-hint', '目标会填回输入框，不会自动提交'),
        );
        box.appendChild(acts);
      }
    });
  } catch {
    toast('该任务详情已不在内存（重启后仅保留对话记录）', 'info');
  }
}

function renderConvoProgress(live, data) {
  if (data.phase === 'chat') {
    if (data.kind === 'llm') convoStream(data.task_id, data.message);
    else if (isContextNote(data.message))
      convoNotice(data.task_id, data.message);
    return;
  }
  if (!live.timeline) {
    live.timeline = el('div', 'timeline');
    live.timeline.setAttribute('role', 'log');
    live.bodyEl.insertBefore(live.timeline, live.assistantEl);
  }
  renderProgressLine(live, live.timeline, data);
  scrollToBottom();
}

function replayLiveProgress(taskID, info) {
  const live = convoLive.get(taskID);
  if (!live || isTaskFinished(taskID)) return;
  syncProgress(
    live,
    info,
    (d) => renderConvoProgress(live, d),
    (text) => {
      live.buf = text;
      if (text) live.assistantEl.innerHTML = renderMarkdown(text);
    },
  );
}

function recoverConvoTasks(convoId, goals) {
  for (const info of goals) {
    if (info.conversation_id !== convoId) continue;
    renderTaskCard(info, false);
    if (isTaskFinished(info.task_id)) {
      if (convoLive.has(info.task_id))
        convoComplete(
          info.task_id,
          tasks.get(info.task_id)?.info.result || {
            task_id: info.task_id,
            status: finishedTasks.get(info.task_id) || info.status,
          },
        );
      continue;
    }
    appendLiveConvoTurn(info.goal, info.task_id, info.task_mode, {
      skipUser: true,
    });
    replayLiveProgress(info.task_id, info);
  }
}

// Restores the live half of a conversation (running bubble, streamed text,
// pending approval) after the page only had the archived messages to show.
async function attachRunningTasksToConvo(convoId) {
  const stillHere = () =>
    viewingConvo && currentConvo && currentConvo.id === convoId;
  if (!stillHere()) return;
  let goals = [];
  try {
    goals = (await api('GET', '/api/goals')).goals || [];
  } catch {
    return;
  }
  if (!stillHere()) return;
  recoverConvoTasks(convoId, goals);
  try {
    const { approvals } = await api('GET', '/api/approvals');
    if (!stillHere()) return;
    for (const ap of approvals || []) {
      if (!ap.task_id || !convoLive.has(ap.task_id)) continue;
      convoApproval(ap);
    }
  } catch {}
}

function appendLiveConvoTurn(goal, taskID, taskMode, opts = {}) {
  if (convoLive.has(taskID) || isTaskFinished(taskID)) return;
  const feed = $('#goal-feed');
  const empty = $('#goals-empty');
  if (empty) empty.remove();
  if (!opts.skipUser)
    feed.appendChild(
      convoBubble({ role: 'user', content: goal, images: opts.images }),
    );
  const aWrap = el('div', 'msg msg--assistant');
  const aBody = el('div', 'msg-body');
  const aContent = el('div', 'msg-content streaming');
  aContent.textContent = taskMode === 'chat' ? '思考中…' : '执行中…';
  aBody.appendChild(aContent);
  aWrap.appendChild(aBody);
  feed.appendChild(aWrap);
  mountStopButton(aBody, taskID, 'running');
  convoLive.set(taskID, {
    assistantEl: aContent,
    bodyEl: aBody,
    buf: '',
    wrap: aWrap,
    approvalEl: null,
    taskMode: taskMode,
    convoId: currentConvo ? currentConvo.id : '',
  });
  scrollToBottom(false);
}

function convoApproval(ap) {
  const live = convoLive.get(ap.task_id);
  if (!live || isTaskFinished(ap.task_id)) return;
  // One task can request approval several times; once the old card is decided
  // it no longer takes up space.
  if (live.approvalEl) {
    if (live.approvalEl.dataset.approvalId === ap.id) return;
    live.approvalEl.remove();
    live.approvalEl = null;
  }
  const riskCls = ap.risk === 'high' ? 'risk-high' : 'risk-medium';
  const box = el('div', 'approval-card convo-approval');
  box.dataset.approvalId = ap.id;
  box.innerHTML = `
    <div class="approval-head">${ICONS.alert}<span class="approval-title">需要你的批准</span><span class="badge badge--${riskCls}">${ap.risk === 'high' ? '高风险' : '中风险'}</span></div>
    <ul class="approval-list">${(ap.plan || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    ${ap.reason ? `<div class="approval-reason">${esc(ap.reason)}</div>` : ''}
    <div class="approval-actions">
      <button class="btn btn-primary btn-sm" data-act="approve">${ICONS.check} 批准执行</button>
      <button class="btn btn-secondary btn-sm" data-act="deny">${ICONS.x} 拒绝</button>
    </div>`;
  box
    .querySelector('[data-act="approve"]')
    .addEventListener('click', () => resolveApproval(ap.id, true, box, null));
  box
    .querySelector('[data-act="deny"]')
    .addEventListener('click', () => resolveApproval(ap.id, false, box, null));
  live.wrap.after(box);
  live.approvalEl = box;
  scrollToBottom();
}

function convoStream(taskID, delta) {
  const live = convoLive.get(taskID);
  if (!live) return;
  live.buf += delta;
  live.assistantEl.classList.add('streaming');
  live.assistantEl.innerHTML = renderMarkdown(live.buf);
  scrollToBottom();
}

function convoNotice(taskID, text) {
  const live = convoLive.get(taskID);
  if (!live || !text || live.lastNotice === text) return;
  live.lastNotice = text;
  const note = el('div', 'msg-status msg-status--running', text);
  live.bodyEl.insertBefore(note, live.assistantEl);
  scrollToBottom();
}

function convoComplete(taskID, result) {
  markTaskFinished(taskID, result && result.status);
  const live = convoLive.get(taskID);
  const streamed = live && live.buf.trim() ? live.buf : '';
  const cancelled = !!result && result.status === 'cancelled';
  // A cancelled backend now returns the partial answer as summary; if an older
  // engine returns none, the text already streamed into the bubble is still the
  // best answer and must not be replaced by the bare error line.
  const text =
    (result && result.summary) ||
    (cancelled ? streamed : '') ||
    (result && result.error) ||
    '';
  if (live) {
    live.assistantEl.classList.remove('streaming');
    live.assistantEl.innerHTML = renderMarkdown(text || '（无回复内容）');
    if (live.approvalEl) live.approvalEl.remove();
    live.approvalEl = null;
    demoteMilestone(live.msLive);
    settleRunSection(live);
    appendMsgActs(live.bodyEl, { task_id: taskID, mode: live.taskMode });
    const reconcileSlot = el('div');
    reconcileSlot.hidden = true;
    live.bodyEl.appendChild(reconcileSlot);
    renderReconciliation({ slots: { reconcile: reconcileSlot } }, result);
    const legalSlot = el('div');
    legalSlot.hidden = true;
    live.bodyEl.appendChild(legalSlot);
    renderLegalReview({ slots: { legal: legalSlot } }, result);
    const crossCheckSlot = el('div');
    crossCheckSlot.hidden = true;
    live.bodyEl.appendChild(crossCheckSlot);
    renderCrossCheck({ slots: { crosscheck: crossCheckSlot } }, result);
    if (cancelled && text && text !== (result.error || '')) {
      live.bodyEl.appendChild(
        el(
          'span',
          'msg-status msg-status--cancelled',
          STATUS_LABEL.cancelled || '已取消',
        ),
      );
    }
    // 跑完了就没有可停止的东西：按钮必须跟着走，留下它只会让人点了个空
    mountStopButton(live.bodyEl, taskID, 'done');
    convoLive.delete(taskID);
  }
  const convoId = (result && result.conversation_id) || (live && live.convoId);
  const belongs = currentConvo && convoId && convoId === currentConvo.id;
  if (viewingConvo && currentConvo && (live || belongs)) {
    loadConvoList(currentConvo.id);
    // 首条消息后后端会按内容生成标题；顺带回源一次内容，补上断线漏掉的
    // 非流式事件。只刷新当前对话：后台任务的完成事件不该重绘这一段。
    api('GET', `/api/conversations/${encodeURIComponent(currentConvo.id)}`)
      .then((c) => {
        if (!currentConvo || c.id !== currentConvo.id) return;
        if (c.title && c.title !== currentConvo.title) {
          currentConvo.title = c.title;
          $('#goals-title').textContent = c.title;
        }
        if (!live) renderConvoMessages(c);
      })
      .catch(() => {});
  }
  loadContext();
  scrollToBottom();
}

async function renameConvo(id, oldTitle) {
  const title = await promptModal(
    '给这个对话起个名字',
    oldTitle || '',
    '重命名对话',
  );
  if (title === null) return;
  try {
    const c = await api(
      'PATCH',
      `/api/conversations/${encodeURIComponent(id)}`,
      { title },
    );
    if (currentConvo && currentConvo.id === id) {
      currentConvo.title = c.title;
      $('#goals-title').textContent = c.title;
    }
    await loadConvoList(currentConvo && currentConvo.id);
  } catch (err) {
    toast(`重命名失败：${err.message}`, 'error');
  }
}

async function deleteConvo(id, title) {
  if (
    !(await confirmModal(
      `删除对话「${title || '新对话'}」？此操作不可恢复。`,
      '删除对话',
      { okText: '删除', danger: true },
    ))
  )
    return;
  try {
    await api('DELETE', `/api/conversations/${encodeURIComponent(id)}`);
    if (currentConvo && currentConvo.id === id) await exitConvoToWorkbench();
    // exitConvoToWorkbench() only clears local state; without this refresh the
    // deleted row stays in the sidebar and needs a second click (the second
    // DELETE is idempotent, so it looked like "delete twice to succeed").
    await loadConvoList(currentConvo && currentConvo.id);
    toast('对话已删除', 'success');
  } catch (err) {
    toast(`删除失败：${err.message}`, 'error');
  }
}

// 必须包一层：直接交 startNewConvo 给 addEventListener，第一个实参就是 MouseEvent，
// 它被当成 spaceId 送去 activate —— POST /api/spaces/[object Object]/activate 必然失败，
// 「新对话」于是每次弹"新建对话失败"，按钮从来没通过。
$('#convo-new').addEventListener('click', () => startNewConvo());
// 顶部“新对话”同样回到首页初始界面，发送时再按需创建会话
$('#new-chat-btn').addEventListener('click', () => startNewConvo());

/* ---------- 权限模式切换警告 ---------- */
const PermWarning = (() => {
  let overlay = null;
  let resolveCb = null;

  function createOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'perm-warning-overlay';
    overlay.innerHTML = `
      <div class="perm-warning" role="alertdialog" aria-labelledby="perm-warning-title" aria-describedby="perm-warning-desc">
        <div class="perm-warning-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>
            <path d="M12 9v4M12 17h.01"/>
          </svg>
        </div>
        <h3 id="perm-warning-title">切换权限前，想先和你说几句</h3>
        <p id="perm-warning-desc">你正在把 Gleam 切换到<strong>"完全访问"</strong>模式，这意味着：</p>
        <ul>
          <li>允许使用当前工作区内已授权的全部工具</li>
          <li>文件删除、命令执行等<strong>高危操作</strong>仍然必须经过你的批准</li>
          <li>普通步骤会自动推进，遇到风险边界时会停下来询问你</li>
        </ul>
        <p style="font-size: var(--fs-xs); color: var(--color-fg-muted); margin-bottom: var(--space-4);">
          小提示：如果你不确定，可以先试试“请我批准”模式。
        </p>
        <div class="perm-warning-actions">
          <button class="btn btn-secondary" id="perm-warning-cancel" type="button">暂不切换，我再想想</button>
          <button class="btn btn-primary" id="perm-warning-confirm" type="button">我已了解风险，确认切换</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close(false);
    });
    overlay
      .querySelector('#perm-warning-cancel')
      .addEventListener('click', () => close(false));
    overlay
      .querySelector('#perm-warning-confirm')
      .addEventListener('click', () => close(true));

    document.addEventListener('keydown', (e) => {
      if (
        e.key === 'Escape' &&
        overlay &&
        overlay.classList.contains('active')
      ) {
        close(false);
      }
    });

    return overlay;
  }

  function close(confirmed) {
    const ov = createOverlay();
    ov.classList.remove('active');
    if (resolveCb) {
      resolveCb(confirmed);
      resolveCb = null;
    }
  }

  function show() {
    return new Promise((resolve) => {
      resolveCb = resolve;
      const ov = createOverlay();
      ov.classList.add('active');
    });
  }

  return { show };
})();

function _doSetPerm(mode, label, persist = true) {
  const prev = currentMode;
  const prevLabel = currentPermLabel;
  currentMode = mode;
  if (label) currentPermLabel = label;
  // 更新下拉菜单选中状态：按展示标签区分 auto / full_access
  document.querySelectorAll('#perm-list button').forEach((b) => {
    b.setAttribute(
      'aria-checked',
      String(b.dataset.permLabel === currentPermLabel),
    );
  });
  const sub = document.getElementById('plus-plan-sub');
  // L7：菜单副标题写「下一步动作」而不是「上次切换的结果」——过去时状态放这迟早过时
  if (sub)
    sub.textContent =
      mode === 'plan_first' || mode === 'interactive'
        ? '切换「完全访问」'
        : '切换「请我批准」';
  if (!persist) return;
  // 后端不答应就必须把芯片拨回去：挂着「完全访问」却按旧模式跑，
  // 下一次目标要么该批的没批、要么不该批的悄悄跑完，两种都比报错更糟。
  api('POST', '/api/settings', { safety: { mode } }).catch((err) => {
    _doSetPerm(prev, prevLabel, false);
    toast(`权限模式未切换：${err.message}`, 'error');
  });
}

/* ---------- 专家团 ---------- */
const expertBar = document.getElementById('expert-bar');
const rolePicker = $('#role-picker');
rolePicker.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && rolePicker.open) {
    event.preventDefault();
    event.stopPropagation();
    rolePicker.open = false;
    rolePicker.querySelector('summary').focus();
  }
});
document.addEventListener('click', (event) => {
  if (!rolePicker.contains(event.target)) rolePicker.open = false;
});

// roleVerticalMap 记住每个角色 id 是不是垂类专员——renderExpertTags 拿到
// 后端真实的 r.vertical 时顺手填进来，selectRole 据此决定要不要在输入框
// 区域露出"垂类"提示。選分组用的是同一份数据，这里不重复定义规则。
const roleVerticalMap = {};

// applyRoleVisual 只做一件事：让"当前选的是垂类专员角色"这件事在输入框
// 区域本身可见，而不是只能从角色下拉里一条分隔线分辨出来——composer 卡片
// 左侧出现一条强调色竖线，summary 旁露出"垂类"徽标。unknown 角色（map
// 里查不到）按非垂类处理，不臆断。
//
// 同时联动首页空状态的快捷卡片列表（2026-12-02）：只改输入框边框被反馈
// "变化范围太小、感受不到切到了专门场景"。这里把 .quick-card[data-role]
// 里匹配当前角色的那一张提亮，其余淡化——不是新开一个视图，只是让已有
// 的快捷入口跟着当前角色换重点。没有任何卡片匹配时（通用角色，或还没
// 加对应卡片的垂类角色）全部清空高亮/淡化状态，不强行点亮一张不相关
// 的卡片。
function applyRoleVisual(id) {
  const composer = $('#composer');
  const badge = $('#role-vertical-badge');
  const isVertical = !!roleVerticalMap[id];
  if (composer)
    composer.classList.toggle('composer--vertical-role', isVertical);
  if (badge) badge.hidden = !isVertical;
  const cards = document.querySelectorAll('.empty-entries .quick-card');
  const hasMatch = Array.from(cards).some((c) => c.dataset.role === id);
  cards.forEach((c) => {
    const matches = hasMatch && c.dataset.role === id;
    c.classList.toggle('quick-card--match', matches);
    c.classList.toggle('quick-card--dim', hasMatch && !matches);
  });
}

function selectRole(id, name) {
  currentRole = id;
  if (name) $('#role-current').textContent = name;
  $('#role-picker').open = false;
  if (expertBar) {
    expertBar.querySelectorAll('.expert-tag').forEach((tag) => {
      tag.setAttribute(
        'aria-checked',
        tag.dataset.role === id ? 'true' : 'false',
      );
    });
  }
  applyRoleVisual(id);
}

function renderExpertTags(roles) {
  if (!expertBar) return;
  expertBar.innerHTML = '';
  roles.forEach((r) => {
    roleVerticalMap[r.id] = !!r.vertical;
  });
  const renderOne = (r) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'expert-tag';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', r.id === currentRole ? 'true' : 'false');
    btn.dataset.role = r.id;
    btn.title = r.description || r.name;
    btn.innerHTML =
      '<span class="expert-tag-icon" aria-hidden="true">' +
      (ROLE_ICON_SVG[r.id] || ROLE_ICON_SVG.default) +
      '</span>' +
      '<span>' +
      esc(r.name) +
      '</span>';
    if (r.id === currentRole) $('#role-current').textContent = r.name;
    btn.addEventListener('click', () => {
      selectRole(r.id, r.name);
      $('#role-picker summary').focus();
    });
    expertBar.appendChild(btn);
  };
  // 按后端真实携带的 vertical 标记分组展示，不在前端硬编码一份角色 id
  // 清单——新增垂类角色时只要 roles.go 里标了 Vertical:true，这里自动
  // 归到对应分组，不需要同步改两处。
  const general = roles.filter((r) => !r.vertical);
  const vertical = roles.filter((r) => r.vertical);
  general.forEach(renderOne);
  // 角色列表是异步到达的：页面刚加载、或首次引导刚选完角色时，composer
  // 上的视觉状态可能是在 roleVerticalMap 填好之前设置的，这里重新套用一次，
  // 保证不会因为到达顺序而漏掉"选中的其实是垂类角色"这个真相。
  applyRoleVisual(currentRole);
  if (vertical.length) {
    const divider = document.createElement('div');
    divider.className = 'expert-divider';
    divider.textContent = '垂类专员';
    expertBar.appendChild(divider);
    vertical.forEach(renderOne);
  }
}

async function loadRoles() {
  if (!expertBar) return;
  try {
    const data = await api('GET', '/api/roles');
    const roles = data.roles || [];
    renderExpertTags(roles);
  } catch {
    /* 静默失败，退回默认通用助手 */
  }
}

/* ============================================================
 * 皮肤主题：深浅（跟随系统）+ 强调色，本地持久化
 * ============================================================ */
const UIPrefs = (() => {
  const KEY = 'gleam-ui';
  let p = Object.assign(
    {
      themeMode: 'light',
      accent: 'gleam',
      lang: 'zh',
      font: 'sans',
      text: 's',
      zoom: 'm',
      width: 'standard',
    },
    load(),
  );
  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch {
      return {};
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* 隐私模式 */
    }
  }
  function get() {
    return p;
  }
  function set(patch) {
    p = Object.assign({}, p, patch);
    save();
    applyTheme();
  }
  return { get, set };
})();

const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');
function effectiveDark() {
  const mode = UIPrefs.get().themeMode;
  return mode === 'dark' || (mode === 'system' && darkMedia.matches);
}
// 状态色防撞：运行中青点是状态语义，不能和用户选的装饰 accent 同色。
// 现存 26 个 accent 取值的 hue 全部落在 170-200 之外（最近的浅色 mint
// 167.9，相距 25°，依据表见 08-ia.css 注释），所以这个守卫当前不会触发——
// 它是给将来新增青色 accent 的保险：相差 <15° 才回退中性灰蓝。
// 参考 hue 取常量 195（青），不读计算后的 --state-run：
// 读计算值会在"已回退过"的状态里自锁，清不回去。
const STATE_RUN_HUE = 195;
function hexHue(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (!d) return null;
  let hue;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return (hue * 60 + 360) % 360;
}
function guardStateRunHue() {
  const root = document.documentElement;
  const ha = hexHue(getComputedStyle(root).getPropertyValue('--color-accent'));
  if (ha == null) {
    root.style.removeProperty('--state-run');
    return;
  }
  const gap = Math.abs(((ha - STATE_RUN_HUE + 540) % 360) - 180);
  if (gap < 15)
    root.style.setProperty(
      '--state-run',
      root.dataset.theme === 'dark' ? '#94a3b8' : '#475569',
    );
  else root.style.removeProperty('--state-run');
}
function applyTheme() {
  const { themeMode, accent } = UIPrefs.get();
  const dark = effectiveDark();
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-accent', accent || 'gleam');
  guardStateRunHue();
  const mc = document.querySelector('meta[name="theme-color"]');
  if (mc) {
    // 取当前主题的窗框色：每个主题各自定义 --frame，这里不再写死两种
    const frame = getComputedStyle(document.documentElement)
      .getPropertyValue('--frame')
      .trim();
    if (frame) mc.setAttribute('content', frame);
  }
  const cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute('content', dark ? 'dark' : 'light');
  document
    .querySelectorAll('.theme-mode-btn')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.mode === themeMode)),
    );
  document
    .querySelectorAll('.accent-swatch')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.accent === accent)),
    );
  // 纯前端外观偏好：字体 / 字号 / 缩放 / 内容宽度 / 语言，全部落到 <html> 属性上由 CSS 接管
  const prefs = UIPrefs.get();
  const de = document.documentElement;
  de.setAttribute('data-font', prefs.font || 'sans');
  de.setAttribute('data-text', prefs.text || 's');
  de.setAttribute('data-zoom', prefs.zoom || 'm');
  de.setAttribute('data-width', prefs.width || 'standard');
  de.setAttribute(
    'data-sidebar',
    prefs.sidebarCollapsed ? 'collapsed' : 'open',
  );
  document.querySelectorAll('[data-pref]').forEach((b) => {
    const on = String(prefs[b.dataset.pref]) === b.dataset.val;
    if (b.getAttribute('role') === 'menuitemradio')
      b.setAttribute('aria-checked', String(on));
    else b.setAttribute('aria-pressed', String(on));
  });
  applyLang(prefs.lang || 'zh');
}

// 首帧守卫：index.html 的内联引导在 <head> 里就设好了 data-theme/data-accent，
// app.js 跑在 body 末尾，此时直接补一次，不等第一次 applyTheme。
guardStateRunHue();

/* ---------- 界面语言 ---------- */
// 词表与翻译器在 i18n.js（在 app.js 之前加载）。这里只负责把当前语言应用上去。

if (darkMedia.addEventListener)
  darkMedia.addEventListener('change', () => {
    if (UIPrefs.get().themeMode === 'system') applyTheme();
  });

document.querySelectorAll('.theme-mode-btn').forEach((b) => {
  b.addEventListener('click', () => {
    UIPrefs.set({ themeMode: b.dataset.mode });
    toast('外观已更新', 'success', 1600);
  });
});
document.querySelectorAll('.accent-swatch').forEach((b) => {
  b.addEventListener('click', () => {
    UIPrefs.set({ accent: b.dataset.accent });
  });
});
// 设置页里的外观分段（语言 / 字体 / 字号 / 缩放 / 宽度）与头像菜单共用同一份偏好
document.querySelectorAll('.settings-panel [data-pref]').forEach((b) => {
  b.addEventListener('click', () =>
    UIPrefs.set({ [b.dataset.pref]: b.dataset.val }),
  );
});

/* ============================================================
 * 「我的」抽屉
 * ============================================================ */
const MeDrawer = (() => {
  const overlay = $('#me-overlay');
  function open() {
    overlay.hidden = false;
    loadAccount();
  }
  function close() {
    overlay.hidden = true;
  }
  $('#me-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) close();
  });
  return { open, close };
})();

/* ---------- 账号 ---------- */
let authMode = 'signin';
document.querySelectorAll('#me-auth-tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    authMode = b.dataset.atab;
    document
      .querySelectorAll('#me-auth-tabs button')
      .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#me-auth-submit').textContent =
      authMode === 'signup' ? '注册并登录' : '登录';
    // 注册时密码必须是"新密码"，否则浏览器会把已有口令填回去并拒绝自动保存
    $('#me-password').autocomplete =
      authMode === 'signup' ? 'new-password' : 'current-password';
  });
});

async function loadAccount() {
  try {
    const s = await api('GET', '/api/account');
    const signedIn = !!s.signed_in;
    $('#me-guest').hidden = signedIn;
    $('#me-user').hidden = !signedIn;
    if (signedIn) {
      const name = s.display_name || s.email || '云端用户';
      $('#me-account-info').innerHTML =
        '<strong>' +
        esc(name) +
        '</strong><small>' +
        esc(s.email || '') +
        ' · 云端账号</small>';
      $('#me-name').textContent = name;
      $('#me-sub').textContent = '云端已登录';
      $('#me-cloud-provider').textContent =
        '已登录 · ' + (s.email || s.provider || '账号');
    } else {
      $('#me-account-info').innerHTML =
        '<strong>本地模式</strong><small>密钥、对话、技能、工具都只存在这台电脑</small>';
      $('#me-name').textContent = '我的';
      // L7：本地优先产品里「未登录」会被读成功能受限——说清本地模式就是完整形态
      $('#me-sub').textContent = '本地模式 · 功能完整';
      if (s.supabase_url) {
        $('#me-sb-url').value = s.supabase_url;
        $('#me-sb-anon').value = s.supabase_anon_key || '';
      }
    }
    // 侧栏账户入口在图标轨道里只剩一个头像，可访问名要跟着账户走
    const meLabel = signedIn
      ? '我的 · ' + (s.display_name || s.email || '云端用户')
      : '我的';
    $('#open-me').setAttribute('aria-label', meLabel);
    $('#open-me').title = meLabel;
  } catch {
    $('#me-name').textContent = '我的';
    $('#me-sub').textContent = '本地模式';
  }
}

// 绑在 form 的 submit 上，而不是按钮的 click 上：那样回车走到 submit 事件时
// 没人 preventDefault，页面会带着邮箱密码整体刷新。
$('#me-auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#me-email').value.trim();
  const password = $('#me-password').value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    toast('邮箱格式看起来不对', 'error');
    $('#me-email').focus();
    return;
  }
  if (password.length < 6) {
    toast('密码至少 6 位', 'error');
    $('#me-password').focus();
    return;
  }
  const btn = $('#me-auth-submit');
  btn.disabled = true;
  try {
    if (authMode === 'signup') {
      await api('POST', '/api/account/signup', { email, password });
      toast('注册成功，如项目开启了邮箱确认，请先到邮箱确认', 'success', 5000);
    } else {
      await api('POST', '/api/account/signin', { email, password });
      toast('登录成功', 'success');
    }
    await loadAccount();
    $('#me-password').value = ''; // 密码不留在输入框里等着被下一次误提交
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

let oauthTimer = null;
function stopOAuthPolling() {
  if (oauthTimer !== null) {
    clearInterval(oauthTimer);
    oauthTimer = null;
  }
}
window.addEventListener('pagehide', stopOAuthPolling);

async function oauthLogin(provider) {
  // Clicking GitHub then Google used to leave two 3-minute pollers running,
  // each firing its own "登录成功" toast.
  stopOAuthPolling();
  try {
    await api('POST', '/api/account/oauth', { provider });
    toast('已在浏览器打开授权页，完成后自动登录…', 'info', 5000);
    let tries = 0;
    oauthTimer = setInterval(async () => {
      tries++;
      try {
        const s = await api('GET', '/api/account');
        if (s.signed_in) {
          stopOAuthPolling();
          toast('登录成功', 'success');
          loadAccount();
          return;
        }
      } catch {
        /* 等待中 */
      }
      if (tries > 60) {
        stopOAuthPolling();
        toast('登录等待超时，请重试', 'warning');
      }
    }, 3000);
  } catch (err) {
    stopOAuthPolling();
    toast(err.message, 'error');
  }
}
$('#me-oauth-github').addEventListener('click', () => oauthLogin('github'));
$('#me-oauth-google').addEventListener('click', () => oauthLogin('google'));

$('#me-sb-save').addEventListener('click', async () => {
  const supabase_url = $('#me-sb-url').value.trim();
  const supabase_anon_key = $('#me-sb-anon').value.trim();
  if (!supabase_url || !supabase_anon_key) {
    toast('项目地址和 anon key 都要填', 'error');
    return;
  }
  try {
    await api('POST', '/api/account/configure', {
      supabase_url,
      supabase_anon_key,
    });
    toast('云端连接已保存', 'success');
    loadAccount();
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#me-signout').addEventListener('click', async () => {
  const ok = await confirmModal(
    '退出后仅清除本机登录状态，本地的密钥与数据都不会删除。确定退出？',
    '退出登录',
    { okText: '退出' },
  );
  if (!ok) return;
  try {
    await api('POST', '/api/account/signout', {});
    toast('已退出登录', 'success');
    $('#me-email').value = '';
    $('#me-password').value = '';
    loadAccount();
  } catch (err) {
    toast(err.message, 'error');
  }
});

/* ---------- 抽屉入口 ---------- */
$('#me-go-settings').addEventListener('click', () => {
  MeDrawer.close();
  showView('settings');
});
$('#me-go-growth').addEventListener('click', () => {
  MeDrawer.close();
  showView('growth');
});

$('#me-data').addEventListener('click', async () => {
  let d;
  try {
    d = await api('GET', '/api/local-data');
  } catch {
    toast('读取本地数据信息失败', 'error');
    return;
  }
  const sizeKB = (d.total_bytes / 1024).toFixed(0);
  Modal.open('本地数据', (box) => {
    box.innerHTML =
      '<p class="modal-text">你的所有数据都保存在本机，不会上传云端。可随时复制路径去文件管理器查看或备份。</p>' +
      '<div class="field"><label class="field-label">数据目录</label><input class="input" readonly value="' +
      esc(d.data_dir) +
      '"></div>' +
      '<div class="field"><label class="field-label">密钥文件（仅本机，权限仅自己可读）</label><input class="input" readonly value="' +
      esc(d.credentials_file) +
      '"></div>' +
      '<p class="field-hint">共 ' +
      d.file_count +
      ' 个本地文件，约 ' +
      sizeKB +
      ' KB。包含密钥、对话记录、技能、记忆、工具配置等。</p>' +
      '<div class="modal-actions"><button class="btn btn-primary" id="me-data-ok">知道了</button></div>';
    box.querySelector('#me-data-ok').addEventListener('click', Modal.close);
  });
});

$('#me-update').addEventListener('click', async () => {
  // 版本号只从 /api/info 取（owner 是 internal/buildinfo），问题交给 checkUpdate：
  // 它去问 /api/update/check，有新版、已最新、连不上三种结果各自说人话。
  let info;
  try {
    info = await api('GET', '/api/info');
  } catch (err) {
    // 这一步拿不到，后面什么都问不了：用模态说清楚，而不是丢一条会自己消失的 toast
    await alertModal(
      '没能读到本机版本（' +
        err.message +
        '），检查更新没能开始，稍后再试一次。',
      '检查更新',
    );
    return;
  }
  $('#me-version').textContent = info.version ? 'v' + info.version : '未知';
  await checkUpdate();
});

// 用户行那颗「?」和抽屉里的「帮助」是同一个入口：都开帮助，不各写一份文案
const helpBtn = $('#help-btn');
if (helpBtn) helpBtn.addEventListener('click', () => $('#me-help').click());

$('#me-help').addEventListener('click', () => {
  Modal.open('帮助', (box) => {
    box.innerHTML =
      '<p class="modal-text">Gleam 完全在本机运行，你的数据不会离开这台电脑。</p>' +
      '<div class="field"><label class="field-label">快速上手</label>' +
      '<p class="field-hint" style="margin-top:4px;">· 在底部输入框直接说要做什么，例如“整理当前文件夹”<br>· 「定时任务」用中文说时间即可自动执行，无需任何技术语法<br>· 模型密钥在「全部设置 → 模型」填写，只存本机<br>· 高风险操作（删除/执行命令）会先征求你的同意</p></div>' +
      '<div class="modal-actions"><button class="btn btn-primary" id="me-help-ok">知道了</button></div>';
    box.querySelector('#me-help-ok').addEventListener('click', Modal.close);
  });
});

/* ============================================================
 * 现场栏（Live Rail）：循环轨 / 事件流水 / 本机读数
 *
 * 为什么单独一列而不是把过程塞进任务卡：任务卡讲"这一次跑得怎么样"，
 * 现场栏讲"引擎此刻在干什么"。后者要在跑的过程中一直看得见，而卡片里的
 * 时间线收在折叠块内，看一眼要点开一次。
 *
 * 三条口径：
 *  1. 只画引擎真会发的阶段（plan / execute / reflect，外加 budget 作为一盏
 *     "闸"灯）。发明一个永不亮起的格子比不画更糟——用户会以为它坏了，然后不再看这一列。
 *  2. 读数没有生产者时显示「—」而不是 0。0 是一个看起来合理的假答案，"—" 不是。
 *  3. 流水是只读旁路：它不决定任何事实，只是把已经发生的事摊开。所以它出错
 *     不能连累任务卡——每个入口都兜住，但要把错误写进 console 而不是咽下去。
 * ============================================================ */
const LiveRail = (() => {
  const STAGES = ['plan', 'execute', 'reflect'];
  const STAGE_CN = {
    plan: '规划',
    execute: '执行',
    reflect: '复盘',
    budget: '预算闸',
    chat: '直聊',
  };
  const FLOW_MAX = 40;

  const railEl = $('#rail');
  const foldBtn = $('#rail-fold');
  const pulse = $('#rail-pulse');
  const flowBox = $('#rail-flow');
  const flowCount = $('#rail-flow-count');
  const loopRead = $('#rail-loop-read');
  const budgetEl = $('#rail-budget');
  const loopEl = $('#rail-loop');
  const stageEls = {};
  const noteEls = {};
  STAGES.forEach((s) => {
    stageEls[s] = loopEl.querySelector(`.loop-step[data-stage="${s}"]`);
    noteEls[s] = loopEl.querySelector(`[data-note="${s}"]`);
  });

  let openState = false;
  let rows = 0;
  let cur = null;
  let ticker = null;

  /* ---------- 收展：现场是按需抽屉，不再占常驻列 ---------- */
  function applyOpen() {
    document.documentElement.dataset.rail = openState ? 'open' : 'folded';
    railEl.dataset.overlay = openState ? 'open' : 'closed';
    foldBtn.title = openState ? '收起现场栏' : '展开现场栏';
    foldBtn.setAttribute('aria-expanded', String(openState));
    const openBtn = $('#rail-open');
    if (openBtn) {
      openBtn.setAttribute('aria-expanded', String(openState));
      openBtn.title = openState ? '收起现场栏' : '展开现场栏';
      openBtn.setAttribute('aria-label', openBtn.title);
    }
  }
  function setOpen(next, focusBack) {
    if (openState === next) return;
    openState = next;
    applyOpen();
    if (next) foldBtn.focus?.();
    else if (focusBack) $('#rail-open').focus?.();
  }
  foldBtn.addEventListener('click', () => setOpen(false, true));
  $('#rail-open').addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!openState);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openState) setOpen(false, true);
  });
  document.addEventListener(
    'click',
    (e) => {
      if (
        openState &&
        !railEl.contains(e.target) &&
        !e.target.closest('#rail-open')
      )
        setOpen(false);
    },
    true,
  );
  applyOpen();

  /* ---------- 小工具 ---------- */
  function clock(d) {
    const t = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`;
  }
  function clip(s, n) {
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function setRead(el, text, tone) {
    if (!el) return;
    el.textContent = text;
    if (tone) el.dataset.tone = tone;
    else delete el.dataset.tone;
  }

  /* ---------- 事件流水 ---------- */
  // 近底才自动跟随：用户在翻历史时把面板拽回底部，等于不让他看。
  // （主区对话此前踩过同一个坑，这里不再犯第二次。）
  function nearBottom() {
    return flowBox.scrollHeight - flowBox.scrollTop - flowBox.clientHeight < 80;
  }
  function addRow(taskID, tag, text, state) {
    const stick = nearBottom();
    const empty = flowBox.querySelector('.flow-empty');
    if (empty) empty.remove();
    const row = el('button', 'flow-row flow-row--new');
    row.type = 'button';
    if (taskID) row.dataset.task = taskID;
    row.innerHTML =
      `<span class="flow-dot" data-state="${esc(state)}"></span>` +
      `<span class="flow-main"><span class="flow-text">${esc(text)}</span>` +
      `<span class="flow-meta"><span class="flow-tag">${esc(tag)}</span><span>${clock()}</span></span></span>`;
    if (!taskID) row.style.cursor = 'default';
    else row.title = '跳到这个任务';
    row.addEventListener('click', () => focusTask(taskID));
    row.addEventListener(
      'animationend',
      () => row.classList.remove('flow-row--new'),
      { once: true },
    );
    flowBox.appendChild(row);
    while (flowBox.children.length > FLOW_MAX) flowBox.firstChild.remove();
    rows = flowBox.children.length;
    flowCount.textContent = rows;
    if (stick) flowBox.scrollTop = flowBox.scrollHeight;
  }
  function focusTask(taskID) {
    if (!taskID) return;
    const t = tasks.get(taskID);
    // Cards no longer have a list surface to scroll to: route the jump through
    // the conversation that owns the task, or the detail modal for legacy
    // tasks that were never attached to one.
    const convoId = t && t.info.conversation_id;
    if (!convoId) {
      showView('goals');
      openTaskDetail(taskID);
      return;
    }
    if (!(viewingConvo && $('#view-goals').classList.contains('active')))
      showView('goals');
    openConvo(convoId);
  }

  /* ---------- 循环轨 ---------- */
  // 「等你批准」是这一列最该抢镜的一条事实：引擎已经停了，但阶段格还停在"规划中"，
  // 只把状态渲成琥珀色——颜色不是事实，用户看得见颜色也读不出为什么。
  let waiting = 0;
  function resetTrack(taskID) {
    cur = {
      taskID,
      stage: '',
      since: Date.now(),
      stageSince: Date.now(),
      calls: 0,
      fails: 0,
      settled: false,
    };
    STAGES.forEach((s) => {
      stageEls[s].dataset.state = 'idle';
      noteEls[s].textContent = '—';
    });
    budgetEl.dataset.hit = 'false';
    budgetEl.textContent = '预算闸 · 未触发';
  }
  function clearTrack(text) {
    STAGES.forEach((s) => {
      if (stageEls[s].dataset.state === 'active')
        stageEls[s].dataset.state = 'done';
    });
    cur = null;
    waiting = 0;
    stopTicker();
    setRead(loopRead, text);
    delete loopEl.dataset.wait;
    paintPulse('idle');
  }
  function paintRead() {
    if (!cur) return;
    // 计时按"这一段多久"，不按"这个任务多久"：停在复盘格上显示整任务的秒数，
    // 用户会以为复盘跑了那么久。等批准时数的是"从哪一刻起就没动了"，即任务起点。
    const secs = Math.round(
      (Date.now() - (waiting ? cur.since : cur.stageSince)) / 1000,
    );
    if (waiting) {
      setRead(loopRead, `等你批准 · ${secs}s`, 'warn');
      loopEl.dataset.wait = 'true';
      paintPulse('attention');
    } else {
      setRead(loopRead, `${STAGE_CN[cur.stage] || '循环'}中 · ${secs}s`);
      paintPulse('running');
    }
  }
  function markStage(taskID, phase) {
    if (!STAGES.includes(phase)) return;
    const sameStage = cur && cur.taskID === taskID && cur.stage === phase;
    if (!cur || cur.taskID !== taskID) resetTrack(taskID);
    const idx = STAGES.indexOf(phase);
    STAGES.forEach((s, i) => {
      if (i < idx) stageEls[s].dataset.state = 'done';
      if (i === idx)
        stageEls[s].dataset.state = cur && cur.settled ? 'done' : 'active';
    });
    if (!sameStage) cur.stageSince = Date.now(); // 换段才重新计时，同段内增量事件不重置
    cur.stage = phase;
    cur.since = cur.since || Date.now();
    noteEls[phase].textContent = clock();
    paintRead();
    startTicker();
  }
  function markError(taskID, phase) {
    if (!STAGES.includes(phase)) return;
    stageEls[phase].dataset.state = 'error';
    paintPulse('failed');
  }
  function startTicker() {
    if (ticker) return;
    ticker = setInterval(() => {
      if (!cur || cur.settled) {
        stopTicker();
        return;
      }
      paintRead();
    }, 1000);
  }
  function stopTicker() {
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  function paintPulse(state) {
    pulse.dataset.state = state;
  }

  /* ---------- 对外入口（都兜住：旁路面板不能连累主流程） ---------- */
  function guard(fn) {
    return (...args) => {
      try {
        fn(...args);
      } catch (e) {
        console.warn('现场栏读数失败（不影响任务本身）：', e);
      }
    };
  }

  const observe = guard((d) => {
    if (!d) return;
    const msg = (d.message || '').trim();
    if (d.phase === 'budget') {
      if (!cur) resetTrack(d.task_id || '');
      budgetEl.dataset.hit = 'true';
      budgetEl.textContent = '预算闸 · ' + clip(msg || '已触发', 22);
      paintPulse('attention');
    }
    if (d.phase === 'chat' && d.kind === 'llm') return; // 增量片段：进流水就是噪音
    if (d.phase === 'execute' && msg) {
      if (!cur) resetTrack(d.task_id);
      if (msg.startsWith('✅')) cur.calls++;
      else if (msg.startsWith('❌')) {
        cur.calls++;
        cur.fails++;
      }
      if (cur.calls)
        noteEls.execute.textContent = `${cur.calls}次${cur.fails ? '·红' + cur.fails : ''}`;
    }
    if (!msg) return;
    markStage(d.task_id, d.phase);
    if (d.kind === 'error') markError(d.task_id, d.phase);
    addRow(
      d.task_id,
      STAGE_CN[d.phase] || '事件',
      msg,
      d.kind === 'error' ? 'error' : d.kind === 'warn' ? 'warn' : 'active',
    );
  });

  const approval = guard((ap) => {
    if (!ap) return;
    // SSE can deliver the same request twice (subscribe snapshot + broadcast);
    // count and log it once, or the rail claims two things are waiting.
    if (
      ap.id &&
      apList &&
      apList.querySelector(`[data-approval-id="${ap.id}"]`)
    )
      return;
    const plan = (ap.plan || [])[0] || '';
    addRow(
      ap.task_id,
      '待批准',
      plan ? clip(plan, 46) : '有一个操作在等你决定',
      'warn',
    );
    waiting++;
    pushApproval(ap);
    if (cur) paintRead();
    else setRead(loopRead, '等你批准', 'warn');
    paintPulse('attention');
  });

  const result = guard((r) => {
    if (!r) return;
    const label = STATUS_LABEL[r.status] || r.status;
    if (r.task_id && cur && cur.taskID !== r.task_id) {
      /* 别的任务的终态，不动轨 */
    } else if (cur) cur.settled = true;
    addRow(
      r.task_id,
      '终态',
      `${label}${typeof r.score === 'number' ? `（${r.score}/100）` : ''}`,
      r.status === 'success'
        ? 'done'
        : r.status === 'failed'
          ? 'error'
          : 'warn',
    );
    if (!cur || cur.taskID === r.task_id) {
      clearTrack(
        r.status === 'success'
          ? `上一轮：已完成（${r.score}/100）`
          : `上一轮：${label}`,
      );
    }
    // 一轮跑完可能长出新的记忆/技能：读数跟着刷一次，不然这一列会停在旧数字上，
    // 而"面板上的数字是旧的"比"没有数字"更难被怀疑。
    api('GET', '/api/info')
      .then(facts)
      .catch(() => {});
  });

  // attention 是"在等谁"的唯一算法（工作台数出来的），这里只跟着它同步，不再自己数一遍。
  const summary = guard((counts, attention) => {
    waiting = attention || 0;
    if (cur) paintRead();
    if (!cur) {
      paintPulse(attention ? 'attention' : counts.active ? 'running' : 'idle');
      if (attention) setRead(loopRead, `等你批准 · ${attention} 项`, 'warn');
      else if (counts.active)
        loopRead.textContent = `${counts.active} 个目标在推进`;
    }
  });

  const facts = guard((info) => {
    if (!info) return;
    // The composer pill is the only place that shows the live model name.
    if (info.model) ComposerMeta.live(info.model);
  });

  /* ---------- ① 待批准区 ----------
     从"本机读数"里的一行数字提到面板顶部：这是整个面板唯一"挡住用户"的信息，
     行内给允许/拒绝，用户不必先去主区翻任务卡。数据源与任务内审批卡共用
     GET /api/approvals 与 POST /api/approvals/{id}，不发明新接口。
     裁决后重拉一次列表——权威在服务端，本地删行只是乐观更新。 */
  const apBox = $('#rail-approvals');
  const apList = $('#rail-approvals-list');
  const apCount = $('#rail-approvals-count');
  // 折叠态徽章（竖签 + 顶栏按钮两处入口）：审批数是"出事了"的通报，
  // 与面板展不展开无关——所以它挂在两个折叠入口上，而不是面板里。
  const apBadges = document.querySelectorAll('.rail-badge');

  function paintBadge(n) {
    apBadges.forEach((b) => {
      b.textContent = String(n);
      b.hidden = !(n > 0);
    });
  }

  function apRow(ap) {
    const row = el('div', 'ap-row');
    row.dataset.approvalId = ap.id;
    const main = el('div', 'ap-main');
    const text = (ap.plan || [])[0] || ap.reason || '有一个操作在等你决定';
    main.appendChild(el('div', 'ap-label', clip(text, 42)));
    const meta = el('div', 'ap-meta');
    const high = ap.risk === 'high';
    meta.appendChild(
      el(
        'span',
        'ap-risk' + (high ? ' ap-risk--high' : ''),
        high ? '高风险' : '中风险',
      ),
    );
    meta.appendChild(
      el(
        'span',
        'ap-time',
        clock(ap.created_at ? new Date(ap.created_at) : null),
      ),
    );
    main.appendChild(meta);
    const acts = el('div', 'ap-acts');
    const ok = el('button', 'ap-btn ap-btn--ok', '允许');
    const no = el('button', 'ap-btn ap-btn--no', '拒绝');
    ok.type = 'button';
    no.type = 'button';
    ok.addEventListener('click', () =>
      resolveApproval(ap.id, true, row, null).then(refreshApprovals),
    );
    no.addEventListener('click', () =>
      resolveApproval(ap.id, false, row, null).then(refreshApprovals),
    );
    acts.append(ok, no);
    row.append(main, acts);
    return row;
  }

  function refreshApprovals() {
    api('GET', '/api/approvals')
      .then((r) => paintApprovals(r.approvals))
      .catch(() => {});
  }

  function paintApprovals(list) {
    if (!apBox || !apList) return;
    const items = (list || []).filter((ap) => ap && ap.id);
    apCount.textContent = String(items.length);
    apBox.hidden = items.length === 0;
    apList.replaceChildren(...items.map(apRow));
    paintBadge(items.length);
  }

  // SSE 单条推送用：幂等，重连/重放不重复渲染同一个 id
  function pushApproval(ap) {
    if (!ap || !ap.id || !apList) return;
    if (apList.querySelector(`[data-approval-id="${ap.id}"]`)) return;
    if (apBox) apBox.hidden = false;
    apList.prepend(apRow(ap));
    apCount.textContent = String(apList.children.length);
    paintBadge(apList.children.length);
  }

  return {
    observe,
    approval,
    result,
    summary,
    facts,
    approvals: paintApprovals,
    pushApproval,
    refresh: refreshApprovals,
  };
})();

/* ============================================================
 * 浏览器预览面板（批次 F13）
 *
 * 三条判断，写下来免得下一位当成随手可改的细节：
 *  1. **非模态**。它是"边干活边看本机跑起来的样子"，所以没有遮罩、不锁焦点，
 *     开着它照样能发消息、看进度、点现场栏。
 *  2. **前进/后退走我们自己的地址栈**。被嵌的页面是跨源的，它的 history 我们
 *     既读不到也按不动——假装能控制就是骗人。所以只在"我们主动换地址"时入栈。
 *  3. **地址在入口校验**。这是一行用户输入的 URL，直接塞进 iframe.src 等于把
 *     `javascript:` / `data:` 也收下来。只认 http/https，别的红那一格。
 *
 * iframe 的 sandbox 写在 HTML 里（owner 在那儿）：不给 allow-top-navigation，
 * 所以被嵌的页面不能把整个操作台拽走。刷新走"换一个新节点"而不是原地重载——
 * 跨源时 `contentWindow.location.reload()` 会抛，而复制旧节点能带上那串属性，
 * 不必在这里再抄一份。
 * ============================================================ */
const BrowserPane = (() => {
  const pane = $('#browser-pane');
  const urlIn = $('#bp-url');
  const form = $('#bp-form');
  const empty = $('#bp-empty');
  const stage = pane && pane.querySelector('.bp-stage');
  const tabsBox = $('#bp-tabs');
  const firstFrame = $('#bp-frame');
  if (!pane || !urlIn || !form || !stage || !tabsBox || !firstFrame || !empty) {
    return { toggle: () => {}, isOpen: () => false, newTab: () => {} };
  }

  const status = $('#bp-status');
  const backBtn = $('#bp-back');
  const fwdBtn = $('#bp-fwd');
  const quickBox = $('#bp-quick');

  // ---- 标签 ----
  // 每个标签自己带地址栈和一个独立 iframe（sandbox 属性从 HTML 里那份 clone 出来，
  // 不在这里再抄一遍）。只有一个标签时标签条整条隐藏，界面上和没有标签时一样。
  let seq = 0;
  const tabs = []; // { id, hist, hi, frame, title }
  let active = null;

  // spare 是 HTML 里那份 #bp-frame：第一个标签直接拿它用，不然后面 clone 一个、
  // 原来那个就白白留在 stage 里（一个没人管的空白 iframe）
  let spare = firstFrame;
  function ensureFrame(t) {
    if (!t.frame) {
      if (spare) {
        t.frame = spare;
        spare = null;
      } else {
        t.frame = firstFrame.cloneNode(); // clone 带齐 sandbox / referrerpolicy
        t.frame.removeAttribute('src');
        stage.appendChild(t.frame);
      }
    }
    return t.frame;
  }

  function activeFrame() {
    return ensureFrame(active);
  }
  const current = () =>
    active && active.hi >= 0 ? active.hist[active.hi] : '';

  function paintTabs() {
    tabsBox.replaceChildren();
    if (tabs.length <= 1) {
      tabsBox.hidden = true;
      return;
    }
    tabsBox.hidden = false;
    tabs.forEach((t) => {
      const label =
        t.title ||
        (t.hi >= 0 ? t.hist[t.hi].replace(/^https?:\/\//, '') : '新标签页');
      const b = el('div', 'bp-tab' + (t === active ? ' is-active' : ''));
      const select = el('button', 'bp-tab-select');
      select.type = 'button';
      select.setAttribute('role', 'tab');
      select.setAttribute('aria-selected', String(t === active));
      select.title = label;
      select.appendChild(el('span', 'bp-tab-label', label));
      const x = el('button', 'bp-tab-x');
      x.type = 'button';
      x.setAttribute('aria-label', '关闭标签');
      x.textContent = '✕';
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        closeTab(t.id);
      });
      b.append(select, x);
      b.addEventListener('click', () => activate(t.id));
      tabsBox.appendChild(b);
    });
  }

  // activate 只切可见性，不重载：切回来还该是刚才那一页。
  // 唯一例外是关掉面板时被清空过的标签——那种要找地址重新载一次。
  function activate(id) {
    const t = tabs.find((x) => x.id === id);
    if (!t) return;
    active = t;
    tabs.forEach((x) => {
      if (x.frame) x.frame.hidden = x !== t;
    });
    // 关面板时会把 src 清成 about:blank 掐断请求；切回来要重新载一次。
    // 不能靠 src 属性判"是不是空的"——about:blank 也是个 src
    if (t.blanked && t.hi >= 0) show(t.hist[t.hi]);
    else paintChrome();
  }

  function newTab(rawURL) {
    const t = { id: ++seq, hist: [], hi: -1, frame: null, title: '' };
    tabs.push(t);
    ensureFrame(t);
    const url = rawURL ? normalizeURL(rawURL) : null;
    pane.hidden = false;
    active = t;
    if (url) {
      t.hist.push(url);
      t.hi = 0;
      show(url);
    } else {
      paintChrome();
      urlIn.focus();
    }
    Dock.refresh();
    return t;
  }

  function closeTab(id) {
    const i = tabs.findIndex((x) => x.id === id);
    if (i < 0) return;
    const t = tabs[i];
    if (t.frame) {
      t.frame.src = 'about:blank';
      t.frame.remove();
    }
    tabs.splice(i, 1);
    if (!tabs.length) {
      close();
      return;
    }
    if (t === active) active = tabs[Math.min(i, tabs.length - 1)];
    activate(active.id);
  }

  // 常用端口：本机起服务翻来覆去就是这几个，写出来比让用户记地址有用。
  const QUICK = [
    { url: 'http://127.0.0.1:5173', label: 'Vite 5173' },
    { url: 'http://127.0.0.1:8080', label: 'Vue CLI 8080' },
    { url: 'http://127.0.0.1:5000', label: 'Kestrel 5000' },
    { url: 'http://127.0.0.1:8798', label: 'Gleam 自己' },
  ];

  let opener = null; // 谁把它打开的，关掉时把焦点还回去

  // normalizeURL 只放行 http/https；没写协议就补 http://（本机地址不必每次手打协议）。
  function normalizeURL(raw) {
    let s = String(raw || '').trim();
    if (!s) return null;
    if (s.startsWith('//')) s = 'http:' + s;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'http://' + s;
    let u;
    try {
      u = new URL(s);
    } catch {
      return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href;
  }

  function setStatus(text, bad) {
    status.textContent = text;
    if (bad) status.dataset.bad = 'true';
    else delete status.dataset.bad;
  }

  function paintNav() {
    const t = active;
    backBtn.disabled = !t || t.hi <= 0;
    fwdBtn.disabled = !t || t.hi < 0 || t.hi >= t.hist.length - 1;
    quickBox.querySelectorAll('.bp-chip').forEach((c) => {
      const on = c.dataset.url === current();
      if (on) c.setAttribute('aria-current', 'true');
      else c.removeAttribute('aria-current');
    });
  }

  function paintChrome() {
    const t = active;
    urlIn.value = t && t.hi >= 0 ? t.hist[t.hi] : '';
    empty.hidden = !!(t && t.hi >= 0);
    paintQuick();
    paintNav();
    paintTabs();
  }

  // show 只做"把这一格画成这个地址"，入不入栈由调用方决定。
  function show(url) {
    const t = active;
    if (!t) return;
    urlIn.value = url;
    delete urlIn.dataset.bad;
    const f = activeFrame();
    f.src = url;
    f.hidden = false;
    tabs.forEach((x) => {
      if (x !== t && x.frame) x.frame.hidden = true;
    });
    empty.hidden = true;
    t.title = url.replace(/^https?:\/\//, '');
    t.blanked = false;
    setStatus(
      '正在载入 ' + url + ' · 一直空白多半是它拒绝被嵌，用「在系统浏览器打开」',
    );
    UIPrefs.set({ browserLast: url });
    paintChrome();
  }

  function openURL(raw) {
    const url = normalizeURL(raw);
    if (!url) {
      urlIn.dataset.bad = 'true';
      urlIn.focus();
      urlIn.select();
      setStatus('这个地址打不开：只接受 http / https。', true);
      return false;
    }
    const t = active || newTab();
    if (url !== current()) {
      t.hist.splice(t.hi + 1); // 从中间地址再打开时，后面的"未来"作废——和浏览器一样
      t.hist.push(url);
      t.hi = t.hist.length - 1;
    }
    show(url);
    return true;
  }

  function step(delta) {
    const t = active;
    if (!t) return;
    const next = t.hi + delta;
    if (next < 0 || next >= t.hist.length) return;
    t.hi = next;
    show(t.hist[t.hi]);
  }

  // 原地重载跨源会抛，所以换节点：clone 带齐 sandbox / referrerpolicy，
  // 但要先摘掉 src，否则插进去就按旧地址自己加载一遍。
  function reload() {
    const url = current();
    if (!url || !active) return;
    const old = activeFrame();
    const fresh = old.cloneNode();
    fresh.removeAttribute('src');
    old.replaceWith(fresh);
    active.frame = fresh;
    show(url);
  }

  function paintQuick() {
    quickBox.replaceChildren();
    const last = UIPrefs.get().browserLast;
    const items = [];
    if (last) items.push({ url: last, label: '上次看的' });
    QUICK.forEach((q) => {
      if (q.url !== last) items.push(q);
    });
    if (!items.length) return;
    quickBox.appendChild(el('span', 'bp-quick-label', '常用'));
    items.forEach((it) => {
      const b = el('button', 'bp-chip', it.label);
      b.type = 'button';
      b.dataset.url = it.url;
      b.title = it.url;
      b.addEventListener('click', () => openURL(it.url));
      quickBox.appendChild(b);
    });
  }

  function open() {
    if (!pane.hidden) return;
    opener = document.activeElement;
    pane.hidden = false;
    // 第一次打开给一个空标签（只有「上次看的」那颗芯片，不自动加载——本机服务可能已经停了）；
    // 再次打开则回到上次那一页（close 只清 src，不动地址栈与标签）
    if (!tabs.length) newTab();
    else if (current() && active.blanked) show(current());
    paintChrome();
    Dock.refresh();
    urlIn.focus();
    urlIn.select();
  }

  function close() {
    if (pane.hidden) return;
    pane.hidden = true;
    // 所有标签的 iframe 都摘掉 src：关了就断掉里面的请求，别让它们继续在后台跑。
    // 地址栈与标签列表留着，下次打开还是这些页
    tabs.forEach((t) => {
      if (t.frame) {
        t.frame.src = 'about:blank';
        t.frame.hidden = true;
      }
      t.blanked = true;
    });
    empty.hidden = false;
    setStatus('');
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
    Dock.refresh();
  }

  function toggle() {
    if (pane.hidden) open();
    else close();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    openURL(urlIn.value);
  });
  backBtn.addEventListener('click', () => step(-1));
  fwdBtn.addEventListener('click', () => step(1));
  $('#bp-reload').addEventListener('click', reload);
  // 关闭键已上移到坞的头部（#dock-close）：面板坞里 ✕ 应该关掉"当前这一页"，不只关浏览器

  $('#bp-external').addEventListener('click', () => {
    const url = current();
    if (!url) {
      setStatus('还没有地址，先打开一个再谈外部浏览器。', true);
      return;
    }
    // 这里不能图省事写 'noopener'：按规范那样传第三参，window.open 成功时也返回
    // null，于是"被拦了"这句永远报得出来——是假警报。改为拿到新窗口后亲手摘掉
    // opener（等价于 noopener，挡住反向 tabnabbing），返回值才真的能用来判成败。
    // 桌面壳里 window.open 一律被主进程拦下（返回 null），按返回值判会报一句假的「弹窗被拦」：
    // 走 preload 的 openExternal，由主进程 shell.openExternal 交给系统浏览器。
    const desk = window.gleamDesktop;
    if (desk && typeof desk.openExternal === 'function') {
      desk
        .openExternal(url)
        .then(() => setStatus('已在系统浏览器打开。'))
        .catch((err) =>
          setStatus(
            '没能交给系统浏览器：' + ((err && err.message) || err),
            true,
          ),
        );
      return;
    }
    const w = window.open(url, '_blank');
    if (w) {
      try {
        w.opener = null;
      } catch {
        /* 跨源时摘不动，也不影响 */
      }
    }
    setStatus(
      w
        ? '已在系统浏览器打开。'
        : '没弹出来：浏览器拦了弹窗，请在地址栏那里放行。',
      !w,
    );
  });
  // 用捕获阶段：一次 Esc 只该撤掉一层。模态自己的处理器在冒泡阶段跑，若我们也排在
  // 冒泡里，抽屉刚被它关掉、我们再查就查不到"有模态开着"了——两层一起消失。
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || pane.hidden) return;
      // 有模态开着时 Esc 归模态管，面板不该跟着一起消失。
      // 问的是「真渲染出来没有」而不是「有没有 hidden 属性」：hidden 挂在外层遮罩
      // （#me-overlay / #modal-overlay）上，对话节点自己永远不带，按属性筛会永远判成
      // 「有模态开着」，于是 Esc 再也关不掉这个面板。
      const modalOpen = [
        ...document.querySelectorAll('[aria-modal="true"]'),
      ].some((n) => n.getClientRects().length > 0);
      if (modalOpen) return;
      close();
    },
    { capture: true },
  );

  return {
    toggle,
    open,
    close,
    newTab,
    closeTab,
    isOpen: () => !pane.hidden,
    normalizeURL,
  };
})();

/* ============================================================
 * 审阅面板（批次 A1）：先用已有的改动清单，行内 diff 与文件清单在 A3 再铺开。
 * ============================================================ */
const ReviewPane = (() => {
  const box = $('#dock-review');
  if (!box) return { open() {}, close() {}, isOpen: () => false };
  async function open() {
    box.hidden = false;
    box.innerHTML =
      '<div class="skeleton" style="height:64px;margin:10px 12px"></div>';
    let latest = null;
    try {
      const { goals } = await api('GET', '/api/goals');
      const list = goals || [];
      // /api/goals 按时间**倒序**回（新的在前，见 handleGoalList），所以第一条才是最新一轮。
      latest = list[0] || null;
    } catch {
      /* 拉不到就按空态画，不编东西出来 */
    }
    box.innerHTML = '';
    box.appendChild(
      el('div', 'review-head', latest ? '最近一轮改动' : '还没有可审阅的改动'),
    );
    const slot = el('div', 'review-slot');
    box.appendChild(slot);
    if (!latest) {
      slot.appendChild(
        el('p', 'field-hint', '跑一次任务之后，这里会列出它动了哪些文件。'),
      );
      return;
    }
    renderChangesInto(
      slot,
      latest.task_id,
      latest.result && latest.result.changes,
    );
  }
  function close() {
    box.hidden = true;
  }
  return { open, close, isOpen: () => !box.hidden };
})();

const Dock = (() => {
  const dock = $('#dock');
  if (!dock)
    return { open() {}, close() {}, refresh() {}, isOpen: () => false };
  const tabs = [...dock.querySelectorAll('.dock-tab')];
  const dockBody = dock.querySelector('.dock-body');
  const panes = { browser: $('#browser-pane'), review: $('#dock-review') };
  let active = UIPrefs.get().dockTab === 'review' ? 'review' : 'browser';

  function paint() {
    tabs.forEach((b) => {
      const on = b.dataset.dtab === active;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    Object.entries(panes).forEach(([k, p]) => {
      const wrap = p && p.closest('.dock-pane');
      if (wrap) wrap.hidden = k !== active;
    });
    UIPrefs.set({ dockTab: active });
  }
  // 只对齐可见性，不主动开面板：BrowserPane 自己在开合，这里跟着它走
  function refresh() {
    const anyOpen = BrowserPane.isOpen() || ReviewPane.isOpen();
    dock.hidden = !anyOpen;
    if (!anyOpen) return;
    if (active === 'review' && !ReviewPane.isOpen()) active = 'browser';
    else if (active === 'browser' && !BrowserPane.isOpen()) active = 'review';
    paint();
  }
  function show(tab) {
    active = tab;
    Popovers.closeAll(); // 坞一开，输入框那些弹层先收掉，别叠在一起
    if (tab === 'review') ReviewPane.open();
    else BrowserPane.open();
    refresh();
  }
  function close() {
    // 头部 ✕：收掉整个坞（两页都关，不留一个空壳）
    BrowserPane.close();
    ReviewPane.close();
    refresh();
  }

  tabs.forEach((b) => b.addEventListener('click', () => show(b.dataset.dtab)));
  $('#dock-close').addEventListener('click', close);

  // 新标签：浏览器面板里开一个新标签（浏览器没开就先开起来）
  $('#dock-new').addEventListener('click', () => {
    BrowserPane.newTab();
  });

  // 拆分：坞内左右并排显示两栏（浏览器 + 审阅）。再点一次合回去。
  const splitBtn = $('#dock-split');
  splitBtn.addEventListener('click', () => {
    const on = !dockBody.classList.contains('is-split');
    dockBody.classList.toggle('is-split', on);
    splitBtn.setAttribute('aria-pressed', String(on));
    splitBtn.title = on ? '取消拆分' : '拆分面板';
  });

  const maxBtn = $('#dock-max');
  maxBtn.addEventListener('click', () => {
    const on = !dock.classList.contains('is-max');
    dock.classList.toggle('is-max', on);
    maxBtn.setAttribute('aria-pressed', String(on));
    maxBtn.title = on ? '还原面板宽度' : '最大化面板';
  });

  // 拖左缘调宽：宽度记在本机，下次开还是这个宽度
  const handle = $('#dock-resize');
  const savedW = Number(UIPrefs.get().dockW);
  if (savedW >= 320) dock.style.width = savedW + 'px';
  let drag = null;
  handle.addEventListener('pointerdown', (e) => {
    if (dock.classList.contains('is-max')) return;
    const r = dock.getBoundingClientRect();
    drag = { x: e.clientX, w: r.width };
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const w = Math.max(
      320,
      Math.min(drag.w - (e.clientX - drag.x), window.innerWidth - 260),
    );
    dock.style.width = Math.round(w) + 'px';
  });
  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      /* 已经释放 */
    }
    UIPrefs.set({ dockW: Math.round(dock.getBoundingClientRect().width) });
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);

  // Esc 关审阅页；浏览器页的 Esc 由 BrowserPane 自己管（它还要先看有没有模态开着）
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || dock.hidden || active !== 'review') return;
      const modalOpen = [
        ...document.querySelectorAll('[aria-modal="true"]'),
      ].some((n) => n.getClientRects().length > 0);
      if (modalOpen) return;
      close();
    },
    { capture: true },
  );

  return { open: show, close, refresh, isOpen: () => !dock.hidden };
})();

/* ---------- 两侧边缘拖宽：左＝侧栏（拖到最左＝收起），右＝右侧栏（拖到最右＝关闭） ---------- */
// dir=+1：指针往右＝面板变宽（在左边那块）；dir=-1：指针往左＝面板变宽（在右边那块）
const makeSash = ({
  handleSel,
  panelSel,
  dir,
  min,
  max,
  closeAt,
  apply,
  save,
  close,
}) => {
  const handle = $(handleSel);
  const panel = $(panelSel);
  if (!handle || !panel) return;
  const root = document.documentElement;
  let drag = null;
  const width = () => panel.getBoundingClientRect().width;
  const rawW = (d, x) => Math.round(d.w + dir * (x - d.x));

  // 辉光跟着指针在线上走：只取它在热区里的纵向位置，横向永远贴着那条线。
  // 参数就是 clientY——这里写成对象再读 .clientY 会得到 NaN，样式算不出 transform，
  // 光就死在原位不动了。
  const glowTo = (clientY) =>
    handle.style.setProperty(
      '--drag-y',
      Math.round(clientY - handle.getBoundingClientRect().top) + 'px',
    );

  handle.addEventListener('pointerdown', (e) => {
    if (panel.getClientRects().length === 0) return; // 面板收起了就别拖
    drag = { x: e.clientX, w: width(), lastX: e.clientX };
    // 钉住内容宽度：拖动期间里面那层不重排，只由外面裁切（见 .sidebar-inner）
    root.style.setProperty('--side-w-lock', Math.round(drag.w) + 'px');
    // 捕获拿不到也别散架：move/up 都挂在 window 上，捕获只是让它更跟手
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      /* 指针已经不在了 */
    }
    root.classList.add('sidebar-dragging');
    handle.classList.add('is-dragging');
    glowTo(e.clientY);
    e.preventDefault();
  });

  // 监听挂在 window 的捕获阶段：指针移出窗口、或捕获没拿到时，拖动照样能收尾。
  // 早先只挂在 handle 上，指针 up 丢一次就永远停在「拖动中」——那条线会一直留在界面上。
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!drag) return;
      // 自救：还在拖动状态、但按键已经松开了——说明 up 半路丢了，就地收尾
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        endDrag(e);
        return;
      }
      drag.lastX = e.clientX;
      glowTo(e.clientY);
      apply(Math.max(0, Math.min(rawW(drag, e.clientX), max)));
    },
    true,
  );

  const endDrag = (e) => {
    if (!drag) return;
    const x = typeof e.clientX === 'number' ? e.clientX : drag.lastX;
    const raw = rawW(drag, x),
      keep = drag.w;
    drag = null;
    root.classList.remove('sidebar-dragging');
    handle.classList.remove('is-dragging');
    handle.style.removeProperty('--drag-y');
    root.style.removeProperty('--side-w-lock');
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      /* 已经释放 */
    }
    // 先让过渡属性重新生效并落一次样式，否则这一帧起不了动画
    void root.offsetWidth;
    if (raw <= closeAt) {
      apply(Math.max(min, Math.min(keep, max))); // 留着收起前的宽度，再打开时还回来
      close(); // 收起/关闭走各自既有那条路径
      return;
    }
    const w = Math.max(min, Math.min(raw, max));
    apply(w);
    if (save) save(w);
  };
  window.addEventListener('pointerup', endDrag, true);
  window.addEventListener('pointercancel', endDrag, true);
  handle.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('blur', endDrag);
};

// 左侧栏：宽度落在 --side-w；拖到最左＝收起
makeSash({
  handleSel: '#sidebar-resize',
  panelSel: '#sidebar',
  dir: 1,
  min: 200,
  max: 420,
  closeAt: 150,
  apply: (w) =>
    document.documentElement.style.setProperty(
      '--side-w',
      Math.round(w) + 'px',
    ),
  save: (w) => UIPrefs.set({ sidebarW: w }),
  close: () => $('#sidebar-toggle').click(),
});
/* ---------- 初始化 ---------- */
applyTheme();
api('GET', '/api/info')
  .then((info) => {
    const v = $('#me-version');
    if (v && info.version) v.textContent = 'v' + info.version;
    LiveRail.facts(info);
  })
  .catch(() => {});

/* ---------- 首次引导 ---------- */
const Onboarding = (function () {
  let providers = [];
  let selectedProvider = null;
  let selectedPlan = null;
  let selectedModel = '';
  let selectedMode = 'auto';
  let selectedRole = 'general';

  function show(step) {
    const overlay = $('#onboarding-overlay');
    overlay.hidden = false;
    for (let i = 0; i < 5; i++) {
      const page = $(`#ob-page-${i}`);
      page.hidden = i !== step;
      const dot = overlay.querySelector(`.onboarding-dot[data-step="${i}"]`);
      dot.classList.toggle('active', i === step);
      dot.classList.toggle('done', i < step);
    }
    if (step === 1) renderProviders();
    if (step === 2) {
      const p = providers.find((x) => x.id === selectedProvider);
      if (p)
        $('#ob-key-desc').textContent =
          `${p.name} 的 API Key，填好后测试连通性。`;
      $('#ob-api-key').value = '';
      $('#ob-test-result').hidden = true;
    }
    if (step === 3) {
      renderModes();
    }
    if (step === 4) {
      renderRoles();
    }
  }

  function hide() {
    $('#onboarding-overlay').hidden = true;
    localStorage.setItem('gleam-onboarding-done', '1');
  }

  function renderProviders() {
    const box = $('#ob-providers');
    box.innerHTML = '';
    providers.forEach((p) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'onboarding-provider';
      card.dataset.id = p.id;
      card.innerHTML = `<span class="ob-p-name">${esc(p.name)}</span><span class="ob-p-id">${esc(p.id)}</span>`;
      card.addEventListener('click', () => {
        box
          .querySelectorAll('.onboarding-provider')
          .forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        selectedProvider = p.id;
        selectedPlan = p.plans && p.plans[0] ? p.plans[0].kind : 'token';
        selectedModel = (p.models && p.models[0]) || '';
        $('#ob-next-1').disabled = false;
      });
      box.appendChild(card);
    });
  }

  function renderModes() {
    const box = $('#ob-modes');
    if (!box) return;
    box.querySelectorAll('.onboarding-mode').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.mode === selectedMode);
      btn.addEventListener('click', () => {
        box
          .querySelectorAll('.onboarding-mode')
          .forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedMode = btn.dataset.mode;
      });
    });
  }

  // 角色选择只做本机持久化（localStorage），和 gleam-onboarding-done 同样的做法——
  // 不是跨设备账号级的"默认角色"，只是这台机器下次打开时记住你选的那个。
  function renderRoles() {
    const box = $('#ob-roles');
    if (!box) return;
    box.querySelectorAll('.onboarding-mode').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.role === selectedRole);
      btn.addEventListener('click', () => {
        box
          .querySelectorAll('.onboarding-mode')
          .forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedRole = btn.dataset.role;
      });
    });
  }

  async function testConnection() {
    const btn = $('#ob-test-btn');
    const out = $('#ob-test-result');
    btn.disabled = true;
    out.hidden = false;
    out.className = 'onboarding-test-result testing';
    out.textContent = '正在探测…';
    const key = $('#ob-api-key').value.trim();
    try {
      const r = await api('POST', '/api/llm/test', {
        provider_id: selectedProvider,
        model: selectedModel,
        api_key: key,
      });
      if (r.ok) {
        const lat = Number.isFinite(r.latency_ms) ? ` · ${r.latency_ms}ms` : '';
        out.textContent = r.kind === 'mock' ? 'Mock 模型' : `连接成功${lat}`;
        out.className = 'onboarding-test-result ok';
      } else {
        const hints = {
          auth: 'Key 无效或已过期',
          timeout: '连接超时',
          network: '网络不通',
          provider: '厂商服务异常',
          api: '接口返回错误',
          not_found: '接口不存在',
          rate_limited: '请求过于频繁',
          config: '配置有误',
        };
        out.textContent =
          (hints[r.kind] || '连接失败') + (r.message ? `（${r.message}）` : '');
        out.className = 'onboarding-test-result fail';
      }
    } catch (err) {
      out.textContent = `测试失败：${err.message}`;
      out.className = 'onboarding-test-result fail';
    } finally {
      btn.disabled = false;
    }
  }

  async function finish() {
    const key = $('#ob-api-key').value.trim();
    if (!key) {
      toast('请先填写 API Key', 'error');
      return;
    }
    const btn = $('#ob-finish');
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      const r = await api('POST', '/api/onboarding', {
        provider_id: selectedProvider,
        plan: selectedPlan || 'token',
        model: selectedModel,
        api_key: key,
        mode: selectedMode || 'auto',
      });
      if (r.test_result && r.test_result.ok) {
        toast('配置成功，开始使用吧', 'success');
      } else {
        toast('已保存，但连接测试未通过，可在设置页调整', 'warning');
      }
      // 角色只做本机记忆：下次打开直接用这个角色，而不是每次都从通用助手开始。
      // 不写后端，不跨设备同步——跟 gleam-onboarding-done 同一套诚实边界。
      // 名字直接读被选中按钮上的文案，不去查一个并不存在的全局角色表——
      // /api/roles 的结果只活在 loadRoles() 的局部变量里，这里拿不到。
      if (selectedRole && selectedRole !== 'general') {
        localStorage.setItem('gleam-default-role', selectedRole);
        const btn = document.querySelector(
          `#ob-roles .onboarding-mode[data-role="${selectedRole}"] strong`,
        );
        selectRole(selectedRole, btn ? btn.textContent : selectedRole);
      }
      hide();
      loadSettings();
    } catch (err) {
      toast(`保存失败：${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '完成';
    }
  }

  async function start() {
    if (localStorage.getItem('gleam-onboarding-done')) return;
    try {
      const data = await api('GET', '/api/onboarding');
      if (!data.needs_onboarding) {
        hide();
        return;
      }
      providers = data.providers || [];
      show(0);

      $('#ob-next-0').onclick = () => show(1);
      $('#ob-skip').onclick = () => hide();
      $('#ob-back-1').onclick = () => show(0);
      $('#ob-next-1').onclick = () => {
        if (selectedProvider) show(2);
      };
      $('#ob-back-2').onclick = () => show(1);
      $('#ob-next-2').onclick = () => show(3);
      $('#ob-back-3').onclick = () => show(2);
      $('#ob-test-btn').onclick = () => testConnection();
      $('#ob-next-3').onclick = () => show(4);
      $('#ob-back-4').onclick = () => show(3);
      $('#ob-finish').onclick = () => finish();
      $('#ob-api-key').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') show(3);
      });
    } catch {
      /* 引导加载失败不阻塞主界面 */
    }
  }

  return { start };
})();

/* ---------- 头像菜单 + 外观子菜单 ---------- */
const MeMenu = (() => {
  const menu = $('#me-menu');
  const btn = $('#open-me');
  const sub = $('#me-appearance');
  function syncChecks() {
    applyTheme();
    const signedIn = !$('#me-user').hidden;
    menu.querySelector('[data-me="signout"]').hidden = !signedIn;
    menu.querySelector('[data-me-signout-sep]').hidden = !signedIn;
  }
  // 菜单贴在用户行正上方、与侧栏左缘对齐；侧栏收起时退回按钮右侧
  function place() {
    const row = btn.closest('.user-row') || btn;
    const r = row.getBoundingClientRect();
    const collapsed = r.width === 0;
    const anchor = collapsed ? $('#sidebar-toggle').getBoundingClientRect() : r;
    menu.style.left = Math.round(collapsed ? anchor.left : r.left + 12) + 'px';
    menu.style.bottom =
      Math.max(8, Math.round(window.innerHeight - r.top + 11)) + 'px';
  }
  // 子菜单顶边对齐触发项；超出视口底部时整体上移，留 16px 余量
  function clampFlyout(fly) {
    if (!fly) return;
    fly.style.top = '';
    const rect = fly.getBoundingClientRect();
    const over = rect.bottom - (window.innerHeight - 16);
    if (over > 0) fly.style.top = -Math.round(over) + 'px';
  }
  function setSub(open) {
    sub.classList.toggle('open', open);
    sub
      .querySelector('[data-me="appearance"]')
      .setAttribute('aria-expanded', String(open));
    if (open) clampFlyout(sub.querySelector(':scope > .menu-flyout'));
    if (!open) openLeaf(null);
  }
  // 三级子菜单：同一时刻只开一个
  function openLeaf(leaf) {
    sub.querySelectorAll('.menu-flyout .menu-sub').forEach((s) => {
      const on = s === leaf;
      s.classList.toggle('open', on);
      s.querySelector('[data-sub]').setAttribute('aria-expanded', String(on));
      if (on) clampFlyout(s.querySelector(':scope > .menu-flyout'));
    });
  }
  sub
    .querySelectorAll('.menu-flyout .menu-sub')
    .forEach((s) => s.addEventListener('mouseenter', () => openLeaf(s)));
  function open() {
    syncChecks();
    place();
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    menu.querySelector('.menu-item').focus();
  }
  function close() {
    if (menu.hidden) return;
    menu.hidden = true;
    setSub(false);
    btn.setAttribute('aria-expanded', 'false');
  }
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.hidden) open();
    else close();
  });
  menu.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  window.addEventListener('resize', close);
  sub.addEventListener('mouseenter', () => setSub(true));
  sub.addEventListener('mouseleave', () => setSub(false));
  menu.addEventListener('click', async (e) => {
    const pr = e.target.closest('[data-pref]');
    if (pr) {
      UIPrefs.set({ [pr.dataset.pref]: pr.dataset.val });
      return;
    }
    const leaf = e.target.closest('[data-sub]');
    if (leaf) {
      const s = leaf.closest('.menu-sub');
      openLeaf(s.classList.contains('open') ? null : s);
      return;
    }
    const it = e.target.closest('[data-me]');
    if (!it) return;
    const act = it.dataset.me;
    if (act === 'appearance') {
      setSub(!sub.classList.contains('open'));
      return;
    }
    close();
    if (act === 'settings') showView('settings');
    else if (act === 'growth') showView('growth');
    else if (act === 'update') $('#me-update').click();
    else if (act === 'help') $('#me-help').click();
    else if (act === 'account') MeDrawer.open();
    else if (act === 'signout') $('#me-signout').click();
  });
  return { open, close };
})();
$('#sp-account').addEventListener('click', () => MeDrawer.open());
// Ctrl/⌘ + , 打开设置：已并入 chrome.js 的全局键位表（可在「设置 → 快捷键」里改）。
$('#memory-empty-write').addEventListener('click', () =>
  $('#memory-content').focus(),
);

/* Command palette (Ctrl+K): actions, module jumps, sessions and goals. */
const TaskSearch = (() => {
  const overlay = $('#task-search');
  const input = $('#task-search-input');
  const list = $('#task-search-list');
  const count = $('#task-search-count');
  const ACTIONS = [
    [
      'new',
      '新任务',
      '清空对话上下文，回到输入',
      'new task 新建 任务',
      () => $('#convo-new').click(),
    ],
    [
      'workspace',
      '新建工作区',
      '把一个目录加进来',
      'workspace 工作区 目录 新建',
      () => $('#space-new').click(),
    ],
    [
      'live',
      '现场栏',
      '进度、审批与事件流水',
      'live rail 现场 进度 审批',
      () => $('#rail-open').click(),
    ],
    [
      'terminal',
      '终端',
      '在底部执行命令',
      'terminal 终端 shell',
      () => Terminal.toggle(),
    ],
    [
      'browser',
      '内置浏览器',
      '查看本机服务',
      'browser 浏览器 预览',
      () => BrowserPane.open(),
    ],
    [
      'files',
      '工作区文件',
      '选一个文件引用到输入框',
      'files 文件 工作区',
      () => WorkspaceFiles.open(),
    ],
    [
      'help',
      '帮助',
      '快捷键与使用说明',
      'help 帮助 文档',
      () => $('#help-btn').click(),
    ],
  ];
  let items = [];
  let shown = [];
  let sel = 0;
  let lastFocus = null;
  const fmtTime = (s) => {
    if (!s) return '';
    const d = new Date(s);
    if (isNaN(d)) return '';
    const today = new Date();
    return d.toDateString() === today.toDateString()
      ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
  };
  const entry = (kind, group, id, title, sub, hay, extra) => ({
    kind,
    group,
    id,
    title,
    sub,
    hay: `${title} ${sub} ${hay}`.toLowerCase(),
    ...extra,
  });
  async function collect() {
    const out = [
      ...ACTIONS.map(([id, title, sub, hay, run]) =>
        entry('action', '动作', id, title, sub, hay, { run, hint: '动作' }),
      ),
      ...MODULES.map(({ id, title, desc, keywords }) =>
        entry('view', '跳转', id, title, desc, keywords, { hint: '模块' }),
      ),
    ];
    const spaceName = new Map(
      (spaceState.spaces || []).map((sp) => [sp.id, sp.name]),
    );
    let convos = [];
    try {
      convos = (await api('GET', '/api/conversations')).conversations || [];
    } catch {
      convos = [];
    }
    convos
      .map((c) =>
        entry(
          'convo',
          '会话',
          c.id,
          c.title || '新对话',
          [
            spaceName.get(c.space_id || 'default') || '默认空间',
            c.preview || '',
          ]
            .filter(Boolean)
            .join(' · '),
          `${c.title} ${c.preview || ''} ${c.id}`,
          { time: c.updated_at },
        ),
      )
      .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0))
      .forEach((it) => out.push(it));
    [...tasks.values()].forEach((t) => {
      const i = t.info || {};
      out.push(
        entry(
          'goal',
          '目标',
          i.task_id,
          i.goal || '目标',
          STATUS_LABEL[i.status] || i.status || '',
          `${i.goal || ''} ${i.task_id || ''}`,
          { time: i.created_at || i.started_at },
        ),
      );
    });
    return out;
  }
  function render() {
    const q = input.value.trim().toLowerCase();
    shown = q ? items.filter((it) => it.hay.includes(q)) : items;
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    count.textContent = String(shown.length);
    list.innerHTML = '';
    if (!shown.length) {
      list.appendChild(el('div', 'search-empty', `没有匹配「${q}」的结果`));
      return;
    }
    let group = '';
    shown.slice(0, 200).forEach((it, i) => {
      if (it.group !== group) {
        group = it.group;
        list.appendChild(el('div', 'search-group', group));
      }
      const row = el('button', 'search-row' + (i === sel ? ' active' : ''));
      row.type = 'button';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === sel));
      row.innerHTML = `<span class="search-row-title">${esc(it.title)}</span><span class="search-row-sub">${esc(it.sub)}</span><span class="search-row-time">${esc(it.hint || fmtTime(it.time))}</span>`;
      row.addEventListener('mousemove', () => {
        if (sel !== i) {
          sel = i;
          paintSel();
        }
      });
      row.addEventListener('click', () => choose(it));
      list.appendChild(row);
    });
  }
  function paintSel() {
    const rows = [...list.querySelectorAll('.search-row')];
    rows.forEach((r, i) => {
      r.classList.toggle('active', i === sel);
      r.setAttribute('aria-selected', String(i === sel));
    });
    const cur = rows[sel];
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }
  function choose(it) {
    close();
    if (it.kind === 'action') {
      it.run();
      return;
    }
    ShellLayout.closeHistory();
    if (it.kind === 'view') {
      showView(it.id);
      return;
    }
    if (it.kind === 'convo') {
      showView('goals');
      openConvo(it.id);
      return;
    }
    showView('goals');
    const t = tasks.get(it.id);
    if (t && t.card && t.card.isConnected)
      t.card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  async function open() {
    lastFocus = document.activeElement;
    overlay.hidden = false;
    input.value = '';
    sel = 0;
    list.innerHTML = '<div class="search-empty">加载中…</div>';
    input.focus();
    items = await collect();
    render();
  }
  function close() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  input.addEventListener('input', () => {
    sel = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (shown.length) {
        sel = (sel + 1) % Math.min(shown.length, 200);
        paintSel();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length) {
        sel =
          (sel - 1 + Math.min(shown.length, 200)) % Math.min(shown.length, 200);
        paintSel();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (shown[sel]) choose(shown[sel]);
    }
  });
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) {
      close();
      return;
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      (e.key === 'k' || e.key === 'K') &&
      !e.isComposing
    ) {
      e.preventDefault();
      if (overlay.hidden) open();
      else close();
    }
  });
  $('#task-search-open').addEventListener('click', open);
  return { open, close };
})();

// 设置面板：分区标题挪到卡片上方，卡片只装设置行
document
  .querySelectorAll('.settings-panel > .card > .section-title:first-child')
  .forEach((h) => {
    h.classList.add('settings-section-label');
    h.parentElement.before(h);
  });

/* ============================================================
 * 站点：模板轮播（首页）+ 「站点」页
 *
 * 模板是 Gleam 自己写的起手式：点一下只是把一句建站目标填进输入框并挂上「站点」芯片，
 * 不会替你提交，也不会凭空生成文件。缩略图是对应骨架页面的截图（static/sites/*.webp）。
 * 「我的站点」只列真实存在的东西：各空间文件夹里 sites/ 等位置的 index.html，
 * 用与文件选择器相同的只读工具（file.search / file.read）扫出来；扫不到就是空态。
 * ============================================================ */
const SITE_CATS = [
  { id: 'landing', label: '落地页' },
  { id: 'portfolio', label: '作品集' },
  { id: 'blog', label: '博客与内容' },
  { id: 'dashboard', label: '数据看板' },
  { id: 'internal', label: '内部工具' },
  { id: 'other', label: '其他' },
];
const SITE_TEMPLATES = [
  {
    id: 'notes-app',
    cat: 'landing',
    title: '本地笔记应用 · 产品落地页',
    prompt:
      '为一款本地优先的笔记应用做产品落地页：首屏标语与两个行动按钮、三项特性介绍、价格区与常见问题。',
  },
  {
    id: 'night-ride',
    cat: 'landing',
    title: '城市夜骑活动 · 报名页',
    prompt:
      '为一场城市夜骑活动做报名落地页：活动主视觉、时间地点、路线说明、报名表单（姓名、手机、车型），以及注意事项。',
  },
  {
    id: 'street-photo',
    cat: 'portfolio',
    title: '街头摄影 · 暗色作品集',
    prompt:
      '做一个街头摄影师的暗色作品集：顶部姓名与简介、按年份筛选、瀑布流照片网格（用占位色块代替照片）、点击放大的灯箱。',
  },
  {
    id: 'illustrator',
    cat: 'portfolio',
    title: '插画师 · 个人作品主页',
    prompt:
      '做一个插画师的个人作品主页：大号姓名标题、三栏精选作品卡片（作品名 + 年份）、合作邀约区和联系方式，风格明亮活泼。',
  },
  {
    id: 'tech-blog',
    cat: 'blog',
    title: '极简技术博客 · 首页',
    prompt:
      '做一个极简技术博客：站点名与一句话简介、文章列表（标题、日期、标签、两行摘要）、标签云和订阅入口，阅读舒适、深浅两套配色。',
  },
  {
    id: 'reading-weekly',
    cat: 'blog',
    title: '读书笔记周刊 · 归档页',
    prompt:
      '做一个读书笔记周刊的归档页：刊头、按期号排列的卡片（期号、本期书名、一句摘录）、搜索框与按年份分组，排版偏杂志感。',
  },
  {
    id: 'budget',
    cat: 'dashboard',
    title: '家庭记账 · 月度看板',
    prompt:
      '做一个家庭记账的月度看板：读取同目录 data.json（先生成一份示例数据并标明是示例），展示收支概览、按分类的环形图、按周的柱状图和最近流水表。',
  },
  {
    id: 'team-weekly',
    cat: 'dashboard',
    title: '团队周报 · 指标看板',
    prompt:
      '做一个团队周报指标看板：本地 data.json 驱动（先生成示例并标注），包含本周完成事项、进行中事项、阻塞项列表和一条趋势折线，适合投屏。',
  },
  {
    id: 'room-booking',
    cat: 'internal',
    title: '会议室预约 · 内部表单',
    prompt:
      '做一个会议室预约的内部小工具：左侧房间列表、右侧按小时的时间格，点格子弹出预约表单，数据存浏览器 localStorage，不需要后端。',
  },
  {
    id: 'asset-lending',
    cat: 'internal',
    title: '设备借用登记 · 内部工具',
    prompt:
      '做一个设备借用登记台：设备表格（名称、编号、状态、借用人）、借出与归还按钮、按状态筛选，数据存 localStorage，可导出 CSV。',
  },
  {
    id: 'party-invite',
    cat: 'other',
    title: '生日派对邀请函 · 单页',
    prompt:
      '做一张生日派对的网页邀请函：大号标题、时间地点、一段手写感的邀请语、加入日历按钮和回执表单（是否出席、人数）。',
  },
  {
    id: 'countdown',
    cat: 'other',
    title: '发布会倒计时 · 单页',
    prompt:
      '做一个发布会倒计时单页：全屏深色背景、居中的天/时/分/秒倒计时（目标时间写在页面顶部的常量里）、一句标语和预约提醒按钮。',
  },
];

function startSiteFromTemplate(t) {
  if (viewingConvo || document.documentElement.dataset.view !== 'goals')
    showView('goals');
  goalInput.value = i18nValue(
    `在工作区新建 sites/${t.id}/index.html：${t.prompt}单文件 HTML + CSS，不依赖外部资源，桌面和手机都能看。`,
  );
  goalInput.dispatchEvent(new Event('input', { bubbles: true }));
  setSiteMode(true);
  goalInput.focus();
  goalInput.selectionStart = goalInput.selectionEnd = goalInput.value.length;
}

const SiteTemplates = (() => {
  let cat = SITE_CATS[0].id;
  function paint(box) {
    // 站点模板仅站点模式下出现；setSiteMode 控制显隐
    if (!siteMode) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = `<div class="site-tpl-head">
        <div class="site-tpl-tabs" role="tablist" aria-label="模板分类">${SITE_CATS.map(
          (c) =>
            `<button type="button" role="tab" data-cat="${c.id}" aria-selected="${c.id === cat}">${esc(c.label)}</button>`,
        ).join('')}</div>
        <div class="site-tpl-nav">
          <button type="button" class="icon-btn" data-dir="-1" aria-label="上一组"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg></button>
          <button type="button" class="icon-btn" data-dir="1" aria-label="下一组"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button>
          <button type="button" class="icon-btn" data-close aria-label="收起站点模板" title="收起（可在「站点」页重新打开）"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>
      </div>
      <div class="site-tpl-row" role="list"></div>`;
    const row = box.querySelector('.site-tpl-row');
    // 一条横向轨道按分类顺序排开；分类标签只是跳转锚点，滚动时高亮跟着走
    SITE_CATS.forEach((c) =>
      SITE_TEMPLATES.filter((t) => t.cat === c.id).forEach((t) => {
        const card = el('button', 'site-tpl-card');
        card.type = 'button';
        card.dataset.cat = t.cat;
        card.setAttribute('role', 'listitem');
        card.title = '用这个模板起一个站点（只填进输入框，不会自动提交）';
        card.innerHTML = `<span class="site-tpl-thumb"><img src="/assets/sites/${esc(t.id)}.webp" alt="" loading="lazy" width="400" height="250"></span><span class="site-tpl-title">${esc(t.title)}</span>`;
        card.addEventListener('click', () => startSiteFromTemplate(t));
        row.appendChild(card);
      }),
    );
    const tabs = [...box.querySelectorAll('.site-tpl-tabs [data-cat]')];
    const prev = box.querySelector('[data-dir="-1"]');
    const next = box.querySelector('[data-dir="1"]');
    const mark = (id) => {
      cat = id;
      tabs.forEach((x) =>
        x.setAttribute('aria-selected', String(x.dataset.cat === id)),
      );
    };
    const sync = () => {
      const max = row.scrollWidth - row.clientWidth;
      prev.disabled = row.scrollLeft <= 1;
      next.disabled = row.scrollLeft >= max - 1;
      if (jumping) return;
      const first = [...row.children].find(
        (c) => c.offsetLeft + c.offsetWidth / 2 >= row.scrollLeft,
      );
      if (first)
        mark(row.scrollLeft >= max - 1 && max > 0 ? cat : first.dataset.cat);
    };
    let jumping = null;
    tabs.forEach((b) =>
      b.addEventListener('click', () => {
        mark(b.dataset.cat);
        const target = row.querySelector(
          `.site-tpl-card[data-cat="${b.dataset.cat}"]`,
        );
        if (!target) return;
        clearTimeout(jumping);
        jumping = setTimeout(() => {
          jumping = null;
          sync();
        }, 600);
        row.scrollTo({ left: target.offsetLeft, behavior: 'smooth' });
      }),
    );
    [prev, next].forEach((b) =>
      b.addEventListener('click', () => {
        row.scrollBy({
          left: Number(b.dataset.dir) * row.clientWidth * 0.8,
          behavior: 'smooth',
        });
      }),
    );
    row.addEventListener('scroll', sync, { passive: true });
    requestAnimationFrame(() => {
      const target = row.querySelector(`.site-tpl-card[data-cat="${cat}"]`);
      if (target && cat !== SITE_CATS[0].id) row.scrollLeft = target.offsetLeft;
      mark(cat);
      sync();
    });
    box.querySelector('[data-close]').addEventListener('click', () => {
      setSiteMode(false);
      toast('已收起站点模板，可在「站点」页重新打开', 'success', 2600);
    });
  }
  function restore() {
    UIPrefs.set({ siteTplHidden: false });
    const box = document.querySelector('#goals-empty .site-tpl');
    if (box) paint(box);
  }
  return { paint, restore };
})();

// 「站点」页：扫各空间文件夹里的 index.html。只读、只扫，不建也不删。
const SITE_SKIP =
  /[\/\\](node_modules|\.[^\/\\]+|vendor|bower_components)[\/\\]/;
async function loadSites() {
  const body = $('#sites-body');
  const note = $('#sites-note');
  const layout = UIPrefs.get().sitesLayout || 'grid';
  body.dataset.layout = layout;
  document
    .querySelectorAll('.sites-layout [data-layout]')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.layout === layout)),
    );
  body.innerHTML =
    '<div class="sites-grid">' +
    '<div class="site-card skeleton-card"><div class="skeleton" style="height:100%"></div></div>'.repeat(
      3,
    ) +
    '</div>';
  note.hidden = true;
  let spaces;
  try {
    const sv = await api('GET', '/api/spaces');
    spaces = (sv.spaces || [])
      .filter((s) => s.path)
      .map((s) => ({ name: s.name, path: s.path }));
    if (!spaces.length && sv.workspace)
      spaces = [{ name: '当前工作区', path: sv.workspace }];
  } catch (err) {
    try {
      const ws = await api('GET', '/api/workspace');
      spaces = ws.workspace ? [{ name: '当前工作区', path: ws.workspace }] : [];
    } catch (e2) {
      loadError(body, e2, loadSites);
      return;
    }
  }
  const seen = new Set();
  const found = [];
  let skipped = 0;
  for (const sp of spaces) {
    if (seen.has(sp.path)) continue;
    seen.add(sp.path);
    try {
      const res = await api('POST', '/api/tools/call', {
        name: 'file.search',
        args: { root: sp.path, pattern: 'index.html' },
      });
      (res.output?.files || []).forEach((f) => {
        if (SITE_SKIP.test(f)) return;
        found.push({
          file: f,
          dir: f.replace(/[\/\\][^\/\\]+$/, ''),
          space: sp,
        });
      });
    } catch {
      skipped++;
    }
  }
  // 只列 Gleam 自己生成的。「是不是这款软件做的」不能靠目录名猜：拿任务归档里的
  // 改动清单当凭据——那个 index.html 真被某次任务写过，才算数。
  let owned = null;
  try {
    const { goals } = await api('GET', '/api/goals');
    owned = new Set();
    (goals || []).forEach((g) => {
      ((g.result || {}).changes || []).forEach((c) => {
        if (c && c.path) owned.add(normPath(c.path));
      });
    });
  } catch {
    /* 归档拉不到就不过滤：宁可多列，也不凭空把列表清空 */
  }
  const mine = owned ? found.filter((f) => owned.has(normPath(f.file))) : found;
  const notMine = found.length - mine.length;

  // 标题与预览都来自文件本身；最多读 24 个，避免大仓库里一口气读太多
  const sites = mine.slice(0, 24);
  await Promise.all(
    sites.map(async (s) => {
      try {
        const r = await api('POST', '/api/tools/call', {
          name: 'file.read',
          args: { path: s.file },
        });
        s.html = r.output?.content || '';
        s.size = r.output?.size || 0;
        const m = s.html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
        s.title = m ? m[1].trim() : '';
      } catch {
        s.html = '';
      }
    }),
  );
  const bits = [];
  if (skipped)
    bits.push(
      `有 ${skipped} 个空间不在当前工作区范围内，切到那个空间再刷新就能扫到`,
    );
  if (notMine) bits.push(`${notMine} 个 index.html 不是 Gleam 生成的，已略过`);
  if (mine.length > sites.length)
    bits.push(`共 ${mine.length} 个，这里先列前 ${sites.length} 个`);
  if (bits.length) {
    note.hidden = false;
    note.textContent = bits.join('；') + '。';
  }
  renderSites(body, sites);
}

// 路径统一成小写正斜杠再比：任务归档与 file.search 给的斜杠方向、大小写都不一定一致
function normPath(p) {
  return String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

let sitesResizeObserver = null;
function renderSites(body, sites) {
  if (sitesResizeObserver) {
    sitesResizeObserver.disconnect();
    sitesResizeObserver = null;
  }
  body.innerHTML = '';
  if (!sites.length) {
    const empty = el('div', 'empty sites-empty');
    empty.innerHTML = `<div class="sites-empty-art" aria-hidden="true"><svg viewBox="0 0 64 44" width="64" height="44" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="60" height="40" rx="4"/><path d="M2 10h60"/><path d="M8 6h.01M12 6h.01M16 6h.01"/><path d="M14 20h18M14 26h26M14 32h12" opacity=".6"/></svg></div>
      <div class="empty-title">还没有站点</div>
      <p class="empty-desc">让 Gleam 在工作区里做一个网页：做好的 index.html 会出现在这里。</p>`;
    const go = el('button', 'btn btn-secondary btn-sm', '去首页挑个模板');
    go.type = 'button';
    go.addEventListener('click', () => {
      SiteTemplates.restore();
      showView('goals');
      setSiteMode(true);
      goalInput.focus();
    });
    empty.appendChild(go);
    body.appendChild(empty);
    return;
  }
  const grid = el('div', 'sites-grid');
  // 缩略图是把 1280×800 的页面按卡片实际宽度等比缩小；宽度随窗口变，比例也跟着变
  sitesResizeObserver = new ResizeObserver((entries) =>
    entries.forEach((e) =>
      e.target.style.setProperty('--s', String(e.contentRect.width / 1280)),
    ),
  );
  sites.forEach((s) => {
    const name = s.title || s.dir.split(/[\/\\]/).pop();
    const rel = relPath(s.file, s.space.path);
    const card = el('article', 'site-card');
    const thumb = el('div', 'site-thumb');
    if (s.html) {
      // 只读预览：sandbox 不给脚本、不给同源，外链资源加载不到时就是骨架样子——这是真实文件的样子，不做美化
      const fr = document.createElement('iframe');
      fr.setAttribute('sandbox', '');
      fr.setAttribute('loading', 'lazy');
      fr.setAttribute('tabindex', '-1');
      fr.setAttribute('aria-hidden', 'true');
      fr.srcdoc = s.html;
      thumb.appendChild(fr);
    } else {
      thumb.appendChild(el('span', 'site-thumb-miss', '读不到内容'));
    }
    const meta = el('div', 'site-meta');
    meta.innerHTML = `<div class="site-name" title="${esc(name)}">${esc(name)}</div><div class="site-path" title="${esc(s.file)}">${esc(s.space.name)} · ${esc(rel)}</div>`;
    const acts = el('div', 'site-acts');
    const pv = el('button', 'btn btn-secondary btn-sm', '预览');
    pv.type = 'button';
    pv.disabled = !s.html;
    pv.addEventListener('click', () => openSitePreview(name, s));
    const more = el('button', 'btn btn-ghost btn-sm', '继续完善');
    more.type = 'button';
    more.addEventListener('click', () => {
      showView('goals');
      goalInput.value = i18nValue(`继续完善 ${rel}：`);
      goalInput.dispatchEvent(new Event('input', { bubbles: true }));
      addRef('file', rel, '@' + s.file);
      setSiteMode(true);
      goalInput.focus();
    });
    const cp = el('button', 'btn btn-ghost btn-sm', '复制路径');
    cp.type = 'button';
    cp.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(s.file);
        toast('已复制路径', 'success', 1600);
      } catch {
        toast('复制失败，路径是：' + s.file, 'error', 6000);
      }
    });
    acts.append(pv, more, cp);
    sitesResizeObserver.observe(thumb);
    card.append(thumb, meta, acts);
    grid.appendChild(card);
  });
  body.appendChild(grid);
}

function openSitePreview(name, s) {
  Modal.open(esc(name), (box) => {
    box.appendChild(
      el(
        'p',
        'field-hint',
        `${s.file} · 只读预览：脚本和外链资源不会运行，完整效果请用浏览器直接打开这个文件。`,
      ),
    );
    const fr = document.createElement('iframe');
    fr.className = 'site-preview-frame';
    fr.setAttribute('sandbox', '');
    fr.srcdoc = s.html;
    box.appendChild(fr);
  });
}

document
  .getElementById('sites-refresh')
  ?.addEventListener('click', () => loadSites());
document.getElementById('sites-add')?.addEventListener('click', () => {
  SiteTemplates.restore();
  showView('goals');
  setSiteMode(true);
  goalInput.focus();
});
document.querySelectorAll('.sites-layout [data-layout]').forEach((b) =>
  b.addEventListener('click', () => {
    UIPrefs.set({ sitesLayout: b.dataset.layout });
    $('#sites-body').dataset.layout = b.dataset.layout;
    document
      .querySelectorAll('.sites-layout [data-layout]')
      .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }),
);

const ShellLayout = (() => {
  const root = document.documentElement;
  const toggle = $('#sidebar-toggle');
  const sidebar = $('#sidebar');
  const scrim = $('#history-scrim');
  const historyOpen = () => root.dataset.history === 'open';
  function setHistory(open) {
    root.dataset.history = open ? 'open' : 'closed';
    sidebar.inert = !open;
    scrim.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.title = open ? '关闭任务记录' : '打开任务记录';
    toggle.setAttribute('aria-label', toggle.title);
  }
  function closeHistory() {
    if (!historyOpen()) return;
    setHistory(false);
    toggle.focus();
  }
  const visible = (node) =>
    !node.closest('[hidden], [inert]') &&
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== 'hidden';
  function otherLayerOpen() {
    return [
      ...document.querySelectorAll(
        '[aria-modal="true"], [role="dialog"], [role="menu"], [popover], .cp-pop, .mention-pop, #onboarding-overlay, .perm-warning-overlay',
      ),
    ].some((node) => node !== sidebar && visible(node));
  }
  setHistory(false);
  toggle.addEventListener('click', () => {
    if (historyOpen()) closeHistory();
    else {
      setHistory(true);
      $('#convo-new').focus();
    }
  });
  $('#history-close').addEventListener('click', closeHistory);
  scrim.addEventListener('click', closeHistory);
  sidebar.addEventListener('click', (e) => {
    if (e.target.closest('.convo-item')) closeHistory();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        !historyOpen() ||
        e.defaultPrevented ||
        (e.key !== 'Escape' && e.key !== 'Tab') ||
        otherLayerOpen()
      )
        return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeHistory();
        return;
      }
      const focusables = [
        ...sidebar.querySelectorAll(
          'a[href], button, input, textarea, select, [tabindex]',
        ),
      ].filter((node) => !node.disabled && node.tabIndex >= 0 && visible(node));
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!first) {
        e.preventDefault();
        return;
      }
      if (!focusables.includes(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    { capture: true },
  );
  document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-goto]');
    if (!button) return;
    closeHistory();
    showView(button.dataset.goto);
    if (button.dataset.settingsTab) {
      switchSettingsTab(button.dataset.settingsTab);
    }
  });
  $('#global-search').addEventListener('click', () => {
    closeHistory();
    TaskSearch.open();
  });

  const view = $('#view-goals');
  const feed = $('#goal-feed');
  function syncHome() {
    const empty = $('#goals-empty');
    // The hero is the start screen even when task cards remain mounted.
    const home = !!empty && !viewingConvo;
    view.classList.toggle('is-home', home);
    const tpl = empty && empty.querySelector('.site-tpl');
    if (home && tpl && siteMode) {
      if (!tpl.childElementCount) SiteTemplates.paint(tpl);
      else tpl.hidden = false;
    } else if (tpl) tpl.hidden = true;
  }
  new MutationObserver(syncHome).observe(feed, { childList: true });
  syncHome();
  return { closeHistory, syncHome };
})();

/* ---------- Composer toolbar: execution dropdown + sidebar mode switch + attach ----------
 * Neither the dropdown nor the sidebar toggle holds state: the real state lives
 * in #perm-list's aria-checked / #task-seg's aria-pressed. This only reads them
 * to paint the button, and turns every change into a click on those two button
 * groups (the same save path). */
const ComposerControls = (() => {
  const permBtn = $('#cp-perm');
  const permPop = $('#cp-perm-pop');
  const permLabel = $('#cp-perm-label');
  const permIcon = $('#cp-perm-icon');
  if (!permBtn || !permPop) return {};
  const ICON = {
    auto: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M10.2 8.8v6.4l5-3.2z"/></svg>',
    plan_first:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 5.8v5.4c0 4.4 3 7.9 7 9.3 4-1.4 7-4.9 7-9.3V5.8z"/><path d="m9.3 12 1.9 1.9 3.6-3.7"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 3v-4.6A7.5 7.5 0 1 1 20 11.5z"/></svg>',
  };
  const LABEL = {
    auto: '自动审批',
    full_access: '完全访问',
    plan_first: '询问审批',
    chat: '仅对话',
  };
  function paint() {
    const taskBtn = document.querySelector(
      '#task-seg button[aria-pressed="true"]',
    );
    const task = taskBtn ? taskBtn.dataset.task || 'work' : 'work';
    const permLabelBtn = document.querySelector(
      '#perm-list button[aria-checked="true"]',
    );
    const perm = permLabelBtn
      ? permLabelBtn.dataset.permLabel || 'auto'
      : currentPermLabel;
    const key = task === 'chat' ? 'chat' : perm;
    permLabel.textContent = LABEL[key] || LABEL.auto;
    permIcon.innerHTML = ICON[key === 'plan_first' ? 'plan_first' : 'auto'];
    permBtn.dataset.mode = key;
    permBtn.title =
      key === 'plan_first'
        ? '执行前始终询问（点击切换）'
        : key === 'full_access'
          ? '完全访问：路径不设限，敏感工具仍会询问（点击切换）'
          : '自动审批：仅高风险操作才征求批准（点击切换）';
    // Set data-mode on #view-goals for CSS layout rules
    const viewGoals = document.getElementById('view-goals');
    if (viewGoals) {
      viewGoals.setAttribute('data-mode', task);
    }
  }
  const mo = new MutationObserver(paint);
  ['#task-seg', '#perm-list'].forEach((sel) => {
    const n = $(sel);
    if (n)
      mo.observe(n, {
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-pressed', 'aria-checked'],
      });
  });
  paint();

  const setOpen = (open) => {
    if (open) {
      Popovers.closeOthers('perm');
      anchorPopover(permPop, permBtn);
    } else {
      permPop.hidden = true;
    }
    permBtn.setAttribute('aria-expanded', String(open));
  };
  Popovers.register('perm', () => setOpen(false));
  permBtn.addEventListener('click', () => setOpen(permPop.hidden));
  document.addEventListener('click', (e) => {
    if (
      !permPop.hidden &&
      !e.target.closest('#cp-perm-pop') &&
      !e.target.closest('#cp-perm')
    )
      setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !permPop.hidden) setOpen(false);
  });

  const attach = $('#cp-attach');
  const attachMenu = $('#attach-menu');
  if (attach && attachMenu) {
    const setAttachOpen = (open) => {
      if (open) {
        Popovers.closeOthers('attach');
        anchorPopover(attachMenu, attach);
      } else {
        attachMenu.hidden = true;
      }
      attach.setAttribute('aria-expanded', String(open));
    };
    Popovers.register('attach', () => setAttachOpen(false));
    attach.addEventListener('click', (e) => {
      e.stopPropagation();
      setAttachOpen(attachMenu.hidden);
    });
    attachMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-attach]');
      if (!item) return;
      const kind = item.dataset.attach;
      setAttachOpen(false);
      if (kind === 'file') pickSystemFile();
      else if (kind === 'folder') pickSystemFolder();
    });
    document.addEventListener('click', (e) => {
      if (
        !attachMenu.hidden &&
        !e.target.closest('#attach-menu') &&
        !e.target.closest('#cp-attach')
      )
        setAttachOpen(false);
    });
  }
  return { paint };
})();

/* ---------- 自动更新 ---------- */
const Updater = (() => {
  const desk = window.gleamDesktop;
  if (!desk?.update) return { init() {} };

  const RELEASES_URL = 'https://github.com/gleam-ai/Gleam/releases/latest';

  const btn = document.getElementById('cp-update-btn');
  const btnText = document.getElementById('cp-update-text');
  const badge = document.getElementById('sb-update-badge');
  const badgeLabel = document.getElementById('sb-update-label');
  let state = 'idle'; // idle | available | downloading | downloaded
  let version = '';
  let percent = 0;

  function showBtn() {
    if (btn) btn.hidden = false;
  }
  function hideBtn() {
    if (btn) btn.hidden = true;
  }

  // The sidebar badge is a compact indicator: icon + state dot + version.
  // The download percent and the action word ("Restart") live only on the
  // composer footer button -- showing the same fact in two places makes
  // users think there are two separate updates.
  function paintBadge(tone) {
    if (!badge) return;
    badge.hidden = false;
    badge.dataset.tone = tone;
    if (badgeLabel) badgeLabel.textContent = 'v' + version;
    badge.title =
      tone === 'ready'
        ? `点击安装 Gleam ${version}`
        : tone === 'downloading'
          ? `正在下载 Gleam ${version}（${percent}%）`
          : `Gleam ${version} 可用`;
  }
  function hideBadge() {
    if (badge) badge.hidden = true;
  }

  function paintBtn(text, tone) {
    if (!btnText) return;
    btnText.textContent = text;
    btn.dataset.tone = tone;
    btn.title =
      tone === 'ready'
        ? `点击安装 Gleam ${version}`
        : tone === 'downloading'
          ? `正在下载 Gleam ${version}（${percent}%）`
          : `Gleam ${version} 可用`;
  }

  function openReleases() {
    if (desk && typeof desk.openExternal === 'function') {
      desk.openExternal(RELEASES_URL).catch(() => {});
      return;
    }
    window.open(RELEASES_URL, '_blank', 'noopener');
  }

  function openInstallDialog() {
    if (state !== 'downloaded') return;
    const overlay = document.createElement('div');
    overlay.className = 'upd-overlay';
    const dlg = document.createElement('div');
    dlg.className = 'upd-dialog';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'upd-dlg-title');
    dlg.innerHTML = `
      <h3 id="upd-dlg-title">安装 Gleam ${esc(version)}</h3>
      <p>更新已经下载并验证。安装会退出并重新打开 Gleam。</p>
      <p class="upd-error" id="upd-error" hidden></p>
      <div class="upd-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-act="later">稍后更新</button>
        <button type="button" class="btn btn-primary btn-sm" data-act="restart">安装并重启应用</button>
      </div>`;
    overlay.appendChild(dlg);
    document.body.appendChild(overlay);

    const restartBtn = dlg.querySelector('[data-act="restart"]');
    const laterBtn = dlg.querySelector('[data-act="later"]');
    const errLine = dlg.querySelector('#upd-error');

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        close();
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'later') close();
      else if (act === 'restart') void install();
      else if (act === 'releases') openReleases();
    });
    restartBtn.focus();

    async function install() {
      restartBtn.disabled = true;
      laterBtn.disabled = true;
      restartBtn.textContent = '正在启动安装程序…';
      errLine.hidden = true;
      let ok = false;
      try {
        const res = await desk.update.restart();
        ok = !!(res && res.ok);
      } catch {
        ok = false;
      }
      if (ok) {
        // The installer is up; the app quits moments later, so the button
        // just parks on "started".
        restartBtn.textContent = '安装程序已启动';
        return;
      }
      // A failed launch must be said out loud, with a manual path that does
      // not go through the desktop shell. Failing silently makes users think
      // the click did nothing, and then doubt the update itself.
      restartBtn.disabled = false;
      laterBtn.disabled = false;
      restartBtn.textContent = '重试';
      errLine.hidden = false;
      errLine.textContent =
        '没能启动安装程序。可以打开发布页手动下载 Gleam-Setup.exe，装完再打开 Gleam。';
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'btn btn-ghost btn-sm';
      link.dataset.act = 'releases';
      link.textContent = '打开发布页';
      errLine.appendChild(link);
    }

    function close() {
      overlay.remove();
    }
  }

  async function startDownload() {
    if (state !== 'available') return;
    state = 'downloading';
    if (btn) btn.disabled = true;
    paintBtn('准备下载…', 'downloading');
    try {
      const res = await desk.update.download();
      if (!res || !res.ok) throw new Error((res && res.error) || '下载未开始');
    } catch (err) {
      state = 'available';
      if (btn) btn.disabled = false;
      paintBtn('更新', 'available');
      toast(
        '更新下载失败：' + (err && err.message ? err.message : '未知错误'),
        'error',
      );
    }
  }

  function init() {
    if (btn) {
      btn.addEventListener('click', () => {
        if (state === 'downloaded') openInstallDialog();
        else if (state === 'available') void startDownload();
      });
    }
    if (badge) {
      badge.addEventListener('click', () => {
        if (state === 'downloaded') openInstallDialog();
        else if (state === 'available') void startDownload();
      });
    }

    const applyStatus = (s) => {
      if (!s || !s.kind) return;
      switch (s.kind) {
        case 'checking':
          break;
        case 'available':
          state = 'available';
          version = s.version;
          if (btn) btn.disabled = false;
          showBtn();
          paintBtn('更新', 'available');
          paintBadge('available');
          break;
        case 'downloading':
          state = 'downloading';
          percent = s.percent;
          if (btn) btn.disabled = true;
          showBtn();
          paintBtn(`更新 ${s.percent}%`, 'downloading');
          paintBadge('downloading');
          break;
        case 'downloaded':
          state = 'downloaded';
          version = s.version;
          if (btn) btn.disabled = false;
          showBtn();
          paintBtn('重启', 'ready');
          paintBadge('ready');
          break;
        case 'not-available':
          state = 'idle';
          version = '';
          if (btn) btn.disabled = false;
          hideBtn();
          hideBadge();
          break;
        case 'error':
          state = 'idle';
          version = '';
          if (btn) btn.disabled = false;
          hideBtn();
          hideBadge();
          break;
      }
    };
    desk.update.onStatus(applyStatus);
    // Reloading the renderer drops the button that a "downloaded" status had
    // revealed; the shell only pushes to windows created after the updater was
    // installed. Pull the current status once so the control survives reload.
    Promise.resolve(desk.update.status())
      .then(applyStatus)
      .catch(() => {});
  }

  function openCheckDialog() {
    let off = null;
    const done = () => {
      if (off) {
        off();
        off = null;
      }
    };
    Modal.open(
      '检查更新',
      (box) => {
        const line = el('p', 'modal-text', '正在向发布页确认…');
        box.appendChild(line);
        const actions = el('div', 'modal-actions');
        const page = el('button', 'btn btn-secondary', '去发布页');
        page.type = 'button';
        page.addEventListener('click', openReleases);
        const later = el('button', 'btn btn-secondary', '关闭');
        later.type = 'button';
        later.addEventListener('click', () => Modal.close());
        const primary = el('button', 'btn btn-primary', '下载更新');
        primary.type = 'button';
        primary.hidden = true;
        primary.addEventListener('click', () => {
          if (state === 'downloaded') {
            Modal.close();
            openInstallDialog();
          } else if (state === 'available') {
            void startDownload();
          }
        });
        actions.append(page, later, primary);
        box.appendChild(actions);

        let cur = '';
        let last = null;
        const paint = (s) => {
          if (!s || !s.kind) return;
          switch (s.kind) {
            case 'checking':
              line.textContent = '正在向发布页确认…';
              primary.hidden = true;
              break;
            case 'available':
              line.textContent = `发现新版本 v${s.version}。下载只在你点按钮后开始，不会在后台悄悄占用带宽。`;
              primary.hidden = false;
              primary.disabled = false;
              primary.textContent = '下载更新';
              break;
            case 'downloading':
              line.textContent = `正在下载 v${s.version}（${s.percent}%）…`;
              primary.hidden = true;
              break;
            case 'downloaded':
              line.textContent = `v${s.version} 已下载并完成校验。安装会退出并重新打开 Gleam。`;
              primary.hidden = false;
              primary.disabled = false;
              primary.textContent = '安装并重启';
              break;
            case 'not-available':
              line.textContent = cur
                ? `已是最新版本 ${cur}。`
                : '已是最新版本。';
              primary.hidden = true;
              break;
            case 'error': {
              // The shell already trims technical noise; strip a trailing period
              // so "…失败：X。。" cannot happen, and skip the advice when the
              // message itself carries it (the modal already has 去发布页).
              const why = String(s.message || '未知错误')
                .trim()
                .replace(/[。.]+$/, '');
              const advised = /稍后再试|稍后重试|手动下载|去发布页/.test(why);
              line.textContent = advised
                ? `检查更新失败：${why}。`
                : `检查更新失败：${why}。可以稍后再试，或去发布页手动下载。`;
              primary.hidden = true;
              break;
            }
          }
        };
        api('GET', '/api/info')
          .then((info) => {
            cur = info && info.version ? 'v' + info.version : '';
            if (last && last.kind === 'not-available') paint(last);
          })
          .catch(() => {});

        // The status event is the single source of truth; check() only kicks
        // the backend. paint() is driven by both to avoid a stale first frame.
        off = desk.update.onStatus((s) => {
          last = s;
          paint(s);
        });
        desk.update
          .status()
          .then((s) => {
            last = s;
            paint(s);
          })
          .catch(() => {});
        desk.update
          .check()
          .then((r) => {
            if (r && r.ok === false) {
              line.textContent =
                '这个桌面版本不支持应用内更新，请去发布页下载新版安装包。';
              primary.hidden = true;
            }
          })
          .catch(() => {});
      },
      done,
    );
  }

  return { init, openCheckDialog };
})();

/* ---------- 语音输入：Web Speech API ---------- */
const VoiceInput = (() => {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return { supported: false };

  let recognition = null;
  let isRecording = false;
  let finalTranscript = '';
  const btn = () => $('#cp-voice');
  const input = () => $('.composer-input');

  function toggle() {
    if (isRecording) stop();
    else start();
  }

  function start() {
    const b = btn();
    const inp = input();
    if (!b || !inp) return;

    recognition = new SpeechRecognition();
    recognition.lang = document.documentElement.lang || 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      isRecording = true;
      finalTranscript = inp.value;
      b.classList.add('is-recording');
      b.title = '点击停止录音';
    };

    recognition.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalTranscript += t;
        else interim += t;
      }
      inp.value = finalTranscript + interim;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };

    recognition.onerror = (e) => {
      console.warn('[voice] error:', e.error);
      stop();
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        toast(
          window.gleamDesktop && window.gleamDesktop.isDesktop
            ? '麦克风权限被拒绝。请在系统设置的隐私一栏里允许 Gleam 使用麦克风'
            : '麦克风权限被拒绝，请在浏览器设置中允许',
          'error',
          4000,
        );
      }
    };

    recognition.onend = () => {
      if (isRecording) {
        // 浏览器可能自动停止，如果还在录音状态就重启
        try {
          recognition.start();
        } catch {
          stop();
        }
      }
    };

    try {
      recognition.start();
    } catch (err) {
      console.warn('[voice] start failed:', err);
      stop();
    }
  }

  function stop() {
    isRecording = false;
    const b = btn();
    if (b) {
      b.classList.remove('is-recording');
      b.title = '语音输入（点击开始/停止）';
    }
    if (recognition) {
      recognition.stop();
      recognition = null;
    }
  }

  return { supported: true, toggle };
})();

/* ---------- 启动（必须是本文件的最后一段，判据见 scripts/check-app-startup.py） ---------- */
(async function init() {
  Onboarding.start();
  Updater.init();
  fetch('/api/heartbeat', { method: 'POST' }).catch(() => {});
  connectSSE();
  setConn('up');
  loadGoals();
  loadConvoList();
  loadWorkspace();
  loadGoStatus();
  loadRoles();
  loadContext(); // 输入区的水位条：首屏就得有数，否则那一格永远停在「—」
  loadCues(); // 候补目标同理：它只在有话说时露出来，首屏不拉就没人知道它存在
  try {
    const s = await api('GET', '/api/settings');
    if (s.safety && s.safety.mode)
      _doSetPerm(s.safety.mode, s.safety.mode, false);
    syncRuntimeState(s);
  } catch {}
  await refreshApprovals();
  await refreshQuestions();
})();
