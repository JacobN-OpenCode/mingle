// Runs the installed Signal's untouched app.asar inside our own Electron.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { findAsar } = require('./signal.cjs');
const { patches, applyPatches } = require('./patches.cjs');
const { openSettings } = require('./settings.cjs');
const { openThemes, themeToCss } = require('./themes.cjs');
const brand = require('./brand.cjs');
const { installSettingsWindow } = require('./settingsWindow.cjs');

// Set by `npm run check` to a throwaway profile, so checks never touch a linked account.
const checking = process.env.MINGLE_CHECK;

function fail(error) {
  console.error('[mingle] FATAL', error);
  if (!checking) dialog.showErrorBox('Mingle could not start', String(error?.message ?? error));
  app.exit(1);
}

function start() {
  // Unpackaged Electron would make Signal use its staging servers.
  if (!app.isPackaged) throw new Error('Start Mingle with: npm start');

  const asar = findAsar();
  const { version: signalVersion } = JSON.parse(fs.readFileSync(path.join(asar, 'package.json'), 'utf8'));
  const profile = checking || path.join(app.getPath('appData'), 'mingle');
  fs.mkdirSync(profile, { recursive: true });
  app.setName('mingle');
  app.setPath('userData', profile);
  app.setAppPath(asar);
  app.setVersion(signalVersion);
  console.log(`[mingle] Signal ${signalVersion}, Electron ${process.versions.electron}, profile ${profile}`);

  // Leave sgnl:// links and login startup with the official app.
  app.setAsDefaultProtocolClient = () => false;
  app.setLoginItemSettings = () => {};

  const settings = openSettings(path.join(profile, 'mingle.json'));
  const themes = openThemes(path.join(profile, 'mingle-themes'));
  if (checking) settings.update({ theme: 'midnight', customCss: 'body { --mingle-check: ok; }' });

  // Two launches in a row that never got going turn on safe mode.
  const { failedBoots } = settings.get();
  const safeMode = process.argv.includes('--safe-mode') || failedBoots >= 2;
  if (safeMode) console.log('[mingle] safe mode');

  const patchResults = [];
  const addResults = (results) => {
    for (const result of results) {
      const index = patchResults.findIndex(({ id }) => id === result.id);
      patchResults.splice(index < 0 ? patchResults.length : index, 1, result);
      if (!result.ok) console.error(`[mingle] patch "${result.id}" is off (${result.off})`);
    }
  };
  // Used by the patched code.
  globalThis.mingle = {
    appId: brand.APP_ID,
    icon: brand.appIcon(),
    tray: brand.trayIcon,
    text: brand.brandText,
    files: (handler) => brand.brandFiles(asar, handler),
    preload: path.join(__dirname, 'page/preload.cjs'),
  };
  if (!checking && !safeMode) brand.registerWithWindows();
  ipcMain.on('mingle:page', (event) => (event.returnValue = { asar, safeMode }));
  ipcMain.on('mingle:page-patches', (_event, results) => addResults(results));

  const compile = Module.prototype._compile;
  Module.prototype._compile = function (source, filename, ...rest) {
    const file = path.relative(asar, filename).replaceAll('\\', '/');
    const patched = applyPatches(file, source, { safeMode });
    addResults(patched.results);
    return compile.call(this, patched.source, filename, ...rest);
  };

  let page;
  let cssKey;
  let queue = Promise.resolve();
  const applyCss = () =>
    (queue = queue.then(async () => {
      if (!page || page.isDestroyed()) return;
      const { theme, customCss } = settings.get();
      const found = themes.find(theme);
      const css = safeMode ? '' : [found ? themeToCss(found) : '', customCss].join('\n').trim();
      const old = cssKey;
      cssKey = css ? await page.insertCSS(css) : undefined;
      if (old) await page.removeInsertedCSS(old);
    }).catch((error) => console.error('[mingle] could not apply CSS', error)));

  // Before linking, and in safe mode, Signal has no settings page to add to.
  const openPage = async () => {
    if (!page || page.isDestroyed() || !patchResults.some(({ id, ok }) => id === 'settings-page' && ok)) return false;
    const opened = await inSignal(
      page,
      `window.reduxStore?.getState().app.appView === 'Inbox' && (window.reduxActions.nav.changeLocation({ tab: 'Settings', details: { page: 'Mingle' } }), true)`
    ).catch(() => false);
    if (opened) BrowserWindow.fromWebContents(page)?.show();
    return opened;
  };
  const settingsWindow = installSettingsWindow({
    getPage: () => page,
    openPage,
    getState: () => {
      const { theme, customCss } = settings.get();
      const list = themes.list().map(({ id, name, mode, builtIn }) => ({ id, name, mode, builtIn }));
      return { theme, customCss, themes: list, safeMode, signalVersion, patches: patchResults };
    },
    handlers: {
      setTheme(id) {
        settings.update({ theme: themes.find(id) ? id : 'none' });
        return applyCss();
      },
      setCss(css) {
        settings.update({ customCss: String(css) });
        return applyCss();
      },
      importTheme(text) {
        settings.update({ theme: themes.add(String(text)) });
        return applyCss();
      },
      removeTheme(id) {
        themes.remove(id);
        if (settings.get().theme === id) settings.update({ theme: 'none' });
        return applyCss();
      },
    },
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.on('before-input-event', (event, { type, code, alt, control, meta }) => {
      if (contents !== page || type !== 'keyDown' || code !== 'Comma' || !alt || !(process.platform === 'darwin' ? meta : control)) return;
      event.preventDefault();
      settingsWindow.open();
    });
    contents.on('dom-ready', async () => {
      const { protocol, pathname } = new URL(contents.getURL());
      const name = path.basename(pathname);
      if (protocol !== 'file:') return;
      if (!safeMode && ['background.html', 'loading.html', 'about.html'].includes(name)) contents.insertCSS(brand.CSS).catch(() => {});
      if (!safeMode && name === 'about.html') contents.executeJavaScript(brand.aboutScript(signalVersion)).catch((error) => console.error('[mingle] could not update the About window', error));
      if (name !== 'background.html') return;
      page = contents;
      cssKey = undefined;
      await applyCss();
      if (!(await waitForSignal(contents))) return;
      settings.update({ failedBoots: 0 });
      console.log('[mingle] ready');
      // Safe mode has no Mingle page, so show the window that explains it.
      if (safeMode && !checking) settingsWindow.openWindow();
      if (checking) await require('./check.cjs').run({ contents, settingsWindow });
    });
  });
  // Quitting early is not a failed launch.
  app.on('before-quit', () => settings.update({ failedBoots: 0 }));

  settings.update({ failedBoots: failedBoots + 1 });
  require(path.join(asar, 'bundles/main.js'));
  const missing = patches.find(({ id, required }) => required && !patchResults.some((result) => result.id === id));
  if (missing) throw new Error(`Signal loaded without the required patch "${missing.id}"`);
}

// 999 is the isolated world Electron runs preloads in.
const inSignal = (contents, code) => contents.executeJavaScriptInIsolatedWorld(999, [{ code }]);

async function waitForSignal(contents) {
  for (let tries = 0; tries < 60 && !contents.isDestroyed(); tries++) {
    const ready = await inSignal(contents, `typeof window.reduxStore?.getState === 'function' && document.body.innerText.length > 40`).catch(() => false);
    if (ready) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  console.error('[mingle] Signal did not finish loading');
  if (checking) app.exit(1);
  return false;
}

process.on('unhandledRejection', (error) => checking && fail(error));
try {
  start();
} catch (error) {
  fail(error);
}
