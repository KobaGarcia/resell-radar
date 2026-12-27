// Sucht vor jedem Upload in allen Dateien und der gesamten Git-Historie nach Geheimnissen und Geschäftsdaten. Zeigt nur den Fundort, nie den Wert.
import { execFileSync } from 'node:child_process'; import { existsSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
import { isSealed } from '../web/lib/core.js';
const root = process.env.RADAR_GIT || join(import.meta.dirname, '..'); const git = (a, o = {}) => execFileSync('git', ['-C', root, ...a], { maxBuffer: 1e9, ...o });
// Einzelne allgemeine Produktnamen (etwa in Tests) verraten nichts, eine Häufung schon: dann liegt eine Liste offen.
const names = new Set(), MANY = 6; const need = new Map(); const add = (kind, v) => { v = String(v ?? '').trim().toLowerCase(); if (v.length > 3) need.set(v, kind); };
process.env.RADAR_NO_SECRETS = '1'; const { readSecrets, SECRET_FILE } = await import('../src/secrets.mjs');
if (process.platform === 'win32' && existsSync(SECRET_FILE)) for (const [k, v] of Object.entries(readSecrets())) { if (k === 'MAIL_HOST') continue; add('Zugangsdaten ' + k, v); add('Zugangsdaten ' + k, Buffer.from(v).toString('base64').replace(/=+$/, '')); if (/@/.test(v)) add('Mailname ' + k, v.split('@')[0]); }
const conf = join(import.meta.dirname, '..', 'data', 'config.json');
if (existsSync(conf)) {
  const c = JSON.parse(readFileSync(conf, 'utf8')), s = c.strategy || {};
  for (const w of c.watch) if (w.limit) add('Watchlist mit Limit', w.name); else names.add(w.name.toLowerCase()); for (const x of s.searches || []) if (x.limit) add('Suchauftrag mit Limit', x.query); else if (/ /.test(x.query)) names.add(x.query);
  for (const x of s.shops || []) add('Shopliste', x.host.replace(/^www\./, '')); for (const h of Object.keys(s.shopTrust || {})) add('Geprüfter Shop', h); for (const d of s.discovery || []) if (/ /.test(d)) add('Suchbegriff', `'${d}'`);
  const m = c.settings; add('Gewinnregeln', `minprofit: ${m.minProfit}, minroi: ${m.minRoi}`); for (const z of String(m.pickupZips || '').match(/\d{3,5}/g) || []) add('Abholgebiet', `'${z}`);
}
for (const v of [process.env.USERNAME]) add('Windows-Benutzer', v);
const RX = [['Mailadresse', /[\w.+-]+@(?!(?:users\.noreply\.github\.com|anthropic\.com|kleinanzeigen\.de|example\.(?:com|org)|ebay\.(?:de|com)))[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi], ['Token oder privater Schlüssel', /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[bp]-|-----BEGIN [A-Z ]*PRIVATE KEY/g]];
const found = new Set(); const scan = (where, buf) => { const raw = buf.toString('utf8'), low = raw.toLowerCase(); for (const [v, k] of need) if (low.includes(v)) found.add(`${k}: ${where}`); const hit = [...names].filter((x) => low.includes(x)).length; if (hit >= MANY) found.add(`Produktliste (${hit} Namen): ${where}`); if (!/package-lock\.json$/.test(where)) for (const [k, r] of RX) if ((raw.match(r) || []).some((m) => !/(\.example|\.kleinanzeigen\.de)$/i.test(m))) found.add(`${k}: ${where}`); };
const refs = process.argv[2] === '--alles' ? ['--all'] : ['HEAD']; let n = 0;
for (const l of git(['rev-list', '--objects', ...refs]).toString().trim().split('\n')) { const [id, ...p] = l.split(' '); const path = p.join(' '); if (!path) { scan(`Commit ${id.slice(0, 8)}`, git(['cat-file', '-p', id])); continue; } if (git(['cat-file', '-t', id]).toString().trim() !== 'blob') continue; n++; const b = git(['cat-file', 'blob', id]); if (/\.enc$/.test(path)) { if (!isSealed(b)) found.add('Nicht verschlüsselt: ' + path); continue; } if (/(^|\/)(data|umzug|backup|config-branch|node_modules)\/|\.(xml|env|log|eml|pem|key|bak)$|^\.env/i.test(path)) found.add('Verbotene Datei: ' + path); scan(path, b); }
for (const f of git(['ls-files', '-z']).toString().split('\0').filter(Boolean)) if (existsSync(join(root, f))) scan('Arbeitsordner ' + f, readFileSync(join(root, f)));
if (found.size) { console.error('GESPERRT. Funde:\n' + [...found].map((x) => '- ' + x).join('\n')); process.exit(1); } console.log(`Freigabe: ${n} Dateistände in der Historie geprüft, ${need.size + names.size} private Werte gesucht, kein Fund.`);
