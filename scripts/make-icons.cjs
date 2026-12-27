// Redraws everything in src/brand: npx electron scripts/make-icons.cjs
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const out = path.join(__dirname, '../src/brand');
const bubble = 'M64 22a41 41 0 1 1-17.6 78.1L27.6 104.6a4 4 0 0 1-4.8-4.8L27.2 81.400A41 41 0 0 1 64 22Z';
const letter = 'M45 79V56.500a9.5 9.5 0 0 1 19 0V74M64 56.500a9.5 9.5 0 0 1 19 0V79';
const stroke = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
const svg = (box, body, size = '') => `<svg xmlns="http://www.w3.org/2000/svg" ${size}viewBox="0 0 ${box}">${body}</svg>\n`;

// The rounded square Mac expects. Other shapes get a white border added around them.
const tile = (half) => {
  const points = Array.from({ length: 180 }, (_, step) => {
    const angle = (step / 90) * Math.PI;
    const side = (value) => (64 + half * Math.sign(value) * Math.abs(value) ** 0.4).toFixed(2);
    return `${side(Math.cos(angle))} ${side(Math.sin(angle))}`;
  });
  return `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9b6bff"/><stop offset="1" stop-color="#5b21d6"/></linearGradient><path d="M${points.join('L')}Z" fill="url(#g)"/>`;
};
const drawIcon = (half) =>
  svg('128 128', `${tile(half)}<g transform="translate(64 64) scale(${(half / 64).toFixed(3)}) translate(-64 -64)"><path d="${bubble}" fill="#fff"/><path d="${letter}" ${stroke} stroke="#6a32e6" stroke-width="9"/></g>`);
const icon = drawIcon(62);
// Mac icons fill 824 of 1024 pixels.
const macIcon = drawIcon(51.5);
// The bubble is too fine at tray size.
const small = svg('128 128', `${tile(64)}<path d="M34 90V56a15 15 0 0 1 30 0v26M64 56a15 15 0 0 1 30 0v34" ${stroke} stroke="#fff" stroke-width="14"/>`);
const markBody = (color) =>
  `<mask id="m"><path d="${bubble}" fill="#fff"/><path d="${letter}" ${stroke} stroke="#000" stroke-width="9"/></mask><path d="M0 0h128v128H0z" fill="${color}" mask="url(#m)"/>`;
const wordmark = (color) =>
  svg(
    '113 32',
    `<g transform="translate(-6 -6.2) scale(.345)">${markBody(color)}</g>
<g ${stroke} stroke="${color}" stroke-width="2.7"><path d="M39 23V9.500l6 8 6-8V23M56.5 14v9M62 23v-9m0 4a4 4 0 0 1 8 0v5M83 14v9.500a4 4 0 0 1-7.3 2.200M88.5 8.500V23M94 18.500h8.400a4.3 4.5 0 1 0-1.3 3.2"/><circle cx="79" cy="18.5" r="4.3"/></g><circle cx="56.5" cy="9.6" r="1.75" fill="${color}"/>`,
    'width="113" height="32" '
  );

const badge = (text) =>
  svg(
    '128 128',
    `${small.replace(/^<svg[^>]*>|<\/svg>\n$/g, '')}<circle cx="88" cy="40" r="40" fill="#f44336"/><text x="88" y="${text.length > 1 ? 57 : 62}" font-family="Arial, sans-serif" font-weight="700" font-size="${text.length > 1 ? 48 : 62}" text-anchor="middle" fill="#fff">${text}</text>`
  );

function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, index) => {
    const at = 6 + index * 16;
    head[at] = head[at + 1] = size % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(({ png }) => png)]);
}

function icns(images) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.write(type, 'latin1');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  };
  return chunk('icns', Buffer.concat(images.map(({ type, png }) => chunk(type, png))));
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false });
  await window.loadURL('data:text/html,<canvas></canvas>');
  const png = async (source, size) => {
    const url = await window.webContents.executeJavaScript(`(async () => {
      const image = new Image(${size}, ${size});
      image.src = 'data:image/svg+xml,' + ${JSON.stringify(encodeURIComponent(source.replace('<svg ', `<svg width="${size}" height="${size}" `)))};
      await image.decode();
      const canvas = document.querySelector('canvas');
      canvas.width = canvas.height = ${size};
      canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
      return canvas.toDataURL('image/png');
    })()`);
    return Buffer.from(url.split(',')[1], 'base64');
  };
  const save = (name, data) => fs.writeFileSync(path.join(out, name), data);

  fs.mkdirSync(path.join(out, 'tray'), { recursive: true });
  save('icon.svg', icon);
  save('mark.svg', svg('128 128', markBody('#000')).replace('0 0 128 128', '18 18 91 91'));
  save('wordmark-light.svg', wordmark('#5b21d6'));
  save('wordmark-dark.svg', wordmark('#fff'));
  save('icon.png', await png(icon, 512));

  const windows = [];
  for (const size of [16, 24, 32, 48, 64, 256]) windows.push({ size, png: await png(size < 32 ? small : icon, size) });
  save('icon.ico', ico(windows));
  const mac = [];
  for (const [type, size] of [['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]]) mac.push({ type, png: await png(macIcon, size) });
  save('icon.icns', icns(mac));

  // Same names as Signal's tray icons.
  for (const size of [16, 32, 48, 256]) {
    save(`tray/signal-tray-icon-${size}x${size}-base.png`, await png(small, size));
    for (const count of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9+'])
      save(`tray/signal-tray-icon-${size}x${size}-alert-${count}.png`, await png(badge(count), size));
  }
  app.quit();
});
