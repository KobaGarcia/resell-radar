import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { encryptJson, decryptJson, strongKey, DEFAULT_SETTINGS } from '../web/lib/core.js';
export const DATA = process.env.RADAR_DATA || 'data';
export const CONFIG = process.env.RADAR_CONFIG || DATA;
const KEY = process.env.RADAR_KEY || '', PUBLIC = !!process.env.GITHUB_ACTIONS;
const fail = (code, msg) => Object.assign(new Error(msg), { code });
// Auf GitHub gibt es keinen unverschlüsselten Weg: ohne guten Schlüssel wird weder gelesen noch geschrieben.
const guard = () => { if (PUBLIC && !KEY) throw fail('RADAR_KEY_FEHLT', 'RADAR_KEY fehlt'); if (PUBLIC && !strongKey(KEY)) throw fail('RADAR_KEY_ZU_SCHWACH', 'RADAR_KEY ist zu schwach'); };
const file = (dir, name) => join(dir, KEY ? `${name}.enc` : `${name}.json`);
export async function load(name, fallback, dir = DATA) {
  guard(); let buf; try { buf = await readFile(file(dir, name)); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  return KEY ? decryptJson(buf, KEY, name) : JSON.parse(buf.toString('utf8')); // Entschlüsselungsfehler absichtlich nicht verschlucken
}
export async function save(name, obj, dir = DATA) {
  guard(); const f = file(dir, name), body = KEY ? await encryptJson(obj, KEY, name) : JSON.stringify(obj); if (PUBLIC && typeof body === 'string') throw fail('UNVERSCHLUESSELT', 'Unverschlüsselt speichern ist hier verboten');
  await mkdir(dirname(f), { recursive: true }); await writeFile(f + '.tmp', body); await rename(f + '.tmp', f);
}
// strategy enthält alles Geschäftliche: Suchen, Shops, Kategorien, geprüfte Händler. Es gibt dafür absichtlich keine Vorgabe im Code.
export function defaultConfig() { return { settings: {}, watch: [], evidence: {}, favorites: [], ignored: [], feedback: {}, strategy: {} }; }
export async function loadConfig() {
  const c = await load('config', null, CONFIG); if (!c && PUBLIC) throw fail('EINSTELLUNGEN_FEHLEN', 'config.enc fehlt');
  const m = { ...defaultConfig(), ...(c || {}) };
  m.settings = { ...DEFAULT_SETTINGS, ...m.settings, ebayFeePct: { ...DEFAULT_SETTINGS.ebayFeePct, ...(m.settings?.ebayFeePct || {}) } };
  return m;
}
