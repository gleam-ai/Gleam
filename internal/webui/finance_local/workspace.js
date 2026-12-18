'use strict';
const el = (name) => document.getElementById(name);
const pageSize = 40;
const limit = Number(el('pair').dataset.limit);
el('size').textContent = String(limit / 1024 / 1024);
const labels = {
  amount_mismatch: '金额不同',
  date_mismatch: '日期不同',
  only_in_left: '仅流水',
  only_in_right: '仅账簿',
  duplicate_id: '编号重复',
};
let report;
let exact = '';
let offset = 0;
let pending;
const reviewed = new Map();
function busy(value) {
  el('pair').querySelector('fieldset').disabled = value;
  el('run').disabled = value;
  el('previous').disabled = value;
  el('clear').textContent = value ? '取消并清空' : '清空本页';
}
function reset() {
  pending?.abort();
  pending = undefined;
  busy(false);
  reviewed.clear();
  offset = 0;
  report = undefined;
  exact = '';
  el('result').hidden = true;
  el('previous').hidden = true;
  el('show').checked = false;
  el('confirm').checked = false;
  el('rows').replaceChildren();
  for (const name of [
    'summary',
    'left',
    'right',
    'delta',
    'matched',
    'receipt',
    'page',
    'status',
  ])
    el(name).textContent = '';
}
function clear() {
  reset();
  el('pair').reset();
}
el('clear').onclick = clear;
function changePair() {
  el('result').hidden = true;
  el('previous').hidden = !report;
  el('status').textContent = '';
  el('confirm').checked = false;
  el('show').checked = false;
  el('rows').replaceChildren();
}
el('bank').onchange = changePair;
el('book').onchange = changePair;
el('previous').onclick = () => {
  if (!report || pending) return;
  el('heading').textContent = '上次核对结果 / Previous result';
  draw();
  el('result').hidden = false;
  el('previous').hidden = true;
  el('heading').focus();
};
window.addEventListener('pagehide', clear);
function readFile(file, signal) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(',')[1]);
    r.onerror = r.onabort = () => reject(new Error('read'));
    signal.addEventListener('abort', () => r.abort(), { once: true });
    r.readAsDataURL(file);
  });
}
el('pair').onsubmit = async (event) => {
  event.preventDefault();
  if (pending || !el('confirm').checked) return;
  const files = [el('bank').files[0], el('book').files[0]];
  changePair();
  if (
    files.some(
      (f) =>
        !f ||
        !f.size ||
        f.size > limit ||
        !f.name.toLowerCase().endsWith('.csv'),
    )
  ) {
    el('status').textContent = '请按大小和格式要求重新选择两份非空 CSV。';
    return;
  }
  const controller = new AbortController();
  pending = controller;
  const signal = controller.signal;
  busy(true);
  el('status').textContent = '正在本机核对…';
  try {
    const [bank, book] = await Promise.all(
      files.map((f) => readFile(f, signal)),
    );
    if (signal.aborted) return;
    const response = await fetch('/api/finance/local', {
      method: 'POST',
      signal,
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-Gleam-Token': document.querySelector('meta[name="gleam-token"]')
          .content,
      },
      body: JSON.stringify({ bank, book, confirm: true }),
    });
    const text = await response.text();
    if (signal.aborted) return;
    const data = JSON.parse(text);
    if (!response.ok) {
      el('status').textContent = data.error || '核对失败，请重试。';
      return;
    }
    reviewed.clear();
    offset = 0;
    el('previous').hidden = true;
    el('heading').textContent = '核对结果';
    exact = text;
    report = data;
    const result = data.result;
    el('left').textContent = result.totals.left_amount;
    el('right').textContent = result.totals.right_amount;
    el('delta').textContent = result.totals.difference_amount;
    el('matched').textContent = result.counts.matched;
    el('receipt').textContent = [
      '任务 ' + data.run_id,
      '工作空间 ' + data.workspace,
      '流水 SHA-256 ' + result.inputs.left.sha256,
      '账簿 SHA-256 ' + result.inputs.right.sha256,
      ...data.audit.map(
        (e) => e.time + ' · ' + e.tool + ' · ' + e.action + ' · ' + e.result,
      ),
    ].join('\n');
    draw();
    el('result').hidden = false;
    el('heading').focus();
    el('status').textContent = '已完成，尚未保存报告。';
  } catch {
    if (!signal.aborted) {
      changePair();
      el('status').textContent =
        '核对中断，请确认本机工作台仍在运行并重新核对。';
    }
  } finally {
    if (pending === controller) {
      pending = undefined;
      busy(false);
    }
  }
};
function summary() {
  el('summary').textContent =
    '差异 ' +
    report.result.differences_preview.length +
    ' 项 · 已查看 ' +
    reviewed.size +
    ' 项';
}
function draw() {
  if (!report) return;
  const all = report.result.differences_preview;
  el('rows').replaceChildren();
  all.slice(offset, offset + pageSize).forEach((d, i) => {
    const index = offset + i;
    const row = el('rows').insertRow();
    const id = el('show').checked
      ? d.transaction_id
      : '••••' +
        (/^[A-Za-z0-9_-]{5,}$/.test(d.transaction_id)
          ? d.transaction_id.slice(-4)
          : '');
    const source = (day, num) => (num ? day + ' / ' + num : '—');
    for (const value of [
      id,
      labels[d.status] || '请复查',
      source(d.left_date, d.left_row),
      d.left_amount || '—',
      source(d.right_date, d.right_row),
      d.right_amount || '—',
    ]) {
      row.insertCell().textContent = value;
    }
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = reviewed.has(index);
    check.setAttribute('aria-label', '第 ' + (index + 1) + ' 项已查看');
    check.onchange = () => {
      if (check.checked) reviewed.set(index, new Date().toISOString());
      else reviewed.delete(index);
      summary();
    };
    row.insertCell().append(check);
  });
  summary();
  el('prev').disabled = offset === 0;
  el('next').disabled = offset + pageSize >= all.length;
  el('page').textContent = all.length
    ? offset +
      1 +
      ' – ' +
      Math.min(offset + pageSize, all.length) +
      ' / ' +
      all.length
    : '无差异';
}
el('show').onchange = draw;
el('prev').onclick = () => {
  offset = Math.max(0, offset - pageSize);
  draw();
};
el('next').onclick = () => {
  offset += pageSize;
  draw();
};
el('save').onclick = () => {
  if (!report) return;
  const review = Array.from(reviewed, ([index, time]) => ({
    difference_number: index + 1,
    viewed_at: time,
  }));
  // Keep the server JSON verbatim, including cent totals beyond Number.MAX_SAFE_INTEGER.
  const blob = new Blob(
    ['{"report":', exact, ',"viewed":', JSON.stringify(review), '}'],
    { type: 'application/json' },
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'reconciliation-' + report.run_id + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  el('status').textContent = '已发起下载，请检查保存位置。';
};
