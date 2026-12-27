// Verschlüsselte Sicherungen, Wiederherstellung, Schlüsselwechsel und Upload. Der Schlüssel kommt aus dem Windows-Tresor oder RADAR_KEY und wird nie ausgegeben.
//   node tools/tresor.mjs sichern [lokal|github]        verschlüsselte Kopie nach %USERPROFILE%\.resell-radar\backup
//   node tools/tresor.mjs wiederherstellen [ordner]     ohne Ordner: neueste Sicherung, der jetzige Stand wird vorher gesichert
//   node tools/tresor.mjs packen [lokal|github|alt]     Ordner "umzug" mit config und data füllen ("alt" liest GitHub mit dem alten Schlüssel)
//   node tools/tresor.mjs hochladen                     Ordner "umzug" zu GitHub übertragen
import { readFile, writeFile, mkdir, readdir, rm, rename } from 'node:fs/promises'; import { execFileSync } from 'node:child_process'; import { join, dirname } from 'node:path';
import { encryptJson, decryptJson, strongKey, isSealed } from '../web/lib/core.js';
const root = join(import.meta.dirname, '..'), NAMES = ['config', 'state', 'market'], DATA = process.env.RADAR_DATA || join(root, 'data');
process.env.RADAR_NO_SECRETS = '1'; const { readSecrets, HOME: H } = await import('../src/secrets.mjs'); const HOME = process.env.RADAR_HOME || H, OUT = join(HOME, 'umzug'), BACK = join(HOME, 'backup');
const sec = process.env.RADAR_KEY ? process.env : readSecrets(); const KEY = sec.RADAR_KEY;
const git = (args, opt = {}) => execFileSync('git', ['-C', process.env.RADAR_GIT || root, ...args], { maxBuffer: 1e9, stdio: ['pipe', 'pipe', 'ignore'], ...opt });
const branch = (n) => (n === 'config' ? 'config' : 'data');
async function read(src, key = KEY) {
  const all = {}; if (src === 'github') for (const b of ['config', 'data']) git(['fetch', '-q', '--depth', '1', 'origin', `+refs/heads/${b}:refs/radar/${b}`]);
  for (const n of NAMES) all[n] = src === 'lokal' ? JSON.parse(await readFile(join(DATA, `${n}.json`), 'utf8')) : await decryptJson(src === 'github' ? git(['cat-file', 'blob', `refs/radar/${branch(n)}:${n}.enc`]) : await readFile(join(src, `${n}.enc`)), key, n);
  if (!all.config.settings || !all.config.strategy || typeof all.state !== 'object') throw new Error('Inhalt unvollständig'); return all;
}
async function seal(all, path) {
  for (const n of NAMES) { const b = await encryptJson(all[n], KEY, n); if (JSON.stringify(await decryptJson(b, KEY, n)) !== JSON.stringify(all[n])) throw new Error(`${n}: Prüfung fehlgeschlagen`); const f = path(n); await mkdir(dirname(f), { recursive: true }); await writeFile(f, b); }
}
export async function backup(src = 'lokal') {
  const dir = join(BACK, new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')); await seal(await read(src), (n) => join(dir, `${n}.enc`));
  const old = (await readdir(BACK)).filter((d) => /^\d{4}(-\d\d){5}$/.test(d)).sort().slice(0, -14); for (const d of old) await rm(join(BACK, d), { recursive: true }); return dir;
}
const [cmd, arg] = process.argv.slice(2);
try {
  if (!strongKey(KEY)) throw new Error('RADAR_KEY fehlt oder ist zu schwach. Bitte umzug.cmd ausführen.');
  if (cmd === 'sichern') { await backup(arg); console.log('Sicherung erstellt und geprüft.'); }
  else if (cmd === 'wiederherstellen') {
    const dir = arg || join(BACK, (await readdir(BACK)).filter((d) => /^\d{4}(-\d\d){5}$/.test(d)).sort().at(-1) || ''); const all = await read(dir); // erst vollständig prüfen, dann ersetzen
    await backup().catch(() => console.log('Hinweis: kein lesbarer jetziger Stand zum Sichern.')); await mkdir(DATA, { recursive: true });
    for (const n of NAMES) { const f = join(DATA, `${n}.json`); await writeFile(f + '.tmp', JSON.stringify(all[n])); await rename(f + '.tmp', f); } console.log('Wiederhergestellt.');
  } else if (cmd === 'packen') { await seal(arg === 'alt' ? await read('github', sec.RADAR_KEY_ALT) : await read(arg || 'lokal'), (n) => join(OUT, branch(n), `${n}.enc`)); console.log('Verschlüsselt und geprüft.'); }
  else if (cmd === 'hochladen') {
    const env = { ...process.env, GIT_AUTHOR_NAME: 'radar', GIT_COMMITTER_NAME: 'radar', GIT_AUTHOR_EMAIL: 'radar@users.noreply.github.com', GIT_COMMITTER_EMAIL: 'radar@users.noreply.github.com', TZ: 'UTC' };
    for (const b of ['config', 'data']) {
      let tree = ''; for (const n of NAMES.filter((x) => branch(x) === b)) { const f = join(OUT, b, `${n}.enc`); if (!isSealed(await readFile(f))) throw new Error(`${n} ist nicht verschlüsselt`); tree += `100644 blob ${git(['hash-object', '-w', f]).toString().trim()}\t${n}.enc\n`; }
      const t = git(['mktree'], { input: tree }).toString().trim(), c = git(['commit-tree', t, '-m', b], { env }).toString().trim(); git(['push', '-q', '--force', 'origin', `${c}:refs/heads/${b}`], { stdio: 'inherit' });
    } console.log('Verschlüsselte Daten hochgeladen.');
  } else throw new Error('Unbekannter Befehl');
} catch (e) { console.error('Fehler: ' + (e.name === 'OperationError' ? 'Schlüssel passt nicht oder Datei wurde verändert.' : e.code === 'ENOENT' ? 'Datei oder Sicherung nicht gefunden.' : e.status != null ? 'Git-Befehl fehlgeschlagen.' : e.message)); process.exit(1); }
