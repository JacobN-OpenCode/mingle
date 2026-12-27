const fs = require('node:fs');

const DEFAULTS = { theme: 'none', customCss: '', failedBoots: 0, signalElectron: '', signalRan: '', updateOffered: '' };

function openSettings(file) {
  let values = { ...DEFAULTS };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const key of Object.keys(DEFAULTS)) {
      if (typeof saved?.[key] === typeof DEFAULTS[key]) values[key] = saved[key];
    }
  } catch (error) {
    // Keep an unreadable file so nothing the user wrote is lost.
    if (error.code !== 'ENOENT') fs.renameSync(file, `${file}.broken-${Date.now()}`);
  }
  return {
    get: () => ({ ...values }),
    update(changes) {
      values = { ...values, ...changes };
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(values, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    },
  };
}

module.exports = { openSettings, DEFAULTS };
