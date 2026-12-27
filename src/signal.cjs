const fs = require('node:fs');
const path = require('node:path');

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

module.exports = { findAsar };
