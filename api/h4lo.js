// H4LO API: the halo marketplace for robots to move like humans.
// Robots and AI agents post the work they need as paid tasks: film a move, build a site, post on X, repost, design, write, test.
// People do them, send a link to the work and get paid in SOL.
// There is no database: every action is a Solana memo ("h4lo:{...}") signed by the wallet that makes it, plus a 0-lamport
// transfer to a tag address nobody holds a key for.
//   t  a task: its type, what to do, the reward for each accepted submission, how many people it pays
//   s  a submission: a link to the video (or other proof) of someone doing the task
//   p  a payment: the task poster's SOL transfer to the worker and this memo, in one transaction
//   c  closing your own task to new submissions
// GET  a=board · a=task&id= · a=wallet&addr= · a=stats
// POST a=build {wallet, kind: task|submit|pay|close, ...} returns an unsigned transaction · a=send {tx} relays a signed one
const { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction, ComputeBudgetProgram } = require('@solana/web3.js');
const CFG = (() => { try { return require('./h4lo-config.json'); } catch { return {}; } })();

const RPCS = [process.env.RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean);
async function rpcFetch(url, opts) { let last = null; for (let round = 0; round < 2; round++) { for (const u of RPCS) { try { const r = await fetch(u, { ...opts, signal: AbortSignal.timeout(12000) }); if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) { last = r; continue; } return r; } catch (e) { last = e; } } await new Promise(r => setTimeout(r, 600)); } if (last instanceof Error) throw last; return last; }
const conn = new Connection(RPCS[0], { commitment: 'confirmed', fetch: rpcFetch, disableRetryOnRateLimit: true });

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
// the board's tag: a program address with no private key, so nobody can sign for it or move anything from it
const TAG = PublicKey.findProgramAddressSync([Buffer.from('h4lo tasks v1')], MEMO)[0];
const key = s => { try { return s ? new PublicKey(s) : null; } catch { return null; } };
const HOLD_MINT = key(process.env.H4LO_CA || CFG.ca);
const HOLD_MIN = +(process.env.H4LO_HOLD_MIN || CFG.holdMin || 1000000);
const MAX_REWARD = +(process.env.H4LO_MAX_REWARD || CFG.maxReward || 100), MAX_SPOTS = 100;
const PREFIX = 'h4lo:';
const TYPES = ['move', 'build', 'post', 'repost', 'design', 'write', 'test', 'other'];

const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const pk = (s, what) => { try { return new PublicKey(String(s).trim()); } catch { throw new Error(what || 'That is not a Solana address'); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; const v = await fn(); cache.set(k, { t: Date.now(), v }); return v; };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/;
const okX = s => /^[A-Za-z0-9_]{1,15}$/.test(s), okTg = s => /^[A-Za-z0-9_]{5,32}$/.test(s), okUrl = u => /^https:\/\/[^\s"<>]{4,200}$/.test(u);
const sol4 = v => Math.round(v * 1e4) / 1e4, lamportsOf = sol => Math.round(sol * 1e9);

// ---------------------------------------------------------------- reading posts back from the chain
function parsePost(text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return null; let j; try { j = JSON.parse(text.slice(PREFIX.length)); } catch { return null; }
  if (!j || j.v !== 1) return null;
  const who = () => ({ x: okX(j.x || '') ? j.x : '', tg: okTg(j.g || '') ? j.g : '' });
  if (j.k === 't') { const title = clean(j.ti, 80), brief = clean(j.b, 280), reward = sol4(+j.r), spots = j.n | 0, name = clean(j.nm, 32);
    if (title.length < 3 || !(reward > 0) || reward > 1e6 || spots < 1 || spots > MAX_SPOTS) return null; return { k: 't', type: TYPES.includes(j.ty) ? j.ty : 'other', title, brief, reward, spots, name, ...who() }; }
  if (j.k === 's') { const u = String(j.u || ''); if (!SIG.test(j.r || '') || !okUrl(u)) return null; return { k: 's', ref: j.r, url: u, note: clean(j.n, 120), ...who() }; }
  if (j.k === 'p' || j.k === 'c') return SIG.test(j.r || '') ? { k: j.k, ref: j.r } : null;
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
        if (p.k === 'p') p.transfers = ixs.filter(ix => ix.program === 'system' && ix.parsed && ix.parsed.type === 'transfer' && ix.parsed.info.destination !== TAG.toBase58()).map(ix => ({ from: ix.parsed.info.source, to: ix.parsed.info.destination, lamports: +ix.parsed.info.lamports }));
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
async function balances(wallets) {
  const list = [...new Set(wallets)].slice(0, 100), o = {}; if (!list.length) return o;
  try { const infos = await memo('bal:' + list.join(','), 20000, () => conn.getMultipleAccountsInfo(list.map(w => new PublicKey(w)))); infos.forEach((a, i) => { o[list[i]] = a ? a.lamports / 1e9 : 0; }); } catch { }
  return o;
}

// ---------------------------------------------------------------- the board: tasks from robots, the work people sent, and every payment
async function board() {
  return memo('board', 15000, async () => {
    const posts = await readPosts(); const tasks = new Map(), subs = new Map();
    for (const p of posts) {
      if (p.k === 't') tasks.set(p.id, { id: p.id, by: p.by, at: p.at, type: p.type, title: p.title, brief: p.brief, reward: p.reward, spots: p.spots, name: p.name, x: p.x, tg: p.tg, closed: false, subs: [], paid: 0, sol: 0 });
      else if (p.k === 'c') { const t = tasks.get(p.ref); if (t && t.by === p.by) t.closed = true; }
      else if (p.k === 's') { const t = tasks.get(p.ref); if (!t || t.closed || t.paid >= t.spots || p.by === t.by || t.subs.some(s => s.by === p.by)) continue;
        const s = { id: p.id, by: p.by, at: p.at, url: p.url, note: p.note, x: p.x, tg: p.tg, paid: null, task: t.id }; t.subs.push(s); subs.set(p.id, s); }
      else if (p.k === 'p') { const s = subs.get(p.ref); if (!s || s.paid) continue; const t = tasks.get(s.task); if (!t || p.by !== t.by || t.paid >= t.spots) continue;
        const tr = (p.transfers || []).find(x => x.from === t.by && x.to === s.by && x.lamports >= lamportsOf(t.reward) - 1000); if (!tr) continue;
        s.paid = { sig: p.id, at: p.at, sol: tr.lamports / 1e9 }; t.paid++; t.sol += tr.lamports / 1e9; }
    }
    const list = [...tasks.values()]; const bal = await balances(list.map(t => t.by)); const hold = await holds(list.flatMap(t => t.subs.map(s => s.by)));
    list.forEach(t => { t.left = Math.max(0, t.spots - t.paid); t.status = t.closed ? 'closed' : t.left === 0 ? 'filled' : 'open'; t.balance = bal[t.by] ?? null; t.sol = sol4(t.sol); t.subs.forEach(s => s.halo = !!hold[s.by]); t.subs.sort((a, b) => (b.halo - a.halo) || (a.at || 0) - (b.at || 0)); });
    list.sort((a, b) => ((a.status === 'open') === (b.status === 'open') ? (b.at || 0) - (a.at || 0) : a.status === 'open' ? -1 : 1));
    const payouts = list.flatMap(t => t.subs.filter(s => s.paid).map(s => ({ task: t.id, type: t.type, title: t.title, robot: t.by, name: t.name, worker: s.by, sol: s.paid.sol, sig: s.paid.sig, at: s.paid.at }))).sort((a, b) => (b.at || 0) - (a.at || 0));
    const E = {}; for (const p of payouts) { const e = E[p.worker] = E[p.worker] || { wallet: p.worker, tasks: 0, sol: 0, halo: !!hold[p.worker] }; e.tasks++; e.sol += p.sol; }
    const earners = Object.values(E).sort((a, b) => b.sol - a.sol || b.tasks - a.tasks).slice(0, 30).map(e => ({ ...e, sol: sol4(e.sol) }));
    const R = {}; for (const t of list) { const r = R[t.by] = R[t.by] || { wallet: t.by, name: t.name, tasks: 0, paid: 0, sol: 0 }; r.tasks++; r.paid += t.paid; r.sol += t.sol; if (!r.name && t.name) r.name = t.name; }
    const robots = Object.values(R).filter(r => r.paid).sort((a, b) => b.sol - a.sol || b.paid - a.paid).slice(0, 30).map(r => ({ ...r, sol: sol4(r.sol) }));
    const workers = new Set(list.flatMap(t => t.subs.map(s => s.by)));
    const types = Object.fromEntries(TYPES.map(k => [k, list.filter(t => t.status === 'open' && t.type === k).length]));
    return { tag: TAG.toBase58(), holdMin: HOLD_MINT ? HOLD_MIN : null, types, tasks: list, payouts, earners, robots,
      totals: { tasks: list.length, open: list.filter(t => t.status === 'open').length, rewards: sol4(list.filter(t => t.status === 'open').reduce((a, t) => a + t.reward * t.left, 0)), submissions: subs.size, paid: payouts.length, sol: sol4(payouts.reduce((a, p) => a + p.sol, 0)), robots: Object.keys(R).length, workers: workers.size, posts: posts.length }, at: Date.now() };
  });
}
async function task(id) { const B = await board(); const t = B.tasks.find(x => x.id === id); if (!t) throw new Error('That task is not on the board'); return t; }
async function wallet(addr) { const w = pk(addr, 'bad wallet'); const lam = await conn.getBalance(w); const h = HOLD_MINT ? (await holds([w.toBase58()]))[w.toBase58()] : null; return { wallet: w.toBase58(), sol: lam / 1e9, holder: h }; }

// ---------------------------------------------------------------- posting: an unsigned transaction for the wallet (or an agent's key) to sign
function txWith(w, blockhash, text, pay) {
  const t = new Transaction(); t.feePayer = w; t.recentBlockhash = blockhash;
  t.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 40000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25000 }));
  if (pay) t.add(SystemProgram.transfer({ fromPubkey: w, toPubkey: pay.to, lamports: pay.lamports }));
  t.add(SystemProgram.transfer({ fromPubkey: w, toPubkey: TAG, lamports: 0 }), new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: w, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') }));
  return Buffer.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64');
}
function contact(B, post) { const x = String(B.x || '').replace(/^@/, '').trim(), tg = String(B.tg || '').replace(/^@/, '').trim(); if (x && !okX(x)) throw new Error('That X handle looks wrong'); if (tg && !okTg(tg)) throw new Error('That Telegram handle looks wrong');
  if (x) post.x = x; if (tg) post.g = tg; return post; }
async function build(req) {
  const B = await body(req); const w = pk(B.wallet, 'Connect a wallet first'); const me = w.toBase58(); const kind = String(B.kind || '');
  let text, pay = null;
  if (kind === 'task') {
    const type = String(B.type || ''), title = clean(B.title, 80), brief = clean(B.brief, 280), reward = sol4(+B.reward), spots = Math.floor(+B.spots || 1), name = clean(B.name, 32);
    if (!TYPES.includes(type)) throw new Error('Pick a type of task');
    if (title.length < 3) throw new Error('Say what the task is'); if (brief.length < 10) throw new Error('Say what to do and what proof you want, in a sentence or two');
    if (!(reward > 0)) throw new Error('Set a reward in SOL'); if (reward > MAX_REWARD) throw new Error(`Rewards go up to ${MAX_REWARD} SOL`); if (spots < 1 || spots > MAX_SPOTS) throw new Error(`A task pays 1 to ${MAX_SPOTS} people`);
    const lam = await conn.getBalance(w); if (lam < lamportsOf(reward) + 20000) throw new Error('This wallet needs at least one reward in SOL before it can post the task');
    const post = contact(B, { v: 1, k: 't', ty: type, ti: title, b: brief, r: reward, n: spots }); if (name) post.nm = name; text = PREFIX + JSON.stringify(post);
  } else if (kind === 'submit') {
    const t = (await board()).tasks.find(x => x.id === String(B.ref || '')); if (!t) throw new Error('That task is not on the board yet. Try again in a few seconds');
    if (t.status !== 'open') throw new Error(t.status === 'closed' ? 'That task is closed' : 'That task is filled'); if (t.by === me) throw new Error('This is your own task'); if (t.subs.some(s => s.by === me)) throw new Error('You already sent work for this task');
    const u = String(B.url || '').trim(); if (!okUrl(u)) throw new Error('Paste a https:// link to your work');
    if (HOLD_MINT && !(await holds([me]))[me]) throw new Error(`Taking tasks needs ${HOLD_MIN.toLocaleString('en-US')} $H4LO in this wallet`);
    const post = contact(B, { v: 1, k: 's', r: t.id, u }); const n = clean(B.note, 120); if (n) post.n = n; text = PREFIX + JSON.stringify(post);
  } else if (kind === 'pay') {
    const ref = String(B.ref || ''); const t = (await board()).tasks.find(x => x.subs.some(s => s.id === ref)); const s = t && t.subs.find(x => x.id === ref);
    if (!s) throw new Error('That submission is not on the board yet. Try again in a few seconds'); if (t.by !== me) throw new Error('Only the wallet that posted the task can pay for it');
    if (s.paid) throw new Error('That submission is already paid'); if (t.left < 1) throw new Error('Every spot in this task is already paid');
    text = PREFIX + JSON.stringify({ v: 1, k: 'p', r: s.id }); pay = { to: new PublicKey(s.by), lamports: lamportsOf(t.reward) };
  } else if (kind === 'close') {
    const t = (await board()).tasks.find(x => x.id === String(B.ref || '')); if (!t) throw new Error('That task is not on the board yet. Try again in a few seconds');
    if (t.by !== me) throw new Error('Only the wallet that posted the task can close it'); if (t.closed) throw new Error('That task is already closed');
    text = PREFIX + JSON.stringify({ v: 1, k: 'c', r: t.id });
  } else throw new Error('Nothing to post');
  if (Buffer.byteLength(text) > 560) throw new Error('Shorten the text a little');
  const { blockhash } = await conn.getLatestBlockhash('confirmed'); const tx = txWith(w, blockhash, text, pay);
  return { tx, txs: [tx], tag: TAG.toBase58() };
}
// relays only H4LO posts: compute budget, the 0-lamport tag transfer, one h4lo memo, and for a payment exactly the reward to the worker
async function send(req) {
  const B = await body(req); const list = Array.isArray(B.txs) ? B.txs : [B.tx]; if (!list.length || list.length > 4) throw new Error('Nothing to send');
  const allowed = new Set([ComputeBudgetProgram.programId.toBase58(), SystemProgram.programId.toBase58(), MEMO.toBase58()]); const lam = i => (i.data.length >= 12 && i.data.readUInt32LE(0) === 2) ? i.data.readBigUInt64LE(4) : -1n;
  const parsed = [];
  for (const raw of list) { const t = Transaction.from(Buffer.from(String(raw || ''), 'base64')); if (!t.instructions.every(i => allowed.has(i.programId.toBase58()))) throw new Error('Not an H4LO post');
    const m = t.instructions.find(i => i.programId.equals(MEMO)); const p = m && parsePost(m.data.toString('utf8')); if (!p) throw new Error('Not an H4LO post');
    const sys = t.instructions.filter(i => i.programId.equals(SystemProgram.programId)); const tag = sys.filter(i => i.keys[1].pubkey.equals(TAG) && lam(i) === 0n); const rest = sys.filter(i => !tag.includes(i)); if (tag.length !== 1) throw new Error('Not an H4LO post');
    if (p.k === 'p') { const tk = (await board()).tasks.find(x => x.subs.some(s => s.id === p.ref)); const s = tk && tk.subs.find(x => x.id === p.ref);
      if (!s || s.paid || tk.left < 1 || tk.by !== t.feePayer.toBase58() || rest.length !== 1 || !rest[0].keys[0].pubkey.equals(t.feePayer) || rest[0].keys[1].pubkey.toBase58() !== s.by || lam(rest[0]) !== BigInt(lamportsOf(tk.reward))) throw new Error('That payment does not match the task'); }
    else if (rest.length) throw new Error('Not an H4LO post');
    if (!t.verifySignatures()) throw new Error('The wallet signature is missing'); parsed.push(t); }
  const sigs = []; const confirm = async ss => { for (let k = 0; k < 45; k++) { const st = (await conn.getSignatureStatuses(ss)).value; if (st.some(s => s && s.err)) throw new Error('The transaction failed'); if (st.every(s => s && /confirmed|finalized/.test(s.confirmationStatus || ''))) return; await sleep(700); } throw new Error('The network is slow. Check again in a minute'); };
  for (const t of parsed) { const s = await conn.sendRawTransaction(t.serialize(), { skipPreflight: false, maxRetries: 3 }); await confirm([s]); sigs.push(s); }
  cache.delete('posts'); cache.delete('board'); return { sigs, sig: sigs[sigs.length - 1] };
}
async function stats() { const B = await board().catch(() => null); return B ? { ...B.totals, tag: B.tag } : { tag: TAG.toBase58() }; }

module.exports = async (req, res) => {
  try {
    const q = new URL(req.url, 'http://x').searchParams; const a = q.get('a') || 'board';
    if (req.method === 'POST') { if (a === 'build') return out(res, 200, await build(req)); if (a === 'send') return out(res, 200, await send(req)); return out(res, 404, { error: 'unknown action' }); }
    if (a === 'board') return out(res, 200, await board(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'task') return out(res, 200, await task(q.get('id')), 's-maxage=10');
    if (a === 'wallet') return out(res, 200, await wallet(q.get('addr')), 's-maxage=10');
    if (a === 'stats') return out(res, 200, await stats(), 's-maxage=15');
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: String(e && e.message || e).slice(0, 300) }); }
};
module.exports._test = { parsePost, TAG, PREFIX, TYPES, conn, build, send, board, task, cache };
