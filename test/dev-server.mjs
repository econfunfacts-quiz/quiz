// Local preview without a Netlify account: MEMORY_STORE=1 node test/dev-server.mjs  -> http://localhost:8888
// (Scores live in memory and vanish when it stops. On Netlify the same functions use Netlify Blobs.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
process.env.MEMORY_STORE ||= '1';
const root = new URL('../public/', import.meta.url).pathname;
const routes = {};
for (const f of ['quiz', 'reveal', 'submit', 'leaderboard']) { const m = await import(`../netlify/functions/${f}.mjs`); routes[m.config.path] = m.default; }
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const port = Number(process.env.PORT || 8888);
createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${port}`);
  const fn = routes[u.pathname];
  if (fn) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await fn(new Request(u, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), { ip: req.socket.remoteAddress });
    res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const p = normalize(join(root, u.pathname === '/' ? 'index.html' : u.pathname));
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  try { const b = await readFile(p); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, () => console.log(`Quiz running at http://localhost:${port}`));
