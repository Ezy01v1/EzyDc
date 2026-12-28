import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow, desktopCapturer, ipcMain, type IpcMainInvokeEvent, type IpcMainEvent, Menu, Notification, screen, session, shell, Tray } from 'electron';
import { autoUpdater } from 'electron-updater';
import { virtualKey } from './ptt';
import { isAllowedPermission, isAppUrl, isExternalUrl } from './security';

/** Dirección de la web publicada; la fija build.mjs al compilar. */
declare const __APP_URL__: string;
const APP_ORIGIN = new URL(__APP_URL__).origin;
const HOME = `${APP_ORIGIN}/channels`;
const file = (name: string) => join(__dirname, name);

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let ptt: ChildProcessWithoutNullStreams | null = null;
let pttKey: number | undefined;

function stopPtt() {
  const process = ptt;
  ptt = null;
  pttKey = undefined;
  process?.kill();
  if (win && !win.webContents.isDestroyed()) win.webContents.send('ptt:held', false);
}

function startPtt(key: number): boolean {
  if (key === pttKey && ptt) return true;
  stopPtt();
  const executable = app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'ptt-monitor.exe')
    : file('ptt-monitor.exe');
  if (process.platform !== 'win32' || !existsSync(executable)) return false;
  const monitor = spawn(executable, [String(key)], { windowsHide: true });
  ptt = monitor;
  pttKey = key;
  monitor.stdin.on('error', () => { if (ptt === monitor) stopPtt(); });
  monitor.stderr.resume();
  let buffer = '';
  monitor.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    if (ptt !== monitor) return;
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (win && !win.isFocused() && !win.webContents.isDestroyed()) win.webContents.send('ptt:held', line.trim() === '1');
    }
  });
  monitor.once('error', () => { if (ptt === monitor) stopPtt(); });
  monitor.once('exit', () => { if (ptt === monitor) stopPtt(); });
  return true;
}
/**
 * Sonido del ordenador SIN el de la propia llamada (si no, los demás se oirían con eco).
 * Electron solo documenta `loopback`, pero entrega este nombre a Chromium tal cual; exige Windows 10 2004.
 */
const SYSTEM_AUDIO = (Number(release().split('.')[2]) >= 19041 ? 'loopbackWithoutChrome' : 'loopback') as 'loopback';
/** Lo elegido en la ventana «Compartir pantalla»; vale para una sola petición. */
let choice: { id: string; audio: boolean; until: number } | null = null;

// ── Tamaño y posición de la ventana ──
interface Saved { x?: number; y?: number; width: number; height: number; maximized?: boolean; trayHint?: boolean }
const statePath = () => join(app.getPath('userData'), 'window.json');
let saved: Saved = { width: 1280, height: 800 };
function loadState(): void {
  try {
    const s = JSON.parse(readFileSync(statePath(), 'utf8')) as Saved;
    if (!(s.width >= 400 && s.height >= 400)) return;
    // Si el monitor donde estaba ya no existe, se centra.
    const visible = s.x !== undefined && s.y !== undefined && screen.getAllDisplays().some(({ workArea: a }) => s.x! < a.x + a.width - 80 && s.x! + s.width > a.x + 80 && s.y! >= a.y - 10 && s.y! < a.y + a.height - 40);
    saved = visible ? s : { width: s.width, height: s.height, maximized: s.maximized, trayHint: s.trayHint };
  } catch {
    /* primera vez */
  }
}
function saveState(): void {
  if (win && !win.isDestroyed()) saved = { ...saved, ...win.getNormalBounds(), maximized: win.isMaximized() };
  try {
    writeFileSync(statePath(), JSON.stringify(saved));
  } catch {
    /* sin permiso de escritura: no es grave */
  }
}

function show(): void {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function openExternal(url: string): void {
  if (isExternalUrl(url)) void shell.openExternal(url);
}

function createWindow(): void {
  win = new BrowserWindow({
    ...saved,
    minWidth: 400,
    minHeight: 500,
    show: false,
    title: 'ezyDC',
    icon: file('icon.png'),
    backgroundColor: '#0f1113',
    webPreferences: {
      preload: file('preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      // Oculta junto al reloj, la llamada y los avisos deben seguir igual.
      backgroundThrottling: false,
    },
  });
  if (saved.maximized) win.maximize();
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => win?.show());

  const { webContents } = win;
  webContents.setWindowOpenHandler(({ url, frameName }) => {
    // Ventana mini de la llamada: vacía, la rellena la propia web y queda siempre a la vista.
    if (url === 'about:blank' && (frameName === 'ezydc-mini' || frameName === 'ezydc-mini-auto') && isAppUrl(webContents.getURL(), APP_ORIGIN)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { width: 380, height: 290, minWidth: 260, minHeight: 200, show: frameName === 'ezydc-mini', alwaysOnTop: true, autoHideMenuBar: true, minimizable: false, maximizable: false, fullscreenable: false, icon: file('icon.png'), backgroundColor: '#0f1113', title: 'Llamada · ezyDC' },
      };
    }
    openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (e) => {
    if (isAppUrl(e.url, APP_ORIGIN)) return;
    e.preventDefault();
    openExternal(e.url);
  });
  webContents.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) void win?.loadFile(file('offline.html'), { query: { home: HOME } });
  });
  webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason !== 'clean-exit') void win?.loadURL(HOME);
  });

  // Cerrar la ventana no corta la llamada ni los avisos: se queda junto al reloj.
  win.on('close', (e) => {
    saveState();
    if (quitting) return;
    e.preventDefault();
    win?.hide();
    if (!saved.trayHint) {
      saved.trayHint = true;
      saveState();
      new Notification({ title: 'ezyDC sigue abierto', body: 'Lo tienes junto al reloj. Para cerrarlo del todo, haz clic derecho en su icono y elige Salir.', icon: file('icon.png') }).show();
    }
  });
  const hidden = (value: boolean) => () => { if (!webContents.isDestroyed()) webContents.send('window:hidden', value); };
  win.on('minimize', hidden(true));
  win.on('hide', hidden(true));
  win.on('restore', hidden(false));
  win.on('show', hidden(false));
  webContents.on('did-create-window', (child, { frameName }) => {
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', (e) => e.preventDefault());
    if (frameName === 'ezydc-mini-auto') child.showInactive();
  });
  win.on('focus', () => { if (!webContents.isDestroyed()) webContents.send('ptt:held', false); });
  win.on('closed', () => { win = null; stopPtt(); });
  webContents.on('did-start-navigation', (_event, _url, inPlace, isMainFrame) => {
    if (isMainFrame && !inPlace) stopPtt();
  });
  webContents.on('render-process-gone', stopPtt);
  void win.loadURL(HOME).catch(() => {}); // did-fail-load ya muestra la página sin conexión
}

function createTray(): void {
  tray = new Tray(file('tray.png'));
  tray.setToolTip('ezyDC');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir ezyDC', click: show },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
  ]));
  tray.on('click', show);
}

// ── Puente con la web: solo responde a la página de ezyDC ──
const trusted = (e: IpcMainInvokeEvent | IpcMainEvent) => e.senderFrame !== null && e.senderFrame === win?.webContents.mainFrame && e.senderFrame.origin === APP_ORIGIN;

function registerBridge(): void {
  ipcMain.handle('ptt:set', (e, code: unknown) => {
    if (!trusted(e)) return false;
    if (code === null) { stopPtt(); return true; }
    const key = virtualKey(code);
    return key !== undefined && startPtt(key);
  });
  ipcMain.handle('screen:list', async (e) => {
    if (!trusted(e)) return [];
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
    const screens = sources.filter((s) => s.id.startsWith('screen:')).length;
    let n = 0;
    return sources
      .filter((s) => !s.thumbnail.isEmpty())
      .map((s) => {
        const isScreen = s.id.startsWith('screen:');
        return { id: s.id, kind: isScreen ? 'screen' : 'window', name: isScreen ? (screens > 1 ? `Pantalla ${++n}` : 'Toda la pantalla') : s.name, thumbnail: s.thumbnail.toDataURL() };
      });
  });
  ipcMain.handle('screen:choose', (e, id: unknown, audio: unknown) => {
    if (trusted(e) && typeof id === 'string') choice = { id, audio: audio === true, until: Date.now() + 10_000 };
  });
  ipcMain.on('window:focus', (e) => { if (trusted(e)) show(); });
}

function secureSession(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, done, details) => done(isAllowedPermission(permission, details.requestingUrl, APP_ORIGIN)));
  ses.setPermissionCheckHandler((_wc, permission, origin) => isAllowedPermission(permission, origin, APP_ORIGIN));
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const picked = choice;
    choice = null;
    // Sin elección previa no se comparte nada.
    const deny = () => { try { callback({}); } catch { /* Electron lanza al rechazar */ } };
    if (!picked || picked.until < Date.now() || !isAppUrl(request.securityOrigin, APP_ORIGIN)) return deny();
    desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } }).then((sources) => {
      const video = sources.find((s) => s.id === picked.id);
      if (!video) return deny();
      callback({ video, ...(request.audioRequested && picked.audio ? { audio: SYSTEM_AUDIO } : {}) });
    }, deny);
  });
}

/** Los cambios de la app llegan con la web; esto solo renueva el propio programa. */
function watchUpdates(): void {
  if (!app.isPackaged) return;
  const check = () => void autoUpdater.checkForUpdatesAndNotify({ title: 'Hay una versión nueva de ezyDC', body: 'Se instalará cuando cierres el programa.' }).catch(() => {});
  check();
  setInterval(check, 6 * 3600_000);
}

app.setAppUserModelId('app.ezydc.desktop');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; stopPtt(); });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    // Oculto, pero sus atajos (recargar y tamaño del texto) siguen funcionando.
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'Ver', submenu: [{ role: 'reload', label: 'Recargar' }, { role: 'resetZoom', label: 'Tamaño normal' }, { role: 'zoomIn', label: 'Ampliar' }, { role: 'zoomOut', label: 'Reducir' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])] },
    ]));
    loadState();
    secureSession();
    registerBridge();
    createTray();
    createWindow();
    watchUpdates();
  });
}
