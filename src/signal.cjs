// Finds the Signal to run. If an update to Signal doesn't work with Mingle yet, this falls back to
// a copy of the last version that did.
const fs = require('node:fs');
const path = require('node:path');
const { patches, applyPatches } = require('./patches.cjs');

// Electron's own fs treats app.asar as a folder, which would copy it wrong.
const realFs = process.versions.electron ? require('original-fs') : fs;

function findAsar() {
  const candidates = [
    process.env.MINGLE_SIGNAL_ASAR,
    process.platform === 'win32' &&
      path.join(process.env.LOCALAPPDATA, 'Programs/signal-desktop/resources/app.asar'),
    process.platform === 'darwin' && '/Applications/Signal.app/Contents/Resources/app.asar',
    process.platform === 'linux' && '/opt/Signal/resources/app.asar',
  ].filter(Boolean);
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) {
    const error = new Error('Mingle needs the official Signal Desktop app. Install it, open it once, then start Mingle again.');
    throw Object.assign(error, { button: 'Get Signal', link: 'https://signal.org/download/' });
  }
  return found;
}

// Signal's code needs the Electron it was built for. Returns '' if the version can't be read.
function electronVersion(asar) {
  const binary = {
    win32: '../../Signal.exe',
    darwin: '../../Frameworks/Electron Framework.framework/Electron Framework',
    linux: '../../signal-desktop',
  }[process.platform];
  try {
    const bytes = fs.readFileSync(path.join(asar, binary));
    for (let at = -1; (at = bytes.indexOf('Electron/', at + 1)) >= 0; ) {
      const version = /^Electron\/(\d+\.\d+\.\d+)/.exec(bytes.toString('latin1', at, at + 24))?.[1];
      if (version) return version;
    }
  } catch {}
  return '';
}

const readJson = (...file) => JSON.parse(fs.readFileSync(path.join(...file), 'utf8'));
const major = (version) => version.split('.')[0];
const stamp = (asar) => {
  const { mtimeMs, size } = realFs.statSync(asar);
  return `${mtimeMs}-${size}`;
};

function describe(file) {
  const asar = realFs.realpathSync(file); // Node loads code by its real path, which the patches have to match.
  let expires;
  try {
    expires = readJson(asar, 'config/local-production.json').buildExpiration;
  } catch {}
  return { asar, version: readJson(asar, 'package.json').version, expires };
}

// Only required patches count. Without the others, a newer Signal is still better than an old one.
function fits(asar, signalElectron, ours) {
  if (signalElectron && major(signalElectron) !== major(ours)) return false;
  for (const file of new Set(patches.filter(({ required }) => required).map((patch) => patch.file))) {
    try {
      applyPatches(file, fs.readFileSync(path.join(asar, file), 'utf8'), { safeMode: true });
    } catch {
      return false;
    }
  }
  return true;
}

function pickSignal({ folder, settings, electron, needsUpdate }) {
  let problem;
  let skipped;
  try {
    const signal = describe(findAsar());
    // Reading the Electron version is slow, so only do it when Signal changes.
    let [readFor, signalElectron] = settings.get().signalElectron.split(' ');
    if (readFor !== stamp(signal.asar)) {
      signalElectron = electronVersion(signal.asar);
      settings.update({ signalElectron: `${stamp(signal.asar)} ${signalElectron}` });
    }
    if (fits(signal.asar, signalElectron, electron)) return { ...signal, electron: signalElectron };
    skipped = signal.version;
    problem = needsUpdate();
  } catch (error) {
    problem = error;
  }
  // An older Signal can't open chats that a newer one has used, so the copy must be the last one run.
  try {
    const copy = describe(path.join(folder, 'app.asar'));
    if (copy.version === settings.get().signalRan && fits(copy.asar, readJson(folder, 'copy.json').electron, electron)) return { ...copy, isCopy: true, skipped };
  } catch {} // There's no usable copy.
  throw problem;
}

async function saveCopy({ asar, version, electron, isCopy }, folder) {
  if (isCopy) return;
  const before = stamp(asar);
  try {
    if (readJson(folder, 'copy.json').stamp === before) return;
  } catch {}
  const fresh = `${folder}-new`;
  const { cp, mkdir, rename, rm, writeFile } = realFs.promises;
  await rm(fresh, { recursive: true, force: true });
  await mkdir(fresh, { recursive: true });
  for (const name of ['app.asar', 'app.asar.unpacked']) {
    const from = path.join(path.dirname(asar), name);
    if (realFs.existsSync(from)) await cp(from, path.join(fresh, name), { recursive: true });
  }
  if (stamp(asar) !== before) throw new Error('Signal was updated while it was being copied');
  await writeFile(path.join(fresh, 'copy.json'), JSON.stringify({ version, electron, stamp: before }));
  await rm(folder, { recursive: true, force: true });
  await rename(fresh, folder);
}

module.exports = { findAsar, pickSignal, saveCopy };
