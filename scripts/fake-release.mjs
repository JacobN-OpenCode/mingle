// Serves the installers in out-release like GitHub does, to test the install commands.
// /good is a normal release. /bad has the wrong checksums.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const folder = path.join(root, 'out-release');
const url = 'http://127.0.0.1:8099';
http
  .createServer(({ url: address }, response) => {
    const name = path.basename(address);
    if (/^(un)?install\./.test(name)) return response.end(fs.readFileSync(path.join(root, name)));
    if (!['good', 'bad'].includes(name)) return fs.createReadStream(path.join(folder, name)).pipe(response);
    const assets = fs.readdirSync(folder).map((file) => {
      const hash = crypto.createHash('sha256').update(name === 'bad' ? 'bad' : fs.readFileSync(path.join(folder, file))).digest('hex');
      return { name: file, label: null, digest: `sha256:${hash}`, browser_download_url: `${url}/${file}` };
    });
    response.setHeader('content-type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({ tag_name: 'v0.0.0', assets }));
  })
  .listen(8099, '127.0.0.1');
