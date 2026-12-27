// Boot checks, run by `npm run check`.
const http = require('node:http');
const { app, BrowserWindow } = require('electron');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run({ contents, settingsWindow }) {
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

  await settingsWindow.open();
  await pause(300);
  const ui = await settingsWindow.contents().executeJavaScript(`(async () => {
    const before = document.getElementById('theme').value;
    const { theme } = await window.mingle.setTheme('none');
    const refused = await window.mingle.importTheme('{"name": ""}').then(() => false, () => true);
    return { before, theme, refused };
  })()`);
  results.settingsWindow = ui.before === 'midnight' && ui.theme === 'none' && ui.refused;
  results.liveUpdate = (await inPage(`getComputedStyle(document.body).getPropertyValue('--axo-color-surface-primary')`)).trim() !== '#0d1020';

  const ok = Object.values(results).every(Boolean);
  console.log(`[mingle] check ${ok ? 'passed' : 'FAILED'} (${style.dark ? 'dark' : 'light'} mode)`, JSON.stringify(results));
  app.exit(ok ? 0 : 1);
}

module.exports = { run };
