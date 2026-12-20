// H4LO "how a deal works": a pinned, scroll-driven drawing of one deal, from the listing to the lit halo.
const sec = document.getElementById('loop'); const cv = document.getElementById('loopCanvas');
if (sec && cv) {
  const g = cv.getContext('2d'); const steps = [...sec.querySelectorAll('.loop-steps li')]; const bar = sec.querySelector('.loop-prog i');
  const OR = '#FF5A1F', INK = '#EEEBE4', MUT = '#8E8B84', DIM = 'rgba(238,235,228,.14)', OFF = '#2E2E33', OK = '#7FD69A', CARD = '#121214';
  let W = 0, H = 0, D = 1, P = 0, vis = false, raf = 0, BA = 1;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  function size() { D = Math.min(devicePixelRatio, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * D; cv.height = H * D; }
  function prog() { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight; P = cl(-r.top / Math.max(1, span)); }
  const S = () => Math.min(W / 600, H / 560, 1.5); // drawing scale
  function label(t, x, y, col = MUT, al = 'left', sz = 11) { g.fillStyle = col; g.font = `${Math.max(10, sz * Math.max(0.9, S()))}px Mono, ui-monospace, monospace`; g.textAlign = al; g.fillText(t, x, y); g.textAlign = 'left'; }
  function rrect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  // the halo: five pieces on a tilted ring; cols[i] is each piece's color
  function halo(cx, cy, rx, cols, sw) { const ry = rx * 0.3; for (let i = 0; i < 5; i++) { const a0 = Math.PI * 0.5 + i * 2 * Math.PI / 5 + 0.1, a1 = a0 + 2 * Math.PI / 5 - 0.2; g.strokeStyle = cols[i]; g.lineWidth = sw; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, a0, a1); g.stroke(); } }
  // a coin card: avatar, ticker, two bars of text, the halo hovering over the avatar
  function coin(cx, cy, s, cols, a = 1) { g.globalAlpha = BA * a; const w = 220 * s, h = 92 * s; g.fillStyle = CARD; g.strokeStyle = DIM; g.lineWidth = 1; rrect(cx - w / 2, cy - h / 2, w, h, 14 * s); g.fill(); g.stroke();
    g.fillStyle = '#1d1d21'; g.beginPath(); g.arc(cx - w / 2 + 44 * s, cy, 24 * s, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(238,235,228,.35)'; g.stroke();
    g.fillStyle = INK; g.font = `600 ${15 * s}px Inter, sans-serif`; g.fillText('$COIN', cx - w / 2 + 80 * s, cy - 6 * s); g.fillStyle = 'rgba(238,235,228,.25)'; g.fillRect(cx - w / 2 + 80 * s, cy + 6 * s, 96 * s, 6 * s); g.fillRect(cx - w / 2 + 80 * s, cy + 18 * s, 60 * s, 6 * s);
    halo(cx - w / 2 + 44 * s, cy - 40 * s, 30 * s, cols, 5 * s); g.globalAlpha = BA; }
  function wallet(cx, cy, s, name, col = INK, a = 1) { g.globalAlpha = BA * a; const w = 112 * s, h = 64 * s; g.fillStyle = CARD; g.strokeStyle = col === INK ? DIM : col; g.lineWidth = col === INK ? 1 : 1.6; rrect(cx - w / 2, cy - h / 2, w, h, 12 * s); g.fill(); g.stroke();
    g.fillStyle = col === INK ? 'rgba(238,235,228,.5)' : col; g.fillRect(cx - w / 2 + 14 * s, cy - 8 * s, 22 * s, 16 * s); label(name, cx - w / 2 + 44 * s, cy + 4 * s, INK, 'left', 11); g.globalAlpha = BA; }
  function sol(x, y, s, a = 1) { g.globalAlpha = BA * a; g.fillStyle = OR; g.beginPath(); g.arc(x, y, 12 * s, 0, 6.283); g.fill(); g.fillStyle = '#140800'; g.font = `700 ${9 * s}px Inter, sans-serif`; g.textAlign = 'center'; g.fillText('SOL', x, y + 3 * s); g.textAlign = 'left'; g.globalAlpha = BA; }
  function lock(x, y, s, closed, col) { g.strokeStyle = col; g.lineWidth = 3 * s; g.beginPath(); g.arc(x, y - 10 * s - (closed ? 0 : 7 * s), 9 * s, Math.PI, 0); g.lineTo(x + 9 * s, y - (closed ? 4 : 11) * s); g.stroke(); g.fillStyle = col; rrect(x - 13 * s, y - 6 * s, 26 * s, 20 * s, 4 * s); g.fill(); }
  const cols = (sel, lit) => Array.from({ length: 5 }, (_, i) => i < lit ? OR : i < sel ? 'rgba(255,90,31,.42)' : OFF);
  const narrow = () => W < 560;

  // 1. the creator lists: pieces get picked, the signed listing flies to the board
  function step0(t) { const s = S(), n = narrow(), cx = n ? W * 0.5 : W * 0.34, cy = n ? H * 0.3 : H * 0.42; const sel = Math.min(2, Math.floor(ease(cl(t * 1.6)) * 2.999));
    coin(cx, cy, s, cols(sel, 0)); const wy = n ? H * 0.52 : H * 0.74; wallet(cx, wy, s, 'creator');
    g.strokeStyle = DIM; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(cx, wy - 32 * s); g.lineTo(cx, cy + 46 * s); g.stroke(); g.setLineDash([]);
    const bx = n ? W * 0.5 : W * 0.8, by = n ? H * 0.64 : H * 0.22; label('the board', bx, by - 14 * s, MUT, 'center');
    for (let i = 0; i < 3; i++) { const y = by + i * 48 * s; g.strokeStyle = DIM; g.fillStyle = CARD; rrect(bx - 80 * s, y, 160 * s, 38 * s, 10 * s); g.fill(); g.stroke(); g.fillStyle = 'rgba(238,235,228,.18)'; g.fillRect(bx - 64 * s, y + 12 * s, 76 * s, 5 * s); g.fillRect(bx - 64 * s, y + 22 * s, 48 * s, 5 * s); }
    const f = ease(cl((t - 0.45) / 0.45)); if (f > 0) { const x = lerp(cx + (n ? 0 : 30 * s), bx, f), y = lerp(wy, by + (n ? -48 * s : 3 * 48 * s), f); g.globalAlpha = BA * (0.4 + 0.6 * f); g.fillStyle = CARD; g.strokeStyle = OR; g.lineWidth = 1.5; rrect(x - 80 * s, y, 160 * s, 38 * s, 10 * s); g.fill(); g.stroke(); label('h4lo:list · 2 pieces', x - 66 * s, y + 24 * s, OR, 'left', 10.5); g.globalAlpha = BA; }
    label('pieces picked: ' + sel + ' of 5', cx, cy + 66 * s, MUT, 'center'); label('signed by the wallet that controls the fees', 18, 26); }
  // 2. buyers offer: signed offers arrive from the right
  function step1(t) { const s = S(), n = narrow(), cx = n ? W * 0.5 : W * 0.3, cy = n ? H * 0.2 : H * 0.46; coin(cx, cy, s, cols(2, 0));
    for (let i = 0; i < 4; i++) { const f = ease(cl((t - i * 0.16) / 0.42)); if (f <= 0) continue; const tx = n ? W * 0.5 : W * 0.73, ty = n ? H * 0.38 + i * 56 * s : H * 0.24 + i * 62 * s, x = lerp(W + 120 * s, tx, f), hot = i === 1 && t > 0.75;
      g.fillStyle = CARD; g.strokeStyle = hot ? OR : DIM; g.lineWidth = hot ? 1.6 : 1; rrect(x - 92 * s, ty, 184 * s, 46 * s, 23 * s); g.fill(); g.stroke();
      g.fillStyle = 'rgba(238,235,228,.45)'; g.beginPath(); g.arc(x - 68 * s, ty + 23 * s, 11 * s, 0, 6.283); g.fill(); label('offer · 2 pieces', x - 50 * s, ty + 27 * s, INK, 'left', 10.5); sol(x + 68 * s, ty + 23 * s, s * 0.9);
      if (!n) { g.strokeStyle = 'rgba(255,90,31,.25)'; g.setLineDash([3, 6]); g.beginPath(); g.moveTo(x - 92 * s, ty + 23 * s); g.lineTo(cx + 110 * s, cy); g.stroke(); g.setLineDash([]); } }
    label('offers, each signed by its buyer', 18, 26); label('the board shows what each wallet holds', 18, 44, 'rgba(238,235,228,.4)'); }
  // 3. you agree: the first part of the price moves wallet to wallet
  function step2(t) { const s = S(), n = narrow(), ax = W * (n ? 0.27 : 0.24), bx = W * (n ? 0.73 : 0.76), y = H * 0.5; wallet(ax, y, s, 'creator'); wallet(bx, y, s, 'buyer', OR);
    g.strokeStyle = DIM; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(ax + 60 * s, y); g.lineTo(bx - 60 * s, y); g.stroke(); g.setLineDash([]);
    const f = ease(cl((t - 0.1) / 0.6)), px = lerp(bx - 66 * s, ax + 66 * s, f), py = y - 4 * s - Math.sin(f * Math.PI) * 60 * s; sol(px, py, s * 1.2); label('part 1', px, py - 22 * s, OR, 'center');
    sol(bx, y + 70 * s, s * 1.2, 0.35); label('part 2 waits for the split', bx, y + 104 * s, MUT, 'center');
    label('H4LO never holds the SOL', W / 2, H * 0.2, INK, 'center', 13); label('agree on X or Telegram, pay in parts', W / 2, H * 0.2 + 22 * s, MUT, 'center'); }
  // 4. the split is written once, then the lock closes
  function step3(t) { const s = S(), cx = W / 2, cy = H * 0.46, r = Math.min(W, H) * 0.24; const f = ease(cl(t / 0.55)), buyer = 0.4 * f;
    g.lineWidth = 26 * s; g.strokeStyle = OFF; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2 + buyer * 2 * Math.PI, Math.PI * 1.5); g.stroke();
    if (buyer > 0.001) { g.strokeStyle = OR; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + buyer * 2 * Math.PI); g.stroke(); }
    label('buyer ' + Math.round(buyer * 100) + '%', cx + r * 0.72 + 24 * s, cy - r * 0.86, OR, 'left', 12); label('creator ' + (100 - Math.round(buyer * 100)) + '%', cx - r * 0.72 - 24 * s, cy + r * 0.95, INK, 'right', 12);
    const closed = t > 0.7; lock(cx, cy + 6 * s, s * 1.4, closed, closed ? OK : MUT); label(closed ? 'written once · locked' : 'pump.fun fee sharing', cx, cy + r + 54 * s, closed ? OK : MUT, 'center', 12);
    label('the creator writes the split on pump.fun', 18, 26); }
  // 5. the halo lights and every trade pays the split
  function step4(t, now) { const s = S(), cx = W * 0.5, cy = H * 0.3; const lit = Math.min(2, Math.floor(ease(cl(t * 2.2)) * 2.999)); coin(cx, cy, s, cols(2, lit));
    const ax = W * 0.24, bx = W * 0.76, y = H * 0.72; wallet(ax, y, s, 'creator'); wallet(bx, y, s, 'buyer', OR);
    if (t > 0.25) for (let k = 0; k < 14; k++) { const q = ((now / 1400) + k / 14) % 1, toB = k % 5 < 2, x0 = cx, y0 = cy + 48 * s, x1 = toB ? bx : ax, y1 = y - 34 * s; const x = lerp(x0, x1, q), yy = lerp(y0, y1, q) - Math.sin(q * Math.PI) * 30 * s; g.globalAlpha = BA * Math.sin(q * Math.PI); g.fillStyle = toB ? OR : INK; g.beginPath(); g.arc(x, yy, 3.2 * s, 0, 6.283); g.fill(); }
    g.globalAlpha = BA; if (t > 0.6) { const f = ease(cl((t - 0.6) / 0.35)); const px = lerp(bx - 66 * s, ax + 66 * s, f); sol(px, y + 54 * s - Math.sin(f * Math.PI) * 30 * s, s); label('part 2', px, y + 84 * s, OR, 'center'); }
    label('every trade pays the split', 18, 26); label('2 of 5 pieces lit · 40% to the buyer', cx, cy + 74 * s, OR, 'center'); }
  const ST = [step0, step1, step2, step3, step4];
  function draw(now) { g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); const x = P * 5, i = Math.min(4, Math.floor(x)), t = cl(x - i);
    const fadeIn = cl(t / 0.12); if (t < 0.12 && i > 0) { BA = 1 - fadeIn; g.globalAlpha = BA; ST[i - 1](1, now); }
    BA = i > 0 ? fadeIn : 1; g.globalAlpha = BA; ST[i](t, now); BA = 1; g.globalAlpha = 1;
    steps.forEach((li, k) => li.classList.toggle('on', k === i)); if (bar) bar.style.transform = `scaleX(${P})`; }
  function loop(now) { raf = vis ? requestAnimationFrame(loop) : 0; prog(); draw(now); }
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis && !raf) raf = requestAnimationFrame(loop); }).observe(sec);
  new ResizeObserver(size).observe(cv); size(); prog(); draw(performance.now());
}
