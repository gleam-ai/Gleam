'use strict';

const { app, BrowserWindow, dialog, ipcMain, session } = require('electron');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { checkLocal } = require('./local.cjs');

const title = 'Gleam Finance Pilot';
const previous = join(app.getPath('appData'), 'Gleam Finance Preview');
if (!app.commandLine.hasSwitch('user-data-dir') && existsSync(previous))
  app.setPath('userData', previous);
for (const key of [
  'disable-background-networking',
  'disable-component-update',
  'disable-sync',
  'no-proxy-server',
  'disable-breakpad',
])
  app.commandLine.appendSwitch(key);
let proc,
  win,
  quitting = false,
  diagnosing = false;
function stop() {
  quitting = true;
  if (proc && proc.exitCode === null && !proc.killed) proc.stdin.end();
}
function fail() {
  if (quitting) return;
  stop();
  dialog.showErrorBox(
    title,
    '本机对账服务已停止。请重新打开并使用已保存的 JSON 和原件恢复。 / Restart and restore from saved files.',
  );
  app.quit();
}

async function diagnose() {
  const zh = app.getLocale().startsWith('zh');
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title,
    defaultId: 2,
    cancelId: 2,
    message: zh ? '选择要检测的本机模型服务' : 'Choose a local model service',
    detail: zh
      ? '只查询所选本机端口的模型清单。不会发送文件、密钥或对话。不会启用模型。'
      : 'Read the model list on loopback only. No files, credentials or prompts. This does not enable a model.',
    buttons: ['Ollama · 11434', 'LM Studio · 1234', zh ? '取消' : 'Cancel'],
  });
  if (response === 2 || quitting) return;
  const count = await checkLocal(response);
  if (quitting) return;
  await dialog.showMessageBox(win, {
    title,
    type: count === null ? 'warning' : 'info',
    message:
      count === null
        ? zh
          ? '无法读取模型清单。请检查本机服务、端口和访问限制。'
          : 'Could not read the model list. Check the service, port and access settings.'
        : zh
          ? '本机服务返回的模型数为 ' + count
          : 'Models listed locally · ' + count,
    detail: zh
      ? '对账仍在无模型模式下运行。'
      : 'Reconciliation remains model-free.',
  });
}

function openDesk(base) {
  const isolated = session.fromPartition('finance-pilot', { cache: false });
  const entry = base + 'pilot';
  const assets = new Set(
    [
      'pilot',
      'review.css',
      'review.js',
      'pilot.js',
      'pilot.css',
      'demo-bank.csv',
      'demo-book.csv',
      'favicon.ico',
    ].map((p) => base + p),
  );
  isolated.setPermissionRequestHandler((_c, _p, done) => done(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.webRequest.onBeforeRequest((d, done) => {
    const ok =
      (d.method === 'GET' &&
        (assets.has(d.url) || d.url.startsWith('blob:' + base))) ||
      (d.method === 'POST' && d.url === base + 'api/finance/review');
    done({ cancel: !ok });
  });
  win = new BrowserWindow({
    width: 1440,
    height: 970,
    minWidth: 720,
    minHeight: 640,
    autoHideMenuBar: true,
    title,
    show: false,
    backgroundColor: '#f1f5f2',
    webPreferences: {
      session: isolated,
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });
  win.removeMenu();
  win.on('page-title-updated', (e) => e.preventDefault());
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('will-redirect', (e) => e.preventDefault());
  wc.on('render-process-gone', () => app.quit());
  ipcMain.on('finance:diagnose', async (event) => {
    if (
      quitting ||
      diagnosing ||
      event.sender !== wc ||
      event.senderFrame !== wc.mainFrame ||
      wc.getURL() !== entry
    )
      return;
    diagnosing = true;
    try {
      await diagnose();
    } finally {
      diagnosing = false;
    }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(entry).catch(fail);
}
app.once('before-quit', stop);
app.on('window-all-closed', () => app.quit());
app
  .whenReady()
  .then(() => {
    const binary = join(process.resourcesPath, 'bin', 'gleam.exe');
    proc = spawn(binary, ['finance-local', '--parent-stdin'], {
      windowsHide: true,
      cwd: process.resourcesPath,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
      },
    });
    proc.stdin.on('error', fail);
    proc.once('error', fail);
    proc.once('exit', fail);
    const timer = setTimeout(fail, 20000);
    createInterface({ input: proc.stdout }).once('line', (line) => {
      const match = line.match(/http:\/\/127\.0\.0\.1:\d{1,5}\//);
      if (!match || quitting) return fail();
      clearTimeout(timer);
      openDesk(match[0]);
    });
  })
  .catch(fail);
