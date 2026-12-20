'use strict';

// Smoke coverage for the renderer -> preload -> ipcMain -> shell IPC boundary.
// This layer had no test before; upstream analysis of the "open link" P0
// converged here and could not be narrowed further without one.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { loadTsModule } = require('./helpers/electron-harness');

const MAIN = path.join(__dirname, '..', 'src', 'main');
const PRELOAD = path.join(__dirname, '..', 'src', 'preload', 'index.ts');
const COMPUTER_USE_MAIN = path.join(
  __dirname,
  '..',
  'src',
  'computer_use',
  'main.ts',
);
const COMPUTER_USE_SERVER = path.join(
  __dirname,
  '..',
  'src',
  'computer_use',
  'server.ts',
);
const IPC_CONTRACT = require('../src/main/ipc-channels.json');
const APP_URL = 'app://gleam/';
const MAIN_SOURCES = [
  'security.ts',
  'updater.ts',
  'tray.ts',
  '../computer_use/main.ts',
];
const HANDLE_RE = /ipcMain\.handle\(\s*'([^']+)'/g;
const EVENT_RE = /(?:webContents\.send|ipcRenderer\.on)\(\s*'([^']+)'/g;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function readMain(name) {
  return fs.readFileSync(path.join(MAIN, name), 'utf8');
}

function literalChannels(text) {
  return [...text.matchAll(HANDLE_RE)].map((m) => m[1]);
}

function createMainHarness({
  shellOpen = async () => undefined,
  upstream = { addr: '127.0.0.1:4321', token: 'secret-token' },
  fetchImpl = async (url) => {
    if (url.endsWith('/api/tools')) {
      return jsonResponse({
        tools: [
          {
            name: 'computer_use',
            health: { available: true, mode: 'powershell', mock: false },
          },
        ],
      });
    }
    return jsonResponse({
      name: 'computer_use',
      output: { action: 'click', mode: 'powershell', executed: true },
    });
  },
} = {}) {
  const handlers = new Map();
  const calls = { shell: [], openDialog: [], fetch: [] };
  const win = {
    isMaximized: () => false,
    isFullScreen: () => false,
    isDestroyed: () => false,
    minimize() {},
    maximize() {},
    unmaximize() {},
    close() {},
    setFullScreen() {},
  };
  const wc = new EventEmitter();
  Object.assign(wc, {
    undo() {},
    redo() {},
    cut() {},
    copy() {},
    paste() {},
    pasteAndMatchStyle() {},
    delete() {},
    selectAll() {},
    reload() {},
    reloadIgnoringCache() {},
    getZoomLevel: () => 0,
    setZoomLevel() {},
    capturePage: async () => ({
      getSize: () => ({ width: 800 }),
      toDataURL: () => 'data:,',
    }),
    send() {},
  });
  let windowOpenHandler = null;
  wc.setWindowOpenHandler = (fn) => {
    windowOpenHandler = fn;
  };

  const session = new EventEmitter();
  let permissionRequestHandler = null;
  let permissionCheckHandler = null;
  session.setPermissionRequestHandler = (fn) => {
    permissionRequestHandler = fn;
  };
  session.setPermissionCheckHandler = (fn) => {
    permissionCheckHandler = fn;
  };

  const electron = {
    app: {
      isPackaged: true,
      getVersion: () => '0.0.39',
      getPath: () => path.join(os.tmpdir(), 'gleam-ipc-smoke'),
      platform: process.platform,
    },
    BrowserWindow: {
      fromWebContents: () => win,
      getAllWindows: () => [win],
    },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    shell: {
      openExternal: (url) => {
        calls.shell.push(url);
        return shellOpen(url);
      },
    },
    dialog: {
      showOpenDialog: async (_win, opts) => {
        calls.openDialog.push(opts);
        return { canceled: false, filePaths: ['C:/tmp/a.txt'] };
      },
    },
    systemPreferences: { askForMediaAccess: async () => true },
    globalShortcut: { register: () => true, unregister: () => {} },
    net: {
      fetch: async (url, init) => {
        calls.fetch.push({ url, init });
        return fetchImpl(url, init);
      },
    },
    protocol: {},
  };

  const security = loadTsModule(path.join(MAIN, 'security.ts'), {
    electron,
    reset: [path.join(MAIN, 'protocol.ts'), path.join(MAIN, 'shortcut.ts')],
  });
  security.installIpc(
    () => ({ sidecarVersion: '0.0.39' }),
    () => {},
  );
  loadTsModule(COMPUTER_USE_MAIN, {
    electron,
    reset: [COMPUTER_USE_SERVER],
  }).installComputerUse(security.guardAppFrame, () => upstream);
  security.hardenContents(wc);
  security.hardenSession(session);

  const appEvent = () => ({
    senderFrame: { parent: null, url: APP_URL },
    sender: wc,
  });
  const invokeFrom = (name, event, ...args) => {
    const handler = handlers.get(name);
    assert.ok(handler, `no ipcMain handler for ${name}`);
    return handler(event, ...args);
  };
  const invoke = (name, ...args) => invokeFrom(name, appEvent(), ...args);

  return {
    security,
    handlers,
    calls,
    wc,
    win,
    session,
    electron,
    appEvent,
    invoke,
    invokeFrom,
    get windowOpenHandler() {
      return windowOpenHandler;
    },
    permissionRequest: (permission, cb, details) =>
      permissionRequestHandler(null, permission, cb, details),
    permissionCheck: (permission, origin, details = {}) =>
      permissionCheckHandler(null, permission, origin, details),
  };
}

function createPreloadHarness() {
  const invoked = [];
  const listened = [];
  const bridge = {};
  const electron = {
    contextBridge: {
      exposeInMainWorld: (name, api) => {
        bridge[name] = api;
      },
    },
    ipcRenderer: {
      invoke: (channel, ...args) => {
        invoked.push({ channel, args });
        return Promise.resolve(undefined);
      },
      on: (channel) => {
        listened.push(channel);
        return () => {};
      },
      removeListener: () => {},
    },
  };
  loadTsModule(PRELOAD, { electron });
  return { bridge, invoked, listened };
}

async function exerciseEveryPreloadApi(api) {
  await api.info();
  await api.edit('copy');
  await api.view('reload');
  await api.window('minimize');
  await api.windowState();
  await api.onWindowState(() => {});
  await api.openExternal('https://example.com');
  await api.capture();
  await api.computerUse.screenshot();
  await api.computerUse.click(1, 2);
  await api.computerUse.type('hello');
  await api.computerUse.openApp('notepad');
  await api.computerUse.health();
  await api.newWindow();
  await api.showOpenDialog({});
  await api.globalShortcut('get');
  await api.update.check();
  await api.update.status();
  await api.update.download();
  await api.update.restart();
  await api.update.onStatus(() => {});
  await api.tray.sync({ lang: 'zh', recents: [] });
  await api.tray.onAction(() => {});
}

test('IPC golden fixture owns every handler and event exactly once', () => {
  const { security } = createMainHarness();
  const expectedInvoke = IPC_CONTRACT.filter((e) => e.direction === 'invoke')
    .map((e) => e.channel)
    .sort();
  const expectedEvents = IPC_CONTRACT.filter((e) => e.direction === 'event')
    .map((e) => e.channel)
    .sort();
  const handled = MAIN_SOURCES.flatMap((name) =>
    literalChannels(readMain(name)),
  );
  const emitted = MAIN_SOURCES.flatMap((name) => [
    ...readMain(name).matchAll(EVENT_RE),
  ]).map((match) => match[1]);

  assert.equal(IPC_CONTRACT.length, 23);
  assert.equal(new Set(IPC_CONTRACT.map((e) => e.channel)).size, 23);
  for (const entry of IPC_CONTRACT) {
    for (const field of [
      'owner',
      'executor',
      'senderPolicy',
      'permission',
      'audit',
    ]) {
      assert.notEqual(entry[field], undefined, `${entry.channel}: ${field}`);
    }
  }
  assert.equal(
    new Set(handled).size,
    handled.length,
    'a channel must not be registered twice',
  );
  assert.deepEqual(handled.sort(), expectedInvoke);
  assert.deepEqual([...new Set(emitted)].sort(), expectedEvents);
  assert.deepEqual([...security.IPC_CHANNELS].sort(), expectedInvoke);
  assert.deepEqual([...security.IPC_EVENTS].sort(), expectedEvents);
});

test('every preload invoke channel and event belongs to the declared contract', async () => {
  const { bridge, invoked, listened } = createPreloadHarness();
  assert.ok(bridge.gleamDesktop, 'preload must expose gleamDesktop');
  await exerciseEveryPreloadApi(bridge.gleamDesktop);

  assert.deepEqual(
    [...new Set(invoked.map((i) => i.channel))].sort(),
    IPC_CONTRACT.filter((e) => e.direction === 'invoke')
      .map((e) => e.channel)
      .sort(),
  );
  assert.deepEqual(
    [...new Set(listened)].sort(),
    IPC_CONTRACT.filter((e) => e.direction === 'event')
      .map((e) => e.channel)
      .sort(),
  );
});

test('renderer -> preload -> ipcMain -> shell.openExternal smoke', async () => {
  const main = createMainHarness();
  const { bridge, invoked } = createPreloadHarness();
  const urls = [
    'http://example.com/a?b=1',
    'https://example.com/x',
    'mailto:hi@example.com',
  ];

  for (const url of urls) {
    invoked.length = 0;
    await bridge.gleamDesktop.openExternal(url);
    assert.equal(invoked.length, 1);
    assert.equal(invoked[0].channel, 'desktop:openExternal');
    assert.deepEqual(invoked[0].args, [url]);
    // Bridge the recorded IPC call into the real main-process handler.
    assert.equal(
      await main.invoke(invoked[0].channel, ...invoked[0].args),
      true,
    );
  }
  assert.deepEqual(main.calls.shell, urls);
});

test('openExternal rejects non-allowlisted URLs without touching the shell', async () => {
  const main = createMainHarness();
  const bad = [
    'file:///C:/Windows/notepad.exe',
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'ftp://example.com/x',
    'gleam://open',
    '//example.com/x',
    '',
    'not a url',
    42,
    null,
    undefined,
    {},
    ['https://example.com'],
  ];
  for (const value of bad) {
    await assert.rejects(
      () => main.invoke('desktop:openExternal', value),
      /only http\(s\)\/mailto URLs can be opened externally/,
    );
  }
  assert.equal(main.calls.shell.length, 0);
});

test('frame guard rejects non-app frames before the URL whitelist', async () => {
  const main = createMainHarness();
  const events = [
    { senderFrame: { parent: {}, url: APP_URL }, sender: main.wc },
    {
      senderFrame: { parent: null, url: 'https://evil.example/' },
      sender: main.wc,
    },
    { senderFrame: null, sender: main.wc },
    { sender: main.wc },
  ];
  // The frame guard is a synchronous wrapper, so its rejection arrives as a
  // throw; the URL whitelist lives inside the async handler and rejects later.
  for (const event of events) {
    assert.throws(
      () =>
        main.invokeFrom('desktop:openExternal', event, 'https://example.com'),
      /forbidden/,
    );
  }
  assert.equal(main.calls.shell.length, 0);
});

test('shell.openExternal failures surface as renderer-side rejections', async () => {
  const main = createMainHarness({
    shellOpen: async () => {
      throw new Error('Windows cannot open this URL');
    },
  });
  await assert.rejects(
    () => main.invoke('desktop:openExternal', 'https://example.com'),
    /Windows cannot open this URL/,
  );
  assert.deepEqual(main.calls.shell, ['https://example.com']);
});

test('window.open bypass uses the same whitelist and always denies in-app', () => {
  const main = createMainHarness();
  assert.equal(typeof main.windowOpenHandler, 'function');
  for (const url of [
    'http://example.com',
    'https://example.com',
    'mailto:hi@example.com',
  ]) {
    assert.deepEqual(main.windowOpenHandler({ url }), { action: 'deny' });
  }
  assert.equal(main.calls.shell.length, 3);
  for (const url of ['file:///C:/x', 'javascript:alert(1)', 'not a url']) {
    assert.deepEqual(main.windowOpenHandler({ url }), { action: 'deny' });
  }
  assert.equal(main.calls.shell.length, 3);
});

test('navigation guards hand outside links to the system browser', () => {
  // Pinned by the real-Electron probe: a plain <a href="https://..."> (no
  // target) used to be cancelled with only a console line, so clicking it did
  // nothing at all. window.open already went to the system browser.
  for (const name of ['will-navigate', 'will-redirect']) {
    const main = createMainHarness();
    let prevented = 0;
    const event = { preventDefault: () => prevented++ };
    main.wc.emit(name, event, 'app://gleam/index.html');
    assert.equal(prevented, 0);
    const outside = [
      'https://example.com/page',
      'http://example.com',
      'mailto:hi@example.com',
    ];
    outside.forEach((url, i) => {
      main.wc.emit(name, event, url);
      assert.equal(prevented, i + 1, `${name} must still cancel in-app load`);
    });
    assert.deepEqual(main.calls.shell, outside);
    for (const url of ['file:///C:/x', 'javascript:alert(1)', 'app://evil/']) {
      main.wc.emit(name, event, url);
    }
    assert.equal(prevented, outside.length + 3);
    assert.equal(main.calls.shell.length, outside.length);
  }
  const main = createMainHarness();
  let webviewPrevented = 0;
  main.wc.emit('will-attach-webview', {
    preventDefault: () => webviewPrevented++,
  });
  assert.equal(webviewPrevented, 1);
});

test('session permissions grant only app-frame audio and clipboard writes', async () => {
  const main = createMainHarness();
  // Packaged macOS waits for the system's microphone permission decision.
  const request = (permission, details) =>
    new Promise((resolve) =>
      main.permissionRequest(permission, resolve, details),
    );
  assert.equal(
    await request('media', {
      requestingUrl: APP_URL,
      mediaTypes: ['audio'],
    }),
    true,
  );
  assert.equal(
    await request('media', {
      requestingUrl: APP_URL,
      mediaTypes: ['audio', 'video'],
    }),
    false,
  );
  assert.equal(
    await request('clipboard-sanitized-write', {
      requestingUrl: 'https://evil.example/',
    }),
    false,
  );
  assert.equal(
    main.permissionCheck('clipboard-sanitized-write', 'app://gleam'),
    true,
  );
  assert.equal(
    main.permissionCheck('clipboard-sanitized-write', 'https://evil.example'),
    false,
  );
  let downloadPrevented = 0;
  main.session.emit('will-download', {
    preventDefault: () => downloadPrevented++,
  });
  assert.equal(downloadPrevented, 1);
});

test('other guarded channels stay reachable and reject unknown actions', async () => {
  const main = createMainHarness();
  const info = main.invoke('desktop:info');
  assert.equal(info.appVersion, '0.0.39');
  assert.equal(info.sidecarVersion, '0.0.39');
  assert.deepEqual(main.invoke('desktop:globalShortcut', 'get'), {
    ok: true,
    accelerator: '',
  });
  assert.throws(() => main.invoke('desktop:edit', 'evil'), /bad edit action/);
  assert.throws(() => main.invoke('desktop:view', 'evil'), /bad view action/);
  assert.throws(
    () => main.invoke('desktop:window', 'evil'),
    /bad window action/,
  );
  assert.deepEqual(await main.invoke('desktop:showOpenDialog', {}), [
    'C:/tmp/a.txt',
  ]);
});

test('computer-use actions execute through the token-gated runtime API', async () => {
  const main = createMainHarness();
  const cases = [
    ['computer-use:screenshot', undefined, { action: 'screenshot' }],
    ['computer-use:click', { x: 10, y: 20 }, { action: 'click', x: 10, y: 20 }],
    [
      'computer-use:type',
      { text: 'hello' },
      { action: 'type_text', text: 'hello' },
    ],
    [
      'computer-use:open_app',
      { app_name: 'notepad' },
      { action: 'open_app', app_name: 'notepad' },
    ],
  ];
  for (const [channel, args, expected] of cases) {
    const result = await main.invoke(channel, args);
    assert.equal(result.success, true, channel);
    assert.equal(result.executed, true, channel);
    const request = main.calls.fetch.at(-1);
    assert.equal(request.url, 'http://127.0.0.1:4321/api/tools/call');
    assert.equal(request.init.method, 'POST');
    assert.equal(request.init.headers['X-Gleam-Token'], 'secret-token');
    const body = JSON.parse(request.init.body);
    assert.equal(body.name, 'computer_use');
    assert.deepEqual(body.args, expected);
    assert.equal(typeof body.request_id, 'string');
  }
});

test('computer-use health comes from the runtime without executing an action', async () => {
  const main = createMainHarness();
  assert.deepEqual(await main.invoke('computer-use:health'), {
    available: true,
    mode: 'powershell',
    mock: false,
  });
  assert.equal(main.calls.fetch.length, 1);
  assert.equal(main.calls.fetch[0].url, 'http://127.0.0.1:4321/api/tools');
});

test('computer-use is unavailable when the runtime is stopped', async () => {
  const main = createMainHarness({ upstream: null });
  const health = await main.invoke('computer-use:health');
  assert.equal(health.available, false);
  assert.equal(health.mode, 'unavailable');
  assert.equal(health.mock, false);
  assert.match(health.reason, /backend is not running/);
  for (const [channel, args] of [
    ['computer-use:screenshot', undefined],
    ['computer-use:click', { x: 1, y: 2 }],
    ['computer-use:type', { text: 'hello' }],
    ['computer-use:open_app', { app_name: 'notepad' }],
  ]) {
    const result = await main.invoke(channel, args);
    assert.equal(result.success, false, channel);
    assert.equal(result.unavailable, true, channel);
  }
  assert.equal(main.calls.fetch.length, 0);
});

test('computer-use never reports deferred mock actions as success', async () => {
  const main = createMainHarness({
    fetchImpl: async () =>
      jsonResponse({
        name: 'computer_use',
        output: { action: 'click', mode: 'mock', executed: false },
      }),
  });
  const result = await main.invoke('computer-use:click', { x: 1, y: 2 });
  assert.equal(result.success, false);
  assert.equal(result.unavailable, true);
});

test('computer-use invalid arguments never reach the runtime', async () => {
  const main = createMainHarness();
  const bad = [
    ['computer-use:click', { x: Number.NaN, y: 2 }, /non-negative integers/],
    ['computer-use:click', { x: 1.5, y: 2 }, /non-negative integers/],
    ['computer-use:type', { text: 42 }, /non-empty string/],
    ['computer-use:open_app', { app_name: '  ' }, /non-empty string/],
  ];
  for (const [channel, args, pattern] of bad) {
    const result = await main.invoke(channel, args);
    assert.equal(result.success, false, channel);
    assert.match(result.error, pattern);
  }
  assert.equal(main.calls.fetch.length, 0);
});

test('every computer-use channel rejects non-app frames before execution', async () => {
  const main = createMainHarness();
  const foreign = {
    senderFrame: { parent: null, url: 'https://evil.example/' },
    sender: main.wc,
  };
  for (const channel of IPC_CONTRACT.filter((entry) =>
    entry.channel.startsWith('computer-use:'),
  ).map((entry) => entry.channel)) {
    await assert.rejects(async () => {
      await main.invokeFrom(channel, foreign, { x: 1, y: 2, text: 'x' });
    }, /forbidden/);
  }
  assert.equal(main.calls.fetch.length, 0);
});

test('computer-use is wired into the main entry and preload bridge', () => {
  assert.match(readMain('index.ts'), /installComputerUse\(guardAppFrame/);
  const preload = fs.readFileSync(PRELOAD, 'utf8');
  assert.match(preload, /computerUse:/);
  assert.doesNotMatch(preload, /require\(['"]\.\.\/computer_use/);
});
