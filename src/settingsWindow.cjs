const path = require('node:path');
const { BrowserWindow, Menu, MenuItem, ipcMain, nativeTheme } = require('electron');
const { appIcon } = require('./brand.cjs');

function installSettingsWindow({ getState, handlers, getPage, openPage }) {
  let window;

  // Signal's other windows share this process, so only answer its main window and ours.
  const allowed = (event) => [window?.webContents, getPage()].some((contents) => contents && !contents.isDestroyed() && event.senderFrame === contents.mainFrame);
  const handle = (channel, run) =>
    ipcMain.handle(`mingle:${channel}`, async (event, arg) => {
      if (!allowed(event)) throw new Error('Not allowed');
      await run?.(arg);
      return getState();
    });
  handle('state');
  for (const [channel, run] of Object.entries(handlers)) handle(channel, run);

  const openWindow = () => {
    if (window) return window.focus();
    window = new BrowserWindow({
      width: 640,
      height: 720,
      title: 'Mingle settings',
      icon: appIcon(),
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1b' : '#f6f6f6',
      autoHideMenuBar: true,
      webPreferences: {
        // Signal's own session only serves files from Signal's folder.
        partition: 'mingle-settings',
        preload: path.join(__dirname, 'ui/preload.cjs'),
        sandbox: true,
        contextIsolation: true,
      },
    });
    window.on('closed', () => (window = undefined));
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    return window.loadFile(path.join(__dirname, 'ui/settings.html'));
  };

  const setMenu = Menu.setApplicationMenu.bind(Menu);
  Menu.setApplicationMenu = (menu) => {
    menu?.append(
      new MenuItem({
        label: 'Mingle',
        submenu: [{ label: 'Settings…', accelerator: 'CmdOrCtrl+Alt+M', click: async () => (await openPage()) || openWindow() }],
      })
    );
    setMenu(menu);
  };
  return { openWindow, openPage, contents: () => window?.webContents };
}

module.exports = { installSettingsWindow };
