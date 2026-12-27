// Ankaufspreise von den öffentlichen reBuy-Ankaufseiten (Kategorieseiten, laut robots.txt erlaubt; keine Suche, keine API).
import { get, sleep } from '../util.mjs';
import { indexModels, matchModel } from '../../web/lib/core.js';
export function parseRebuy(html) {
  const t = html.replace(/&quot;/g, '"'); const out = []; const re = /\{"clean_cover_path"/g; let m;
  while ((m = re.exec(t))) {
    let d = 0, s = false, j = m.index;
    for (; j < t.length; j++) { const c = t[j]; if (s) { if (c === '\\') j++; else if (c === '"') s = false; } else if (c === '"') s = true; else if (c === '{') d++; else if (c === '}' && --d === 0) break; }
    try { const p = JSON.parse(t.slice(m.index, j + 1)); if (p.name && /^\w+$/.test(String(p.id)) && [1, 2, 3, 4].every((g) => p[`purchase_a${g}_price`] == null || Number.isFinite(p[`purchase_a${g}_price`])) && p.allowed_purchase !== false) out.push({ id: p.id, name: p.name, ean: p.identifiers_ean?.[0] || null, buy: [1, 2, 3, 4].map((g) => p[`purchase_a${g}_price`] || 0), qty: [1, 2, 3, 4].map((g) => p[`variant_a${g}_quantity`] || 0), sell: [1, 2, 3, 4].map((g) => p[`sale_a${g}_price`] || 0), slug: p.category_sanitized_name }); } catch { /* unvollständiger Datensatz */ }
  }
  return out;
}
export const rebuy = {
  id: 'rebuy', name: 'reBuy-Ankaufspreise', kind: 'Ankauf', ready: () => true,
  async refresh({ market, cfg, log, budget = Number(process.env.REBUY_PAGES) || (market.rebuy?.lastFull ? 12 : 24) }) {
    const r = (market.rebuy ||= { items: {}, cur: { c: 0, p: 1 }, pages: {} }); let pages = 0, n = 0, i = 0; const CATS = cfg.strategy?.rebuyCats || []; if (!CATS.length) throw new Error('keine Kategorien in den Einstellungen'); if (r.cur.c >= CATS.length) r.cur = { c: 0, p: 1 };
    while (i++ < budget) {
      const [path, cat] = CATS[r.cur.c]; const got = parseRebuy(await (await get(`https://www.rebuy.de/verkaufen/${path}${r.cur.p > 1 ? `?page=${r.cur.p}` : ''}`)).text()); pages++;
      if (!got.length) { if (r.cur.p === 1) log('error', `reBuy: Kategorie ${path} ohne lesbare Daten`); r.pages[path] = r.cur.p - 1; r.cur = { c: (r.cur.c + 1) % CATS.length, p: 1 }; if (r.cur.c === 0) r.lastFull = new Date().toISOString(); await sleep(1000); continue; }
      const t = Date.now();
      for (const g of got) {
        if (!g.buy.some(Boolean)) continue; const o = r.items[g.id];
        // Bestandsrückgang je Zustand zwischen zwei Abrufen = abgeleitete Verkäufe
        const drop = o ? g.qty.reduce((s, q, k) => s + Math.max(0, (o.qty[k] || 0) - q), 0) : 0;
        r.items[g.id] = { ...g, cat, path, t, since: o?.since || t, sold: (o?.sold || 0) + drop, days: undefined }; n++;
      }
      r.cur.p++; await sleep(1000);
    }
    for (const [k, v] of Object.entries(r.items)) if (Date.now() - v.t > 7 * 864e5) delete r.items[k];
    return { coverage: `${Object.keys(r.items).length} Geräte im Katalog, ${pages} Seiten in diesem Lauf (${CATS[r.cur.c][0]}, Seite ${r.cur.p})`, items: n };
  },
  prepare({ market }) { const fresh = Object.values(market.rebuy?.items || {}).filter((p) => Date.now() - p.t < 4 * 864e5); return indexModels(fresh); },
  value(offer, idx) {
    if (/mydealz/.test(offer.source) && /\b(tarif|vertrag|mtl)\b/i.test(offer.title)) return null;
    if (offer.cat === 'Sammelkarten' || offer.cat === 'LEGO') return null;
    const m = matchModel(offer.title, idx); if (!m.product) return { reason: m.reason };
    const p = m.product; const isNew = /^neu|brandneu/i.test(offer.cond || '') || /\b(neu|ovp|originalverpackt)\b/i.test(offer.title); const g = isNew ? 1 : 2; // Index: A2 bei Neuware, A3 bei Gebrauchtem
    const cents = p.buy[g]; if (!cents) return { reason: 'kein Ankaufspreis für diesen Zustand' };
    const days = Math.max(1, (p.t - p.since) / 864e5);
    return { key: `rb:${p.id}`, kind: 'buyback', verified: true, channel: 'rebuy', cat: p.cat, product: p.name, value: cents / 100, label: `reBuy zahlt ${(cents / 100).toFixed(2).replace('.', ',')} € (Zustand A${g + 1})`, url: `https://www.rebuy.de/verkaufen/${p.path || ''}`, at: new Date(p.t).toISOString(), ean: p.ean,
      perWeek: days >= 2 ? Math.round(p.sold / days * 70) / 10 : null, retail: p.sell[g] / 100 || null, notes: [...(m.vague ? ['Speichergröße nicht genannt, günstigste Variante angesetzt'] : []), 'Auszahlung erst nach Prüfung durch reBuy; Ankauf laut AGB nur von Privatpersonen'] };
  },
};
