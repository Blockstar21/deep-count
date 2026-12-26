// Loads the sculpted models and builds ballplayers from them: one skinned mesh and one painted texture each.
// Every pose is a list of numbers in the player's own space (feet, hips, hands), so any two poses can be blended.
import { T, merge, lerp, clamp, damp } from './geo.js';
import { paintPerson } from './paint.js'; import { ground, MOUND_Z } from './physics.js'; import { personMaterial } from './skin.js';
let META = null, BIN = null; const cache = {};
let AO = {};
export async function loadModels(base = 'assets/', onPart) {
  const [j, b, a] = await Promise.all([fetch(base + 'models.json').then(r => r.json()), fetch(base + 'models-data.json').then(r => r.json()).then(d => { const t = atob(d.data), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); onPart?.(); return u.buffer }), fetch(base + 'shade.json').then(r => r.json()).catch(() => ({}))]); META = j; BIN = b; AO = a; return j }
const shadeOf = (name, n) => { const u = new Uint8Array(n).fill(255), s = AO[name]; if (s) { const t = atob(s); for (let i = 0; i < Math.min(n, t.length); i++) u[i] = t.charCodeAt(i) } return u }; // how much sky each point can see, worked out ahead of time (tools/shade.mjs)
export function geo(name) {
  if (cache[name]) return cache[name]; const q = META.m[name]; if (!q) throw new Error('no model ' + name); const g = new T.BufferGeometry(), n = q.n; const p = new Uint16Array(BIN, q.p, n * 3), P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) { const a = i % 3; P[i] = q.mn[a] + p[i] / 65535 * (q.mx[a] - q.mn[a]) }
  g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(BIN, q.nr, n * 3), 3, true)); if (q.uv !== undefined) g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(BIN, q.uv, n * 2), 2, true));
  if (q.si !== undefined) { g.setAttribute('ao', new T.BufferAttribute(shadeOf(name, n), 1, true)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(BIN, q.si, n * 4), 4)); g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(BIN, q.sw, n * 4), 4, true)) }
  if (q.c !== undefined) { const c = new Uint8Array(BIN, q.c, n * 3), C = new Float32Array(n * 3), k = new T.Color(); for (let i = 0; i < n; i++) { k.setRGB(c[i * 3] / 255, c[i * 3 + 1] / 255, c[i * 3 + 2] / 255, T.SRGBColorSpace); C.set([k.r, k.g, k.b], i * 3) } g.setAttribute('color', new T.BufferAttribute(C, 3)) }
  g.setIndex(new T.BufferAttribute(new Uint16Array(BIN, q.ix, q.i), 1)); return cache[name] = g }

// ---------------------------------------------------------------- pose layout
// hip x y z, hip yaw pitch roll, spine y p r, chest y p r, head y p r, footL x y z yaw lift, footR ..., handL x y z, handR x y z, elbowL, elbowR, bat grip x y z, bat dir x y z, bat weight, head looks at target weight
export const N = 45, HIP = 0, HR = 3, SP = 6, CH = 9, HD = 12, FL = 15, FR = 20, HL = 25, HRR = 28, EL = 31, ER = 32, BP = 33, BD = 36, BW = 39, LOOK = 40;
export function pose(o = {}) { const a = new Float32Array(N); const put = (i, v) => v && v.forEach((q, k) => { a[i + k] = q });
  a.set([0, .94, 0], HIP); a.set([.13, 0, 0, .12, 0], FL); a.set([-.13, 0, 0, -.12, 0], FR); a.set([.27, .82, .10], HL); a.set([-.27, .82, .10], HRR); a[LOOK] = 1; a.set([0, 1, 0], BD);
  put(HIP, o.hip); put(HR, o.hr); put(SP, o.sp); put(CH, o.ch); put(HD, o.hd); put(FL, o.fl); put(FR, o.fr); put(HL, o.hl); put(HRR, o.hrr); if (o.el) a[EL] = o.el; if (o.er) a[ER] = o.er; if (o.bat) { put(BP, o.bat[0]); put(BD, o.bat[1]); a[BW] = 1 } if (o.look !== undefined) a[LOOK] = o.look; return a }
export function mirror(a) { const b = new Float32Array(a); const flip = (i, j, n, s) => { for (let k = 0; k < n; k++) { b[j + k] = a[i + k] * s[k]; b[i + k] = a[j + k] * s[k] } }; b[HIP] = -a[HIP]; for (const i of [HR, SP, CH, HD]) { b[i] = -a[i]; b[i + 2] = -a[i + 2] } flip(FL, FR, 5, [-1, 1, 1, -1, 1]); flip(HL, HRR, 3, [-1, 1, 1]); b[EL] = a[ER]; b[ER] = a[EL]; b[BP] = -a[BP]; b[BD] = -a[BD]; return b }
// a clip is a list of [time, pose]; sampled with smooth curves
export function sample(clip, t, out) {
  const n = clip.length; if (t <= clip[0][0]) { out.set(clip[0][1]); return out } if (t >= clip[n - 1][0]) { out.set(clip[n - 1][1]); return out }
  let i = 1; while (clip[i][0] < t) i++; const p1 = clip[i - 1], p2 = clip[i], p0 = clip[i - 2] || p1, p3 = clip[i + 1] || p2, d = p2[0] - p1[0], u = (t - p1[0]) / d, u2 = u * u, u3 = u2 * u, a0 = (p2[0] - p0[0]) || 1, a1 = (p3[0] - p1[0]) || 1;
  for (let k = 0; k < N; k++) { const m1 = p0 === p1 ? 0 : (p2[1][k] - p0[1][k]) / a0 * d, m2 = p3 === p2 ? 0 : (p3[1][k] - p1[1][k]) / a1 * d; out[k] = (2 * u3 - 3 * u2 + 1) * p1[1][k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1][k] + (u3 - u2) * m2 } return out }

const V = () => new T.Vector3(), Q = () => new T.Quaternion(); const eu = new T.Euler(), m1 = new T.Matrix4(), m2 = new T.Matrix4(), ax = V(), ay = V(), az = V();
const REST = { armL: new T.Vector3(.62, -.785, 0).normalize(), armR: new T.Vector3(-.62, -.785, 0).normalize(), leg: new T.Vector3(0, -1, 0) }, FWD = new T.Vector3(0, 0, 1);
const HINGE = { armL: V().crossVectors(REST.armL, FWD).normalize(), armR: V().crossVectors(REST.armR, FWD).normalize(), leg: V().crossVectors(REST.leg, new T.Vector3(0, 0, -1)).normalize() };
const basis = (a, b, m) => m.makeBasis(a, b, az.crossVectors(a, b)); const RESTI = {}; for (const k in REST) RESTI[k] = basis(REST[k], HINGE[k], new T.Matrix4()).clone().transpose();
const PAR = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
const bodyGeo = {}, matCache = {}, TUCK = {};
// the hand inside a glove is drawn small, so no finger can poke out through the leather
function tucked(name, side) { const k = name + side; if (TUCK[k]) return TUCK[k]; const g = geo(name).clone(), p = g.attributes.position = g.attributes.position.clone(), J = META.joints['hand' + side], a = REST['arm' + side]; for (let i = 0; i < p.count; i++) { const x = p.getX(i) - J[0], y = p.getY(i) - J[1], z = p.getZ(i) - J[2], u = clamp((x * a.x + y * a.y + z * a.z - .005) / .035, 0, 1), f = 1 - .62 * u * u * (3 - 2 * u); p.setXYZ(i, J[0] + x * f, J[1] + y * f, J[2] + z * f) } return TUCK[k] = g }
function pieces(s, lod) {
  const l = lod ? '_lo' : '', hl = s.handL || 'hands', hr = s.handR || 'hands', key = [s.body, s.head, s.hair, s.beard, s.hat, hl, hr, lod, s.gl].join('|'); if (bodyGeo[key]) return bodyGeo[key];
  const L = [geo(s.body + l), geo('head_' + (s.head || 'm') + l), s.gl === 'L' ? tucked(hl + 'L' + l, 'L') : geo(hl + 'L' + l), s.gl === 'R' ? tucked(hr + 'R' + l, 'R') : geo(hr + 'R' + l)]; if (!lod) L.push(geo('eyes')); if (s.hat) L.push(geo('hair_' + s.hat + l)); if (s.hair && s.hat !== 'cmask' && true) L.push(geo('hair_' + (s.hat && s.hair !== 'flow' ? 'under' : s.hair) + l)); if (s.beard) L.push(geo('hair_beard' + l));
  const g = merge(L, ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'ao']); g.boundingSphere = new T.Sphere(new T.Vector3(0, .9, 0), 1.6); return bodyGeo[key] = g }
export function dropPaint(keep) { for (const k in matCache) if (!keep?.has(k)) { const m = matCache[k]; m.map?.dispose(); m.dispose(); delete matCache[k] } }

const tq = { spine: Q(), chest: Q(), neck: Q(), head: Q(), armL: Q(), foreL: Q(), handL: Q(), armR: Q(), foreR: Q(), handR: Q(), thighL: Q(), shinL: Q(), footL: Q(), thighR: Q(), shinR: Q(), footR: Q(), hips: Q() };
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V(), t7 = V(), t8 = V(), q1 = Q(), q2 = Q(), pos = {}; for (const k in tq) pos[k] = V();
export class Person {
  constructor(spec) {
    this.spec = spec; this.root = new T.Group(); this.bones = {}; const J = META.joints, order = []; this.J = J; this.off = {};
    for (const n of META.bones) { const b = new T.Bone(); b.name = n; const p = J[n], q = PAR[n] ? J[PAR[n]] : [0, 0, 0]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.off[n] = b.position.clone(); this.bones[n] = b; order.push(b); if (PAR[n]) this.bones[PAR[n]].add(b) }
    this.skel = new T.Skeleton(order, META.bones.map(n => new T.Matrix4().makeTranslation(-J[n][0], -J[n][1], -J[n][2]))); this.skel.computeBoneTexture?.();
    const mk = this.key = JSON.stringify(spec); const base = matCache[mk] || (matCache[mk] = personMaterial(paintPerson(spec, META.regions), spec, META.regions)); this.mat = base;
    this.root.add(this.bones.hips); this.hi = new T.SkinnedMesh(pieces(spec, 0), base); this.lo = new T.SkinnedMesh(pieces(spec, 1), base); for (const m of [this.hi, this.lo]) { m.bind(this.skel, new T.Matrix4()); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.root.add(m) } this.lo.visible = false;
    this.scale = spec.scale || 1; this.root.scale.setScalar(this.scale); this.p = pose(); this.a = pose(); this.b = pose(); this.t = 0; this.seed = (spec.seed || 1) * 7.31 % 100; this.clip = null; this.fade = 1; this.look = null; this.mirror = false; this.speed = 0; this.phase = this.seed; this.mitt = null; this.want = { L: null, R: null }; this.wW = { L: 0, R: 0 }; this.wP = { L: V(), R: V() }; this.lw = 0; this.lookV = V(); this.lookQ = Q(); this.batV = V(); this.batD = V(); this.name = 'stand'; this.lodFar = null }
  lod(far) { if (far === this.lodFar) return; this.lodFar = far; this.hi.visible = !far; this.lo.visible = far; if (this.mitt) { this.mitt.children[0].visible = !far; this.mitt.children[1].visible = far } }
  // fn(t, out, person) writes a pose; it is blended in from wherever the body is now
  play(name, fn, fade = .16) { if (this.name === name && this.fn === fn) return this; this.name = name; this.fn = fn; this.t = 0; this.a.set(this.p); this.fade = fade > 0 ? 0 : 1; this.fd = fade || .001; return this }
  update(dt) {
    this.t += dt; if (this.fn) this.fn(this.t, this.b, this); let src = this.b; if (this.mirror) src = this.mb = mirror(this.b);
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fd); const k = this.fade * this.fade * (3 - 2 * this.fade); for (let i = 0; i < N; i++) this.p[i] = lerp(this.a[i], src[i], k) } else this.p.set(src); this.solve(dt); this.face(dt) }
  solve(dt) {
    const p = this.p, O = this.off, E = (i, q) => q.setFromEuler(eu.set(p[i + 1], p[i], p[i + 2], 'YXZ')); this.slope(p); const H = pos.hips.set(p[HIP], p[HIP + 1] + this.gm, p[HIP + 2]); E(HR, tq.hips);
    E(SP, q1); tq.spine.copy(tq.hips).multiply(q1); E(CH, q1); tq.chest.copy(tq.spine).multiply(q1); E(HD, q1); q2.identity().slerp(q1, .4); tq.neck.copy(tq.chest).multiply(q2); tq.head.copy(tq.chest).multiply(q1);
    pos.spine.copy(O.spine).applyQuaternion(tq.hips).add(H); pos.chest.copy(O.chest).applyQuaternion(tq.spine).add(pos.spine); pos.neck.copy(O.neck).applyQuaternion(tq.chest).add(pos.chest); pos.head.copy(O.head).applyQuaternion(tq.neck).add(pos.neck);
    // eyes on something: turn the head toward it as far as a neck can
    this.lw = damp(this.lw, this.look && p[LOOK] > .05 ? p[LOOK] : 0, 9, dt); if (this.look) { t1.copy(this.look); this.root.worldToLocal(t1); if (this.lookV.lengthSq() === 0) this.lookV.copy(t1); this.lookV.lerp(t1, 1 - Math.exp(-14 * dt)) } if (this.lw > .01) { t2.copy(this.lookV).sub(pos.head); t2.y -= .1; q1.copy(tq.chest).invert(); t2.applyQuaternion(q1); const y = clamp(Math.atan2(t2.x, t2.z), -1.25, 1.25), pt = clamp(-Math.atan2(t2.y, Math.hypot(t2.x, t2.z)), -.75, .7); q1.setFromEuler(eu.set(pt, y, 0, 'YXZ')); q2.copy(tq.chest).multiply(q1); tq.head.slerp(q2, this.lw); q2.identity().slerp(q1, .4); q1.copy(tq.chest).multiply(q2); tq.neck.slerp(q1, this.lw) }
    for (const s of ['L', 'R']) this.leg(s, p, s === 'L' ? FL : FR); 
    if (p[BW] > .02) { this.batV.set(p[BP], p[BP + 1], p[BP + 2]); this.batD.set(p[BD], p[BD + 1], p[BD + 2]).normalize() }
    for (const s of ['L', 'R']) this.arm(s, p, dt);
    const B = this.bones; B.hips.position.copy(H); B.hips.quaternion.copy(tq.hips); for (const n in PAR) { q1.copy(tq[PAR[n]]).invert(); B[n].quaternion.copy(q1.multiply(tq[n])) } }
  two(S, D, pole, L1, L2, kind, qa, qb, mid) { // two-bone reach from S to D, bending toward pole
    t4.copy(D).sub(S); const L = clamp(t4.length(), Math.abs(L1 - L2) + .02, (L1 + L2) * .998); t4.normalize(); t5.copy(pole).addScaledVector(t4, -pole.dot(t4)); if (t5.lengthSq() < 1e-6) t5.set(0, 0, 1).addScaledVector(t4, -t4.z); t5.normalize(); const c = clamp((L1 * L1 + L * L - L2 * L2) / (2 * L1 * L), -1, 1), s = Math.sqrt(1 - c * c); const d1 = t6.copy(t4).multiplyScalar(c).addScaledVector(t5, s); mid.copy(d1).multiplyScalar(L1).add(S); const d2 = t7.copy(t4).multiplyScalar(L).add(S).sub(mid).normalize(); const h = kind === 'leg' ? ax.crossVectors(d2, d1) : ax.crossVectors(d1, d2); if (h.lengthSq() < 1e-7) h.crossVectors(t5, t4).multiplyScalar(kind === 'leg' ? 1 : -1); h.normalize(); if (kind === 'leg') h.negate(); ay.copy(h);
    basis(d1, ay, m1).multiply(RESTI[kind]); qa.setFromRotationMatrix(m1); basis(d2, ay, m1).multiply(RESTI[kind]); qb.setFromRotationMatrix(m1) }
  slope(p) { // the mound falls away toward home: each foot finds the ground under it, and the body settles between them
    const r = this.root.position; this.gl = this.gr = this.gm = this.tl = this.tr = 0; if (Math.hypot(r.x, r.z - MOUND_Z) > 4.6) return; const a = this.root.rotation.y, c = Math.cos(a), s = Math.sin(a), k = this.scale, at = (i, d) => { const w = p[i + 3], x = (p[i] + Math.sin(w) * d) * k, z = (p[i + 2] + Math.cos(w) * d) * k; return (ground(r.x + x * c + z * s, r.z - x * s + z * c) - r.y) / k }; this.gl = at(FL, .10); this.gr = at(FR, .10); this.tl = Math.atan((at(FL, -.08) - this.gl) / .18); this.tr = Math.atan((at(FR, -.08) - this.gr) / .18); this.gm = (this.gl + this.gr) / 2 }
  leg(s, p, i) {
    const S = pos['thigh' + s].copy(this.off['thigh' + s]).applyQuaternion(tq.hips).add(pos.hips), yaw = p[i + 3], lift = p[i + 4] + (s === 'L' ? this.tl : this.tr); q1.setFromEuler(eu.set(lift, yaw, 0, 'YXZ')); tq['foot' + s].copy(q1); // ankle: the foot pivots on its ball when the heel comes up
    const A = t1.set(0, .095, -.13).applyQuaternion(q1); A.add(t2.set(Math.sin(yaw) * .13, 0, Math.cos(yaw) * .13)); A.x += p[i]; A.y += p[i + 1] + (s === 'L' ? this.gl : this.gr); A.z += p[i + 2];
    const f = t3.set(Math.sin(yaw), .12, Math.cos(yaw)); t8.set(0, 0, 1).applyQuaternion(tq.hips); f.addScaledVector(t8, .55); this.two(S, A, f, .4155, .4057, 'leg', tq['thigh' + s], tq['shin' + s], pos['shin' + s]) }
  arm(s, p, dt) {
    const g = s === 'L' ? 1 : -1, K = 'arm' + s, S = pos[K].copy(this.off[K]).applyQuaternion(tq.chest).add(pos.chest), i = s === 'L' ? HL : HRR, D = t1.set(p[i], p[i + 1] + this.gm, p[i + 2]); const bw = p[BW]; let grip = false;
    const el = p[s === 'L' ? EL : ER], aim = d0 => { // an arm that reaches across the chest keeps its elbow down in front of the body, never through it
      const q = t8.copy(d0).sub(S).applyQuaternion(q2.copy(tq.chest).invert()), inn = clamp((-q.x * g - .10) / .22, 0, 1); return t2.set(g * .72, -.62, -.50 + Math.max(el, inn * 1.5)).applyQuaternion(tq.chest) };
    if (bw > .5) { grip = true; const bottom = (s === 'R') === !!this.mirror ? .0 : 0; // right-handed: left hand on the knob end
      const low = this.mirror ? 'R' : 'L', along = s === low ? .055 : .150; t3.copy(this.batV).addScaledVector(this.batD, along); const d = this.batD; const a = t8.copy(t3).sub(S); a.addScaledVector(d, -a.dot(d)).normalize(); // fingers wrap square to the handle
      m2.makeBasis(a, ay.crossVectors(d, a), d); const nx = ay.crossVectors(d, a).clone(); if (s === 'R') nx.negate(); /* back of the hand */ D.copy(t3).addScaledVector(a, -.085).addScaledVector(nx, .026); this._ga = this._ga || V(); this._ga.copy(a); this._gn = this._gn || V(); this._gn.copy(nx) }
    this.wW[s] = damp(this.wW[s], this.want[s] ? 1 : 0, 16, dt); if (this.want[s]) { t3.copy(this.want[s]); this.root.worldToLocal(t3); if (this.wW[s] < .02) this.wP[s].copy(t3); this.wP[s].copy(t3) } if (this.wW[s] > .01) D.lerp(this.wP[s], this.wW[s]);
    const pole = aim(D); this.two(S, D, pole, .286, .312, K, tq[K], tq['fore' + s], pos['fore' + s]); const hq = tq['hand' + s].copy(tq['fore' + s]);
    if (grip) { // rest frame of the hand: a along the arm, n out of its back, b forward
      const a0 = REST[K], n0 = t3.set(.785 * g, .62, 0).normalize(), b0 = FWD; m1.makeBasis(a0, n0, b0).transpose(); const a = this._ga, n = this._gn, d = this.batD; m2.makeBasis(a, n, d); if (m2.determinant() < 0 !== (t4.crossVectors(a0, n0).dot(b0) < 0)) n.negate(), m2.makeBasis(a, n, d); hq.setFromRotationMatrix(m2.multiply(m1)) }
    else if (this.palm && this.palm.s === s && this.palm.w > 0) { const a0 = REST[K], n0 = t3.set(.785 * g, .62, 0).normalize(); m1.makeBasis(a0, n0, ax.crossVectors(a0, n0)).transpose(); const a = t4.copy(this.palm.up), n = t5.copy(this.palm.to).negate(); n.addScaledVector(a, -n.dot(a)).normalize(); m2.makeBasis(a, n, ax.crossVectors(a, n)).multiply(m1); q1.setFromRotationMatrix(m2); hq.slerp(q1, this.palm.w) } }
  face(dt) { const F = this.mat.userData.face.value, t = this.t + this.seed; this.bl = (this.bl ?? Math.random() * 4) - dt; if (this.bl < -.16) this.bl = 1.6 + Math.random() * 3.8; F.x = this.bl < 0 ? Math.sin(-this.bl / .16 * Math.PI) : 0; if ((this.gz = (this.gz ?? 0) - dt) < 0) { this.gz = .7 + Math.random() * 2.2; const q = Math.random() < .6 ? 0 : 1; this.gx = q * (Math.random() - .5) * .16; this.gy = q * (Math.random() - .5) * .05 } F.y = damp(F.y, this.gx, 26, dt); F.z = damp(F.z, this.gy, 26, dt); F.w = damp(F.w, this.yell ? .6 + .4 * Math.sin(t * 9) : 0, 14, dt) }
  handPos(s, out = V(), along = .085, n = -.03) { const b = this.bones['hand' + s], g = s === 'L' ? 1 : -1; b.updateWorldMatrix(true, false); return b.localToWorld(out.copy(REST['arm' + s]).multiplyScalar(along).add(t1.set(.785 * g, .62, 0).multiplyScalar(n))) }
  headPos(out = V()) { return this.bones.head.updateWorldMatrix(true, false), this.bones.head.localToWorld(out.set(0, .11, .02)) }
  wearMitt(kind, side = 'L') { const g = new T.Group(), mk = l => { const m = new T.Mesh(geo(kind + l), MITTMAT); m.castShadow = true; m.receiveShadow = true; g.add(m); return m }; mk(''); mk('_lo').visible = false; const s = side === 'L' ? 1 : -1; // palm faces in, thumb forward
    const a = REST['arm' + side], n = new T.Vector3(.785 * s, .62, 0), th = new T.Vector3(0, 0, 1); m1.makeBasis(th, a, n.clone().negate()); g.matrixAutoUpdate = false; g.matrix.copy(m1).setPosition(a.clone().multiplyScalar(.075).addScaledVector(n, -.012)); this.bones['hand' + side].add(g); this.mitt = g; const sp = { ...this.spec, gl: side }; this.hi.geometry = pieces(sp, 0); this.lo.geometry = pieces(sp, 1); return this }
  dispose() { this.root.removeFromParent(); this.skel.dispose() } }
export const MITTMAT = new T.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: T.DoubleSide });
