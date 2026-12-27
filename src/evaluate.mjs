import { calc, isPreorder, splitBundle, junkWord, ebaySoldUrl, norm } from '../web/lib/core.js';
import { trust } from './trust.mjs';
import { priceSources, sold, watchMatch } from './price/index.mjs';

const FAKE = /replika|replica|proxy|fake|nachbau|1:1|custom made|reseal/i;

function valuations(offer, prep, cfg) {
  const out = [], reasons = []; const text = offer.title; const w = watchMatch(offer, cfg);
  if (w) { const v = sold.value(`w:${w.w.id}`, w.w.name, w.w.cat, cfg); const base = { key: `w:${w.w.id}`, product: w.w.name, cat: w.w.cat, typo: w.typo }; if (v?.value) out.push({ ...v, typo: w.typo }); else reasons.push(v?.reason || 'noch keine Verkaufsbelege für dieses Watchlist-Produkt'); out.watch = base; }
  for (const s of priceSources) {
    const v = prep[s.id] && s.value({ ...offer, title: text }, prep[s.id]); if (!v) continue;
    if (!v.value) { if (v.reason) reasons.push(v.reason); continue; }
    out.push(v); const own = sold.value(v.key, v.product, v.cat, cfg); if (own?.value) out.push(own);
  }
  return { list: out, reasons, watch: out.watch };
}

function bundle(offer, prep, cfg) {
  if (offer.source === 'shops' || offer.source === 'mydealz') return null;
  const parts = splitBundle(offer.title); const units = parts.reduce((s, p) => s + p.qty, 0); if (units < 2) return null;
  const items = []; for (const p of parts) { const v = valuations({ ...offer, title: p.text }, prep, cfg).list.sort((a, b) => b.verified - a.verified || a.value - b.value)[0]; if (v) items.push({ ...v, qty: p.qty }); }
  const n = items.reduce((s, i) => s + i.qty, 0); if (n < 2) return null; const ch = items.find((i) => i.channel === 'ebay') || items[0];
  return { key: 'bundle:' + items.map((i) => i.key).join('+'), kind: ch.kind, verified: items.every((i) => i.verified), channel: ch.channel, cat: items[0].cat, product: items.map((i) => `${i.qty}× ${i.product}`).join(' + '), value: items.reduce((s, i) => s + i.value * i.qty, 0), units: n, label: `Summe aus ${n} einzeln bewerteten Artikeln`, notes: units > n ? ['nicht alle Bestandteile bewertet, Rest mit 0 € angesetzt'] : [] };
}

// Private Anzeigen: Zustand, Vollständigkeit und Abholung aus Titel und Kurztext
const no = '(?<!\\b(?:kein|keine|keinen|keinerlei|nicht|ohne|nie)\\b[^.!,]{0,20})'; const re = (s) => new RegExp(no + '(?:' + s + ')', 'i');
const BROKEN = re('display ?(?:schaden|bruch|riss)|glasbruch|wasserschaden|(?:f[uü]r|an) bastler|als ersatzteil|\\bdefekt|startet nicht|l[aä]dt nicht|geht nicht (?:mehr )?an|funktioniert nicht'); const EMPTY = /(leere?|nur) (?:die )?(?:ovp|verpackung|karton|box|h[uü]lle)|ohne (?:ger[aä]t|inhalt|konsole)|leerkarton/i; const PART = /ohne (netzteil|ladeger[aä]t|ladekabel|akku|controller|joy-?cons?|dock|h[uü]lle|zubeh[oö]r|ovp)|unvollst[aä]ndig|fehlt|fehlen/i;
const zips = (s) => String(s?.pickupZips || '').match(/\d{2,5}/g) || [];
export function adText(offer, settings) {
  const t = `${offer.title}. ${offer.desc || ''}`; const block = [], flags = [], notes = []; if (BROKEN.test(t)) block.push('Defekt laut Anzeige'); if (EMPTY.test(t)) block.push('nur Verpackung oder ohne Inhalt'); const p = t.match(PART); if (p) flags.push(`Lieferumfang prüfen: ${p[0].toLowerCase()}`);
  const near = zips(settings), local = (t.match(/(?<!\d)\d{5}(?!\d)/g) || []).some((z) => near.some((n) => z.startsWith(n))), pick = /nur (?:an )?(?:selbst)?abhol|kein versand|nur abholung/i.test(t); if (local) notes.push('In deiner Nähe: Abholung möglich'); else if (pick) block.push('nur Abholung, nicht in deiner Nähe'); return { block, flags, notes, local };
}
export function evaluate(offer, prep, cfg) { const e = rate(offer, prep, cfg); if (offer.source === 'mail' && (e.noMatch || e.noValue)) { const a = adText(offer, cfg.settings), t = trust(offer, 1, 1, cfg.strategy?.shopTrust); const stop = [...a.block, ...t.stop][0]; e.flags = [...t.warn, ...a.flags, ...a.notes]; e.tips = t.tips; e.risk = stop || t.warn.length ? 'hoch' : 'mittel'; e.reason = stop || (e.noMatch ? 'Kein Marktpreis gefunden, bitte selbst ansehen' : e.reason) + (t.warn[0] ? `. Achtung: ${t.warn[0]}` : ''); } const w = watchMatch(offer, cfg)?.w; if (w?.limit) { const cost = Math.round((offer.price + (offer.ship || 0)) * 100) / 100; e.limit = w.limit; e.underLimit = cost <= w.limit; } return e; }
function rate(offer, prep, cfg) {
  const s = cfg.settings; const { list, reasons, watch } = valuations(offer, prep, cfg); const b = bundle(offer, prep, cfg); if (b) list.push(b);
  if (!list.length) return watch ? { status: 'rejected', key: watch.key, product: watch.product, cat: watch.cat, reason: reasons[0], noValue: true, soldUrl: ebaySoldUrl(watch.product) } : { status: 'rejected', reason: reasons[0] || 'Produkt nicht erkannt', noMatch: true };
  const scored = list.map((v) => ({ v, c: calc({ price: offer.price, ship: offer.ship, value: v.value, channel: v.channel, cat: v.cat, units: v.units || 1 }, s) }));
  const hasSold = scored.some((x) => x.v.kind === 'sold' && x.v.verified);
  // Echte Verkäufe schlagen Schätzungen. Ein fester Ankaufspreis ist eine Untergrenze und darf nur positiv wirken.
  const pool = hasSold ? scored.filter((x) => x.v.verified) : scored; pool.sort((x, y) => (y.v.verified && y.c.pass) - (x.v.verified && x.c.pass) || y.c.pass - x.c.pass || y.c.profit - x.c.profit);
  const { v, c } = pool[0]; const flags = [], block = [];
  if (offer.reserved) block.push('reserviert oder verkauft');
  if (offer.avail === 'no') block.push('ausverkauft'); if (offer.avail === 'gone') block.push('Anzeige nicht mehr vorhanden');
  if (junkWord(offer.title)) block.push('Defekt, Zubehör oder Gesuch');
  const txt = `${offer.title} ${offer.desc || ''}`; if (FAKE.test(txt)) block.push('Hinweis auf Fälschung oder Nachbau');
  const tr = trust(offer, c.cost, v.value, cfg.strategy?.shopTrust); block.push(...tr.stop); flags.push(...tr.warn); if (offer.source === 'mail') { const a = adText(offer, s); block.push(...a.block); flags.push(...a.flags); tr.note.push(...a.notes); }
  const pre = isPreorder(offer.title) || offer.avail === 'preorder'; if (pre) flags.push('Vorbestellung, Kapital bis zum Erscheinen gebunden');
  const old = offer.source === 'mydealz' && offer.published && Date.now() - Date.parse(offer.published) > 3 * 864e5; if (old) flags.push('Deal älter als 3 Tage, vermutlich abgelaufen');
  if (offer.seller && (offer.seller.n < 10 || offer.seller.pct < 97)) flags.push(`Verkäufer: ${offer.seller.n} Bewertungen, ${offer.seller.pct} % positiv`);
  if (!offer.shipKnown) flags.push('Einkaufsversand geschätzt'); if (!offer.cond) flags.push('Zustand nicht angegeben'); if (v.typo) flags.push('Tippfehler im Titel: weniger Konkurrenz, Modell prüfen');
  if (offer.avail !== 'yes') flags.push('Verfügbarkeit nicht automatisch geprüft'); flags.push(...(v.notes || []));
  const HARD = /Vorbestellung|Verkäufer|Speichergröße|Lieferumfang|streuen|nicht alle|älter als/; const isHard = (f) => tr.warn.includes(f) || HARD.test(f); const hard = flags.filter(isHard).length;
  const e = { key: v.key, product: v.product, cat: v.cat, kind: v.kind, verified: v.verified, channel: v.channel, value: v.value, label: v.label, evUrl: v.url, evAt: v.at, n: v.n ?? null, perWeek: v.perWeek ?? null, active: v.active ?? null, activeDays: v.activeDays ?? null, trend: v.trend ?? null, units: v.units || 1, ...c, flags, tips: tr.tips, trustNote: tr.note, untrusted: tr.warn.length > 0, soldUrl: ebaySoldUrl(v.product.replace(/\[.*?\]|\((DE|EN|JP)\)/g, '').trim() + (/\(DE\)$/.test(v.product) ? ' deutsch' : '')) };
  e.risk = block.length || hard >= 2 ? 'hoch' : hard || !v.verified || offer.avail !== 'yes' ? 'mittel' : 'niedrig';
  if (block.length) return { ...e, status: 'rejected', reason: block[0] };
  if (c.pass) {
    const ok = v.verified && offer.avail === 'yes' && !hard && offer.cond;
    if (ok) return { ...e, status: 'confirmed', top: c.perUnit >= s.topProfit };
    const why = !v.verified ? 'Verkaufspreis nur geschätzt' : offer.avail !== 'yes' ? 'Preis belegt, Verfügbarkeit bitte selbst prüfen' : !offer.cond ? 'Zustand nicht angegeben' : flags.find(isHard);
    return { ...e, status: 'potential', hot: v.verified && offer.avail !== 'yes' && !hard, reason: why };
  }
  const reason = c.profit < 0 ? `Verlust von ${Math.abs(c.profit).toFixed(2).replace('.', ',')} €` : c.roi < s.minRoi ? `Rendite nur ${c.roi.toFixed(0)} %` : `nur ${c.profit.toFixed(2).replace('.', ',')} € Gewinn`;
  if (offer.nego && c.maxBuy > 0 && offer.price <= c.maxBuy * (1 + s.negotiateMax / 100)) return { ...e, status: 'negotiate', reason: `${reason}; ab ${c.maxBuy.toFixed(2).replace('.', ',')} € lohnend` };
  return { ...e, status: 'rejected', reason };
}
export const dupKey = (o, e) => `${e.key}|${o.price}|${norm(o.title).slice(0, 40)}`;
