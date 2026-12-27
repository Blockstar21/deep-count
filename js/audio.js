// The sound of the park. Bats, gloves, crowds and the umpire's calls are recordings (licenses/SOUNDS.md says whose); this file loads them,
// picks one, and places it: how loud, how far away, and what the crowd is doing underneath.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, DIR = 'assets/snd/';
const SET = { bat: ['bat1', 'bat2', 'bat3', 'bat4'], big: ['big1', 'big2', 'big3'], tip: ['tip1', 'tip2'], mitt: ['mitt1', 'mitt2', 'mitt3', 'mitt4'], glove: ['glove1', 'glove2', 'glove3'], swish: ['swish1', 'swish2', 'swish3'], wall: ['wall1', 'wall2'], turf: ['turf1', 'turf2'], dirt: ['dirt1', 'dirt2'], boom: ['boom1', 'boom2'], clap: ['clap1', 'clap2'], cheer: ['cheer1', 'cheer2', 'cheer3'], hr: ['hr1', 'hr2'], groan: ['groan1', 'groan2', 'ooh', 'let'], organ: ['organ1', 'organ2', 'organ3', 'organ4'], strike: ['strike1', 'strike2', 'strike3'], k: ['k1', 'k2'], out: ['out1', 'out2', 'out3'] };
const LOOPS = { bed1: 11, bed2: 23, live: 19 }, ONE = ['rise', 'beat', 'foul', 'play', 'sing', 'win'], FILES = [...Object.values(SET).flat(), ...Object.keys(LOOPS), ...ONE];
export class Sound {
  constructor() { this.on = true; this.vol = .85; this.c = null; this.cr = .06; this.raw = {}; this.buf = {}; this.was = {}; this.log = null }
  load() { // fetched while the park loads, so the first pitch already has its sounds. The bat and the glove come first
    if (this.got || typeof fetch !== 'function') return; this.got = true; const q = FILES.slice(), next = async () => { while (q.length) { const n = q.shift(); try { const r = await fetch(DIR + n + '.mp3'); if (r.ok) { this.raw[n] = await r.arrayBuffer(); this.open(n) } } catch (_) { } } }; for (let i = 0; i < 4; i++) next() }
  open(n) { // turn a file into something that can be played. Encoders leave a sliver of silence at the front, so find where the sound begins
    const c = this.c, r = this.raw[n]; if (!c || !r || this.buf[n]) return; this.buf[n] = {}; const ok = b => { const d = b.getChannelData(0), loop = LOOPS[n]; let m = 0; for (let i = 0; i < Math.min(d.length, b.sampleRate); i++) m = Math.max(m, Math.abs(d[i])); let i = 0; const e = loop ? .002 : m * .03; while (i < d.length && Math.abs(d[i]) < e) i++; this.buf[n] = { b, on: Math.max(0, i / b.sampleRate - (loop ? 0 : .002)) }; delete this.raw[n]; if (loop) this.bed(n) }; try { const p = c.decodeAudioData(r, ok, () => { }); p?.catch?.(() => { }) } catch (_) { } }
  start() { // the first touch or key press is what lets a browser make sound
    if (this.c) { if (this.c.state === 'suspended') this.c.resume().catch(() => { }); return } const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return; try { const c = this.c = new A(), m = this.m = c.createGain(); m.gain.value = this.on ? this.vol : 0; const cp = c.createDynamicsCompressor(); cp.threshold.value = -9; cp.ratio.value = 5; cp.attack.value = .002; cp.release.value = .16; m.connect(cp); cp.connect(c.destination); this.crowd = {}; for (const n in LOOPS) { const g = this.crowd[n] = c.createGain(); g.gain.value = 0; g.connect(m) } this.load(); for (const n of FILES) this.open(n) } catch (_) { this.c = null } }
  bed(n) { const c = this.c, q = this.buf[n], s = c.createBufferSource(); s.buffer = q.b; s.loop = true; s.loopStart = q.on + .02; s.loopEnd = Math.min(q.b.duration, s.loopStart + LOOPS[n]); s.connect(this.crowd[n]); s.start(0, s.loopStart + Math.random() * LOOPS[n] * .9); this.level(1.2) }
  // play one sound. g loudness, r speed and pitch, at seconds from now, pan -1 to 1, far 0 to 1 (duller with distance)
  play(n, { g = 1, r = 1, at = 0, pan = 0, far = 0 } = {}) { this.log?.push([n, g, r, at, pan, far]); const c = this.c, q = this.buf[n]; if (!c || !q?.b || !(g > 0)) return null; const s = c.createBufferSource(), v = c.createGain(), t = c.currentTime + at; s.buffer = q.b; s.playbackRate.value = r; v.gain.value = g; let o = s; if (far > .05) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 * Math.pow(.16, far); o.connect(f); o = f } if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -.8, .8); o.connect(p); o = p } o.connect(v); v.connect(this.m); s.start(t, q.on); s.onended = () => { try { v.disconnect() } catch (_) { } }; return v }
  pick(k) { const L = SET[k]; let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === this.was[k]) i = (i + 1) % L.length; this.was[k] = i; return L[i] } // never the same one twice in a row
  any(k, o = {}, wob = .04) { return this.play(this.pick(k), { ...o, r: (o.r || 1) * (1 + (Math.random() - .5) * wob * 2) }) }
  // ---- the crowd: a steady murmur, and a livelier layer that comes up when the game gets tight
  setCrowd(k, tc = .8) { this.cr = k; this.level(tc) }
  tense(k) { this.tn = clamp(k, 0, 1); this.level(1.4) }
  level(tc) { if (!this.crowd) return; const t = this.c.currentTime, k = this.cr / .06, n = this.tn || 0; this.crowd.bed1.gain.setTargetAtTime(.54 * k, t, tc); this.crowd.bed2.gain.setTargetAtTime(.26 * k, t, tc); this.crowd.live.gain.setTargetAtTime((.06 + .36 * n) * Math.min(1, k), t, tc) }
  react(n, g, k, len) { // one crowd reaction at a time: a bigger one takes over, a smaller one waits its turn
    const c = this.c, now = c ? c.currentTime : 0, p = this.cur; if (p && now < p.end && k <= p.k) return; if (p?.v && now < p.end + 3) p.v.gain.setTargetAtTime(0, now, .35); this.cur = { v: this.play(n, { g, r: 1 + (Math.random() - .5) * .05 }), k, end: now + len } }
  roar(k = 1) { k < .3 ? this.react(this.pick('clap'), .22 + k * .5, k, .8) : k < .55 ? this.react(Math.random() < .5 ? this.pick('clap') : this.pick('cheer'), .34 + k * .3, k, 1.2) : k < .95 ? this.react(this.pick('cheer'), .52 + k * .34, k, 1.8) : this.react(this.pick('hr'), 1, k, 6) }
  rise() { this.react('rise', .62, .3, .6) } // everyone gets up to watch a ball that is hit deep
  groan() { this.react(this.pick('groan'), .5, .6, 1.4) }
  sigh() { this.react('let', .42, .5, 1.2) } // a long fly, caught
  rhythm() { this.play('beat', { g: .34 }) } // clapping for the strikeout
  // ---- the ball. o is where it happened, from Game.near()
  bat(q = 1, o) { if (q <= .01) return this.tip(); q > .62 ? this.any('big', { g: .72 + q * .28, ...o }) : this.any('bat', { g: .42 + q * .7, r: .93 + q * .1, ...o }) }
  tip() { this.any('tip', { g: .5 }) }
  mitt(k = 1, o) { this.any('mitt', { g: .85 * k, ...o }) } glove(k = 1, o) { this.any('glove', { g: .7 * k * (o?.g ?? 1), pan: o?.pan, far: o?.far }) }
  whoosh(k = 1) { this.any('swish', { g: k > .8 ? .42 * k : .20 * k, r: k > .8 ? 1 : .85 }, .08) }
  bounce(k = 1, o) { this.any('turf', { g: .5 * k * (o?.g ?? 1), pan: o?.pan, far: o?.far }, .1) } wall(o) { this.any('wall', { g: .9 * (o?.g ?? 1), pan: o?.pan, far: o?.far }) } dirt(o) { this.any('dirt', { g: .55 * (o?.g ?? 1), pan: o?.pan }, .08) }
  // ---- the umpire. near: he is right behind you, or out at the far end of the pitch
  umpStrike(k = 1) { this.any('strike', { g: .62 * k }, .02) } umpK(k = 1) { this.any('k', { g: .72 * k }, .02) } umpOut(o) { this.any('out', { g: .62 * (o?.g ?? 1), pan: o?.pan, far: o?.far }, .025) } umpFoul(k = 1) { this.play('foul', { g: .5 * k }) } umpPlay() { this.play('play', { g: .55 }) }
  organ(k = 0) { const c = this.c, t = c ? c.currentTime : 0; if (this.og > t) return; this.og = t + 4; this.play(SET.organ[k % 4], { g: .30 }) } sing() { if (this.c) this.og = this.c.currentTime + 9; this.play('sing', { g: .34 }) }
  fanfare() { if (this.c) this.og = this.c.currentTime + 6; this.play('win', { g: .36, at: .9 }) } boom(at = 0) { this.any('boom', { g: .5, at, far: .2 }, .12) }
  // ---- menus: a finger on leather, nothing that beeps
  ui() { this.play('glove3', { g: .13, r: 1.55 }) } ok() { this.play('mitt3', { g: .30, r: 1.1 }) } back() { this.play('glove1', { g: .13, r: 1.2 }) }
  master(on, vol = this.vol) { this.on = on; this.vol = vol; if (this.c) this.m.gain.setTargetAtTime(on ? vol : 0, this.c.currentTime, .05) } }
