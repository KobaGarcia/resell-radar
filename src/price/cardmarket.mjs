import { get } from '../util.mjs';
const B = 'https://downloads.s3.cardmarket.com/productCatalog'; const GAMES = [6, 18, 19, 21, 17];
/** Lädt einmal täglich die offiziell veröffentlichten Cardmarket-Dateien und führt die Handelsaktivität fort. */
export async function refreshMarket(old, log) {
  const today = new Date().toISOString().slice(0, 10);
  if (old?.date === today) return old;
  const m = { date: today, createdAt: null, products: [], sets: old?.sets || [], act: {} };
  await Promise.all(GAMES.map(async (g) => {
    const [pl, pg] = await Promise.all([get(`${B}/productList/products_nonsingles_${g}.json`, { timeout: 60000 }).then((r) => r.json()), get(`${B}/priceGuide/price_guide_${g}.json`, { timeout: 60000 }).then((r) => r.json())]);
    if (g === 6) m.createdAt = pg.createdAt; const pm = new Map(pg.priceGuides.map((p) => [p.idProduct, p]));
    for (const p of pl.products) { if (/coins/i.test(p.categoryName)) continue; const q = pm.get(p.idProduct); if (!q || (!q.trend && !q.avg)) continue; m.products.push({ id: p.idProduct, game: g, name: p.name, cat: p.categoryName, low: q.low, avg: q.avg, trend: q.trend }); }
  }));
  // Unvollständige Antwort: alte Preise behalten statt überschreiben
  if (m.products.length < Math.max(100, (old?.products?.length || 0) * 0.5) || m.products.some((p) => ![p.low, p.avg, p.trend].every((x) => x == null || (Number.isFinite(x) && x >= 0)))) throw new Error('Cardmarket-Datei unvollständig oder fehlerhaft');
  try { const [de, en] = await Promise.all(['de', 'en'].map((l) => get(`https://api.tcgdex.net/v2/${l}/sets`).then((r) => r.json()))); const e = new Map(en.map((s) => [s.id, s.name])); m.sets = en.map((s) => [s.id, de.find((d) => d.id === s.id)?.name || s.name, e.get(s.id)]); } catch (x) { log('error', `TCGdex: ${x.message}`); }
  // Trend/Durchschnitt ändern sich bei Cardmarket durch Verkäufe. Tage mit Änderung = abgeleitete Aktivität, keine Stückzahl.
  const prev = new Map((old?.products || []).map((p) => [p.id, p]));
  for (const p of m.products) { const o = prev.get(p.id); const h = old?.act?.[p.id] || ''; if (o) m.act[p.id] = (h + (o.trend !== p.trend || o.avg !== p.avg ? '1' : '0')).slice(-30); }
  log('info', `Marktdaten aktualisiert: ${m.products.length} versiegelte Produkte (Cardmarket ${String(m.createdAt).slice(0, 10)})`);
  return m;
}
import { buildIndex, matchCardmarket, isPreorder } from '../../web/lib/core.js';
export const cardmarket = {
  id: 'cardmarket', name: 'Cardmarket-Preisdateien (Sammelkarten)', kind: 'Verkaufsdurchschnitt', ready: () => true,
  async refresh({ market, log }) { const m = await refreshMarket(market.cm, log); market.cm = m; return { coverage: `${m.products.length} versiegelte Produkte aus 5 Spielen, Stand ${m.date}`, items: m.products.length }; },
  prepare({ market }) { return market.cm ? { ix: buildIndex(market.cm.products, market.cm.sets), act: market.cm.act, date: market.cm.date } : null; },
  value(offer, c) {
    if (!c || (Date.now() - Date.parse(c.date)) > 4 * 864e5) return { reason: 'Cardmarket-Daten veraltet' };
    const m = matchCardmarket(offer.title, c.ix, offer.vendor); if (!m.product) return { reason: m.reason };
    const p = m.product; if (!p.trend || !p.avg || !p.low) return { reason: 'zu wenige Cardmarket-Daten' };
    const v = Math.min(p.avg, p.trend, p.low * 1.1); const act = c.act[p.id] || ''; const notes = ['Durchschnitt über alle Sprachen, Stückzahl nicht veröffentlicht'];
    if (Math.abs(p.avg / p.trend - 1) > 0.3) notes.push('Durchschnitt und Trend weichen stark ab');
    if (isPreorder(offer.title)) notes.push('Vorbestellung: Preis kann bis zum Erscheinen fallen');
    return { key: `cm:${p.id}:${m.lang || '?'}`, kind: 'estimate', verified: false, channel: 'cardmarket', cat: 'Sammelkarten', product: p.name + (m.lang ? ` (${m.lang})` : ''), value: Math.round(v * 100) / 100, label: `Cardmarket: Schnitt ${p.avg} €, Trend ${p.trend} €, ab ${p.low} €`, url: `https://www.cardmarket.com/de/${{ 6: 'Pokemon', 18: 'OnePiece', 19: 'Lorcana', 21: 'StarWarsUnlimited', 17: 'Digimon' }[p.game]}/Products/Search?searchString=${encodeURIComponent(p.name.replace(/\[.*?\]/g, '').trim())}`, at: c.date,
      activeDays: act.length >= 5 ? `${[...act].filter((x) => x === '1').length} von ${act.length}` : null, active: act.length >= 5 ? [...act].filter((x) => x === '1').length / act.length : null, notes };
  },
};
