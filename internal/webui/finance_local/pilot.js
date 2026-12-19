'use strict';

window.createFinanceDesk = ({ lang, button }) => {
  const icon = (path) =>
    '<svg aria-hidden="true" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    path +
    '"/></svg>';
  const symbols = {
    start: 'M4 3h10l5 5v13H4z M14 3v6h5 M8 14h7m-3.5-3.5v7',
    history: 'M3 5v5h5 M3 10a9 9 0 1 1 2 8 M12 7v6l4 2',
    local: 'M5 10h14v11H5z M8 10V6a4 4 0 1 1 8 0v4 M12 14v3',
    model: 'M4 6h16M4 18h16 M8 3v6 M16 15v6 M4 12h16 M12 9v6',
    next: 'M4 12h16m-6-6 6 6-6 6',
    check: 'm5 12 4 4 10-10',
  };
  const row = (key, title, description) =>
    button(
      'desk-' + key,
      icon(symbols[key]) +
        '<span><strong>' +
        title +
        '</strong><small>' +
        description +
        '</small></span>' +
        icon(symbols.next),
      'desk-row',
    );
  const art =
    '<svg class="desk-art" aria-hidden="true" viewBox="0 0 400 234" fill="none"><g stroke="currentColor">' +
    Array.from(
      { length: 30 },
      (_, i) =>
        '<path opacity="' +
        (0.25 + i / 45) +
        '" d="M 10 ' +
        (34 + 5 * i) +
        ' C 126 ' +
        (26 + 8 * i) +
        ' 185 ' +
        (272 - i * 10) +
        ' 390 ' +
        (52 + 4 * i) +
        '"/>',
    ).join('') +
    '</g><circle cx="281" cy="105" r="38" fill="#113e33" stroke="#ccf6a9" stroke-width="1.5"/><path d="m264 106 11 10 24-25" stroke="#ccf6a9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const sourceLinks = () =>
    '<div class="demo-links">' +
    ['bank', 'book']
      .map(
        (name, i) =>
          '<a href="/demo-' +
          name +
          '.csv" download="Gleam-' +
          name +
          '.csv">' +
          (i
            ? lang('示例账簿', 'Sample ledger')
            : lang('示例流水', 'Sample statement')) +
          ' ↓</a>',
      )
      .join('') +
    '</div>';
  function home() {
    return (
      '<div class="welcome"><div class="desk-kicker">' +
      lang('企业财务　 /　 对账工作台', 'FINANCE　 /　 RECONCILIATION') +
      '</div><h1>' +
      lang('银行流水与账簿核对', 'Bank reconciliation') +
      '</h1><p>' +
      lang(
        '从两份原件开始，逐笔核实差异，交付有依据的报告。',
        'Start with two files. Trace differences and deliver a verified report.',
      ) +
      '</p></div>' +
      '<div class="desk-layout"><section class="hero">' +
      art +
      '<div class="desk-kicker">GLEAM　 /　 FINANCE</div><h2>' +
      lang('开始一次对账', 'Start a review') +
      '</h2><p>' +
      lang(
        '选择本机 CSV 或 XLSX 文件。<br>无需配置模型，也不会改变原件。',
        'Use local CSV or XLSX files.<br>No model required. Originals stay intact.',
      ) +
      '</p><div class="group">' +
      button(
        'desk-start',
        icon(symbols.start) + lang('新建对账任务', 'New reconciliation'),
        'desk-cta',
      ) +
      button(
        'desk-demo',
        lang('试用虚构示例', 'Try sample files'),
        'desk-example',
      ) +
      '</div></section>' +
      '<section class="desk-menu sheet">' +
      row(
        'history',
        lang('恢复历史任务', 'Open a saved review'),
        lang('用 JSON 和两份原件验算', 'Replay JSON against both originals'),
      ) +
      row(
        'local',
        lang('本地数据与隐私', 'Local data & privacy'),
        lang('查看读取权限和清理范围', 'Access and cleanup controls'),
      ) +
      row(
        'model',
        lang('模型连接设置', 'Model connections'),
        lang('对账引擎独立运行', 'Reconciliation runs independently'),
      ) +
      '</section></div>' +
      '<div class="desk-guide"><h2>' +
      lang('第一次使用', 'Your first reconciliation') +
      '</h2><ol>' +
      [
        [
          lang('选择资料', 'Select files'),
          lang(
            '银行流水与账簿须为同一币种。',
            'Use a single currency in both files.',
          ),
        ],
        [
          lang('确认字段', 'Confirm fields'),
          lang(
            '核对收支方向、日期及编号。',
            'Check directions, dates and references.',
          ),
        ],
        [
          lang('核实差异', 'Review evidence'),
          lang(
            '查看来源行，再确认或拒绝候选。',
            'Inspect source rows before deciding.',
          ),
        ],
        [
          lang('保存与交付', 'Save & deliver'),
          lang(
            'JSON 可恢复进度，HTML 可离线阅读。',
            'JSON restores work. HTML opens offline.',
          ),
        ],
      ]
        .map(
          ([a, b], i) =>
            '<li><b>0' +
            (i + 1) +
            '</b><strong>' +
            a +
            '</strong><p>' +
            b +
            '</p></li>',
        )
        .join('') +
      '</ol></div><div class="desk-foot">' +
      lang('演示资料仅含虚构交易。', 'Examples contain fictitious records.') +
      sourceLinks() +
      '</div>'
    );
  }
  function panel(view) {
    if (view === 'home') return home();
    const section = (title, description, content) =>
      '<section class="sheet desk-panel"><div class="desk-kicker">' +
      lang('对账工作台', 'FINANCE DESK') +
      '</div><h1>' +
      title +
      '</h1><p>' +
      description +
      '</p>' +
      content +
      '</section>';
    if (view === 'history')
      return section(
        lang('恢复历史任务', 'Resume a saved task'),
        lang(
          '不自动保存历史。请选择可信的进度 JSON 和当时使用的两份原件。只有逐字段验算一致，才会恢复进度。',
          'No automatic history. Choose a trusted JSON and both original files. A full replay must match before recovery.',
        ),
        '<div class="fields">' +
          [
            lang('已保存的进度', 'Progress file'),
            lang('原始银行流水', 'Original statement'),
            lang('原始企业账簿', 'Original ledger'),
          ]
            .map(
              (v, i) =>
                '<label>' +
                v +
                '<input id="restore' +
                i +
                '" type="file" accept="' +
                (i ? '.csv,.xlsx' : '.json') +
                '"></label>',
            )
            .join('') +
          '</div><label><input type="checkbox" id="restoreAllow">' +
          lang(
            '我授权本机读取这三份文件并验算。摘要不证明报告作者身份。',
            'Allow local access to three files. A digest does not prove authorship.',
          ) +
          '</label><div class="end">' +
          button(
            'desk-replay',
            lang('验算并恢复', 'Verify and resume'),
            'primary',
          ) +
          '</div>' +
          sourceLinks(),
      );
    if (view === 'local')
      return section(
        lang('本地数据与隐私', 'Local data & privacy'),
        lang(
          '每次任务只读取明确选择的文件。应用不会自动扫描目录、保存历史或上传资料。',
          'Only selected files are read. No directory scan, automatic history or upload.',
        ),
        '<dl class="desk-info">' +
          [
            [
              lang('读取范围', 'Read access'),
              lang(
                '本机回环，仅用于映射、核对和复核。原始行预览默认关闭。',
                'Loopback for mapping and review. Raw preview is off by default.',
              ),
            ],
            [
              lang('保存位置', 'Storage'),
              lang(
                '仅在选择导出时写入下载位置。JSON、HTML 和 CSV 含明文，请使用非同步目录。',
                'Downloads contain unmasked values. Choose a folder outside cloud sync.',
              ),
            ],
            [
              lang('清理范围', 'Cleanup'),
              lang(
                '清空移除当前页的资料和复核进度。不会删除原件、下载件或系统缓存，也不保证安全擦除。',
                'Clear removes the active session only. Originals, downloads and OS caches remain. No secure erasure.',
              ),
            ],
          ]
            .map((v) => '<dt>' + v[0] + '</dt><dd>' + v[1] + '</dd>')
            .join('') +
          '</dl><div class="end">' +
          button('reset', lang('清空当前工作空间', 'Clear workspace')) +
          '</div>',
      );
    return section(
      lang('模型连接设置', 'Model connections'),
      lang(
        '财务工作空间不加载密钥，也不会发送提示词或对账数据。所有金额由本机程序计算。',
        'This workspace loads no keys and sends no prompts or financial records. A local program calculates the amounts.',
      ),
      '<div class="note">' +
        lang('当前任务　 /　 无模型模式', 'This task　 /　 No model') +
        '</div><p>' +
        lang(
          '模型诊断与财务任务隔离。通用版可在设置 → 模型中管理提供商，相关配置不在此处生效。',
          'Provider settings belong to Settings → Models in the general app. They never apply to these files.',
        ) +
        '</p>' +
        (window.gleamLocalModel
          ? button(
              'desk-diagnose',
              lang(
                '打开独立的本机连接检测',
                'Open separate local connection check',
              ),
              'primary',
            )
          : ''),
    );
  }
  return { panel, sourceLinks };
};
