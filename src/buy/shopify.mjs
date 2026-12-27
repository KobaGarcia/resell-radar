// Offizielle Atom-Feeds öffentlicher Shopify-Shops (/collections/all.atom, laut robots.txt erlaubt).
import { get, sleep, unxml, hash, guessCat, clean, httpsUrl } from '../util.mjs';
import { parseEuro } from '../../web/lib/core.js';
// Die Shopliste ist privat (strategy.shops): { host, name, ship: Versand DE oder null, free: versandfrei ab }
export function parseAtom(xml, shop, defShip) {
  const out = [];
  for (const e of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const title = unxml(e.match(/<title>([\s\S]*?)<\/title>/)?.[1]); const url = unxml(e.match(/<link[^>]*href="([^"]+)"/)?.[1]);
    const vendor = unxml(e.match(/<s:vendor>([\s\S]*?)<\/s:vendor>/)?.[1]); const img = e.match(/<img[^>]*src="([^"]+)"/)?.[1];
    const vars = [...e.matchAll(/<s:variant>[\s\S]*?<\/s:variant>/g)].map((m) => ({ id: m[0].match(/<id>([\s\S]*?)<\/id>/)?.[1] || '', t: unxml(m[0].match(/<title>([\s\S]*?)<\/title>/)?.[1]), cur: m[0].match(/currency="([A-Z]+)"/)?.[1], p: Number(m[0].match(/<s:price[^>]*>([\d.]+)/)?.[1]) }));
    let host = ''; try { host = new URL(httpsUrl(url)).host; } catch { /* unten verworfen */ } if (host.replace(/^www\./, '') !== shop.host.replace(/^www\./, '')) continue; // Links nur zum eigenen Shop
    for (const v of vars) {
      if (v.cur !== 'EUR' || !(v.p > 0)) continue;
      const free = shop.free && v.p >= shop.free; const multi = vars.length > 1;
      out.push({ id: hash(url + '|' + (multi ? v.t : '')), source: 'shops', shop: shop.name, title: clean(multi ? `${title} – ${v.t}` : title), url, image: img ? unxml(img) : null, vendor, multi,
        price: v.p, ship: free ? 0 : shop.ship ?? defShip, shipKnown: !!free || shop.ship != null, cat: guessCat(title + ' ' + vendor), cond: 'Neu (Händler)', published: unxml(e.match(/<published>([\s\S]*?)</)?.[1]) || null });
    }
  }
  return out;
}
async function collections(shop) {
  const sm = await (await get(`https://${shop.host}/sitemap.xml`)).text(); const out = new Set();
  for (const m of sm.matchAll(/<loc>([^<]*sitemap_collections[^<]*)<\/loc>/g)) { await sleep(600); const x = await (await get(unxml(m[1]))).text(); for (const c of x.matchAll(/<loc>https?:\/\/[^/]+\/collections\/([^<\/]+)<\/loc>/g)) out.add(c[1]); }
  return [...out].filter((h) => !/zubehor|zubehoer|sleeve|binder|ordner|toploader|wurfel|playmat|accessor|kleidung|gutschein/i.test(h)).slice(0, 150);
}
/** Jeder Kollektions-Feed zeigt nur 25 Artikel. Deshalb rotieren wir über die Kollektionen aus der Sitemap; ergiebige kommen öfter dran. */
export async function fetchShops({ state, settings, cfg, log, budget = Number(process.env.SHOP_FEEDS) || 10 }) {
  const cur = (state.cursors.shops ||= {}); const today = new Date().toISOString().slice(0, 10);
  const res = await Promise.all((cfg.strategy?.shops || []).map(async (shop) => {
    const c = (cur[shop.host] ||= { cols: {}, at: null }); const offers = []; let err = null; let done = 0;
    if (c.at !== today) try { const l = await collections(shop); c.cols = Object.fromEntries(['all', ...l].map((h) => [h, c.cols[h] || { t: 0, hits: 0 }])); c.at = today; } catch (e) { err = e.message; if (!c.cols.all) c.cols.all = { t: 0, hits: 0 }; }
    const now = Date.now(); const due = Object.entries(c.cols).sort((a, b) => (now - b[1].t) * (1 + Math.min(3, b[1].hits)) - (now - a[1].t) * (1 + Math.min(3, a[1].hits))).slice(0, budget);
    for (const [h, info] of due) {
      await sleep(1000); info.t = now;
      try { const got = parseAtom(await (await get(`https://${shop.host}/collections/${h}.atom`)).text(), shop, settings.defaultBuyShipping); for (const o of got) o.col = shop.host + '|' + h; offers.push(...got); done++; }
      catch (e) { if (e.status === 404) delete c.cols[h]; else { err = e.message; log('error', `Shop ${shop.name}: ${e.message}`); if (e.status === 429 || e.status === 403) break; } }
    }
    return { shop, offers, ok: done > 0, err, done, cols: c.cols };
  }));
  const map = new Map(); for (const r of res) for (const o of r.offers) map.set(o.id, o); const day = Date.now() - 864e5;
  const parts = res.map((r) => { const v = Object.values(r.cols); return { name: r.shop.name, ok: r.ok, items: r.offers.length, err: r.err, seen: v.filter((x) => x.t > day).length, total: v.length }; });
  if (!res.some((r) => r.ok)) throw new Error('kein Shop erreichbar');
  return { offers: [...map.values()], parts, coverage: `${parts.reduce((s, p) => s + p.seen, 0)} von ${parts.reduce((s, p) => s + p.total, 0)} Kollektionen in 24 h` };
}
/** Rückmeldung aus der Bewertung: Kollektionen mit Katalogtreffern bekommen Vorrang. */
export function creditShops(state, offers) { const n = {}; for (const o of offers) if (o.col && o.key) n[o.col] = (n[o.col] || 0) + 1; for (const [k, v] of Object.entries(n)) { const [h, c] = k.split('|'); const i = state.cursors.shops?.[h]?.cols?.[c]; if (i) i.hits = Math.round((i.hits + v / 5) * 50) / 100; } }
/** Prüft Bestand und Preis auf der Produktseite über die maschinenlesbaren Produktdaten (JSON-LD). */
export async function verifyShop(offer) {
  let html; try { html = await (await get(offer.url)).text(); } catch (e) { return { avail: e.status === 404 || e.status === 410 ? 'gone' : 'unknown', why: e.message }; }
  const a = [...new Set([...html.matchAll(/"availability"\s*:\s*"([^"]+)"/g)].map((m) => m[1].split(/[\\/]/).pop()))];
  const og = html.match(/property="og:price:amount"\s+content="([^"]+)"/)?.[1]; const price = og ? parseEuro(og) : null;
  if (!a.length) return { avail: 'unknown', price };
  if (a.every((x) => /InStock|LimitedAvailability/.test(x))) return { avail: 'yes', price };
  if (a.some((x) => /InStock/.test(x))) return { avail: 'unknown', price, why: 'nur einzelne Varianten verfügbar' };
  return { avail: a.some((x) => /PreOrder|BackOrder/.test(x)) ? 'preorder' : 'no', price };
}
