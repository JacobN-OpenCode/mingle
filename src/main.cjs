// Runs the installed Signal's untouched app.asar inside our own Electron.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const electron = require('electron');
const { app } = electron;

const NAME = 'mingle';

function findAsar() {
  const candidates = [
    process.env.MINGLE_SIGNAL_ASAR,
    process.platform === 'win32' &&
      path.join(process.env.LOCALAPPDATA, 'Programs/signal-desktop/resources/app.asar'),
    process.platform === 'darwin' && '/Applications/Signal.app/Contents/Resources/app.asar',
    process.platform === 'linux' && '/opt/Signal/resources/app.asar',
  ].filter(Boolean);
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) throw new Error(`Signal is not installed. Looked in: ${candidates.join(', ')}`);
  return found;
}

function fail(error) {
  console.error('[mingle] FATAL', error);
  if (!process.env.MINGLE_CHECK) electron.dialog.showErrorBox('Could not start', String(error?.message ?? error));
  app.exit(1);
}

// Diagnostics only: names and counts, never message content or screenshots.
async function report(contents) {
  const probe = `({
    store: typeof window.reduxStore?.getState,
    actions: Object.keys(window.reduxActions ?? {}).length,
    slices: Object.keys(window.reduxStore?.getState() ?? {}).length,
    node: typeof require,
    badge: getComputedStyle(document.body, '::after').content,
    canvasOrSvg: document.querySelectorAll('canvas, svg').length,
    textLength: document.body.innerText.length,
  })`;
  const started = Date.now();
  let result;
  do {
    await new Promise((resolve) => setTimeout(resolve, 500));
    // 999 is the isolated world Electron runs preloads in.
    result = await contents.executeJavaScriptInIsolatedWorld(999, [{ code: probe }]);
  } while ((result.store !== 'function' || result.textLength < 40) && Date.now() - started < 30000);
  console.log('[mingle] report', JSON.stringify({ ...result, ms: Date.now() - started }));
  app.exit(result.store === 'function' && result.textLength >= 40 && result.badge.includes('mingle') ? 0 : 1);
}

try {
  // Unpackaged Electron would make Signal use its staging servers.
  if (!app.isPackaged) throw new Error('Start Mingle with: npm start');

  const asar = findAsar();
  const pkg = JSON.parse(fs.readFileSync(path.join(asar, 'package.json'), 'utf8'));
  const profile = path.join(app.getPath('appData'), NAME);
  fs.mkdirSync(profile, { recursive: true });
  app.setName(NAME);
  app.setPath('userData', profile);
  app.setAppPath(asar);
  app.setVersion(pkg.version);
  console.log(`[mingle] Signal ${pkg.version}, Electron ${process.versions.electron}, profile ${profile}`);

  // Leave sgnl:// links and login startup with the official app.
  app.setAsDefaultProtocolClient = () => false;
  app.setLoginItemSettings = () => {};

  // Signal's updater would run its own installer. No match means no launch.
  const mainFile = path.join(asar, 'bundles', 'main.js');
  const updaterOff = /return!\w+\.app\.isPackaged\|\|!\w+\.default\.get\(`updatesEnabled`\)/g;
  const compile = Module.prototype._compile;
  let patched = false;
  Module.prototype._compile = function (source, filename, ...rest) {
    if (path.resolve(filename) === path.resolve(mainFile)) {
      const hits = source.match(updaterOff)?.length ?? 0;
      if (hits !== 1) throw new Error(`Updater patch matched ${hits} times, expected 1`);
      source = source.replace(updaterOff, 'return!0');
      patched = true;
      console.log('[mingle] updater disabled');
    }
    return compile.call(this, source, filename, ...rest);
  };

  const css = fs.readFileSync(path.join(__dirname, 'mingle.css'), 'utf8');
  app.on('web-contents-created', (_event, contents) => {
    contents.on('dom-ready', async () => {
      const page = path.basename(new URL(contents.getURL()).pathname);
      await contents.insertCSS(css);
      console.log(`[mingle] css injected into ${page}`);
      if (page === 'background.html' && process.env.MINGLE_CHECK) report(contents).catch(fail);
    });
    contents.on('render-process-gone', (_e, details) => console.error('[mingle] renderer gone', details));
  });

  require(mainFile);
  if (!patched) throw new Error('Signal loaded without the updater patch');
} catch (error) {
  fail(error);
}
