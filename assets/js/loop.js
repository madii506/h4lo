// H4LO "the loop": a pinned, scroll-driven drawing of how one run becomes a brain.
// The path it draws is a real run from the sim (the scripted teacher), not a sketch.
import * as C from './core.js';

const sec = document.getElementById('loop'); const cv = document.getElementById('loopCanvas');
if (sec && cv) {
  const g = cv.getContext('2d'); const steps = [...sec.querySelectorAll('.loop-steps li')]; const bar = sec.querySelector('.loop-prog i');
  const run = C.scriptedRun(4242); const t0 = C.task(4242); const path = C.replay(run, true).path; const N = path.length;
  const OR = '#FF5A1F', INK = '#EEEBE4', MUT = '#8E8B84', DIM = 'rgba(238,235,228,.12)', OK = '#7FD69A';
  let W = 0, H = 0, D = 1, P = 0, vis = false, raf = 0;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  function size() { D = Math.min(devicePixelRatio, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * D; cv.height = H * D; }
  function prog() { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight; P = cl(-r.top / Math.max(1, span)); }
  // the workspace, seen from above
  // frame the run itself (and the arm's base), so the story reads at any canvas size
  const BB = (() => { let x0 = 0, x1 = 0, z0 = -0.12, z1 = 0; const add = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
    path.forEach(p => { add(p[0], p[1]); add(p[3], p[4]); }); add(t0.pad.x - C.PAD_R, t0.pad.z - C.PAD_R); add(t0.pad.x + C.PAD_R, t0.pad.z + C.PAD_R); return { x0, x1, z0, z1 }; })();
  function ws(sh = 0) { const s = Math.min(W * 0.7 / (BB.x1 - BB.x0), H * 0.6 / (BB.z1 - BB.z0)), mx = (BB.x0 + BB.x1) / 2, mz = (BB.z0 + BB.z1) / 2, X = x => W / 2 + sh + (x - mx) * s, Y = z => H * 0.55 - (z - mz) * s; return { cx: X(0), cy: Y(0), s, X, Y }; }
  function floor(w, a = 1) {
    g.globalAlpha = a; g.strokeStyle = DIM; g.lineWidth = 1; g.beginPath(); g.arc(w.cx, w.cy, C.LIM.rmax * w.s, Math.PI * 1.07, Math.PI * 1.93); g.stroke(); g.beginPath(); g.arc(w.cx, w.cy, C.LIM.rmin * w.s, Math.PI * 1.07, Math.PI * 1.93); g.stroke();
    g.strokeStyle = OR; g.lineWidth = 2; g.beginPath(); g.arc(w.X(t0.pad.x), w.Y(t0.pad.z), C.PAD_R * w.s, 0, 6.283); g.stroke();
    g.fillStyle = '#151517'; g.strokeStyle = 'rgba(238,235,228,.4)'; g.beginPath(); g.arc(w.cx, w.cy, 0.11 * w.s, 0, 6.283); g.fill(); g.stroke(); g.globalAlpha = 1;
  }
  function trail(w, k, col, dash, a = 1) { g.globalAlpha = a; g.setLineDash(dash || []); g.lineWidth = 2;
    for (let i = 1; i <= k && i < N; i++) { g.strokeStyle = col || (path[i][5] ? OR : INK); g.beginPath(); g.moveTo(w.X(path[i - 1][0]), w.Y(path[i - 1][1])); g.lineTo(w.X(path[i][0]), w.Y(path[i][1])); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 1; }
  function cube(w, x, z, a = 1) { const c = 0.09 * w.s; g.globalAlpha = a; g.fillStyle = INK; g.fillRect(w.X(x) - c / 2, w.Y(z) - c / 2, c, c); g.globalAlpha = 1; }
  function label(t, x, y, col = MUT, al = 'left') { g.fillStyle = col; g.font = `${11 * (W < 500 ? 0.95 : 1)}px Mono, ui-monospace, monospace`; g.textAlign = al; g.fillText(t, x, y); }
  function arm(w, x, z) { g.strokeStyle = 'rgba(238,235,228,.55)'; g.lineWidth = Math.max(5, w.s * 0.018); g.lineCap = 'round'; g.beginPath(); g.moveTo(w.cx, w.cy); const ex = (w.cx + w.X(x)) / 2 + (w.Y(z) - w.cy) * 0.12, ey = (w.cy + w.Y(z)) / 2 - w.s * 0.05; g.lineTo(ex, ey); g.lineTo(w.X(x), w.Y(z)); g.stroke(); g.lineCap = 'butt';
    g.fillStyle = INK; g.beginPath(); g.arc(w.X(x), w.Y(z), 5, 0, 6.283); g.fill(); }

  function step0(t, now) { const w = ws(); floor(w); const k = Math.floor(ease(t) * (N - 1)); const p = path[k];
    trail(w, k); for (let i = 0; i <= k; i += 3) { g.fillStyle = 'rgba(238,235,228,.35)'; g.fillRect(w.X(path[i][0]) - 1, w.Y(path[i][1]) - 1, 2, 2); }
    cube(w, p[3], p[4]); arm(w, p[0], p[1]); label(`${(k * 4)} commands sent`, 18, 26); label('every dot is a command, 60 a second', 18, 44, 'rgba(238,235,228,.4)'); }
  function step1(t) { const w = ws(); floor(w); trail(w, N - 1, null, null, 0.22); const k = Math.floor(ease(t) * (N - 1)); trail(w, k, OR, [6, 5]); const p = path[k]; cube(w, p[3], p[4]); arm(w, p[0], p[1]);
    label('replaying the same commands, same seed', 18, 26); if (t > 0.85) { const a = cl((t - 0.85) / 0.15); g.globalAlpha = a; g.strokeStyle = OK; g.lineWidth = 2.5; const x = w.X(t0.pad.x) + C.PAD_R * w.s + 26, y = w.Y(t0.pad.z); g.beginPath(); g.arc(x, y, 15, 0, 6.283); g.stroke(); g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x - 1, y + 5); g.lineTo(x + 7, y - 6); g.stroke(); label('same result', x + 24, y + 4, OK); g.globalAlpha = 1; } }
  function step2(t) { const w = ws(-W * 0.17 * ease(cl(t * 1.6))); floor(w, 1 - ease(cl(t * 1.4)) * 0.75);
    // rotated copies fanning out around the gripper's path
    const fan = ease(cl((t - 0.05) / 0.6)); for (let r = 1; r <= 6; r++) { const th = r * 2 * Math.PI / 7 * fan, cs = Math.cos(th), sn = Math.sin(th), ox = t0.cube.x, oz = t0.cube.z;
      g.strokeStyle = `rgba(255,90,31,${0.18 * fan})`; g.lineWidth = 1.2; g.beginPath(); path.forEach((p, i) => { const dx = p[0] - ox, dz = p[1] - oz, x = ox + dx * cs - dz * sn, z = oz + dx * sn + dz * cs; i ? g.lineTo(w.X(x), w.Y(z)) : g.moveTo(w.X(x), w.Y(z)); }); g.stroke(); }
    trail(w, N - 1, null, null, 1 - fan * 0.5);
    // the moments fly into a table: one row per moment, ten numbers each
    const rows = 26, cols = 10, cw = Math.min(16, W * 0.03), chh = Math.max(5, Math.min(9, H * 0.014)), gx = W - cols * (cw + 2) - 22, gy = H * 0.16;
    for (let r = 0; r < rows; r++) { const i = Math.floor(r / rows * (N - 1)), p = path[i], fly = ease(cl((t - 0.15 - r * 0.012) / 0.45)); if (fly <= 0) continue;
      const x0 = w.X(p[0]), y0 = w.Y(p[1]); for (let c = 0; c < cols; c++) { const tx = gx + c * (cw + 2), ty = gy + r * (chh + 2), x = x0 + (tx - x0) * fly, y = y0 + (ty - y0) * fly;
        const v = Math.abs(Math.sin(i * 0.37 + c * 1.7 + (p[5] ? 1 : 0))); g.fillStyle = c >= 6 && p[5] ? OR : `rgba(238,235,228,${0.15 + 0.6 * v})`; g.fillRect(x, y, cw * (0.4 + 0.6 * fly), chh); } }
    label('every moment becomes a row: what it saw, what you did', 18, 26); label('+ six turned copies of each', 18, 44, OR); }
  function step3(t, now) { const L = [10, 12, 12, 4], xs = L.map((_, i) => W * (0.16 + i * 0.23)), nodes = L.map((n, i) => Array.from({ length: n }, (_, j) => [xs[i], H * 0.2 + (j + 0.5) * (H * 0.5 / n)]));
    g.lineWidth = 0.6; for (let i = 0; i < 3; i++) for (const a of nodes[i]) for (const b of nodes[i + 1]) { g.strokeStyle = 'rgba(238,235,228,.05)'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    const ph = now / 900; for (let k = 0; k < 26; k++) { const i = k % 3, a = nodes[i][(k * 7) % nodes[i].length], b = nodes[i + 1][(k * 5) % nodes[i + 1].length], q = (ph + k * 0.137) % 1; g.fillStyle = `rgba(255,90,31,${0.35 + 0.5 * ease(cl(t * 2))})`; g.beginPath(); g.arc(a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, 2.2, 0, 6.283); g.fill(); }
    nodes.forEach((col, i) => col.forEach(([x, y], j) => { const v = 0.3 + 0.7 * Math.abs(Math.sin(ph * 1.3 + j * 0.9 + i)); g.fillStyle = i === 3 ? OR : `rgba(238,235,228,${0.2 + 0.6 * v * ease(cl(t * 1.5))})`; g.beginPath(); g.arc(x, y, i === 0 || i === 3 ? 4.5 : 3.5, 0, 6.283); g.fill(); }));
    ['10 it sees', '48', '48', '4 it does'].forEach((s, i) => label(s, xs[i], H * 0.74, MUT, 'center'));
    const ex = W * 0.16, ew = W * 0.68, ey = H * 0.8, eh = H * 0.12; g.strokeStyle = DIM; g.beginPath(); g.moveTo(ex, ey + eh); g.lineTo(ex + ew, ey + eh); g.stroke();
    g.strokeStyle = OR; g.lineWidth = 2; g.beginPath(); const n = Math.max(2, Math.floor(ease(t) * 60)); for (let i = 0; i < n; i++) { const x = ex + ew * i / 59, y = ey + eh * (1 - Math.exp(-i / 9)) * 0.92 + Math.sin(i * 1.7) * 1.5; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    label('error falls as it trains', ex, ey - 8); label('3,076 numbers learn your moves', 18, 26); }
  function step4(t) { const cols = 5, rows = 4, s = Math.min(W * 0.11, H * 0.12), gw = cols * s + (cols - 1) * 8, gx = (W - gw) / 2, gy = H * 0.18;
    for (let i = 0; i < 20; i++) { const r = Math.floor(i / cols), c = i % cols, x = gx + c * (s + 8), y = gy + r * (s + 8), a = cl((t * 1.3 - i * 0.035) * 4);
      g.strokeStyle = a > 0.99 ? 'rgba(255,90,31,.7)' : DIM; g.lineWidth = 1; g.strokeRect(x, y, s, s); if (a > 0) { const tk = C.task(C.TEST_SEEDS[i]), m = sv => sv; const X = v => x + s / 2 + v * s * 0.42, Y = v => y + s - 4 - v * s * 0.78;
        g.globalAlpha = a; g.strokeStyle = OR; g.beginPath(); g.arc(X(tk.pad.x), Y(tk.pad.z), C.PAD_R * s * 0.42, 0, 6.283); g.stroke(); g.fillStyle = INK; g.fillRect(X(tk.cube.x) - 2.5, Y(tk.cube.z) - 2.5, 5, 5); g.globalAlpha = 1; } }
    const hx = W / 2, hy = gy + rows * (s + 8) + H * 0.1, rx = Math.min(110, W * 0.2), ry = rx * 0.3;
    for (let i = 0; i < 5; i++) { const a0 = Math.PI * 0.5 + i * 2 * Math.PI / 5 + 0.1, a1 = a0 + 2 * Math.PI / 5 - 0.2, on = t > 0.55 + i * 0.08; g.strokeStyle = on ? OR : '#2E2E33'; g.lineWidth = 9; g.beginPath(); g.ellipse(hx, hy, rx, ry, 0, a0, a1); g.stroke(); }
    label('20 tasks it never saw', 18, 26); label('a piece lights per skill that passes', hx, hy + ry + 30, MUT, 'center'); }
  const S = [step0, step1, step2, step3, step4];
  function draw(now) { g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); const x = P * 5, i = Math.min(4, Math.floor(x)), t = cl(x - i);
    const fadeIn = cl(t / 0.12); g.globalAlpha = 1; if (t < 0.12 && i > 0) { g.save(); g.globalAlpha = 1 - fadeIn; S[i - 1](1, now); g.restore(); g.globalAlpha = fadeIn; }
    g.save(); g.globalAlpha = i > 0 ? fadeIn : 1; S[i](t, now); g.restore();
    steps.forEach((li, k) => li.classList.toggle('on', k === i)); if (bar) bar.style.transform = `scaleX(${P})`; }
  function loop(now) { raf = vis ? requestAnimationFrame(loop) : 0; prog(); draw(now); }
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis && !raf) raf = requestAnimationFrame(loop); }).observe(sec);
  new ResizeObserver(size).observe(cv); size(); prog(); draw(performance.now());
}
