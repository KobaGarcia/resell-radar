// Liest Suchagent-Mails (Kleinanzeigen, eBay, Vinted) aus einem eigenen Postfach per IMAP. Es werden keine Plattformseiten abgerufen.
import { hash, guessCat, unxml, clean, httpsUrl } from '../util.mjs';
import { parseEuro } from '../../web/lib/core.js';
export const mailReady = () => !!(process.env.MAIL_USER && process.env.MAIL_PASS);
const SITES = [
  { shop: 'Kleinanzeigen', domain: ['kleinanzeigen.de'], link: /https?:\/\/(?:www\.)?kleinanzeigen\.de\/s-anzeige\/[^\s"'<>]*?(\d{8,})[^\s"'<>]*/i, url: (id) => `https://www.kleinanzeigen.de/s-anzeige/${id}`, nego: true },
  { shop: 'eBay', domain: ['ebay.de', 'ebay.com'], link: /https?:\/\/(?:www\.)?ebay\.de\/itm\/(?:[^\s"'<>/]*\/)?(\d{9,})[^\s"'<>]*/i, url: (id) => `https://www.ebay.de/itm/${id}`, nego: false },
  { shop: 'Vinted', domain: ['vinted.de', 'vinted.com'], link: /https?:\/\/(?:www\.)?vinted\.de\/items\/(\d{6,})[^\s"'<>]*/i, url: (id) => `https://www.vinted.de/items/${id}`, nego: true },
];
// Genau diese Domain oder eine Unterdomain, nicht bloß ähnlich klingende Adressen wie kleinanzeigen.de.example.com
const under = (host, list) => list.some((d) => host === d || host.endsWith('.' + d));
export const siteOf = (from) => { const h = /^[^@\s]+@([a-z0-9.-]+)$/i.exec(from || '')?.[1]?.toLowerCase(); return (h && SITES.find((s) => under(h, s.domain))) || null; };
/** Echtheit: Der eigene Mailserver muss eine gültige DKIM-Signatur der Plattform bestätigen. Nur seine oberste Kopfzeile zählt, weitere könnte ein Absender selbst einfügen. */
export function authentic(from, results, server = process.env.MAIL_AUTHSERV || 'mx.google.com') {
  const site = siteOf(from); const top = String(results?.[0] || '').replace(/\s+/g, ' ').trim(); if (!site || top.split(/[\s;]/)[0].toLowerCase() !== server) return false;
  const plain = top.split(/[("]/)[0]; // Google nennt DKIM zuerst. Alles ab dem ersten Kommentar kann Text des Absenders enthalten
  return [...plain.matchAll(/(?:^|[;\s])dkim=pass\s+header\.(?:i|d)=(?:[^@\s;]*@)?([a-z0-9.-]+)/gi)].some((m) => under(m[1].toLowerCase(), site.domain));
}
const IMG = /^(img\.kleinanzeigen\.de|i\.ebayimg\.com|images\d*\.vinted\.net)$/; const image = (u) => { const x = httpsUrl(u); return x && IMG.test(new URL(x).hostname) ? x : null; };
// Entfernt Blöcke in einem Durchgang. Ein regulärer Ausdruck ließe sich hier durch präparierte Mails ausbremsen.
const drop = (h, a, z) => { const low = h.toLowerCase(); let out = '', i = 0; for (;;) { const s = low.indexOf(a, i); const e = s < 0 ? -1 : low.indexOf(z, s + a.length); if (e < 0) return out + h.slice(i); out += h.slice(i, s); i = e + z.length; } };
const strip = (h) => unxml(h.replace(/<\/(td|tr|p|div|h\d|a|li|span)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/\u00a0/g, ' ');
const dec = (u) => { try { return decodeURIComponent(u); } catch { return u; } };
export function parseAlert({ from, html, text, date, subject }) {
  const site = siteOf(from); if (!site) return [];
  const src = html ? ['style', 'script'].reduce((h, t) => drop(h, '<' + t, `</${t}>`), drop(html.slice(0, 5e5), '<!--', '-->')) : (text || '').replace(/\n/g, '<br>'); const hits = new Map(); // je Anzeige: erste und letzte Linkposition
  const re = html ? /href\s*=\s*["']([^"']+)["']/gi : /(https?:\/\/[^\s<]+)/gi;
  for (const m of src.matchAll(re)) { const l = dec(unxml(m[1])).match(site.link); if (l) { const h = hits.get(l[1]); if (h) h.end = m.index + m[0].length; else hits.set(l[1], { start: m.index, end: m.index + m[0].length, link: l[0] }); } }
  const list = [...hits.entries()]; const out = []; const search = subject?.match(/Suche\s+[„"“]?(?:.*? - )?(.+?)(?:\.\.\.|…)? in /i)?.[1] || null;
  // Echtes Kleinanzeigen-Format (geprüft 27.12.2026): Bild, Titel und Preis stehen VOR dem Knopf „Anzeige ansehen“
  const before = html && list.length && /^[^<]*>\s*(?:<[^>]+>\s*)*Anzeige ansehen/i.test(src.slice(list[0][1].end));
  const top = before ? Math.max(0, src.lastIndexOf('m-suche-verwenden', list[0][1].start)) : 0;
  list.forEach(([id, h], i) => {
    const seg = before ? src.slice(i ? list[i - 1][1].end : top, h.start).replace(/<a\s[^>]*$/, '') : src.slice(h.start, list[i + 1]?.[1].start ?? Math.min(src.length, h.end + 3000)); const body = seg.slice(seg.indexOf('>') + 1);
    const lines = strip(html ? body : seg).split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s && !/^https?:/.test(s));
    const pl = lines.find((s) => /^\d[\d.,]*\s*(€|EUR)(\s*VB)?$/i.test(s)) || lines.find((s) => /\d\s*(€|EUR)|(€|EUR)\s*\d/i.test(s)); const price = pl ? parseEuro(pl.match(/(\d[\d.,]*)\s*(?:€|EUR)|(?:€|EUR)\s*(\d[\d.,]*)/i)?.slice(1).find(Boolean)) : null;
    const alt = before && seg.match(/alt=["']Bild zur Anzeige ([^"]+?)["'][\s/>]/i)?.[1];
    const title = (alt && unxml(alt).trim()) || lines.find((s) => s.length > 5 && /[a-zäöü]{3}/i.test(s) && !/€|EUR|^(zur anzeige|neue treffer|von privat|von gewerblich|anzeige ansehen|jetzt ansehen|versand|heute|gestern|\d{5})/i.test(s));
    if (!price || !title) return;
    const img = seg.match(/<img[^>]+src=["'](https:[^"']+)["']/i)?.[1] || null;
    out.push({ id: hash(site.shop + id), source: 'mail', shop: site.shop, search, title: clean(title, 160), url: site.url(id), image: img ? image(unxml(img)) : null, price, ship: null, shipKnown: false, cat: guessCat(title), cond: null, published: Number.isNaN(Date.parse(date)) ? null : new Date(date).toISOString(), nego: site.nego || /\bVB\b/.test(pl), reserved: /reserviert|verkauft|gelöscht/i.test(lines.join(' ')), desc: lines.filter((s) => !/^neue treffer ansehen$/i.test(s)).slice(0, 12).join(' ').slice(0, 400) });
  });
  return out;
}
export async function fetchMail({ state, settings, log }) {
  const { ImapFlow } = await import('imapflow'); const { simpleParser } = await import('mailparser');
  const c = new ImapFlow({ host: process.env.MAIL_HOST || 'imap.gmail.com', port: 993, secure: true, logger: false, auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } });
  c.on('error', () => {}); // sonst beendet ein Verbindungsabbruch den ganzen Lauf
  const out = []; let mails = 0, odd = 0; await c.connect();
  try {
    const lock = await c.getMailboxLock(process.env.MAIL_FOLDER || 'INBOX', { readOnly: true });
    try {
      const cur = (state.cursors.mail ||= {}); const valid = String(c.mailbox.uidValidity); if (cur.valid !== valid) { cur.valid = valid; cur.uid = 0; }
      const headers = async (uid) => { const m = await c.fetchOne(uid, { headers: ['authentication-results'], size: true }, { uid: true }); return { size: m.size, results: m.headers.toString().replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).filter((l) => /^authentication-results:/i.test(l)).map((l) => l.slice(23)) }; };
      const uids = ((await c.search(cur.uid ? { uid: `${cur.uid + 1}:*` } : { since: new Date(Date.now() - 2 * 864e5) }, { uid: true })) || []).filter((u) => u > cur.uid).slice(0, 60);
      const want = []; if (uids.length) for await (const m of c.fetch(uids, { envelope: true }, { uid: true })) if (m.envelope.from?.length === 1 && siteOf(m.envelope.from[0].address)) want.push([m.uid, m.envelope.from[0].address]);
      for (const [uid, from] of want) {
        try {
          const h = await headers(uid); if (h.size > 1e6 || !authentic(from, h.results)) { odd++; continue; }
          const m = await c.fetchOne(uid, { source: true }, { uid: true }); const p = await simpleParser(m.source, { skipImageLinks: true, maxHtmlLengthToParse: 2e6 }); if (p.from?.value?.length !== 1 || p.from.value[0].address?.toLowerCase() !== from.toLowerCase()) { odd++; continue; }
          const got = parseAlert({ from, html: p.html || '', text: p.text, date: p.date, subject: p.subject }); mails++; if (!got.length) log('info', `Mail ohne erkennbare Anzeige (${siteOf(from).shop})`); out.push(...got);
        } catch (e) { if (!c.usable) throw e; odd++; } // eine kaputte Mail darf die übrigen nicht aufhalten
      }
      if (odd) log('error', `${odd} Mails verworfen: Absender nicht echt oder Inhalt nicht lesbar`);
      if (uids.length) cur.uid = Math.max(...uids);
    } finally { lock.release(); }
  } finally { await c.logout().catch(() => {}); }
  if (mails) log('info', `${mails} Suchagent-Mails gelesen, ${out.length} Anzeigen`);
  return { offers: out.map((o) => ({ ...o, ship: settings.defaultBuyShipping })), coverage: `${mails} Suchagent-Mails in diesem Lauf` };
}
