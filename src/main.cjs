// Runs the installed Signal's untouched app.asar inside our own Electron.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const { pickSignal, saveCopy } = require('./signal.cjs');
const { patches, applyPatches } = require('./patches.cjs');
const { openSettings } = require('./settings.cjs');
const { openThemes, themeToCss } = require('./themes.cjs');
const brand = require('./brand.cjs');
const { toMingle, toSignal } = require('./links.cjs');
const { createUpdater, install } = require('./updates.cjs');
const { version: mingleVersion } = require('./package.json');
const { installSettingsWindow } = require('./settingsWindow.cjs');

// Set by `npm run check` to a throwaway profile, so checks never touch a linked account.
const checking = process.env.MINGLE_CHECK;

function fail(error) {
  console.error('[mingle] FATAL', error);
  if (checking) return app.exit(1);
  const { button, link } = error ?? {};
  app
    .whenReady()
    .then(() => dialog.showMessageBox({ type: 'error', title: 'Mingle', message: 'Mingle could not start', detail: String(error?.message ?? error), buttons: link ? [button, 'Close'] : ['Close'], cancelId: link ? 1 : 0, noLink: true }))
    .then(({ response }) => link && response === 0 && shell.openExternal(link))
    .finally(() => app.exit(1));
}

const needsUpdate = () =>
  Object.assign(new Error('Signal has been updated, and this version of Mingle doesn’t work with it. Get the latest Mingle, or check back soon if there isn’t a new one yet.'), {
    button: 'Get Mingle',
    link: `${brand.REPO}/releases`,
  });

function start() {
  // Unpackaged Electron would make Signal use its staging servers.
  if (!app.isPackaged) throw new Error('Start Mingle with: npm start');

  const profile = checking || path.join(app.getPath('appData'), 'mingle');
  fs.mkdirSync(profile, { recursive: true });
  app.setName('mingle');
  app.setPath('userData', profile);
  // Clicking a notification starts a second Mingle. This passes the click to the open one and quits
  // before it can count as a failed launch.
  if (!app.requestSingleInstanceLock()) return app.exit();

  const settings = openSettings(path.join(profile, 'mingle.json'));
  const copyFolder = path.join(profile, 'mingle-signal');
  const signal = pickSignal({ folder: copyFolder, settings, electron: process.versions.electron, needsUpdate });
  const { asar, version: signalVersion } = signal;
  if (signal.isCopy) console.log(`[mingle] using the saved copy of Signal, not ${signal.skipped ?? 'the installed one'}`);
  app.setAppPath(asar);
  app.setVersion(signalVersion);
  console.log(`[mingle] Signal ${signalVersion}, Electron ${process.versions.electron}, profile ${profile}`);

  // Leave sgnl:// links and login startup with the official app.
  const registerLinks = app.setAsDefaultProtocolClient.bind(app);
  app.setAsDefaultProtocolClient = () => false;
  app.setLoginItemSettings = () => {};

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
    notificationLink: toMingle,
    clickedLinks: (args) => args.map(toSignal),
  };
  if (!checking && !safeMode) {
    brand.registerWithWindows();
    // Without this, Windows wouldn't know what to do with our links.
    if (process.platform === 'win32' && !registerLinks('mingle', process.execPath, ['--'])) {
      console.error('[mingle] could not register mingle:// links');
      globalThis.mingle.notificationLink = (link) => link;
    }
  }
  ipcMain.on('mingle:page', (event) => (event.returnValue = { asar, safeMode }));
  ipcMain.on('mingle:page-patches', (_event, results) => addResults(results));

  const compile = Module.prototype._compile;
  Module.prototype._compile = function (source, filename, ...rest) {
    const file = path.relative(asar, filename).replaceAll('\\', '/');
    let patched;
    try {
      patched = applyPatches(file, source, { safeMode });
    } catch (error) {
      console.error('[mingle]', error.message);
      throw needsUpdate();
    }
    addResults(patched.results);
    return compile.call(this, patched.source, filename, ...rest);
  };

  let page;
  let background = false;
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
  const updater = createUpdater({
    // Not Signal's session, which has its own network rules.
    fetch: (...args) => session.fromPartition('mingle-updates').fetch(...args),
    api: `${brand.REPO.replace('github.com', 'api.github.com/repos')}/releases/latest`,
    version: mingleVersion,
    platform: process.platform,
    installed: isInstalled(),
    folder: path.join(app.getPath('temp'), 'mingle-update'),
  });
  const pageWindow = () => (page && !page.isDestroyed() ? BrowserWindow.fromWebContents(page) : undefined);
  const installUpdate = async () => {
    const file = await updater.download((progress) => pageWindow()?.setProgressBar(progress));
    if (!file) return;
    await install(file);
    app.quit();
  };
  const ask = async (message, detail, buttons) => {
    const options = { type: 'info', title: 'Mingle', message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, noLink: true };
    const window = pageWindow();
    return (await (window?.isVisible() ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))).response === 0;
  };
  const lookForUpdate = async () => {
    const { status, version, canInstall } = await updater.check();
    // Offer each version once. After that it's in Mingle's settings.
    if (status !== 'available' || settings.get().updateOffered === version) return;
    settings.update({ updateOffered: version });
    const detail = canInstall ? 'Mingle will close, update and open again. Your chats stay as they are.' : 'Quit Mingle and run the install command again. Your chats stay as they are.';
    if (!(await ask(`Mingle ${version} is available`, detail, [canInstall ? 'Update' : 'Show me how', 'Later']))) return;
    if (!canInstall) return shell.openExternal(`${brand.REPO}#install`);
    await installUpdate();
    if (updater.state().failed) await ask('The update didn’t download', 'Try again from Settings > Mingle.', ['OK']);
  };
  const warnAboutExpiry = () => {
    const days = Math.ceil((signal.expires - Date.now()) / 86_400_000);
    if (!(days <= 14)) return;
    const when = days > 0 ? `stops working in ${days} day${days === 1 ? '' : 's'}` : 'has expired';
    return ask(`Signal ${signalVersion} ${when}`, signal.isCopy ? 'Mingle needs an update to work with the latest Signal.' : 'Open the official Signal app and let it update, then restart Mingle.', ['OK']);
  };

  const settingsWindow = installSettingsWindow({
    getPage: () => page,
    openPage,
    getState: () => {
      const { theme, customCss } = settings.get();
      const list = themes.list().map(({ id, name, mode, builtIn }) => ({ id, name, mode, builtIn }));
      return {
        theme,
        customCss,
        themes: list,
        safeMode,
        patches: patchResults,
        signalVersion,
        signalExpires: signal.expires,
        signalSkipped: signal.skipped,
        mingleVersion,
        update: updater.state(),
      };
    },
    handlers: {
      checkUpdate: () => updater.check(),
      installUpdate,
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
      const saved = saveCopy(signal, copyFolder).catch((error) => console.error('[mingle] could not save a copy of Signal:', error.message));
      if (checking) await saved;
      if (process.env.MINGLE_CHECK_COPY) return app.exit(signal.isCopy ? 0 : 1);
      if (!checking && !background) {
        background = true;
        const look = () => lookForUpdate().catch((error) => console.error('[mingle] update failed:', error));
        Promise.resolve(warnAboutExpiry()).then(look, look);
        setInterval(look, 6 * 60 * 60_000);
      }
      // Safe mode has no Mingle page, so show the window that explains it.
      if (safeMode && !checking) settingsWindow.openWindow();
      if (checking) await require('./check.cjs').run({ contents, settingsWindow, copyFolder });
    });
  });
  // Quitting early is not a failed launch.
  app.on('before-quit', () => settings.update({ failedBoots: 0 }));

  settings.update({ failedBoots: failedBoots + 1, signalRan: signalVersion });
  require(path.join(asar, 'bundles/main.js'));
  const missing = patches.find(({ id, required }) => required && !patchResults.some((result) => result.id === id));
  if (missing) throw needsUpdate();
}

// Copies started from source are updated with git instead.
function isInstalled() {
  if (process.platform === 'darwin') return process.execPath.startsWith('/Applications/');
  return process.platform === 'win32' && path.dirname(process.execPath).toLowerCase() === path.join(process.env.LOCALAPPDATA, 'Programs\\Mingle').toLowerCase();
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
