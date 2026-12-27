// Kleinanzeigen-Suchaufträge. Die Liste selbst ist privat und liegt nur verschlüsselt in den Einstellungen (strategy.searches).
// Höchstpreise entstehen aus reBuy-Ankaufspreisen. Ohne Preisquelle gibt es nur einen Suchbereich, kein Kauflimit.
import { calc, norm } from '../web/lib/core.js';
const list = (cfg) => (cfg?.strategy?.searches || []).map((x) => ({ ...x, re: x.re ? new RegExp(x.re, 'i') : null, not: x.not ? new RegExp(x.not, 'i') : null }));
const link = (s, lo, hi) => { const w = s.query.toLowerCase().replace(/ö/g, 'oe').replace(/ä/g, 'ae').replace(/ü/g, 'ue').replace(/[^a-z0-9]+/g, '-'); const [slug, id] = (s.c || '').split(':'); return id ? `https://www.kleinanzeigen.de/s-${slug}/preis:${lo}:${hi}/${w}/k0c${id}` : `https://www.kleinanzeigen.de/s-preis:${lo}:${hi}/${w}/k0`; };
/** Höchstpreis aus dem oberen Bereich der Varianten; jede einzelne Anzeige wird danach nach ihrer genauen Variante bewertet. */
export function plan({ market, cfg, state }) {
  const s = cfg.settings, items = Object.values(market.rebuy?.items || {}); const st = state.kaStats || {};
  return list(cfg).map((x) => {
    const v = x.re ? items.filter((p) => x.re.test(p.name) && !x.not?.test(p.name)).map((p) => calc({ price: 0, ship: s.defaultBuyShipping, value: p.buy[2] / 100, channel: 'rebuy', cat: p.cat }, s).maxBuy).filter((n) => n > 0).sort((a, b) => a - b) : [];
    const max = v.length ? Math.floor(Math.min(x.cap || 1e9, v[Math.floor((v.length - 1) * 0.8)])) : null; const kind = x.limit ? 'vorgabe' : max >= 10 ? 'berechnet' : 'offen'; const hi = x.limit || (max >= 10 ? max : 50); const lo = Math.max(10, Math.floor(hi * (x.limit ? 0.5 : 0.3))); const n = st[x.id] || { n: 0, known: 0, hit: 0 };
    const tip = x.re && kind === 'offen' ? 'reBuy zahlt dafür zu wenig, lohnt sich nur bei belegtem eBay-Verkauf' : n.hit ? 'Bringt Treffer: behalten' : n.n >= 25 && n.known / n.n < 0.2 && kind === 'berechnet' ? 'Viele unpassende Anzeigen: enger fassen' : n.n >= 40 && !n.hit && kind !== 'offen' ? 'Bisher ohne Treffer: verzichtbar' : 'Sammelt noch Daten';
    return { id: x.id, prio: x.prio, name: x.query + (x.ttb ? ' TTB' : ''), kind, max: kind === 'offen' ? null : hi, lo, hi, url: link(x, lo, hi), n: n.n, known: n.known, hit: n.hit, tip };
  });
}
export function countAds(state, offers, cfg) {
  const SEARCHES = list(cfg);
  const st = (state.kaStats ||= {}); for (const o of offers) { if (o.shop !== 'Kleinanzeigen') continue; const t = ` ${norm(o.title)} `; const byMail = o.search && SEARCHES.filter((x) => norm(x.query).startsWith(norm(o.search))).sort((a, b) => a.query.length - b.query.length)[0]; const best = byMail || SEARCHES.filter((x) => norm(x.query).split(' ').every((w) => t.includes(w))).sort((a, b) => b.query.length - a.query.length)[0]; if (!best) continue; const k = (st[best.id] ||= { n: 0, known: 0, hit: 0 }); k.n++; if (!o.eval.noMatch) k.known++; if (['confirmed', 'potential', 'negotiate'].includes(o.eval.status)) k.hit++; }
}
