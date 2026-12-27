const path = require('node:path');
const { BrowserWindow, Menu, MenuItem, ipcMain } = require('electron');

function installSettingsWindow({ getState, handlers }) {
  let window;

  // Signal's windows share this process, so only answer the settings window itself.
  const handle = (channel, run) =>
    ipcMain.handle(`mingle:${channel}`, async (event, arg) => {
      if (!window || event.senderFrame !== window.webContents.mainFrame) throw new Error('Not allowed');
      await run?.(arg);
      return getState();
    });
  handle('state');
  for (const [channel, run] of Object.entries(handlers)) handle(channel, run);

  const open = () => {
    if (window) return window.focus();
    window = new BrowserWindow({
      width: 640,
      height: 720,
      title: 'Mingle settings',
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
        submenu: [{ label: 'Settings…', accelerator: 'CmdOrCtrl+Alt+M', click: open }],
      })
    );
    setMenu(menu);
  };
  return { open, contents: () => window?.webContents };
}

module.exports = { installSettingsWindow };
