// Assembles a runnable Mingle in out/ (out-check/ for checks). Add --run to launch it or --check to test it.
// Electron only reports isPackaged when its binary isn't called "electron", and
// Signal uses its staging servers when unpackaged, so the binary gets renamed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const NAME = 'mingle';
const root = path.join(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
// Checks get their own folder, so they can't disturb a Mingle that's open.
const outDir = path.join(root, process.argv.includes('--check') ? 'out-check' : 'out');
const dist = path.join(root, 'node_modules/electron/dist');
if (fs.existsSync(outDir)) {
  // Windows refuses to rename a folder that's in use, which stops us deleting half of it.
  const old = `${outDir}-old`;
  try {
    fs.rmSync(old, { recursive: true, force: true });
    fs.renameSync(outDir, old);
  } catch (error) {
    console.error(`Could not replace ${outDir}. Close Mingle first, then try again. (${error.code})`);
    process.exit(1);
  }
  fs.rmSync(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// Windows shows the program's own icon and name in the taskbar and Task Manager.
async function brandExe(file) {
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit');
  const exe = NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);
  const { icons } = Data.IconFile.from(fs.readFileSync(path.join(root, 'src/brand/icon.ico')));
  for (const { id, lang } of Resource.IconGroupEntry.fromEntries(res.entries))
    Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, icons.map(({ data }) => data));
  const [info] = Resource.VersionInfo.fromEntries(res.entries);
  for (const lang of info.getAllLanguagesForStringValues())
    info.setStringValues(lang, { FileDescription: 'Mingle', ProductName: 'Mingle', InternalName: NAME, OriginalFilename: `${NAME}.exe` });
  info.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));
}

let resources;
let binary;
if (process.platform === 'darwin') {
  const bundle = path.join(outDir, `${NAME}.app`);
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync('cp', ['-R', path.join(dist, 'Electron.app'), bundle]);
  binary = path.join(bundle, 'Contents/MacOS', NAME);
  fs.renameSync(path.join(bundle, 'Contents/MacOS/Electron'), binary);
  const plist = path.join(bundle, 'Contents/Info.plist');
  const set = (key, value) => execFileSync('plutil', ['-replace', key, '-string', value, plist]);
  set('CFBundleExecutable', NAME);
  set('CFBundleIdentifier', 'dev.mingle.app');
  set('CFBundleName', 'Mingle');
  set('CFBundleDisplayName', 'Mingle');
  set('CFBundleIconFile', 'mingle.icns');
  set('CFBundleShortVersionString', version);
  set('CFBundleVersion', version);
  set('LSApplicationCategoryType', 'public.app-category.social-networking');
  resources = path.join(bundle, 'Contents/Resources');
  fs.copyFileSync(path.join(root, 'src/brand/icon.icns'), path.join(resources, 'mingle.icns'));
} else {
  fs.cpSync(dist, outDir, { recursive: true });
  const ext = process.platform === 'win32' ? '.exe' : '';
  binary = path.join(outDir, NAME + ext);
  fs.renameSync(path.join(outDir, `electron${ext}`), binary);
  if (ext) await brandExe(binary);
  resources = path.join(outDir, 'resources');
}

const app = path.join(resources, 'app');
fs.mkdirSync(app, { recursive: true });
fs.cpSync(path.join(root, 'src'), app, { recursive: true });
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: NAME, version, main: 'main.cjs' }));

if (process.platform === 'darwin') {
  // Editing the bundle breaks its signature, and Apple Silicon refuses unsigned code.
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(outDir, `${NAME}.app`)]);
}
console.log(`Built ${binary}`);

if (process.argv.includes('--check')) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mingle-check-'));
  const { status } = spawnSync(binary, { stdio: 'inherit', timeout: 60_000, env: { ...process.env, MINGLE_CHECK: profile } });
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(status ?? 1);
}
if (process.argv.includes('--run')) {
  const args = process.argv.slice(process.argv.indexOf('--run') + 1);
  process.exit(spawnSync(binary, args, { stdio: 'inherit' }).status ?? 1);
}
