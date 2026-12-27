import { get, sleep, unxml, text, hash, guessCat, clean, httpsUrl } from '../util.mjs';
import { parseEuro } from '../../web/lib/core.js';
export function parseRss(xml) {
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map((i) => {
    const title = unxml(i.match(/<title>([\s\S]*?)<\/title>/)?.[1]).replace(/^\s*\d+°\s*-?\s*/, ''); const m = i.match(/<pepper:merchant([^>]*)\/>/)?.[1] || '';
    const url = unxml(i.match(/<link>([\s\S]*?)<\/link>/)?.[1]).split('?')[0];
    const p = m.match(/price="([^"]+)"/)?.[1]; const price = p ? parseEuro(unxml(p)) : null;
    const image = i.match(/<media:content[^>]*url="([^"]+)"/)?.[1] || null; const body = text(i.match(/<description>([\s\S]*?)<\/description>/)?.[1]);
    const free = /versandkostenfrei|kostenlose[rn]? versand|gratis versand|inkl\.? versand/i.test(body);
    return { id: hash(url), source: 'mydealz', shop: unxml(m.match(/name="([^"]+)"/)?.[1]) || 'mydealz', title, url, image, price, ship: free ? 0 : null, shipKnown: free, cat: guessCat(title), cond: /gebraucht|refurb|generalüberholt|zustand (sehr )?gut|b-ware/i.test(title) ? 'Gebraucht (laut Deal)' : 'Neu (laut Deal)', published: new Date(unxml(i.match(/<pubDate>([\s\S]*?)</)?.[1])).toISOString() };
  }).filter((o) => o.price > 0 && httpsUrl(o.url)).map((o) => ({ ...o, title: clean(o.title), shop: clean(o.shop, 60) }));
}
export async function fetchMydealz({ state, settings, cfg, log }) {
  const GROUPS = cfg.strategy?.groups || []; // privat
  const c = state.cursors.mydealz || 0; const n = Math.min(GROUPS.length, Number(process.env.MYDEALZ_GROUPS) || 8); const urls = ['https://www.mydealz.de/rss', 'https://www.mydealz.de/rss/hot'];
  for (let i = 0; i < n; i++) urls.push(`https://www.mydealz.de/rss/gruppe/${GROUPS[(c + i) % GROUPS.length]}`);
  const out = new Map(); let ok = 0;
  for (const u of urls) {
    try { for (const o of parseRss(await (await get(u)).text())) out.set(o.id, { ...o, ship: o.ship ?? settings.defaultBuyShipping }); ok++; } catch (e) { log('error', `mydealz ${u.split('/').pop()}: ${e.message}`); }
    await sleep(800);
  }
  if (!ok) throw new Error('kein Feed erreichbar');
  state.cursors.mydealz = GROUPS.length ? (c + n) % GROUPS.length : 0;
  return { offers: [...out.values()], coverage: `Hauptfeeds + ${n} von ${GROUPS.length} Kategorien je Lauf` };
}
