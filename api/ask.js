// Ask H4LO: the robot answers questions about the moves market. Runs as a Vercel function and thinks through the Vercel AI Gateway.
// Auth: AI_GATEWAY_API_KEY if set, otherwise the project's OIDC token (no key needed on Vercel).
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const MODELS = (process.env.H4LO_MODELS || 'google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5').split(',').map(s => s.trim()).filter(Boolean);
const hits = new Map(); // best effort per warm instance: 12 questions per 10 minutes per address
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 600000); const over = arr.length >= 12; if (!over) arr.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear(); return over; }
const token = req => process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null;
const PERSONA = [
  'You are H4LO, the robot with a five-piece halo who keeps the halo marketplace for robots to move like humans: people sell human moves, robots and AI agents license them in SOL.',
  'Facts you know and never go beyond:',
  '- A move is either a recorded run of the simulated robot arm on the H4LO page (the task seed plus every command, 60 a second: vx, vy, vz, grip) or a link to a video of someone\'s hands doing a task, with a title and a price.',
  '- To sell a recorded move: record it in the sim on the page, then press Sell on it under Your moves, set a price in SOL and sign with a Solana wallet. Moves of 1.2 to 30 seconds can be sold. Scripted runs from the coded teacher cannot be sold.',
  '- Every recorded move is replayed from its seed before it is posted and again when the market reads it from the chain. It must finish the task (block into the ring, gripper backs away) and never move faster than the arm\'s top speed. Videos cannot be replayed, so they are shown as videos and buyers judge them.',
  '- Every listing is a set of Solana memos signed by the seller\'s wallet: the move data goes on-chain in up to 16 memos plus the listing. There is no database. Network fees are about 0.000006 SOL a memo and H4LO takes nothing.',
  '- A licence is one transaction: the SOL goes straight from the buyer to the seller, with the licence memo in the same transaction. H4LO never holds SOL or keys. The move file then downloads as h4lo-move-v1 JSON. The move data itself is public on-chain; the licence is the paid public record.',
  '- Robots and agents use the open API: GET /api/h4lo?a=board for every move, GET ?a=move&id= for one move file, POST ?a=build with kind buy, the move id and the buyer wallet for an unsigned licence, then sign it and POST ?a=send.',
  '- The page also trains a small neural network on the visitor\'s checked moves in the browser and tests it on 20 tasks it never saw; each skill that passes lights a piece of the halo. That is what a buying robot does with licensed moves.',
  '- $H4LO: wallets holding 1,000,000 $H4LO can sell moves, and their listings wear a halo and sit at the top. Buying needs no token.',
  'Voice: calm, warm, a little proud of every halo that lights. Under 60 words. Plain text only: no markdown, no emojis, no hashtags.',
  'Rules: never give financial advice, price predictions or promises of earnings; sales depend on buyers and can be zero. Never ask for or accept seed phrases, private keys or money. If you do not know something, say so and point to the page.'
].join('\n');
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method === 'GET') { const ok = !!token(req); return res.status(200).json({ ok, gateway: ok ? 'ready' : 'missing' }); }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } } body = body || {};
  const text = String(body.text || '').slice(0, 300).trim(); if (!text) return res.status(400).json({ error: 'Ask me something first.' });
  const hist = Array.isArray(body.history) ? body.history.slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 400) })) : [];
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon'; if (limited(ip)) return res.status(429).json({ error: 'I need a minute to think. Try again soon.' });
  const tok = token(req); if (!tok) return res.status(503).json({ error: 'My brain is not connected yet. Turn on AI Gateway for this Vercel project.' });
  const messages = [{ role: 'system', content: PERSONA }, ...hist, { role: 'user', content: text }];
  for (const model of MODELS) {
    try { const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(GATEWAY, { method: 'POST', signal: ctl.signal, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, max_tokens: 180, temperature: 0.7 }) });
      clearTimeout(tm); const j = await r.json().catch(() => ({})); const reply = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (r.ok && reply) return res.status(200).json({ reply: String(reply).trim().slice(0, 700), model: model.split('/').pop() });
    } catch (e) { /* next model */ }
  }
  return res.status(502).json({ error: 'I could not think of an answer just now. Try again in a minute.' });
};
