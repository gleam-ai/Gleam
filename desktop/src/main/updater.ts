import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import {
  autoUpdater,
  type ProgressInfo,
  type UpdateDownloadedEvent,
  type UpdateInfo,
} from 'electron-updater';
import { spawn } from 'node:child_process';
import { APP_HOST, APP_SCHEME } from './protocol';

export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'available'; version: string }
  | { kind: 'downloading'; version: string; percent: number }
  | { kind: 'downloaded'; version: string }
  | { kind: 'not-available' }
  | { kind: 'error'; version: string; message: string };

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const log = (message?: unknown) => console.log('[update]', message);

// electron-updater's HttpError serialises the whole request into message: URL
// plus response headers. The dialog only needs the status and the engine's own
// explanation, so pull those out and drop the rest.
function updateErrorText(err: unknown): string {
  const e = err as {
    statusCode?: number;
    statusText?: string;
    description?: unknown;
    message?: string;
  };
  const status =
    e.statusCode && e.statusCode >= 400
      ? `${e.statusCode}${e.statusText ? ` ${e.statusText}` : ''}`
      : '';
  let body = '';
  if (typeof e.description === 'string') {
    const raw = e.description.trim();
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      body = typeof parsed.error === 'string' ? parsed.error : raw;
    } catch {
      // Non-JSON bodies are usually an HTML error page; showing it helps nobody.
      body = raw.startsWith('<') ? '' : raw;
    }
  }
  if (status || body) return [status, body].filter(Boolean).join(' · ');
  return String(e.message ?? err)
    .split('\n')[0]
    .trim()
    .slice(0, 200);
}

let latest: UpdateStatus = { kind: 'idle' };
let version = '';
let staged: string | null = null;

function fromAppFrame(e: IpcMainInvokeEvent): boolean {
  const frame = e.senderFrame;
  if (!frame || frame.parent !== null) return false;
  try {
    const u = new URL(frame.url);
    return u.protocol === `${APP_SCHEME}:` && u.host === APP_HOST;
  } catch {
    return false;
  }
}

export interface UpdaterHost {
  allowClose: () => void;
  // Stops the sidecar before the installer overwrites files on disk. Resolves
  // false when the backend is still running, in which case installing would
  // overwrite an open binary.
  quitForUpdate: () => Promise<boolean>;
  // Starts the backend again when the installer could not be launched.
  resumeAfterFailedUpdate: () => Promise<void>;
  // The local engine, which proxies the release feed around github.com.
  upstream: () => { addr: string; token: string } | null;
}

export function installUpdater(
  host: UpdaterHost,
  platform = process.platform,
): void {
  // The ad-hoc Mac DMG has no signed update feed. Keep IPC available.
  const supported =
    app.isPackaged &&
    (platform === 'win32' || (platform === 'linux' && !!process.env.APPIMAGE));
  if (!supported)
    log('this build cannot replace itself in place: checks stay off');

  const push = (status: UpdateStatus) => {
    if (status.kind === 'downloaded') staged = status.version;
    else if (staged && status.kind === 'available') {
      // Re-checking the same release must not demote a staged installer back
      // to "available": the file is on disk and restart would be refused.
      if (status.version === staged) return;
      staged = null;
    } else if (
      staged &&
      (status.kind === 'checking' ||
        status.kind === 'not-available' ||
        status.kind === 'error')
    ) {
      return;
    }
    latest = status;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed())
        win.webContents.send('desktop:update-status', status);
    }
  };

  const check = async () => {
    if (!configureFeed()) {
      push({ kind: 'error', version, message: '本机服务还没就绪，请稍后再试' });
      return;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      log(`check failed: ${String(err)}`);
    }
  };

  ipcMain.handle('desktop:update:check', (e) => {
    if (!fromAppFrame(e)) throw new Error('forbidden');
    if (!supported) return { ok: false };
    void check();
    return { ok: true };
  });
  ipcMain.handle('desktop:update:status', (e) => {
    if (!fromAppFrame(e)) throw new Error('forbidden');
    return latest;
  });
  ipcMain.handle('desktop:update:download', async (e) => {
    if (!fromAppFrame(e)) throw new Error('forbidden');
    if (!supported || latest.kind !== 'available') return { ok: false };
    const attemptedVersion = latest.version;
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      log(`download failed: ${String(err)}`);
      push({ kind: 'available', version: attemptedVersion });
      return { ok: false, error: updateErrorText(err) };
    }
  });
  let restarting = false;
  ipcMain.handle('desktop:update:restart', async (e) => {
    if (!fromAppFrame(e)) throw new Error('forbidden');
    if (!supported || latest.kind !== 'downloaded') return { ok: false };

    const installerPath = (autoUpdater as any).installerPath;
    if (!installerPath) {
      log('update downloaded but installer path not available');
      return { ok: false };
    }
    if (restarting) return { ok: false, error: 'restart already in progress' };
    restarting = true;
    try {
      // Stop the sidecar before launching: the installer overwrites
      // resources/bin/gleam.exe, and an open handle leaves a corrupted file.
      if (!(await host.quitForUpdate())) {
        log('sidecar did not stop; refusing to start the installer');
        return { ok: false, error: 'backend still running' };
      }
      if (platform === 'win32') {
        // Keep our own spawn instead of quitAndInstall() (its elevate.exe path
        // corrupted the sidecar on NSIS builds), but pass --updated so NSIS
        // treats this as an in-place update rather than a fresh install.
        let child: ReturnType<typeof spawn>;
        try {
          child = spawn(installerPath, ['--updated'], {
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          });
        } catch (err) {
          log(`installer spawn failed: ${String(err)}`);
          await host.resumeAfterFailedUpdate();
          return { ok: false, error: 'failed to start installer' };
        }
        child.on('error', (err) =>
          log(`installer spawn failed: ${String(err)}`),
        );
        if (!child.pid) {
          log('failed to start installer');
          // The sidecar is already down; leaving it down turns a failed update
          // into a dead app with a working window.
          await host.resumeAfterFailedUpdate();
          return { ok: false, error: 'failed to start installer' };
        }
        child.unref();
        log(`installer launched: ${installerPath}`);
        app.quit();
        return { ok: true };
      }
      host.allowClose();
      autoUpdater.quitAndInstall(false, true);
      return { ok: true };
    } finally {
      restarting = false;
    }
  });

  app.on('browser-window-created', (_e, win) => {
    win.webContents.on('did-finish-load', () => {
      if (!win.isDestroyed())
        win.webContents.send('desktop:update-status', latest);
    });
  });

  if (!supported) return;

  // The feed lives behind the local engine, which reads the release through
  // api.github.com. electron-updater's GitHub provider would hit github.com,
  // and that host is reset on some networks while the API stays reachable.
  let feed = '';
  const configureFeed = (): boolean => {
    const up = host.upstream();
    if (!up) return false;
    const next = `${up.addr}\n${up.token}`;
    if (next !== feed) {
      feed = next;
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: `http://${up.addr}/api/update/desktop`,
      });
      autoUpdater.requestHeaders = { 'X-Gleam-Token': up.token };
      log(`feed: local engine (${up.addr})`);
    }
    return true;
  };

  autoUpdater.logger = { info: log, warn: log, error: log };
  // Only download after the user clicks update: silently pulling 265 MB at
  // startup wastes bandwidth and disk.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false; // User must explicitly click restart
  // The feed has no per-version blockmaps, so a differential download would
  // diff against the wrong one; always fetch the full installer.
  autoUpdater.disableDifferentialDownload = true;

  autoUpdater.on('checking-for-update', () => push({ kind: 'checking' }));
  autoUpdater.on('update-available', (info: UpdateInfo) => {
    version = info.version;
    push({ kind: 'available', version });
  });
  autoUpdater.on('download-progress', (p: ProgressInfo) => {
    push({ kind: 'downloading', version, percent: Math.round(p.percent) });
  });
  autoUpdater.on('update-downloaded', (info: UpdateDownloadedEvent) => {
    version = info.version;
    push({ kind: 'downloaded', version });
  });
  autoUpdater.on('update-not-available', () => {
    version = '';
    push({ kind: 'not-available' });
  });
  autoUpdater.on('error', (err: Error) =>
    push({ kind: 'error', version, message: updateErrorText(err) }),
  );

  void check();
  const timer = setInterval(() => void check(), CHECK_EVERY_MS);
  timer.unref();
  app.on('before-quit', () => clearInterval(timer));
}
