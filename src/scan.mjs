import { redact } from './secrets.mjs';
import { pathToFileURL } from 'node:url';
import { load, save, loadConfig } from './store.mjs';
import { buySources } from './buy/index.mjs';
import { creditShops } from './buy/shopify.mjs';
import { priceSources } from './price/index.mjs';
import { evaluate, dupKey } from './evaluate.mjs';
import { plan, countAds } from './searches.mjs';
import { track as trackTrial, summary } from './trial.mjs';
import { prioritize } from './priority.mjs';
import { due, send, notifyReady } from './notify.mjs';

export async function scan() {
  const t0 = Date.now(), now = new Date().toISOString(); const cfg = await loadConfig();
  const [state, market] = await Promise.all([load('state', {}), load('market', {})]);
  for (const k of ['cursors', 'offers', 'seen', 'notified', 'sources', 'stats']) state[k] ||= {}; for (const k of ['log', 'runs', 'history', 'autoWatch']) state[k] ||= [];
  const log = (lvl, raw) => { const msg = redact(raw); state.log.unshift({ t: new Date().toISOString(), lvl, msg }); if (process.env.VERBOSE !== '0') console.log(`[${lvl}] ${msg}`); };
  const ctx = { state, market, cfg, settings: cfg.settings, log };
  const track = async (s, role, fn) => {
    const st = (state.sources[s.id] ||= { fails: 0 }); Object.assign(st, { name: s.name, role, kind: s.kind || null });
    if (!s.ready()) { Object.assign(st, { status: 'setup', setup: s.setup }); return null; }
    const a = Date.now(); st.lastTry = now;
    if (st.pauseUntil > now) { st.status = 'paused'; return null; }
    try { const r = await fn(); Object.assign(st, { status: r.parts?.some((p) => !p.ok) ? 'partial' : 'ok', lastOk: now, err: null, fails: 0, ms: Date.now() - a, items: r.offers?.length ?? r.items, coverage: r.coverage, parts: r.parts || null, pauseUntil: null }); return r; }
    catch (e) { st.fails++; Object.assign(st, { status: 'error', err: redact(e.message), ms: Date.now() - a }); log('error', `${s.name}: ${e.message}`); if (st.fails >= 3) { st.pauseUntil = new Date(Date.now() + Math.min(12, 2 ** (st.fails - 3)) * 36e5).toISOString(); log('info', `${s.name}: Pause bis ${st.pauseUntil}`); } return null; }
  };
  const [bought] = await Promise.all([Promise.all(buySources.map((s) => track(s, 'Einkauf', () => s.fetch(ctx)))), Promise.all(priceSources.map((s) => track(s, 'Marktpreis', () => s.refresh(ctx))))]);
  const prep = {}; for (const s of priceSources) prep[s.id] = s.prepare(ctx);

  const fetched = new Map(); for (const r of bought) for (const o of r?.offers || []) fetched.set(o.id, o);
  let fresh = 0; const work = []; const freshIds = new Set();
  for (const o of fetched.values()) {
    const old = state.offers[o.id], seen = state.seen[o.id]; if (!seen) { fresh++; freshIds.add(o.id); } const first = seen?.[0] || now;
    const hist = old?.hist || (seen ? [[seen[0], seen[2]]] : []); if (!hist.length || hist.at(-1)[1] !== o.price) hist.push([now, o.price]);
    state.seen[o.id] = [first, now, o.price]; work.push({ ...o, first, last: now, hist: hist.slice(-12), avail: o.avail || (old && old.price === o.price ? old.avail : undefined), availAt: old?.availAt });
  }
  for (const o of Object.values(state.offers)) if (!fetched.has(o.id)) work.push(o);
  const rejects = {}; const results = [];
  // Verfügbarkeit verfällt nach 2 Stunden, damit auch wieder aufgefüllte Artikel auffallen
  for (const o of work) { if (o.availAt && Date.now() - Date.parse(o.availAt) > 2 * 36e5) { o.avail = undefined; o.availAt = undefined; } o.eval = evaluate(o, prep, cfg); results.push(o); }

  // Sicherheitsprüfung direkt an der Quelle, nur für Angebote, die rechnerisch taugen
  const src = Object.fromEntries(buySources.map((s) => [s.id, s])); let checks = 0; const old30 = Date.now() - 30 * 6e4;
  const todo = results.filter((o) => src[o.source]?.verify && ['confirmed', 'potential'].includes(o.eval.status) && !(Date.parse(o.availAt) > old30)).sort((a, b) => b.eval.profit - a.eval.profit).slice(0, 40);
  await Promise.all(Object.values(Object.groupBy(todo, (o) => o.shop)).map(async (list) => { for (const o of list) { const r = await src[o.source].verify(o); checks++; o.avail = r.avail; o.availAt = new Date().toISOString(); if (r.price && !o.multi && r.price !== o.price) { log('info', `Preis korrigiert ${o.price} → ${r.price}: ${o.title.slice(0, 60)}`); o.price = r.price; } o.eval = evaluate(o, prep, cfg); await new Promise((z) => setTimeout(z, 700)); } }));

  creditShops(state, results.map((o) => ({ col: o.col, key: o.eval.key })));
  const keep = {}; const dups = new Set(); const cut = Date.now() - 3 * 864e5; const counts = { confirmed: 0, potential: 0, negotiate: 0, rejected: 0 }; const ignored = new Set(cfg.ignored);
  results.sort((a, b) => (b.eval.profit ?? -1e9) - (a.eval.profit ?? -1e9) || a.first.localeCompare(b.first));
  for (const o of results) {
    const e = o.eval; if (Date.parse(o.last) < cut && !cfg.favorites.includes(o.id)) continue; if (ignored.has(o.id)) continue;
    // Mail- und API-Angebote gelten nur kurz als aktuell
    if (e.status !== 'rejected' && ['mail', 'ebay'].includes(o.source) && Date.now() - Date.parse(o.last) > 6 * 36e5) { o.avail = undefined; Object.assign(e, { status: e.status === 'confirmed' ? 'potential' : e.status, hot: false, reason: 'älter als 6 Stunden, Verfügbarkeit offen' }); }
    if (e.key) { const d = dupKey(o, e); if (dups.has(d) && e.status !== 'rejected') { e.status = 'rejected'; e.reason = 'Duplikat eines gelisteten Angebots'; } dups.add(d); }
    counts[e.status]++; if (e.status === 'rejected') rejects[e.reason.replace(/[\d.,]+ €|\d+ %|\(.*\)/g, '…')] = (rejects[e.reason.replace(/[\d.,]+ €|\d+ %|\(.*\)/g, '…')] || 0) + 1;
    if (!e.noMatch || o.source === 'mail' || cfg.favorites.includes(o.id)) keep[o.id] = o;
    if (['confirmed', 'potential'].includes(e.status)) { const h = state.history.find((x) => x.id === o.id); if (!h) state.history.unshift({ id: o.id, t: now, title: o.title, url: o.url, shop: o.shop, cost: e.cost, profit: e.profit, status: e.status, key: e.key }); else if (h.status !== e.status || h.cost !== e.cost) Object.assign(h, { status: e.status, cost: e.cost, profit: e.profit }); }
  }
  for (const h of state.history) if (!h.end && !['confirmed', 'potential'].includes(keep[h.id]?.eval.status)) { h.end = now; h.endWhy = keep[h.id]?.eval.reason || 'nicht mehr gelistet'; } else if (h.end && ['confirmed', 'potential'].includes(keep[h.id]?.eval.status)) { delete h.end; delete h.endWhy; }
  state.offers = keep; prioritize({ state, market, cfg });
  for (const [k, v] of Object.entries(state.seen)) if (Date.parse(v[1]) < Date.now() - 21 * 864e5) delete state.seen[k];

  let sent = 0; const sentDelays = []; const ready = notifyReady(); state.notify = { ready, last: state.notify?.last || null };
  if (ready) for (const o of Object.values(keep).filter((x) => due(x, state.notified, cfg.settings)).slice(0, 10)) { try { await send(o, due(o, state.notified, cfg.settings) === 'gesenkt'); state.notified[o.id] = { cost: o.eval.cost, t: now, st: o.eval.status }; state.notify.last = now; sent++; sentDelays.push(Math.round((Date.now() - Date.parse(o.first)) / 6e3) / 10); } catch (e) { log('error', e.message); break; } }
  for (const [k, v] of Object.entries(state.notified)) if (Date.parse(v.t) < Date.now() - 60 * 864e5) delete state.notified[k];

  const run = { t: now, ms: Date.now() - t0, fetched: fetched.size, fresh, checks, sent, ...counts }; state.runs.unshift(run); state.runs.length = Math.min(state.runs.length, 200); state.log.length = Math.min(state.log.length, 200); state.history.length = Math.min(state.history.length, 400);
  countAds(state, results.filter((o) => freshIds.has(o.id)), cfg); state.searches = plan({ market, cfg, state });
  trackTrial(state, { now, run, newOffers: results.filter((o) => freshIds.has(o.id)), bySource: state.sources, sentDelays }); state.trialSummary = summary(state, cfg);
  state.rejects = Object.fromEntries(Object.entries(rejects).sort((a, b) => b[1] - a[1]).slice(0, 25)); state.updatedAt = new Date().toISOString(); state.v = 1; delete state.defaults;
  await Promise.all([save('state', state), save('market', market)]);
  // GitHub-Protokolle können öffentlich sein: dort keine Zahlen und keine Fehlertexte
  console.log(process.env.GITHUB_ACTIONS ? 'Suchlauf fertig' : `Fertig in ${(run.ms / 1000).toFixed(0)} s: ${run.fetched} Angebote (${fresh} neu), ${counts.confirmed} bestätigt, ${counts.potential} potenziell, ${counts.negotiate} Verhandlung, ${checks} Verfügbarkeitsprüfungen, ${sent} Meldungen`);
  return { state, run };
}
const crash = (e) => { console.error(process.env.GITHUB_ACTIONS ? `Suchlauf fehlgeschlagen (${String(e?.code || e?.name || 'Fehler').replace(/[^\w-]/g, '').slice(0, 40)})` : redact(e?.stack)); process.exit(1); };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { process.on('uncaughtException', crash); process.on('unhandledRejection', crash); scan().then(() => process.exit(0), crash); }
