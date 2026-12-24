// How a baseball flies: gravity, air drag, spin, bounces, and the shape of the park. Metres and seconds. No graphics in here.
// Home plate is the origin, the mound is toward -z, first base is toward +x.
export const G = 9.81, BASE = 27.43, R_BALL = .0366, MOUND_Z = -18.44, MOUND_H = .254, K = BASE * Math.SQRT1_2;
export const BASES = [{ x: 0, z: 0 }, { x: K, z: -K }, { x: 0, z: -2 * K }, { x: -K, z: -K }]; // home, first, second, third
export const ZONE = { x: .252, lo: .47, hi: 1.06, z: -.22 };
const DRAG = .0053, MAG = .00108; // drag and lift per metre of travel, for a spinning ball
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) };
// ---- the park: distance to the fence for any direction. angle 0 is dead centre, + is toward right field
const FENCE = [[-45, 100.5], [-36, 107], [-24, 116], [-10, 121.5], [0, 123], [12, 120], [20, 115], [26, 109.5], [34, 104], [45, 98.5]];
export function fence(a) { // a in radians
  if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
  const d = Math.abs(a) * 180 / Math.PI, s = a * 180 / Math.PI; if (d <= 45) { for (let i = 1; i < FENCE.length; i++) if (s <= FENCE[i][0]) { const [a0, r0] = FENCE[i - 1], [a1, r1] = FENCE[i]; const t = (s - a0) / (a1 - a0); return lerp(r0, r1, t * t * (3 - 2 * t) * .5 + t * .5) } return 98.5 }
  const e = (d - 45) * Math.PI / 180, r0 = s < 0 ? 100.5 : 98.5; const off = lerp(6.5, 17.5, ss(0, .42, e)); const line = off / Math.max(.0001, Math.sin(Math.min(e, Math.PI / 2))); const m = Math.min(r0, line); return Math.max(17.8, -Math.log(Math.exp(-m / 3) + Math.exp(-r0 / 3)) * 3 + 0) }
export const wallH = a => { if (a > Math.PI) a -= Math.PI * 2; const s = a * 180 / Math.PI; return Math.abs(s) > 45 ? 1.15 : lerp(2.45, 5.2, ss(18, 24, s) * ss(42, 37, s)) };
export const angleOf = (x, z) => Math.atan2(x, -z), isFair = (x, z) => Math.abs(angleOf(x, z)) <= Math.PI / 4 + 1e-4;
export const ground = (x, z) => { const d = Math.hypot(x, z - MOUND_Z); return d < 2.75 ? MOUND_H * ss(2.75, .75, d) : 0 };

// ---- one step of flight. b: { x y z vx vy vz sx sy sz } with spin axis * strength in s
export function fly(b, dt) {
  const v = Math.hypot(b.vx, b.vy, b.vz), k = DRAG * v; const ax = -k * b.vx + MAG * v * (b.sy * b.vz - b.sz * b.vy), ay = -G - k * b.vy + MAG * v * (b.sz * b.vx - b.sx * b.vz), az = -k * b.vz + MAG * v * (b.sx * b.vy - b.sy * b.vx);
  b.x += b.vx * dt + ax * dt * dt * .5; b.y += b.vy * dt + ay * dt * dt * .5; b.z += b.vz * dt + az * dt * dt * .5; b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt }

// ---- pitches: find the throw that carries this pitch from the hand to the target
export function pitchPath({ from, to, speed, bx = 0, by = 0, dt = 1 / 240 }) {
  const D = to.z - from.z, T0 = D / (speed * .955); const gx = 2 * bx / (T0 * T0), gy = 2 * by / (T0 * T0); let vx = (to.x - from.x) / T0, vy = (to.y - from.y) / T0 + G * T0 / 2, pts;
  for (let it = 0; it < 6; it++) { const vz = Math.sqrt(Math.max(1, speed * speed - vx * vx - vy * vy)); const b = { x: from.x, y: from.y, z: from.z, vx, vy, vz }; pts = [[0, b.x, b.y, b.z]]; let t = 0, hit = null; while (t < 1.6) { const v = Math.hypot(b.vx, b.vy, b.vz), k = DRAG * v; const ax = -k * b.vx + gx, ay = -G - k * b.vy + gy, az = -k * b.vz; const pz = b.z, px = b.x, py = b.y; b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; t += dt; pts.push([t, b.x, b.y, b.z]); if (!hit && b.z >= to.z) { const u = (to.z - pz) / (b.z - pz); hit = { t: t - dt + u * dt, x: lerp(px, b.x, u), y: lerp(py, b.y, u), v: Math.hypot(b.vx, b.vy, b.vz), vx: b.vx, vy: b.vy, vz: b.vz } } if (b.z > 2.4 || b.y < R_BALL) break } if (!hit) hit = { t, x: b.x, y: b.y, v: speed * .9, vx: b.vx, vy: b.vy, vz: b.vz, short: true }; pts.hit = hit; if (hit.short) { vy += .5; continue } const ex = to.x - hit.x, ey = to.y - hit.y; if (Math.abs(ex) + Math.abs(ey) < .002) break; vx += ex / hit.t; vy += ey / hit.t }
  pts.dt = dt; pts.v0 = { vx, vy }; return pts }
export function pathAt(p, t, o = {}) { const i = clamp(t / p.dt, 0, p.length - 1), a = Math.floor(i), b = Math.min(p.length - 1, a + 1), u = i - a; o.x = lerp(p[a][1], p[b][1], u); o.y = lerp(p[a][2], p[b][2], u); o.z = lerp(p[a][3], p[b][3], u); return o }

// ---- a ball off the bat, followed until it stops, leaves the park, or 12 seconds pass. Sampled 60 times a second.
export function batted({ x = 0, y = .9, z = -.4, ev, la, spray, back = 1, side = 0 }) {
  const c = Math.cos(la), h = Math.max(-.5, Math.min(1.35, .30 + la * 1.2)) * back; const b = { x, y, z, vx: Math.sin(spray) * c * ev, vy: Math.sin(la) * ev, vz: -Math.cos(spray) * c * ev, sx: Math.cos(spray) * h, sy: -side, sz: Math.sin(spray) * h }; return follow(b) }
export function follow(b, max = 12) {
  const S = [], dt = 1 / 240; let t = 0, landed = null, hr = false, wall = null, roll = false, stop = 0, out = false; S.push([0, b.x, b.y, b.z, 0]);
  for (let n = 1; t < max; n++) {
    const px = b.x, pz = b.z, py = b.y; if (!roll) fly(b, dt); else { const v = Math.hypot(b.vx, b.vz), g = (inDirt(b.x, b.z) ? 2.6 : 3.7) * dt; const k = v > g ? (v - g) / v : 0; b.vx *= k; b.vz *= k; b.x += b.vx * dt; b.z += b.vz * dt; b.y = ground(b.x, b.z) + R_BALL; if (v < .15 && ++stop > 60) break } t += dt;
    const gy = ground(b.x, b.z) + R_BALL; if (!roll && b.y < gy && !out) { b.y = gy; if (!landed) landed = { t, x: b.x, z: b.z, i: Math.floor(n / 4) }; const e = inDirt(b.x, b.z) ? .50 : .42; b.vy = -b.vy * e; const f = inDirt(b.x, b.z) ? .86 : .76; b.vx *= f; b.vz *= f; b.sx *= .3; b.sz *= .3; b.sy *= .3; if (b.vy < .55) { roll = true; b.vy = 0 } }
    const a = angleOf(b.x, b.z), r = Math.hypot(b.x, b.z), F = fence(a) - .25; if (r > F && !out) { const top = wallH(a); const pr = Math.hypot(px, pz), over = b.y > top; if (over && !(landed && Math.abs(a) <= Math.PI / 4 && !wall && b.y < top)) { out = true; if (!wall) wall = { t, x: b.x, y: b.y, z: b.z, over: true }; hr = !landed && Math.abs(a) <= Math.PI / 4; } else { if (!wall) wall = { t, x: b.x, y: b.y, z: b.z, over: false }; const nx = -b.x / r, nz = -b.z / r, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.42 * vn * nx; b.vz -= 1.42 * vn * nz; b.vx *= .8; b.vz *= .8 } b.x = px * (F - .05) / Math.max(pr, F - .05); b.z = pz * (F - .05) / Math.max(pr, F - .05) } }
    if (n % 4 === 0) S.push([t, b.x, b.y, b.z, landed ? 1 : 0]); if (out && b.y < (hr ? -1 : 1.2) || out && t - wall.t > 3) break }
  if (S[S.length - 1][0] < t) S.push([t, b.x, b.y, b.z, landed ? 1 : 0]); S.landed = landed; S.hr = hr; S.wall = wall; S.out = out; S.end = t; S.dist = carry(S, landed, wall); return S }
const carry = (S, l, w) => { if (l && !(w && w.over && w.t < l.t)) return Math.hypot(l.x, l.z); const e = S[S.length - 1]; if (!w) return Math.hypot(e[1], e[3]); // extend the arc down to field level
  let i = S.findIndex(s => s[0] >= w.t); if (i < 1) i = S.length - 1; const a = S[Math.max(0, i - 3)], b = S[Math.min(S.length - 1, i)]; const vt = b[0] - a[0] || .05, vh = (Math.hypot(b[1], b[3]) - Math.hypot(a[1], a[3])) / vt, vy = (b[2] - a[2]) / vt; const tt = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, b[2]))) / G; return Math.hypot(b[1], b[3]) + vh * tt * .86 };
export const inDirt = (x, z) => { const d = Math.hypot(x, z - MOUND_Z); if (d < 2.75) return true; if (Math.hypot(x, z) < 3.96) return true; if (Math.hypot(x, z - MOUND_Z) > 28.96 || z > 1.2 || !isFair(x * .96, z - 1.0)) return false; const u = Math.abs(x) + Math.abs(z + K); return u > K - 1.0 && z < -5.5 }; // skinned infield outside the grass square
export function sampleAt(S, t, o = {}) { const i = clamp(t * 60, 0, S.length - 1), a = Math.floor(i), b = Math.min(S.length - 1, a + 1), u = i - a; o.x = lerp(S[a][1], S[b][1], u); o.y = lerp(S[a][2], S[b][2], u); o.z = lerp(S[a][3], S[b][3], u); return o }
// a throw that arrives at a point: launch speed v, solved for the flattest arc
export function throwArc(from, to, v) { const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || .01, vh = v * .97, T = d / vh * 1.04; return { from: { ...from }, to: { ...to }, T, vy: (to.y - from.y) / T + G * T / 2 } }
export const arcAt = (a, t, o = {}) => { const u = clamp(t / a.T, 0, 1); o.x = lerp(a.from.x, a.to.x, u); o.z = lerp(a.from.z, a.to.z, u); o.y = a.from.y + a.vy * u * a.T - G * (u * a.T) ** 2 / 2; return o };
