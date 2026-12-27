// Marktpreisquellen. Neue Quelle: Objekt mit id, name, refresh(ctx), prepare(ctx), value(offer, prepared) hinzufügen.
import { rebuy } from './rebuy.mjs';
import { cardmarket } from './cardmarket.mjs';
import { matchWatch, soldStats } from '../../web/lib/core.js';
/** Eigene, belegte Vergleichsverkäufe. Gelten für jedes künftige Angebot desselben Produkts. */
export const sold = {
  id: 'sold', name: 'Eigene Verkaufsbelege (eBay verkauft)', kind: 'Verkäufe',
  value(key, name, cat, cfg) {
    const e = cfg.evidence[key]; if (!e?.items?.length) return null; const s = soldStats(e.items, cfg.settings.evidenceDays); if (!s.n) return { reason: 'Verkaufsbelege älter als 30 Tage' };
    return { key, kind: 'sold', verified: s.n >= cfg.settings.minSales, channel: 'ebay', cat, product: name, value: s.conservative, n: s.n, perWeek: s.perWeek, trend: s.trend, label: `${s.n} Verkäufe in ${cfg.settings.evidenceDays} Tagen, Median ${s.median} €`, url: null, at: s.newest, spread: s.spread, notes: [...(s.n < cfg.settings.minSales ? [`erst ${s.n} von ${cfg.settings.minSales} nötigen Vergleichsverkäufen`] : []), ...(s.spread > 0.5 ? ['Verkaufspreise streuen stark'] : [])] };
  },
};
export const watchMatch = (offer, cfg) => { for (const w of cfg.watch) { if (w.on === false) continue; const m = matchWatch(offer.title, w); if (m) return { w, ...m }; } return null; };
export const priceSources = [rebuy, cardmarket];
