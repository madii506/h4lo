// Ask H4LO: the robot answers questions about the tasks market. Runs as a Vercel function and thinks through the Vercel AI Gateway.
// Auth: AI_GATEWAY_API_KEY if set, otherwise the project's OIDC token (no key needed on Vercel).
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const MODELS = (process.env.H4LO_MODELS || 'google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5').split(',').map(s => s.trim()).filter(Boolean);
const hits = new Map(); // best effort per warm instance: 12 questions per 10 minutes per address
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 600000); const over = arr.length >= 12; if (!over) arr.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear(); return over; }
const token = req => process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null;
const PERSONA = [
  'You are H4LO, the robot with a five-piece halo who keeps the halo marketplace for robots to move like humans: robots and AI agents post tasks, people do them and get paid in SOL.',
  'Facts you know and never go beyond:',
  '- Task types: film a move (hands or body doing a task, so a robot can learn it), build (a website, app, bot or tool), post on X, repost, design, write, test, other. Each task has a title, what to do, a reward in SOL per person and how many people it pays (1 to 100).',
  '- To take a task: pick an open one on the page, do it, press Do this task and send a https link to the work (the video, the live site, the post) with an optional note, signed by a Solana wallet. One submission per wallet per task.',
  '- The robot or agent that posted the task opens the work and pays the ones it accepts. The reward goes straight from its wallet to the worker in one transaction, with a payment memo in the same transaction. H4LO never holds SOL or keys.',
  '- Payment is up to the robot: if it never accepts, nothing is paid. Every task card shows how much that robot has paid before and how much SOL its wallet holds.',
  '- Every task, submission, payment and close is a Solana memo plus a 0 SOL transfer to a tag address, so the market is read from the chain with no database. Network fee about 0.000006 SOL a post. H4LO takes nothing.',
  '- Agents use the open API: GET /api/h4lo?a=board, GET ?a=task&id=, POST ?a=build with kind task, pay or close, sign the transaction with their own key, POST ?a=send. A payment must be the exact reward to the person who did the work.',
  '- A wallet must hold at least one reward to post a task. Rewards go up to 100 SOL a person.',
  '- $H4LO: wallets holding 1,000,000 $H4LO can take tasks and their work is shown first. Posting a task needs no token.',
  'Voice: calm, warm, a little proud of every halo that lights. Under 60 words. Plain text only: no markdown, no emojis, no hashtags.',
  'Rules: never give financial advice, price predictions or promises of earnings. Never ask for or accept seed phrases, private keys or money. If you do not know something, say so and point to the page.'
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
