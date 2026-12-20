// CommonJS copy of assets/js/core.js for the server-side replay check. Generated; edit core.js, not this.
"use strict";
// H4LO core: the task the robot learns, a deterministic sim to run it, the replay check, and two small learners.
// Pure JavaScript, no rendering. The page, the replay check and the tests all run this same code,
// so the same actions on the same task always give the same result.

const DT = 1 / 60;                                  // sim step, seconds
const ARM = { hs: 0.269, L1: 0.6, L2: 0.48, Lg: 0.305 }; // shoulder height, upper arm, forearm, wrist to grasp point
const LIM = { vmax: 0.9, rmin: 0.32, rmax: 0.98, ymin: 0.045, ymax: 0.8, az: 1.35 };
const HALF = 0.045, PAD_R = 0.1;                 // half a cube, target radius
const SKILLS = [
  { k: 'reach', name: 'Reach', line: 'Gets its fingers around the block.' },
  { k: 'grasp', name: 'Grasp', line: 'Closes at the right moment and holds it.' },
  { k: 'lift', name: 'Lift', line: 'Carries it clear of the floor.' },
  { k: 'place', name: 'Place', line: 'Sets it down inside the ring.' },
  { k: 'release', name: 'Let go', line: 'Opens and backs away cleanly.' },
];

// xorshift32, seeded: the same seed always builds the same task
function rng(seed) { let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// a task: where the block starts and where the ring is. The robot sits at the origin and faces +z.
function task(seed) {
  const r = rng(seed); const at = (rad, az) => ({ x: Math.sin(az) * rad, z: Math.cos(az) * rad });
  const c = at(0.46 + r() * 0.36, -0.8 + r() * 1.6); let p = at(0.6, 0);
  for (let i = 0; i < 60; i++) { p = at(0.46 + r() * 0.36, -0.8 + r() * 1.6); if (Math.hypot(p.x - c.x, p.z - c.z) > 0.32) break; }
  return { seed, cube: { x: c.x, y: HALF, z: c.z }, pad: { x: p.x, z: p.z }, start: { x: 0, y: 0.42, z: 0.5 } };
}

function makeSim(t) {
  return { t: 0, n: 0, p: { ...t.start }, g: 0, c: 0, cube: { ...t.cube, vy: 0 }, held: false, pad: { ...t.pad },
    sk: { reach: false, grasp: false, lift: false, place: false, release: false }, done: false };
}

function clampWork(p) {
  const r = Math.hypot(p.x, p.z), az = Math.atan2(p.x, p.z);
  const rr = Math.min(LIM.rmax, Math.max(LIM.rmin, r)), a = Math.max(-LIM.az, Math.min(LIM.az, az));
  if (rr !== r || a !== az) { p.x = Math.sin(a) * rr; p.z = Math.cos(a) * rr; }
  p.y = Math.min(LIM.ymax, Math.max(LIM.ymin, p.y));
}
const q3 = v => Math.round(v * 1000) / 1000;
// every action goes through here: speed capped, numbers rounded, so a stored run replays exactly
function act(a) {
  let [vx, vy, vz, c] = a; const m = Math.hypot(vx, vy, vz);
  if (m > LIM.vmax) { const k = LIM.vmax / m; vx *= k; vy *= k; vz *= k; }
  return [q3(vx), q3(vy), q3(vz), c ? 1 : 0];
}

function step(s, a) {
  const [vx, vy, vz, c] = a;
  s.p.x += vx * DT; s.p.y += vy * DT; s.p.z += vz * DT; clampWork(s.p);
  const g0 = s.g; s.c = c; s.g = Math.min(1, Math.max(0, s.g + (c ? 4 : -4) * DT));
  const dxz = Math.hypot(s.p.x - s.cube.x, s.p.z - s.cube.z), dy = Math.abs(s.p.y - s.cube.y);
  if (!s.held && dxz < 0.045 && dy < 0.05) s.sk.reach = true;
  if (!s.held && g0 < 0.9 && s.g >= 0.9 && dxz < 0.045 && dy < 0.04) { s.held = true; s.sk.grasp = true; }
  if (s.held) {
    if (s.g < 0.5) { s.held = false; s.cube.vy = 0; }
    else { s.cube.x = s.p.x; s.cube.y = s.p.y; s.cube.z = s.p.z; if (s.cube.y >= 0.16) s.sk.lift = true; }
  }
  if (!s.held && s.cube.y > HALF) { s.cube.vy -= 9.8 * DT; s.cube.y += s.cube.vy * DT; if (s.cube.y <= HALF) { s.cube.y = HALF; s.cube.vy = 0; } }
  s.sk.place = !s.held && s.cube.y <= HALF + 1e-9 && Math.hypot(s.cube.x - s.pad.x, s.cube.z - s.pad.z) < PAD_R;
  if (s.sk.place && s.g < 0.2 && s.p.y > s.cube.y + 0.12) s.sk.release = true;
  s.t += DT; s.n++; if (s.sk.release) s.done = true;
  return s;
}

// inverse kinematics for the arm on the page: gripper pointing straight down at p
function ik(p) {
  const r = Math.hypot(p.x, p.z), yaw = Math.atan2(p.z, -p.x); const { L1, L2 } = ARM;
  let dx = r, dy = p.y + ARM.Lg - ARM.hs; let D = Math.hypot(dx, dy); const mx = L1 + L2 - 1e-4;
  if (D > mx) { dx *= mx / D; dy *= mx / D; D = mx; }
  const cE = Math.max(-1, Math.min(1, (D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
  const t2 = -Math.acos(cE), t1 = Math.atan2(dy, dx) - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
  const s1 = Math.PI / 2 - t1, e1 = -t2; return { yaw, s1, e1, w1: Math.PI - s1 - e1 };
}

// ---------------------------------------------------------------- runs and the replay check
function replay(run, keepPath) {
  const s = makeSim(task(run.seed)); const path = keepPath ? [] : null;
  for (let i = 0; i < run.acts.length; i++) { step(s, run.acts[i]); if (path && i % 4 === 0) path.push([s.p.x, s.p.z, s.p.y, s.cube.x, s.cube.z, s.held ? 1 : 0]); if (s.done) break; }
  if (path) s.path = path; return s;
}
function check(run) {
  const s = replay(run, true); const steps = run.acts.length, dur = steps * DT;
  const capped = run.acts.every(a => Math.hypot(a[0], a[1], a[2]) <= LIM.vmax + 0.003);
  const same = s.done === !!run.done && Math.abs(s.cube.x - run.end[0]) < 1e-6 && Math.abs(s.cube.z - run.end[1]) < 1e-6;
  const length = dur >= 1.2 && dur <= 120;
  return { ok: s.done && same && capped && length, done: s.done, same, capped, length, dur, steps, sk: s.sk, path: s.path };
}

// ---------------------------------------------------------------- a scripted teacher (labelled as such on the page)
function expert(seed) {
  const r = rng(seed * 7 + 3); let phase = 0; const jit = () => (r() - 0.5) * 0.06; const k = 5.5 + r() * 1.5;
  return s => {
    const P = s.p, C = s.cube, D = s.pad; let tx = P.x, ty = P.y, tz = P.z, c = s.c;
    const dC = Math.hypot(P.x - C.x, P.z - C.z), dD = Math.hypot(P.x - D.x, P.z - D.z);
    if (phase === 0) { tx = C.x; tz = C.z; ty = HALF + Math.min(0.2, dC * 0.9); c = 0; if (dC < 0.012 && P.y < HALF + 0.022) phase = 1; }
    else if (phase === 1) { tx = C.x; tz = C.z; ty = HALF; c = 1; if (s.held) phase = 2; else if (s.g >= 1) phase = 0; }
    else if (phase === 2) { tx = D.x; tz = D.z; ty = HALF + 0.02 + Math.min(0.2, dD * 0.9); c = 1; if (dD < 0.014 && P.y < HALF + 0.04) phase = 3; }
    else if (phase === 3) { tx = D.x; tz = D.z; ty = HALF + 0.012; c = 0; if (!s.held && s.g < 0.15) phase = 4; }
    else { ty = C.y + 0.22; c = 0; }
    return act([(tx - P.x) * k + jit() * 0.4, (ty - P.y) * k, (tz - P.z) * k + jit() * 0.4, c]);
  };
}
function scriptedRun(seed) {
  const pol = expert(seed), s = makeSim(task(seed)), acts = [];
  while (!s.done && s.n < 1800) { const a = pol(s); acts.push(a); step(s, a); }
  return { seed, acts, done: s.done, end: [s.cube.x, s.cube.z], who: 'script', at: Date.now() };
}

// ---------------------------------------------------------------- what the learners see
const NF = 10;
function feat(s, out) {
  const P = s.p, C = s.cube, D = s.pad; const f = out || new Float64Array(NF);
  f[0] = (C.x - P.x) * 3; f[1] = (C.y - P.y) * 3; f[2] = (C.z - P.z) * 3; f[3] = (D.x - P.x) * 3; f[4] = (D.z - P.z) * 3; f[5] = P.y * 3; f[6] = s.g; f[7] = s.held ? 1 : 0; f[8] = Math.hypot(f[0], f[2]); f[9] = Math.hypot(f[3], f[4]);
  return f;
}
const LOOK = 15; // grip labels look 15 steps (0.25 s) ahead, so the learner closes when you were about to
// rot: extra copies of every moment turned around the gripper. Moving toward a block is the same move
// whichever way the block lies, so this teaches the learners that from very few runs.
function dataset(runs, every = 1, rot = 0, seed = 1) {
  const X = [], Y = []; const f = new Float64Array(NF); const r = rng(seed + 99);
  for (const run of runs) { const s = makeSim(task(run.seed)); const A = run.acts, n = A.length;
    for (let i = 0; i < n; i++) { const a = A[i]; const cl = A[Math.min(n - 1, i + LOOK)][3];
      if (i % every === 0) { feat(s, f); const vx = a[0] / LIM.vmax, vy = a[1] / LIM.vmax, vz = a[2] / LIM.vmax;
        X.push(...f); Y.push(vx, vy, vz, cl);
        for (let k = 0; k < rot; k++) { const th = r() * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
          X.push(f[0] * cs - f[2] * sn, f[1], f[0] * sn + f[2] * cs, f[3] * cs - f[4] * sn, f[3] * sn + f[4] * cs, f[5], f[6], f[7], f[8], f[9]);
          Y.push(vx * cs - vz * sn, vy, vx * sn + vz * cs, cl); } }
      step(s, a); if (s.done) break; } }
  return { X: Float64Array.from(X), Y: Float64Array.from(Y), n: Y.length / 4 };
}

// learner 1: memory. Find the moments in your runs that look most like now, do what you did then.
const W = [1, 1, 1, 0.8, 0.8, 1, 0.7, 2.2, 1, 1];
function memoryPolicy(d, k = 7) {
  const f = new Float64Array(NF), bi = new Int32Array(k), bd = new Float64Array(k);
  return s => {
    feat(s, f); bd.fill(1e9); bi.fill(-1);
    for (let i = 0; i < d.n; i++) { let q = 0; const o = i * NF;
      for (let j = 0; j < NF; j++) { const e = (d.X[o + j] - f[j]) * W[j]; q += e * e; if (q > bd[k - 1]) break; }
      if (q < bd[k - 1]) { let m = k - 1; while (m > 0 && bd[m - 1] > q) { bd[m] = bd[m - 1]; bi[m] = bi[m - 1]; m--; } bd[m] = q; bi[m] = i; } }
    let vx = 0, vy = 0, vz = 0, c = 0, ws = 0;
    for (let m = 0; m < k; m++) { if (bi[m] < 0) continue; const w = 1 / (Math.sqrt(bd[m]) + 0.02), o = bi[m] * 4; vx += d.Y[o] * w; vy += d.Y[o + 1] * w; vz += d.Y[o + 2] * w; c += d.Y[o + 3] * w; ws += w; }
    if (!ws) return [0, 0, 0, 0];
    return act([vx / ws * LIM.vmax, vy / ws * LIM.vmax, vz / ws * LIM.vmax, c / ws > 0.5 ? 1 : 0]);
  };
}

// learner 2: a small neural network (8 -> 48 -> 48 -> 4), trained here with Adam
function makeNet(seed = 1) {
  const r = rng(seed + 11); const H = 48, sizes = [[NF, H], [H, H], [H, 4]];
  const L = sizes.map(([a, b]) => ({ a, b, w: Float64Array.from({ length: a * b }, () => (r() * 2 - 1) * Math.sqrt(6 / (a + b))), bs: new Float64Array(b) }));
  L.forEach(l => { l.mw = new Float64Array(l.w.length); l.vw = new Float64Array(l.w.length); l.mb = new Float64Array(l.b); l.vb = new Float64Array(l.b); l.gw = new Float64Array(l.w.length); l.gb = new Float64Array(l.b); });
  return { L, t: 0 };
}
function fwd(net, x, acts) {
  let h = x; acts[0] = x;
  net.L.forEach((l, li) => { const o = new Float64Array(l.b);
    for (let j = 0; j < l.b; j++) { let s = l.bs[j]; for (let i = 0; i < l.a; i++) s += h[i] * l.w[i * l.b + j]; o[j] = li < net.L.length - 1 ? Math.tanh(s) : s; }
    h = o; acts[li + 1] = o; });
  return h;
}
function netAct(net) { const acts = [], f = new Float64Array(NF);
  return s => { const o = fwd(net, feat(s, f), acts); const t = v => Math.max(-1, Math.min(1, v));
    return act([t(o[0]) * LIM.vmax, t(o[1]) * LIM.vmax, t(o[2]) * LIM.vmax, o[3] > 0 ? 1 : 0]); }; }
// one epoch over the data in mini batches; returns the mean loss
function trainEpoch(net, d, rnd, lr = 0.003, bsz = 64) {
  const idx = Array.from({ length: d.n }, (_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  let tot = 0; const acts = [];
  for (let b0 = 0; b0 < d.n; b0 += bsz) {
    net.L.forEach(l => { l.gw.fill(0); l.gb.fill(0); }); const B = Math.min(bsz, d.n - b0);
    for (let q = 0; q < B; q++) { const i = idx[b0 + q]; const x = d.X.subarray(i * NF, i * NF + NF); const o = fwd(net, x, acts);
      const y = d.Y.subarray(i * 4, i * 4 + 4); let g = new Float64Array(4);
      for (let j = 0; j < 3; j++) { const e = o[j] - y[j]; tot += e * e; g[j] = 2 * e / B; }
      const p = 1 / (1 + Math.exp(-o[3])); tot += -(y[3] * Math.log(p + 1e-9) + (1 - y[3]) * Math.log(1 - p + 1e-9)); g[3] = (p - y[3]) / B;
      for (let li = net.L.length - 1; li >= 0; li--) { const l = net.L[li], hin = acts[li]; const gin = new Float64Array(l.a);
        for (let j = 0; j < l.b; j++) { const gj = g[j]; l.gb[j] += gj; for (let i2 = 0; i2 < l.a; i2++) { l.gw[i2 * l.b + j] += hin[i2] * gj; gin[i2] += l.w[i2 * l.b + j] * gj; } }
        if (li > 0) for (let i2 = 0; i2 < l.a; i2++) gin[i2] *= 1 - hin[i2] * hin[i2];
        g = gin; } }
    net.t++; const b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, net.t), c2 = 1 - Math.pow(b2, net.t);
    net.L.forEach(l => { for (const [w, gw, m, v] of [[l.w, l.gw, l.mw, l.vw], [l.bs, l.gb, l.mb, l.vb]]) for (let i = 0; i < w.length; i++) { m[i] = b1 * m[i] + (1 - b1) * gw[i]; v[i] = b2 * v[i] + (1 - b2) * gw[i] * gw[i]; w[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8); } });
  }
  return tot / d.n;
}

// ---------------------------------------------------------------- the test: fresh tasks it has never seen
const TEST_SEEDS = Array.from({ length: 20 }, (_, i) => 70001 + i * 37);
function trial(policy, seed, maxSteps = 900) {
  const s = makeSim(task(seed)); const path = [];
  while (!s.done && s.n < maxSteps) { step(s, policy(s)); if (s.n % 5 === 0) path.push([s.p.x, s.p.z, s.cube.x, s.cube.z, s.held ? 1 : 0]); }
  return { seed, sk: { ...s.sk, place: s.sk.place || s.done }, done: s.done, t: s.t, path, pad: s.pad, start: task(seed).cube };
}

// weights travel between the training worker and the page as plain arrays
function netWeights(net) { return net.L.map(l => ({ a: l.a, b: l.b, w: Array.from(l.w), bs: Array.from(l.bs) })); }
function netFrom(W) { return { L: W.map(l => ({ a: l.a, b: l.b, w: Float64Array.from(l.w), bs: Float64Array.from(l.bs) })), t: 0 }; }

// the network's inside, for drawing: both hidden layers and the four outputs for the state s
function netForward(net, s) { const acts = []; const f = feat(s, new Float64Array(NF)); const out = fwd(net, f, acts); return { inp: f, h1: acts[1], h2: acts[2], out }; }
const NET_PARAMS = NF * 48 + 48 + 48 * 48 + 48 + 48 * 4 + 4;

module.exports = { rng, task, makeSim, act, step, ik, replay, check, expert, scriptedRun, feat, dataset, memoryPolicy, makeNet, netAct, trainEpoch, trial, netWeights, netFrom, netForward, DT, ARM, LIM, HALF, SKILLS, q3, NF, LOOK, TEST_SEEDS, NET_PARAMS, PAD_R };
