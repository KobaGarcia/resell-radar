import { encryptJson, decryptJson } from './lib/core.js';
export const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Das Passwort bleibt nur im Arbeitsspeicher dieser Seite. Der Browserspeicher wäre für alle Seiten unter derselben github.io-Adresse lesbar.
// Das GitHub-Token wird, falls gewünscht, nur mit dem Passwort verschlüsselt abgelegt.
let mem = null; const LS = 'radar-token'; try { localStorage.removeItem('radar'); } catch { /* gesperrter Speicher */ }
const cred = () => mem; export const loggedIn = () => local || !!mem; export const canWrite = () => local || !!mem?.token;
const repo = () => `${location.hostname.split('.')[0]}/${location.pathname.split('/')[1]}`;
export const lock = () => { mem = null; }; export const hasToken = () => { try { return !!localStorage.getItem(LS); } catch { return false; } }; export const forgetToken = () => { try { localStorage.removeItem(LS); } catch { /* gesperrter Speicher */ } };
const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
async function gh(path, opt = {}) {
  const c = cred(); if (!c) throw new Error('Gesperrt. Bitte neu anmelden.'); const r = await fetch(`https://api.github.com/repos/${repo()}/${path}`, { ...opt, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', headers: { accept: 'application/vnd.github.raw+json', 'x-github-api-version': '2022-11-28', ...(c?.token ? { authorization: `Bearer ${c.token}` } : {}), ...opt.headers } });
  if (r.status === 404) return null; if (r.status === 403 || r.status === 429) throw new Error('GitHub-Abruflimit erreicht. Mit hinterlegtem Token gilt ein höheres Limit.'); if (r.status === 401) throw new Error('GitHub-Token ist ungültig oder abgelaufen.'); if (!r.ok) throw new Error(`GitHub antwortet mit ${r.status}.`); return r;
}
async function enc(file, branch) { const r = await gh(`contents/${file}?ref=${branch}`); if (!r) return null; const buf = await r.arrayBuffer(), pass = cred()?.pass; if (!pass) throw new Error('Gesperrt. Bitte neu anmelden.'); try { return await decryptJson(buf, pass, file.replace('.enc', '')); } catch { throw new Error('Passwort falsch oder Daten wurden verändert. Es wird nichts angezeigt.'); } }
export async function login(pass, token) {
  if (!local && (location.protocol !== 'https:' || !globalThis.isSecureContext)) throw new Error('Nur über eine sichere https-Verbindung möglich.');
  mem = { pass, token };
  try { const s = await enc('state.enc', 'data'); if (!s) throw new Error('Noch keine Daten gefunden. Läuft der erste Suchlauf schon?'); if (token) localStorage.setItem(LS, b64(await encryptJson({ token }, pass, 'token'))); else if (hasToken()) try { mem.token = (await decryptJson(Uint8Array.from(atob(localStorage.getItem(LS)), (c) => c.charCodeAt(0)), pass, 'token')).token; } catch { forgetToken(); } }
  catch (e) { lock(); throw e; }
}
export const getState = async () => (local ? (await fetch('/api/state')).json() : (await enc('state.enc', 'data')) || {});
export const getConfig = async () => (local ? (await fetch('/api/config')).json() : enc('config.enc', 'config'));
export async function saveConfig(cfg) {
  if (local) { const r = await fetch('/api/config', { method: 'POST', body: JSON.stringify(cfg) }); if (!r.ok) throw new Error('Speichern fehlgeschlagen.'); return; }
  if (!canWrite()) throw new Error('Zum Speichern fehlt das GitHub-Token (Einstellungen).');
  const meta = await gh('contents/config.enc?ref=config', { headers: { accept: 'application/vnd.github+json' } }); const sha = meta ? (await meta.json()).sha : undefined;
  if (!cfg?.strategy || !cfg.settings) throw new Error('Einstellungen unvollständig, nicht gespeichert.'); const b = await encryptJson(cfg, cred()?.pass, 'config');
  const r = await gh('contents/config.enc', { method: 'PUT', headers: { accept: 'application/vnd.github+json' }, body: JSON.stringify({ message: 'config', content: b64(b), sha, branch: 'config' }) }); if (!r) throw new Error('Das Token darf nicht in dieses Repository schreiben.');
}
export async function startScan() { if (local) return void (await fetch('/api/scan', { method: 'POST' })); if (!(await gh('actions/workflows/scan.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) }))) throw new Error('Das Token braucht Schreibrecht für Actions.'); }
