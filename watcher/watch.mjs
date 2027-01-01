// Tells Extension Refresher which extension folders changed. Listens on this computer only and sends names and fingerprints, never file contents.
//   node watch.mjs [folder ...]     default: the folder that holds this project
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 8377), SKIP = /^(node_modules|__pycache__|venv|\..*)$/i;
const roots = process.argv.length > 2 ? process.argv.slice(2).map(r => path.resolve(r)) : [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')];
const list = dir => fs.readdir(dir, { withFileTypes: true }).catch(() => []);
const json = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));

async function nameOf(dir, m) {
  const key = /^__MSG_(.+)__$/.exec(m.name)?.[1];
  if (!key) return m.name;
  const words = await json(path.join(dir, '_locales', m.default_locale || 'en', 'messages.json')).catch(() => ({}));
  return Object.entries(words).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1].message || m.name;
}
async function find(dir, depth, out) {
  const entries = await list(dir);
  if (entries.some(e => e.isFile() && e.name === 'manifest.json')) {
    const m = await json(path.join(dir, 'manifest.json')).catch(() => null);
    if (m?.manifest_version && m.name) { out.push({ dir, name: await nameOf(dir, m) }); return; }
  }
  if (depth) for (const e of entries) if (e.isDirectory() && !SKIP.test(e.name)) await find(path.join(dir, e.name), depth - 1, out);
}
async function stamp({ dir, name }) {
  const files = createHash('sha1'); let manifest = '';
  const walk = async d => {
    for (const e of (await list(d)).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (SKIP.test(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { await walk(p); continue; }
      const s = await fs.stat(p).catch(() => null);
      if (!s) continue;
      if (p === path.join(dir, 'manifest.json')) manifest = createHash('sha1').update(await fs.readFile(p).catch(() => '')).digest('hex'); else files.update(`${path.relative(dir, p)}|${s.size}|${s.mtimeMs}\n`);
    }
  };
  await walk(dir);
  return { name, files: files.digest('hex'), manifest };
}

let known = [], looked = -Infinity, busy = null;
async function state() {
  if (performance.now() - looked > 30000) { const out = []; for (const r of roots) await find(r, 5, out); known = out; looked = performance.now(); }
  return { extensions: await Promise.all(known.map(stamp)) };
}
http.createServer(async (req, res) => {
  // No CORS header, and only this exact address: a web page cannot read the answer.
  if (req.method !== 'GET' || req.url !== '/state' || req.headers.host !== `127.0.0.1:${PORT}`) { res.writeHead(404).end(); return; }
  try { const body = JSON.stringify(await (busy ??= state().finally(() => { busy = null; }))); res.writeHead(200, { 'content-type': 'application/json' }).end(body); } catch { res.writeHead(500).end(); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'The watcher is already running.' : e.message); process.exit(1); })
  .listen(PORT, '127.0.0.1', async () => { await state(); console.log(`Watching ${roots.join(', ')}\n${known.map(k => `  ${k.name}: ${k.dir}`).join('\n') || '  no extensions found'}`); });
