/* H4LO page: nav, chapter rail, reveals, motion, live Solana data, $H4LO, Ask H4LO, the halo drawings. The board itself lives in market.js. */
(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CONFIG = window.H4LO_CONFIG || {};
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, FINE = matchMedia('(pointer:fine)').matches;
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) document.documentElement.classList.add('touch');

  // ------------------------------------------------------------ the halo, drawn flat: five pieces on a tilted ring. colors: one per piece, or lit count
  function haloSVG(el, k, opt = {}) {
    if (!el) return; const rx = opt.rx || 50, ry = opt.ry || 15, sw = opt.sw || 7, gap = opt.gap ?? 0.2, n = 5; let s = '';
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * 0.5 + i * 2 * Math.PI / n + gap / 2, a1 = a0 + 2 * Math.PI / n - gap;
      const p = a => [(rx * Math.cos(a)).toFixed(2), (ry * Math.sin(a)).toFixed(2)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1); const col = opt.colors ? opt.colors[i] : (i < k ? '#FF5A1F' : (opt.off || '#2E2E33'));
      s += `<path data-i="${i}" d="M${x0} ${y0} A${rx} ${ry} 0 0 1 ${x1} ${y1}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="butt" style="transition:stroke .45s"/>`;
    }
    el.innerHTML = s;
  }
  window.H4 = { haloSVG, store, sol: null, tps: null };

  // ------------------------------------------------------------ launch config: buttons only when there is something real to link
  function cfgButtons(big) {
    const b = [];
    if (CONFIG.ca) { b.push(`<a class="btn ${big ? '' : 'sm'}" href="https://jup.ag/swap/SOL-${CONFIG.ca}" target="_blank" rel="noopener">Buy $H4LO</a>`); if (big) b.push(`<a class="btn" href="https://dexscreener.com/solana/${CONFIG.ca}" target="_blank" rel="noopener">Chart</a>`); b.push(`<button class="btn ${big ? '' : 'sm'}" data-copy="${CONFIG.ca}">Copy CA</button>`); }
    if (CONFIG.x) b.push(`<a class="btn ${big ? '' : 'sm'}" href="${CONFIG.x}" target="_blank" rel="noopener">X</a>`);
    return b.join('');
  }
  $('#cfgNav').innerHTML = cfgButtons(false); $('#cfgHero').innerHTML = cfgButtons(true); $('#cfgEnd').innerHTML = cfgButtons(true);
  if (CONFIG.ca) $$('.cfg-only').forEach(e => e.hidden = false);
  document.addEventListener('click', e => { const c = e.target.closest('[data-copy]'); if (!c) return; navigator.clipboard && navigator.clipboard.writeText(c.dataset.copy); const t = c.textContent; c.textContent = 'Copied'; setTimeout(() => c.textContent = t, 1200); });

  // ------------------------------------------------------------ nav, mobile menu, chapter rail
  const nav = $('#nav'), links = $('#links'), menu = $('#menu');
  menu.addEventListener('click', () => { const o = !links.classList.contains('open'); links.classList.toggle('open', o); menu.setAttribute('aria-expanded', o); });
  links.addEventListener('click', e => { if (e.target.closest('a')) { links.classList.remove('open'); menu.setAttribute('aria-expanded', false); } });
  const chapters = $$('.ch'), railLinks = $$('#rail a'), navLinks = $$('#links a');
  let lastCh = -1;
  function onScroll() {
    const y = scrollY, vh = innerHeight; nav.classList.toggle('solid', y > 30);
    $('#rail').classList.toggle('show', y > vh * 0.7);
    let cur = -1, reached = 0;
    chapters.forEach((c, i) => { const r = c.getBoundingClientRect(); if (r.top < vh * 0.55) { reached = i + 1; if (r.bottom > vh * 0.3) cur = i; } });
    if (cur !== lastCh || reached !== onScroll.r) { lastCh = cur; onScroll.r = reached; railLinks.forEach((a, i) => { a.classList.toggle('on', i === cur); a.classList.toggle('past', i < reached); }); haloSVG($('#railHalo'), reached, { rx: 50, ry: 15, sw: 7 }); }
    let id = ''; $$('main > section[id]').forEach(s => { const r = s.getBoundingClientRect(); if (r.top < vh * 0.4 && r.bottom > vh * 0.4) id = s.id; });
    navLinks.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
  }
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();

  // ------------------------------------------------------------ reveals: words rise, blocks fade up, numbers count
  $$('.split').forEach(el => { const words = el.textContent.trim().split(/\s+/); el.innerHTML = words.map((w, i) => `<span class="w"><span style="transition-delay:${(i * 0.055).toFixed(3)}s">${w}</span></span>`).join(' '); });
  function count(el) { const to = +el.dataset.count, suf = el.dataset.suffix || '', t0 = performance.now(), d = RM ? 0 : 1600;
    const f = t => { const k = d ? Math.min(1, (t - t0) / d) : 1, e = 1 - Math.pow(1 - k, 3), v = Math.round(to * e); el.textContent = v.toLocaleString('en-US') + suf; if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; const el = e.target;
    if (el.id === 'h1' && document.documentElement.classList.contains('intro') && !document.documentElement.classList.contains('go')) return;
    el.classList.add('vis'); $$('[data-count]', el).forEach(count); if (el.dataset.count) count(el); io.unobserve(el); }), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.rv, .split, .stat').forEach(el => io.observe(el));
  $$('.stats, .faq, .checks, .risks, .specs').forEach(g => $$(':scope > .rv', g).forEach((c, i) => c.style.transitionDelay = (i % 6 * 0.07) + 's'));
  window.H4.reveal = el => io.observe(el);

  // the intro: the hero lights itself, then hands over to the words
  function go() { document.documentElement.classList.add('go'); $('#h1').classList.add('vis'); try { sessionStorage.setItem('h4lo:intro', '1'); } catch (e) { } }
  if (document.documentElement.classList.contains('intro')) {
    addEventListener('h4lo:lit', go, { once: true }); setTimeout(go, 4200);
    const skip = () => go(); addEventListener('wheel', skip, { once: true, passive: true }); addEventListener('touchstart', skip, { once: true, passive: true }); addEventListener('keydown', skip, { once: true });
  } else { $('#h1').classList.add('vis'); }

  // magnetic buttons
  if (!RM && FINE) $$('.btn').forEach(b => { b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.12}px,${(e.clientY - r.top - r.height / 2) * 0.2}px)`; }); b.addEventListener('pointerleave', () => b.style.transform = ''); });

  // ------------------------------------------------------------ the living background: dust drifting through the light, plus grain
  (function dust() {
    const c = $('#dust'), g = c.getContext('2d'); let W, H, D = Math.min(devicePixelRatio, 1.5), P = [];
    const n = innerWidth < 700 ? 36 : 80;
    function size() { W = c.width = innerWidth * D; H = c.height = innerHeight * D; }
    size(); addEventListener('resize', size);
    for (let i = 0; i < n; i++) P.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, v: 0.2 + Math.random() * 0.8, o: Math.random() * 6.28, hot: Math.random() < 0.18 });
    let last = 0, vis = true; document.addEventListener('visibilitychange', () => vis = !document.hidden);
    function f(t) { requestAnimationFrame(f); if (!vis || t - last < 40) return; last = t; g.clearRect(0, 0, W, H); const sy = scrollY * 0.00004;
      for (const p of P) { p.y -= 0.00018 * p.v; p.x += Math.sin(t * 0.0003 + p.o) * 0.00012; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        const y = ((p.y - sy * p.z) % 1 + 1) % 1; g.globalAlpha = (0.12 + 0.3 * p.z) * (0.6 + 0.4 * Math.sin(t * 0.001 + p.o)); g.fillStyle = p.hot ? '#FF8A5C' : '#EEEBE4';
        g.beginPath(); g.arc(p.x * W, y * H, (0.5 + p.z * 1.2) * D, 0, 6.283); g.fill(); } g.globalAlpha = 1; }
    if (!RM) requestAnimationFrame(f);
    const nc = document.createElement('canvas'); nc.width = nc.height = 180; const ng = nc.getContext('2d'), im = ng.createImageData(180, 180);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } ng.putImageData(im, 0, 0);
    $('.grain').style.backgroundImage = `url(${nc.toDataURL()})`;
  })();

  // ------------------------------------------------------------ live Solana reads: SOL price and network speed
  function getSol() {
    return fetch('https://lite-api.jup.ag/price/v3?ids=So11111111111111111111111111111111111111112').then(r => r.json()).then(j => { const o = j && j.So11111111111111111111111111111111111111112; const p = o && o.usdPrice; if (!(p > 0)) throw 0; window.H4.sol = p; $('#lv-sol').textContent = '$' + p.toFixed(2); dispatchEvent(new Event('h4lo:sol')); }).catch(() => { });
  }
  const RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];
  async function rpc(method, params) { for (const u of RPCS) { try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.result !== undefined) return j.result; } catch (e) { } } return null; }
  async function chain() { const perf = await rpc('getRecentPerformanceSamples', [4]); if (perf && perf.length) window.H4.tps = Math.round(perf.reduce((a, s) => a + s.numTransactions / s.samplePeriodSecs, 0) / perf.length); }
  getSol(); chain(); setInterval(getSol, 60000); setInterval(chain, 30000);

  // ------------------------------------------------------------ motion layer: cursor halo, progress, decoding labels, section lines, tilt, parallax
  const cur = $('#cursor');
  if (cur && FINE && !RM) { let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y, s = 1, ts = 1; document.documentElement.classList.add('has-cursor');
    addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; const hot = e.target.closest('a,button,summary,input,label,.post,.row'); ts = hot ? 1.7 : 1; cur.classList.toggle('hot', !!hot); }, { passive: true });
    addEventListener('pointerdown', () => { ts *= 0.8; }); document.addEventListener('mouseleave', () => cur.classList.add('off')); document.addEventListener('mouseenter', () => cur.classList.remove('off'));
    (function f() { x += (tx - x) * 0.2; y += (ty - y) * 0.2; s += (ts - s) * 0.18; cur.style.transform = `translate(${x}px,${y - 26}px) scale(${s})`; requestAnimationFrame(f); })(); }
  else if (cur) cur.remove();
  const prog = $('#prog'); const pg = () => { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; }; addEventListener('scroll', pg, { passive: true }); pg();
  const CH = '01#/_-=+<>H4LO'; function scramble(el) { if (RM || el.dataset.sc) return; el.dataset.sc = 1; const nodes = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); nodes.forEach(n => { const fin = n.textContent, t0 = performance.now(), DUR = 620; const t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / DUR); n.textContent = fin.split('').map((c, i) => c === ' ' || i < k * fin.length ? c : CH[(Math.random() * CH.length) | 0]).join(''); if (k >= 1) { clearInterval(t); n.textContent = fin; } }, 38); setTimeout(() => { clearInterval(t); n.textContent = fin; }, DUR + 400); }); }
  const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { scramble(e.target); so.unobserve(e.target); } }), { threshold: 0.6 });
  $$('.eyebrow, .kick, .tag').forEach(el => so.observe(el));
  const bo = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('lit'); bo.unobserve(e.target); } }), { threshold: 0.08 }); $$('.band, .end, .loop').forEach(b => bo.observe(b));
  if (FINE && !RM) $$('.card, .stat, .spec, .formula, .calc').forEach(c => { c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5; c.style.transform = `perspective(900px) rotateX(${(-py * 5).toFixed(2)}deg) rotateY(${(px * 6).toFixed(2)}deg) translateY(-3px)`; }); c.addEventListener('pointerleave', () => { c.style.transform = ''; }); });
  const hc = $('.hero-copy'); const heads = $$('.band h2');
  function par() { const y = scrollY, vh = innerHeight; if (hc && y < vh * 1.2) { hc.style.opacity = Math.max(0, 1 - y / (vh * 0.75)); hc.style.translate = `0 ${-y * 0.18}px`; }
    if (!RM && innerWidth > 860) heads.forEach(h => { const r = h.getBoundingClientRect(); if (r.bottom < -100 || r.top > vh + 100) return; h.style.translate = `0 ${((r.top - vh / 2) * -0.04).toFixed(1)}px`; }); }
  addEventListener('scroll', par, { passive: true }); par();

  // the closing halo lights piece by piece whenever it comes into view
  const eh = $('#endHalo'); haloSVG(eh, 0, { rx: 50, ry: 15, sw: 6 });
  if (eh) { let tm = []; new IntersectionObserver(es => { tm.forEach(clearTimeout); tm = []; if (es[0].isIntersecting) for (let k = 1; k <= 5; k++) tm.push(setTimeout(() => haloSVG(eh, k, { rx: 50, ry: 15, sw: 6 }), RM ? 0 : 260 * k)); else haloSVG(eh, 0, { rx: 50, ry: 15, sw: 6 }); }, { threshold: 0.4 }).observe(eh); }

  // ------------------------------------------------------------ the live tape: real numbers only, refreshed as they come in
  const tape = $('#tape2'); function tapeFill() { if (!tape) return; const t = id => ($(id) || {}).textContent || '—';
    const it = [['SOL', t('#lv-sol')], ['For sale', t('#lv-list')], ['Offers', t('#lv-offers')], ['Haloed', t('#lv-deals')], ['Solana TPS', window.H4.tps ? window.H4.tps.toLocaleString('en-US') : '—'], ['Pieces in a halo', '5'], ['Wallets per split', '10'], ['Writes per split', '1'], ['H4LO fee', '0']];
    const one = it.map(([a, b]) => `<span>${a} <b>${b}</b></span><i></i>`).join(''); tape.innerHTML = one + one; }
  tapeFill(); setInterval(tapeFill, 5000);

  // ------------------------------------------------------------ $H4LO: contract, market numbers and chart, only once there is a contract
  const ca = CONFIG.ca; $('#caBox').textContent = ca || '—'; if (!ca) { $('.tok-ca').hidden = true; $('.tok-stats').hidden = true; $('.tok').classList.add('pre'); }
  if (ca) { $('#cfgTok').innerHTML = `<a class="btn pri" href="https://jup.ag/swap/SOL-${ca}" target="_blank" rel="noopener">Buy $H4LO</a><a class="btn" href="https://dexscreener.com/solana/${ca}" target="_blank" rel="noopener">Chart</a><button class="btn" data-copy="${ca}">Copy</button>`;
    const ch = $('#tokChart'); ch.hidden = false; ch.innerHTML = `<iframe title="$H4LO chart" loading="lazy" src="https://dexscreener.com/solana/${ca}?embed=1&theme=dark&info=0&trades=0"></iframe>`;
    const usd = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v);
    const pull = async () => { try { const j = await (await fetch('https://api.dexscreener.com/latest/dex/tokens/' + ca)).json(); const ps = (j.pairs || []).sort((a, b) => (b.liquidity && b.liquidity.usd || 0) - (a.liquidity && a.liquidity.usd || 0)); const p = ps[0]; if (!p) return;
      $('#tk-mc').textContent = p.marketCap ? usd(p.marketCap) : '—'; $('#lv-mc').textContent = p.marketCap ? usd(p.marketCap) : '—'; $('#tk-liq').textContent = p.liquidity && p.liquidity.usd ? usd(p.liquidity.usd) : '—'; $('#tk-vol').textContent = usd(ps.reduce((a, q) => a + (q.volume && q.volume.h24 || 0), 0));
      const c = p.priceChange && p.priceChange.h24; $('#tk-chg').textContent = c == null ? '—' : (c > 0 ? '+' : '') + c.toFixed(1) + '%'; const t = p.txns && p.txns.h24; $('#tk-tx').textContent = t ? (t.buys + t.sells).toLocaleString('en-US') : '—'; } catch (e) { } };
    pull(); setInterval(pull, 45000); }
  setInterval(() => { const s = $('#lv-sol').textContent; if (s && s !== '—') $('#tk-sol').textContent = s; }, 2000);

  // ------------------------------------------------------------ Ask H4LO. The model answers on the live site; if it can't be reached, H4LO answers from the facts on this page.
  const FACTS = [
    [/safe|scam|trust|risk|hold my|custod|escrow/, 'H4LO never holds SOL, fees or keys. A deal is paid wallet to wallet, so pay in parts and check the coin on H4LO before the last payment: when the buyer shows in the locked split, the halo is lit.'],
    [/settle|deal|pay(ment)?\b|after (i|we) agree|close/, 'Agree on pieces and price. The buyer pays a first part, the creator sets pump.fun fee sharing with the buyer\u2019s wallet and share, and it locks after that one change. Check the coin here, then the buyer pays the rest.'],
    [/piece|halo|20%|percent/, 'A piece is 20% of a coin\u2019s creator fees. A listing or offer is for one to five pieces. When the split is written on pump.fun, the coin\u2019s halo lights the pieces that left the creator\u2019s wallet.'],
    [/lock|once|change|edit/, 'pump.fun lets a creator write a coin\u2019s fee split one time. After that the creator can\u2019t change it, so a sold piece stays sold. pump.fun\u2019s own team can still reassign a coin in a community takeover.'],
    [/sell|list|my coin|creator|dev/, 'Connect the wallet that controls your coin\u2019s creator fees, press List your fees, pick pieces and a price, and sign. The listing is a Solana memo; the board checks pump.fun before it shows it.'],
    [/offer|buy|bid/, 'Press Make an offer, paste the coin, pick pieces and a price in SOL, and sign. Offers work on any coin whose split is still open. The creator sees it on the board and can reach you on X or Telegram.'],
    [/cost|fee to post|charge|free/, 'Posting is a memo your wallet signs, about 0.000006 SOL in network fees. H4LO charges nothing.'],
    [/token|\bca\b|contract|\$h4lo|chart/, () => CONFIG.ca ? `The $H4LO contract is ${CONFIG.ca}. Posts from wallets holding 1,000,000 $H4LO wear a halo badge and sit at the top of the board. None of this is financial advice.` : 'Posts from wallets holding 1,000,000 $H4LO wear a halo badge and sit at the top of the board. The contract goes up on this page and in the pinned post at the same moment.'],
    [/worth|price|value|yield|earn|how much/, 'Fees follow trading. The Price section multiplies a coin\u2019s fees per day by the pieces and compares that with the price. It is arithmetic, not a forecast: if trading stops, so do the fees.'],
    [/cashback|holder|can'?t|cannot/, 'Cashback coins pay their creator fees to traders and holder-reward coins pay them to holders, so there is nothing to sell. Coins whose split is already locked can\u2019t be sold again.'],
    [/who|what are you|what is h4lo|your name|hello|hi\b|hey/, 'I am H4LO, the robot who keeps the board where pump.fun creator fees change hands. Creators list pieces, buyers offer SOL, and I light the halo when the chain shows the deal.']
  ];
  function local(q) { const s = q.toLowerCase(); for (const [re, a] of FACTS) if (re.test(s)) return typeof a === 'function' ? a() : a; return 'I can tell you how to list your coin\u2019s fees, how to make an offer, what a piece is, how a deal settles and how to stay safe. Pick one.'; }
  const form = $('#askForm'), inp = $('#askIn'), box = $('#msgs'); const HIST = [];
  const add = (who, text) => { const m = document.createElement('div'); m.className = 'msg ' + who; m.innerHTML = (who === 'bot' ? '<svg viewBox="0 0 400 500" aria-hidden="true"><use href="#mark" width="400" height="500"/></svg>' : '') + '<p></p>'; m.querySelector('p').textContent = text; box.appendChild(m); box.scrollTop = box.scrollHeight; return m; };
  async function ask(q) { q = String(q || '').trim(); if (!q) return; add('me', q); inp.value = ''; const t = add('bot typing', ''); t.querySelector('p').innerHTML = '<i></i><i></i><i></i>'; $('#askBtn').disabled = true;
    let reply; try { const r = await fetch('api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: q, history: HIST.slice(-6) }) }); const j = await r.json().catch(() => ({})); reply = r.ok && j.reply ? j.reply : local(q); }
    catch (e) { reply = local(q); }
    t.remove(); const m = add('bot', ''); const p = m.querySelector('p'); let i = 0; const tick = () => { p.textContent = reply.slice(0, i += 3); box.scrollTop = box.scrollHeight; if (i < reply.length) setTimeout(tick, 14); }; tick();
    HIST.push({ role: 'user', content: q }, { role: 'assistant', content: reply }); $('#askBtn').disabled = false; }
  if (form) { form.addEventListener('submit', e => { e.preventDefault(); ask(inp.value); }); $('#sugg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); }); }
})();
