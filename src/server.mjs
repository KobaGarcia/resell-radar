// Lokaler Betrieb: Dashboard auf http://localhost:4747 und Scan alle 15 Minuten. Nur vom eigenen Rechner erreichbar.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
import { load, save, loadConfig, defaultConfig, CONFIG } from './store.mjs'; import { spawn } from 'node:child_process';
const PORT = Number(process.env.PORT || 4747), EVERY = Number(process.env.SCAN_MINUTES || 15); let running = false;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SAFE = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin', 'referrer-policy': 'no-referrer' };
const go = async () => { if (running) return; running = true; const p = spawn(process.execPath, [join(import.meta.dirname, 'scan.mjs')], { stdio: 'inherit', windowsHide: true, cwd: join(import.meta.dirname, '..') }); const kill = setTimeout(() => p.kill(), 8 * 6e4); p.on('error', (e) => console.error('Suchlauf nicht gestartet:', e.message)); p.on('close', (c) => { clearTimeout(kill); running = false; if (c) console.error('Suchlauf endete mit Fehler', c); }); };
createServer(async (q, r) => {
  const json = (c, o) => { r.writeHead(c, { 'content-type': 'application/json', ...SAFE }); r.end(JSON.stringify(o)); }; const host = q.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host)) return json(403, { error: 'nur lokal' });
  try {
    const u = new URL(q.url, 'http://x'); if (u.pathname === '/api/state') return json(200, { ...(await load('state', {})), running }); if (u.pathname === '/api/config' && q.method === 'GET') return json(200, await loadConfig());
    if (q.method === 'POST') { if ((q.headers.origin && q.headers.origin !== `http://${host}`) || /cross-site|same-site/.test(q.headers['sec-fetch-site'] || '')) return json(403, { error: 'Origin' }); if (u.pathname === '/api/scan') { go(); return json(202, { ok: true }); }
      if (u.pathname === '/api/config') { let b = ''; for await (const c of q) { b += c; if (b.length > 5e6) return json(413, {}); } const c = JSON.parse(b); const clean = Object.fromEntries(Object.keys(defaultConfig()).map((k) => [k, c[k]])); await save('config', clean, CONFIG); return json(200, { ok: true }); } }
    const p = normalize(u.pathname === '/' ? '/index.html' : u.pathname); if (p.includes('..')) return json(400, {}); const f = await readFile(join(import.meta.dirname, '..', 'web', p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache', ...SAFE }); r.end(f);
  } catch (e) { json(e.code === 'ENOENT' ? 404 : 500, { error: e.code === 'ENOENT' ? 'nicht gefunden' : e.message }); }
}).listen(PORT, '127.0.0.1', () => { console.log(`Dashboard: http://localhost:${PORT}`); if (EVERY > 0) { if (process.env.SCAN_ON_START !== '0') go(); setInterval(go, EVERY * 6e4); } });
