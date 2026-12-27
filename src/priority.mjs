import { calc, normModel, COLORS } from '../web/lib/core.js';
const ACC = /controller|joy.?con|dock|ladestation|ladeger|kabel|headset|lenkrad|kamera f|fernbedienung|armband|h[uü]lle|tastatur|pencil|move/i;
/** Punkte 0-100 aus Nachfrage, Umschlag und bisherigen Gewinnchancen. Fehlende Werte zählen 0, sie werden nicht geschätzt. */
export function prioritize({ state, market, cfg }) {
  const s = cfg.settings, pref = cfg.strategy?.prefer || []; const st = state.stats;
  for (const o of Object.values(state.offers)) { const e = o.eval; if (!e.key || e.noValue) continue; const k = (st[e.key] ||= { name: e.product, cat: e.cat, ids: {}, n: 0, hit: 0, best: null }); k.t = Date.now(); if (!k.ids[o.id]) { k.ids[o.id] = 1; k.n++; } if (['confirmed', 'potential'].includes(e.status) && k.ids[o.id] < 2) { k.ids[o.id] = 2; k.hit++; } if (k.best == null || e.profit > k.best) k.best = e.profit; k.perWeek = e.perWeek; k.active = e.active; }
  for (const [k, v] of Object.entries(st)) { if (Date.now() - v.t > 60 * 864e5) { delete st[k]; continue; } const ids = Object.keys(v.ids); if (ids.length > 60) for (const i of ids.slice(0, -60)) delete v.ids[i]; v.score = score(v.perWeek, v.active, v.hit, v.n, v.best); }
  for (const o of Object.values(state.offers)) o.eval.prio = st[o.eval.key]?.score ?? 0;
  // Automatische Watchlist: Geräte mit belegtem Ankaufspreis, sortiert nach abgeleiteter Nachfrage und bisherigen Treffern
  const seen = new Map();
  for (const p of Object.values(market.rebuy?.items || {})) {
    const pay = p.buy[2] / 100; if (/airpods/i.test(p.name) || pay < 25 || pay > 300 || ACC.test(p.name.replace(/\[[^\]]*\]/g, ' '))) continue;
    const q = normModel(p.name.replace(/\[[^\]]*\]/g, ' ')).replace(/\b(dual sim|\w*(?:blau|gruen|grau|rot|weiss|schwarz))\b/g, ' ').split(' ').filter((w) => w && !COLORS.has(w)).join(' ');
    const days = (p.t - p.since) / 864e5; const wk = days >= 1 ? p.sold / days * 7 : 0; const stock = p.qty.reduce((a, b) => a + b, 0); const h = st[`rb:${p.id}`]; const c = calc({ price: 0, ship: s.defaultBuyShipping, value: pay, channel: 'rebuy', cat: p.cat }, s);
    const x = seen.get(q); const row = { q, cat: p.cat, key: `rb:${p.id}`, pay, max: c.maxBuy, wk: Math.round(wk * 10) / 10, stock, hit: h?.hit || 0, score: score(wk, null, h?.hit || 0, h?.n || 0, h?.best) + Math.min(10, Math.log10(1 + stock) * 4) + (c.maxBuy >= (pref[0] ?? 0) && c.maxBuy <= (pref[1] ?? 0) ? 10 : 0) + (p.sell?.[2] ? Math.min(20, p.buy[2] / p.sell[2] * 30) : 0) }; // hoher Ankaufanteil = realistischer erreichbarer Einkaufspreis; AirPods wegen vieler Fälschungen ausgenommen
    if (!x) seen.set(q, row); else { x.wk = Math.round((x.wk + row.wk) * 10) / 10; x.stock += stock; x.score = Math.max(x.score, row.score); if (row.pay < x.pay) { x.pay = row.pay; x.max = row.max; } }
  }
  state.autoWatch = [...seen.values()].filter((x) => x.max >= 10).sort((a, b) => b.score - a.score || b.stock - a.stock).slice(0, 40).map((x) => ({ ...x, score: Math.round(x.score) }));
}
export const score = (wk, active, hit, n, best) => Math.round(Math.min(45, wk != null && wk > 0 ? Math.log2(1 + wk) * 9 : (active || 0) * 30) + Math.min(35, n ? hit / n * 25 + Math.min(10, hit * 2) : 0) + Math.min(20, Math.max(0, best || 0)));
