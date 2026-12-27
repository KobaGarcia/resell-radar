import * as B from './backend.js';
import { CATEGORIES, DEFAULT_SETTINGS, parseSold, soldStats, junkWord, norm, ebaySoldUrl, aiPrompt } from './lib/core.js';

// ---------- Helfer ----------
const $ = (s, r = document) => r.querySelector(s); const main = $('#main'), sheet = $('#sheet');
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => (n == null || !Number.isFinite(Number(n)) ? 0 : Number(n)); // Zahlen aus den Daten nie als Text einsetzen
const eur = (v, short) => { const n = v == null ? null : Number(v); return n == null || Number.isNaN(n) ? 'unbekannt' : n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: short && Number.isInteger(n) ? 0 : 2 }); };
const url = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username ? h(x.href) : '#'; } catch { return '#'; } };
const ago = (t) => { if (!t) return 'noch nie'; const m = Math.round((Date.now() - Date.parse(t)) / 6e4); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 2880 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} Tagen`; };
const when = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const de = (x) => String(x).replace('.', ',');
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.i); toast.i = setTimeout(() => t.classList.remove('on'), 3500); };
// Felder, die als Zahl angezeigt werden, müssen Zahlen sein. So kann dort nie HTML landen.
const NUM = new Set('price ship profit roi cost value fees feePct sellShip pack buffer perUnit maxBuy target units n perWeek active limit prio lo hi max hit known pay wk stock score best items seen total ms fetched fresh checks confirmed potential negotiate rejected sent runs gapMin matchPct pricePct provenPct shipPct condPct mail mailMatched hits mailMed mailP90 adMed adN sendMed sendP90 fbOk fbBad'.split(' '));
const tidy = (o, k0) => { for (const k of Object.keys(o)) { const v = o[k]; if (v && typeof v === 'object') tidy(v, k); else if (v != null && typeof v !== 'number' && (NUM.has(k) || k0 === 'rejects')) o[k] = num(v); } return o; };

// ---------- Zustand ----------
const START = () => ({ page: 'offers', n: 12, m: 40 });
let epoch = 0, S = {}, C = null, kept = null, ui = START();
const PAGES = { offers: 'Angebote', saved: 'Gemerkt', more: 'Mehr', searches: 'Suchaufträge', watch: 'Watchlist', results: 'Ergebnisse', sorted: 'Aussortiert', status: 'Status', rules: 'Einstellungen' };
const CH = { rebuy: 'reBuy', ebay: 'eBay', cardmarket: 'Cardmarket' };
// Schlägt das Speichern fehl, gilt wieder der letzte gespeicherte Stand.
const save = async (msg) => { try { await B.saveConfig(C); kept = structuredClone(C); toast(msg); return true; } catch (e) { C = structuredClone(kept); toast(e.message); return false; } };

// ---------- Bausteine ----------
const ICON = { offers: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.4"/>', saved: '<path d="M6 3h12v18l-6-5-6 5z"/>', more: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const pic = (o) => (/^https:/.test(o.image || '') ? `<img class="pic" src="${url(o.image)}" alt="" loading="lazy">` : '<span class="pic"></span>');
const fold = (title, body, open) => `<details class="fold"${open ? ' open' : ''}><summary>${title}</summary><div class="fb">${body}</div></details>`;
const items = (list) => `<ul class="list">${list.join('')}</ul>`;
const empty = (t, p) => `<div class="empty"><h2>${t}</h2><p>${p}</p></div>`;
const seen0 = (o) => ago(o.source !== 'shops' && o.published && Date.parse(o.published) <= Date.now() ? o.published : o.first);
const blind = (e) => e.noMatch || e.noValue || e.value == null;
const here = (o) => o.avail !== 'no' && o.avail !== 'gone' && !C.ignored.includes(o.id);
const RANK = { confirmed: 0, potential: 1, negotiate: 2 };
const good = (o) => RANK[o.eval.status] != null || (o.eval.underLimit && blind(o.eval) && o.eval.risk !== 'hoch');
const state = (e) => (e.status === 'confirmed' ? 'Geprüft' : e.status === 'negotiate' ? `Auf ${eur(e.target, 1)} verhandeln` : 'Noch prüfen');

function card(o) {
  const e = o.eval, b = blind(e);
  return `<li><button class="card ${e.status === 'confirmed' ? 'sure' : ''}" data-open="${h(o.id)}">${pic(o)}<span class="ct"><span class="ttl">${h(o.title)}</span><span class="sub">${h(o.shop)}, ${seen0(o)}</span></span>
  <span class="win">${b ? `<b>Unter deinem Limit</b><em>Noch prüfen</em><span>Kostet ${eur(e.cost ?? num(o.price) + num(o.ship), 1)}, dein Limit ist ${eur(e.limit, 1)}</span>` : `<b>${e.verified ? '' : 'ca. '}${eur(e.profit)} Gewinn</b><em>${state(e)}</em><span>Kaufen für ${eur(o.price, 1)}, verkaufen für ${eur(e.value, 1)}</span>`}</span></button></li>`;
}
// Einzeilige Kurzform für alles, was keinen belegten Gewinn hat
const verdict = (e) => (good({ eval: e }) ? (blind(e) ? 'Unter deinem Limit' : `${eur(e.profit)} Gewinn`) : e.risk === 'hoch' && blind(e) ? h(e.reason) : blind(e) ? 'Gewinn unbekannt' : e.profit < 0 ? 'Lohnt sich nicht' : h(e.reason));
const row = (o, why) => `<li><button class="row" data-open="${h(o.id)}">${pic(o)}<span class="ct"><span class="ttl">${h(o.title)}</span><span class="sub">${why ? h(o.eval.reason) : `${o.eval.risk === 'hoch' ? '<strong class="bad">Achtung</strong> ' : ''}${verdict(o.eval)}, ${seen0(o)}`}</span></span><span class="price">${eur(o.price, 1)}</span></button></li>`;
const moreBtn = (id, left) => (left > 0 ? `<button class="btn quiet wide" id="${id}">Weitere ${left} anzeigen</button>` : '');

// ---------- Hauptseiten ----------
function offers() {
  const all = Object.values(S.offers || {}).filter(here); const top = all.filter(good).sort((a, b) => (RANK[a.eval.status] ?? 3) - (RANK[b.eval.status] ?? 3) || (b.eval.profit ?? 0) - (a.eval.profit ?? 0));
  const ads = all.filter((o) => o.source === 'mail' && !good(o)).sort((a, b) => Date.parse(b.published || b.first) - Date.parse(a.published || a.first));
  main.innerHTML = `<section><h2>Lohnt sich${top.length ? ` <i>${top.length}</i>` : ''}</h2>${top.length ? `<ul class="cards">${top.map(card).join('')}</ul>` : empty('Gerade nichts dabei', `${num(S.runs?.[0]?.fetched).toLocaleString('de-DE')} Angebote wurden zuletzt geprüft. ${S.notify?.ready ? 'Bei einem Treffer bekommst du eine E-Mail.' : ''}`)}</section>
  <section><h2>Neu von Kleinanzeigen${ads.length ? ` <i>${ads.length}</i>` : ''}</h2>${ads.length ? items(ads.slice(0, ui.n).map((o) => row(o))) + moreBtn('moreads', ads.length - ui.n) : empty('Noch keine Anzeigen', 'Hier erscheint jede neue Anzeige aus deinen Suchaufträgen.')}</section>`;
}
function saved() {
  const l = Object.values(S.offers || {}).filter((o) => C.favorites.includes(o.id));
  main.innerHTML = l.length ? items(l.map((o) => row(o))) : empty('Noch nichts gemerkt', B.canWrite() ? 'Öffne ein Angebot und tippe auf „Merken“.' : 'Zum Merken braucht die App einmal dein GitHub-Token. Du kannst es beim Anmelden eintragen.');
}
function more() {
  const bad = Object.values(S.sources || {}).filter((x) => /error|partial|paused/.test(x.status)).length; const link = (p, sub) => `<li><button class="go" data-page="${p}"><span class="ct"><span class="ttl">${PAGES[p]}</span><span class="sub">${sub}</span></span></button></li>`;
  main.innerHTML = `<h2>Suchen</h2>${items([link('searches', 'Diese Suchen bei Kleinanzeigen einrichten'), link('watch', `${C.watch.length} Produkte, nach denen du suchst`)])}<h2>Auswerten</h2>${items([link('results', S.trialSummary && !S.trialSummary.done ? 'Testwoche und bisherige Treffer' : 'Bisherige Treffer'), link('sorted', 'Warum Angebote nicht empfohlen werden')])}<h2>App</h2>${items([link('status', bad ? `<strong class="bad">${bad} ${bad === 1 ? 'Quelle hat' : 'Quellen haben'} ein Problem</strong>` : 'Alles läuft'), link('rules', 'Mindestgewinn, Kosten, Nachrichten')])}${B.local ? '' : '<p class="end"><button class="btn quiet" id="out">Abmelden und Token löschen</button></p>'}`;
  if ($('#out')) $('#out').onclick = () => { B.forgetToken(); lock('Abgemeldet. Das gespeicherte Token ist gelöscht.'); };
}

// ---------- Unterseiten ----------
function searches() {
  const a = S.searches || [], w = S.autoWatch || []; const open = (u) => `<a class="btn quiet" target="_blank" rel="noopener noreferrer" href="${u}">Öffnen</a>`; const price = (x) => (x.kind === 'offen' ? `${eur(x.lo, 1)} bis ${eur(x.hi, 1)}` : `Kaufen bis ${eur(x.max, 1)}`);
  main.innerHTML = `<p class="lead">Öffne eine Suche und speichere sie bei Kleinanzeigen als Suchauftrag mit E-Mail. Die Liste ist nach Wichtigkeit sortiert.</p>${a.length ? items(a.slice(0, ui.m).map((x) => `<li class="line"><span class="ct"><span class="ttl">${h(x.name)}</span><span class="sub">${price(x)}${x.n ? `, ${x.n} Anzeigen gefunden` : ''}</span></span>${open(url(x.url))}</li>`)) + moreBtn('morelist', a.length - ui.m) : empty('Noch keine Vorschläge', 'Nach dem ersten Suchlauf füllt sich die Liste.')}
  ${w.length ? fold('Weitere Geräte mit guten Ankaufspreisen', items(w.slice(0, 40).map((x) => `<li class="line"><span class="ct"><span class="ttl">${h(x.q)}</span><span class="sub">Kaufen bis ${eur(x.max, 1)}, reBuy zahlt ${eur(x.pay, 1)}</span></span>${open(`https://www.kleinanzeigen.de/s-preis::${Math.floor(num(x.max))}/${encodeURIComponent(String(x.q).replace(/ /g, '-'))}/k0`)}</li>`))) : ''}`;
}
function watch() {
  main.innerHTML = `<p class="lead">Trage zu einem Produkt echte Verkaufspreise ein, dann kann die App den Gewinn ausrechnen.</p><button class="btn wide" data-w="new">Produkt hinzufügen</button>${items(C.watch.map((w, i) => { const s = soldStats(C.evidence[`w:${w.id}`]?.items, C.settings.evidenceDays); return `<li><button class="go" data-w="${i}"><span class="ct"><span class="ttl">${h(w.name)}</span><span class="sub">${w.on === false ? 'Pausiert. ' : ''}${s.n ? `Verkauft sich für etwa ${eur(s.conservative, 1)}` : 'Verkaufspreis fehlt'}</span></span></button></li>`; }))}`;
}
function results() {
  const t = S.trialSummary, l = S.history || []; const v = (x, u = '') => (x == null ? 'keine Daten' : de(x) + u); const tr = (a, b, q) => `<tr><td>${a}${q ? `<span class="q">${q}</span>` : ''}</td><td>${b}</td></tr>`; const left = t ? Math.ceil((Date.parse(t.end) - Date.now()) / 864e5) : 0;
  const top = Object.values(S.stats || {}).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
  main.innerHTML = `${t ? `<h2>Testwoche</h2><p class="lead">${t.done ? `Beendet am ${when(t.end)}` : `Noch ${left} ${left === 1 ? 'Tag' : 'Tage'}`}</p><dl class="facts"><div><dt>Neue Angebote</dt><dd>${t.fresh}</dd></div><div><dt>Von Kleinanzeigen</dt><dd>${t.mail}</dd></div><div><dt>Lohnend</dt><dd>${num(t.confirmed) + num(t.potential)}</dd></div><div><dt>Zum Verhandeln</dt><dd>${t.negotiate}</dd></div></dl>${fold('Genaue Messwerte', `<table>${tr('Suchläufe', t.runs)}${tr('Produkt erkannt', v(t.matchPct, ' %'))}${tr('Marktpreis vorhanden', v(t.pricePct, ' %'), 'von den erkannten Produkten')}${tr('Von dir geprüft', t.fbOk + t.fbBad ? Math.round(t.fbOk / (t.fbOk + t.fbBad) * 100) + ' % richtig' : 'keine Daten', `${t.fbOk} richtig, ${t.fbBad} falsch`)}${tr('Bestätigte Deals', t.confirmed)}${tr('Potenzielle Deals', t.potential)}${tr('Anzeige online bis Mail', v(t.adMed, ' Min.'), `Median aus ${t.adN} Anzeigen`)}${tr('Mail bis Erkennung', v(t.mailMed, ' Min.'), `90 % unter ${v(t.mailP90, ' Min.')}`)}${tr('Erkennung bis Nachricht', v(t.sendMed, ' Min.'), `${t.sent} Nachrichten`)}${tr('Ausfallzeit', v(t.gapMin, ' Min.'), 'Pausen über 45 Minuten')}</table>`)}` : ''}
  <h2>Bisherige Treffer</h2>${l.length ? items(l.slice(0, 100).map((x) => `<li class="line"><span class="ct"><a class="ttl" href="${url(x.url)}" target="_blank" rel="noopener noreferrer">${h(x.title)}</a><span class="sub">${h(x.shop)}, ${when(x.t)}${x.end ? `. Vorbei: ${h(x.endWhy)}` : ''}</span></span><span class="price">${eur(x.profit)}</span></li>`)) : empty('Noch kein Treffer', 'Sobald sich ein Angebot rechnet, steht es hier.')}
  ${top.length ? fold('Aussichtsreichste Produkte', items(top.map((x) => `<li class="line"><span class="ct"><span class="ttl">${h(x.name)}</span><span class="sub">${x.hit} von ${x.n} Angeboten lohnend</span></span><span class="price">${eur(x.best)}</span></li>`))) : ''}`;
}
function sorted() {
  const l = Object.values(S.offers || {}).filter((o) => !good(o) && here(o)).sort((a, b) => (b.eval.profit ?? -1e9) - (a.eval.profit ?? -1e9));
  main.innerHTML = `<p class="lead">Diese Angebote erfüllen deine Regeln nicht. Die knappsten stehen oben.</p>${l.length ? items(l.slice(0, ui.m).map((o) => row(o, 1))) + moreBtn('morelist', l.length - ui.m) : empty('Nichts aussortiert', 'Nach dem nächsten Suchlauf steht hier mehr.')}${S.rejects ? fold('Alle Gründe in Zahlen', `<table>${Object.entries(S.rejects).map(([k, v]) => `<tr><td>${h(k)}</td><td>${v}</td></tr>`).join('')}</table>`) : ''}`;
}
function status() {
  const T = { ok: 'Läuft', partial: 'Teilweise', error: 'Fehler', setup: 'Aus', paused: 'Pausiert' }; const s = Object.values(S.sources || {});
  const one = (x) => `<li>${fold(`<span class="ct">${h(x.name)}</span><span class="st ${/error|partial|paused/.test(x.status) ? 'bad' : x.status === 'ok' ? 'ok' : ''}">${T[x.status] || ''}</span>`, `${x.err ? `<p class="bad">${h(x.err)}</p>` : ''}<p>${x.status === 'setup' ? h(x.setup) : `Zuletzt erfolgreich ${ago(x.lastOk)}.`}</p>${x.coverage ? `<p class="sub">${h(x.coverage)}</p>` : ''}${x.pauseUntil ? `<p class="sub">Nächster Versuch ${when(x.pauseUntil)}</p>` : ''}${x.parts ? `<table>${x.parts.map((p) => `<tr><td>${h(p.name)}</td><td class="${p.ok ? '' : 'bad'}">${p.ok ? `${num(p.items)} Artikel` : h(p.err)}</td></tr>`).join('')}</table>` : ''}`)}</li>`;
  main.innerHTML = `<h2>Angebote</h2>${items(s.filter((x) => x.role === 'Einkauf').map(one))}<h2>Vergleichspreise</h2>${items(s.filter((x) => x.role === 'Marktpreis').map(one))}<h2>Nachrichten</h2>${items([`<li class="line"><span class="ct"><span class="ttl">E-Mail</span><span class="sub">${S.notify?.ready ? `Letzte Nachricht ${ago(S.notify.last)}` : 'MAIL_USER und MAIL_PASS als Secret hinterlegen'}</span></span><span class="st ${S.notify?.ready ? 'ok' : ''}">${S.notify?.ready ? 'Läuft' : 'Aus'}</span></li>`])}
  ${fold('Letzte Suchläufe', `<table>${(S.runs || []).slice(0, 12).map((r) => `<tr><td>${when(r.t)}</td><td>${r.fetched} geprüft, ${r.fresh} neu</td></tr>`).join('')}</table>`)}${fold('Protokoll', `<table class="log">${(S.log || []).slice(0, 40).map((l) => `<tr><td>${when(l.t)}</td><td class="${l.lvl === 'error' ? 'bad' : ''}">${h(l.msg)}</td></tr>`).join('') || '<tr><td>Keine Einträge</td></tr>'}</table>`)}`;
}
function rules() {
  const s = C.settings; const f = (k, l, u) => `<label class="fl"><span>${l}</span><span class="un"><input name="${k}" inputmode="decimal" value="${de(h(s[k]))}"><i>${u}</i></span></label>`;
  main.innerHTML = `<form id="sf"><h2>Wann lohnt sich etwas?</h2><div class="form">${f('minProfit', 'Mindestgewinn', '€')}${f('minRoi', 'Mindestrendite', '%')}${f('topProfit', 'Top-Deal ab', '€')}<label class="chk"><input type="checkbox" name="notifyCandidates" ${s.notifyCandidates ? 'checked' : ''}>Auch melden, wenn der Verkaufspreis nur geschätzt ist</label></div>
  <h2>Abholung</h2><div class="form"><label>Nur in diesen Postleitzahlen<input name="pickupZips" placeholder="z. B. 200, 201" value="${h(s.pickupZips || '')}"></label></div>
  <h2>Feineinstellung</h2>${fold('Bündel und Verhandeln', `<div class="form">${f('bundleMinPerUnit', 'Bündel: Gewinn je Stück', '€')}${f('bundleMinTotal', 'Bündel: Gewinn gesamt', '€')}${f('negotiateMax', 'Verhandeln bis über Höchstpreis', '%')}${f('minSales', 'Nötige Vergleichsverkäufe', 'Stück')}</div>`)}${fold('Versand und Puffer', `<div class="form">${f('sellShipping', 'Versand zum Käufer', '€')}${f('packaging', 'Verpackung', '€')}${f('defaultBuyShipping', 'Versand zu dir, falls unbekannt', '€')}${f('riskPct', 'Risikopuffer', '%')}</div>`)}${fold('Verkaufsgebühren', `<p class="sub">Die eBay-Sätze gelten für gewerbliche Verkäufer inklusive Umsatzsteuer. Prüfe sie in deinem Konto. Der Cardmarket-Satz ist eine Annahme.</p><div class="form">${f('cardmarketFeePct', 'Cardmarket', '%')}${f('ebayFixFee', 'eBay je Verkauf', '€')}${CATEGORIES.map((c) => `<label class="fl"><span>eBay ${h(c)}</span><span class="un"><input name="fee:${h(c)}" inputmode="decimal" value="${de(h(s.ebayFeePct[c]))}"><i>%</i></span></label>`).join('')}</div>`)}
  <button class="btn wide">Speichern</button><button class="btn quiet wide" type="button" id="reset">Auf meine ursprünglichen Werte zurücksetzen</button></form>`;
  $('#sf').onsubmit = async (ev) => { ev.preventDefault(); const d = new FormData(ev.target); const n = structuredClone(s); for (const [k, v] of d) { if (k === 'notifyCandidates') continue; if (k === 'pickupZips') { n[k] = String(v).trim(); continue; } const x = Number(String(v).replace(',', '.')); if (!String(v).trim() || !Number.isFinite(x) || x < 0) return toast('Bitte überall Zahlen ab 0 eintragen.'); if (k.startsWith('fee:')) n.ebayFeePct[k.slice(4)] = x; else n[k] = x; } n.notifyCandidates = !!d.get('notifyCandidates'); C.settings = n; save('Gespeichert. Gilt ab dem nächsten Suchlauf.'); };
  $('#reset').onclick = async () => { if (confirm('Alle Werte auf deine ursprünglichen Regeln zurücksetzen?')) { C.settings = structuredClone(C.strategy?.settings || DEFAULT_SETTINGS); await save('Zurückgesetzt.'); render(); } };
}

// ---------- Angebot im Detail ----------
const open = () => { if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
const head = (t) => `<div class="bar"><b>${t}</b><button class="btn quiet" data-close>Fertig</button></div>`;
function detail(id) {
  const o = S.offers[id], e = o.eval, b = blind(e), fav = C.favorites.includes(id), can = B.canWrite(); const r = (a, v, q, c = '') => `<tr class="${c}"><td>${a}${q ? `<span class="q">${q}</span>` : ''}</td><td>${v}</td></tr>`; const li = (a) => `<ul class="bul">${a.map((x) => `<li>${h(x)}</li>`).join('')}</ul>`;
  const avail = { yes: `Verfügbar, geprüft ${ago(o.availAt || o.last)}`, no: 'Ausverkauft', gone: 'Nicht mehr vorhanden', preorder: 'Nur vorbestellbar' }[o.avail]; const sold = e.soldUrl || ebaySoldUrl(String(o.title).slice(0, 90)); const lohnt = good(o) && !b;
  sheet.innerHTML = `${head('Angebot')}<div class="in"><div class="hd">${pic(o)}<div><h2>${h(o.title)}</h2><p class="sub">${h(o.shop)}, ${seen0(o)}${avail ? `. ${avail}` : ''}</p></div></div>
  <div class="sum ${lohnt ? (e.status === 'confirmed' ? 'sure' : 'yes') : ''}">${b ? `<b>${eur(o.price, 1)}</b><p>${e.underLimit ? `Unter deinem Limit von ${eur(e.limit, 1)}. ` : ''}Der Gewinn ist unbekannt, weil ein Vergleichspreis fehlt.</p>` : `<b>${e.verified ? '' : 'ca. '}${eur(Math.abs(e.profit))} ${e.profit < 0 ? 'Verlust' : 'Gewinn'}</b><p>Kaufen für ${eur(o.price, 1)}, verkaufen für ${eur(e.value, 1)}. Versand und Kosten sind abgezogen.</p>${e.maxBuy > 0 ? `<p class="max">Zahle höchstens <strong>${eur(e.maxBuy)}</strong>${o.nego && e.target ? `, biete zuerst <strong>${eur(e.target, 1)}</strong>` : ''}</p>` : ''}`}</div>
  ${e.status !== 'confirmed' && !b && e.profit >= 0 ? `<p class="note">${h(e.reason)}</p>` : ''}
  <a class="btn wide" target="_blank" rel="noopener noreferrer" href="${url(o.url)}">Bei ${h(o.shop)} ansehen</a>
  <div class="acts"><button class="btn quiet" id="ai" aria-expanded="false" aria-controls="aibox">Mit KI besprechen</button>${can ? `<button class="btn quiet" id="fav">${fav ? 'Nicht mehr merken' : 'Merken'}</button>` : ''}</div>
  <section class="ai" id="aibox" hidden><p id="aimsg" role="status"></p><div class="acts"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/">ChatGPT öffnen</a><a class="btn" target="_blank" rel="noopener noreferrer" href="https://claude.ai/new">Claude öffnen</a></div><p class="sub">Schick der KI am besten auch Screenshots der Anzeige.</p>${fold('Text ansehen', '<textarea id="aitxt" readonly rows="8" aria-label="Text für die KI"></textarea>')}</section>
  ${e.flags?.length ? `<h3>Vor dem Kauf prüfen</h3>${b && e.risk === 'hoch' ? `<p class="bad">${h(e.reason)}</p>` : ''}${li(e.flags)}` : ''}
  ${e.tips?.length ? fold('So kaufst du sicher', li(e.tips)) : ''}
  ${b ? '' : fold('Rechnung', `<table>${r('Einkaufspreis', eur(o.price), o.hist?.length > 1 ? 'Verlauf: ' + o.hist.map((x) => eur(x[1])).join(', ') : '')}${r('Versand zu dir', eur(o.ship), o.shipKnown ? 'laut Anbieter' : 'geschätzt')}${r('Verkauf', eur(e.value), `über ${CH[e.channel] || 'unbekannt'}, ${e.verified ? 'belegt' : 'geschätzt'}`)}${r('Verkaufsgebühren', '−' + eur(e.fees))}${r('Versand zum Käufer', '−' + eur(e.sellShip), e.channel === 'cardmarket' ? 'zahlt der Käufer' : 'Annahme')}${r('Verpackung', '−' + eur(e.pack))}${r('Risikopuffer', '−' + eur(e.buffer))}${r(e.profit < 0 ? 'Verlust vor Steuern' : 'Gewinn vor Steuern', eur(e.profit), `${Math.round(e.roi)} % Rendite${e.units > 1 ? `, ${eur(e.perUnit)} pro Stück` : ''}`, 'total')}</table>`)}
  ${b ? `<p class="note"><a target="_blank" rel="noopener noreferrer" href="${url(sold)}">Ähnliche verkaufte Artikel bei eBay ansehen</a></p>` : fold('Woher kommt der Verkaufspreis?', `<p>${h(e.label)}. Stand ${h((e.evAt || '').slice(0, 10))}.</p>${e.n ? `<p class="sub">${e.n} Vergleichsverkäufe</p>` : ''}${e.perWeek != null ? `<p class="sub">Etwa ${de(e.perWeek)} Verkäufe pro Woche</p>` : e.activeDays ? `<p class="sub">An ${h(e.activeDays)} Tagen aktiv</p>` : ''}${e.trustNote?.length ? `<p class="sub">${e.trustNote.map(h).join('. ')}</p>` : ''}${e.evUrl ? `<p><a target="_blank" rel="noopener noreferrer" href="${url(e.evUrl)}">Bei ${CH[e.channel] || 'der Quelle'} nachsehen</a></p>` : ''}`)}
  ${e.product && can ? fold('Richtig erkannt?', `<p>Erkannt als ${h(e.product)}</p><div class="acts"><button class="btn quiet" data-fb="ok" aria-pressed="${C.feedback?.[id] === 'ok'}">Stimmt</button><button class="btn quiet" data-fb="wrong" aria-pressed="${C.feedback?.[id] === 'wrong'}">Stimmt nicht</button></div>`) : ''}
  ${e.key && !e.key.startsWith('bundle') && can ? fold('Eigene Verkaufspreise eintragen', evid(e.key, e.product)) : ''}
  ${can ? '<p class="end"><button class="btn quiet" id="ign">Angebot ausblenden</button></p>' : ''}</div>`; open(); bindEvid();
  sheet.querySelectorAll('[data-fb]').forEach((x) => { x.onclick = async () => { C.feedback = { ...C.feedback, [id]: x.dataset.fb }; if (await save('Danke, gespeichert.')) sheet.querySelectorAll('[data-fb]').forEach((y) => y.setAttribute('aria-pressed', y === x)); }; });
  $('#ai', sheet).onclick = async () => { const box = $('#aibox', sheet), t = $('#aitxt', sheet), msg = $('#aimsg', sheet); t.value = aiPrompt(o); box.hidden = false; $('#ai', sheet).setAttribute('aria-expanded', 'true'); try { await navigator.clipboard.writeText(t.value); msg.textContent = 'Angebot kopiert. Öffne deine KI und füge den Text dort ein.'; } catch { msg.textContent = 'Automatisch kopieren ging nicht. Markiere den Text unten und kopiere ihn selbst.'; $('details', box).open = true; t.focus(); t.select(); } box.scrollIntoView({ block: 'nearest' }); };
  if (!can) return;
  $('#fav', sheet).onclick = async () => { C.favorites = fav ? C.favorites.filter((x) => x !== id) : [...C.favorites, id]; if (await save(fav ? 'Nicht mehr gemerkt.' : 'Gemerkt.')) { sheet.close(); render(); } };
  $('#ign', sheet).onclick = async () => { C.ignored = [...C.ignored, id].slice(-500); if (await save('Ausgeblendet.')) { sheet.close(); render(); } };
}

// ---------- Watchlist und Verkaufspreise ----------
function editWatch(i) {
  const neu = i === 'new'; const w = neu ? { id: Date.now().toString(36), name: '', cat: 'Sonstiges', must: [], not: [], on: true } : C.watch[i];
  const form = `<form class="form"><label>Name<input name="name" required value="${h(w.name)}"></label><label>Diese Wörter müssen im Titel stehen<input name="must" required placeholder="fritzbox, 7590" value="${h(w.must.join(', '))}"><span class="sub">Mit Komma trennen. Alternativen mit | trennen, zum Beispiel fritzbox|avm.</span></label><label>Diese Wörter ausschließen<input name="not" value="${h((w.not || []).join(', '))}"></label><label>Kategorie<select name="cat">${CATEGORIES.map((c) => `<option ${c === w.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" name="on" ${w.on === false ? '' : 'checked'}>Aktiv suchen</label><button class="btn wide">Speichern</button></form>`;
  sheet.innerHTML = `${head(neu ? 'Neues Produkt' : 'Produkt')}<div class="in">${neu ? form : `<h2>${h(w.name)}</h2>${evid(`w:${w.id}`, w.name)}${fold('Suchwörter bearbeiten', form)}<p class="end"><button class="btn quiet" id="delw">Produkt löschen</button></p>`}</div>`; open();
  $('form', sheet).onsubmit = async (ev) => { ev.preventDefault(); const f = new FormData(ev.target); const sp = (k) => f.get(k).split(',').map((x) => x.trim()).filter(Boolean); const n = { ...w, name: f.get('name').trim(), cat: f.get('cat'), must: sp('must'), not: sp('not'), on: !!f.get('on') }; if (!n.must.length) return toast('Bitte mindestens ein Wort für den Titel eintragen.'); if (neu) C.watch.push(n); else C.watch[i] = n; if (await save('Gespeichert. Gilt ab dem nächsten Suchlauf.')) { sheet.close(); render(); } };
  if ($('#delw', sheet)) $('#delw', sheet).onclick = async () => { if (!confirm(`„${w.name}“ und die eingetragenen Verkaufspreise löschen?`)) return; C.watch.splice(i, 1); delete C.evidence[`w:${w.id}`]; if (await save('Gelöscht.')) { sheet.close(); render(); } }; bindEvid();
}
function evid(key, name) {
  const it = C.evidence[key]?.items || []; const s = soldStats(it, C.settings.evidenceDays);
  return `<section id="ev" data-key="${h(key)}" data-name="${h(name)}"><p>${s.n ? `Verkauft sich für etwa <strong>${eur(s.conservative)}</strong>, berechnet aus ${s.n} Verkäufen${s.outliers ? ` ohne ${s.outliers} Ausreißer` : ''}. Rund ${de(s.perWeek)} pro Woche${s.trend != null ? `, Trend ${s.trend > 0 ? '+' : ''}${de(s.trend)} %` : ''}.` : 'Noch kein Verkaufspreis eingetragen.'}</p>
  <ol class="steps"><li><a target="_blank" rel="noopener noreferrer" href="${h(ebaySoldUrl(name.replace(/\[.*?\]|\((DE|EN|JP)\)/g, '').trim()))}">Verkaufte Artikel bei eBay öffnen</a></li><li>Dort alles markieren und kopieren</li><li>Hier einfügen</li></ol><textarea id="paste" rows="3" aria-label="Kopierter Text der eBay-Seite" placeholder="Kopierten Text hier einfügen"></textarea><div id="prev"></div>
  ${fold('Einzelnen Verkauf eintragen', `<div class="form"><label>Preis inklusive Versand in €<input id="mp" inputmode="decimal"></label><label>Verkauft am<input id="md" type="date" max="${new Date().toISOString().slice(0, 10)}"></label><button class="btn quiet" type="button" id="madd">Eintragen</button></div>`)}${it.length ? fold(`${it.length} eingetragene Verkäufe`, `<table>${it.slice(0, 80).map((x) => `<tr><td>${h(x.title || 'Selbst eingetragen')}<span class="q">${h(x.date)}</span></td><td>${eur(num(x.price) + num(x.ship))}</td></tr>`).join('')}</table><button class="btn quiet wide" type="button" id="evdel">Alle löschen</button>`) : ''}</section>`;
}
function bindEvid() {
  const box = $('#ev', sheet); if (!box) return; const { key, name } = box.dataset;
  const add = async (list, msg) => { const old = C.evidence[key]?.items || []; const id = (x) => `${x.date}|${x.price}|${x.title || ''}`; const have = new Set(old.map(id)); C.evidence[key] = { name, updated: new Date().toISOString(), items: [...list.filter((x) => !have.has(id(x))), ...old].filter((x) => Date.now() - Date.parse(x.date) < 120 * 864e5).slice(0, 300) }; if (await save(msg)) { sheet.close(); render(); } };
  const words = [...new Set(norm(name.replace(/\[.*?\]/g, '')).split(' ').filter((w) => w.length > 1 && !/^(avm|sony|nintendo|apple|samsung|en|de|jp|the)$/.test(w)))];
  $('#paste', box).oninput = (ev) => {
    const r = parseSold(ev.target.value), p = $('#prev', box); if (!r.items.length) { p.innerHTML = ev.target.value.trim() ? '<p class="bad">Darin wurden keine Verkäufe erkannt. Kopiere die komplette Ergebnisseite mit den Zeilen „Verkauft …“.</p>' : ''; return; }
    const ok = r.items.map((x) => { const t = norm(x.title); return !junkWord(x.title) && words.filter((w) => t.includes(w)).length / words.length >= 0.7; });
    p.innerHTML = `<p><strong>${r.items.length} Verkäufe erkannt</strong>${r.skipped ? `, ${r.skipped} ohne klaren Endpreis übersprungen` : ''}. Nimm den Haken weg, wo Modell oder Zustand nicht passt.</p>${r.items.map((x, i) => `<label class="chk"><input type="checkbox" data-i="${i}" ${ok[i] ? 'checked' : ''}><span class="ct">${h(x.title)}<span class="q">${h(x.date)}${x.cond ? ', ' + h(x.cond) : ''}</span></span><span class="price">${eur(x.price + (x.ship || 0))}</span></label>`).join('')}<button class="btn wide" type="button" id="take">Ausgewählte übernehmen</button>`;
    $('#take', p).onclick = () => { const l = [...p.querySelectorAll('input:checked')].map((c) => r.items[c.dataset.i]); if (!l.length) return toast('Bitte mindestens einen Verkauf auswählen.'); add(l, 'Übernommen. Gilt ab dem nächsten Suchlauf.'); };
  };
  $('#madd', box).onclick = () => { const v = Number($('#mp', box).value.replace(',', '.')), d = $('#md', box).value; if (!(v > 0) || !d) return toast('Bitte Preis und Datum angeben.'); add([{ price: v, ship: 0, date: d, title: '' }], 'Verkauf eingetragen.'); };
  const del = $('#evdel', box); if (del) del.onclick = async () => { if (!confirm('Alle eingetragenen Verkäufe für dieses Produkt löschen?')) return; delete C.evidence[key]; if (await save('Gelöscht.')) { sheet.close(); render(); } };
}

// ---------- Anmelden, Laden, Navigation ----------
function title(t, back) { $('#title').textContent = t; $('#back').hidden = !back; }
function loginView(err) {
  $('#nav').hidden = true; title('Resell Radar'); main.innerHTML = `<form class="login" id="lf"><input name="username" autocomplete="username" value="Resell Radar" hidden><label>Passwort<input name="p" type="password" required autocomplete="current-password"></label><p class="bad" role="alert">${h(err || '')}</p><button class="btn wide">Anmelden</button>${fold(B.hasToken() ? 'GitHub-Token ist gespeichert' : 'GitHub-Token eintragen', `<label>${B.hasToken() ? 'Leer lassen oder neues Token eintragen' : 'Nur nötig, um in der App etwas zu speichern'}<input name="t" type="password" autocomplete="off"></label>`)}<p class="sub">Das Passwort ist dein RADAR_KEY. Es wird nie gespeichert, deshalb fragt die App nach jeder Sperre neu.</p></form>`;
  $('#lf').onsubmit = async (e) => { e.preventDefault(); const d = new FormData(e.target); $('button', e.target).disabled = true; $('button', e.target).textContent = 'Wird geöffnet'; try { await B.login(d.get('p'), d.get('t').trim()); e.target.reset(); $('#nav').hidden = false; seen(); load(); } catch (x) { loginView(x.message); } };
}
const VIEWS = { offers, saved, more, searches, watch, results, sorted, status, rules };
function render() {
  const p = ui.page, root = ICON[p] ? p : 'more'; title(PAGES[p], root !== p);
  $('#nav').innerHTML = Object.keys(ICON).map((k) => `<button data-page="${k}" ${k === root ? 'aria-current="page"' : ''}>${icon(k)}<span>${PAGES[k]}</span></button>`).join('');
  const old = Date.now() - Date.parse(S.updatedAt) > 3 * 36e5; $('#fresh').innerHTML = p !== 'offers' ? '' : S.running ? 'Suche läuft' : S.updatedAt ? `<span class="${old ? 'bad' : ''}">Zuletzt gesucht ${ago(S.updatedAt)}</span>` : 'Noch keine Daten';
  $('#scan').hidden = !B.canWrite() || p !== 'offers'; $('#lock').hidden = B.local; VIEWS[p]();
}
const go = (p) => { ui.page = p; ui.m = 40; render(); scrollTo(0, 0); main.focus({ preventScroll: true }); };
async function load() {
  const my = epoch;
  try {
    const [s, c] = await Promise.all([B.getState(), B.getConfig()]); if (my !== epoch) return; if (!c) throw new Error('Die Einstellungen fehlen auf GitHub. Bitte aus der Sicherung wiederherstellen.');
    S = tidy(s); C = c; for (const x of Object.values(C.evidence || {})) for (const i of x.items || []) { i.price = num(i.price); i.ship = num(i.ship); }
    C.settings = { ...DEFAULT_SETTINGS, ...C.settings, ebayFeePct: { ...DEFAULT_SETTINGS.ebayFeePct, ...C.settings?.ebayFeePct } }; kept = structuredClone(C); render();
  } catch (e) { if (my !== epoch) return; title('Resell Radar'); main.innerHTML = `<div class="empty"><h2>Daten konnten nicht geladen werden</h2><p>${h(e.message)}</p><button class="btn" id="retry">Erneut laden</button></div>`; $('#retry').onclick = load; }
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (e.target === sheet || t?.dataset.close !== undefined) return sheet.close(); if (!t) return; const d = t.dataset;
  if (d.page) go(d.page); else if (d.open) detail(d.open); else if (d.w) editWatch(d.w === 'new' ? 'new' : Number(d.w)); else if (t.id === 'back') go('more'); else if (t.id === 'moreads') { ui.n += 40; render(); } else if (t.id === 'morelist') { ui.m += 60; render(); } else if (t.id === 'lock') lock('Gesperrt.');
  else if (t.id === 'scan') { t.disabled = true; B.startScan().then(() => { toast('Suche gestartet. Das dauert ein bis zwei Minuten.'); setTimeout(load, 1500); }).catch((x) => toast(x.message)).finally(() => { t.disabled = false; }); }
});
// Fehlende Bilder durch eine ruhige Fläche ersetzen
document.addEventListener('error', (e) => { if (e.target.classList?.contains('pic')) { const s = document.createElement('span'); s.className = 'pic'; e.target.replaceWith(s); } }, true);
setInterval(async () => { if (document.hidden || sheet.open || ui.page === 'rules' || !C || main.querySelector('details[open]')) return; const my = epoch; try { const s = await B.getState(); if (my !== epoch) return; S = tidy(s); render(); } catch { /* nächster Versuch folgt */ } }, B.local ? 20000 : 240000);

// ---------- Sperre: nach 5 Minuten ohne Bedienung, 1 Minute im Hintergrund, von Hand oder beim Verlassen der Seite ----------
const IDLE = 5 * 6e4, AWAY = 6e4; let last = Date.now(), away = 0; function seen() { last = Date.now(); }
function lock(msg) { if (B.local) return; epoch++; B.lock(); S = {}; C = kept = null; ui = START(); if (sheet.open) sheet.close(); sheet.replaceChildren(); main.replaceChildren(); $('#nav').replaceChildren(); $('#fresh').textContent = ''; $('#toast').textContent = ''; $('#scan').hidden = $('#lock').hidden = true; loginView(msg); }
const due = () => { if (B.local || !B.loggedIn()) return; if (Date.now() - last > IDLE || (away && Date.now() - away > AWAY)) lock('Automatisch gesperrt.'); };
for (const k of ['pointerdown', 'keydown', 'scroll', 'input']) document.addEventListener(k, () => { due(); seen(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (B.local) return; document.documentElement.classList.toggle('away', document.hidden); if (document.hidden) away = Date.now(); else { due(); away = 0; } });
addEventListener('pagehide', () => lock()); addEventListener('pageshow', (e) => { if (e.persisted) lock(); }); setInterval(due, 5000);
if (window.top !== window.self) document.body.replaceChildren(); else if (B.loggedIn()) load(); else loginView();
