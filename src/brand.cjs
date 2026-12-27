// Mingle's name and logo inside Signal. The patches in patches.cjs call these.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const APP_ID = 'dev.mingle.app';
const brandDir = path.join(__dirname, 'brand');

const IMAGES = {
  'images/signal-logo.svg': 'mark.svg',
  'images/signal-logo-with-text--light.svg': 'wordmark-light.svg',
  'images/signal-logo-with-text--dark.svg': 'wordmark-dark.svg',
};

// Only text about this app. Text about the Signal service, account, phone app or
// safety warnings ("Signal will never message you") has to keep saying Signal.
const TEXT = new Set(
  [
    'signalDesktop',
    'aboutSignalDesktop',
    'appMenuQuit',
    'welcomeToSignal',
    'cantOpenSignalError',
    'EntryPoint--signal-logo',
    'StandaloneRegistration--signal-logo',
    'minimizeToTrayNotification--title',
    'minimizeToTrayNotification--body',
    'ConfirmationDialog__Title--in-call-close-requested',
    'Preferences__LanguageModal__Restart__Title',
    'Preferences__content-protection--description',
    'spellCheckWillBeDisabled',
    'spellCheckWillBeEnabled',
    'unlinkedWarning',
    'audioCallingPermissionNeeded',
    'audioPermissionNeeded',
    'cameraPermissionNeeded',
    'videoCallingPermissionNeeded',
  ].map((key) => `icu:${key}`)
);

const dataUrl = (file) => 'data:image/svg+xml,' + encodeURIComponent(fs.readFileSync(path.join(brandDir, file), 'utf8'));
const CSS = `
@media (forced-colors: none) {
  .module-splash-screen__logo { background-color: light-dark(#6a32e6, #fff) !important; }
}
/* The logo on the setup screens. Donation receipts use it too, and those stay Signal's. */
.absolute > .axo-brand-logo-and-watermark { background: currentColor; -webkit-mask: url("${dataUrl('wordmark-dark.svg')}") center / contain no-repeat; }
.absolute > .axo-brand-logo-and-watermark > * { visibility: hidden; }
.mingle-link .axo-symbol-icon { width: 18px; height: 18px; flex: none; background: currentColor; -webkit-mask: url("${dataUrl('mark.svg')}") center / contain no-repeat; }
.mingle-link .axo-symbol-icon > * { visibility: hidden; }`;

function brandText(key, text) {
  return text && TEXT.has(key) ? text.replace(/Signal[ -]Desktop|Signal/g, 'Mingle') : text;
}

function brandFiles(asar, handler) {
  const swaps = new Map(Object.entries(IMAGES).map(([from, to]) => [path.join(asar, from).toLowerCase(), path.join(brandDir, to)]));
  return (request, callback) =>
    handler(request, (result) => {
      const swap = result?.path && swaps.get(path.normalize(result.path).toLowerCase());
      callback(swap ? { path: swap } : result);
    });
}

const appIcon = () => path.join(brandDir, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const trayIcon = (name) => path.join(brandDir, 'tray', name);

// Gives notifications the name and icon of Mingle. Adds one registry entry for the current user.
function registerWithWindows() {
  if (process.platform !== 'win32') return;
  const key = `HKCU\\Software\\Classes\\AppUserModelId\\${APP_ID}`;
  for (const [name, value] of [['DisplayName', 'Mingle'], ['IconUri', path.join(brandDir, 'icon.png')]])
    execFile('reg', ['add', key, '/v', name, '/d', value, '/f'], { windowsHide: true }, (error) => error && console.error('[mingle] could not register with Windows', error.message));
}

module.exports = { registerWithWindows, APP_ID, IMAGES, TEXT, CSS, brandText, brandFiles, appIcon, trayIcon };
