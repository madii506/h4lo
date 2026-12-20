// H4LO teaching sim: steer the arm, save runs, replay-check them, train a network on them, test it on unseen tasks.
import * as THREE from 'three';
import { RoomEnvironment } from './three/RoomEnvironment.js';
import * as C from './core.js';
import { materials, makeArm, makeCube, makePad } from './robot3d.js';

const $ = s => document.querySelector(s);
const H4 = window.H4 || { haloSVG() { }, store: { get: (k, d) => d, set() { } } };
const TOUCH = document.documentElement.classList.contains('touch');
const wrap = $('#simWrap');

// ------------------------------------------------------------------ scene
const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 760 ? 1.5 : 1.75));
R.toneMapping = THREE.ACESFilmicToneMapping; R.outputColorSpace = THREE.SRGBColorSpace; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
wrap.appendChild(R.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0b0c);
const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
// a dark work mat with a fine grid
const gc = document.createElement('canvas'); gc.width = gc.height = 512; { const g = gc.getContext('2d'); g.fillStyle = '#19191c'; g.fillRect(0, 0, 512, 512); g.strokeStyle = 'rgba(238,235,228,.075)'; g.lineWidth = 1.5; for (let i = 0; i <= 512; i += 51.2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } }
const gt = new THREE.CanvasTexture(gc); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(8, 8); gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 8;
const mat = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.9 })); mat.rotation.x = -Math.PI / 2; mat.receiveShadow = true; scene.add(mat);
// where the arm can reach
const reach = new THREE.Mesh(new THREE.RingGeometry(C.LIM.rmin, C.LIM.rmax, 64, 1, Math.PI / 2 - C.LIM.az, C.LIM.az * 2), new THREE.MeshBasicMaterial({ color: 0xeeebe4, transparent: true, opacity: 0.035, side: THREE.DoubleSide }));
reach.rotation.x = -Math.PI / 2; reach.rotation.z = Math.PI; reach.position.y = 0.001; scene.add(reach);
const M = materials(); const arm = makeArm(M); scene.add(arm.root);
const cube = makeCube(M); scene.add(cube); const pad = makePad(); scene.add(pad);
// a marker under the gripper: white while free, orange when the block is between the fingers
const mk = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.04, 40), new THREE.MeshBasicMaterial({ color: 0xeeebe4, transparent: true, opacity: 0.8 })); mk.rotation.x = -Math.PI / 2; mk.position.y = 0.003; scene.add(mk);
const lineG = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]); const vline = new THREE.Line(lineG, new THREE.LineDashedMaterial({ color: 0xeeebe4, dashSize: 0.02, gapSize: 0.015, transparent: true, opacity: 0.45 })); scene.add(vline);
scene.add(new THREE.HemisphereLight(0xb4bfd0, 0x141416, 0.65));
const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(1.8, 4, 3.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 10 }); key.shadow.bias = -0.0005; scene.add(key);
const rimL = new THREE.DirectionalLight(0xbfcaff, 0.6); rimL.position.set(-2.5, 2, -2); scene.add(rimL);
const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 30); const camT = new THREE.Vector3(0, 0.1, 0.56);
function resize() { const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h;
  if (w / h < 0.85) { cam.fov = 50; cam.position.set(0.3, 2.9, 2.15); camT.set(0, 0.0, 0.6); } else { cam.fov = 38; cam.position.set(0.9, 2.15, 2.45); camT.set(0.02, 0.05, 0.56); }
  cam.lookAt(camT); cam.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(wrap); resize();

// ------------------------------------------------------------------ runs on this device
const KEY = 'h4lo:runs';
let RUNS = H4.store.get(KEY, []).filter(r => r && Array.isArray(r.acts));
let CHECK = new Map();
function checkAll() { RUNS.forEach(r => { if (!CHECK.has(r.at)) CHECK.set(r.at, C.check(r)); }); }
function saveRuns() { while (RUNS.length > 40) { CHECK.delete(RUNS[0].at); RUNS.shift(); } H4.store.set(KEY, RUNS); dispatchEvent(new Event('h4lo:mine')); }
const okRuns = () => RUNS.filter(r => CHECK.get(r.at) && CHECK.get(r.at).ok);

// ------------------------------------------------------------------ the episode being taught
let mode = 'teach', seed = 0, sim, acts = [], started = false, hT = 0.42, dragging = false, tgt = null, cmd = 0, keys = {}, tilt = null, tiltOn = false, wheelH = 0;
let watchPol = null, replayRun = null, replayI = 0, doneT = 0, lastA = [0, 0, 0, 0];
function newSeed() { let s; do { s = 1 + Math.floor(Math.random() * 999999); } while (C.TEST_SEEDS.includes(s)); return s; }
function start(s) { seed = s; sim = C.makeSim(C.task(seed)); acts = []; started = false; hT = sim.p.y; cmd = 0; tgt = null; doneT = 0; pad.position.set(sim.pad.x, 0, sim.pad.z); $('#simTask').textContent = '#' + String(seed).padStart(6, '0'); ui(true); }
function teach(s) { mode = 'teach'; watchPol = null; replayRun = null; start(s || newSeed()); msg(TOUCH ? 'Drag to move the gripper' : 'Drag on the floor to move the gripper'); }

const chipsEl = $('#simSkills'); chipsEl.innerHTML = C.SKILLS.map(s => `<span class="chip" data-k="${s.k}"><i></i>${s.name}</span>`).join('');
let lastMsg = '';
function msg(t, good) { if (t === lastMsg) return; lastMsg = t; const m = $('#simMsg'); m.textContent = t; m.classList.toggle('good', !!good); }
function ui(force) {
  C.SKILLS.forEach(s => { const el = chipsEl.querySelector(`[data-k="${s.k}"]`); el.classList.toggle('on', !!sim.sk[s.k]); });
  $('#simTime').textContent = sim.t.toFixed(1) + 's'; $('#simHeld').textContent = sim.held ? 'held' : (sim.sk.place ? 'in the ring' : 'on the floor'); $('#simRuns').textContent = RUNS.length;
  $('#btnGrip').classList.toggle('on', !!cmd);
}
function hint() {
  if (mode !== 'teach' || !started || sim.done) return;
  const near = Math.hypot(sim.p.x - sim.cube.x, sim.p.z - sim.cube.z) < 0.045, low = Math.abs(sim.p.y - sim.cube.y) < 0.04;
  const G = TOUCH ? 'Grip' : 'Space';
  if (!sim.held && !sim.sk.place) { if (near && low && !cmd) msg(`Close the gripper: ${G}`); else if (near && !low) msg(TOUCH ? 'Lower it with ▼' : 'Lower it: wheel or Q'); else if (!near) msg('Move over the white block'); }
  else if (sim.held) { const onPad = Math.hypot(sim.cube.x - sim.pad.x, sim.cube.z - sim.pad.z) < C.PAD_R; if (!onPad) msg('Carry it over the orange ring'); else if (sim.cube.y > C.HALF + 0.03) msg(TOUCH ? 'Lower it with ▼' : 'Lower it: wheel or Q'); else msg(`Let go: ${G}`); }
  else if (sim.sk.place) msg(TOUCH ? 'Raise the gripper with ▲' : 'Raise the gripper: wheel or E');
}

// ------------------------------------------------------------------ input
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorP = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
function floorAt(e) { const r = R.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); return ray.ray.intersectPlane(floorP, hit) ? { x: hit.x, z: hit.z } : null; }
function engage() { if (mode !== 'teach') teach(seed && mode === 'teach' ? seed : newSeed()); started = true; }
wrap.addEventListener('pointerdown', e => { if (mode !== 'teach') { teach(); } engage(); dragging = true; wrap.classList.add('drag'); wrap.setPointerCapture(e.pointerId); tgt = floorAt(e); });
wrap.addEventListener('pointermove', e => { if (dragging) tgt = floorAt(e) || tgt; });
const up = e => { dragging = false; tgt = null; wrap.classList.remove('drag'); }; wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
wrap.addEventListener('wheel', e => { if (mode !== 'teach') return; e.preventDefault(); engage(); hT = Math.max(C.LIM.ymin, Math.min(C.LIM.ymax, hT - e.deltaY * 0.0009)); }, { passive: false });
let simVisible = false; new IntersectionObserver(es => { simVisible = es[0].intersectionRatio > 0.45; }, { threshold: [0, 0.45, 0.8] }).observe($('#sim'));
addEventListener('keydown', e => { if (!simVisible || e.target.closest('input,textarea')) return; const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e', 'r'].includes(k)) { e.preventDefault(); if (mode !== 'teach') teach(); }
  if (k === ' ' && !e.repeat) { engage(); cmd = 1 - cmd; } else if (k === 'r') teach(seed); else { if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e'].includes(k)) engage(); keys[k] = true; } });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
const hold = (el, dir) => { let on = false; const s = e => { e.preventDefault(); if (mode !== 'teach') teach(); engage(); on = true; keys[dir] = true; el.classList.add('on'); }; const x = () => { on = false; keys[dir] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', s); el.addEventListener('pointerup', x); el.addEventListener('pointerleave', x); el.addEventListener('pointercancel', x); };
hold($('#btnUp'), 'e'); hold($('#btnDown'), 'q');
$('#btnGrip').addEventListener('click', () => { if (mode !== 'teach') teach(); engage(); cmd = 1 - cmd; ui(); });
$('#btnReset').addEventListener('click', () => teach(seed));
$('#btnNew').addEventListener('click', () => teach());
$('#btnTilt').addEventListener('click', async () => {
  if (tiltOn) { tiltOn = false; tilt = null; $('#btnTilt').classList.remove('on'); msg('Tilt off'); return; }
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { const p = await DeviceOrientationEvent.requestPermission(); if (p !== 'granted') { msg('Tilt needs motion access'); return; } } } catch (e) { msg('Tilt needs motion access'); return; }
  tiltOn = true; tilt = null; $('#btnTilt').classList.add('on'); msg('Tilt the phone to steer'); if (mode !== 'teach') teach();
});
addEventListener('deviceorientation', e => { if (!tiltOn || e.beta == null) return; if (!tilt) tilt = { b0: e.beta, g0: e.gamma, b: 0, g: 0 }; tilt.b = e.beta - tilt.b0; tilt.g = e.gamma - tilt.g0; });

// screen directions on the floor, from the camera
function camAxes() { const f = new THREE.Vector3().subVectors(camT, cam.position); f.y = 0; f.normalize(); return { f, r: new THREE.Vector3(-f.z, 0, f.x) }; }
function humanAction() {
  let vx = 0, vz = 0; const P = sim.p;
  if (tgt) { vx = (tgt.x - P.x) * 7; vz = (tgt.z - P.z) * 7; }
  const { f, r } = camAxes(); let kf = 0, kr = 0;
  if (keys.w || keys.arrowup) kf += 1; if (keys.s || keys.arrowdown) kf -= 1; if (keys.d || keys.arrowright) kr += 1; if (keys.a || keys.arrowleft) kr -= 1;
  if (tiltOn && tilt) { kr += Math.max(-1, Math.min(1, tilt.g / 22)); kf += Math.max(-1, Math.min(1, -tilt.b / 22)); }
  if (kf || kr) { vx += (f.x * kf + r.x * kr) * 0.6; vz += (f.z * kf + r.z * kr) * 0.6; started = true; }
  if (keys.e) hT = Math.min(C.LIM.ymax, hT + 0.5 * C.DT); if (keys.q) hT = Math.max(C.LIM.ymin, hT - 0.5 * C.DT);
  const vy = Math.max(-0.6, Math.min(0.6, (hT - P.y) * 8));
  return C.act([vx, vy, vz, cmd]);
}

// ------------------------------------------------------------------ the loop
let acc = 0, last = performance.now(), viewOn = false;
new IntersectionObserver(es => { viewOn = es[0].isIntersecting; last = performance.now(); }).observe(wrap);
function finishRun() {
  const run = { seed, acts, done: true, end: [sim.cube.x, sim.cube.z], who: 'you', at: Date.now() };
  RUNS.push(run); const ck = C.check(run); CHECK.set(run.at, ck); saveRuns(); renderRuns();
  msg(ck.ok ? `Saved and checked. Run ${RUNS.length}` : 'Saved, but the replay check failed', ck.ok);
}
function frameStep() {
  if (mode === 'teach') {
    if (!started || sim.done) return;
    const a = humanAction(); acts.push(a); lastA = a; C.step(sim, a);
    if (sim.done) { finishRun(); doneT = performance.now(); }
    else if (sim.t > 90) { msg('That took too long. Here is a fresh task'); teach(); }
  } else if (mode === 'replay') {
    if (replayI < replayRun.acts.length && !sim.done) { lastA = replayRun.acts[replayI]; C.step(sim, replayRun.acts[replayI++]); if (sim.done) { msg('Replay finished: same result as the recording', true); doneT = performance.now(); } }
  } else if (mode === 'watch') {
    if (!sim.done && sim.n < 900) { lastA = watchPol(sim); C.step(sim, lastA); if (sim.done) { msg('It did it on its own', true); doneT = performance.now(); } else if (sim.n >= 900) { msg('It ran out of time on this one'); doneT = performance.now(); } }
  }
}
function loop(now) {
  requestAnimationFrame(loop); if (!viewOn) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt; let n = 0;
  while (acc >= C.DT && n < 6) { acc -= C.DT; n++; frameStep(); }
  if (doneT && now - doneT > 1500) { doneT = 0; if (mode === 'teach') teach(); else if (mode === 'watch') watch(); else teach(); }
  arm.pose(sim.p, sim.g, sim.held);
  cube.position.set(sim.cube.x, sim.cube.y, sim.cube.z); cube.rotation.y = sim.held ? arm.yawG.rotation.y : cube.rotation.y;
  const near = !sim.held && Math.hypot(sim.p.x - sim.cube.x, sim.p.z - sim.cube.z) < 0.045;
  mk.position.set(sim.p.x, 0.003, sim.p.z); mk.material.color.set(near ? 0xff5a1f : 0xeeebe4);
  const pts = lineG.attributes.position.array; pts[0] = sim.p.x; pts[1] = sim.p.y; pts[2] = sim.p.z; pts[3] = sim.p.x; pts[4] = 0.004; pts[5] = sim.p.z; lineG.attributes.position.needsUpdate = true; vline.computeLineDistances();
  ui(); hint(); R.render(scene, cam); dash(now);
}
teach(); requestAnimationFrame(loop);

// ------------------------------------------------------------------ 02: your runs, replayed and checked
function trace(cv, data, o = {}) {
  const d = Math.min(devicePixelRatio, 2), w = cv.clientWidth || 220, h = cv.clientHeight || 165; cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.scale(d, d);
  const sx = x => w / 2 + x / 1.05 * (w / 2) * 0.92, sy = z => h - 10 - z / 1.05 * (h - 20);
  g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(238,235,228,.07)'; g.lineWidth = 1; g.beginPath(); g.arc(sx(0), sy(0), (w / 2) * 0.92 * (C.LIM.rmax / 1.05), Math.PI, 2 * Math.PI); g.stroke();
  g.strokeStyle = '#FF5A1F'; g.lineWidth = 1.5; g.beginPath(); g.arc(sx(data.pad.x), sy(data.pad.z), C.PAD_R / 1.05 * (w / 2) * 0.92, 0, 6.283); g.stroke();
  const cs = 0.09 / 1.05 * (w / 2) * 0.92; g.strokeStyle = 'rgba(238,235,228,.55)'; g.strokeRect(sx(data.start.x) - cs / 2, sy(data.start.z) - cs / 2, cs, cs);
  const p = data.path; if (p && p.length > 1) { for (let i = 1; i < p.length; i++) { g.strokeStyle = p[i][o.heldIdx] ? '#FF5A1F' : 'rgba(238,235,228,.75)'; g.lineWidth = o.lw || 1.4; g.beginPath(); g.moveTo(sx(p[i - 1][0]), sy(p[i - 1][1])); g.lineTo(sx(p[i][0]), sy(p[i][1])); g.stroke(); }
    const L = p[p.length - 1]; g.fillStyle = '#EEEBE4'; g.fillRect(sx(L[o.cubeIdx]) - cs / 2, sy(L[o.cubeIdx + 1]) - cs / 2, cs, cs); }
}
function renderRuns() {
  checkAll(); const grid = $('#runsGrid'); const ok = okRuns().length;
  $('#runsStat').textContent = `${RUNS.length} saved · ${ok} checked`; $('#runsEmpty').hidden = RUNS.length > 0; $('#simRuns').textContent = RUNS.length;
  grid.innerHTML = RUNS.map((r, i) => ({ r, i })).reverse().map(({ r, i }) => { const c = CHECK.get(r.at); const why = !c.done ? 'did not finish' : !c.same ? 'replay differs' : !c.capped ? 'too fast' : !c.length ? 'bad length' : '';
    return `<article class="run${r.who === 'script' ? ' script' : ''}" data-at="${r.at}"><canvas></canvas><div class="rm"><div class="rt"><b>Run ${i + 1}</b><span>${c.dur.toFixed(1)}s · ${c.steps} steps</span></div>
      <div class="rt"><span class="verdict ${c.ok ? 'ok' : 'no'}">${c.ok ? 'Checked' : 'Rejected: ' + why}</span><span class="acts">${c.ok && r.who !== 'script' && r.acts.length <= 1800 ? '<button data-act="sell" class="sell">Sell</button>' : ''}<button data-act="replay">Replay</button><button data-act="del">Delete</button></span></div></div></article>`; }).join('');
  [...grid.querySelectorAll('.run')].forEach(el => { const r = RUNS.find(x => String(x.at) === el.dataset.at); const c = CHECK.get(r.at); const t = C.task(r.seed);
    trace(el.querySelector('canvas'), { pad: t.pad, start: t.cube, path: c.path }, { heldIdx: 5, cubeIdx: 3 }); });
  $('#trainMsg').textContent = ok >= 3 ? `${ok} checked runs ready${RUNS.some(r => r.who === 'script') ? ', scripted ones included' : ''}.` : `Needs 3 checked runs (${ok} so far). Scripted runs come from a coded teacher and are marked as scripted.`;
}
$('#runsGrid').addEventListener('click', e => { const card = e.target.closest('.run'); const b = e.target.closest('button'); if (card && !b) { inspect(RUNS.find(x => String(x.at) === card.dataset.at)); return; } if (!b) return; const at = b.closest('.run').dataset.at; const r = RUNS.find(x => String(x.at) === at);
  if (b.dataset.act === 'sell') { dispatchEvent(new CustomEvent('h4lo:sell', { detail: { seed: r.seed, acts: r.acts, who: r.who, at: r.at } })); return; }
  if (b.dataset.act === 'del') { RUNS = RUNS.filter(x => x !== r); CHECK.delete(r.at); saveRuns(); renderRuns(); }
  else { mode = 'replay'; replayRun = r; replayI = 0; start(r.seed); msg('Replaying your commands, step by step'); $('#teach').scrollIntoView({ behavior: 'smooth' }); } });
renderRuns();

// ------------------------------------------------------------------ 03 + 04: train, then test on unseen tasks
const lossCv = $('#lossChart'); let LOSS = [];
function drawLoss(ep) {
  const d = Math.min(devicePixelRatio, 2), w = lossCv.clientWidth, h = lossCv.clientHeight; lossCv.width = w * d; lossCv.height = h * d; const g = lossCv.getContext('2d'); g.scale(d, d);
  g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(238,235,228,.07)'; g.lineWidth = 1; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(0, h * i / 5); g.lineTo(w, h * i / 5); g.stroke(); }
  if (!LOSS.length) { g.fillStyle = '#5E5C57'; g.font = '12px Mono, monospace'; g.textAlign = 'center'; g.fillText('The curve draws here while it trains', w / 2, h / 2); return; }
  const mx = Math.max(...LOSS) * 1.05, mn = Math.min(...LOSS) * 0.9, N = Math.max(ep || LOSS.length, 2);
  const X = i => 16 + (w - 32) * i / (N - 1), Y = v => 16 + (h - 40) * (1 - (Math.log(v) - Math.log(mn)) / (Math.log(mx) - Math.log(mn) || 1));
  g.strokeStyle = '#FF5A1F'; g.lineWidth = 2; g.beginPath(); LOSS.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke();
  const L = LOSS[LOSS.length - 1]; g.fillStyle = '#FF5A1F'; g.beginPath(); g.arc(X(LOSS.length - 1), Y(L), 3.5, 0, 6.283); g.fill();
  g.fillStyle = '#8E8B84'; g.font = '11px Mono, monospace'; g.textAlign = 'left'; g.fillText(`pass ${LOSS.length} / ${N}`, 16, h - 10); g.textAlign = 'right'; g.fillText(`error ${L.toFixed(4)}`, w - 16, h - 10);
}
drawLoss();
const grid = $('#trialsGrid'); grid.innerHTML = C.TEST_SEEDS.map((s, i) => `<div class="trial" data-i="${i}"><canvas></canvas><b>${String(i + 1).padStart(2, '0')}</b><em></em></div>`).join('');
const bars = $('#skillBars'); bars.innerHTML = C.SKILLS.map(s => `<div class="sbar" data-k="${s.k}"><span>${s.name}</span><i></i><em>—</em></div>`).join('');
function blankTrials() { [...grid.children].forEach((el, i) => { el.className = 'trial'; el.querySelector('em').textContent = ''; const t = C.task(C.TEST_SEEDS[i]); trace(el.querySelector('canvas'), { pad: t.pad, start: t.cube, path: null }, { lw: 1.1 }); }); }
blankTrials();
function showScores(res) {
  let lit = 0; C.SKILLS.forEach(s => { const n = res.filter(r => r.sk[s.k]).length, p = Math.round(n / C.TEST_SEEDS.length * 100), el = bars.querySelector(`[data-k="${s.k}"]`);
    el.querySelector('i').style.setProperty('--p', p + '%'); el.querySelector('em').textContent = p + '%'; const on = n >= 16; el.classList.toggle('lit', on); if (on) lit++; });
  // a piece lights only when every piece before it is lit, the way a skill builds on the one before
  let k = 0; for (const s of C.SKILLS) { if (res.filter(r => r.sk[s.k]).length >= 16) k++; else break; }
  H4.haloSVG($('#myHalo'), k, { rx: 50, ry: 16, sw: 8 }); $('#haloTxt').textContent = `Your robot's halo: ${k} of 5 lit`;
  H4.store.set('h4lo:halo', k); dispatchEvent(new Event('h4lo:mine')); return k;
}
H4.haloSVG($('#myHalo'), 0, { rx: 50, ry: 16, sw: 8 });
let NET = H4.store.get('h4lo:net', null), busy = false;
if (NET) { watchPol = null; $('#btnWatch').disabled = false; const last = H4.store.get('h4lo:test', null); if (last) { showScores(last.res); last.res.forEach((r, i) => paintTrial(i, r)); $('#testMsg').textContent = `Last test: ${last.res.filter(r => r.done).length} of 20 finished. Train again after more runs.`; } }
function paintTrial(i, r) { const el = grid.children[i]; el.className = 'trial ' + (r.done ? 'ok' : 'no'); el.querySelector('em').textContent = r.done ? r.t.toFixed(1) + 's' : '✕'; trace(el.querySelector('canvas'), { pad: r.pad, start: r.start, path: r.path }, { heldIdx: 4, cubeIdx: 2, lw: 1.2 }); }

$('#btnScript').addEventListener('click', () => { for (let i = 0; i < 5; i++) { const r = C.scriptedRun(newSeed()); r.at = Date.now() + i; RUNS.push(r); CHECK.set(r.at, C.check(r)); } saveRuns(); renderRuns(); });
$('#btnTrain').addEventListener('click', () => {
  if (busy) return; const runs = okRuns(); if (runs.length < 3) { $('#trainMsg').textContent = `Needs 3 checked runs (${runs.length} so far). Finish runs above, or add scripted runs.`; $('#teach').scrollIntoView({ behavior: 'smooth' }); return; }
  busy = true; LOSS = []; drawLoss(); blankTrials(); $('.trainbox').classList.add('busy'); $('#btnTrain').disabled = true; $('#btnWatch').disabled = true;
  $('#trainMsg').textContent = 'Training on this device…'; $('#testMsg').textContent = 'Waiting for training to finish…';
  const res = []; const sd = 1 + Math.floor(Math.random() * 1e6);
  const onMsg = m => {
    if (m.type === 'data') { $('#tr-runs').textContent = m.runs; $('#tr-n').textContent = m.n.toLocaleString('en-US'); $('#tr-ep').textContent = '0 / ' + m.ep; }
    else if (m.type === 'epoch') { LOSS.push(m.loss); drawLoss(m.ep); $('#tr-ep').textContent = `${m.i + 1} / ${m.ep}`; $('#tr-loss').textContent = m.loss.toFixed(4); if (m.i + 1 === m.ep) { $('#trainMsg').textContent = `Trained in ${(m.ms / 1000).toFixed(1)}s. Now testing on 20 tasks it has never seen…`; $('#testMsg').textContent = 'Testing…'; $('.trainbox').classList.remove('busy'); } }
    else if (m.type === 'trial') { res[m.i] = m.r; paintTrial(m.i, m.r); if (m.i + 1 < 20) grid.children[m.i + 1].classList.add('run'); }
    else if (m.type === 'done') { NET = m.weights; H4.store.set('h4lo:net', NET); H4.store.set('h4lo:test', { res, at: Date.now() }); const k = showScores(res); const fin = res.filter(r => r.done).length;
      $('#testMsg').textContent = `${fin} of 20 finished on its own. ${k ? `${k} piece${k > 1 ? 's' : ''} of its halo lit.` : 'Teach more runs to light the first piece.'}`; $('#trainMsg').textContent = 'Done. Teach more runs and train again to see it improve.';
      $('#btnTrain').disabled = false; $('#btnWatch').disabled = false; busy = false; }
    else if (m.type === 'error') { $('#trainMsg').textContent = 'Training stopped: ' + m.msg; $('#btnTrain').disabled = false; busy = false; $('.trainbox').classList.remove('busy'); }
  };
  let wk = null; try { wk = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch (e) { wk = null; }
  if (wk) { wk.onmessage = e => { onMsg(e.data); if (e.data.type === 'done' || e.data.type === 'error') wk.terminate(); }; wk.onerror = () => { wk.terminate(); mainThread(runs, sd, onMsg); }; wk.postMessage({ runs, seed: sd }); }
  else mainThread(runs, sd, onMsg);
});
// fallback for browsers without module workers: same steps, in small slices
async function mainThread(runs, sd, onMsg) {
  const steps = runs.reduce((a, r) => a + r.acts.length, 0), rot = runs.length <= 5 ? 6 : runs.length <= 10 ? 4 : 2, every = Math.max(1, Math.ceil(steps * (1 + rot) / 6500));
  const d = C.dataset(runs, every, rot, sd), ep = Math.round(Math.min(60, Math.max(20, 260000 / Math.max(1, d.n)))); onMsg({ type: 'data', n: d.n, ep, runs: runs.length });
  const net = C.makeNet(sd), rnd = C.rng(sd + 5), t0 = Date.now();
  for (let i = 0; i < ep; i++) { const loss = C.trainEpoch(net, d, rnd, i > ep * 0.7 ? 0.001 : 0.003); onMsg({ type: 'epoch', i, ep, loss, ms: Date.now() - t0 }); await new Promise(r => setTimeout(r, 0)); }
  const pol = C.netAct(net); for (let i = 0; i < C.TEST_SEEDS.length; i++) { onMsg({ type: 'trial', i, r: C.trial(pol, C.TEST_SEEDS[i]) }); await new Promise(r => setTimeout(r, 0)); }
  onMsg({ type: 'done', weights: C.netWeights(net) });
}
function watch() { if (!NET) return; mode = 'watch'; watchPol = C.netAct(C.netFrom(NET)); start(newSeed()); msg('The network is driving, on a task it has never seen'); }
$('#btnWatch').addEventListener('click', () => { watch(); $('#teach').scrollIntoView({ behavior: 'smooth' }); });
addEventListener('resize', () => { drawLoss(); });


// ------------------------------------------------------------------ live dashboard under the sim: what it sees, what you send, your totals
const FL = ['Block, across', 'Block, height', 'Block, depth', 'Ring, across', 'Ring, depth', 'Gripper height', 'Gripper closed', 'Holding', 'Block distance', 'Ring distance'];
const featsEl = $('#feats'), cmdsEl = $('#cmds'), cmdCv = $('#cmdTrace');
if (featsEl) featsEl.innerHTML = FL.map((l, i) => `<div class="fr"><span>${l}</span><i data-signed="${i < 5 ? 1 : 0}"><b></b></i><em>0.00</em></div>`).join('');
if (cmdsEl) cmdsEl.innerHTML = ['Move across', 'Move up', 'Move depth', 'Grip'].map((l, i) => `<div class="fr"><span>${l}</span><i data-signed="${i < 3 ? 1 : 0}"><b></b></i><em>0.00</em></div>`).join('');
const HIST = []; let dashT = 0; const fbuf = new Float64Array(C.NF);
function setBar(row, v, signed) { const b = row.querySelector('b'); const k = Math.max(-1, Math.min(1, v)); if (signed) { b.style.left = (k < 0 ? 50 + k * 50 : 50) + '%'; b.style.width = Math.abs(k) * 50 + '%'; } else { b.style.left = '0%'; b.style.width = Math.max(0, k) * 100 + '%'; } row.querySelector('em').textContent = v.toFixed(2); }
function dash(now) {
  HIST.push([lastA[0], lastA[1], lastA[2], lastA[3]]); if (HIST.length > 240) HIST.shift();
  if (now - dashT < 66) return; dashT = now;
  if (featsEl) { C.feat(sim, fbuf); [...featsEl.children].forEach((r, i) => setBar(r, i < 6 || i > 7 ? fbuf[i] / (i > 7 ? 3 : 1.5) : fbuf[i], i < 5)); [...featsEl.children].forEach((r, i) => r.querySelector('em').textContent = fbuf[i].toFixed(2)); }
  if (cmdsEl) [...cmdsEl.children].forEach((r, i) => setBar(r, i < 3 ? lastA[i] / C.LIM.vmax : lastA[3], i < 3));
  if (cmdCv) { const d = Math.min(devicePixelRatio, 2), w = cmdCv.clientWidth, h = cmdCv.clientHeight; if (cmdCv.width !== w * d) { cmdCv.width = w * d; cmdCv.height = h * d; } const g = cmdCv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(238,235,228,.08)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    const o0 = 240 - HIST.length; HIST.forEach((a, i) => { if (a[3]) { g.fillStyle = 'rgba(255,90,31,.12)'; g.fillRect((i + o0) / 240 * w, 0, w / 240 + 0.5, h); } });
    [['rgba(238,235,228,.85)', 0], ['#FF5A1F', 1], ['rgba(238,235,228,.4)', 2]].forEach(([c, k]) => { g.strokeStyle = c; g.lineWidth = 1.4; g.beginPath(); HIST.forEach((a, i) => { const x = (i + o0) / 240 * w, y = h / 2 - a[k] / C.LIM.vmax * (h / 2 - 4); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }); }
  mystats();
}
function mystats() { const el = $('#myStats'); if (!el) return; const ok = okRuns(), mine = RUNS.filter(r => r.who !== 'script'); const durs = ok.map(r => CHECK.get(r.at).dur);
  const tot = RUNS.reduce((a, r) => a + r.acts.length, 0); const rows = [['Runs saved', RUNS.length], ['Checked', ok.length], ['Yours / scripted', `${mine.length} / ${RUNS.length - mine.length}`], ['Fastest checked', durs.length ? Math.min(...durs).toFixed(1) + 's' : '—'], ['Time teaching', (tot / 60).toFixed(1) + 's'], ['Commands sent', tot.toLocaleString('en-US')], ['This attempt', started ? sim.n.toLocaleString('en-US') + ' commands' : '—'], ['Mode', mode === 'teach' ? 'you steer' : mode === 'watch' ? 'network drives' : 'replay']];
  el.innerHTML = rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); }

// ------------------------------------------------------------------ the run inspector and the download
let INS = null;
function inspect(r) { if (!r) return; INS = r; const c = CHECK.get(r.at) || C.check(r); const box = $('#inspect'); box.hidden = false; const i = RUNS.indexOf(r);
  $('#inTitle').textContent = `Run ${i + 1} · task #${String(r.seed).padStart(6, '0')} · ${r.who === 'script' ? 'scripted' : 'yours'}`;
  let vmax = 0, flips = 0, dist = 0; r.acts.forEach((a, k) => { vmax = Math.max(vmax, Math.hypot(a[0], a[1], a[2])); if (k && a[3] !== r.acts[k - 1][3]) flips++; dist += Math.hypot(a[0], a[1], a[2]) * C.DT; });
  const st = [['Verdict', c.ok ? 'checked' : 'rejected'], ['Length', c.dur.toFixed(2) + ' s'], ['Commands', c.steps.toLocaleString('en-US')], ['Top speed used', (vmax / C.LIM.vmax * 100).toFixed(0) + '%'], ['Grip changes', flips], ['Gripper travel', dist.toFixed(2) + ' units'], ['Skills', C.SKILLS.filter(s => c.sk[s.k] || (s.k === 'place' && c.done)).map(s => s.name).join(', ') || '—'], ['Replay match', c.same ? 'exact' : 'differs']];
  $('#inStats').innerHTML = st.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  $('#inJson').textContent = JSON.stringify({ seed: r.seed, fps: 60, steps: r.acts.length, done: r.done, end: r.end.map(v => +v.toFixed(4)), fields: ['vx', 'vy', 'vz', 'grip'], first: r.acts.slice(0, 5), last: r.acts.slice(-2) }, null, 1).replace(/\n\s+(-?[\d.]+),?\n\s+/g, ' $1, ');
  const cv = $('#inChart'), d = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight; cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const n = r.acts.length, X = k => 10 + (w - 20) * k / Math.max(1, n - 1), Y = v => h / 2 - v / C.LIM.vmax * (h / 2 - 12);
  r.acts.forEach((a, k) => { if (a[3]) { g.fillStyle = 'rgba(255,90,31,.10)'; g.fillRect(X(k), 0, (w - 20) / n + 0.6, h); } });
  g.strokeStyle = 'rgba(238,235,228,.1)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  [['rgba(238,235,228,.9)', 0, 'across'], ['#FF5A1F', 1, 'up'], ['rgba(238,235,228,.45)', 2, 'depth']].forEach(([col, k, lab], j) => { g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath(); r.acts.forEach((a, q) => q ? g.lineTo(X(q), Y(a[k])) : g.moveTo(X(q), Y(a[k]))); g.stroke(); g.fillStyle = col; g.font = '11px Mono, monospace'; g.fillText(lab, 14 + j * 70, 16); });
  g.fillStyle = 'rgba(255,90,31,.7)'; g.fillText('grip closed', 14 + 3 * 70, 16);
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
$('#inClose') && $('#inClose').addEventListener('click', () => { $('#inspect').hidden = true; INS = null; });
$('#inReplay') && $('#inReplay').addEventListener('click', () => { if (!INS) return; mode = 'replay'; replayRun = INS; replayI = 0; start(INS.seed); msg('Replaying your commands, step by step'); $('#teach').scrollIntoView({ behavior: 'smooth' }); });
$('#dlRuns') && $('#dlRuns').addEventListener('click', () => { if (!RUNS.length) { $('#runsStat').textContent = 'No runs yet: finish one in the sim first'; return; }
  const data = { format: 'h4lo-runs-v1', fps: 60, fields: ['vx', 'vy', 'vz', 'grip'], note: 'Replay each run with the H4LO sim from its seed to check it.', runs: RUNS.map(r => ({ seed: r.seed, who: r.who, at: new Date(r.at).toISOString(), checked: !!(CHECK.get(r.at) && CHECK.get(r.at).ok), done: r.done, end: r.end, acts: r.acts })) };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `h4lo-runs-${RUNS.length}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); });

// ------------------------------------------------------------------ inside the network: it drives an unseen test task on its own, every neuron drawn live
const nv = $('#netViz'); let netObj = null, netKey = null, nvVis = false, nvRaf = 0, gSim = null, gPol = null, gI = 0, gAcc = 0, gLast = 0, gTrail = [], gDone = 0, gNet = null;
function netNow() { let cur = null; try { cur = localStorage.getItem('h4lo:net'); } catch (e) { } if (cur !== netKey) { netKey = cur; try { netObj = cur ? C.netFrom(JSON.parse(cur)) : null; } catch (e) { netObj = null; } gSim = null; } return netObj; }
function ghostReset() { gNet = netNow() || C.makeNet(7); gPol = C.netAct(gNet); gSim = C.makeSim(C.task(C.TEST_SEEDS[gI % 20])); gTrail = []; gDone = 0; }
function netTick(now) {
  nvRaf = nvVis ? requestAnimationFrame(netTick) : 0; if (!nv) return;
  netNow(); if (!gSim) ghostReset();
  const dt = Math.min(0.1, (now - (gLast || now)) / 1000); gLast = now; gAcc += dt;
  while (gAcc >= C.DT) { gAcc -= C.DT; if (gDone) { gDone += C.DT; if (gDone > 1.4) { gI++; ghostReset(); } continue; }
    C.step(gSim, gPol(gSim)); if (gSim.n % 3 === 0) { gTrail.push([gSim.p.x, gSim.p.z, gSim.held]); if (gTrail.length > 160) gTrail.shift(); }
    if (gSim.done) gDone = C.DT; else if (gSim.n >= 900) { gI++; ghostReset(); } }
  netDraw();
}
if (nv) new IntersectionObserver(es => { nvVis = es[0].isIntersecting; if (nvVis && !nvRaf) { gLast = 0; nvRaf = requestAnimationFrame(netTick); } }).observe(nv);
function netDraw() {
  if (!gSim) return; const d = Math.min(devicePixelRatio, 2), w = nv.clientWidth, h = nv.clientHeight; if (nv.width !== Math.round(w * d) || nv.height !== Math.round(h * d)) { nv.width = Math.round(w * d); nv.height = Math.round(h * d); }
  const g = nv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const st = $('#netState'), trained = !!netObj; if (st) st.textContent = trained ? `Trained on your runs. Test task ${String(gI % 20 + 1).padStart(2, '0')} of 20, ${gSim.t.toFixed(1)} s${gDone ? ', done' : ''}.` : 'Untrained: random numbers, so it wanders. Train it above and watch this change.';
  const A = C.netForward(gNet, gSim), narrow = w < 560, pad = 14, netW = narrow ? w - pad * 2 : w * 0.58, topY = 30, cols = [A.inp, A.h1, A.h2, A.out.map(v => Math.tanh(v))], per = [1, 4, 4, 1];
  const lab = ['sees', 'layer 1', 'layer 2', 'does'], colW = netW / 4, netH = narrow ? h * 0.5 : h - topY - 14;
  const cell = (v) => v >= 0 ? `rgba(255,90,31,${0.1 + 0.9 * Math.min(1, v)})` : `rgba(238,235,228,${0.07 + 0.6 * Math.min(1, -v)})`;
  const pos = cols.map((arr, ci) => { const n = arr.length, pc = per[ci], rows = Math.ceil(n / pc), cw = Math.min(16, (colW - 18) / pc - 2), chh = Math.min(12, netH / rows - 2), x0 = pad + ci * colW, y0 = topY + (netH - rows * (chh + 2)) / 2;
    return { n, pc, cw, chh, x0, y0, rows }; });
  // faint wiring between the strongest cells, so the layers read as one machine
  g.lineWidth = 1; for (let ci = 0; ci < 3; ci++) { const a = pos[ci], b = pos[ci + 1]; for (let k = 0; k < 10; k++) { const i = (k * 7 + ci * 3) % a.n, j = (k * 11 + ci * 5) % b.n, va = Math.abs(ci === 0 ? Math.tanh(cols[0][i]) : cols[ci][i]);
      g.strokeStyle = `rgba(255,90,31,${0.05 + 0.25 * va})`; g.beginPath(); g.moveTo(a.x0 + (i % a.pc) * (a.cw + 2) + a.cw, a.y0 + Math.floor(i / a.pc) * (a.chh + 2) + a.chh / 2); g.lineTo(b.x0 + (j % b.pc) * (b.cw + 2), b.y0 + Math.floor(j / b.pc) * (b.chh + 2) + b.chh / 2); g.stroke(); } }
  cols.forEach((arr, ci) => { const P = pos[ci]; for (let i = 0; i < P.n; i++) { const v = ci === 0 ? Math.tanh(arr[i]) : arr[i]; g.fillStyle = cell(v); g.fillRect(P.x0 + (i % P.pc) * (P.cw + 2), P.y0 + Math.floor(i / P.pc) * (P.chh + 2), P.cw, P.chh); }
    g.fillStyle = '#8E8B84'; g.font = '11px Mono, monospace'; g.fillText(lab[ci] + ' ' + P.n, P.x0, 16); });
  // the task it is driving, seen from above
  const bx = narrow ? pad : w * 0.62, by = narrow ? topY + netH + 18 : topY, bw = narrow ? w - pad * 2 : w * 0.38 - pad, bh = narrow ? h - by - 10 : h - topY - 14, s = Math.min(bw / 1.75, bh / 0.78), X = x => bx + bw / 2 + x * s, Y = z => by + bh / 2 - (z - 0.56) * s;
  g.save(); g.beginPath(); g.rect(bx, by, bw, bh); g.clip(); g.strokeStyle = 'rgba(238,235,228,.1)'; g.beginPath(); g.arc(X(0), Y(0), C.LIM.rmax * s, Math.PI * 1.07, Math.PI * 1.93); g.stroke(); g.beginPath(); g.arc(X(0), Y(0), C.LIM.rmin * s, Math.PI * 1.07, Math.PI * 1.93); g.stroke();
  g.strokeStyle = gDone ? '#7FD69A' : '#FF5A1F'; g.lineWidth = 1.6; g.beginPath(); g.arc(X(gSim.pad.x), Y(gSim.pad.z), C.PAD_R * s, 0, 6.283); g.stroke(); g.lineWidth = 1;
  for (let i = 1; i < gTrail.length; i++) { g.strokeStyle = gTrail[i][2] ? `rgba(255,90,31,${i / gTrail.length})` : `rgba(238,235,228,${0.5 * i / gTrail.length})`; g.beginPath(); g.moveTo(X(gTrail[i - 1][0]), Y(gTrail[i - 1][1])); g.lineTo(X(gTrail[i][0]), Y(gTrail[i][1])); g.stroke(); }
  const cs = Math.max(5, 0.09 * s); g.fillStyle = '#EEEBE4'; g.fillRect(X(gSim.cube.x) - cs / 2, Y(gSim.cube.z) - cs / 2, cs, cs);
  const o = A.out, vx = Math.tanh(o[0]), vz = Math.tanh(o[2]), gx = X(gSim.p.x), gy = Y(gSim.p.z);
  g.strokeStyle = '#FF5A1F'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + vx * 26, gy - vz * 26); g.stroke(); g.lineWidth = 1;
  g.strokeStyle = '#EEEBE4'; g.beginPath(); g.arc(gx, gy, 4 + 5 * (1 - gSim.g), 0, 6.283); g.stroke(); g.restore();
  g.fillStyle = '#8E8B84'; g.font = '11px Mono, monospace'; g.fillText(o[3] > 0 ? 'grip: close' : 'grip: open', bx, narrow ? by - 4 : 16); g.textAlign = 'right'; g.fillText(Math.tanh(o[1]) > 0.05 ? 'raise' : Math.tanh(o[1]) < -0.05 ? 'lower' : 'hold height', bx + bw, narrow ? by - 4 : 16); g.textAlign = 'left';
}

// the market replays bought or listed moves in this same sim
window.H4 = window.H4 || {}; window.H4.runs = () => RUNS;
window.H4.replayMove = r => { mode = 'replay'; replayRun = { seed: r.seed, acts: r.acts }; replayI = 0; start(r.seed); msg('Replaying a move from the market'); $('#teach').scrollIntoView({ behavior: 'smooth' }); };
