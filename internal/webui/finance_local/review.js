'use strict';
const $ = (selector) => document.querySelector(selector);
const el = (name) => document.getElementById(name);
const escapeText = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const lang = (zh, en) => (english ? en : zh);
const button = (name, title, css = '', disabled = false) =>
  '<button data-act="' +
  name +
  '" class="' +
  css +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  title +
  '</button>';

const desk =
  location.pathname === '/pilot'
    ? window.createFinanceDesk({ lang, button })
    : null;
let view = desk ? 'home' : 'task';
let demo = false;
let generation = 0;
if (desk) document.body.classList.add('pilot');
let english = navigator.language.startsWith('en');
let dark = matchMedia('(prefers-color-scheme: dark)').matches;
let stage = 0,
  files = [],
  columns,
  previews = [],
  imports = [{}, {}],
  previewEnabled = false,
  plan,
  report,
  receipt,
  busy,
  dialogAction;
let maps = [{}, {}],
  selected = 'bank:2',
  search = '',
  filter = 'attention',
  show = false,
  page = 0,
  choice = 0;
const screenPanel = el('screen');
const dialog = $('dialog');
const limit = Number(document.body.dataset.limit);
const maxRows = Number(document.body.dataset.records).toLocaleString('en-US');
const size = 6;
const sideName = (side) =>
  side === 'bank'
    ? lang('银行流水', 'Bank statement')
    : lang('企业账簿', 'Ledger');
const stages = () => [
  lang('选择资料', 'Sources'),
  lang('字段映射', 'Mapping'),
  lang('逐笔复核', 'Review'),
  lang('报告与记录', 'Delivery'),
];
const formats = () => ({
  signed: lang('正负金额', 'Signed amount'),
  direction: lang('金额与方向', 'Amount + direction'),
  split: lang('收入与支出', 'Income / expense'),
  debit_credit: lang('借方与贷方', 'Debit / credit'),
});
const states = () => ({
  automatic: lang('自动匹配', 'Automatic'),
  manual: lang('人工确认', 'Confirmed'),
  candidate: lang('待确认', 'Candidate'),
  pending: lang('未找到', 'No match'),
  invalid: lang('异常', 'Invalid'),
  conflict: lang('冲突', 'Conflict'),
  difference: lang('差异', 'Difference'),
  unmatched: lang('人工未匹配', 'Unmatched'),
});
function explain(code) {
  const reasons = {
    ambiguous_reference: [
      '请将原始编号保存为文本，避免数值或科学计数法丢失精度',
      'Check the original ID and store it as text',
    ],
    invalid_date: ['日期无效', 'Invalid date'],
    invalid_split: ['双列金额格式或符号异常', 'Invalid split amounts'],
    invalid_amount: ['金额格式无效', 'Invalid amount'],
    missing_direction: ['金额缺失或为零', 'Missing or zero amount'],
    two_amounts: ['两列均非零', 'Both columns populated'],
    unknown_direction: ['未知方向', 'Unknown direction'],
    direction_conflict: ['方向与金额冲突', 'Direction conflicts with sign'],
    invalid_peer: ['对侧记录异常', 'Invalid counterpart'],
    amount_mismatch: ['金额不同', 'Amount differs'],
    date_mismatch: ['日期不同', 'Date differs'],
    direction_mismatch: ['收支方向不同', 'Direction differs'],
    duplicate_reference: ['重复编号', 'Duplicate reference'],
    one_to_many: ['可能一对多', 'Possible split'],
    many_to_one: ['可能多对一', 'Possible grouping'],
    unique_reference: [
      '编号唯一，日期、金额与方向一致',
      'Unique reference, same date, amount and direction',
    ],
    date_amount_direction: [
      '日期、金额和方向一致，需核实凭证',
      'Check voucher for this date and amount',
    ],
    multiple_candidates: [
      '多条候选，禁止自动确认',
      'Multiple candidates require review',
    ],
    no_pair: ['未发现可用的一对一记录', 'No eligible one-to-one pair'],
    rejected: ['已拒绝候选', 'Candidate rejected'],
    voucher_checked: ['已对照凭证', 'Voucher checked'],
    different_transaction: ['非同一笔交易', 'Different transaction'],
    no_counterpart: ['确认未匹配', 'No counterpart'],
    correction: ['撤销上次复核', 'Undo last review'],
  };
  return reasons[code]?.[english ? 1 : 0] || code;
}
function money(value) {
  if (value === undefined) return '—';
  const n = BigInt(value);
  const abs = n < 0n ? -n : n;
  return (
    (n < 0n ? '−' : '') +
    (abs / 100n).toLocaleString('en-US') +
    '.' +
    String(abs % 100n).padStart(2, '0')
  );
}
function notify(text, error = false) {
  el('message').className = error ? 'error' : '';
  el('message').textContent = text;
}
function modal(title, text, action, label) {
  dialogAction = action;
  dialog.innerHTML =
    '<h2 id="question">' +
    title +
    '</h2><p>' +
    escapeText(text) +
    '</p><div class="end">' +
    button('close', action ? lang('取消', 'Cancel') : lang('关闭', 'Close')) +
    (action ? button('approve', label, 'primary') : '') +
    '</div>';
  dialog.showModal();
}
function header() {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.lang = english ? 'en' : 'zh-CN';
  document.title = lang('Gleam · 逐笔核对', 'Gleam · Reconciliation');
  el('tools').innerHTML =
    '<small>' +
    lang('未接入模型', 'No model connected') +
    '</small>' +
    button(
      'privacy',
      '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg>' +
        lang('仅本机处理', 'Local only'),
      'lock',
    ) +
    button('language', english ? '中文' : 'English', 'link') +
    button(
      'theme',
      dark ? lang('浅色', 'Light') : lang('深色', 'Dark'),
      'link',
    );
  if (desk) {
    document.body.dataset.view = view;
    el('tools').insertAdjacentHTML(
      'afterbegin',
      view === 'home'
        ? ''
        : button('desk-home', lang('工作台', 'Home'), 'link', !!busy),
    );
    if (view !== 'task') {
      el('title').innerHTML = busy
        ? button('cancel', lang('取消执行', 'Cancel'))
        : '';
      $('nav').innerHTML = '';
      return;
    }
  }
  el('title').innerHTML =
    '<div class="spread"><div><h1>' +
    lang('银行流水与账簿核对', 'Bank reconciliation') +
    '</h1><small>' +
    lang('企业财务　 /　 单次任务', 'Finance　 /　 Single task') +
    (report
      ? '　 /　 ' +
        report.bank.mapping.currency +
        '　 /　 ' +
        report.source_id.slice(0, 10)
      : '') +
    '</small></div><div class="group">' +
    (busy
      ? button('cancel', lang('取消执行', 'Cancel run'), 'primary')
      : (stage || desk ? button('reset', lang('清空任务', 'Clear task')) : '') +
        (stage === 2 && desk
          ? button('export', lang('保存进度', 'Save progress'))
          : '') +
        (stage === 2
          ? button('report', lang('预览报告', 'Preview report'), 'primary')
          : '')) +
    '</div></div>';
  $('nav').innerHTML = stages()
    .map(
      (v, i) =>
        '<button data-act="stage' +
        i +
        '" ' +
        (i === stage ? 'aria-current="step"' : '') +
        ((!columns && i === 1) || (!report && i > 1) || busy
          ? ' disabled'
          : '') +
        '><span>' +
        (i + 1) +
        '</span>' +
        v +
        '</button>',
    )
    .join('<i></i>');
}
function importControls(i) {
  const source = imports[i],
    sheets = previews[i]?.worksheets;
  const workbook = sheets || /[.]xlsx$/i.test(files[i]?.name || '');
  const format = workbook
    ? sheets
      ? '<label>' +
        lang('工作表', 'Worksheet') +
        '<select id="sheet' +
        i +
        '">' +
        options(
          Object.fromEntries([
            ['', lang('请选择工作表', 'Select worksheet')],
            ...sheets.map((name) => [name, name]),
          ]),
          source.worksheet || '',
        ) +
        '</select></label>'
      : '<p>' +
        lang(
          '读取后选择工作表，不执行公式。',
          'Read to choose a sheet. Formulas are never executed.',
        ) +
        '</p>'
    : '<label>' +
      lang('CSV 编码', 'CSV encoding') +
      '<select id="encoding' +
      i +
      '">' +
      options(
        { '': 'UTF-8 / BOM', gbk: 'GBK', gb18030: 'GB18030' },
        source.encoding || '',
      ) +
      '</select></label>';
  return (
    '<div class="fields">' +
    format +
    '<label>' +
    lang('表头行号', 'Header row') +
    '<input type="number" id="headerLine' +
    i +
    '" min="1" max="1048576" placeholder="' +
    lang('首个非空行', 'First nonempty row') +
    '" value="' +
    escapeText(source.header_line || '') +
    '"></label></div>'
  );
}
function sample(i) {
  const p = previews[i];
  if (!p) return '';
  const summary =
    escapeText(p.format) +
    (imports[i].worksheet ? ' · ' + escapeText(imports[i].worksheet) : '');
  const serial =
    p.format === 'XLSX'
      ? '<label><input id="serial' +
        i +
        '" type="checkbox" ' +
        (imports[i].serial_dates ? 'checked' : '') +
        '>' +
        lang(
          '数字日期为 Excel 序列号（仅整日）',
          'Use whole-day Excel serial dates',
        ) +
        '</label>'
      : '';
  if (!p.sample) return '<p class="muted">' + summary + '</p>' + serial;
  const cells = (row) =>
    row.map((v) => '<td>' + escapeText(v) + '</td>').join('');
  return (
    '<details class="source-preview" open><summary>' +
    summary +
    ' · ' +
    lang('本机预览 · 最多 3 行', 'Local preview · up to 3 rows') +
    '</summary><div><table><thead><tr><th>#</th>' +
    cells(p.fields) +
    '</tr></thead><tbody>' +
    p.sample
      .map((r, j) => '<tr><th>' + p.lines[j] + '</th>' + cells(r) + '</tr>')
      .join('') +
    '</tbody></table></div></details>' +
    serial
  );
}
function start() {
  const fileField = (i) =>
    '<section class="sheet pad"><span class="eyebrow">0' +
    (i + 1) +
    '　/　CSV · XLSX</span><h2 class="file-title">' +
    sideName(i ? 'book' : 'bank') +
    '</h2><label>' +
    lang('只读原件', 'Read-only original') +
    (demo ? '' : '<input type="file" accept=".csv,.xlsx" id="src' + i + '">') +
    '</label><p class="muted" id="fn' +
    i +
    '">' +
    escapeText(files[i]?.name || '') +
    '</p><div id="import' +
    i +
    '">' +
    importControls(i) +
    '</div></section>';
  screenPanel.innerHTML =
    (demo
      ? '<p class="note">' +
        lang(
          '虚构示例已载入。确认读取后，请检查示例映射。账簿借方为流入、贷方为流出。',
          'Sample files loaded. Check the suggested mappings. Debit is incoming in this sample.',
        ) +
        '</p>'
      : '') +
    '<section class="step"><div class="split">' +
    fileField(0) +
    fileField(1) +
    '</div><div class="sheet pad section"><h2>' +
    lang('本次授权范围', 'Access for this task') +
    '</h2><p>' +
    lang(
      `每份文件最多 2 MiB、${maxRows} 条记录。仅通过本机回环处理，不自动保存。`,
      `Up to 2 MiB and ${maxRows} records per file. Loopback only. No automatic storage.`,
    ) +
    '</p><label><input type="checkbox" id="preview" ' +
    (previewEnabled ? 'checked' : '') +
    '>' +
    lang(
      '在本机显示前 3 行原始数据（含明文）',
      'Show the first 3 unmasked rows locally',
    ) +
    '</label><label><input type="checkbox" id="allow" />' +
    lang(
      '允许本次读取、核对及复核时重新校验这两份原件',
      'Allow local reading, reconciliation and rechecking these two files for this task',
    ) +
    '</label><div class="end">' +
    button('headers', lang('读取表头 →', 'Read headers →'), 'primary') +
    '</div></div></section>';
}
function options(values, selectedValue) {
  return Object.entries(values)
    .map(
      ([k, v]) =>
        '<option value="' +
        escapeText(k) +
        '" ' +
        (selectedValue === k ? 'selected' : '') +
        '>' +
        escapeText(v) +
        '</option>',
    )
    .join('');
}
function mappingLabels() {
  return {
    currency: lang('本次币种', 'Currency'),
    currency_field: lang('文件币种列', 'Currency column'),
    date: lang('交易日期', 'Date'),
    reference: lang('共同交易编号', 'Shared reference'),
    format: lang('金额表达方式', 'Amount layout'),
    amount: lang('金额列', 'Amount'),
    direction: lang('方向列', 'Direction'),
    in_label: lang('收入标记原文', 'Inflow marker'),
    out_label: lang('支出标记原文', 'Outflow marker'),
    incoming: lang('资金流入对应列', 'Inflow column'),
    outgoing: lang('资金流出对应列', 'Outflow column'),
    party: lang('交易对方', 'Counterparty'),
    memo: lang('摘要或备注', 'Description or memo'),
  };
}
function mapping(i) {
  const labels = mappingLabels();
  const m = maps[i];
  const choices = Object.fromEntries(columns[i].map((v) => [v, v]));
  const select = (key, title, values = choices, optional = false) =>
    '<label>' +
    title +
    '<select id="map' +
    i +
    key +
    '" data-side="' +
    i +
    '" data-key="' +
    key +
    '">' +
    options(
      {
        '': optional
          ? lang('未选择 · 可选', 'None · optional')
          : lang('请选择', 'Choose…'),
        ...values,
      },
      m[key] || '',
    ) +
    '</select></label>';
  const input = (key, title) =>
    '<label>' +
    title +
    '<input maxlength="32" data-side="' +
    i +
    '" data-key="' +
    key +
    '" value="' +
    escapeText(m[key] || '') +
    '"></label>';
  return (
    '<section class="sheet pad"><div class="spread"><h2>' +
    sideName(i ? 'book' : 'bank') +
    '</h2><small>' +
    escapeText(files[i]?.name || '') +
    '</small></div>' +
    sample(i) +
    '<div class="fields section">' +
    select('date', labels.date) +
    select('reference', labels.reference, choices, true) +
    select('currency', labels.currency, {
      CNY: 'CNY',
      USD: 'USD',
      EUR: 'EUR',
    }) +
    select('currency_field', labels.currency_field, choices, true) +
    select('format', labels.format, formats()) +
    (['signed', 'direction'].includes(m.format)
      ? select('amount', labels.amount)
      : '') +
    (m.format === 'direction'
      ? select('direction', labels.direction) +
        input('in_label', labels.in_label) +
        input('out_label', labels.out_label)
      : '') +
    (['debit_credit', 'split'].includes(m.format)
      ? select('incoming', labels.incoming) +
        select('outgoing', labels.outgoing)
      : '') +
    select('party', labels.party, choices, true) +
    select('memo', labels.memo, choices, true) +
    '</div></section>'
  );
}
function mapScreen() {
  screenPanel.innerHTML =
    '<div class="note">' +
    lang(
      '分别确认两侧的收支方向。正数表示流入，负数表示流出。双列仅填非负金额。币种列留空时，以你选择的币种为准。',
      'Confirm both directions. Positive means inflow. Split columns require nonnegative values. If no currency field is mapped, the selected currency applies.',
    ) +
    '</div><div class="split section">' +
    mapping(0) +
    mapping(1) +
    '</div><div class="end"><label><input type="checkbox" id="mapped">' +
    lang(
      '确认两侧币种、期间与金额方向',
      'I verified currency, period and direction',
    ) +
    '</label>' +
    button('run', lang('开始逐笔核对 →', 'Reconcile →'), 'primary') +
    '</div>';
}
function read(file, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reader.onabort = () => reject(new Error('read'));
    signal.addEventListener('abort', () => reader.abort(), { once: true });
    reader.readAsDataURL(file);
  });
}
function problem(reason) {
  const raw = String(reason || '');
  if (raw.includes('文件内容完全相同')) return raw;
  const side =
    raw.startsWith('bank_') || raw.startsWith('book_')
      ? sideName(raw.slice(0, 4)) + ' · '
      : '';
  const line = raw.match(/_([0-9]+)$/);
  const suffix =
    side && line ? ' ' + lang('行或记录 ', 'line or record ') + line[1] : '';
  const fixes = {
    choose_encoding: [
      '编码不符，请核实并选择 UTF-8、GBK 或 GB18030。',
      'Check encoding and select UTF-8, GBK or GB18030.',
    ],
    choose_worksheet: ['请选择工作表。', 'Choose a worksheet.'],
    active_xlsx: [
      '工作簿含公式、宏、链接或不支持的对象。请另存仅含值的副本。',
      'Formulas, macros, links or objects detected. Save a values-only copy.',
    ],
    invalid_xlsx: [
      '工作簿无法安全读取，请另存为标准 XLSX 或 CSV。',
      'Save a plain XLSX or CSV copy and retry.',
    ],
    xlsx_limit: [
      '工作簿展开超过限制，请按期拆分。',
      'Workbook expansion limit reached. Split by period.',
    ],
    table_limit: [
      '表格展开超过限制，请减少行列。',
      'Table too large. Reduce the number of rows or columns.',
    ],
    repeated_header: [
      '重复表头，请移除文件副本中的重复行。',
      'Repeated header. Remove it from a copy.',
    ],
  };
  const fix = fixes[raw.replace(/^(bank|book)_/, '').replace(/_[0-9]+$/, '')];
  if (Array.isArray(fix)) return side + lang(...fix) + suffix;
  if (raw.includes('review_limit_')) {
    return (
      side +
      lang(
        `记录数超过 ${maxRows} 条。请按相同期间拆分两份资料，重新核对。本次没有生成部分结果。`,
        `More than ${maxRows} records. Split both sources by the same period and retry. No partial report was generated.`,
      )
    );
  }
  if (raw.includes('currenc'))
    return (
      side +
      lang(
        '请核查两侧币种和原始币种列。暂不支持跨币种。',
        'Check currency on both sides and in the source column.',
      ) +
      suffix
    );
  if (
    raw.includes('header') ||
    raw.includes('record') ||
    raw.includes('csv') ||
    raw.includes('empty_sheet')
  )
    return (
      side +
      lang(
        '请检查 CSV 编码、重复或空表头、引号、行宽及有效记录。',
        'Check CSV encoding, headings, quotes, column counts and data rows.',
      ) +
      suffix
    );
  if (
    raw.includes('mapping') ||
    raw.includes('column') ||
    raw.includes('labels') ||
    raw.includes('format')
  )
    return (
      side +
      lang(
        '必填列须选择且不可重复，方向标记需明确。',
        'Choose distinct required fields and direction labels.',
      )
    );
  if (
    raw.includes('conflict') ||
    raw.includes('decision') ||
    raw.includes('time_')
  )
    return lang(
      '复核记录冲突。请核实候选、复核顺序及时间。',
      'Check candidate, event order and timestamps.',
    );
  if (raw.includes('overflow'))
    return lang(
      '合计超出范围，按期间拆分。',
      'Totals out of range. Split by period.',
    );
  if (raw === 'source_changed')
    return lang(
      '来源或规则已变化，请重新核对。',
      'Inputs or rules changed. Reconcile again.',
    );
  return lang(
    '无法完成。请核实工作空间、原件和报告，重新选择后重试。',
    'Check workspace, original files and report, then retry.',
  );
}

const keyFor = (side, r) => side + ':' + r.record;
const isDone = (r) => ['automatic', 'manual', 'unmatched'].includes(r.state);
function masked(v) {
  return !v
    ? '—'
    : show
      ? escapeText(v)
      : '•• ' + (v.length > 4 ? escapeText(v.slice(-4)) : '');
}
function pair(side, r) {
  if (!r) return '';
  return (
    '<section class="pair"><div class="spread"><span>' +
    sideName(side) +
    '</span><b>' +
    money(r.problem ? undefined : r.cents) +
    '</b></div><small>' +
    lang('原始行 ', 'Line ') +
    r.line +
    ' · ' +
    escapeText(r.date || '—') +
    ' · ' +
    masked(r.reference) +
    '</small>' +
    (show
      ? '<small>' +
        r.original
          .map(
            (v, i) =>
              escapeText(report[side].fields[i]) + '　' + escapeText(v || '—'),
          )
          .join('<br>') +
        '</small>'
      : '') +
    '</section>'
  );
}
function balances() {
  const cell = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  return (
    (report.invalid_rows
      ? '<p class="note warning">' +
        lang(
          '异常记录未计入净额。请修正原件副本后重新核对，当前报告仅为草稿。',
          'Invalid rows excluded. Fix a copy of the inputs and rerun. Draft only.',
        ) +
        '</p>'
      : '') +
    '<dl class="sheet summary">' +
    cell(lang('银行净额', 'Bank net'), money(report.bank.net_cents)) +
    cell(lang('账簿净额', 'Ledger net'), money(report.book.net_cents)) +
    cell(
      lang('差额 · 账簿减银行', 'Ledger minus bank'),
      money(report.book_minus_bank_cents),
    ) +
    cell(
      lang('待复核行 / 异常行', 'Pending / invalid rows'),
      report.pending_rows + ' / ' + report.invalid_rows,
    ) +
    '</dl>' +
    (desk ? reviewProgress() : '')
  );
}
function reviewProgress() {
  const count = report.bank.entries.length + report.book.entries.length;
  const open = report.pending_rows + report.invalid_rows;
  return (
    '<div class="review-progress"><progress max="' +
    count +
    '" value="' +
    (count - open) +
    '"></progress><span>' +
    lang('已处理 ', 'Reviewed ') +
    (count - open) +
    ' / ' +
    count +
    lang(' 行', ' rows') +
    '</span></div>'
  );
}
function matchesSearch(row) {
  return [row.reference, row.date, String(row.line)].some(
    (v) => v && v.includes(search),
  );
}
function rows() {
  const list = [];
  for (const side of ['bank', 'book']) {
    for (const row of report[side].entries) {
      if (side === 'book' && ['manual', 'automatic'].includes(row.state))
        continue;
      if (filter === 'attention' && isDone(row)) continue;
      if (!['all', 'attention'].includes(filter) && filter !== row.state)
        continue;
      if (search && !matchesSearch(row)) {
        // Paired entries share a single row. Include the hidden ledger record.
        if (
          !['manual', 'automatic'].includes(row.state) ||
          !matchesSearch(report.book.entries[row.peer - 2])
        )
          continue;
      }
      list.push({ side, row, id: keyFor(side, row) });
    }
  }
  return list;
}
const opposite = (side) => (side === 'bank' ? 'book' : 'bank');
function evidence(item) {
  if (!item)
    return (
      '<div class="empty">' +
      lang('当前筛选下没有记录。', 'No records for this filter.') +
      '</div>'
    );
  const { side, row } = item;
  const other = opposite(side);
  const peers = report[other].entries;
  const candidate = row.state === 'candidate';
  const ids = row.candidates || [];
  if (!candidate) choice = 0;
  if (candidate && !choice) choice = ids[0] || 0;
  const visible = choice && !ids.includes(choice) ? [choice, ...ids] : ids;
  const peer = peers[(row.peer || choice) - 2];
  const label = states()[row.state];
  const pick = candidate
    ? '<label>' +
      lang('候选原始行', 'Candidate source line') +
      ' (' +
      ids.length +
      ' / ' +
      row.candidate_count +
      ')<select id="choice">' +
      options(
        Object.fromEntries(
          visible.map((id) => [
            id,
            lang('行 ', 'Line ') +
              peers[id - 2].line +
              ' · ' +
              (peers[id - 2].date || '—'),
          ]),
        ),
        String(choice),
      ) +
      '</select></label>'
    : '';
  const more =
    row.candidate_count > ids.length
      ? '<label>' +
        lang('或输入其他候选原始行', 'Or enter another source line') +
        ' <input type="number" id="otherLine" min="2" /></label>' +
        button('locate', lang('查看该行', 'Inspect line'))
      : '';
  const compare =
    peer && candidate
      ? ['party', 'memo']
          .filter((k) => row[k] && row[k] === peer[k])
          .map((k) =>
            k === 'party'
              ? lang('交易对方一致', 'Same party')
              : lang('摘要一致', 'Same memo'),
          )
          .join(' · ')
      : '';
  return (
    '<div class="spread"><span class="eyebrow">' +
    lang('核对依据', 'EVIDENCE') +
    '</span>' +
    button(
      'reveal',
      show
        ? lang('隐藏明细', 'Mask details')
        : lang('显示明细', 'Reveal details'),
      'link',
    ) +
    '</div><h2>' +
    label +
    '</h2><small>' +
    explain(row.reason) +
    '</small>' +
    pair(side, row) +
    pick +
    more +
    pair(other, peer) +
    (compare
      ? '<div class="note">' +
        compare +
        ' · ' +
        lang('仅供参考', 'Hint only') +
        '</div>'
      : '') +
    (candidate
      ? '<div class="end">' +
        button('reject', lang('拒绝此配对', 'Reject pair')) +
        button('confirm', lang('确认此配对', 'Confirm pair'), 'primary') +
        '</div>'
      : '') +
    (!isDone(row) && row.state !== 'invalid'
      ? '<div class="end">' +
        button('unmatched', lang('记录本行未匹配', 'Record unmatched')) +
        '</div>'
      : '') +
    '<div class="end">' +
    button('undo', lang('撤销上次', 'Undo last'), 'link', !canUndo()) +
    button('next', lang('下一行 →', 'Next →')) +
    '</div>'
  );
}
function canUndo() {
  return (
    (report?.decisions || []).reduce(
      (n, x) => n + (x.action === 'undo' ? -1 : 1),
      0,
    ) > 0
  );
}
function table() {
  const list = rows();
  let index = list.findIndex((e) => e.id === selected);
  if (index < 0) {
    index = 0;
    selected = list[0]?.id || '';
  }
  page = Math.floor(index / size);
  const data = list
    .slice(page * size, (page + 1) * size)
    .map(({ id, row, side }) => {
      const peer = report[opposite(side)].entries[(row.peer || 0) - 2];
      const left = side === 'bank' ? row : peer,
        right = side === 'book' ? row : peer;
      return (
        '<tr data-act="select" data-id="' +
        id +
        '" class="' +
        (id === selected ? 'selected' : '') +
        '"><td><button data-act="select" data-id="' +
        id +
        '">' +
        (side === 'bank' ? lang('银行', 'Bank') : lang('账簿', 'Book')) +
        ' ' +
        row.line +
        '</button></td><td>' +
        masked(row.reference) +
        '</td><td>' +
        money(left?.problem ? undefined : left?.cents) +
        '</td><td>' +
        money(right?.problem ? undefined : right?.cents) +
        '</td><td><span class="tag ' +
        (isDone(row) ? 'ok' : '') +
        '">' +
        states()[row.state] +
        '</span></td></tr>'
      );
    })
    .join('');
  el('table').innerHTML =
    '<div class="scroll"><table><thead><tr>' +
    [
      lang('来源行', 'Source'),
      lang('参考号', 'Reference'),
      lang('银行金额', 'Bank'),
      lang('账簿金额', 'Ledger'),
      lang('状态', 'Status'),
    ]
      .map((x) => '<th>' + x + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    data +
    '</tbody></table></div><div class="spread pager"><small>' +
    list.length +
    ' ' +
    lang('项', 'items') +
    ' · ' +
    (page + 1) +
    ' / ' +
    Math.max(1, Math.ceil(list.length / size)) +
    '</small><div class="group">' +
    button('prevPage', '← ' + lang('上页', 'Prev'), 'link', !page) +
    button(
      'nextPage',
      lang('下页', 'Next') + ' →',
      'link',
      (page + 1) * size >= list.length,
    ) +
    '</div></div>';
  el('detail').innerHTML = evidence(list[index]);
}
function reviewScreen() {
  const hint = lang('搜索编号、日期或行号', 'Reference, date or line');
  screenPanel.innerHTML =
    balances() +
    '<div class="work"><section class="sheet"><div class="tools"><h2>' +
    lang('核对清单', 'Records') +
    '</h2><input id="search" value="' +
    escapeText(search) +
    '" placeholder="' +
    hint +
    '" aria-label="' +
    hint +
    '"><select id="filter" aria-label="' +
    lang('筛选', 'Filter') +
    '">' +
    options(
      {
        attention: lang('待办与异常', 'Needs review'),
        all: lang('全部记录', 'All records'),
        ...states(),
      },
      filter,
    ) +
    '</select></div><div id="table"></div></section><section id="detail" class="sheet evidence" tabindex="-1"></section></div><div class="spread section muted"><span>' +
    lang('自动匹配 ', 'Automatic ') +
    report.automatic +
    '　·　' +
    lang('人工确认 ', 'Manual ') +
    report.manual +
    '</span><small>J / K　' +
    lang('切换记录', 'Move') +
    '　 Ctrl K　' +
    lang('查找', 'Find') +
    '</small></div>';
  table();
}
function mappingEvidence(mapping, line) {
  const source = mapping.import || {};
  const rows = [
    [lang('工作表', 'Worksheet'), source.worksheet],
    [lang('表头行', 'Header row'), source.header_line],
    [lang('CSV 编码', 'CSV encoding'), source.encoding?.toUpperCase()],
    [
      lang('数字日期', 'Numeric dates'),
      source.serial_dates &&
        lang('Excel 整日序列号', 'Whole-day Excel serials'),
    ],
    ...Object.entries(mappingLabels()).map(([key, label]) => [
      label,
      key === 'format' ? formats()[mapping.format] : mapping[key],
    ]),
  ];
  return rows
    .filter(([, value]) => value)
    .map(([label, value]) => line(label, value))
    .join('');
}
function reportScreen() {
  const line = (k, v) =>
    '<div class="line"><span>' +
    k +
    '</span><code>' +
    escapeText(v) +
    '</code></div>';
  const sequence = report.decisions
    .map((x, i) =>
      line(
        i + 1 + ' · ' + explain(x.reason),
        [x.bank ? 'B#' + x.bank : '', x.book ? 'L#' + x.book : '', x.at].join(
          ' ',
        ),
      ),
    )
    .join('');
  const source = (side) =>
    '<details><summary>' +
    sideName(side) +
    ' · ' +
    report[side].source.rows +
    ' ' +
    lang('行', 'rows') +
    '</summary>' +
    line('SHA-256', report[side].source.sha256) +
    mappingEvidence(report[side].mapping, line) +
    '</details>';
  screenPanel.innerHTML =
    balances() +
    '<div class="work"><article class="sheet article"><div class="eyebrow">GLEAM　/　' +
    report.version +
    '</div><h2>' +
    lang('银行存款核对报告', 'Reconciliation report') +
    '</h2><small>' +
    lang(
      '内部核查 · 不代表会计签核',
      'Internal review · No accounting sign-off',
    ) +
    '</small><hr>' +
    line(lang('自动匹配', 'Automatic'), report.automatic) +
    line(lang('人工确认', 'Manual'), report.manual) +
    line(
      lang('已记录未匹配行', 'Unmatched rows'),
      [...report.bank.entries, ...report.book.entries].filter(
        (x) => x.state === 'unmatched',
      ).length,
    ) +
    line(lang('报告指纹', 'Report SHA-256'), report.digest) +
    '<h3>' +
    lang('原始资料与映射', 'Sources and mapping') +
    '</h3>' +
    source('bank') +
    source('book') +
    '<h3>' +
    lang(
      '复核记录 · B 流水 / L 账簿，# 为含表头记录序号',
      'Review log · B bank / L ledger, # record including header',
    ) +
    '</h3>' +
    (sequence ||
      '<small>' + lang('无人工操作', 'No manual decisions') + '</small>') +
    '</article><aside class="sheet pad"><h2>' +
    lang('本地交付', 'Local delivery') +
    '</h2><p>' +
    lang(
      '完整 JSON 含双方记录、编号、金额、来源行与复核记录。导出后由你保管。',
      'JSON includes references, amounts, source rows and decisions. Keep the download private.',
    ) +
    '</p><div class="end">' +
    button('review', lang('返回复核', 'Review')) +
    button('readable', lang('可读报告', 'Readable report')) +
    button('csv', lang('逐笔 CSV', 'Record CSV')) +
    button('export', lang('验算 JSON', 'Audit JSON'), 'primary') +
    '</div><h3 class="section">' +
    lang('重新验算已保存的报告', 'Recheck a saved report') +
    '</h3><p class="muted">' +
    lang(
      '使用当前两份原件和映射重放记录并逐字段比较。指纹不代表身份签名。',
      'Replay against both files and current mapping. A digest does not establish authorship.',
    ) +
    '</p><input type="file" accept=".json" id="verify" aria-label="JSON"><div class="end">' +
    button('verify', lang('验算报告', 'Verify report')) +
    button(
      'resume',
      lang('验算并恢复', 'Verify and resume'),
      '',
      report.decisions.length > 0,
    ) +
    '</div><p class="muted">' +
    lang(
      '仅在没有人工操作的新任务中恢复。请使用自己保管的 JSON。',
      'Resume only from a trusted JSON file in a fresh task with no decisions.',
    ) +
    '</p></aside></div>';
}
function render() {
  header();
  if (desk && view !== 'task') {
    screenPanel.innerHTML = desk.panel(view);
    screenPanel.inert = !!busy;
    return;
  }
  [start, mapScreen, reviewScreen, reportScreen][stage]();
  screenPanel.inert = !!busy;
}

// Keep native FileLists on a same-page redraw. Consent must be confirmed again.
function redrawWithFiles() {
  const selectedInputs = screenPanel.querySelectorAll('input[type="file"]');
  render();
  for (const input of selectedInputs) {
    if (input.files.length) el(input.id)?.replaceWith(input);
  }
}
function approveAction(kind) {
  const [side, n] = selected.split(':');
  const row = report[side].entries[Number(n) - 2];
  const otherSide = opposite(side);
  const other = report[otherSide].entries[choice - 2];
  const reason = {
    confirm: 'voucher_checked',
    reject: 'different_transaction',
    unmatched: 'no_counterpart',
    undo: 'correction',
  }[kind];
  const evidenceLines =
    kind === 'undo'
      ? ''
      : sideName(side) +
        ' #' +
        row.line +
        (kind === 'unmatched'
          ? ''
          : ' ↔ ' + sideName(otherSide) + ' #' + other.line);
  modal(
    explain(reason),
    evidenceLines +
      '\n' +
      lang(
        '仅更新本次复核记录。不会修改原件或金额。',
        'This adds a decision only. Files and totals stay unchanged.',
      ),
    () => {
      const event = { action: kind, at: new Date().toISOString(), reason };
      if (kind !== 'undo') {
        event[side] = row.record;
        if (kind !== 'unmatched') event[otherSide] = other.record;
      }
      return send({ ...plan, decisions: [...report.decisions, event] });
    },
    lang('确认记录', 'Record decision'),
  );
}
async function send(nextPlan, saved, resume = false, csvDigest) {
  if (busy) return;
  const controller = new AbortController();
  busy = controller;
  header();
  screenPanel.inert = true;
  notify(lang('正在本机处理…', 'Working locally…'));
  try {
    const [bank, book] = await Promise.all(
      files.map((file) => read(file, controller.signal)),
    );
    if (controller.signal.aborted) return;
    const response = await fetch('/api/finance/review', {
      method: 'POST',
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-Gleam-Token': $('meta[name="gleam-token"]').content,
      },
      body: JSON.stringify({
        bank,
        book,
        confirm: true,
        plan: nextPlan,
        imports: nextPlan ? undefined : imports,
        preview: !nextPlan && previewEnabled,
        csv_digest: csvDigest,
      }),
    });
    if (csvDigest && response.ok) {
      if (!response.headers.get('content-type')?.startsWith('text/csv'))
        throw new Error('csv');
      const csv = await response.blob();
      if (!controller.signal.aborted && csvDigest === report?.digest) {
        saveFile(csv, '.csv');
        notify(
          lang(
            '已发起 CSV 下载，请检查保存位置。',
            'CSV download started. Check your downloads.',
          ),
        );
      }
      return;
    }
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) {
      notify(problem(data.error), true);
      return;
    }
    if (saved) {
      if (JSON.stringify(data.report) !== JSON.stringify(saved)) {
        notify(
          lang(
            '报告不一致，禁止据此交付。',
            'Report mismatch. Do not deliver.',
          ),
          true,
        );
        return;
      }
      if (!resume) {
        notify(
          lang(
            `已保存的报告验算通过，含 ${data.report.decisions.length} 条复核记录。未载入记录，页面仍显示当前任务。`,
            `Saved report verified (${data.report.decisions.length} review events). No records imported. This page still shows the current task.`,
          ),
        );
        return;
      }
      // Only the recomputed response may replace an empty review.
      if (report?.decisions.length) return;
      if (!report) {
        view = 'task';
        maps = [data.report.bank.mapping, data.report.book.mapping];
        imports = maps.map((m) => m.import || {});
        columns = undefined;
      }
      filter = 'attention';
      search = '';
      show = false;
      selected = '';
    }
    receipt = data.run_id;
    if (!nextPlan) {
      previews = data.previews;
      if (previews.some((p) => !p.fields)) {
        redrawWithFiles();
        notify(
          lang(
            '请选择工作表并重新确认读取。',
            'Select worksheets and confirm access again.',
          ),
        );
        return;
      }
      columns = data.columns;
      stage = 1;
    } else {
      plan = { bank: maps[0], book: maps[1], source_id: data.report.source_id };
      report = data.report;
      stage = 2;
      choice = 0;
      if (!rows().length) {
        filter = 'all';
        search = '';
      }
    }
    notify(
      resume
        ? lang('验算通过，已恢复复核进度。', 'Verified and resumed review.')
        : '',
    );
    render();
  } catch {
    if (!controller.signal.aborted) notify(problem('request'), true);
  } finally {
    if (busy === controller) {
      busy = undefined;
      screenPanel.inert = false;
      header();
    }
  }
}
async function parseReport(file) {
  if (!file?.size || file.size > 128 * 1024 * 1024) throw new Error('report');
  const saved = JSON.parse(await file.text());
  if (
    typeof saved?.source_id !== 'string' ||
    !saved.source_id ||
    !Array.isArray(saved.decisions) ||
    saved.decisions.length > 4000 ||
    JSON.stringify(saved.decisions).length > 900000
  )
    throw new Error('report');
  return saved;
}
async function openHistory() {
  const savedFile = el('restore0').files[0];
  const originals = [el('restore1').files[0], el('restore2').files[0]];
  if (
    !savedFile ||
    originals.some((f) => !f || !f.size || f.size > limit) ||
    !el('restoreAllow').checked
  ) {
    notify(
      lang(
        '请选择进度 JSON 和两份原件，检查大小并确认读取。',
        'Select a JSON report and two originals, check their sizes and approve access.',
      ),
      true,
    );
    return;
  }
  const token = ++generation;
  try {
    const saved = await parseReport(savedFile);
    if (
      token !== generation ||
      busy ||
      view !== 'history' ||
      el('restore0').files[0] !== savedFile ||
      originals.some((file, i) => el('restore' + (i + 1)).files[0] !== file) ||
      !el('restoreAllow').checked
    )
      return;
    files = originals;
    await send(
      {
        bank: saved.bank.mapping,
        book: saved.book.mapping,
        source_id: saved.source_id,
        decisions: saved.decisions,
      },
      saved,
      true,
    );
  } catch {
    if (token === generation)
      notify(
        lang(
          '进度文件无法读取。请选择本应用导出的 JSON。',
          'Use a JSON progress report exported by Gleam.',
        ),
        true,
      );
  } finally {
    if (token === generation && !report) files = [];
  }
}

async function loadExample() {
  const token = ++generation;
  const ctl = new AbortController();
  busy = ctl;
  header();
  screenPanel.inert = true;
  try {
    const samples = await Promise.all(
      ['bank', 'book'].map(async (side) => {
        const name = 'demo-' + side + '.csv';
        const response = await fetch('/' + name, {
          cache: 'no-store',
          redirect: 'error',
          signal: ctl.signal,
        });
        if (!response.ok) throw new Error('sample');
        return new File([await response.blob()], name, { type: 'text/csv' });
      }),
    );
    if (ctl.signal.aborted || token !== generation) return;
    files = samples;
    demo = true;
    view = 'task';
    maps = [
      {
        date: '日期',
        reference: '参考号',
        format: 'signed',
        amount: '交易金额',
        currency: 'CNY',
        currency_field: '币种',
        party: '交易对方',
        memo: '备注',
      },
      {
        date: '过账日',
        reference: '凭证号',
        format: 'debit_credit',
        incoming: '借方',
        outgoing: '贷方',
        currency: 'CNY',
        party: '客户',
        memo: '摘要',
      },
    ];
    notify('');
  } catch {
    if (!ctl.signal.aborted)
      notify(
        lang('示例载入失败，请重试。', 'Sample load failed. Try again.'),
        true,
      );
  } finally {
    if (busy === ctl) {
      busy = undefined;
      render();
    }
  }
}

function clearState() {
  busy?.abort();
  busy = undefined;
  generation++;
  demo = false;
  view = desk ? 'home' : 'task';
  files = [];
  columns = undefined;
  previews = [];
  imports = [{}, {}];
  previewEnabled = false;
  maps = [{}, {}];
  plan = undefined;
  report = undefined;
  receipt = undefined;
  stage = 0;
  filter = 'attention';
  search = '';
  choice = 0;
  show = false;
  selected = 'bank:2';
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  dialogAction = undefined;
  notify('');
  render();
}
function readable() {
  const summary = $('.article').cloneNode(true);
  summary.querySelectorAll('details').forEach((d) => (d.open = true));
  const headings = [
    lang('记录 / 行', 'Record / line'),
    lang('日期', 'Date'),
    lang('参考号', 'Reference'),
    lang('金额', 'Amount'),
    lang('状态', 'Status'),
    lang('依据', 'Basis'),
    lang('对侧行', 'Peer line'),
  ];
  const labels = states();
  const section = (side) =>
    '<h2>' +
    sideName(side) +
    '</h2><table><thead><tr>' +
    headings.map((t) => '<th>' + t + '</th>').join('') +
    '</tr></thead><tbody>' +
    report[side].entries
      .map((r) => {
        const peer = report[opposite(side)].entries[r.peer - 2];
        return (
          '<tr>' +
          [
            r.record + ' / ' + r.line,
            r.date || '—',
            r.reference || '—',
            money(r.problem ? undefined : r.cents),
            labels[r.state],
            explain(r.reason),
            peer?.line || '—',
          ]
            .map((v) => '<td>' + escapeText(v) + '</td>')
            .join('') +
          '</tr>'
        );
      })
      .join('') +
    '</tbody></table>';
  return (
    '<!doctype html><html lang="' +
    document.documentElement.lang +
    '"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;;base-uri &apos;none&apos;;form-action &apos;none&apos;"><title>Gleam · ' +
    report.source_id.slice(0, 12) +
    '</title><style>body{max-width:1100px;margin:40px auto;padding:0 20px;font:15px/1.65 system-ui;color:#153830}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;border-bottom:1px solid #c9d6cc;padding:8px;overflow-wrap:anywhere}td:nth-child(4){text-align:right;font-variant-numeric:tabular-nums}tr{break-inside:avoid}th,.eyebrow{background:#e2f3ea}dl,.line{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}dd{margin:0;font-size:19px;font-weight:bold}code{overflow-wrap:anywhere}.eyebrow{padding:10px}</style></head><body><strong>Gleam　/　' +
    report.bank.mapping.currency +
    '</strong>' +
    balances() +
    summary.outerHTML +
    section('bank') +
    section('book') +
    '</body></html>'
  );
}
function download(kind) {
  if (kind === 'csv') {
    return send(
      { ...plan, decisions: report.decisions },
      undefined,
      false,
      report.digest,
    );
  }
  const html = kind === 'readable';
  saveFile(
    new Blob([html ? readable() : JSON.stringify(report, null, 2)], {
      type: html ? 'text/html;charset=utf-8' : 'application/json',
    }),
    html ? '.html' : '.json',
  );
}
function saveFile(blob, suffix) {
  const a = document.createElement('a');
  a.download = 'Gleam-' + report.source_id.slice(0, 12) + suffix;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
}
async function act(k, target) {
  if (k === 'close') {
    dialog.close();
    return;
  }
  if (k === 'approve') {
    const f = dialogAction;
    dialog.close();
    dialogAction = undefined;
    await f();
    return;
  }
  if (k === 'cancel') {
    generation++;
    busy?.abort();
    busy = undefined;
    if (view === 'history') files = [];
    screenPanel.inert = false;
    header();
    notify(
      lang('已取消。保留上一步结果。', 'Cancelled. Previous state retained.'),
    );
    return;
  }
  if (k === 'theme') {
    dark = !dark;
    header();
    return;
  }
  if (k === 'privacy') {
    modal(
      lang('本地处理范围', 'Local processing'),
      lang(
        '仅在当前本机服务与浏览器之间传输两份资料。未接入模型、会话历史、MCP 或网络工具。请检查浏览器扩展和下载目录同步设置。',
        'Only the browser and this local service handle the selected files. No model, chat history, MCP or network tools. Check extensions and download sync.',
      ) + (receipt ? '\nID ' + receipt : ''),
    );
    return;
  }
  if (busy) return;
  if (desk && k.startsWith('desk-')) {
    const to = k.slice(5);
    if (to === 'diagnose') {
      window.gleamLocalModel?.open();
      return;
    }
    if (to === 'home' && (report || files.length || view === 'history')) {
      modal(
        lang('返回工作台？', 'Return home?'),
        lang(
          '未保存的复核和当前选取的文件将从本页移除。',
          'This clears selected files and unsaved progress.',
        ),
        clearState,
        lang('清空并返回', 'Clear and return'),
      );
      return;
    }
    if (to === 'replay') {
      await openHistory();
      return;
    }
    if (to === 'demo') {
      await loadExample();
      return;
    }
    if (['start', 'history', 'home', 'model', 'local'].includes(to)) {
      view = to === 'start' ? 'task' : to;
      notify('');
      render();
      window.scrollTo(0, 0);
    }
    return;
  }
  if (k === 'language') {
    english = !english;
    notify('');
    redrawWithFiles();
    return;
  }
  if (k === 'reset' || k === 'stage0') {
    modal(
      lang('清空当前任务？', 'Clear this task?'),
      lang(
        '未导出的记录将丢失。原始文件和已下载报告不会改变。',
        'Unsaved reviews will be lost. Original files and downloads stay intact.',
      ),
      clearState,
      lang('清空', 'Clear'),
    );
    return;
  }
  if (k === 'stage1' && stage !== 1) {
    const back = () => {
      stage = 1;
      report = undefined;
      plan = undefined;
      show = false;
      notify('');
      render();
    };
    if (report)
      modal(
        lang('重新核对？', 'Reconcile again?'),
        lang(
          '返回映射将清空当前复核，请先下载需要的报告。',
          'Returning to mapping clears the review. Save your report first.',
        ),
        back,
        lang('重新映射', 'Remap'),
      );
    else back();
    return;
  }
  if (k === 'headers') {
    if (!el('allow').checked || !files[0] || !files[1]) {
      notify(
        lang(
          '请先选择两份文件并确认仅本机处理。',
          'Select both files and confirm local access.',
        ),
        true,
      );
      return;
    }
    if (
      files.some(
        (f) => !f.size || f.size > limit || !/[.](csv|xlsx)$/i.test(f.name),
      )
    ) {
      notify(
        lang(
          '请选择两份非空 CSV 或 XLSX，每份最多 2 MiB。',
          'Select nonempty CSV or XLSX files up to 2 MiB each.',
        ),
        true,
      );
      return;
    }
    for (const i of [0, 1]) {
      const h = el('headerLine' + i);
      if (!h.reportValidity()) return;
      if (h.value) imports[i].header_line = Number(h.value);
      else delete imports[i].header_line;
    }
    await send(null);
    return;
  }
  if (k === 'run') {
    if (!el('mapped').checked) {
      notify(
        lang(
          '请先核实两侧映射及方向。',
          'Confirm the field mapping and directions.',
        ),
        true,
      );
      return;
    }
    for (const i of [0, 1]) {
      if (Object.keys(imports[i]).length) maps[i].import = { ...imports[i] };
      else delete maps[i].import;
    }
    await send({ bank: maps[0], book: maps[1] });
    return;
  }
  if (!report) return;
  if (k === 'report' || k === 'stage3' || k === 'review' || k === 'stage2') {
    stage = ['report', 'stage3'].includes(k) ? 3 : 2;
    notify('');
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (k === 'export' || k === 'readable' || k === 'csv') {
    modal(
      lang('确认保存财务明细', 'Save financial details?'),
      lang(
        '包含未掩码交易数据。请确认目标目录未同步至云端。未复核或异常记录会保留在报告中。',
        'Includes unmasked records. Use a private folder with cloud sync off. Pending and invalid items remain in the report.',
      ),
      () => download(k),
      lang('下载到本机', 'Save locally'),
    );
    return;
  }
  if (k === 'verify' || k === 'resume') {
    const resume = k === 'resume';
    if (stage !== 3 || (resume && report.decisions.length)) return;
    const f = el('verify').files[0];
    try {
      const old = report;
      const saved = await parseReport(f);
      if (report !== old || busy || dialog.open || el('verify')?.files[0] !== f)
        return;
      const replay = () =>
        send(
          { ...plan, source_id: saved.source_id, decisions: saved.decisions },
          saved,
          resume,
        );
      if (resume) {
        modal(
          lang('验算并恢复复核进度？', 'Verify and resume this review?'),
          lang(
            '将用当前原件和映射重新计算。只有完整结果一致才载入人工操作，无法核实报告作者身份。',
            'The original files and mapping must reproduce the full report. This cannot verify the author.',
          ),
          replay,
          lang('验算并恢复', 'Verify and resume'),
        );
      } else await replay();
    } catch {
      notify(problem('verify'), true);
    }
    return;
  }
  if (['confirm', 'reject', 'unmatched', 'undo'].includes(k)) {
    approveAction(k);
    return;
  }
  if (stage !== 2) return;
  if (k === 'reveal') {
    show = !show;
    table();
    return;
  }
  if (k === 'locate') {
    const [side, n] = selected.split(':');
    const row = report[side].entries[Number(n) - 2];
    const line = Number(el('otherLine').value);
    const peer = report[opposite(side)].entries.find((p) => p.line === line);
    if (
      !peer ||
      peer.state !== 'candidate' ||
      peer.cents !== row.cents ||
      peer.date !== row.date ||
      (row.reference && peer.reference)
    ) {
      notify(lang('这一行不符合候选条件。', 'Row is not eligible.'), true);
      return;
    }
    choice = peer.record;
    notify('');
    table();
    return;
  }
  const list = rows();
  if (!list.length) return;
  const index = list.findIndex((x) => x.id === selected);
  if (k === 'select') selected = target.dataset.id;
  else if (k === 'prevPage' || k === 'nextPage')
    selected =
      list[(page + (k === 'prevPage' ? -1 : 1)) * size]?.id || selected;
  else if (k === 'next' || k === 'prev')
    selected =
      list[(index + (k === 'next' ? 1 : -1) + list.length) % list.length].id;
  else return;
  choice = 0;
  notify('');
  table();
  if (k === 'select' && innerWidth <= 980) el('detail').focus();
  else if (k === 'select')
    document
      .querySelector('tr.selected button')
      ?.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) act(b.dataset.act, b);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'search') {
    search = t.value.trim();
    choice = 0;
    table();
  }
  if (t.dataset.key) {
    const m = maps[Number(t.dataset.side)];
    if (t.dataset.key === 'format')
      for (const key of [
        'incoming',
        'outgoing',
        'amount',
        'direction',
        'in_label',
        'out_label',
      ])
        delete m[key];
    m[t.dataset.key] = t.value;
    notify('');
    el('mapped').checked = false;
    if (t.dataset.key === 'format') {
      mapScreen();
      el(t.id).focus();
    }
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'src0' || t.id === 'src1') {
    const i = Number(t.id.slice(-1));
    files[i] = t.files[0];
    imports[i] = {};
    previews[i] = undefined;
    el('import' + i).innerHTML = importControls(i);
    el('fn' + i).textContent = files[i]?.name || '';
    el('allow').checked = false;
    notify('');
  }
  if (t.id.startsWith('restore') && t.id !== 'restoreAllow')
    el('restoreAllow').checked = false;
  if (t.id === 'preview') previewEnabled = t.checked;
  const control = /^(sheet|encoding|serial|headerLine)([01])$/.exec(t.id);
  if (control) {
    const i = Number(control[2]);
    if (control[1] === 'serial') {
      if (t.checked) imports[i].serial_dates = true;
      else delete imports[i].serial_dates;
      el('mapped').checked = false;
    } else {
      const key = {
        sheet: 'worksheet',
        encoding: 'encoding',
        headerLine: 'header_line',
      }[control[1]];
      if (t.value)
        imports[i][key] = key === 'header_line' ? Number(t.value) : t.value;
      else delete imports[i][key];
      el('allow').checked = false;
    }
  }
  if (t.id === 'filter') {
    filter = t.value;
    choice = 0;
    table();
  }
  if (t.id === 'choice') {
    choice = Number(t.value);
    table();
    el('choice').focus();
  }
});
document.addEventListener('keydown', (e) => {
  if (stage !== 2 || dialog.open || busy) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    el('search').focus();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select'))
    return;
  if (e.key === 'j' || e.key === 'k') act(e.key === 'j' ? 'next' : 'prev');
});
dialog.addEventListener('close', () => {
  dialogAction = undefined;
});
window.addEventListener('pagehide', clearState);
render();
