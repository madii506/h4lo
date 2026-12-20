// H4LO API: the halo marketplace for robots to move like humans.
// People sell the way they move; robots and the agents that run them buy it. There is no database: every action is a Solana memo
// ("h4lo:{...}") signed by the wallet that makes it, plus a 0-lamport transfer to a tag address nobody holds a key for.
//   m  a move for sale: a run recorded in the H4LO robot sim (its data follows in d memos) or a link to a video of your hands
//   d  a chunk of a sim run's data, so the whole move lives on Solana and anyone can replay it
//   b  a licence: the buyer's SOL transfer to the seller and this memo in one transaction
//   c  a take-down of your own post
// Sim runs are replayed from their task seed before they can be listed and again when the board reads them back.
// GET  a=board · a=move&id= · a=wallet&addr= · a=stats
// POST a=build {wallet, kind: sim|video|buy|cancel, ...} returns unsigned transactions · a=send {tx | txs} relays signed ones
const crypto = require('crypto');
const { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction, ComputeBudgetProgram } = require('@solana/web3.js');
const C = require('./core.cjs');
const CFG = (() => { try { return require('./h4lo-config.json'); } catch { return {}; } })();

const RPCS = [process.env.RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean);
async function rpcFetch(url, opts) { let last = null; for (let round = 0; round < 2; round++) { for (const u of RPCS) { try { const r = await fetch(u, { ...opts, signal: AbortSignal.timeout(12000) }); if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) { last = r; continue; } return r; } catch (e) { last = e; } } await new Promise(r => setTimeout(r, 600)); } if (last instanceof Error) throw last; return last; }
const conn = new Connection(RPCS[0], { commitment: 'confirmed', fetch: rpcFetch, disableRetryOnRateLimit: true });

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
// the board's tag: a program address with no private key, so nobody can sign for it or move anything from it
const TAG = PublicKey.findProgramAddressSync([Buffer.from('h4lo moves v1')], MEMO)[0];
const key = s => { try { return s ? new PublicKey(s) : null; } catch { return null; } };
const HOLD_MINT = key(process.env.H4LO_CA || CFG.ca);
const HOLD_MIN = +(process.env.H4LO_HOLD_MIN || CFG.holdMin || 1000000);
const MAX_PRICE = +(process.env.H4LO_MAX_PRICE || CFG.maxPrice || 100);
const PREFIX = 'h4lo:', CHUNK = 470, MAX_STEPS = 1800, MAX_CHUNKS = 16;

const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const pk = (s, what) => { try { return new PublicKey(String(s).trim()); } catch { throw new Error(what || 'That is not a Solana address'); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; const v = await fn(); cache.set(k, { t: Date.now(), v }); return v; };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/, ID = /^[A-Za-z0-9]{10}$/;
const okX = s => /^[A-Za-z0-9_]{1,15}$/.test(s), okTg = s => /^[A-Za-z0-9_]{5,32}$/.test(s), okUrl = u => /^https:\/\/[^\s"<>]{4,200}$/.test(u);
const rid = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; return Array.from(crypto.randomBytes(10), b => A[b % A.length]).join(''); };

// ---------------------------------------------------------------- a run, packed small enough to live in a few memos
// version byte, seed, steps, grip toggles (delta indices), then per step the change of each move command in 0.001 units (zigzag varints)
function encRun(run) {
  const b = []; const vu = n => { n = n >>> 0; do { let x = n & 0x7f; n >>>= 7; if (n) x |= 0x80; b.push(x); } while (n); }; const zz = n => ((n << 1) ^ (n >> 31)) >>> 0;
  b.push(1); vu(run.seed); vu(run.acts.length);
  const tog = []; let g = 0; run.acts.forEach((a, i) => { const v = a[3] ? 1 : 0; if (v !== g) { tog.push(i); g = v; } }); vu(tog.length); let last = 0; for (const t of tog) { vu(t - last); last = t; }
  const p = [0, 0, 0]; for (const a of run.acts) for (let k = 0; k < 3; k++) { const v = Math.round(a[k] * 1000); vu(zz(v - p[k])); p[k] = v; }
  return Buffer.from(b).toString('base64url');
}
function decRun(s) {
  const b = Buffer.from(s, 'base64url'); let o = 0; const vu = () => { let n = 0, sh = 0, x; do { if (o >= b.length) throw new Error('short'); x = b[o++]; n += (x & 0x7f) * 2 ** sh; sh += 7; } while (x & 0x80 && sh < 35); return n; }; const uz = n => (n % 2 ? -(n + 1) / 2 : n / 2);
  if (b[o++] !== 1) throw new Error('version'); const seed = vu(), n = vu(); if (n < 1 || n > MAX_STEPS) throw new Error('length'); const nt = vu(); if (nt > n) throw new Error('grip');
  const tog = []; let last = 0; for (let i = 0; i < nt; i++) { last += vu(); tog.push(last); }
  const acts = []; const p = [0, 0, 0]; let g = 0, ti = 0; for (let i = 0; i < n; i++) { while (ti < tog.length && tog[ti] === i) { g ^= 1; ti++; } const a = [0, 0, 0, g]; for (let k = 0; k < 3; k++) { p[k] += uz(vu()); a[k] = p[k] / 1000; } acts.push(a); }
  return { seed, acts };
}
// replayed in the same sim as the page: it must finish the task, never move faster than the arm can, and last 1.2 to 30 seconds
function verify(run) {
  const s = C.replay(run, true); const dur = run.acts.length * C.DT; const capped = run.acts.every(a => Math.hypot(a[0], a[1], a[2]) <= C.LIM.vmax + 0.003);
  const t = C.task(run.seed); const path = (s.path || []).filter((_, i, A) => A.length <= 48 || i % Math.ceil(A.length / 48) === 0).map(p => [+p[0].toFixed(3), +p[1].toFixed(3), p[5]]);
  return { ok: !!s.done && capped && dur >= 1.2 && dur <= MAX_STEPS * C.DT, done: !!s.done, capped, dur: +dur.toFixed(2), steps: run.acts.length, skills: C.SKILLS.filter(k => s.sk[k.k] || (k.k === 'place' && s.done)).length, trace: { path, cube: [+t.cube.x.toFixed(3), +t.cube.z.toFixed(3)], pad: [+t.pad.x.toFixed(3), +t.pad.z.toFixed(3)] } };
}

// ---------------------------------------------------------------- reading posts back from the chain
function parsePost(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return null; let j; try { j = JSON.parse(text.slice(PREFIX.length)); } catch { return null; }
  if (!j || j.v !== 1) return null; const price = Math.round(+j.s * 1e4) / 1e4;
  const extra = () => ({ x: okX(j.x || '') ? j.x : '', tg: okTg(j.g || '') ? j.g : '', note: clean(j.n, 120) });
  if (j.k === 'm' && j.t === 'sim') { if (!ID.test(j.id || '') || !(price > 0) || price > 1e6 || (j.q >>> 0) !== j.q) return null; return { k: 'm', type: 'sim', mid: j.id, price, seed: j.q, ...extra() }; }
  if (j.k === 'm' && j.t === 'vid') { const u = String(j.u || ''), t = clean(j.ti, 60); if (!okUrl(u) || t.length < 3 || !(price > 0) || price > 1e6) return null; return { k: 'm', type: 'vid', url: u, title: t, price, ...extra() }; }
  if (j.k === 'd') { if (!ID.test(j.id || '') || (j.i | 0) !== j.i || (j.n | 0) !== j.n || j.i < 0 || j.n < 1 || j.n > MAX_CHUNKS || j.i >= j.n || typeof j.d !== 'string' || j.d.length > CHUNK || !/^[A-Za-z0-9_-]*$/.test(j.d)) return null; return { k: 'd', mid: j.id, i: j.i, n: j.n, data: j.d }; }
  if (j.k === 'b' || j.k === 'c') return SIG.test(j.r || '') ? { k: j.k, ref: j.r } : null;
  return null;
}
async function readPosts() {
  return memo('posts', 15000, async () => {
    const sigs = []; let before; for (let page = 0; page < 4; page++) { const s = await conn.getSignaturesForAddress(TAG, { limit: 1000, before }); sigs.push(...s); if (s.length < 1000) break; before = s[s.length - 1].signature; }
    const ok = sigs.filter(s => !s.err); const posts = [];
    for (let i = 0; i < ok.length; i += 50) {
      const txs = await conn.getParsedTransactions(ok.slice(i, i + 50).map(x => x.signature), { maxSupportedTransactionVersion: 0 }).catch(() => []);
      txs.forEach((t, k) => { if (!t || !t.meta || t.meta.err) return; const keys = t.transaction.message.accountKeys; const by = keys[0] && (keys[0].pubkey ? keys[0].pubkey.toBase58() : String(keys[0]));
        const ixs = t.transaction.message.instructions; let p = null;
        for (const ix of ixs) if (ix.program === 'spl-memo' && typeof ix.parsed === 'string') { p = parsePost(ix.parsed); if (p) break; }
        if (!p) return;
        if (p.k === 'b') p.transfers = ixs.filter(ix => ix.program === 'system' && ix.parsed && ix.parsed.type === 'transfer' && ix.parsed.info.destination !== TAG.toBase58()).map(ix => ({ from: ix.parsed.info.source, to: ix.parsed.info.destination, lamports: +ix.parsed.info.lamports }));
        posts.push({ id: ok[i + k].signature, by, at: t.blockTime || ok[i + k].blockTime || null, ...p }); });
    }
    return posts.reverse(); // oldest first
  });
}
async function holds(wallets) {
  if (!HOLD_MINT || !wallets.length) return {}; const o = {};
  await Promise.all([...new Set(wallets)].slice(0, 80).map(async w => { try { const r = await memo('hold:' + w, 120000, () => conn.getParsedTokenAccountsByOwner(new PublicKey(w), { mint: HOLD_MINT })); o[w] = r.value.reduce((a, x) => a + (+x.account.data.parsed.info.tokenAmount.uiAmount || 0), 0) >= HOLD_MIN; } catch { o[w] = false; } }));
  return o;
}

// ---------------------------------------------------------------- the board: moves for sale, their data and their licences
const runCache = new Map();
async function board() {
  return memo('board', 15000, async () => {
    const posts = await readPosts(); const gone = new Set(posts.filter(p => p.k === 'c').map(p => p.by + ':' + p.ref));
    const chunks = new Map(); for (const p of posts) if (p.k === 'd') { const k = p.by + ':' + p.mid; const m = chunks.get(k) || new Map(); if (!m.has(p.i)) m.set(p.i, p); chunks.set(k, m); }
    const moves = new Map(), seen = new Set();
    for (const p of posts) {
      if (p.k === 'm') { if (gone.has(p.by + ':' + p.id)) continue; const mv = { id: p.id, by: p.by, at: p.at, type: p.type, price: p.price, x: p.x, tg: p.tg, note: p.note, buyers: [] };
        if (p.type === 'vid') { mv.url = p.url; mv.title = p.title; }
        else { const k = p.by + ':' + p.mid; if (seen.has(k)) continue; const m = chunks.get(k); if (!m) continue; const n = [...m.values()][0].n; if (m.size < n || [...m.values()].some(c => c.n !== n)) continue;
          let v = runCache.get(k); if (!v) { try { const run = decRun(Array.from({ length: n }, (_, i) => m.get(i).data).join('')); if (run.seed !== p.seed) throw 0; v = { run, check: verify(run) }; } catch { v = { run: null, check: { ok: false } }; } runCache.set(k, v); }
          if (!v.check.ok) continue; seen.add(k); mv.mid = p.mid; mv.seed = p.seed; mv.title = `Task #${String(p.seed).padStart(6, '0')}`; Object.assign(mv, { dur: v.check.dur, steps: v.check.steps, skills: v.check.skills, trace: v.check.trace }); }
        moves.set(p.id, mv); }
      else if (p.k === 'b') { const mv = moves.get(p.ref); if (!mv || p.by === mv.by || mv.buyers.some(b => b.by === p.by)) continue; const tr = (p.transfers || []).find(x => x.from === p.by && x.to === mv.by && x.lamports >= Math.round(mv.price * 1e9) - 1000); if (tr) mv.buyers.push({ by: p.by, sig: p.id, at: p.at, sol: tr.lamports / 1e9 }); }
    }
    const list = [...moves.values()]; const hold = await holds(list.map(m => m.by)); list.forEach(m => { m.halo = !!hold[m.by]; m.licences = m.buyers.length; });
    list.sort((a, b) => (b.halo - a.halo) || (b.at || 0) - (a.at || 0));
    const movers = {}; for (const m of list) { const s = movers[m.by] = movers[m.by] || { wallet: m.by, moves: 0, licences: 0, sol: 0, halo: m.halo }; s.moves++; s.licences += m.licences; s.sol += m.buyers.reduce((a, b) => a + b.sol, 0); }
    const top = Object.values(movers).filter(s => s.licences).sort((a, b) => b.sol - a.sol || b.licences - a.licences).slice(0, 30).map(s => ({ ...s, sol: Math.round(s.sol * 1e4) / 1e4 }));
    const sales = list.flatMap(m => m.buyers.map(b => ({ move: m.id, title: m.title, type: m.type, seller: m.by, ...b }))).sort((a, b) => (b.at || 0) - (a.at || 0));
    return { tag: TAG.toBase58(), holdMin: HOLD_MINT ? HOLD_MIN : null, moves: list, sales, top,
      totals: { moves: list.length, sim: list.filter(m => m.type === 'sim').length, video: list.filter(m => m.type === 'vid').length, licences: sales.length, sol: Math.round(sales.reduce((a, s) => a + s.sol, 0) * 1e4) / 1e4, movers: Object.keys(movers).length, posts: posts.length }, at: Date.now() };
  });
}
async function move(id) { const B = await board(); const mv = B.moves.find(m => m.id === id); if (!mv) throw new Error('That move is not on the board'); if (mv.type !== 'sim') return { id, type: 'vid', url: mv.url, title: mv.title };
  const v = runCache.get(mv.by + ':' + mv.mid); return { format: 'h4lo-move-v1', id, seller: mv.by, fps: 60, fields: ['vx', 'vy', 'vz', 'grip'], seed: v.run.seed, steps: v.run.acts.length, acts: v.run.acts, licences: mv.buyers.map(b => ({ buyer: b.by, sig: b.sig, sol: b.sol })) }; }
async function wallet(addr) { const w = pk(addr, 'bad wallet'); const lam = await conn.getBalance(w); const h = HOLD_MINT ? (await holds([w.toBase58()]))[w.toBase58()] : null; return { wallet: w.toBase58(), sol: lam / 1e9, holder: h }; }

// ---------------------------------------------------------------- posting: unsigned transactions for the wallet (or an agent's key) to sign
function txWith(w, blockhash, text, pay) {
  const t = new Transaction(); t.feePayer = w; t.recentBlockhash = blockhash;
  t.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 40000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25000 }));
  if (pay) t.add(SystemProgram.transfer({ fromPubkey: w, toPubkey: pay.to, lamports: pay.lamports }));
  t.add(SystemProgram.transfer({ fromPubkey: w, toPubkey: TAG, lamports: 0 }), new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: w, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') }));
  return Buffer.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64');
}
function common(B, post) { const x = String(B.x || '').replace(/^@/, '').trim(), tg = String(B.tg || '').replace(/^@/, '').trim(); if (x && !okX(x)) throw new Error('That X handle looks wrong'); if (tg && !okTg(tg)) throw new Error('That Telegram handle looks wrong');
  if (x) post.x = x; if (tg) post.g = tg; const n = clean(B.note, 120); if (n) post.n = n; return post; }
async function build(req) {
  const B = await body(req); const w = pk(B.wallet, 'Connect a wallet first'); const me = w.toBase58(); const kind = String(B.kind || '');
  const price = Math.round(+B.price * 1e4) / 1e4; const needPrice = () => { if (!(price > 0)) throw new Error('Set a price in SOL'); if (price > MAX_PRICE) throw new Error(`Prices go up to ${MAX_PRICE} SOL`); };
  const needHolder = async () => { if (HOLD_MINT && !(await holds([me]))[me]) throw new Error(`Selling moves needs ${HOLD_MIN.toLocaleString('en-US')} $H4LO in this wallet`); };
  const texts = []; let pay = null;
  if (kind === 'sim') {
    needPrice(); const R = B.run || {}; const acts = Array.isArray(R.acts) ? R.acts : []; if (acts.length < 2 || acts.length > MAX_STEPS) throw new Error('Runs of 1.2 to 30 seconds can be listed');
    const run = { seed: R.seed >>> 0, acts: acts.map(a => C.act([+a[0] || 0, +a[1] || 0, +a[2] || 0, a[3] ? 1 : 0])) }; const v = verify(run); if (!v.ok) throw new Error('That run does not finish its task on replay, so it can\u2019t be listed');
    await needHolder(); const data = encRun(run); const parts = []; for (let i = 0; i < data.length; i += CHUNK) parts.push(data.slice(i, i + CHUNK)); if (parts.length > MAX_CHUNKS) throw new Error('That run is too long to list');
    const mid = rid(); parts.forEach((d, i) => texts.push(PREFIX + JSON.stringify({ v: 1, k: 'd', id: mid, i, n: parts.length, d }))); texts.push(PREFIX + JSON.stringify(common(B, { v: 1, k: 'm', t: 'sim', id: mid, s: price, q: run.seed })));
  } else if (kind === 'video') {
    needPrice(); const u = String(B.url || '').trim(), t = clean(B.title, 60); if (!okUrl(u)) throw new Error('Paste a https:// link to the video'); if (t.length < 3) throw new Error('Say what the move is'); await needHolder();
    texts.push(PREFIX + JSON.stringify(common(B, { v: 1, k: 'm', t: 'vid', u, ti: t, s: price })));
  } else if (kind === 'buy') {
    const ref = String(B.ref || ''); const Bd = await board(); const mv = Bd.moves.find(m => m.id === ref); if (!mv) throw new Error('That move is not on the board yet. Try again in a few seconds');
    if (mv.by === me) throw new Error('This is your own move'); if (mv.buyers.some(b => b.by === me)) throw new Error('You already licensed this move');
    texts.push(PREFIX + JSON.stringify({ v: 1, k: 'b', r: ref })); pay = { to: new PublicKey(mv.by), lamports: Math.round(mv.price * 1e9) };
  } else if (kind === 'cancel') {
    const ref = String(B.ref || ''); const posts = await readPosts(); const it = posts.find(p => p.id === ref && p.k === 'm'); if (!it) throw new Error('That move is not on the board yet. Try again in a few seconds');
    if (it.by !== me) throw new Error('Only the wallet that listed it can take it down'); texts.push(PREFIX + JSON.stringify({ v: 1, k: 'c', r: ref }));
  } else throw new Error('Nothing to post');
  if (texts.some(t => Buffer.byteLength(t) > 560)) throw new Error('Shorten the note a little');
  const { blockhash } = await conn.getLatestBlockhash('confirmed'); const txs = texts.map((t, i) => txWith(w, blockhash, t, i === texts.length - 1 ? pay : null));
  return { txs, tx: txs[txs.length - 1], memos: texts.length, tag: TAG.toBase58() };
}
// relays only H4LO posts: compute budget, the 0-lamport tag transfer, one h4lo memo, and for a licence exactly the one payment to the seller
async function send(req) {
  const B = await body(req); const list = Array.isArray(B.txs) ? B.txs : [B.tx]; if (!list.length || list.length > MAX_CHUNKS + 1) throw new Error('Nothing to send');
  const allowed = new Set([ComputeBudgetProgram.programId.toBase58(), SystemProgram.programId.toBase58(), MEMO.toBase58()]); const lam = i => (i.data.length >= 12 && i.data.readUInt32LE(0) === 2) ? i.data.readBigUInt64LE(4) : -1n;
  const parsed = [];
  for (const raw of list) { const t = Transaction.from(Buffer.from(String(raw || ''), 'base64')); if (!t.instructions.every(i => allowed.has(i.programId.toBase58()))) throw new Error('Not an H4LO post');
    const m = t.instructions.find(i => i.programId.equals(MEMO)); const p = m && parsePost(m.data.toString('utf8')); if (!p) throw new Error('Not an H4LO post');
    const sys = t.instructions.filter(i => i.programId.equals(SystemProgram.programId)); const tag = sys.filter(i => i.keys[1].pubkey.equals(TAG) && lam(i) === 0n); const rest = sys.filter(i => !tag.includes(i)); if (tag.length !== 1) throw new Error('Not an H4LO post');
    if (p.k === 'b') { const mv = (await board()).moves.find(x => x.id === p.ref); if (!mv || rest.length !== 1 || !rest[0].keys[0].pubkey.equals(t.feePayer) || rest[0].keys[1].pubkey.toBase58() !== mv.by || lam(rest[0]) !== BigInt(Math.round(mv.price * 1e9))) throw new Error('That payment does not match the move'); }
    else if (rest.length) throw new Error('Not an H4LO post');
    if (!t.verifySignatures()) throw new Error('The wallet signature is missing'); parsed.push({ t, p }); }
  // data first, the listing last: a move never shows up before all of its data has landed
  const sigs = []; const confirm = async ss => { for (let k = 0; k < 45; k++) { const st = (await conn.getSignatureStatuses(ss)).value; if (st.some(s => s && s.err)) throw new Error('A transaction failed'); if (st.every(s => s && /confirmed|finalized/.test(s.confirmationStatus || ''))) return; await sleep(700); } throw new Error('The network is slow. Check again in a minute'); };
  const data = parsed.filter(x => x.p.k === 'd'), rest = parsed.filter(x => x.p.k !== 'd');
  if (data.length) { const ds = []; for (const x of data) ds.push(await conn.sendRawTransaction(x.t.serialize(), { skipPreflight: false, maxRetries: 3 })); await confirm(ds); sigs.push(...ds); }
  for (const x of rest) { const s = await conn.sendRawTransaction(x.t.serialize(), { skipPreflight: false, maxRetries: 3 }); await confirm([s]); sigs.push(s); }
  cache.delete('posts'); cache.delete('board'); return { sigs, sig: sigs[sigs.length - 1] };
}
async function stats() { const B = await board().catch(() => null); return B ? { ...B.totals, tag: B.tag } : { tag: TAG.toBase58() }; }

module.exports = async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type'); if (req.method === 'OPTIONS') return out(res, 204, {});
  const q = new URL(req.url, 'http://x').searchParams, a = q.get('a');
  try {
    if (req.method === 'POST') { if (a === 'build') return out(res, 200, await build(req)); if (a === 'send') return out(res, 200, await send(req)); return out(res, 404, { error: 'unknown action' }); }
    if (a === 'board') return out(res, 200, await board(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'move') return out(res, 200, await move(q.get('id')), 's-maxage=30');
    if (a === 'wallet') return out(res, 200, await wallet(q.get('addr')), 's-maxage=10');
    if (a === 'stats') return out(res, 200, await stats(), 's-maxage=15');
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: String(e && e.message || e).slice(0, 200) }); }
};
module.exports._test = { parsePost, encRun, decRun, verify, TAG, PREFIX, conn, build, send, board, move, cache, runCache };
