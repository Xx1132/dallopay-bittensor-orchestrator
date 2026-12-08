// Serves a project's recorded frames (clips/<name>/fNNNNN.jpg) to the renderer over HTTP, so Remotion's bundle does
// not have to copy thousands of files. Reads are retried: on this PC other jobs sometimes hold a file for a moment.
//   node frame-server.mjs <clips dir> <port>
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const [dir, port = '8731'] = process.argv.slice(2);
const root = path.resolve(dir);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function read(file) {
  for (let i = 0; ; i++) {
    try { return await fs.readFile(file); }
    catch (e) { if (e.code === 'ENOENT' || i >= 12) throw e; await sleep(60 * (i + 1)); }
  }
}
http.createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    const body = await read(p);
    res.writeHead(200, {'content-type': p.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream', 'access-control-allow-origin': '*', 'cache-control': 'max-age=3600'});
    res.end(body);
  } catch (e) { res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end(String(e.code)); }
}).listen(+port, '127.0.0.1', () => console.log(`frames from ${root} on http://127.0.0.1:${port}`));
