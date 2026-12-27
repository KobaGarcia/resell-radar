import { createHash } from 'node:crypto';
export const UA = 'ResellRadar/1.0 (personal price monitor; low rate)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 14);
const MAX = 60e6;
export async function get(url, opt = {}) {
  const tries = opt.method && opt.method !== 'GET' ? 1 : 2;
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow', ...opt, headers: { 'user-agent': UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 20000) });
      if (!res.ok) { const e = new Error(`HTTP ${res.status} ${new URL(url).host}`); e.status = res.status; throw e; }
      if (Number(res.headers.get('content-length')) > MAX) throw Object.assign(new Error(`Antwort zu groß: ${new URL(url).host}`), { status: 413 });
      return res;
    } catch (e) { if (i >= tries || (e.status && e.status < 500)) throw e; await sleep(1500 * i); } // 4xx (auch Sperren) nie wiederholen
  }
}
/** Entfernt Steuer- und Richtungszeichen, mit denen sich Titel oder Adressen optisch fälschen lassen. */
export const clean = (s, n = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const httpsUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password ? x.href : null; } catch { return null; } };
const cp = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '); // ungültige Zeichen dürfen nichts abbrechen
export const unxml = (s) => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#(\d+);/g, (_, n) => cp(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => cp(parseInt(n, 16))).replace(/&amp;/g, '&').trim();
export const text = (html) => unxml(html).replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
export const guessCat = (t) => {
  const s = t.toLowerCase();
  const R = [['Sammelkarten', /pok[eé]mon|one piece|lorcana|yu-?gi|trading card|booster|tcg|digimon|star wars unlimited/], ['LEGO', /\blego\b/], ['Funko Pop', /funko/], ['Modellautos', /hot ?wheels|matchbox/],
    ['Netzwerk', /router|repeater|fritz|mesh|wlan|access point/], ['PC-Komponenten', /\b(ssd|nvme|ddr[345]|ram|grafikkarte|rtx|ryzen|festplatte|mainboard|hdd)\b/], ['Smartphones & Tablets', /iphone|ipad|galaxy|smartphone|tablet|pixel \d/],
    ['Kameras', /kamera|objektiv|canon|nikon|gopro|fujifilm/], ['Werkzeug', /makita|bosch|dewalt|milwaukee|akkuschrauber|werkzeug|metabo|hilti/],
    ['Videospiele', /videospiel|\(ps[45]\)|\(switch\)|spiel für|\bgame\b/], ['Konsolen', /playstation|ps5|xbox|nintendo|switch|konsole|steam deck|gameboy/], ['Haushalt', /kaffee|staubsauger|dyson|airfryer|fritteuse|haushalt|küche|waschmaschine/], ['Spielzeug', /spielzeug|playmobil|ravensburger/]];
  return (R.find(([, r]) => r.test(s)) || ['Sonstiges'])[0];
};
