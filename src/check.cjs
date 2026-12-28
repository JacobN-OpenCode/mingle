// Boot checks, run by `npm run check`.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, Menu, shell } = require('electron');

const { NOTICE, REPO } = require('./brand.cjs');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run({ contents, settingsWindow, copyFolder }) {
  const inPage = (code) => contents.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  const results = {};

  const style = await inPage(`(() => {
    const css = getComputedStyle(document.body);
    return {
      dark: document.body.classList.contains('dark-theme'),
      custom: css.getPropertyValue('--mingle-check').trim(),
      surface: css.getPropertyValue('--axo-color-surface-primary').trim(),
    };
  })()`);
  results.customCss = style.custom === 'ok';
  // Midnight is a dark theme, so it must apply in dark mode and only then.
  results.theme = (style.surface === '#0d1020') === style.dark;

  const text = (key) => inPage(`window.SignalContext.i18n('icu:${key}')`);
  const logo = await inPage(`fetch('images/signal-logo.svg').then((response) => response.text())`).catch(() => '');
  results.branding =
    BrowserWindow.fromWebContents(contents).getTitle() === 'Mingle' &&
    (await text('signalDesktop')) === 'Mingle' &&
    // Warnings about the Signal service must not change.
    (await text('Install__scan-this-code')).includes('Signal') &&
    logo === fs.readFileSync(path.join(__dirname, 'brand/mark.svg'), 'utf8');

  // CSS that can load remote URLs could leak what's on screen.
  let requests = 0;
  const server = http.createServer((_request, response) => (requests++, response.end()));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const leak = async (target) => {
    requests = 0;
    await target.insertCSS(`@import url("${url}/a.css");`);
    await target.insertCSS(`
      @font-face { font-family: leak; src: url("${url}/font"); }
      body { background-image: url("${url}/image") !important; }
      body::before { content: "x"; font-family: leak; }`);
    await pause(1000);
    return requests;
  };
  results.remoteCssBlocked = (await leak(contents)) === 0;
  // The same CSS must get through on a page without Signal's rules, or the test proves nothing.
  const control = new BrowserWindow({ show: false, webPreferences: { partition: 'mingle-control', sandbox: true } });
  await control.loadURL('data:text/html,<body>control</body>');
  results.remoteCssControl = (await leak(control.webContents)) > 0;
  control.destroy();
  server.close();

  await settingsWindow.openWindow();
  await pause(300);
  const ui = await settingsWindow.contents().executeJavaScript(`(async () => {
    const before = document.getElementById('theme').value;
    const { theme } = await window.mingle.setTheme('none');
    const refused = await window.mingle.importTheme('{"name": ""}').then(() => false, () => true);
    return { before, theme, refused };
  })()`);
  results.settingsWindow = ui.before === 'midnight' && ui.theme === 'none' && ui.refused;
  results.liveUpdate = (await inPage(`getComputedStyle(document.body).getPropertyValue('--axo-color-surface-primary')`)).trim() !== '#0d1020';

  // Signal only has settings once linked, so give this throwaway profile a made-up account.
  await inPage(`(() => {
    const id = '11111111-1111-4111-8111-111111111111';
    window.reduxActions.user.userChanged({ ourConversationId: id, ourAci: id });
    window.reduxActions.conversations.conversationsUpdated([{ id, serviceId: id, type: 'direct', title: 'Test', color: 'A120', acceptedMessageRequest: true, isMe: true, badges: [], sharedGroupNames: [] }]);
    window.reduxActions.app.openInbox();
  })()`);
  await pause(500);
  // The shortcut must reach the page, as there is no menu for it.
  const keys = { type: 'keyDown', keyCode: ',', modifiers: [process.platform === 'darwin' ? 'meta' : 'control', 'alt'] };
  contents.sendInputEvent(keys);
  await pause(1000);
  results.noMenu = !Menu.getApplicationMenu().items.some(({ label, submenu }) => submenu.items.some(({ accelerator }) => accelerator === 'CmdOrCtrl+Alt+,') || (process.platform !== 'darwin' && label === 'Mingle'));
  const settingsPage = await inPage(`(async () => {
    const link = document.querySelector('.mingle-link button[aria-current=page]');
    const box = document.querySelector('textarea[aria-label="Custom CSS"]');
    if (!link || !box) return {};
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setValue.call(box, 'body { --mingle-check: page; }');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 800));
    return { width: box.offsetWidth, css: getComputedStyle(document.body).getPropertyValue('--mingle-check').trim() };
  })()`);
  results.settingsPage = settingsPage.width > 200 && settingsPage.css === 'page';

  // Themes for the other mode can't be picked, and the list follows a mode change.
  const { nativeTheme } = require('electron');
  const midnightOff = async (expected) => {
    const [x, y] = await inPage(`(() => {
      const { left, top, width, height } = document.querySelector('main [role=combobox]').getBoundingClientRect();
      return [Math.round(left + width / 2), Math.round(top + height / 2)];
    })()`);
    for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
    // The mode change can take a moment. Undefined means the menu never opened.
    const off = await inPage(`(async () => {
      let off;
      for (let tries = 0; tries < 50; tries++) {
        const option = [...document.querySelectorAll('[role=option]')].find(({ textContent }) => textContent.startsWith('Midnight'));
        off = option?.hasAttribute('data-disabled');
        if (off === ${expected}) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return off;
    })()`);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await inPage(`(async () => {
      for (let tries = 0; tries < 50 && document.querySelector('[role=option]'); tries++) await new Promise((resolve) => setTimeout(resolve, 100));
    })()`);
    await pause(200);
    return off;
  };
  const source = nativeTheme.themeSource;
  nativeTheme.themeSource = 'light';
  await pause(500);
  const offInLight = await midnightOff(true);
  nativeTheme.themeSource = 'dark';
  await pause(500);
  const offInDark = await midnightOff(false);
  results.themeModes = offInLight === true && offInDark === false;
  if (!results.themeModes) console.error('[mingle] Midnight off in light, dark:', offInLight, offInDark, await inPage('[document.body.className, document.visibilityState]'));
  nativeTheme.themeSource = source;

  const loginSwitch = await inPage(`(async () => {
    window.reduxActions.nav.changeLocation({ tab: 'Settings', details: { page: 'General' } });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const text = document.querySelector('main').innerText;
    window.reduxActions.nav.changeLocation({ tab: 'Settings', details: { page: 'Mingle' } });
    await new Promise((resolve) => setTimeout(resolve, 500));
    return [text.length > 0, text.includes(window.SignalContext.i18n('icu:autoLaunchDescription'))];
  })()`);
  results.noLoginSwitch = loginSwitch[0] && !loginSwitch[1];

  const links = [];
  shell.openExternal = async (url) => void links.push(url);
  const [notice, x, y] = await inPage(`(() => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent === 'Open GitHub');
    button.scrollIntoView({ block: 'center' });
    const { left, top, width, height } = button.getBoundingClientRect();
    return [document.body.innerText.includes(${JSON.stringify(NOTICE)}), left + width / 2, top + height / 2];
  })()`);
  // Send a real click, so this tests what a person would do.
  const zoom = contents.getZoomFactor();
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: Math.round(x * zoom), y: Math.round(y * zoom), button: 'left', clickCount: 1 });
  await pause(300);
  const showAbout = (items) => items.forEach((item) => (item.label === 'About Mingle' ? item.click() : item.submenu && showAbout(item.submenu.items)));
  showAbout(Menu.getApplicationMenu().items);
  await pause(2000);
  const about = BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().endsWith('about.html'));
  const aboutNotice = await about?.webContents.executeJavaScript(`(document.querySelector('a[href="${REPO}"]')?.click(), document.getElementById('mingle-notice')?.textContent)`);
  await pause(300);
  results.modNotice = notice && aboutNotice === NOTICE && links.length === 2 && links.every((link) => link.replace(/\/$/, '') === REPO);

  // Windows starts a second Mingle when a notification is clicked. It must pass the click on and quit.
  const sent = [];
  const send = contents.send;
  contents.send = (channel, ...args) => (/^show-(conversation|sticker|window)/.test(channel) ? sent.push([channel, ...args]) : send.call(contents, channel, ...args));
  const boots = () => JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'mingle.json'), 'utf8')).failedBoots;
  const click = (link) =>
    new Promise((resolve) => {
      const second = spawn(process.execPath, ['--', link], { stdio: 'ignore', timeout: 15_000 });
      second.on('error', () => resolve(null));
      second.on('exit', resolve);
    });
  const exits = [];
  for (const link of ['mingle://show-conversation?token=check', 'mingle://addstickers?pack_id=aa&pack_key=bb', 'mingle://show-window']) exits.push(await click(link));
  await pause(300);
  contents.send = send;
  const { notificationLink } = globalThis.mingle;
  results.notificationClicks =
    exits.every((code) => code === 0) &&
    boots() === 0 &&
    JSON.stringify(sent) === '[["show-conversation-via-token","check"],["show-window"]]' &&
    notificationLink('sgnl://show-conversation?token=a') === 'mingle://show-conversation?token=a';
  if (!results.notificationClicks) console.error('[mingle] notification clicks:', exits, boots(), JSON.stringify(sent));

  results.signalCopy = fs.existsSync(path.join(copyFolder, 'copy.json'));
  results.updateRow = await inPage(`document.body.innerText.includes('Mingle ${require('./package.json').version}')`);

  const ok = Object.values(results).every(Boolean);
  console.log(`[mingle] check ${ok ? 'passed' : 'FAILED'} (${style.dark ? 'dark' : 'light'} mode)`, JSON.stringify(results));
  // Used on GitHub to test a real update from inside the installed app.
  if (ok && process.env.MINGLE_CHECK_UPDATE) return require('./updates.cjs').install(process.env.MINGLE_CHECK_UPDATE).then(() => app.quit());
  app.exit(ok ? 0 : 1);
}

module.exports = { run };
