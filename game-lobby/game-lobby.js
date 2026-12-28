// Game Lobby Kit, version 1 (2026-12-27)
// Friends join the same lobby by opening a link. Plain ES module, no build step. README.md is the guide.
//
//   import { createLobby } from './game-lobby/game-lobby.js';
//   import { lobbyConfig } from './game-lobby/lobby-config.js';
//   const lobby = createLobby({ gameId: 'hole-it', gameName: 'Hole It', url: 'https://…/hole-it/', maxPlayers: 2, config: lobbyConfig });
//   menuEl.appendChild(lobby.button());
//   lobby.on('start', ({ players, me, isHost, seed }) => startMatch());
//   lobby.on('message', (data, fromId) => handle(data, fromId));
//
// The host's device is the hub: friends talk to the host, and the host passes things on.
// Lobbies open only by link or code. There is no list of lobbies and no chat.

const KIT = 1;
const ALPHA = 'BCDFGHJKLMNPQRSTVWXZ';            // no vowels (no accidental words), no look-alikes
const CODE_LEN = 6;
const MAX_TEXT = 60000;                          // characters in one message
const PING_MS = 2000, QUIET_MS = 10000;

export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12);
const goodCode = c => c.length === CODE_LEN && [...c].every(x => ALPHA.includes(x));
const rnd = (alphabet, n) => { const out = []; while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - 256 % alphabet.length && out.length < n) out.push(alphabet[b % alphabet.length]); return out.join(''); };
const secret = () => rnd('abcdefghijkmnpqrstuvwxyz23456789', 24);
const wait = ms => new Promise(r => setTimeout(r, ms));
const store = (() => { try { return window.sessionStorage; } catch { return null; } })();
const keep = (() => { try { return window.localStorage; } catch { return null; } })();
const read = (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } };
const write = (s, k, v) => { try { v === null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };

const RUDE = /(f+u+c+k|s+h+[i1]+t(?!a)|b[i1]tch|c+u+n+t(?!h)|n[i1]gg|f[a4]gg[o0]|wh[o0]re|assh[o0])/i, RUDE_WORD = /(^|[^\p{L}])(dicks?|cocks?|rape[drs]?|rapist|sluts?|porno?|nazis?|fags?|kkk|hitler)($|[^\p{L}])/iu;
/** Makes a typed name safe to show: letters, numbers and simple marks only, no links or phone numbers, 14 characters. */
export function cleanName(s) {
  let n = String(s == null ? '' : s).normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} '_-]/gu, '').replace(/\d{5,}/g, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim();
  n = [...n].slice(0, 14).join('').trim();
  return RUDE.test(n.replace(/[\s'_-]/g, '')) || RUDE_WORD.test(n) ? '' : n;
}

function onClaudePage() {
  const h = location.hostname;
  return /(^|\.)claude\.(ai|site)$|claudeusercontent\.com$/.test(h);
}

// ---------------------------------------------------------------------------------------------------------------
// Ways to connect. Each gives "links": { send(text, fast), close(), onmessage, onclose }.

let peerLoading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return peerLoading ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = new URL('./peerjs.min.js', import.meta.url).href;
    s.onload = ok; s.onerror = () => { peerLoading = null; no(why('unreachable')); };
    document.head.appendChild(s);
  });
}
const why = code => Object.assign(new Error(code), { code });

function peerOptions(cfg, token) {
  const o = { debug: 0, ...(cfg.matchmaker || {}) };
  if (token) o.token = token;
  if (cfg.iceServers) o.config = { iceServers: cfg.iceServers, sdpSemantics: 'unified-plan' };
  return o;
}

// Wraps one phone-to-phone connection. Adds a second "fast" lane that skips lost messages, for positions.
function directLink(conn) {
  const link = { onmessage: null, onclose: null, dead: false };
  let fast = null;
  const got = d => { if (typeof d === 'string' && d.length <= MAX_TEXT + 500) link.onmessage?.(d); };
  const end = () => { if (link.dead) return; link.dead = true; link.onclose?.(); };
  conn.on('data', got); conn.on('close', end); conn.on('error', end);
  try {
    const pc = conn.peerConnection;
    fast = pc.createDataChannel('fast', { negotiated: true, id: 101, ordered: false, maxRetransmits: 0 });
    fast.onmessage = e => got(e.data);
    pc.addEventListener('connectionstatechange', () => { if (/failed|closed/.test(pc.connectionState)) end(); });
  } catch { fast = null; }
  link.send = (text, quick) => {
    if (link.dead) return;
    try {
      if (quick && fast && fast.readyState === 'open') { if (fast.bufferedAmount < 65536) fast.send(text); return; }
      conn.send(text);
    } catch { /* closing */ }
  };
  link.close = () => { link.dead = true; try { conn.close(); } catch { /* already */ } };
  return link;
}

const peerId = (game, code) => 'lobby-' + game + '-' + code;

function directHost(cfg, game, code, token, onLink) {
  let peer = null, closed = false, retry = 0, timer = 0;
  const t = {
    online: false,
    async open(resuming) {
      if (!window.RTCPeerConnection) throw why('unsupported');
      await loadPeer();
      const until = Date.now() + (resuming ? 25000 : 0);
      for (;;) {
        try { await start(); return; }
        catch (e) { if (closed) throw e; if (e.code === 'taken' && Date.now() < until) { await wait(1500); continue; } throw e; }
      }
    },
    wake() { if (peer && !closed && (peer.disconnected || peer.destroyed)) again(0); },
    close() { closed = true; clearTimeout(timer); try { peer?.destroy(); } catch { /* */ } }
  };
  function start() {
    return new Promise((ok, no) => {
      const p = peer = new window.Peer(peerId(game, code), peerOptions(cfg, token));
      const late = setTimeout(() => { no(why('unreachable')); try { p.destroy(); } catch { /* */ } }, 15000);
      p.on('open', () => { clearTimeout(late); t.online = true; retry = 0; ok(); });
      p.on('connection', c => { c.on('open', () => onLink(directLink(c))); });
      p.on('error', e => { clearTimeout(late); no(why(e.type === 'unavailable-id' ? 'taken' : 'unreachable')); if (e.type !== 'peer-unavailable' && t.online) again(); });
      p.on('disconnected', () => { if (t.online) again(); });
    });
  }
  // The matchmaker is only needed to let new people in. If it drops us, sign in again under the same code.
  function again(delay = Math.min(15000, 1000 * 2 ** retry++)) {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (closed) return;
      if (peer.destroyed) start().catch(() => again());
      else if (peer.disconnected) { try { peer.reconnect(); } catch { again(); } }
    }, delay);
  }
  return t;
}

async function directJoin(cfg, game, code, signal) {
  if (!window.RTCPeerConnection) throw why('unsupported');
  await loadPeer();
  return new Promise((ok, no) => {
    const p = new window.Peer('player-' + secret(), peerOptions(cfg));
    let link = null;
    const fail = c => { clearTimeout(late); if (link) return; no(why(c)); try { p.destroy(); } catch { /* */ } };
    const late = setTimeout(() => fail('unreachable'), 15000);
    signal.onabort = () => fail('cancelled');
    p.on('error', e => fail(e.type === 'peer-unavailable' ? 'not-found' : 'unreachable'));
    p.on('open', () => {
      if (link) return;
      const c = p.connect(peerId(game, code), { reliable: true, serialization: 'raw' });
      c.on('error', () => fail('unreachable'));
      c.on('open', () => {
        clearTimeout(late);
        link = directLink(c);
        const shut = link.close; link.close = () => { shut(); setTimeout(() => p.destroy(), 200); };
        p.disconnect();                                 // introduced: the matchmaker isn't needed any more
        ok(link);
      });
    });
  });
}

function serverSocket(cfg, hello, handlers) {
  return new Promise((ok, no) => {
    if (!/^wss?:\/\//.test(cfg.serverUrl || '')) return no(why('unreachable'));
    let ws, ready = false;
    try { ws = new WebSocket(cfg.serverUrl.replace(/\/+$/, '') + '/lobby'); } catch { return no(why('unreachable')); }
    const late = setTimeout(() => { no(why('unreachable')); ws.close(); }, 12000);
    ws.onopen = () => ws.send(JSON.stringify(hello));
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (ready) return handlers.message(m, ws);
      clearTimeout(late);
      if (m.t === 'ok') { ready = true; ok(ws); } else { no(why(String(m.why || 'unreachable'))); ws.close(); }
    };
    ws.onclose = ws.onerror = () => { clearTimeout(late); no(why('unreachable')); if (ready) { ready = false; handlers.close(); } };
  });
}

function serverHost(cfg, game, code, token, onLink) {
  let ws = null, closed = false, retry = 0, timer = 0;
  const links = new Map();
  const drop = () => { ws = null; for (const l of links.values()) { l.dead = true; l.onclose?.(); } links.clear(); };
  const handlers = {
    message(m) {
      if (m.t === 'in') {
        const link = { onmessage: null, onclose: null, dead: false,
          send: text => { if (!link.dead && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'm', c: m.c, d: text })); },
          close: () => { link.dead = true; links.delete(m.c); if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'drop', c: m.c })); } };
        links.set(m.c, link); onLink(link);
      } else if (m.t === 'm') links.get(m.c)?.onmessage?.(m.d);
      else if (m.t === 'out') { const l = links.get(m.c); links.delete(m.c); if (l) { l.dead = true; l.onclose?.(); } }
    },
    close() { drop(); again(); }
  };
  const t = {
    online: false,
    async open() { ws = await serverSocket(cfg, { t: 'host', game, code, secret: token }, handlers); t.online = true; retry = 0; },
    wake() { if (!ws && !closed) again(0); },
    close() { closed = true; clearTimeout(timer); if (ws?.readyState === 1) { ws.send('{"t":"end"}'); ws.close(); } }
  };
  function again(delay = Math.min(15000, 1000 * 2 ** retry++)) {
    if (closed || !t.online) return;
    clearTimeout(timer); timer = setTimeout(() => { if (!closed && !ws) t.open().catch(() => again()); }, delay);
  }
  return t;
}

async function serverJoin(cfg, game, code, signal) {
  const link = { onmessage: null, onclose: null, dead: false };
  const ws = await serverSocket(cfg, { t: 'join', game, code }, {
    message: m => { if (m.t === 'm') link.onmessage?.(m.d); },
    close: () => { if (!link.dead) { link.dead = true; link.onclose?.(); } }
  });
  if (signal.aborted) { ws.close(); throw why('cancelled'); }
  link.send = text => { if (!link.dead && ws.readyState === 1) ws.send(JSON.stringify({ t: 'm', d: text })); };
  link.close = () => { link.dead = true; ws.close(); };
  return link;
}

const useDirect = cfg => cfg.mode !== 'server';
const useServer = cfg => cfg.mode !== 'direct' && !!cfg.serverUrl;

function openHost(cfg, game, code, token, onLink) {
  const list = [];
  if (useDirect(cfg)) list.push(directHost(cfg, game, code, token, onLink));
  if (useServer(cfg)) list.push(serverHost(cfg, game, code, token, onLink));
  if (!list.length) list.push(serverHost(cfg, game, code, token, onLink));
  return {
    async open(resuming) {
      const r = await Promise.allSettled(list.map(t => t.open(resuming)));
      if (r.some(x => x.status === 'fulfilled' ) && !r.some(x => x.reason?.code === 'taken')) return;
      list.forEach(t => t.close());
      throw r.find(x => x.reason?.code === 'taken')?.reason || r[0].reason;
    },
    wake: () => list.forEach(t => t.wake()),
    close: () => list.forEach(t => t.close())
  };
}
async function openJoin(cfg, game, code, signal) {
  if (!useServer(cfg)) return directJoin(cfg, game, code, signal);
  if (!useDirect(cfg)) return serverJoin(cfg, game, code, signal);
  let first;
  try { return await directJoin(cfg, game, code, signal); } catch (e) { if (signal.aborted) throw e; first = e; }
  try { return await serverJoin(cfg, game, code, signal); }
  catch (e) { throw e.code === 'unreachable' ? first : e; }
}

// ---------------------------------------------------------------------------------------------------------------
// The lobby itself.

export function createLobby(options) {
  const o = {
    minPlayers: 2, maxPlayers: 2, protocol: 1, allowLateJoin: false, needReady: true,
    holdSeconds: 45, linkWaitSeconds: 60, codeWaitSeconds: 12, autoJoin: true, resume: true, toasts: true,
    settings: {}, theme: {}, config: { mode: 'direct' }, ...options
  };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.gameId || '')) throw new Error('createLobby needs a gameId in lower case, like "hole-it"');
  const SAVE = 'game-lobby.' + o.gameId, NAME = 'game-lobby.name';
  const cfg = o.config;
  const handlers = {};
  const emit = (type, ...a) => { for (const f of [...(handlers[type] || [])]) try { f(...a); } catch (e) { console.error('lobby "' + type + '" handler', e); } };

  let phase = 'idle';            // idle, connecting, lobby, playing
  let role = null, code = '', token = '', meId = null;
  let players = [], settings = { ...o.settings }, startInfo = null;
  let transport = null, link = null, abort = null, offset = 0, bestRtt = 1e9, heard = 0;
  let seats = new Map(), banned = new Set(), beat = 0, lastBeat = 0, run = 0, reconnecting = false, startedHere = false;
  let myName = cleanName(read(keep, NAME) || '');

  const isHost = () => role === 'host';
  const me = () => players.find(p => p.id === meId) || null;
  const base = () => {
    if (/^https?:\/\//.test(o.url || '')) return o.url;
    if (onClaudePage() || window.top !== window.self) return '';
    return location.origin + location.pathname;
  };
  const linkFor = c => { const u = new URL(base()); u.searchParams.set('lobby', c); return u.href; };

  /** Can friends play from this page? { ok } or { ok:false, why:'claude-page' | 'unsupported' } */
  function available() {
    if (onClaudePage()) return { ok: false, why: 'claude-page' };
    let framed = true; try { framed = window.top !== window.self; } catch { /* other site's frame */ }
    if (framed && !o.allowInFrame) return { ok: false, why: 'claude-page' };
    if (useDirect(cfg) && !useServer(cfg) && !window.RTCPeerConnection) return { ok: false, why: 'unsupported' };
    return { ok: true };
  }

  const pub = s => ({ id: s.id, name: s.name, isHost: s.id === 0, ready: s.ready, away: !s.link && s.id !== 0, ping: s.ping | 0, data: s.data || {} });
  function setPhase(p) { if (phase !== p) { phase = p; emit('phase', p); } }
  function changed() { emit('players', players); ui.draw(); }

  function saveSession() {
    write(store, SAVE, role ? { role, code, token, at: Date.now(), seats: isHost() ? [...seats.values()].filter(s => s.id).map(s => ({ id: s.id, name: s.name, token: s.token, dev: s.dev })) : undefined, banned: isHost() ? [...banned] : undefined } : null);
  }

  // A random mark for this device and this lobby only, so "Remove" sticks. It says nothing about the player.
  function deviceKey() {
    const k = 'game-lobby.device.' + o.gameId, had = read(keep, k);
    if (had?.code === code) return had.id;
    const id = secret(); write(keep, k, { code, id }); return id;
  }

  function reset() {
    run++;
    clearInterval(beat); beat = 0;
    abort?.abort(); abort = null;
    const t = transport, l = link; transport = null; link = null;
    if (l) { l.onclose = l.onmessage = null; }
    role = null; code = ''; token = ''; meId = null; players = []; seats = new Map(); banned = new Set(); startInfo = null;
    reconnecting = false; startedHere = false; offset = 0; bestRtt = 1e9; settings = { ...o.settings };
    setPhase('idle');
    return { t, l };
  }
  function finish(reason, quiet) {
    const was = phase, { t, l } = reset();
    write(store, SAVE, null);
    setTimeout(() => { t?.close(); l?.close(); }, 250);           // lets the last message out first
    if (was !== 'idle') emit('closed', reason);
    if (!quiet) ui.fail(reason);
    ui.draw();
  }

  // ---------- host ----------
  async function create(resume) {
    const ok = available(); if (!ok.ok) { ui.fail(ok.why); return false; }
    if (role) await leave();
    const mine = ++run;
    setPhase('connecting'); role = 'host'; meId = 0; ui.draw();
    token = resume?.token || secret();
    for (let tries = 0; ; tries++) {
      code = resume?.code || rnd(ALPHA, CODE_LEN);
      transport = openHost(cfg, o.gameId, code, token, l => hostLink(l, mine));
      try { await transport.open(!!resume); break; }
      catch (e) {
        if (mine !== run) return false;
        if (e.code === 'taken' && !resume && tries < 4) continue;
        finish(resume ? 'expired' : e.code); return false;
      }
    }
    if (mine !== run) return false;
    seats.set(0, { id: 0, name: myName || 'Player 1', ready: true, data: {}, token });
    for (const b of resume?.banned || []) banned.add(b);
    for (const s of resume?.seats || []) seats.set(s.id, { ...s, ready: false, data: {}, link: null, gone: Date.now() });
    setPhase('lobby'); startBeat(); share();
    return true;
  }

  function hostLink(l, mine) {
    if (mine !== run) return l.close();
    let seat = null, count = 0, slot = 0;
    const early = setTimeout(() => { if (!seat) l.close(); }, 10000);
    const refuse = w => { l.send(JSON.stringify({ k: 'no', why: w })); setTimeout(() => l.close(), 400); };
    l.onmessage = text => {
      if (mine !== run || text.length > MAX_TEXT + 500) return;
      const now = Date.now();
      if (now - slot > 1000) { slot = now; count = 0; }
      if (++count > 600) { l.close(); if (seat && seat.link === l) dropped(seat); return; }   // flood guard
      let m; try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (!seat) {
        if (m.k !== 'hello') return;
        clearTimeout(early);
        if (m.v !== KIT || m.pv !== o.protocol) return refuse('version');
        const tk = String(m.token || '').slice(0, 64), dev = String(m.dev || '').slice(0, 64);
        if (banned.has(dev)) return refuse('removed');
        let s = tk && [...seats.values()].find(x => x.id && x.token === tk);
        const back = !!s;
        if (!s) {
          if (phase === 'playing' && !o.allowLateJoin) return refuse('started');
          if (seats.size >= o.maxPlayers) return refuse('full');
          let id = 1; while (seats.has(id)) id++;
          s = { id, name: '', ready: false, data: {}, token: tk }; seats.set(id, s);
        } else if (s.link) { const old = s.link; s.link = null; old.onclose = null; old.send(JSON.stringify({ k: 'end', why: 'replaced' })); setTimeout(() => old.close(), 400); }
        s.name = uniqueName(cleanName(m.name) || s.name || 'Player ' + (s.id + 1), s.id);
        if (m.data) s.data = smallData(m.data);
        s.dev = dev; s.link = l; s.heard = now; s.gone = 0; seat = s;
        l.send(JSON.stringify({ k: 'welcome', id: s.id, start: phase === 'playing' ? startInfo : null }));
        share();
        emit(back ? 'back' : 'join', pub(s));
        if (o.toasts) toast(s.name + (back ? ' is back' : ' joined'));
        return;
      }
      seat.heard = now;
      hostGot(seat, m);
    };
    l.onclose = () => { if (seat && seat.link === l) dropped(seat); };
  }

  function hostGot(s, m) {
    if (m.k === 'p') s.link.send(JSON.stringify({ k: 'q', t: m.t, h: Date.now() }), true);
    else if (m.k === 'q') { const r = Date.now() - m.t; if (r >= 0 && r < 60000) s.ping = s.ping ? Math.round(s.ping * 0.7 + r * 0.3) : r; }
    else if (m.k === 'ready') { s.ready = !!m.on; share(); }
    else if (m.k === 'name') { const n = cleanName(m.name); if (n) { s.name = uniqueName(n, s.id); share(); } }
    else if (m.k === 'data') { s.data = smallData(m.data); share(); }
    else if (m.k === 'bye') removeSeat(s, 'left');
    else if (m.k === 'm') {
      if (m.to === undefined || m.to === 0) return emit('message', m.d, s.id);
      const out = JSON.stringify({ k: 'm', d: m.d, f: s.id });
      for (const x of seats.values()) if (x.link && x !== s && (m.to === 'all' || m.to === x.id)) x.link.send(out, !!m.q);
      if (m.to === 'all') emit('message', m.d, s.id);
    }
  }
  const smallData = d => { try { return d && typeof d === 'object' && JSON.stringify(d).length <= 2000 ? d : {}; } catch { return {}; } };
  function uniqueName(n, id) { let out = n, i = 2; while ([...seats.values()].some(s => s.id !== id && s.name === out)) out = [...n].slice(0, 12).join('') + ' ' + i++; return out; }

  function dropped(s) {
    s.link = null; s.gone = Date.now(); s.ready = false; share();
    emit('away', pub(s));
    if (o.toasts) toast(s.name + ' dropped. Holding the spot');
  }
  function removeSeat(s, reason) {
    const l = s.link; s.link = null; seats.delete(s.id);
    if (l) { l.onclose = null; setTimeout(() => l.close(), 300); }
    share(); emit('left', pub(s), reason);
    if (o.toasts) toast(s.name + (reason === 'removed' ? ' was removed' : ' left'));
  }
  function share() {
    if (!isHost()) return;
    players = [...seats.values()].sort((a, b) => a.id - b.id).map(pub);
    toGuests({ k: 'state', players, settings, phase, max: o.maxPlayers });
    saveSession(); changed();
  }
  function toGuests(m, fast) { const text = JSON.stringify(m); for (const s of seats.values()) s.link?.send(text, fast); }

  // ---------- guest ----------
  async function join(rawCode, how = 'code') {
    const ok = available(); if (!ok.ok) { ui.fail(ok.why); return false; }
    const c = cleanCode(rawCode);
    if (!goodCode(c)) { ui.fail('bad-code'); return false; }
    if (role) await leave();
    const saved = read(store, SAVE);
    const mine = ++run;
    role = 'guest'; code = c; token = saved?.role === 'guest' && saved.code === c ? saved.token : secret();
    setPhase('connecting'); ui.draw();
    return attach(mine, (how === 'link' ? o.linkWaitSeconds : o.codeWaitSeconds) * 1000, false);
  }

  // Connects to the host and keeps trying until the time is up. Used for the first join and for dropped connections.
  async function attach(mine, ms, again) {
    const until = Date.now() + ms;
    for (let tries = 0; ; tries++) {
      let last = 'unreachable';
      try {
        abort = new AbortController();
        const l = await openJoin(cfg, o.gameId, code, abort.signal);
        if (mine !== run) { l.close(); return false; }
        const said = await greet(l);
        if (mine !== run) { l.close(); return false; }
        if (said.k === 'welcome') { welcome(l, said, again, mine); return true; }
        l.close(); finish(said.why || 'unreachable'); return false;
      } catch (e) { last = e.code || 'unreachable'; }
      if (mine !== run) return false;
      if (last === 'ended' || last === 'unsupported' || last === 'busy' || (last === 'not-found' && useServer(cfg) && !useDirect(cfg))) { finish(again ? 'host-lost' : last); return false; }
      if (Date.now() > until) { finish(again ? 'host-lost' : last === 'host-away' ? 'not-found' : last); return false; }
      ui.waiting(last);
      await wait(Math.min(3000, 600 + tries * 600));
      if (mine !== run) return false;
    }
  }
  function greet(l) {
    return new Promise((ok, no) => {
      const late = setTimeout(() => { no(why('unreachable')); l.close(); }, 8000);
      l.onmessage = text => { let m; try { m = JSON.parse(text); } catch { return; } if (m && (m.k === 'welcome' || m.k === 'no')) { clearTimeout(late); ok(m); } };
      l.onclose = () => { clearTimeout(late); no(why('unreachable')); };
      l.send(JSON.stringify({ k: 'hello', v: KIT, pv: o.protocol, name: myName, token, dev: deviceKey(), data: me()?.data }));
    });
  }
  function welcome(l, m, again, mine) {
    link = l; meId = m.id; heard = Date.now(); bestRtt = 1e9;
    l.onmessage = text => { if (mine === run && link === l) { heard = Date.now(); let x; try { x = JSON.parse(text); } catch { return; } guestGot(x); } };
    l.onclose = () => { if (mine === run && link === l) lost(mine); };
    saveSession(); startBeat();
    if (again) { reconnecting = false; emit('online'); if (o.toasts) toast('Back in the game'); }
    if (m.start) { if (!(again && startedHere)) begin(m.start, true); }
    else { if (phase === 'playing') { startInfo = null; startedHere = false; setPhase('lobby'); emit('end'); } else setPhase('lobby'); }
    ui.draw();
  }
  function lost(mine) {
    link = null; if (reconnecting) return;
    reconnecting = true; emit('offline'); ui.draw();
    if (o.toasts) toast('Lost the host. Trying to get back in');
    attach(mine, o.holdSeconds * 1000, true);
  }
  function guestGot(m) {
    if (m.k === 'state') {
      players = Array.isArray(m.players) ? m.players.map(p => ({ ...p, name: cleanName(p.name) || 'Player ' + (p.id + 1) })) : players;
      settings = m.settings || {}; changed(); emit('settings', settings);
    } else if (m.k === 'start') begin(m.info, false);
    else if (m.k === 'finish') { startInfo = null; startedHere = false; setPhase('lobby'); emit('end'); ui.draw(); }
    else if (m.k === 'p') link.send(JSON.stringify({ k: 'q', t: m.t }), true);
    else if (m.k === 'q') { const r = Date.now() - m.t; if (r >= 0 && r <= bestRtt + 5) { bestRtt = Math.min(bestRtt, r); offset = m.h + r / 2 - Date.now(); } }
    else if (m.k === 'end') finish(m.why || 'host-left');
    else if (m.k === 'm') emit('message', m.d, m.f);
  }

  // ---------- both ----------
  function begin(info, late) {
    startInfo = info; startedHere = true; setPhase('playing'); ui.close();
    emit('start', { players, me: me(), isHost: isHost(), seed: info.seed, settings: info.settings || settings, late });
  }

  // Heartbeat: notices silent drops, and forgives the gap when a phone was asleep.
  function startBeat() {
    clearInterval(beat); lastBeat = Date.now();
    beat = setInterval(() => {
      const now = Date.now(), slept = now - lastBeat > 6000; lastBeat = now;
      if (slept) wake();
      if (isHost()) {
        toGuests({ k: 'p', t: now }, true);
        for (const s of [...seats.values()]) {
          if (!s.id) continue;
          if (s.link && now - s.heard > QUIET_MS) { const l = s.link; l.onclose = null; dropped(s); l.close(); }
          else if (!s.link && now - s.gone > o.holdSeconds * 1000) removeSeat(s, 'lost');
        }
      } else if (link) {
        link.send(JSON.stringify({ k: 'p', t: now }), true);
        if (now - heard > QUIET_MS) { const l = link; l.onclose = null; l.close(); lost(run); }
      }
    }, PING_MS);
  }
  function wake() { const now = Date.now(); heard = now; for (const s of seats.values()) s.heard = now; transport?.wake(); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && role) wake(); });
  window.addEventListener('online', () => { if (role) transport?.wake(); });

  function send(data, opts = {}) {
    if (phase !== 'lobby' && phase !== 'playing') return false;
    const m = { k: 'm', d: data };
    if (isHost()) {
      m.f = 0; const text = JSON.stringify(m);
      if (text.length > MAX_TEXT) throw new Error('Lobby message too big: ' + text.length + ' characters, the limit is ' + MAX_TEXT);
      for (const s of seats.values()) if (s.link && (opts.to === undefined || opts.to === 'all' || opts.to === s.id)) s.link.send(text, !!opts.fast);
      return true;
    }
    if (!link) return false;
    if (opts.to !== undefined) m.to = opts.to;
    if (opts.fast) m.q = 1;
    const text = JSON.stringify(m);
    if (text.length > MAX_TEXT) throw new Error('Lobby message too big: ' + text.length + ' characters, the limit is ' + MAX_TEXT);
    link.send(text, !!opts.fast);
    return true;
  }
  function setName(n) {
    const c = cleanName(n); myName = c; write(keep, NAME, c || null);
    if (isHost() && seats.has(0)) { seats.get(0).name = uniqueName(c || 'Player 1', 0); share(); }
    else if (link && c) link.send(JSON.stringify({ k: 'name', name: c }));
    return c;
  }
  function setReady(on) { if (isHost()) return; link?.send(JSON.stringify({ k: 'ready', on: !!on })); }
  function setMine(data) { if (isHost()) { seats.get(0).data = smallData({ ...seats.get(0).data, ...data }); share(); } else link?.send(JSON.stringify({ k: 'data', data: { ...me()?.data, ...data } })); }
  function setSettings(s) { if (!isHost()) return; settings = { ...settings, ...s }; share(); emit('settings', settings); }
  function canStart() {
    if (!isHost() || phase !== 'lobby') return false;
    const here = players.filter(p => !p.away);
    return here.length >= o.minPlayers && here.length === players.length && (!o.needReady || here.every(p => p.ready));
  }
  function start() {
    if (!canStart()) return false;
    startInfo = { seed: crypto.getRandomValues(new Uint32Array(1))[0], settings };
    toGuests({ k: 'start', info: startInfo }); begin(startInfo, false); share();
    return true;
  }
  function end() {                                   // host: match over, everyone back to the lobby for another go
    if (!isHost() || phase !== 'playing') return;
    startInfo = null; startedHere = false; for (const s of seats.values()) s.ready = !s.id;
    setPhase('lobby'); toGuests({ k: 'finish' }); share(); emit('end');
  }
  function kick(id) {
    const s = seats.get(id); if (!isHost() || !s || !id) return;
    if (s.dev) banned.add(s.dev); s.link?.send(JSON.stringify({ k: 'end', why: 'removed' })); removeSeat(s, 'removed');
  }
  async function leave() {
    if (!role) return;
    if (isHost()) toGuests({ k: 'end', why: 'host-left' }); else link?.send(JSON.stringify({ k: 'bye' }));
    finish('left', true); await wait(300);
  }

  /** Share sheet on phones, copied link elsewhere, shown link as the last resort. */
  async function invite() {
    if (!code || !isHost() && !link) return 'none';
    const url = linkFor(code), data = { title: o.gameName, text: 'Join my ' + o.gameName + ' lobby', url };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try { await navigator.share(data); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
    }
    try { await navigator.clipboard.writeText(url); toast('Invite link copied'); return 'copied'; } catch { ui.showLink(url); return 'shown'; }
  }

  const api = {
    on(type, f) { (handlers[type] ||= []).push(f); return () => { handlers[type] = handlers[type].filter(x => x !== f); }; },
    create: () => create(), join: c => join(c), leave, start, end, send, invite, kick, setName, setReady, setMine, setSettings, canStart, available,
    open: () => ui.open(), close: () => ui.close(), button: opts => ui.button(opts),
    now: () => Date.now() + offset,
    get phase() { return phase; }, get code() { return code; }, get link() { return code ? linkFor(code) : ''; },
    get players() { return players; }, get me() { return me(); }, get isHost() { return isHost(); }, get settings() { return settings; },
    get offline() { return reconnecting; }, get panelOpen() { return ui.isOpen; }, get name() { return myName; }
  };
  const toast = msg => ui.toast(msg);
  const ui = makePanel(api, o, base);

  // Opened from an invite link: take the code out of the address, then go straight in.
  queueMicrotask(() => {
    const q = new URLSearchParams(location.search), asked = q.get('lobby');
    if (asked !== null) { const u = new URL(location.href); u.searchParams.delete('lobby'); try { history.replaceState(history.state, '', u); } catch { /* */ } }
    if (role) return;
    const saved = o.resume && read(store, SAVE), fresh = saved && Date.now() - saved.at < 30 * 60000;
    if (asked !== null && o.autoJoin) {
      const c = cleanCode(asked);
      if (fresh && saved.role === 'host' && saved.code === c) { ui.open(); create(saved); } else { ui.open(); join(c, 'link'); }
    } else if (fresh && available().ok) { ui.open(); saved.role === 'host' ? create(saved) : join(saved.code, 'link'); }
  });
  return api;
}

// ---------------------------------------------------------------------------------------------------------------
// The panel. It lives in its own shadow root, so the game's styles and this one never clash.

const SAYS = {
  'bad-code': ['Check the code', 'Codes are 6 letters.'],
  'not-found': ['No lobby there', 'The code may be wrong, or the host has closed the game. Ask for a new link.'],
  'full': ['That lobby is full', 'Ask the host to make room, or start your own.'],
  'started': ['They already started', 'Ask the host to send a new link after this match.'],
  'version': ['Different versions', 'One of you has an older copy of the game. Close it, open it again and retry.'],
  'removed': ['You were removed', 'The host took you out of this lobby.'],
  'replaced': ['Open somewhere else', 'You joined this lobby again in another tab or window.'],
  'host-left': ['The host left', 'That lobby is closed.'],
  'host-lost': ['Lost the host', 'Their game closed or went offline.'],
  'expired': ['That lobby is over', 'Make a new one and send a fresh link.'],
  'ended': ['That lobby is over', 'Ask for a new link.'],
  'busy': ['Too many tries', 'Wait a minute, then try again.'],
  'unreachable': ['Couldn’t connect', 'Check the internet on both devices. Some work and hotel networks block this, so try mobile data.'],
  'unsupported': ['This browser can’t do it', 'Open the game in Safari, Chrome or the Quest browser.'],
  'claude-page': ['Play with friends on the web', 'Lobbies only work at the game’s own web address.'],
  'taken': ['Try that again', 'That lobby code was in use.']
};

function makePanel(lobby, o, base) {
  const th = { accent: '#f2b33d', accentText: '#17130a', card: 'rgba(18,22,30,.985)', field: 'rgba(255,255,255,.09)', text: '#f6f7f9', muted: '#b3bac6', danger: '#ff8a7a', radius: '20px', backdrop: 'rgba(5,8,14,.62)', font: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif', ...o.theme };
  const vars = Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';');
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in n && k !== 'role' ? n[k] = v : n.setAttribute(k, v); n.append(...kids.filter(k => k != null)); return n; };
  let host = null, root = null, card = null, error = '', shown = '', wait = '', typed = '', backTo = null, padTimer = 0;
  const buttons = new Set();

  function mount() {
    if (host) return;
    host = el('div', { className: 'game-lobby-root' });
    root = host.attachShadow({ mode: 'open' });
    const css = el('style'); css.textContent = `
:host{all:initial;${vars}}*{box-sizing:border-box}
.back{position:fixed;inset:0;z-index:2147482000;display:none;overflow:auto;background:var(--backdrop);font:16px/1.4 var(--font);color:var(--text);padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));touch-action:pan-y}
.back.on{display:flex}.card{margin:auto;width:min(460px,100%);background:var(--card);border-radius:var(--radius);padding:20px;box-shadow:0 18px 60px rgba(0,0,0,.5)}
h2{font-size:22px;line-height:1.2;margin:0}p{margin:6px 0 0;color:var(--muted)}.head{display:flex;align-items:start;justify-content:space-between;gap:12px;margin-bottom:14px}
button,input{font:600 17px var(--font);color:inherit;border:0;border-radius:14px;min-height:48px}button{cursor:pointer;padding:0 18px;background:var(--field);touch-action:manipulation}
button.main{background:var(--accent);color:var(--accentText);width:100%}button.quiet{background:none;color:var(--muted);width:100%}button:disabled{opacity:.45;cursor:default}
button:focus-visible,input:focus-visible{outline:3px solid var(--text);outline-offset:2px}button.x{width:44px;min-width:44px;min-height:44px;padding:0;margin:-6px -6px 0 0;font-size:24px;flex:none}
input{width:100%;background:var(--field);padding:0 14px;user-select:text;-webkit-user-select:text}input::placeholder{color:var(--muted);opacity:1}label{display:block;font-size:14px;color:var(--muted);margin:14px 0 6px}
.row{display:flex;gap:10px}.row>*{flex:1;min-width:0}.row .code{flex:1.4;text-transform:uppercase;letter-spacing:.14em}.stack{display:grid;gap:10px;margin-top:14px}
.big{font:800 30px/1 var(--font);letter-spacing:.1em;margin:2px 0 0;user-select:all;-webkit-user-select:all}.codebox{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;background:var(--field);border-radius:16px;padding:12px 14px}.codebox small{color:var(--muted);font-size:13px;display:block;margin-bottom:4px}.codebox button{padding:0 14px;white-space:nowrap;background:var(--accent);color:var(--accentText);flex:none}
ul{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:4px}li{display:flex;align-items:center;gap:12px;min-height:44px}li .dot{width:12px;height:12px;border-radius:50%;background:var(--muted);flex:none}li.ready .dot{background:#5bd68a}li.away{opacity:.6}li .who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}li .what{color:var(--muted);font-size:14px}li button{min-height:44px;padding:0 12px;font-size:14px}li.open{color:var(--muted)}li.open .dot{background:none;box-shadow:inset 0 0 0 2px var(--muted)}
.err{background:color-mix(in srgb,var(--danger) 18%,transparent);border-radius:14px;padding:12px 14px;margin-bottom:14px}.err b{display:block}.err span{color:var(--text);opacity:.85}
.spin{width:36px;height:36px;border-radius:50%;border:4px solid var(--field);border-top-color:var(--accent);margin:18px auto;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){.spin{animation-duration:4s}}
.toast{position:fixed;left:50%;top:calc(16px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:2147483000;max-width:92vw;padding:11px 18px;border-radius:22px;background:var(--card);color:var(--text);font:600 15px var(--font);pointer-events:none}
@media(max-height:480px) and (min-width:600px){.card{width:min(760px,100%);padding:16px 18px}.two{display:grid;grid-template-columns:1fr 1fr;gap:0 22px;align-items:start}.two .stack{margin-top:0}.head{margin-bottom:8px}ul{margin-top:8px}}`;
    const back = el('div', { className: 'back' });
    card = el('div', { className: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Play with friends' });
    back.append(card); root.append(css, back);
    back.addEventListener('click', e => { if (e.target === back) close(); });
    for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'mousemove', 'wheel', 'click'])
      host.addEventListener(t, e => { if (t === 'keydown' && e.key === 'Escape') close(); e.stopPropagation(); }, { passive: true });
    document.body.append(host);
  }

  function open() { mount(); error = lobby.phase === 'idle' ? error : ''; root.querySelector('.back').classList.add('on'); if (!api.isOpen) { api.isOpen = true; backTo = document.activeElement; pad(true); o.onPanel?.(true); } draw(); focusFirst(); }
  function close() { if (!api.isOpen) return; api.isOpen = false; error = ''; shown = ''; root.querySelector('.back').classList.remove('on'); pad(false); backTo?.focus?.(); o.onPanel?.(false); }
  const focusFirst = () => { if (!matchMedia('(pointer:coarse)').matches) (card.querySelector('.main:not(:disabled)') || card.querySelector('button'))?.focus(); };

  function fail(code) { error = code; shown = ''; if (code !== 'left' && !api.isOpen) open(); draw(); }
  function waiting(code) { const w = code === 'not-found' || code === 'host-away' ? 'Waiting for the host to be on the game screen…' : 'Still trying to connect…'; if (w !== wait) { wait = w; draw(); } }

  let lastKey = '';
  function draw() {
    for (const b of buttons) b.draw();
    if (!api.isOpen) { lastKey = ''; return; }
    const P = lobby.phase, L = lobby.players;
    const key = JSON.stringify([P, L.map(p => ({ ...p, ping: 0 })), error, shown, wait, lobby.code, lobby.offline, lobby.isHost]);
    if (key === lastKey) return; lastKey = key;
    const act = root.activeElement, hold = act && act.dataset.k;
    const nameNow = card.querySelector('[data-k=name]')?.value;
    card.replaceChildren(...view(P, L, nameNow));
    if (hold) card.querySelector(`[data-k="${hold}"]`)?.focus();
  }
  const btn = (k, text, fn, cls = '', disabled = false) => { const b = el('button', { type: 'button', className: cls, disabled, onclick: fn }, text); b.dataset.k = k; return b; };
  const head = (title, sub) => el('div', { className: 'head' }, el('div', {}, el('h2', {}, title), sub ? el('p', {}, sub) : null), (() => { const b = btn('x', '×', close, 'x quiet'); b.setAttribute('aria-label', 'Close'); return b; })());
  function nameField(nameNow) {
    const i = el('input', { maxLength: 14, value: nameNow ?? lobby.name, placeholder: 'Your name (optional)', autocomplete: 'off', enterKeyHint: 'done' }); i.dataset.k = 'name'; i.setAttribute('aria-label', 'Your name');
    i.onchange = () => { lobby.setName(i.value); };
    i.onkeydown = e => { if (e.key === 'Enter') i.blur(); };
    return i;
  }

  function view(P, L, nameNow) {
    const err = error && SAYS[error] ? el('div', { className: 'err', role: 'alert' }, el('b', {}, SAYS[error][0]), el('span', {}, SAYS[error][1])) : null;
    const ok = lobby.available();
    if (!ok.ok) {
      const s = SAYS[ok.why], url = base(), a = [head(s[0], s[1])];
      if (ok.why === 'claude-page' && url) { const link = el('a', { href: url, target: '_blank', rel: 'noopener' }, 'Open ' + o.gameName); link.style.cssText = 'color:var(--accent);font-weight:700'; a.push(link); }
      return a;
    }
    if (P === 'idle') {
      const code = el('input', { className: 'code', maxLength: 9, placeholder: 'Code', value: typed, autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' }); code.dataset.k = 'code'; code.setAttribute('autocapitalize', 'characters'); code.setAttribute('aria-label', 'Lobby code');
      const go = () => { error = ''; saveName(); lobby.join(code.value); };
      const saveName = () => { const n = card.querySelector('[data-k=name]'); if (n) lobby.setName(n.value); };
      code.oninput = () => { typed = code.value; };
      code.onkeydown = e => { if (e.key === 'Enter') go(); };
      return [head('Play with friends', o.maxPlayers > 2 ? 'Up to ' + o.maxPlayers + ' players. Send a link and they’re in.' : 'Send a link and your friend is in.'), err,
        el('div', { className: 'two' }, el('div', {}, nameField(nameNow)),
          el('div', { className: 'stack' }, btn('make', 'Make a lobby', () => { error = ''; saveName(); lobby.create(); }, 'main'),
            el('div', { className: 'row' }, code, btn('join', 'Join', go))))].filter(Boolean);
    }
    if (P === 'connecting') return [head(lobby.isHost ? 'Making your lobby' : 'Joining ' + lobby.code, wait && !lobby.isHost ? wait : 'One moment.'), el('div', { className: 'spin' }), btn('stop', 'Cancel', () => { wait = ''; lobby.leave(); }, 'quiet')];
    wait = '';
    const mine = lobby.me, list = el('ul');
    for (const p of L) {
      const what = p.away ? 'Reconnecting' : p.isHost ? 'Host' : o.needReady && P === 'lobby' ? (p.ready ? 'Ready' : 'Not ready') : '';
      const li = el('li', { className: (p.away ? 'away ' : '') + (p.ready && !p.away ? 'ready' : '') }, el('span', { className: 'dot' }), el('span', { className: 'who' }, p.name + (mine && p.id === mine.id ? ' (you)' : '')), el('span', { className: 'what' }, what));
      if (lobby.isHost && !p.isHost) { const k = btn('kick' + p.id, 'Remove', () => lobby.kick(p.id)); k.setAttribute('aria-label', 'Remove ' + p.name); li.append(k); }
      list.append(li);
    }
    if (P === 'lobby') for (let i = L.length; i < Math.min(o.maxPlayers, L.length + 1); i++) list.append(el('li', { className: 'open' }, el('span', { className: 'dot' }), el('span', { className: 'who' }, 'Open spot')));
    const box = el('div', { className: 'codebox' }, el('div', {}, el('small', {}, 'Lobby code'), el('div', { className: 'big' }, lobby.code)), btn('invite', 'Send invite', () => lobby.invite()));
    let linkBox = null;
    if (shown) { linkBox = el('input', { readOnly: true, value: shown }); linkBox.setAttribute('aria-label', 'Invite link'); linkBox.style.marginTop = '10px'; linkBox.onfocus = () => linkBox.select(); }
    const acts = el('div', { className: 'stack' });
    if (P === 'playing') acts.append(btn('back', 'Back to the game', close, 'main'));
    else if (lobby.isHost) {
      const need = o.minPlayers - L.filter(p => !p.away).length;
      acts.append(btn('start', need > 0 ? (need === 1 ? 'Waiting for a friend' : 'Waiting for ' + need + ' friends') : lobby.canStart() ? 'Start' : L.some(p => p.away) ? 'Waiting for ' + L.find(p => p.away).name : 'Waiting for everyone to be ready', () => lobby.start(), 'main', !lobby.canStart()));
    } else if (o.needReady) acts.append(btn('ready', mine?.ready ? 'Ready! Tap to undo' : 'I’m ready', () => lobby.setReady(!mine?.ready), mine?.ready ? '' : 'main'), el('p', {}, 'The host starts the game.'));
    else acts.append(el('p', {}, 'Waiting for the host to start.'));
    acts.append(btn('leave', lobby.isHost ? 'Close lobby' : 'Leave', () => lobby.leave(), 'quiet'));
    return [head(o.gameName + ' lobby', lobby.offline ? 'Lost the host. Trying to get back in…' : ''), err,
      el('div', { className: 'two' }, el('div', {}, box, linkBox, P === 'lobby' ? (() => { const d = el('div'); d.style.marginTop = '10px'; d.append(nameField(nameNow)); return d; })() : null), el('div', {}, list, acts))].filter(Boolean);
  }

  // Controllers: stick or d-pad moves, A presses, B closes. Only while the panel is open.
  function pad(on) {
    clearInterval(padTimer); if (!on || !navigator.getGamepads) return;
    let was = '';
    padTimer = setInterval(() => {
      let go = '';
      for (const g of navigator.getGamepads()) if (g) { const b = i => g.buttons[i]?.pressed, y = g.axes[1] || 0, x = g.axes[0] || 0; go = b(0) ? 'a' : b(1) ? 'b' : b(12) || b(14) || y < -.6 || x < -.6 ? 'up' : b(13) || b(15) || y > .6 || x > .6 ? 'down' : go; }
      if (go && go !== was) {
        const all = [...card.querySelectorAll('button:not(:disabled),input')], i = all.indexOf(root.activeElement);
        if (go === 'a') root.activeElement?.click(); else if (go === 'b') close(); else all[(i + (go === 'down' ? 1 : -1) + all.length) % all.length]?.focus();
      }
      was = go;
    }, 60);
  }

  function toast(msg) {
    mount(); root.querySelectorAll('.toast').forEach(t => t.remove());
    const t = el('div', { className: 'toast', role: 'status' }, msg); root.append(t); setTimeout(() => t.remove(), 2600);
  }

  /** A menu button that shows "Play with friends", then "Lobby 2/4" while you're in one. */
  function button(opts = {}) {
    const b = el('button', { type: 'button', className: opts.className || 'game-lobby-button' });
    if (!opts.className) b.style.cssText = `min-height:48px;padding:0 20px;border:0;border-radius:24px;font:600 17px ${th.font};cursor:pointer;color:${th.accentText};background:${th.accent}`;
    b.draw = () => { b.textContent = lobby.phase === 'lobby' || lobby.phase === 'playing' ? 'Lobby ' + lobby.players.length + '/' + o.maxPlayers : opts.label || 'Play with friends'; };
    b.addEventListener('click', e => { e.stopPropagation(); open(); });
    b.draw(); buttons.add(b); return b;
  }

  const api = { isOpen: false, open, close, draw, fail, waiting, toast, button, showLink(u) { shown = u; draw(); card.querySelector('input[readonly]')?.focus(); } };
  return api;
}
