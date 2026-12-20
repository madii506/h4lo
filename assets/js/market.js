/* H4LO market: human moves for sale, licensed by robots in SOL. Every post is a Solana memo; the board is read back from the chain through api/h4lo. */
import * as C from './core.js';
const API = 'api/h4lo';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H4 = window.H4 || (window.H4 = {}); const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const OR = '#FF5A1F', INK = 'rgba(238,235,228,.78)';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '—';
const num = (v, d) => String(+v.toFixed(d));
const solf = v => v == null ? '—' : v === 0 ? '0 SOL' : (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 100 ? v.toFixed(0) : v >= 1 ? num(v, 2) : v >= 0.01 ? num(v, 3) : num(v, 5)) + ' SOL';
const ago = ts => { if (!ts) return '—'; const s = Math.max(1, Date.now() / 1000 - ts); return s < 60 ? Math.floor(s) + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago'; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2800); };
const scan = (k, v) => `https://solscan.io/${k}/${v}`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'video'; } };
const taskName = seed => 'Task #' + String(seed).padStart(6, '0');
async function api(q) { const r = await fetch(API + '?' + q, { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The market could not be read'); return j; }
async function post(a, body) { const r = await fetch(API + '?a=' + a, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }

// ---------------------------------------------------------------- a recorded move drawn from above: the reach, the ring, the block and the gripper's path
function thumb(tr) {
  if (!tr || !tr.pad || !tr.cube) return '';
  const Y = z => (1.06 - z).toFixed(3), X = x => (+x).toFixed(3), P = tr.path || [];
  let L = ''; for (let i = 1; i < P.length; i++) L += `<line x1="${X(P[i - 1][0])}" y1="${Y(P[i - 1][1])}" x2="${X(P[i][0])}" y2="${Y(P[i][1])}" stroke="${P[i][2] ? OR : INK}"/>`;
  return `<svg class="mv-svg" viewBox="-1.1 -0.03 2.2 1.14" aria-hidden="true"><path class="reach" d="M-0.98 1.06A0.98 0.98 0 0 1 0.98 1.06"/><circle class="ring" cx="${X(tr.pad[0])}" cy="${Y(tr.pad[1])}" r="0.1"/><rect class="blk" x="${X(tr.cube[0] - 0.045)}" y="${Y(tr.cube[1] + 0.045)}" width="0.09" height="0.09"/><g class="pth">${L}</g><circle class="base" cx="0" cy="1.06" r="0.03"/></svg>`;
}
const vidTile = m => `<div class="mv-vid"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="none" stroke="rgba(238,235,228,.3)"/><path d="M16 13l12 7-12 7z" fill="#EEEBE4"/></svg><span class="mono">${esc(host(m.url))}</span></div>`;
function localTrace(run) {
  try { const s = C.replay(run, true), t = C.task(run.seed), A = s.path || [], k = Math.ceil(A.length / 48) || 1;
    return { path: A.filter((_, i) => A.length <= 48 || i % k === 0).map(p => [p[0], p[1], p[5]]), cube: [t.cube.x, t.cube.z], pad: [t.pad.x, t.pad.z], done: !!s.done, skills: C.SKILLS.filter(q => s.sk[q.k] || (q.k === 'place' && s.done)).length };
  } catch (e) { return null; }
}
const moveLine = m => m.type === 'sim' ? `Recorded move · ${esc(m.dur)}s · ${esc(m.skills)} of 5 skills` : `Video · ${esc(host(m.url))}`;

// ---------------------------------------------------------------- wallet: Phantom, Solflare or Backpack, signing with the wallet's own prompt
const WALLETS = [['Phantom', () => window.phantom && window.phantom.solana, 'https://phantom.com/download'], ['Solflare', () => window.solflare && window.solflare.isSolflare && window.solflare, 'https://solflare.com/download'], ['Backpack', () => window.backpack, 'https://backpack.app/download']];
const WL = { pk: null, p: null, name: null, sol: null, holder: null };
let w3 = null; const web3 = () => w3 || (w3 = new Promise((ok, no) => { if (window.solanaWeb3) return ok(window.solanaWeb3); const s = document.createElement('script'); s.src = 'assets/js/web3.min.js'; s.onload = () => ok(window.solanaWeb3); s.onerror = () => { w3 = null; no(new Error('The signing library did not load. Try again.')); }; document.head.appendChild(s); }));
const walletChoices = () => `<span class="wch">${WALLETS.map(([n, f]) => `<button type="button" class="chip" data-w="${n}">${n}${f() ? '' : ' · install'}</button>`).join('')}</span>`;
async function connectWith(name) { const w = WALLETS.find(x => x[0] === name), p = w && w[1](); if (!p) { window.open(w[2], '_blank', 'noopener'); return null; }
  const r = await p.connect(); onConnect(((r && r.publicKey) || p.publicKey).toString(), p, name); return WL.pk; }
function onConnect(pk, p, name) { const changed = WL.pk !== pk; WL.pk = pk; WL.p = p; WL.name = name; if (changed) { WL.sol = null; WL.holder = null; } H4.store && H4.store.set('h4lo:w', name);
  if (p.on && !p._h4) { p._h4 = 1; p.on('accountChanged', k => { if (k) onConnect(k.toString(), p, name); else disconnect(); }); }
  paintWallet(); refreshSol(); $('#tabMine').hidden = false; renderTab();
  if ($('#sellDlg').open && /wallet/i.test($('#fMsg').textContent)) setMsg('Connected. Press Sign and list.', 'ok');
  if ($('#buyDlg').open && /wallet/i.test($('#bMsg').textContent)) setB('Connected. Press the button to pay and license.', 'ok'); }
async function disconnect() { try { await WL.p.disconnect(); } catch (e) { } WL.pk = null; WL.p = null; WL.sol = null; WL.holder = null; H4.store && H4.store.set('h4lo:w', null); paintWallet(); $('#tabMine').hidden = true; if (TAB === 'mine') setTab('sale'); else renderTab(); }
async function refreshSol() { if (!WL.pk) return; try { const v = await api('a=wallet&addr=' + WL.pk); if (v.wallet === WL.pk) { WL.sol = v.sol; WL.holder = v.holder; paintWallet(); } } catch (e) { } }
function paintWallet() { const b = $('#wbtn'); if (!b) return; if (WL.pk) { b.classList.remove('pri'); b.innerHTML = `<span class="wdot"></span>${WL.sol != null ? esc(solf(WL.sol)) : esc(short(WL.pk))}`; } else { b.classList.add('pri'); b.textContent = 'Connect'; } }
function openWalletMenu(force) { const m = $('#wmenu'); if (!force && !m.hidden) { m.hidden = true; return; }
  m.innerHTML = WL.pk ? `<p class="mono small">${esc(WL.name || 'Wallet')} · ${esc(short(WL.pk))}${WL.holder ? ' · halo' : ''}</p><button data-w="mine">My moves</button><button data-w="copy">Copy address</button><button data-w="out">Disconnect</button>`
    : `<p class="mono small">Connect a Solana wallet</p>` + WALLETS.map(([n, f]) => `<button data-w="${n}">${n}${f() ? '' : ' <em>install</em>'}</button>`).join('');
  m.hidden = false; }
// a modal dialog makes the nav unreachable, so dialogs connect with their own buttons
async function needWallet(say) { if (WL.pk) return true; const have = WALLETS.filter(w => w[1]());
  if (have.length === 1) { try { await connectWith(have[0][0]); return !!WL.pk; } catch (e) { say('Connection cancelled', 'bad'); return false; } }
  say('Connect a wallet to sign: ' + walletChoices(), '', true); return false; }
document.addEventListener('click', async e => { const b = e.target.closest('#wbtn'); if (b) { e.stopPropagation(); openWalletMenu(); return; }
  const w = e.target.closest('[data-w]'); if (w) { const k = w.dataset.w; $('#wmenu').hidden = true;
    if (k === 'out') return disconnect(); if (k === 'copy') { try { navigator.clipboard.writeText(WL.pk).catch(() => { }); } catch (er) { } return toast('Address copied'); }
    if (k === 'mine') { setTab('mine'); $('#market').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); return; }
    try { const pk = await connectWith(k); if (pk) toast('Connected ' + short(pk)); } catch (er) { toast('Connection cancelled'); } return; }
  if (!e.target.closest('#acct')) $('#wmenu').hidden = true; });
(async () => { const name = H4.store && H4.store.get('h4lo:w', null); const w = WALLETS.find(x => x[0] === name), p = w && w[1](); if (!p) return; try { const r = await p.connect({ onlyIfTrusted: true }); const k = (r && r.publicKey) || p.publicKey; if (k) onConnect(k.toString(), p, name); } catch (e) { } })();

// sign every transaction of a post (a recorded move is its data memos plus the listing) and hand them to the relay
async function signAndSend(body, st) {
  st('Preparing…'); const b = await post('build', body); const W = await web3();
  const txs = (b.txs || [b.tx]).map(x => W.Transaction.from(Uint8Array.from(atob(x), c => c.charCodeAt(0))));
  st(txs.length > 1 ? `Check your wallet: ${txs.length} to sign…` : 'Check your wallet…');
  let signed; if (txs.length > 1 && WL.p.signAllTransactions) signed = await WL.p.signAllTransactions(txs); else { signed = []; for (const t of txs) signed.push(await WL.p.signTransaction(t)); }
  const enc = t => { const raw = t.serialize({ requireAllSignatures: true, verifySignatures: true }); let bin = ''; raw.forEach(x => bin += String.fromCharCode(x)); return btoa(bin); };
  st(txs.length > 1 ? 'Posting the move…' : 'Posting…'); const r = await post('send', { txs: signed.map(enc) }); refreshSol(); return r;
}

// ---------------------------------------------------------------- the board
let B = null, TAB = 'sale', loading = false, fresh = 0;
const MOVES = new Map();
async function loadBoard(force) { if (loading && !force) return; loading = true;
  try { B = await api('a=board' + (force ? '&f=' + (++fresh) + Date.now() : '')); H4.board = B; paint(); }
  catch (e) { if (!B) $('#mktBody').innerHTML = empty(esc(e.message) + '.', '<button class="btn sm" id="retry">Try again</button>'); }
  finally { loading = false; } }
function paint() { const T = B.totals || {}; const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#n-sale', T.moves ?? 0); set('#n-lic', T.licences ?? 0); set('#n-top', (B.top || []).length);
  $('#mktFoot').innerHTML = `Read from Solana: <a href="${scan('account', esc(B.tag))}" target="_blank" rel="noopener">tag ${esc(short(B.tag))}</a> · ${T.posts ?? 0} posts read · ${T.sol ? esc(solf(T.sol)) + ' paid to movers' : 'no licences yet'}`;
  const st = $('#specTag'); if (st && B.tag) st.textContent = B.tag.slice(0, 6) + '…' + B.tag.slice(-4);
  renderTab(); dispatchEvent(new Event('h4lo:board')); }
function setTab(t) { TAB = t; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); renderTab(); }
const empty = (msg, btn) => `<div class="empty"><p>${msg}</p>${btn ? `<div class="e-act">${btn}</div>` : ''}</div>`;
function card(m) { const me = WL.pk, mine = me && m.by === me, lic = me && m.buyers.some(b => b.by === me), sim = m.type === 'sim';
  const act = mine ? `<button class="btn sm" data-cancel="${esc(m.id)}">Take down</button>` : lic ? `<span class="chip okc">Licensed</span>` : `<button class="btn pri sm" data-buy="${esc(m.id)}">License · ${esc(solf(m.price))}</button>`;
  const more = sim ? `<button class="btn sm" data-replay="${esc(m.id)}">Replay</button><button class="btn sm" data-dl="${esc(m.id)}">Download</button>` : `<a class="btn sm" href="${esc(m.url)}" target="_blank" rel="noopener nofollow ugc">Watch</a>`;
  const contact = [m.x ? `<a class="chip" href="https://x.com/${esc(m.x)}" target="_blank" rel="noopener">X @${esc(m.x)}</a>` : '', m.tg ? `<a class="chip" href="https://t.me/${esc(m.tg)}" target="_blank" rel="noopener">TG @${esc(m.tg)}</a>` : ''].join('');
  return `<article class="post move${m.halo ? ' haloed' : ''}${mine ? ' mine' : ''}" data-id="${esc(m.id)}"><div class="mv-top">${sim ? thumb(m.trace) : vidTile(m)}${m.halo ? '<span class="hbadge mono"><i class="hb"></i>Halo</span>' : ''}</div>
    <div class="pn"><b>${esc(m.title)}</b><span class="mono">${moveLine(m)}</span></div>
    <dl class="pm"><div><dt>Price</dt><dd class="hot">${esc(solf(m.price))}</dd></div><div><dt>Licences</dt><dd>${esc(m.licences)}</dd></div><div><dt>Seller</dt><dd><a href="${scan('account', esc(m.by))}" target="_blank" rel="noopener">${esc(short(m.by))}</a>${mine ? ' · you' : ''}</dd></div><div><dt>Listed</dt><dd>${esc(ago(m.at))}</dd></div></dl>
    ${m.note ? `<p class="pnote">${esc(m.note)}</p>` : ''}
    <div class="pa">${act}${more}${contact ? '<span class="sp"></span>' + contact : ''}</div></article>`; }
const licRow = s => `<div class="lrow"><span class="lt"><b>${esc(s.title)}</b><small class="mono">${s.type === 'sim' ? 'Recorded move' : 'Video'}</small></span><span class="mono lw"><a href="${scan('account', esc(s.by))}" target="_blank" rel="noopener">${esc(short(s.by))}</a><i>→</i><a href="${scan('account', esc(s.seller))}" target="_blank" rel="noopener">${esc(short(s.seller))}</a></span><b class="mono hot">${esc(solf(s.sol))}</b><span class="mono dim">${esc(ago(s.at))}</span><a class="chip" href="${scan('tx', esc(s.sig))}" target="_blank" rel="noopener">Tx</a></div>`;
const topRow = (t, i) => `<div class="lrow top"><span class="mono rk">${String(i + 1).padStart(2, '0')}</span><span class="mono lw"><a href="${scan('account', esc(t.wallet))}" target="_blank" rel="noopener">${esc(short(t.wallet))}</a>${t.halo ? '<i class="hb" title="Holds $H4LO"></i>' : ''}</span><span class="mono dim">${esc(t.moves)} ${t.moves === 1 ? 'move' : 'moves'}</span><span class="mono dim">${esc(t.licences)} ${t.licences === 1 ? 'licence' : 'licences'}</span><b class="mono hot">${esc(solf(t.sol))}</b></div>`;
function renderTab() { const body = $('#mktBody'); if (!body || !B) return; const me = WL.pk;
  if (TAB === 'sale') body.innerHTML = B.moves.length ? `<div class="grid">${B.moves.map(card).join('')}</div>` : empty('No moves for sale yet. Record one and be the first on the market.', '<a class="btn pri sm" href="#teach">Record a move</a><button class="btn sm" data-sellvid>Sell a video</button>');
  else if (TAB === 'lic') body.innerHTML = (B.sales || []).length ? `<div class="rows">${B.sales.map(licRow).join('')}</div>` : empty('No licences yet. The first one shows here with its transaction.');
  else if (TAB === 'top') body.innerHTML = (B.top || []).length ? `<div class="rows">${B.top.map(topRow).join('')}</div>` : empty('Movers show here after their first licence.');
  else if (TAB === 'mine') { if (!me) { body.innerHTML = empty('Connect a wallet to see your moves.', walletChoices()); return; }
    const mine = B.moves.filter(m => m.by === me), got = B.moves.filter(m => m.buyers.some(b => b.by === me));
    body.innerHTML = mine.length || got.length ? (mine.length ? `<p class="mono small tr-h">Listed by you</p><div class="grid">${mine.map(card).join('')}</div>` : '') + (got.length ? `<p class="mono small tr-h${mine.length ? ' gap' : ''}">Licensed by you</p><div class="grid">${got.map(card).join('')}</div>` : '')
      : empty('Nothing listed or licensed from this wallet yet.', '<a class="btn pri sm" href="#teach">Record a move</a><button class="btn sm" data-sellvid>Sell a video</button>'); } }

async function getMove(id) { if (MOVES.has(id)) return MOVES.get(id); const m = await api('a=move&id=' + encodeURIComponent(id)); MOVES.set(id, m); return m; }
async function busy(btn, label, fn) { const t = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = label; } try { return await fn(); } catch (er) { toast(er.message); } finally { if (btn) { btn.disabled = false; btn.textContent = t; } } }
const replay = (id, btn) => busy(btn, 'Loading…', async () => { const m = await getMove(id); if (!window.H4.replayMove) throw new Error('The sim could not start on this device'); window.H4.replayMove({ seed: m.seed, acts: m.acts }); });
async function saveMove(id) { const m = await getMove(id); const blob = new Blob([JSON.stringify(m)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `h4lo-move-${id.slice(0, 8)}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const download = (id, btn) => busy(btn, 'Loading…', async () => { await saveMove(id); toast('Move downloaded'); });
async function cancel(id, btn) { btn.disabled = true;
  try { if (!WL.pk) await needWallet(m => toast(m.replace(/<[^>]+>/g, ''))); if (!WL.pk) { btn.disabled = false; return; }
    await signAndSend({ wallet: WL.pk, kind: 'cancel', ref: id }, m => btn.textContent = m); toast('Taken down. The market updates in a moment.'); setTimeout(() => loadBoard(true), 2500); setTimeout(() => loadBoard(true), 9000); }
  catch (er) { toast(er.message); btn.disabled = false; btn.textContent = 'Take down'; } }
document.addEventListener('click', e => {
  const tb = e.target.closest('#tabs button'); if (tb) return setTab(tb.dataset.t);
  if (e.target.closest('#retry')) { $('#mktBody').innerHTML = '<div class="sk"></div><div class="sk"></div>'; return loadBoard(true); }
  if (e.target.closest('#btnVid, [data-sellvid]')) return openSell('vid');
  const by = e.target.closest('[data-buy]'); if (by) return openBuy(by.dataset.buy);
  const rp = e.target.closest('[data-replay]'); if (rp) return replay(rp.dataset.replay, rp);
  const dl = e.target.closest('[data-dl]'); if (dl) return download(dl.dataset.dl, dl);
  const cn = e.target.closest('[data-cancel]'); if (cn) return cancel(cn.dataset.cancel, cn);
});
loadBoard(); setInterval(() => { if (!document.hidden) loadBoard(); }, 30000);

// ---------------------------------------------------------------- selling: a recorded move from the sim, or a link to a video of your hands
const DLG = { kind: 'run', run: null };
function setMsg(t, cls, html) { const m = $('#fMsg'); m.className = 'fmsg mono' + (cls ? ' ' + cls : ''); if (html) m.innerHTML = t; else m.textContent = t; }
function openSell(kind, run) {
  if (kind === 'run' && (!run || !Array.isArray(run.acts))) return;
  if (kind === 'run' && run.acts.length > 1800) return toast('Moves of up to 30 seconds can be sold');
  DLG.kind = kind; DLG.run = run || null;
  ['#fPrice', '#fX', '#fTg', '#fNote', '#fUrl', '#fTitle'].forEach(s => $(s).value = ''); setMsg('');
  const go = $('#fGo'); go.disabled = false; go.textContent = 'Sign and list';
  $('#fVid').hidden = kind !== 'vid'; const fr = $('#fRun'); fr.hidden = kind !== 'run';
  if (kind === 'run') { const tr = localTrace(run), n = run.acts.length;
    $('#dlgKick').textContent = 'Recorded move · ' + taskName(run.seed); $('#dlgTitle').textContent = 'Sell this move';
    fr.innerHTML = `${tr ? thumb(tr) : ''}<dl class="pm"><div><dt>Length</dt><dd>${(n / 60).toFixed(1)}s</dd></div><div><dt>Steps</dt><dd>${n}</dd></div><div><dt>Skills</dt><dd>${tr ? tr.skills + ' of 5' : '—'}</dd></div><div><dt>Replay</dt><dd class="${tr && tr.done ? 'ok' : 'bad'}">${tr && tr.done ? 'finishes the task' : 'does not finish'}</dd></div></dl>`;
    $('#fSmall').textContent = 'The whole move goes on-chain as a few Solana memos plus the listing, signed by your wallet, about 0.000006 SOL each in network fees. H4LO takes nothing.'; }
  else { $('#dlgKick').textContent = 'Video of your hands'; $('#dlgTitle').textContent = 'Sell a video';
    $('#fSmall').textContent = 'A video listing is one Solana memo with your link, title and price, about 0.000006 SOL in network fees. The market can\u2019t replay a video, so it is shown as one.'; }
  if (B && B.holdMin && WL.pk && WL.holder === false) setMsg(`Selling needs ${B.holdMin.toLocaleString('en-US')} $H4LO in this wallet.`, 'bad');
  $('#sellDlg').showModal(); setTimeout(() => (kind === 'vid' ? $('#fUrl') : $('#fPrice')).focus(), 60);
}
addEventListener('h4lo:sell', e => openSell('run', e.detail));
$('#fGo').addEventListener('click', async () => {
  const go = $('#fGo'); const price = parseFloat(($('#fPrice').value || '').replace(',', '.'));
  if (!(price > 0)) return setMsg('Set a price in SOL', 'bad'); if (price > 100) return setMsg('Prices go up to 100 SOL', 'bad');
  const body = { kind: DLG.kind === 'run' ? 'sim' : 'video', price, x: $('#fX').value.trim(), tg: $('#fTg').value.trim(), note: $('#fNote').value.trim() };
  if (DLG.kind === 'run') body.run = { seed: DLG.run.seed, acts: DLG.run.acts };
  else { body.url = $('#fUrl').value.trim(); body.title = $('#fTitle').value.trim(); if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(body.url)) return setMsg('Paste a https:// link to the video', 'bad'); if (body.title.length < 3) return setMsg('Say what the move is, in a few words', 'bad'); }
  if (!(await needWallet(setMsg))) return; body.wallet = WL.pk; go.disabled = true;
  try { await signAndSend(body, m => go.textContent = m); setMsg('Listed. It shows on the market in a few seconds.', 'ok'); go.textContent = 'Listed'; toast('Listed on the market');
    setTimeout(() => { if ($('#sellDlg').open) $('#sellDlg').close(); setTab('mine'); }, 1500); setTimeout(() => loadBoard(true), 2500); setTimeout(() => loadBoard(true), 9000); setTimeout(() => loadBoard(true), 20000); }
  catch (er) { setMsg(er.message, 'bad'); go.disabled = false; go.textContent = 'Sign and list'; }
});

// ---------------------------------------------------------------- licensing: the SOL goes to the seller in the same transaction as the licence memo
let BUY = null;
function setB(t, cls, html) { const m = $('#bMsg'); m.className = 'fmsg mono' + (cls ? ' ' + cls : ''); if (html) m.innerHTML = t; else m.textContent = t; }
const buyLabel = m => `Pay ${solf(m.price)} and license`;
function openBuy(id) { const m = B && B.moves.find(x => x.id === id); if (!m) return toast('That move is no longer on the market'); BUY = m;
  $('#bMove').innerHTML = (m.type === 'sim' ? thumb(m.trace) : vidTile(m)) + `<div class="pn"><b>${esc(m.title)}</b><span class="mono">${moveLine(m)}</span></div>`;
  $('#bInfo').innerHTML = `<div><dt>Price</dt><dd class="hot">${esc(solf(m.price))}</dd></div><div><dt>Paid to</dt><dd>${esc(short(m.by))}</dd></div><div><dt>Licences so far</dt><dd>${esc(m.licences)}</dd></div><div><dt>Network fee</dt><dd>≈ 0.000006 SOL</dd></div>`;
  setB(m.type === 'sim' ? 'The move file downloads as soon as the licence lands.' : 'The video link stays on the card; the licence is your on-chain record.');
  const go = $('#bGo'); go.disabled = false; go.textContent = buyLabel(m); $('#buyDlg').showModal(); }
$('#bGo').addEventListener('click', async () => { const m = BUY; if (!m) return; const go = $('#bGo');
  if (!(await needWallet(setB))) return;
  if (m.by === WL.pk) return setB('This is your own move', 'bad'); if (m.buyers.some(b => b.by === WL.pk)) return setB('This wallet already licensed this move', 'bad');
  if (WL.sol != null && WL.sol < m.price + 0.00002) return setB(`This wallet has ${solf(WL.sol)}. The licence is ${solf(m.price)}.`, 'bad');
  go.disabled = true;
  try { await signAndSend({ wallet: WL.pk, kind: 'buy', ref: m.id }, t => go.textContent = t); MOVES.delete(m.id); setB('Licensed. The seller has been paid.', 'ok'); go.textContent = 'Licensed'; toast('Licensed');
    if (m.type === 'sim') { try { await saveMove(m.id); } catch (e) { } }
    setTimeout(() => { if ($('#buyDlg').open) $('#buyDlg').close(); }, 1800); setTimeout(() => loadBoard(true), 2500); setTimeout(() => loadBoard(true), 9000); }
  catch (er) { setB(er.message, 'bad'); go.disabled = false; go.textContent = buyLabel(m); } });

// ---------------------------------------------------------------- for robots: the same API, shown with the real address of this site
const ORIGIN = location.protocol === 'https:' ? location.origin : 'https://h4lo.vercel.app';
const CODE = `import { Keypair, Transaction } from '@solana/web3.js';
const H4LO = '${ORIGIN}/api/h4lo';
const get = q => fetch(\`\${H4LO}?\${q}\`).then(r => r.json());
const post = (a, body) => fetch(\`\${H4LO}?a=\${a}\`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body) }).then(r => r.json());

// 1. read the market, pick a move
const { moves } = await get('a=board');
const mv = moves.filter(m => m.type === 'sim' && m.skills === 5)
  .sort((a, b) => a.price - b.price)[0];

// 2. license it from the agent's own wallet
const agent = Keypair.fromSecretKey(AGENT_SECRET_KEY);
const { tx } = await post('build',
  { wallet: agent.publicKey.toBase58(), kind: 'buy', ref: mv.id });
const t = Transaction.from(Buffer.from(tx, 'base64'));
t.sign(agent);
await post('send', { tx: t.serialize().toString('base64') });

// 3. download it: [vx, vy, vz, grip] per step, 60 a second
const move = await get(\`a=move&id=\${mv.id}\`);`;
const PROMPT = `Read ${ORIGIN}/api/h4lo?a=board and pick the cheapest recorded move with all 5 skills. License it from your own Solana wallet: POST {"wallet": your address, "kind": "buy", "ref": the move id} to ${ORIGIN}/api/h4lo?a=build, sign the transaction it returns, then POST it as {"tx": base64} to ${ORIGIN}/api/h4lo?a=send. Download the move from ${ORIGIN}/api/h4lo?a=move&id=<move id> and replay its acts at 60 steps a second from its seed.`;
$('#apiCode').textContent = CODE; $('#apiPrompt').textContent = PROMPT;
const copy = (btn, text) => { try { navigator.clipboard.writeText(text).catch(() => { }); } catch (e) { } const t = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => btn.textContent = t, 1200); };
$('#codeCopy').addEventListener('click', e => copy(e.currentTarget, CODE));
$('#promptCopy').addEventListener('click', e => copy(e.currentTarget, PROMPT));
$('#apiTry').addEventListener('click', async e => { const b = e.currentTarget, out = $('#apiOut'); b.disabled = true; b.textContent = 'Reading…'; const t0 = performance.now();
  try { const j = await api('a=board&f=' + Date.now()); const f = j.moves[0], T = j.totals || {};
    const o = { tag: j.tag, moves: T.moves, recorded: T.sim, videos: T.video, licences: T.licences, sol_paid: T.sol, posts_read: T.posts, first: f ? { id: f.id.slice(0, 16) + '…', type: f.type, title: f.title, price: f.price, ...(f.type === 'sim' ? { seconds: f.dur, skills: f.skills } : { url: f.url }), licences: f.licences } : null };
    out.textContent = `GET /api/h4lo?a=board · ${Math.round(performance.now() - t0)} ms\n\n` + JSON.stringify(o, null, 2); }
  catch (er) { out.textContent = er.message; }
  finally { b.disabled = false; b.textContent = 'Fetch again'; } });
