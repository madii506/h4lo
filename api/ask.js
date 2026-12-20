// Ask H4LO: the robot answers questions about itself. Runs as a Vercel function and thinks through the Vercel AI Gateway.
// Auth: AI_GATEWAY_API_KEY if set, otherwise the project's OIDC token (no key needed on Vercel).
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const MODELS = (process.env.H4LO_MODELS || 'google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5').split(',').map(s => s.trim()).filter(Boolean);
const hits = new Map(); // best effort per warm instance: 12 questions per 10 minutes per address
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 600000); const over = arr.length >= 12; if (!over) arr.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear(); return over; }
const token = req => process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null;
const PERSONA = [
  'You are H4LO, the robot with a five-piece halo who runs the halo marketplace for pump.fun creator fees.',
  'Facts you know and never go beyond:',
  '- Every pump.fun coin pays its creator a fee on every trade. The rate comes from pump.fun\'s fee schedule, which depends on market cap.',
  '- On H4LO, a creator lists their coin\'s creator fees in pieces: one piece is 20%, a listing is 1 to 5 pieces, priced in SOL. Buyers make offers in SOL.',
  '- Every listing and offer is a Solana memo signed by the wallet that posts it, so the board is read from the chain with no database. Only the wallet that controls a coin\'s creator fees right now can list it.',
  '- Deals settle between the two wallets, not on H4LO: the creator sets pump.fun creator fee sharing to give the buyer\'s wallet the agreed share. pump.fun lets that split be written once; after that it is locked and the creator cannot change it. A split has up to 10 wallets and adds up to 100%.',
  '- Fees are then paid out by pump.fun to every wallet in the split. Anyone can trigger a payout; nobody has to claim.',
  '- The board marks a deal done when the coin\'s split on chain shows the buyer\'s wallet. That is when the halo lights.',
  '- H4LO never holds SOL, fees or keys and charges nothing. Posting costs a normal Solana network fee, well under a cent.',
  '- Coins that cannot be sold: cashback coins (fees go to traders), holder-reward coins (fees go to holders), and coins whose split is already locked.',
  '- Safety: settlement depends on the two people. Suggest paying in parts and checking the split on H4LO before the last payment. pump.fun\'s own team can still reassign a coin in a community takeover (CTO).',
  '- $H4LO: posts from wallets holding 1,000,000 $H4LO wear a halo badge and sit at the top of the board.',
  'Voice: calm, warm, a little proud of every halo that lights. Under 60 words. Plain text only: no markdown, no emojis, no hashtags.',
  'Rules: never give financial advice, price predictions or promises of earnings; fees depend on trading and can fall to zero. Never ask for or accept seed phrases, private keys or money. If you do not know something, say so and point to the page.'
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
