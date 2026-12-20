// H4LO board: listings, offers, haloed deals and trending pump.fun coins, read from /api/h4lo. Posting is a memo signed by the visitor's wallet.
const API = 'api/h4lo';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H4 = window.H4 || {}; const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const OR = '#FF5A1F', OR2 = '#FF9A6B', OFF = '#2E2E33', HALF = 'rgba(255,90,31,.42)';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '—';
const usd = v => v == null ? '—' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + v.toFixed(v < 10 ? 2 : 0);
const solf = v => v == null ? '—' : v === 0 ? '0 SOL' : (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(5)) + ' SOL';
const pct = bps => (bps / 100).toFixed(bps % 100 ? 2 : 0) + '%';
const ago = ts => { if (!ts) return ''; const s = Math.max(1, Date.now() / 1000 - ts); return s < 60 ? Math.floor(s) + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago'; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); };
async function api(q) { const r = await fetch(API + '?' + q, { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The board could not be read'); return j; }
async function post(a, body) { const r = await fetch(API + '?a=' + a, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }
const haloSVG = (el, k, o) => H4.haloSVG && H4.haloSVG(el, k, o);
const haloMarkup = (colors, cls = 'mh') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '-60 -24 120 48'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); haloSVG(s, 0, { rx: 50, ry: 15, sw: 7, colors }); return s.outerHTML; };
// pieces for sale (listing/offer): the first n pieces half lit
const saleColors = n => Array.from({ length: 5 }, (_, i) => i < n ? HALF : OFF);
// a written split: pieces that left the creator's wallet are lit, one shade per buyer
function splitColors(split, owner) { const others = split.filter(s => s.a !== owner); const cols = []; let acc = 0; const edges = others.map((s, i) => { acc += s.bps; return [acc, i % 2 ? OR2 : OR]; });
  for (let i = 0; i < 5; i++) { const mid = i * 2000 + 1000; const e = edges.find(([to]) => mid < to); cols.push(e ? e[1] : OFF); } return cols; }
const STATUS = { open: ['Open', 'Fees go straight to the creator. The split has not been written yet.'], sharing: ['Sharing on', 'pump.fun fee sharing is on and the split can still be written once.'], locked: ['Haloed', 'The split is written and locked. The creator can\u2019t change it.'], cashback: ['Cashback coin', 'Its creator fees go to traders as cashback, so there is nothing to sell.'], holders: ['Holder coin', 'Its creator fees go to holders, so there is nothing to sell.'], none: ['Not pump.fun', 'This address is not a pump.fun coin.'] };
const pill = st => `<span class="pill p-${st}">${esc((STATUS[st] || STATUS.none)[0])}</span>`;
const icon = c => `<span class="ci">${c && c.icon ? `<img src="${esc(c.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<b>${esc(((c && c.symbol) || '?').slice(0, 3))}</b></span>`;
const pumpUrl = m => 'https://pump.fun/coin/' + m, scan = (k, v) => `https://solscan.io/${k}/${v}`;

// ---------------------------------------------------------------- wallet: Phantom, Solflare or Backpack, signing with the wallet's own prompt
const WALLETS = [['Phantom', () => window.phantom && window.phantom.solana, 'https://phantom.com/download'], ['Solflare', () => window.solflare && window.solflare.isSolflare && window.solflare, 'https://solflare.com/download'], ['Backpack', () => window.backpack, 'https://backpack.app/download']];
const WL = { pk: null, p: null, name: null, sol: null };
let w3 = null; const web3 = () => w3 || (w3 = new Promise((ok, no) => { if (window.solanaWeb3) return ok(window.solanaWeb3); const s = document.createElement('script'); s.src = 'assets/js/web3.min.js'; s.onload = () => ok(window.solanaWeb3); s.onerror = () => { w3 = null; no(new Error('The signing library did not load. Try again.')); }; document.head.appendChild(s); }));
async function connectWith(name) { const w = WALLETS.find(x => x[0] === name), p = w && w[1](); if (!p) { window.open(w[2], '_blank', 'noopener'); return null; }
  const r = await p.connect(); onConnect(((r && r.publicKey) || p.publicKey).toString(), p, name); return WL.pk; }
function onConnect(pk, p, name) { WL.pk = pk; WL.p = p; WL.name = name; H4.store && H4.store.set('h4lo:w', name); if (p.on && !p._h4) { p._h4 = 1; p.on('accountChanged', k => { if (k) onConnect(k.toString(), p, name); else disconnect(); }); }
  paintWallet(); refreshSol(); $('#tabMine').hidden = false; renderTab(); if (DLG.open) dlgCoin(); }
async function disconnect() { try { await WL.p.disconnect(); } catch (e) { } WL.pk = null; WL.p = null; WL.sol = null; H4.store && H4.store.set('h4lo:w', null); paintWallet(); $('#tabMine').hidden = true; if (TAB === 'mine') setTab('list'); else renderTab(); }
async function refreshSol() { if (!WL.pk) return; try { const v = await api('a=wallet&addr=' + WL.pk); if (v.wallet === WL.pk) { WL.sol = v.sol; WL.halo = v.halo; paintWallet(); } } catch (e) { } }
async function ensureWallet() { if (WL.pk) return WL.pk; const have = WALLETS.filter(w => w[1]()); if (have.length === 1) return connectWith(have[0][0]); openWalletMenu(true); throw new Error('Pick a wallet first'); }
function paintWallet() { const b = $('#wbtn'); if (!b) return; if (WL.pk) { b.classList.remove('pri'); b.innerHTML = `<span class="wdot"></span>${WL.sol != null ? esc(solf(WL.sol)) : esc(short(WL.pk))}`; } else { b.classList.add('pri'); b.textContent = 'Connect'; } }
function openWalletMenu(force) { const m = $('#wmenu'); if (!force && !m.hidden) { m.hidden = true; return; }
  m.innerHTML = WL.pk ? `<p class="mono small">${esc(WL.name || 'Wallet')} · ${esc(short(WL.pk))}${WL.halo ? ' · halo' : ''}</p><button data-w="mine">My posts</button><button data-w="copy">Copy address</button><button data-w="out">Disconnect</button>`
    : `<p class="mono small">Connect a Solana wallet</p>` + WALLETS.map(([n, f, url]) => `<button data-w="${n}">${n}${f() ? '' : ' <em>install</em>'}</button>`).join('');
  m.hidden = false; }
document.addEventListener('click', async e => { const b = e.target.closest('#wbtn'); if (b) { e.stopPropagation(); openWalletMenu(); return; }
  const w = e.target.closest('#wmenu [data-w]'); if (w) { const k = w.dataset.w; $('#wmenu').hidden = true;
    if (k === 'out') return disconnect(); if (k === 'copy') { navigator.clipboard && navigator.clipboard.writeText(WL.pk); return toast('Address copied'); } if (k === 'mine') { setTab('mine'); $('#board').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); return; }
    try { await connectWith(k); } catch (er) { toast('Connection cancelled'); } return; }
  if (!e.target.closest('#acct')) $('#wmenu').hidden = true; });
// reconnect quietly to the wallet used last time, if it still trusts this site
(async () => { const name = H4.store && H4.store.get('h4lo:w', null); const w = WALLETS.find(x => x[0] === name), p = w && w[1](); if (!p) return; try { const r = await p.connect({ onlyIfTrusted: true }); const k = (r && r.publicKey) || p.publicKey; if (k) onConnect(k.toString(), p, name); } catch (e) { } })();

// ---------------------------------------------------------------- the board
let B = null, TR = null, TAB = 'list', LAST = null;
async function loadBoard() { try { B = await api('a=board'); paint(); } catch (e) { if (!B) $('#mktBody').innerHTML = `<div class="empty"><p>${esc(e.message)}.</p><button class="btn sm" id="retry">Try again</button></div>`; } }
async function loadTrending() { try { TR = await api('a=trending'); if (TAB === 'trend') renderTab(); } catch (e) { if (TAB === 'trend' && !TR) $('#mktBody').innerHTML = `<div class="empty"><p>${esc(e.message)}.</p><button class="btn sm" id="retry">Try again</button></div>`; } }
function paint() { const T = B.totals; const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#n-list', T.listings); set('#n-offer', T.offers); set('#n-deal', T.deals); set('#lv-list', T.listings); set('#lv-offers', T.offers); set('#lv-deals', T.deals);
  $('#mktFoot').innerHTML = `Read from the chain · tag <a href="${scan('account', B.tag)}" target="_blank" rel="noopener">${esc(short(B.tag))}</a> · ${T.posts} posts so far`;
  renderTab(); paintDeals(); }
function setTab(t) { TAB = t; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); if (t === 'trend' && !TR) { $('#mktBody').innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>'; loadTrending(); } else renderTab(); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.t); });
const coinHead = (c, mint, right) => `<div class="ph">${icon(c)}<div class="pn"><b>${esc((c && c.name) || short(mint))}</b><span class="mono">$${esc((c && c.symbol) || '?')} · <button class="cab" data-copy="${esc(mint)}" title="Copy the coin address">${esc(short(mint))}</button></span></div>${right || ''}</div>`;
const contact = p => [p.x ? `<a class="chip" href="https://x.com/${esc(p.x)}" target="_blank" rel="noopener">X @${esc(p.x)}</a>` : '', p.tg ? `<a class="chip" href="https://t.me/${esc(p.tg)}" target="_blank" rel="noopener">TG @${esc(p.tg)}</a>` : ''].join('');
function listingCard(p) { const c = B.coins[p.mint] || {}; const mine = WL.pk && p.by === WL.pk;
  return `<article class="post${p.halo ? ' haloed' : ''}">${coinHead(c, p.mint, haloMarkup(saleColors(p.pieces)))}
    <dl class="pm mono"><div><dt>For sale</dt><dd>${p.pieces} piece${p.pieces > 1 ? 's' : ''} · ${p.pieces * 20}%</dd></div><div><dt>Price</dt><dd class="hot">${esc(solf(p.price))}</dd></div><div><dt>Fees, 24h est.</dt><dd>${c.fees24Sol != null ? esc(solf(c.fees24Sol)) : '—'}</dd></div><div><dt>Market cap</dt><dd>${esc(usd(c.mcap))}</dd></div></dl>
    ${p.note ? `<p class="pnote">${esc(p.note)}</p>` : ''}
    <div class="pft mono"><span>${p.halo ? '<i class="hb" title="Holds $H4LO"></i>' : ''}creator ${esc(short(p.by))} · ${pill(c.status)}</span><span>${esc(ago(p.at))}</span></div>
    <div class="pa">${contact(p)}<a class="chip" href="${pumpUrl(p.mint)}" target="_blank" rel="noopener">pump.fun</a><a class="chip" href="${scan('tx', p.id)}" target="_blank" rel="noopener">Proof</a><span class="sp"></span>${mine ? `<button class="btn sm" data-cancel="${esc(p.id)}">Take down</button>` : `<button class="btn sm pri" data-offer="${esc(p.mint)}" data-p="${p.pieces}">Make an offer</button>`}</div></article>`; }
function offerCard(p) { const c = B.coins[p.mint] || {}; const mine = WL.pk && p.by === WL.pk, seller = WL.pk && c.seller === WL.pk;
  return `<article class="post${p.halo ? ' haloed' : ''}">${coinHead(c, p.mint, haloMarkup(saleColors(p.pieces)))}
    <dl class="pm mono"><div><dt>Wants</dt><dd>${p.pieces} piece${p.pieces > 1 ? 's' : ''} · ${p.pieces * 20}%</dd></div><div><dt>Offers</dt><dd class="hot">${esc(solf(p.price))}</dd></div><div><dt>Wallet holds</dt><dd>${p.sol != null ? esc(solf(p.sol)) : '—'}</dd></div><div><dt>Fees, 24h est.</dt><dd>${c.fees24Sol != null ? esc(solf(c.fees24Sol)) : '—'}</dd></div></dl>
    ${p.note ? `<p class="pnote">${esc(p.note)}</p>` : ''}
    <div class="pft mono"><span>${p.halo ? '<i class="hb" title="Holds $H4LO"></i>' : ''}buyer ${esc(short(p.by))} · ${pill(c.status)}</span><span>${esc(ago(p.at))}</span></div>
    <div class="pa">${contact(p)}<a class="chip" href="${scan('tx', p.id)}" target="_blank" rel="noopener">Proof</a><span class="sp"></span>${mine ? `<button class="btn sm" data-cancel="${esc(p.id)}">Take down</button>` : seller ? `<button class="btn sm pri" data-check="${esc(p.mint)}">Your coin: check it</button>` : `<button class="btn sm" data-check="${esc(p.mint)}">Check coin</button>`}</div></article>`; }
function dealCard(d) { const c = B.coins[d.mint] || {}; const owner = d.admin || (d.listing && d.listing.by);
  const split = (d.split || []).map(s => `<li><span class="mono">${esc(short(s.a))}</span><b>${pct(s.bps)}</b>${s.a === owner ? '<em>creator</em>' : d.winners.some(w => w.by === s.a) ? '<em class="hot">offer won</em>' : ''}</li>`).join('');
  return `<article class="post deal">${coinHead(c, d.mint, haloMarkup(splitColors(d.split || [], owner)))}
    <ul class="shares">${split}</ul>
    <div class="pft mono"><span>${pill('locked')}${d.listing ? ' · listed for ' + esc(solf(d.listing.price)) : ''}</span><span>${esc(ago((d.listing || d.winners[0] || {}).at))}</span></div>
    <div class="pa"><a class="chip" href="${pumpUrl(d.mint)}" target="_blank" rel="noopener">pump.fun</a><span class="sp"></span><button class="btn sm" data-check="${esc(d.mint)}">See the split</button></div></article>`; }
function trendRow(c) { const can = c.status === 'open' || c.status === 'sharing';
  return `<div class="row">${icon(c)}<div class="pn"><b>${esc(c.name || short(c.mint))}</b><span class="mono">$${esc(c.symbol || '?')}</span></div><span class="mono r-m">${esc(usd(c.mcap))}<small>mcap</small></span><span class="mono r-v">${esc(usd(c.vol24))}<small>24h vol</small></span><span class="mono r-f">${c.fees24Sol != null ? esc(solf(c.fees24Sol)) : '—'}<small>fees 24h est.</small></span>${pill(c.status)}<span class="r-a">${can ? `<button class="btn sm" data-offer="${esc(c.mint)}">Offer</button>` : ''}<button class="btn sm" data-check="${esc(c.mint)}">Check</button></span></div>`; }
function empty(msg, btn) { return `<div class="empty"><p>${msg}</p>${btn || ''}</div>`; }
function renderTab() { const body = $('#mktBody'); if (!body) return; if (!B && TAB !== 'trend') return;
  if (TAB === 'list') body.innerHTML = B.listings.length ? `<div class="grid">${B.listings.map(listingCard).join('')}</div>` : empty('Nothing is listed yet. The first creator to list sets the tone.', '<button class="btn pri sm" data-open="list">List your fees</button>');
  else if (TAB === 'offer') body.innerHTML = B.offers.length ? `<div class="grid">${B.offers.map(offerCard).join('')}</div>` : empty('No offers yet. Find an open coin under Trending coins and make the first one.', '<button class="btn sm" data-open="offer">Make an offer</button>');
  else if (TAB === 'deal') body.innerHTML = B.deals.length ? `<div class="grid">${B.deals.map(dealCard).join('')}</div>` : empty('No haloed deals yet. A deal lands here the moment a coin\u2019s split shows a buyer.');
  else if (TAB === 'mine') { const L = B.listings.filter(p => p.by === WL.pk), O = B.offers.filter(p => p.by === WL.pk); body.innerHTML = L.length + O.length ? `<div class="grid">${L.map(listingCard).join('')}${O.map(offerCard).join('')}</div>` : empty('You have no live posts.', '<button class="btn pri sm" data-open="list">List your fees</button><button class="btn sm" data-open="offer">Make an offer</button>'); }
  else if (TAB === 'trend') body.innerHTML = TR ? (TR.coins.length ? `<p class="mono small tr-h">pump.fun coins trending on Jupiter in the last hour, checked against pump.fun\u2019s accounts</p><div class="rows">${TR.coins.map(trendRow).join('')}</div>` : empty('No trending pump.fun coins right now.')) : '<div class="sk"></div><div class="sk"></div>';
  $$('.rv', body).forEach(el => H4.reveal && H4.reveal(el)); }
function paintDeals() { const el = $('#dealsMini'); if (!el || !B) return; const D = B.deals.slice(0, 3); el.innerHTML = D.length ? `<p class="mono small">Lit on the board</p><div class="grid">${D.map(dealCard).join('')}</div>` : ''; }
document.addEventListener('click', async e => {
  const r = e.target.closest('#retry'); if (r) { $('#mktBody').innerHTML = '<div class="sk"></div><div class="sk"></div>'; return TAB === 'trend' ? loadTrending() : loadBoard(); }
  const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); openPost(o.dataset.open); return; }
  const of = e.target.closest('[data-offer]'); if (of) return openPost('offer', of.dataset.offer, +of.dataset.p || 0);
  const ck = e.target.closest('[data-check]'); if (ck) { $('#lookIn').value = ck.dataset.check; check(ck.dataset.check); $('#check').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); return; }
  const cn = e.target.closest('[data-cancel]'); if (cn) { cn.disabled = true; try { await ensureWallet(); await signAndSend({ wallet: WL.pk, kind: 'cancel', ref: cn.dataset.cancel }, m => cn.textContent = m); toast('Taken down. The board updates in a moment.'); setTimeout(loadBoard, 2500); } catch (er) { toast(er.message); cn.disabled = false; cn.textContent = 'Take down'; } return; }
  const ls = e.target.closest('[data-list]'); if (ls) return openPost('list', ls.dataset.list);
});
$('#btnList').addEventListener('click', () => openPost('list')); $('#btnOffer').addEventListener('click', () => openPost('offer'));

// ---------------------------------------------------------------- check a coin
async function check(mint) { const out = $('#coinOut'); mint = String(mint || '').trim(); if (!mint) return; out.innerHTML = '<div class="sk tall"></div>';
  try { const c = await api('a=coin&mint=' + encodeURIComponent(mint)); LAST = c; out.innerHTML = coinCard(c); const u = $('#c-use'); if (u) u.hidden = c.fees24Sol == null; }
  catch (e) { out.innerHTML = empty(esc(e.message) + '.'); } }
function coinCard(c) { if (c.status === 'none') return empty('That address is not a pump.fun coin.'); const st = STATUS[c.status] || STATUS.none; const owner = c.admin || c.creator;
  const cols = c.status === 'locked' || c.status === 'sharing' ? splitColors(c.split, owner) : c.status === 'open' ? Array(5).fill(OFF) : Array(5).fill('#1b1b1e');
  const me = WL.pk, canList = me && me === c.seller && (c.status === 'open' || c.status === 'sharing'), canOffer = (c.status === 'open' || c.status === 'sharing') && me !== c.seller;
  const split = (c.split || []).map(s => `<li><span class="mono">${esc(short(s.a))}</span><b>${pct(s.bps)}</b>${s.a === owner ? '<em>creator</em>' : ''}</li>`).join('');
  const P = c.posts || { listings: [], offers: [] };
  return `<article class="coincard rv vis"><div class="cc-top">${icon(c)}<div class="pn"><b>${esc(c.name || short(c.mint))}</b><span class="mono">$${esc(c.symbol || '?')} · <button class="cab" data-copy="${esc(c.mint)}">${esc(short(c.mint))}</button> · ${c.graduated ? 'on PumpSwap' : 'on the curve'}</span></div>${pill(c.status)}</div>
    <div class="cc-mid"><div class="cc-halo">${haloMarkup(cols, 'bh')}<p class="mono">${c.status === 'locked' ? (c.split.filter(s => s.a !== owner).length ? 'Haloed: the split is written' : 'Locked with the creator alone') : c.status === 'sharing' ? 'Split open: one write left' : c.status === 'open' ? 'No split yet' : 'No creator fees to sell'}</p></div>
      <div class="cc-info"><p>${esc(st[1])}</p><dl class="pm mono"><div><dt>Market cap</dt><dd>${esc(usd(c.mcap))}</dd></div><div><dt>24h volume</dt><dd>${esc(usd(c.vol24))}</dd></div><div><dt>Creator rate now</dt><dd>${c.creatorBps != null ? pct(c.creatorBps) : '—'}</dd></div><div><dt>Fees, 24h est.</dt><dd class="hot">${c.fees24Sol != null ? esc(solf(c.fees24Sol)) + (c.fees24Usd != null ? ' · ' + esc(usd(c.fees24Usd)) : '') : '—'}</dd></div>${c.unclaimedSol != null ? `<div><dt>Waiting to be paid out</dt><dd>${esc(solf(c.unclaimedSol))}</dd></div>` : ''}<div><dt>Controls the fees</dt><dd>${c.seller ? esc(short(c.seller)) : '—'}</dd></div></dl>
        ${split ? `<p class="mono small">The split on pump.fun</p><ul class="shares">${split}</ul>` : ''}</div></div>
    <div class="pa">${canList ? `<button class="btn pri sm" data-list="${esc(c.mint)}">List these fees</button>` : ''}${canOffer ? `<button class="btn ${canList ? '' : 'pri '}sm" data-offer="${esc(c.mint)}">Make an offer</button>` : ''}<a class="chip" href="${pumpUrl(c.mint)}" target="_blank" rel="noopener">pump.fun</a><a class="chip" href="${scan('token', c.mint)}" target="_blank" rel="noopener">Solscan</a><span class="sp"></span><span class="mono small">${P.listings.length} listing${P.listings.length === 1 ? '' : 's'} · ${P.offers.length} offer${P.offers.length === 1 ? '' : 's'} on the board</span></div></article>`; }
$('#lookForm').addEventListener('submit', e => { e.preventDefault(); check($('#lookIn').value); });

// ---------------------------------------------------------------- the halo, to play with
(function haloPlay() { const el = $('#hpHalo'); if (!el) return; let sold = 0;
  function draw() { haloSVG(el, sold, { rx: 100, ry: 30, sw: 13 }); $('#hpBuy').textContent = sold * 20 + '%'; $('#hpKeep').textContent = (100 - sold * 20) + '%';
    $('#hpLine').textContent = sold === 0 ? 'Nothing sold. The creator keeps every fee.' : sold === 5 ? 'All five pieces sold. Every creator fee goes to the buyer, for good.' : `${sold} piece${sold > 1 ? 's' : ''} sold: ${sold * 20}% of every creator fee goes to the buyer, ${100 - sold * 20}% stays with the creator.`; }
  el.addEventListener('click', e => { const p = e.target.closest('path'); if (!p) return; const i = +p.dataset.i; sold = sold === i + 1 ? i : i + 1; draw(); });
  draw(); let auto = null; new IntersectionObserver(es => { clearInterval(auto); if (es[0].isIntersecting && !RM && sold === 0) { let k = 0; auto = setInterval(() => { if (k > 3) return clearInterval(auto); sold = ++k; draw(); }, 700); } }, { threshold: 0.5 }).observe(el); })();

// ---------------------------------------------------------------- price a stream (starts empty)
(function calc() { let pcs = 0; const v = id => { const x = parseFloat(($(id).value || '').replace(',', '.')); return isFinite(x) && x >= 0 ? x : null; };
  function run() { const fees = v('#c-fees'), price = v('#c-price'); const set = (id, t) => $(id).textContent = t;
    $$('#c-pcs button').forEach(b => b.classList.toggle('on', +b.dataset.p === pcs));
    if (fees == null || !pcs) { ['#o-day', '#o-back', '#o-30', '#o-365', '#o-yld', '#o-usd'].forEach(id => set(id, '—')); return; }
    const day = fees * pcs * 0.2; set('#o-day', solf(day)); set('#o-30', solf(day * 30)); set('#o-365', solf(day * 365)); set('#o-usd', H4.sol ? usd(day * 365 * H4.sol) : '—');
    if (price && day > 0) { const d = price / day; set('#o-back', d < 1 ? 'under a day' : d > 3650 ? 'over 10 years' : Math.round(d).toLocaleString('en-US') + ' days'); set('#o-yld', Math.round(day * 365 / price * 100).toLocaleString('en-US') + '%'); } else { set('#o-back', '—'); set('#o-yld', '—'); } }
  $('#c-pcs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pcs = +b.dataset.p; run(); } }); $$('#calc input').forEach(i => i.addEventListener('input', run));
  $('#c-use').addEventListener('click', () => { if (LAST && LAST.fees24Sol != null) { $('#c-fees').value = LAST.fees24Sol.toFixed(4); if (!pcs) pcs = 1; run(); } });
  addEventListener('h4lo:sol', run); run(); })();

// ---------------------------------------------------------------- posting: a listing, an offer or a take-down, signed by the wallet
async function signAndSend(body, st) { st('Preparing…'); const b = await post('build', body); const W = await web3(); const tx = W.Transaction.from(Uint8Array.from(atob(b.tx), c => c.charCodeAt(0)));
  st('Check your wallet…'); const signed = await WL.p.signTransaction(tx); const raw = signed.serialize({ requireAllSignatures: true, verifySignatures: true }); let bin = ''; raw.forEach(x => bin += String.fromCharCode(x));
  st('Posting…'); const r = await post('send', { tx: btoa(bin) }); refreshSol(); return r; }
const DLG = { kind: 'list', pieces: 0, open: false, coin: null };
function openPost(kind, mint, pieces) { const d = $('#postDlg'); DLG.kind = kind; DLG.pieces = pieces || 0; DLG.coin = null;
  $('#dlgKick').textContent = kind === 'list' ? 'New listing' : 'New offer'; $('#dlgTitle').textContent = kind === 'list' ? 'List your fees' : 'Make an offer'; $('#fGo').textContent = 'Sign and post';
  $('#fMint').value = mint || ''; $('#fPrice').value = ''; $('#fNote').value = ''; $('#fMsg').textContent = ''; $('#fMsg').className = 'fmsg mono'; $('#fCoin').innerHTML = ''; paintPieces();
  DLG.open = true; if (d.showModal) d.showModal(); else d.setAttribute('open', ''); if (mint) dlgCoin(); else setTimeout(() => $('#fMint').focus(), 50); }
$('#postDlg').addEventListener('close', () => { DLG.open = false; });
$('#postDlg').addEventListener('click', e => { if (e.target === $('#postDlg')) $('#postDlg').close(); });
function paintPieces() { const n = DLG.pieces; haloSVG($('#fHalo'), 0, { rx: 50, ry: 15, sw: 7, colors: Array.from({ length: 5 }, (_, i) => i < n ? OR : OFF) }); $$('#fPcs button').forEach(b => b.classList.toggle('on', +b.dataset.p === n)); $('#fShare').textContent = n ? `${n * 20}% of the creator fees` : 'pick 1 to 5'; }
$('#fPcs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { DLG.pieces = +b.dataset.p; paintPieces(); } });
let dlgT = null; $('#fMint').addEventListener('input', () => { clearTimeout(dlgT); dlgT = setTimeout(dlgCoin, 450); });
async function dlgCoin() { const m = $('#fMint').value.trim(); const box = $('#fCoin'); if (!m) { box.innerHTML = ''; DLG.coin = null; return; } if (m.length < 32) { box.innerHTML = ''; return; }
  box.innerHTML = '<span class="mono small">Reading the coin…</span>';
  try { const c = await api('a=coin&mint=' + encodeURIComponent(m)); DLG.coin = c; if (c.status === 'none') { box.innerHTML = '<span class="mono small bad">Not a pump.fun coin</span>'; return; }
    let note = ''; if (c.status === 'locked') note = '<span class="bad">Split already locked: it can\u2019t be sold</span>'; else if (c.status === 'cashback' || c.status === 'holders') note = `<span class="bad">${esc(STATUS[c.status][0])}: no creator fees to sell</span>`;
    else if (DLG.kind === 'list') note = !WL.pk ? 'Connect the wallet that controls these fees: ' + esc(short(c.seller)) : WL.pk === c.seller ? '<span class="ok">Your wallet controls these fees</span>' : '<span class="bad">Your wallet doesn\u2019t control these fees. It is ' + esc(short(c.seller)) + '</span>';
    else note = c.fees24Sol != null ? 'About ' + esc(solf(c.fees24Sol)) + ' in creator fees over the last 24h' : 'Open: you can make an offer';
    box.innerHTML = `${icon(c)}<div class="pn"><b>${esc(c.name || short(c.mint))}</b><span class="mono small">${note}</span></div>${pill(c.status)}`; }
  catch (e) { box.innerHTML = `<span class="mono small bad">${esc(e.message)}</span>`; DLG.coin = null; } }
$('#fGo').addEventListener('click', async () => { const msg = $('#fMsg'), go = $('#fGo'); const st = (m, c = '') => { msg.textContent = m; msg.className = 'fmsg mono ' + c; };
  const mint = $('#fMint').value.trim(), price = parseFloat(($('#fPrice').value || '').replace(',', '.'));
  if (!mint) return st('Paste the coin address', 'bad'); if (!DLG.pieces) return st('Pick 1 to 5 pieces', 'bad'); if (!(price > 0)) return st('Set a price in SOL', 'bad');
  go.disabled = true;
  try { await ensureWallet(); const r = await signAndSend({ wallet: WL.pk, kind: DLG.kind, mint, pieces: DLG.pieces, price, x: $('#fX').value, tg: $('#fTg').value, note: $('#fNote').value }, m => st(m));
    msg.innerHTML = `Posted. <a href="${scan('tx', r.sig)}" target="_blank" rel="noopener">See it on Solscan</a>. The board picks it up in a few seconds.`; msg.className = 'fmsg mono ok'; go.textContent = 'Done';
    setTimeout(() => { loadBoard(); setTab(DLG.kind === 'list' ? 'list' : 'offer'); }, 2500); setTimeout(() => { if (DLG.open) $('#postDlg').close(); go.disabled = false; }, 3200); }
  catch (e) { st(e && e.message ? e.message.replace(/^User rejected.*$/i, 'Cancelled in the wallet') : 'Something went wrong', 'bad'); go.disabled = false; } });

loadBoard(); setInterval(() => { if (!document.hidden) loadBoard(); }, 30000); setTimeout(loadTrending, 1500);
