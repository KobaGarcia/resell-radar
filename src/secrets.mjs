// Zugangsdaten: auf GitHub aus Secrets, lokal aus einer per Windows (DPAPI) verschlüsselten Datei außerhalb des Projektordners.
// Nur dein Windows-Benutzer auf diesem PC kann sie entschlüsseln. Werte werden nie ausgegeben oder protokolliert.
import { execFileSync } from 'node:child_process'; import { existsSync } from 'node:fs'; import { homedir } from 'node:os'; import { join } from 'node:path';
export const HOME = join(homedir(), '.resell-radar'), SECRET_FILE = join(HOME, 'zugang.xml');
const NAMES = ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_TO', 'EBAY_CLIENT_ID', 'EBAY_CLIENT_SECRET'];
const PS = `$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=@{};(Import-Clixml -LiteralPath $env:RR_FILE).GetEnumerator()|ForEach-Object{$o[$_.Key]=(New-Object Net.NetworkCredential('',$_.Value)).Password};$o|ConvertTo-Json -Compress`;
/** Alle gespeicherten Werte, auch der Schlüssel. Nur für die Werkzeuge in tools/. */
export const readSecrets = () => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], { env: { ...process.env, RR_FILE: SECRET_FILE }, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }));
if (process.platform === 'win32' && !process.env.GITHUB_ACTIONS && !process.env.RADAR_NO_SECRETS && existsSync(SECRET_FILE)) {
  try { const j = readSecrets(); for (const k of NAMES) if (j[k] && !process.env[k]) process.env[k] = j[k]; }
  catch { console.error('Gespeicherte Zugangsdaten konnten nicht gelesen werden. Bitte einrichten.cmd erneut ausführen.'); }
}
/** Entfernt Zugangsdaten und Mailadressen aus Fehlertexten, bevor sie irgendwo gespeichert oder verschickt werden. */
export function redact(msg) {
  let t = String(msg ?? ''); for (const k of [...NAMES, 'RADAR_KEY', 'GH']) { const v = process.env[k]; if (k !== 'MAIL_HOST' && v && v.length > 3) for (const x of [v, encodeURIComponent(v), Buffer.from(v).toString('base64').replace(/=+$/, '')]) t = t.split(x).join('***'); }
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[Adresse]').slice(0, 300);
}
