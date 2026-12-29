// GazeAssist Screen Link: shares this computer's screen to your own approved phone, view only.
const { app, BrowserWindow, Tray, Menu, session, desktopCapturer, ipcMain, nativeImage } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null, tray = null, indicator = null, sharing = false, quitting = false;
const SHARER_URL = 'file://' + path.join(__dirname, 'sharer.html');
// GA_BROKER=host:port points at a private PeerJS broker (used by the tests); normal runs use the public one.
const LOAD_URL = SHARER_URL + (process.env.GA_BROKER ? '?ph=' + process.env.GA_BROKER.split(':')[0] + '&pp=' + process.env.GA_BROKER.split(':')[1] + '&pa=/&ps=0' : '');

function createWindow(show) {
  win = new BrowserWindow({
    width: 420, height: 640, show, title: 'GazeAssist Screen Link', backgroundColor: '#0f1115', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setContentProtection(true); // Hides the main control window from other screen-sharing apps
  win.loadURL(LOAD_URL);
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });   // keep listening from the tray
}

function createIndicator() {
  indicator = new BrowserWindow({
    width: 300, height: 38, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  indicator.setAlwaysOnTop(true, 'screen-saver');
  indicator.setContentProtection(true); // Hides the floating indicator bar from other screen-sharing apps
  indicator.loadFile(path.join(__dirname, 'indicator.html'));
}

function setSharing(on) {
  if (process.env.GA_DEBUG) console.log('setSharing', on);
  sharing = on;
  if (tray) { tray.setToolTip(on ? 'Sharing your screen to your phone' : 'GazeAssist Screen Link (not sharing)'); tray.setContextMenu(buildMenu()); }
  if (indicator) {
    if (on) { const { width } = require('electron').screen.getPrimaryDisplay().workAreaSize; indicator.setPosition(Math.round((width - 300) / 2), 8); indicator.showInactive(); }
    else indicator.hide();
    if (process.env.GA_DEBUG) console.log('indicator visible:', indicator.isVisible());
  }
}

function buildMenu() {
  return Menu.buildFromTemplate([
    { label: sharing ? 'Sharing to phone (click to stop)' : 'Not sharing', enabled: sharing, click: () => win && win.webContents.send('stop') },
    { label: 'Open window', click: () => { win.show(); win.focus(); } },
    { label: 'Start at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--hidden'] }) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  const isOurs = (wc, details) => String((details && details.requestingUrl) || wc.getURL()).split('?')[0] === SHARER_URL;
  // Deny everything (camera, mic, notifications...) except video-only capture requested by our own window.
  ses.setPermissionRequestHandler((wc, permission, cb, details) =>
    cb(permission === 'media' && isOurs(wc, details) && (details.mediaTypes || []).every(t => t === 'video')));
  ses.setPermissionCheckHandler((wc, permission, origin, details) => permission === 'media' && isOurs(wc, details));

  // The window asks for the id of the primary screen. Only our own window may ask.
  ipcMain.handle('screen-source', async e => {
    if (!win || e.sender !== win.webContents) throw new Error('not allowed');
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    if (!sources.length) throw new Error('no screen found');
    return sources[0].id;
  });

  createWindow(!process.argv.includes('--hidden'));
  createIndicator();
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon); tray.setToolTip('GazeAssist Screen Link (not sharing)'); tray.setContextMenu(buildMenu());
  tray.on('click', () => { win.show(); win.focus(); });

  ipcMain.on('sharing', (e, on) => { if (e.sender === win.webContents) setSharing(!!on); });
  ipcMain.on('stop-request', () => win && win.webContents.send('stop'));
});

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* stay in tray */ });
