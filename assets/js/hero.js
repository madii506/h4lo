// H4LO hero: a black arm under one hard light, working through tasks on a wooden floor.
// It runs the same sim as the teaching section, driven by the scripted teacher; every success lights one piece of its halo.
import * as THREE from 'three';
import { RoomEnvironment } from './three/RoomEnvironment.js';
import * as C from './core.js';
import { materials, makeArm, makeHalo, makeCube, makePad, rbox } from './robot3d.js';

const cv = document.getElementById('heroCanvas');
let R;
try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('nogl'); dispatchEvent(new Event('h4lo:lit')); throw e; }
const MOB = innerWidth < 760;
R.setPixelRatio(Math.min(devicePixelRatio, MOB ? 1.5 : 1.75));
R.toneMapping = THREE.ACESFilmicToneMapping; R.outputColorSpace = THREE.SRGBColorSpace;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.VSMShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050505);
const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.12;

// dark oak planks, drawn once
function wood() {
  const s = 2048, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); const r = C.rng(3);
  for (let px = 0; px < s; px += 150) { let py = -r() * 900;
    while (py < s) { const len = 700 + r() * 900, b = 0.75 + r() * 0.5; x.fillStyle = `rgb(${58 * b | 0},${40 * b | 0},${28 * b | 0})`; x.fillRect(px, py, 150, len);
      for (let k = 0; k < 40; k++) { const gx = px + r() * 150, amp = 2 + r() * 6, ph = r() * 6, fr = 0.004 + r() * 0.01, a = 0.05 + r() * 0.12; x.strokeStyle = r() < 0.6 ? `rgba(20,12,8,${a})` : `rgba(120,90,60,${a * 0.6})`; x.lineWidth = 0.6 + r() * 1.8; x.beginPath(); for (let y = py; y < py + len; y += 10) { const xx = gx + Math.sin(y * fr + ph) * amp; y === py ? x.moveTo(xx, y) : x.lineTo(xx, y); } x.stroke(); }
      x.fillStyle = 'rgba(8,5,3,.9)'; x.fillRect(px, py + len - 3, 150, 3); py += len; }
    x.fillStyle = 'rgba(6,4,2,.95)'; x.fillRect(px + 147, 0, 3, s); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); t.anisotropy = 8; return t;
}
const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ map: wood(), roughness: 0.34 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshStandardMaterial({ color: 0x3a3b3d, roughness: 0.95 })); wall.position.set(0, 3, -1.9); wall.receiveShadow = true; scene.add(wall);
const skirt = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0x2a2b2d, roughness: 0.7 })); skirt.position.set(0, 0.06, -1.88); scene.add(skirt);

const M = materials();
const BASE = new THREE.Vector3(1.0, 0, -0.25);
const arm = makeArm(M); arm.root.position.copy(BASE); scene.add(arm.root);
const cube = makeCube(M); scene.add(cube);
const pad = makePad(); scene.add(pad);
const halo = makeHalo(M); scene.add(halo);
// a second arm resting in the dark, and a finished tower from an earlier lesson
const arm2 = makeArm(M); arm2.root.position.set(2.55, 0, -1.05); arm2.root.scale.setScalar(0.9); arm2.root.rotation.y = -0.5; arm2.pose({ x: 0.05, y: 0.5, z: 0.45 }, 0.2, false); scene.add(arm2.root);
const t1 = rbox(0.09, 0.09, 0.09, 0.01, M.cube), t2 = rbox(0.09, 0.09, 0.09, 0.01, M.orange); t1.position.set(2.0, 0.045, 0.45); t1.rotation.y = 0.3; t2.position.set(2.01, 0.136, 0.45); t2.rotation.y = 0.75; scene.add(t1, t2);

const spot = new THREE.SpotLight(0xdfe6ff, 0, 16, 0.44, 0.75, 1.6); spot.position.set(-1.9, 3.6, 2.2); spot.target.position.set(1.0, 0.25, 0.1); scene.add(spot, spot.target);
spot.castShadow = true; spot.shadow.mapSize.set(MOB ? 1024 : 2048, MOB ? 1024 : 2048); spot.shadow.radius = 5; spot.shadow.blurSamples = 12; spot.shadow.bias = -0.0004; spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 12;
const rim = new THREE.DirectionalLight(0xbfcaff, 0.5); rim.position.set(2.5, 2.0, -2.0); scene.add(rim);
const amb = new THREE.AmbientLight(0xffffff, 0.03); scene.add(amb);

const cam = new THREE.PerspectiveCamera(36, 1, 0.05, 50);
let frame = { p: new THREE.Vector3(0.42, 0.55, 2.9), t: new THREE.Vector3(0.85, 0.45, 0), vx: -0.12, vy: 0 };
function resize() {
  const w = cv.clientWidth, h = cv.clientHeight; R.setSize(w, h, false); const a = w / h; cam.aspect = a;
  if (a < 0.8) { cam.fov = 52; frame = { p: new THREE.Vector3(0.9, 0.95, 3.5), t: new THREE.Vector3(1.05, 0.38, 0), vx: 0, vy: 0.17 }; }
  else if (a < 1.25) { cam.fov = 44; frame = { p: new THREE.Vector3(0.55, 0.7, 3.2), t: new THREE.Vector3(0.95, 0.45, 0), vx: -0.08, vy: 0.06 }; }
  else { cam.fov = 36; frame = { p: new THREE.Vector3(0.42, 0.55, 2.9), t: new THREE.Vector3(0.85, 0.45, 0), vx: a > 1.5 ? -0.2 : -0.14, vy: 0 }; }
  cam.setViewOffset(w, h, frame.vx * w, frame.vy * h, w, h); cam.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// the lesson loop
let seed = 1 + Math.floor(Math.random() * 500), sim, pol, lit = 0, wait = 0, acc = 0;
function next() { seed++; sim = C.makeSim(C.task(seed)); pol = C.expert(seed); pad.position.set(BASE.x + sim.pad.x, 0, BASE.z + sim.pad.z); }
next(); halo.userData.set(0);
const ePos = new THREE.Vector3(), hp = new THREE.Vector3(1.0, 1.3, -0.1);

// pointer parallax
let mx = 0, my = 0; addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });

// the light comes on: a cold lamp with a short flicker
const INTRO = document.documentElement.classList.contains('intro'); let t0 = -1, litSent = false;
const flick = [[0, 0], [0.25, 0.0], [0.32, 0.55], [0.38, 0.08], [0.46, 0.8], [0.52, 0.3], [0.62, 1]];
function lampAt(t) { if (!INTRO) return 1; const k = t / 1.5; if (k >= 0.62) return 1; for (let i = flick.length - 1; i >= 0; i--) if (k >= flick[i][0]) return flick[i][1]; return 0; }

let visible = true, docVis = true, last = performance.now();
new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.01 }).observe(cv);
document.addEventListener('visibilitychange', () => { docVis = !document.hidden; last = performance.now(); });

function loop(now) {
  requestAnimationFrame(loop);
  if (!visible || !docVis) { last = now; return; }
  if (t0 < 0) t0 = now; const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
  spot.intensity = 460 * lampAt(t);
  if (!litSent && (t > 1.5 || !INTRO)) { litSent = true; dispatchEvent(new Event('h4lo:lit')); }
  // step the sim at 60 Hz
  if (t > (INTRO ? 1.1 : 0)) { acc += dt;
    while (acc >= C.DT) { acc -= C.DT;
      if (sim.done) { wait += C.DT; if (wait > 0.9) { wait = 0; lit = lit >= 5 ? 0 : lit + 1; halo.userData.set(lit); next(); } }
      else { C.step(sim, pol(sim)); if (sim.n > 1500) next(); } } }
  arm.pose(sim.p, sim.g, sim.held);
  cube.position.set(BASE.x + sim.cube.x, sim.cube.y, BASE.z + sim.cube.z); cube.rotation.y = arm.yawG.rotation.y;
  arm.elG.getWorldPosition(ePos); hp.lerp(new THREE.Vector3(ePos.x, ePos.y + 0.19, ePos.z), 0.06);
  halo.position.set(hp.x, hp.y + Math.sin(t * 1.6) * 0.008, hp.z);
  // camera: slow drift plus the pointer
  cam.position.set(frame.p.x + mx * 0.18 + Math.sin(t * 0.13) * 0.04, frame.p.y - my * 0.08, frame.p.z);
  cam.lookAt(frame.t);
  R.render(scene, cam);
}
requestAnimationFrame(loop);
