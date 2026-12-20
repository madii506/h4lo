// H4LO robot arm in three.js: the same arm on the hero, in the teaching sim and in the tests.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './three/RoundedBoxGeometry.js';
import { ik, HALF, PAD_R } from './core.js';

export function materials() {
  return {
    body: new THREE.MeshPhysicalMaterial({ color: 0x0e0e10, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.22 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c2d30, roughness: 0.38, metalness: 0.55 }),
    cap: new THREE.MeshStandardMaterial({ color: 0x9da0a5, roughness: 0.28, metalness: 1.0 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.9 }),
    halo: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45, emissive: 0xff5a1f, emissiveIntensity: 0.35 }),
    haloOff: new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.5 }),
    cube: new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.6 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.55 }),
  };
}
const shadow = m => { m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return m; };
export const rbox = (w, h, d, r, mat) => shadow(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat));
const cyl = (r, h, mat, seg = 48) => shadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat));
const zcyl = (r, h, mat) => { const m = cyl(r, h, mat); m.rotation.x = Math.PI / 2; return m; };

export function makeArm(M) {
  const servo = (r, len) => { const g = new THREE.Group(); g.add(zcyl(r, len, M.dark)); for (const s of [-1, 1]) { const c = zcyl(r * 0.62, 0.01, M.cap); c.position.z = s * (len / 2 + 0.004); g.add(c); } return g; };
  const root = new THREE.Group(), mw = M.body;
  const foot = cyl(0.3, 0.016, M.cap); foot.position.y = 0.008; root.add(foot);
  const base = cyl(0.29, 0.05, mw); base.position.y = 0.04; root.add(base);
  const yawG = new THREE.Group(); yawG.position.y = 0.065; root.add(yawG);
  const tur = cyl(0.16, 0.12, mw); tur.position.y = 0.06; yawG.add(tur);
  const shG = new THREE.Group(); shG.position.y = 0.205; yawG.add(shG); shG.add(servo(0.088, 0.23));
  const up = new THREE.Group(); shG.add(up);
  const ua = rbox(0.12, 0.6, 0.11, 0.045, mw); ua.position.y = 0.3; up.add(ua);
  const elG = new THREE.Group(); elG.position.y = 0.6; up.add(elG); elG.add(servo(0.07, 0.18));
  const fo = new THREE.Group(); elG.add(fo);
  const fa = rbox(0.1, 0.48, 0.092, 0.04, mw); fa.position.y = 0.24; fo.add(fa);
  const wpG = new THREE.Group(); wpG.position.y = 0.48; fo.add(wpG); wpG.add(servo(0.055, 0.15));
  const wr1 = new THREE.Group(); wpG.add(wr1);
  const wl = rbox(0.085, 0.1, 0.085, 0.032, mw); wl.position.y = 0.055; wr1.add(wl);
  const wrG = new THREE.Group(); wrG.position.y = 0.105; wr1.add(wrG);
  const rr = cyl(0.054, 0.03, M.cap); rr.position.y = 0.015; wrG.add(rr);
  const palm = rbox(0.17, 0.07, 0.1, 0.03, mw); palm.position.y = 0.065; wrG.add(palm);
  const fingers = [];
  for (const sx of [-1, 1]) { const f = new THREE.Group(); f.position.set(sx * 0.105, 0.095, 0); wrG.add(f); fingers.push([f, sx]);
    const b = rbox(0.03, 0.16, 0.068, 0.012, mw); b.position.y = 0.08; f.add(b);
    const pad = rbox(0.012, 0.085, 0.054, 0.005, M.rubber); pad.position.set(-sx * 0.019, 0.105, 0); f.add(pad); }
  const arm = { root, yawG, up, fo, wr1, wrG, elG, fingers };
  arm.pose = (p, g, holding) => {
    const q = ik(p); yawG.rotation.y = q.yaw; up.rotation.z = q.s1; fo.rotation.z = q.e1; wr1.rotation.z = q.w1;
    let off = 0.06 * (1 - g); if (holding) off = Math.max(off, 0.025);
    for (const [f, sx] of fingers) f.position.x = sx * (0.045 + off);
    return q;
  };
  arm.pose({ x: 0, y: 0.42, z: 0.5 }, 0, false);
  return arm;
}

// the halo: five pieces, k of them lit
export function makeHalo(M, r = 0.13, t = 0.009) {
  const g = new THREE.Group(), gap = 0.16, parts = [];
  for (let i = 0; i < 5; i++) { const m = shadow(new THREE.Mesh(new THREE.TorusGeometry(r, t, 18, 56, Math.PI * 2 / 5 - gap), M.haloOff)); m.rotation.z = Math.PI * 0.5 + i * Math.PI * 2 / 5 + gap / 2; g.add(m); parts.push(m); }
  g.rotation.x = Math.PI / 2 - 0.15;
  g.userData.set = k => parts.forEach((m, i) => { m.material = i < k ? M.halo : M.haloOff; });
  return g;
}

export function makeCube(M) { const c = rbox(0.09, 0.09, 0.09, 0.01, M.cube); c.position.y = HALF; return c; }

// a flat ring painted on the floor: the place to put the block
export function makePad() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(PAD_R - 0.014, PAD_R, 64), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.95 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; g.add(ring);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(PAD_R - 0.014, 64), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.1 }));
  fill.rotation.x = -Math.PI / 2; fill.position.y = 0.0015; g.add(fill);
  return g;
}
