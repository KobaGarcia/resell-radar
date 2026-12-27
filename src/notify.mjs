import { clean, httpsUrl } from './util.mjs';
const eur = (n) => n.toFixed(2).replace('.', ',') + ' €'; const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const notifyReady = () => !!(process.env.MAIL_USER && process.env.MAIL_PASS);
export function message(o, dropped) {
  const e = o.eval; const head = e.status === 'confirmed' ? (e.top ? 'TOP-DEAL' : 'Bestätigter Deal') : e.hot ? 'Preis belegt, Verfügbarkeit prüfen' : 'Potenzieller Deal (Preis geschätzt)';
  return [`<b>${head}${dropped ? ' · Preis gesenkt' : ''}</b>`, esc(o.title.slice(0, 180)), '', `Einkauf inkl. Versand: <b>${eur(e.cost)}</b>${o.shipKnown ? '' : ' (Versand geschätzt)'}`, `Verkauf erwartet: ${eur(e.value)} über ${{ rebuy: 'reBuy-Ankauf', ebay: 'eBay', cardmarket: 'Cardmarket' }[e.channel]}`, `Gewinn vor Steuern: <b>${eur(e.profit)}</b> (${Math.round(e.roi)} %)`, `Maximal zahlen: ${eur(e.maxBuy)}`, `Beleg: ${esc(e.label)}`, `Vergleichsverkäufe: ${e.n ?? (e.kind === 'buyback' ? 'nicht nötig, fester Ankaufspreis' : 'nicht verfügbar')}`, ...(e.tips?.length ? ['', '<b>Sicher kaufen</b>', ...e.tips.map((x) => '• ' + esc(x))] : []), '', `Risiko: ${e.risk}${e.flags.length ? ' – ' + esc(e.flags.slice(0, 3).join('; ')) : ''}`, '', httpsUrl(o.url) ? `<a href="${esc(httpsUrl(o.url))}">Zum Angebot bei ${esc(o.shop)}</a>` : 'Link nicht vertrauenswürdig, bitte im Dashboard ansehen'].join('\n');
}
// Versand über das eigene Gmail-Konto an MAIL_TO (sonst an dasselbe Konto). Das Bild wird nicht eingebettet, damit kein Fremdserver das Öffnen sieht.
export async function mailOut(subject, html) {
  const { createTransport } = await import('nodemailer'); const t = createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: 465, secure: true, connectionTimeout: 20000, auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } });
  try { await t.sendMail({ from: { name: 'Resell Radar', address: process.env.MAIL_USER }, to: process.env.MAIL_TO || process.env.MAIL_USER, subject, html: `<div style="font:16px/1.5 sans-serif">${html.replace(/\n/g, '<br>')}</div>`, text: html.replace(/<a href="([^"]+)">([^<]+)<\/a>/g, '$2: $1').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') }); }
  catch (e) { throw new Error(`Mailversand fehlgeschlagen (${e.code || 'Fehler'})`); } finally { t.close(); } // Originalmeldung kann die Adresse enthalten
}
export const subject = (o, dropped) => `${dropped ? 'Preis gesenkt' : o.eval.status === 'confirmed' ? (o.eval.top ? 'Top-Deal' : 'Deal') : 'Bitte prüfen'}: +${eur(o.eval.profit)}, ${clean(o.title, 80)}`;
export const send = (o, dropped) => mailOut(subject(o, dropped), message(o, dropped));
export const due = (o, notified, s) => { const e = o.eval; if (e.untrusted) return false; const want = e.status === 'confirmed' || (e.status === 'potential' && (e.hot || s.notifyCandidates)); if (!want) return false; const n = notified[o.id]; if (!n) return 'neu'; return e.cost <= n.cost * 0.95 ? 'gesenkt' : n.st !== 'confirmed' && e.status === 'confirmed' ? 'neu' : false; };
