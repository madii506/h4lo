// H4LO API: the halo marketplace for pump.fun creator fees.
// The board has no database. A listing, an offer or a cancel is a Solana memo ("h4lo:{...}") signed by the wallet that posts it, plus a
// 0-lamport transfer to a tag address nobody holds a key for, so the chain itself lists every post. Coin state (who controls the creator
// fees, whether the split is still open or already locked, the split itself) is read live from pump.fun's own accounts with pump.fun's SDK.
// H4LO never holds SOL, fees or keys: deals settle between the two wallets, and the board marks a deal done when the coin's split shows it.
// GET  a=board · a=coin&mint= · a=trending · a=wallet&addr= · a=stats
// POST a=build {wallet, kind: list|offer|cancel, mint, pieces, price, x, tg, note, ref} · a=send {tx}
const { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction, ComputeBudgetProgram } = require('@solana/web3.js');
const { getAssociatedTokenAddressSync, NATIVE_MINT } = require('@solana/spl-token');
const BN = require('bn.js');
const P = require('@pump-fun/pump-sdk');
const PS = require('@pump-fun/pump-sdk/swap');
const CFG = (() => { try { return require('./h4lo-config.json'); } catch { return {}; } })();

const RPCS = [process.env.RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean);
async function rpcFetch(url, opts) { let last = null; for (let round = 0; round < 2; round++) { for (const u of RPCS) { try { const r = await fetch(u, { ...opts, signal: AbortSignal.timeout(12000) }); if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) { last = r; continue; } return r; } catch (e) { last = e; } } await new Promise(r => setTimeout(r, 600)); } if (last instanceof Error) throw last; return last; }
const conn = new Connection(RPCS[0], { commitment: 'confirmed', fetch: rpcFetch, disableRetryOnRateLimit: true });

const JUP = 'https://lite-api.jup.ag';
const SOL_MINT = 'So11111111111111111111111111111111111111112';
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
// the board's tag: a program address with no private key, so nobody can sign for it or move anything from it
const TAG = PublicKey.findProgramAddressSync([Buffer.from('h4lo board v1')], MEMO)[0];
const HOLD_MINT = (() => { try { const s = process.env.H4LO_CA || CFG.ca; return s ? new PublicKey(s) : null; } catch { return null; } })();
const HOLD_MIN = +(process.env.H4LO_HOLD_MIN || CFG.holdMin || 1000000);
const PREFIX = 'h4lo:';
const RENT0 = 890880; // rent-exempt minimum of an empty account, left in every vault

const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const pk = (s, what) => { try { return new PublicKey(String(s).trim()); } catch { throw new Error(what || 'That is not a Solana address'); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; const v = await fn(); cache.set(k, { t: Date.now(), v }); return v; };
const try_ = (fn, d = null) => { try { return fn(); } catch { return d; } };
async function getJ(url, ms = 8000) { for (let k = 0; k < 2; k++) { const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } }); if (r.status === 429 && !k) { await sleep(1200); continue; } if (!r.ok) throw new Error(url.split('/')[2] + ' ' + r.status); return r.json(); } }
async function multi(keys) { const outA = []; for (let i = 0; i < keys.length; i += 99) outA.push(...await conn.getMultipleAccountsInfo(keys.slice(i, i + 99))); return outA; }

// ---------------------------------------------------------------- prices and coin data (Jupiter)
function jupRow(t) { const s = t.stats24h || {}; const vol = (+s.buyVolume || 0) + (+s.sellVolume || 0); return { name: t.name || '', symbol: t.symbol || '', icon: t.icon || null, usd: t.usdPrice ?? null, mcap: t.mcap ?? t.fdv ?? null, liq: t.liquidity ?? null, vol24: vol || (s.buyVolume == null && s.sellVolume == null ? null : 0), ch24: s.priceChange ?? null, launchpad: t.launchpad || null }; }
async function jupInfo(mints) { const o = {}; const L = [...new Set(mints)].filter(Boolean); for (let i = 0; i < L.length; i += 90) { try { const j = await getJ(`${JUP}/tokens/v2/search?query=${L.slice(i, i + 90).join(',')}`); for (const t of j || []) o[t.id] = jupRow(t); } catch (e) { } } return o; }
const solUsd = () => memo('solusd', 30000, async () => ((await jupInfo([SOL_MINT]))[SOL_MINT] || {}).usd || null);

// ---------------------------------------------------------------- pump.fun fee schedule (read from the chain, cached)
const feeState = () => memo('fees', 600000, async () => { const [g, f] = await conn.getMultipleAccountsInfo([P.GLOBAL_PDA, P.PUMP_FEE_CONFIG_PDA]); return { global: g ? P.PUMP_SDK.decodeGlobal(g) : null, feeConfig: f ? P.PUMP_SDK.decodeFeeConfig(f) : null }; });
function creatorBps(st, c, mcapUsd, sol) {
  if (!st || !st.feeConfig) return null;
  return try_(() => {
    if (c.pool) { const own = c.pool.creatorFeeBps && !c.pool.creatorFeeBps.isZero() ? c.pool.creatorFeeBps.toNumber() : 0; if (own) return own; if (mcapUsd == null || !sol) return null;
      return P.selectCurveFeeSchedule({ feeConfig: st.feeConfig, quoteMint: c.pool.quoteMint, marketCap: new BN(Math.floor(mcapUsd / sol * 1e9).toString()) }).creatorFeeBps.toNumber(); }
    if (!st.global) return null;
    return P.computeFeesBps({ global: st.global, feeConfig: st.feeConfig, mintSupply: c.bc.tokenTotalSupply, virtualQuoteReserves: c.bc.virtualQuoteReserves, virtualTokenReserves: c.bc.virtualTokenReserves, quoteMint: c.bc.quoteMint, creatorFeeBps: c.bc.creatorFeeBps }).creatorFeeBps.toNumber();
  });
}

// ---------------------------------------------------------------- coin state: who controls the creator fees, and whether the split is open or locked
// status: open (fees go straight to the creator; no split yet) · sharing (pump.fun fee sharing is on and can still be written once)
//         locked (the split is written and can't be changed by the creator) · cashback (fees go to traders) · holders (fees go to holders)
//         none (not a pump.fun coin)
function readCoin(mint, acc) {
  const [a0, a1, a2] = acc; const bc = a0 ? try_(() => P.PUMP_SDK.decodeBondingCurveNullable(a0)) : null;
  if (!bc) return { mint: mint.toBase58(), status: 'none' };
  const pool = a1 ? try_(() => PS.PUMP_AMM_SDK.decodePoolNullable(a1)) : null; const cfg = a2 ? try_(() => P.PUMP_SDK.decodeSharingConfig(a2)) : null;
  const creator = pool ? pool.coinCreator : bc.creator, graduated = !!pool || !!bc.complete;
  const c = { mint: mint.toBase58(), graduated, bc, pool, cfg, creator: creator.toBase58(), seller: null, admin: cfg ? cfg.admin.toBase58() : null, split: [], status: 'open' };
  if (bc.isCashbackCoin || (pool && pool.isCashbackCoin)) c.status = 'cashback';
  else if ((pool && pool.isHolderReward) || try_(() => creator.equals(P.holderRewardsPda(mint)), false)) c.status = 'holders';
  else if (cfg) { const ed = P.isSharingConfigEditable({ sharingConfig: cfg }); c.status = ed ? 'sharing' : 'locked'; c.seller = ed ? cfg.admin.toBase58() : null; c.split = cfg.shareholders.map(s => ({ a: s.address.toBase58(), bps: s.shareBps })); }
  else { c.seller = c.creator; c.split = [{ a: c.creator, bps: 10000 }]; }
  return c;
}
async function coinStates(mintStrs) {
  const mints = [...new Set(mintStrs)].map(s => try_(() => new PublicKey(s))).filter(Boolean); if (!mints.length) return {};
  const keys = mints.flatMap(m => [P.bondingCurvePda(m), P.canonicalPumpPoolPda(m), P.feeSharingConfigPda(m)]);
  const accs = await multi(keys); const o = {}; mints.forEach((m, i) => { o[m.toBase58()] = readCoin(m, accs.slice(i * 3, i * 3 + 3)); }); return o;
}
// what the page needs about a coin: the state above plus name, picture, market numbers and a creator fee estimate
async function coinViews(mintStrs, opts = {}) {
  const [S, J, st, sol] = await Promise.all([coinStates(mintStrs), opts.jup || jupInfo(mintStrs), feeState().catch(() => null), solUsd().catch(() => null)]);
  const views = {};
  for (const [m, c] of Object.entries(S)) {
    const j = J[m] || {}; const bps = c.status === 'none' ? null : creatorBps(st, c, j.mcap, sol);
    const est = bps != null && j.vol24 != null ? j.vol24 * bps / 10000 : null;
    views[m] = { mint: m, status: c.status, graduated: !!c.graduated, creator: c.creator || null, seller: c.seller, admin: c.admin, split: c.split || [], name: j.name || '', symbol: j.symbol || '', icon: j.icon || null, mcap: j.mcap ?? null, vol24: j.vol24 ?? null, liq: j.liq ?? null, ch24: j.ch24 ?? null, creatorBps: bps, fees24Usd: est, fees24Sol: est != null && sol ? est / sol : null };
  }
  return views;
}
// unclaimed creator fees of one coin. Only per coin once fee sharing is on: before that, pump.fun pools a creator's fees across all their coins.
async function unclaimed(mintStr) {
  const mint = pk(mintStr), sc = P.feeSharingConfigPda(mint);
  const vault = P.creatorVaultPda(sc), ata = getAssociatedTokenAddressSync(NATIVE_MINT, P.ammCreatorVaultPda(sc), true);
  const [v, a] = await conn.getMultipleAccountsInfo([vault, ata]);
  let lam = v ? Math.max(0, v.lamports - RENT0) : 0; if (a && a.data && a.data.length >= 72) lam += Number(a.data.readBigUInt64LE(64));
  return lam / 1e9;
}

// ---------------------------------------------------------------- the board: posts read back from the chain
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const okX = s => /^[A-Za-z0-9_]{1,15}$/.test(s), okTg = s => /^[A-Za-z0-9_]{5,32}$/.test(s);
function parsePost(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return null; let j; try { j = JSON.parse(text.slice(PREFIX.length)); } catch { return null; }
  if (!j || j.v !== 1 || !['l', 'o', 'c'].includes(j.k)) return null;
  if (j.k === 'c') return typeof j.r === 'string' && /^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(j.r) ? { k: 'c', ref: j.r } : null;
  const mint = try_(() => new PublicKey(j.m).toBase58()); const pieces = j.p | 0, price = +j.s; if (!mint || pieces < 1 || pieces > 5 || !(price > 0) || price > 1e6) return null;
  return { k: j.k, mint, pieces, price, x: okX(j.x || '') ? j.x : '', tg: okTg(j.t || '') ? j.t : '', note: clean(j.n, 120) };
}
async function readPosts() {
  return memo('posts', 15000, async () => {
    const sigs = []; let before; for (let page = 0; page < 3; page++) { const s = await conn.getSignaturesForAddress(TAG, { limit: 1000, before }); sigs.push(...s); if (s.length < 1000) break; before = s[s.length - 1].signature; }
    const ok = sigs.filter(s => !s.err); const posts = [];
    for (let i = 0; i < ok.length; i += 50) {
      const txs = await conn.getParsedTransactions(ok.slice(i, i + 50).map(x => x.signature), { maxSupportedTransactionVersion: 0 }).catch(() => []);
      txs.forEach((t, k) => { if (!t || !t.meta || t.meta.err) return; const keys = t.transaction.message.accountKeys; const by = keys[0] && (keys[0].pubkey ? keys[0].pubkey.toBase58() : String(keys[0]));
        for (const ix of t.transaction.message.instructions) { if (ix.program !== 'spl-memo' || typeof ix.parsed !== 'string') continue; const p = parsePost(ix.parsed); if (p) { posts.push({ id: ok[i + k].signature, by, at: t.blockTime || ok[i + k].blockTime || null, ...p }); break; } } });
    }
    return posts;
  });
}
async function holders(wallets) {
  if (!HOLD_MINT || !wallets.length) return {}; const o = {};
  await Promise.all([...new Set(wallets)].slice(0, 80).map(async w => { try { const r = await memo('hold:' + w, 120000, () => conn.getParsedTokenAccountsByOwner(new PublicKey(w), { mint: HOLD_MINT })); const amt = r.value.reduce((a, x) => a + (+x.account.data.parsed.info.tokenAmount.uiAmount || 0), 0); o[w] = amt >= HOLD_MIN; } catch { o[w] = false; } }));
  return o;
}
async function board() {
  return memo('board', 15000, async () => {
    const posts = await readPosts(); const cancels = new Set(posts.filter(p => p.k === 'c').map(p => p.by + ':' + p.ref));
    const live = posts.filter(p => p.k !== 'c' && !cancels.has(p.by + ':' + p.id));
    const coins = await coinViews(live.map(p => p.mint)); const hold = await holders(live.map(p => p.by));
    const listings = [], offers = [], deals = {};
    for (const p of live) {
      const c = coins[p.mint]; if (!c || c.status === 'none') continue; const row = { id: p.id, by: p.by, at: p.at, mint: p.mint, pieces: p.pieces, price: p.price, x: p.x, tg: p.tg, note: p.note, halo: !!hold[p.by] };
      if (p.k === 'l') {
        if (c.status === 'locked') { const sold = c.split.filter(s => s.a !== p.by); if (sold.length) (deals[p.mint] = deals[p.mint] || { mint: p.mint, listing: row, winners: [] }).listing = row; continue; }
        if (c.seller !== p.by || !['open', 'sharing'].includes(c.status)) continue; // only the wallet that controls the fees right now can list them
        listings.push({ ...row, state: 'live' });
      } else {
        if (c.status === 'locked') { const hit = c.split.find(s => s.a === p.by); if (hit) { const d = deals[p.mint] = deals[p.mint] || { mint: p.mint, listing: null, winners: [] }; d.winners.push({ ...row, bps: hit.bps }); } continue; }
        if (!['open', 'sharing'].includes(c.status) || p.by === c.seller) continue;
        offers.push({ ...row, state: 'live' });
      }
    }
    const sortP = (a, b) => (b.halo - a.halo) || ((b.at || 0) - (a.at || 0)); listings.sort(sortP); offers.sort(sortP);
    // what each offering wallet holds right now, so a creator can see who can pay
    const bw = [...new Set(offers.map(o => o.by))]; const bal = bw.length ? await multi(bw.map(w => new PublicKey(w))).catch(() => []) : []; const balOf = Object.fromEntries(bw.map((w, i) => [w, bal[i] ? bal[i].lamports / 1e9 : (bal.length ? 0 : null)]));
    offers.forEach(o => { o.sol = balOf[o.by] ?? null; });
    const dealList = Object.values(deals).map(d => ({ ...d, split: coins[d.mint].split, admin: coins[d.mint].admin })).sort((a, b) => ((b.listing || b.winners[0] || {}).at || 0) - ((a.listing || a.winners[0] || {}).at || 0));
    const usedCoins = {}; for (const p of [...listings, ...offers, ...dealList]) usedCoins[p.mint] = coins[p.mint];
    return { tag: TAG.toBase58(), listings, offers, deals: dealList, coins: usedCoins, totals: { listings: listings.length, offers: offers.length, deals: dealList.length, posts: posts.length }, holdMin: HOLD_MINT ? HOLD_MIN : null, at: Date.now() };
  });
}
async function trending() {
  return memo('trending', 60000, async () => {
    const L = await getJ(`${JUP}/tokens/v2/toptrending/1h?limit=100`).catch(() => []); const pump = (L || []).filter(t => t.launchpad === 'pump.fun').slice(0, 30);
    const J = Object.fromEntries(pump.map(t => [t.id, jupRow(t)])); const views = await coinViews(pump.map(t => t.id), { jup: Promise.resolve(J) });
    return { coins: pump.map(t => views[t.id]).filter(c => c && c.status !== 'none'), at: Date.now() };
  });
}
async function coin(mintStr) { const m = pk(mintStr, 'Paste a coin address').toBase58(); const v = (await coinViews([m]))[m];
  if (!v || v.status === 'none') return { mint: m, status: 'none' }; if (v.status === 'sharing' || v.status === 'locked') v.unclaimedSol = await unclaimed(m).catch(() => null);
  const B = await board().catch(() => null); v.posts = B ? { listings: B.listings.filter(p => p.mint === m), offers: B.offers.filter(p => p.mint === m), deal: B.deals.find(d => d.mint === m) || null } : null; return v; }
async function wallet(addr) { const w = pk(addr, 'bad wallet'); const lam = await conn.getBalance(w); const h = HOLD_MINT ? (await holders([w.toBase58()]))[w.toBase58()] : false; return { wallet: w.toBase58(), sol: lam / 1e9, halo: !!h }; }

// ---------------------------------------------------------------- posting: an unsigned memo transaction for the wallet to sign
async function build(req) {
  const B = await body(req); const w = pk(B.wallet, 'Connect a wallet first'); const kind = String(B.kind || '');
  let post;
  if (kind === 'cancel') {
    const ref = String(B.ref || ''); const posts = await readPosts(); const it = posts.find(p => p.id === ref && p.k !== 'c');
    if (!it) throw new Error('That post is not on the board yet. Try again in a few seconds'); if (it.by !== w.toBase58()) throw new Error('Only the wallet that posted it can take it down'); post = { v: 1, k: 'c', r: ref };
  } else if (kind === 'list' || kind === 'offer') {
    const m = pk(B.mint, 'Paste the coin address').toBase58(); const pieces = B.pieces | 0, price = Math.round(+B.price * 1e4) / 1e4;
    if (pieces < 1 || pieces > 5) throw new Error('Pick 1 to 5 pieces'); if (!(price > 0) || price > 1e6) throw new Error('Set a price in SOL');
    const x = String(B.x || '').replace(/^@/, '').trim(), tg = String(B.tg || '').replace(/^@/, '').trim(); if (x && !okX(x)) throw new Error('That X handle looks wrong'); if (tg && !okTg(tg)) throw new Error('That Telegram handle looks wrong');
    const c = (await coinStates([m]))[m]; if (!c || c.status === 'none') throw new Error('That is not a pump.fun coin');
    if (c.status === 'cashback') throw new Error('Cashback coin: its creator fees go to traders, so there is nothing to sell');
    if (c.status === 'holders') throw new Error('Holder-rewards coin: its creator fees go to holders, so there is nothing to sell');
    if (c.status === 'locked') throw new Error('This coin\u2019s split is already locked. It can\u2019t be sold');
    if (kind === 'list' && c.seller !== w.toBase58()) throw new Error('Only the wallet that controls this coin\u2019s creator fees can list them');
    if (kind === 'offer' && c.seller === w.toBase58()) throw new Error('This is your coin: list it instead');
    post = { v: 1, k: kind === 'list' ? 'l' : 'o', m, p: pieces, s: price }; if (x) post.x = x; if (tg) post.t = tg; const n = clean(B.note, 120); if (n) post.n = n;
  } else throw new Error('Nothing to post');
  const text = PREFIX + JSON.stringify(post); if (Buffer.byteLength(text) > 400) throw new Error('Shorten the note');
  const t = new Transaction(); t.feePayer = w; t.recentBlockhash = (await conn.getLatestBlockhash('confirmed')).blockhash;
  t.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 40000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25000 }),
    SystemProgram.transfer({ fromPubkey: w, toPubkey: TAG, lamports: 0 }), new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: w, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') }));
  return { tx: Buffer.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64'), memo: text, tag: TAG.toBase58() };
}
// relays only H4LO posts: compute budget, the 0-lamport tag transfer and one h4lo memo, nothing else
async function send(req) {
  const B = await body(req); const t = Transaction.from(Buffer.from(String(B.tx || ''), 'base64')); const progs = t.instructions.map(i => i.programId.toBase58());
  const allowed = new Set([ComputeBudgetProgram.programId.toBase58(), SystemProgram.programId.toBase58(), MEMO.toBase58()]); if (!progs.every(p => allowed.has(p))) throw new Error('Not an H4LO post');
  const m = t.instructions.find(i => i.programId.equals(MEMO)); if (!m || !parsePost(m.data.toString('utf8'))) throw new Error('Not an H4LO post');
  const sys = t.instructions.filter(i => i.programId.equals(SystemProgram.programId)); if (sys.length !== 1 || !sys[0].keys[1].pubkey.equals(TAG) || sys[0].data.readBigUInt64LE(4) !== 0n) throw new Error('Not an H4LO post');
  if (!t.verifySignatures()) throw new Error('The wallet signature is missing');
  const sig = await conn.sendRawTransaction(t.serialize(), { skipPreflight: false, maxRetries: 3 });
  for (let k = 0; k < 40; k++) { const s = (await conn.getSignatureStatuses([sig])).value[0]; if (s && s.err) throw new Error('The transaction failed'); if (s && /confirmed|finalized/.test(s.confirmationStatus || '')) break; await sleep(700); }
  cache.delete('posts'); cache.delete('board'); return { sig };
}
async function stats() { const B = await board().catch(() => null); return { listings: B ? B.totals.listings : null, offers: B ? B.totals.offers : null, deals: B ? B.totals.deals : null, tag: TAG.toBase58() }; }

module.exports = async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); const q = new URL(req.url, 'http://x').searchParams, a = q.get('a');
  try {
    if (req.method === 'POST') { if (a === 'build') return out(res, 200, await build(req)); if (a === 'send') return out(res, 200, await send(req)); return out(res, 404, { error: 'unknown action' }); }
    if (a === 'board') return out(res, 200, await board(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'coin') return out(res, 200, await coin(q.get('mint')), 's-maxage=10');
    if (a === 'trending') return out(res, 200, await trending(), 's-maxage=45, stale-while-revalidate=60');
    if (a === 'wallet') return out(res, 200, await wallet(q.get('addr')), 's-maxage=10');
    if (a === 'stats') return out(res, 200, await stats(), 's-maxage=15');
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: String(e && e.message || e).slice(0, 200) }); }
};
module.exports._test = { readCoin, parsePost, TAG, creatorBps, PREFIX, conn, build, send, board, coin, cache };
