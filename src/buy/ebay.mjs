// Offizielle eBay Browse API (kostenloses Entwicklerkonto). Liefert nur AKTIVE Angebote, keine Verkaufsdaten.
import { get, hash, guessCat, sleep } from '../util.mjs';
export const ebayReady = () => !!(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET);
const drop = (s) => (s.length > 6 ? s.slice(0, 3) + s.slice(4) : s); // einfacher Tippfehler: ein Buchstabe fehlt
export function queries(cfg, auto = []) {
  const q = auto.map((a) => [a.q, a.cat]); for (const w of cfg.watch.filter((x) => x.on !== false)) { q.push([w.name.replace(/[!/]/g, ' '), w.cat]); }
  for (const w of cfg.watch.filter((x) => x.on !== false)) { const long = w.name.split(' ').find((x) => /^[a-z]{7,}$/i.test(x)); if (long) q.push([w.name.replace(long, drop(long)), w.cat]); }
  for (const d of cfg.strategy?.discovery || []) q.push([d, null]); return q;
}
export function mapItem(i, cat) {
  if (!i || typeof i.title !== 'string' || !/^https:\/\/([\w-]+\.)*ebay\.(de|com)\//.test(i.itemWebUrl || '')) return null;
  const v = Number(i.price?.value); if (!(v > 0) || i.price.currency !== 'EUR') return null;
  const opt = (i.shippingOptions || []).map((s) => (s.shippingCost ? Number(s.shippingCost.value) : null)).filter((x) => x != null);
  return { id: hash('ebay' + (i.legacyItemId || i.itemId)), source: 'ebay', shop: 'eBay', title: i.title, url: i.itemWebUrl, image: i.image?.imageUrl || null, price: v, ship: opt.length ? Math.min(...opt) : null, shipKnown: opt.length > 0,
    cat: cat || guessCat(i.title), cond: i.condition || null, published: i.itemCreationDate || null, nego: (i.buyingOptions || []).includes('BEST_OFFER'), seller: i.seller ? { pct: Number(i.seller.feedbackPercentage), n: Number(i.seller.feedbackScore) } : null, avail: 'yes' };
}
let tok;
async function token() {
  if (tok?.exp > Date.now()) return tok.t;
  const r = await get('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope') });
  const j = await r.json(); tok = { t: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 }; return tok.t;
}
export async function fetchEbay({ state, settings, cfg, log }) {
  const day = new Date().toISOString().slice(0, 10); const u = (state.ebayUsage?.day === day ? state.ebayUsage : (state.ebayUsage = { day, n: 0 }));
  const qs = queries(cfg, state.autoWatch); const per = Math.min(14, 4500 - u.n); if (per <= 0) { log('info', 'eBay: Tageskontingent geschont, Pause bis morgen'); return { offers: [], coverage: 'Tageskontingent erreicht' }; }
  const c = state.cursors.ebay || 0; const t = await token(); const out = new Map(); let fail = 0;
  for (let i = 0; i < per; i++) {
    const [q, cat] = qs[(c + i) % qs.length]; u.n++;
    const url = 'https://api.ebay.com/buy/browse/v1/item_summary/search?' + new URLSearchParams({ q, sort: 'newlyListed', limit: '100', filter: 'buyingOptions:{FIXED_PRICE|BEST_OFFER},itemLocationCountry:DE,priceCurrency:EUR,price:[5..400]' });
    try { const j = await (await get(url, { headers: { authorization: `Bearer ${t}`, 'x-ebay-c-marketplace-id': 'EBAY_DE' } })).json(); for (const it of j.itemSummaries || []) { const o = mapItem(it, cat); if (o) out.set(o.id, { ...o, ship: o.ship ?? settings.defaultBuyShipping }); } }
    catch (e) { if (++fail >= 4) throw e; log('error', `eBay "${q}": ${e.message}`); }
    await sleep(120);
  }
  state.cursors.ebay = (c + per) % qs.length; return { offers: [...out.values()], coverage: `${per} von ${qs.length} Suchen je Lauf, ${u.n} API-Aufrufe heute` };
}
