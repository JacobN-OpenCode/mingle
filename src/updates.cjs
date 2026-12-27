// Checks GitHub for a newer Mingle. On Windows it can install it too.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const isNewer = (a, b) => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  const at = x.findIndex((part, index) => part !== y[index]);
  return at >= 0 && x[at] > y[at];
};

// `installed` is false when Mingle was started from source.
function createUpdater({ fetch, api, version, platform, installed, folder }) {
  let state = { status: installed ? 'idle' : 'source' };
  let file;

  async function check() {
    if (!installed || ['checking', 'downloading'].includes(state.status)) return state;
    const before = state;
    state = { status: 'checking' };
    try {
      const response = await fetch(api, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const { tag_name: tag, assets } = await response.json();
      const latest = /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
      if (!latest) throw new Error(`Unexpected version ${tag}`);
      if (!isNewer(latest, version)) return (state = { status: 'current' });
      file = platform === 'win32' ? assets.find(({ name }) => name === `Mingle-Setup-${latest}.exe`) : undefined;
      return (state = { status: 'available', version: latest, canInstall: Boolean(file) });
    } catch (error) {
      console.error('[mingle] could not check for updates:', error.message);
      return (state = before.status === 'available' ? before : { status: 'failed' });
    }
  }

  // Returns the path of the installer, or undefined if it didn't work.
  async function download(onProgress = () => {}) {
    if (state.status !== 'available' || !file) return;
    const available = state;
    const target = path.join(folder, file.name);
    state = { ...available, status: 'downloading' };
    try {
      fs.rmSync(folder, { recursive: true, force: true });
      fs.mkdirSync(folder, { recursive: true });
      const want = /^sha256:([0-9a-f]{64})$/.exec(file.digest)?.[1];
      if (!want) throw new Error('the release has no checksum');
      const response = await fetch(file.browser_download_url, { signal: AbortSignal.timeout(15 * 60_000) });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const hash = crypto.createHash('sha256');
      const out = await fs.promises.open(target, 'w');
      try {
        let done = 0;
        for await (const chunk of response.body) {
          hash.update(chunk);
          await out.writeFile(chunk);
          onProgress((done += chunk.length) / file.size);
        }
      } finally {
        await out.close();
      }
      if (hash.digest('hex') !== want) throw new Error('the checksum is wrong');
      return target;
    } catch (error) {
      console.error('[mingle] could not download the update:', error.message);
      fs.rmSync(folder, { recursive: true, force: true });
      state = { ...available, failed: true };
    } finally {
      if (state.status === 'downloading') state = available;
      onProgress(-1);
    }
  }

  return { check, download, state: () => state };
}

// The installer waits for Mingle to close, replaces it and starts it again.
function install(file) {
  const { MINGLE_CHECK, MINGLE_CHECK_UPDATE, ...env } = process.env;
  const child = spawn(file, ['/S', '/update'], { detached: true, stdio: 'ignore', env });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

module.exports = { createUpdater, install };
