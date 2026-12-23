// 그믐골 서버: 정적 파일 + WebSocket(/ws) 중계, 방 관리, 20Hz 게임 루프.
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CONFIG as C } from './server/config.js';
import { Match } from './server/rules.js';
import { godotPayload, godotPayloadGz, SERVER_VER, godotLatestBuild } from './server/godot.js';

import { mountV2 } from './v2/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// ------------------------------------------------------------------ HTTP
const app = express();
app.get('/health', (_req, res) => res.type('text').send('ok'));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three/build')));
app.use('/vendor/three-addons', express.static(path.join(__dirname, 'node_modules/three/examples/jsm')));
const SHARED = { 'map.js': 'server/map.js', 'config.js': 'server/config.js' };
app.get('/shared/:f', (req, res) => {
  const f = SHARED[req.params.f];
  if (!f) return res.status(404).end();
  res.type('application/javascript').sendFile(path.join(__dirname, f));
});
// 버전 확인: 웹 페이지는 열 때 이 값을 받아 두고, 방에 들어갈 때 보낸다. 그사이 서버가 새 버전으로 바뀌었으면 새로고침하라고 알린다
app.get('/api/version', (req, res) => res.set('Cache-Control', 'no-store').json({ ver: SERVER_VER, godot: godotLatestBuild() }));
// Godot 설치판: 시작할 때 규칙 값, 맵, 최신 버전 정보를 받아 간다(server/godot.js)
app.get('/api/godot', (req, res) => {
  res.set('Cache-Control', 'no-cache').type('application/json');
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return res.set('Content-Encoding', 'gzip').set('Vary', 'Accept-Encoding').send(godotPayloadGz());
  res.send(godotPayload());
});
app.use('/godot', express.static(path.join(__dirname, 'public/godot'), {
  setHeaders: (res, f) => { if (f.endsWith('.pck')) res.set('Content-Type', 'application/octet-stream'); },
}));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
// 그믐골 v2(v2/server.js): 화면 /v2/, 웹소켓 /v2/ws. 방과 규칙은 이 서버와 따로다
const v2 = mountV2(app);
server.on('upgrade', (req, socket, head) => {
  const p = String(req.url).split('?')[0];
  if (p === '/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  else if (p === v2.path) v2.upgrade(req, socket, head);
  else socket.destroy();
});

// ------------------------------------------------------------------ 방
/** @type {Map<string, Room>} */
const rooms = new Map();
const tokens = new Map(); // token -> {code, id}

function makeCode() {
  for (;;) {
    let s = '';
    for (let i = 0; i < C.ROOM_CODE_LEN; i++) s += C.ROOM_CODE_CHARS[crypto.randomInt(C.ROOM_CODE_CHARS.length)];
    if (!rooms.has(s)) return s;
  }
}
const newId = () => crypto.randomBytes(4).toString('hex');
const newToken = () => crypto.randomBytes(16).toString('hex');

// 가시거리(m): 안개 짙기만 바꾼다(규칙과 무관). 지금은 Godot판만 쓴다. 값은 v2와 같다
const VIEW_CHOICES = [30, 45, 60, 100, 200], VIEW_DEFAULT = 60;

class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map(); // id -> {id,name,token,ws,joinedAt,connected,discAt}
    this.hostId = null;
    this.state = 'lobby'; // lobby | play | end
    this.settings = { duration: C.ROUND_SECONDS, ghosts: 'auto', ghostPick: 'random', ghostIds: [], bots: false, seed: null, maxPlayers: C.MAX_PLAYERS, ghostDelay: C.GHOST_DELAY_S, mapSize: C.MAP_SIZE_DEFAULT, view: VIEW_DEFAULT };
    this.match = null;
    this.emptySince = null;
    this.result = null;
  }
  send(id, msg) {
    const p = this.players.get(id);
    if (p && p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg));
  }
  broadcast(msg, filter) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) {
      if (filter && !filter(p.id)) continue;
      if (p.ws && p.ws.readyState === 1) p.ws.send(s);
    }
  }
  roomMsg() {
    return {
      t: 'room', code: this.code, host: this.hostId, state: this.state, settings: this.settings,
      players: [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)
        .map(p => ({ id: p.id, name: p.name, connected: p.connected })),
      result: this.result,
    };
  }
  startFor(id) { return { ...this.match.startPayload(id), view: this.view }; }
  sendRoom() { this.broadcast(this.roomMsg()); }
  pickHost() {
    const list = [...this.players.values()].filter(p => p.connected).sort((a, b) => a.joinedAt - b.joinedAt);
    const any = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    this.hostId = (list[0] || any[0] || {}).id || null;
  }
  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    tokens.delete(p.token);
    this.players.delete(id);
    if (this.match) this.match.markGone(id);
    if (this.settings.ghostIds) this.settings.ghostIds = this.settings.ghostIds.filter(g => g !== id);
    if (this.hostId === id) this.pickHost();
    this.sendRoom();
  }
  start() {
    const seed = this.settings.seed != null ? this.settings.seed : crypto.randomInt(1, 2 ** 31);
    const players = [...this.players.values()].filter(p => p.connected).map(p => ({ id: p.id, name: p.name }));
    this.match = new Match(this, players, { ...this.settings, seed }, {
      send: (id, m) => this.send(id, m),
      broadcast: (m, f) => this.broadcast(m, f),
      connected: (id) => { const p = this.players.get(id); return !!(p && p.connected); },
    });
    this.view = this.settings.view;
    this.state = 'play';
    this.result = null;
    for (const p of this.players.values()) this.send(p.id, this.startFor(p.id));
    this.sendRoom();
  }
  onMatchEnd(winner, reason) {
    this.state = 'end';
    this.result = this.match && this.match.endInfo ? this.match.endInfo : { winner, reason };
    this.sendRoom();
  }
  backToLobby() {
    this.match = null;
    this.state = 'lobby';
    this.result = null;
    for (const p of [...this.players.values()]) if (!p.connected) { tokens.delete(p.token); this.players.delete(p.id); }
    this.pickHost();
    this.sendRoom();
  }
}

// ------------------------------------------------------------------ WebSocket
function sendWs(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function attach(ws, room, p) {
  p.ws = ws; p.connected = true; p.discAt = null; p.goneMarked = false;
  ws.ctx = { code: room.code, id: p.id };
  room.emptySince = null;
  sendWs(ws, { t: 'joined', code: room.code, id: p.id, token: p.token });
  room.sendRoom();
  if (room.match && room.state !== 'lobby') {
    room.match.markBack(p.id);
    sendWs(ws, room.startFor(p.id));
    if (room.state === 'end' && room.result) sendWs(ws, { t: 'end', ...room.result });
  }
}

function cleanName(n) {
  const s = String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, C.NAME_MAX);
  return s;
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    try { handle(ws, m); } catch (e) { console.error('message error', m.t, e); }
  });
  ws.on('close', () => {
    const ctx = ws.ctx;
    if (!ctx) return;
    const room = rooms.get(ctx.code);
    const p = room && room.players.get(ctx.id);
    if (p && p.ws === ws) {
      p.connected = false; p.ws = null; p.discAt = Date.now();
      room.sendRoom();
    }
  });
});

function handle(ws, m) {
  if (m.t === 'rtt') return sendWs(ws, { t: 'rtt', c: m.c });

  if (m.t === 'resume') {
    const rec = tokens.get(String(m.token || ''));
    const room = rec && rooms.get(rec.code);
    const p = room && room.players.get(rec.id);
    if (!p) return sendWs(ws, { t: 'error', code: 'resume_failed' });
    return attach(ws, room, p);
  }

  if (m.t === 'create' || m.t === 'join') {
    if (ws.ctx) return;
    // 서버보다 낡은 화면이면 들어가지 못하게 하고 알린다(맵·규칙이 달라 판이 어긋나므로).
    // ver: 웹 페이지가 열 때 받은 서버 버전, sv: Godot가 켤 때 받은 서버 버전, gb: Godot 게임 데이터 빌드. 안 보내는 예전 화면은 그냥 들인다
    if (m.ver && m.ver !== SERVER_VER) return sendWs(ws, { t: 'error', code: 'old_web' });
    if ((m.sv && m.sv !== SERVER_VER) || (Number(m.gb) > 0 && Number(m.gb) < godotLatestBuild())) return sendWs(ws, { t: 'error', code: 'old_godot', build: godotLatestBuild() });
    const name = cleanName(m.name);
    if (!name) return sendWs(ws, { t: 'error', code: 'bad_name' });
    let room;
    if (m.t === 'create') {
      room = new Room(makeCode());
      rooms.set(room.code, room);
    } else {
      room = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!room) return sendWs(ws, { t: 'error', code: 'no_room' });
      // 같은 토큰이면 이어서 하기
      const rec = m.token && tokens.get(m.token);
      if (rec && rec.code === room.code && room.players.has(rec.id)) return attach(ws, room, room.players.get(rec.id));
      if (room.state !== 'lobby') return sendWs(ws, { t: 'error', code: 'started' });
      if (room.players.size >= room.settings.maxPlayers) return sendWs(ws, { t: 'error', code: 'full', max: room.settings.maxPlayers });
    }
    const p = { id: newId(), name, token: newToken(), ws: null, joinedAt: Date.now() + Math.random(), connected: true, discAt: null };
    room.players.set(p.id, p);
    tokens.set(p.token, { code: room.code, id: p.id });
    if (!room.hostId) room.hostId = p.id;
    return attach(ws, room, p);
  }

  const ctx = ws.ctx;
  if (!ctx) return;
  const room = rooms.get(ctx.code);
  if (!room) return;
  const me = room.players.get(ctx.id);
  if (!me || me.ws !== ws) return;
  const isHost = room.hostId === me.id;

  switch (m.t) {
    case 'settings': {
      if (!isHost || room.state !== 'lobby') return;
      const s = m.settings || {};
      const d = Number(s.duration);
      if (C.ROUND_CHOICES.includes(d) || (process.env.GMG_ALLOW_SHORT === '1' && d >= 10 && d <= 3600)) room.settings.duration = d;
      if (s.ghosts === 'auto' || C.GHOST_CHOICES.includes(Number(s.ghosts))) room.settings.ghosts = s.ghosts === 'auto' ? 'auto' : Number(s.ghosts);
      if (C.GHOST_DELAY_CHOICES.includes(Number(s.ghostDelay))) room.settings.ghostDelay = Number(s.ghostDelay);
      const mp = Number(s.maxPlayers);
      if (Number.isInteger(mp) && mp >= 2 && mp <= C.MAX_PLAYERS_LIMIT) room.settings.maxPlayers = mp;
      if (typeof s.bots === 'boolean') room.settings.bots = s.bots;
      if (C.MAP_SIZE_CHOICES.includes(s.mapSize === 'auto' ? 'auto' : Number(s.mapSize))) room.settings.mapSize = s.mapSize === 'auto' ? 'auto' : Number(s.mapSize);
      if (VIEW_CHOICES.includes(Number(s.view))) room.settings.view = Number(s.view);
      // 창귀 정하기: random(무작위) 또는 host(방장이 고름). 고른 사람 목록은 방에 있는 사람만, 최대 창귀 수 상한까지
      if (s.ghostPick === 'random' || s.ghostPick === 'host') room.settings.ghostPick = s.ghostPick;
      if (Array.isArray(s.ghostIds)) room.settings.ghostIds = [...new Set(s.ghostIds.map(String))].filter(id => room.players.has(id)).slice(0, C.GHOST_CHOICES.at(-1));
      if (s.seed === null || (Number.isInteger(s.seed) && s.seed > 0)) room.settings.seed = s.seed;
      room.sendRoom();
      return;
    }
    case 'start': {
      if (!isHost || room.state !== 'lobby') return;
      const n = [...room.players.values()].filter(p => p.connected).length;
      if (n < (room.settings.bots ? 1 : C.MIN_PLAYERS)) return sendWs(ws, { t: 'error', code: 'need_players' });
      room.start();
      return;
    }
    case 'restart': {
      if (!isHost || room.state !== 'end') return;
      room.backToLobby();
      return;
    }
    case 'leave': {
      room.remove(me.id);
      ws.ctx = null;
      sendWs(ws, { t: 'left' });
      return;
    }
    case 'pos': if (room.match && room.state === 'play') room.match.onPos(me.id, m); return;
    case 'interact': if (room.match && room.state === 'play') room.match.onInteract(me.id, m); return;
    case 'ability': if (room.match && room.state === 'play') room.match.onAbility(me.id, m); return;
    case 'ping': if (room.match && room.state === 'play') room.match.onPing(me.id, m); return;
    case 'tp': // 시험용 순간이동(GMG_TEST_TP=1일 때만)
      if (process.env.GMG_TEST_TP === '1' && room.match) { const q = room.match.ps.get(me.id); if (q) room.match.teleport(q, +m.x, +m.y); }
      return;
    case 'grab': if (room.match && room.state === 'play') room.match.onGrab(me.id, m); return;
    case 'throw': if (room.match && room.state === 'play') room.match.onThrow(me.id, m); return;
    case 'ready': if (room.match && room.state === 'play') room.match.onReady(me.id); return;
  }
}

// ------------------------------------------------------------------ 루프
let last = Date.now();
setInterval(() => {
  const t = Date.now();
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  for (const room of rooms.values()) {
    if (room.match && room.state === 'play') {
      room.match.tick(dt);
      if (room.state === 'play') for (const p of room.players.values()) {
        if (p.connected) room.send(p.id, room.match.snapshotFor(p.id));
      }
    }
  }
}, 1000 / C.TICK_HZ);

// 끊긴 자리 정리, 빈 방 삭제
setInterval(() => {
  const t = Date.now();
  for (const [code, room] of rooms) {
    // 방장이 잠깐 넘게 끊겨 있으면 접속해 있는 다음 사람에게 넘긴다
    // (예전에는 30초 동안 아무도 시작하거나 '다시 하기'를 못 눌렀다. 잠깐 끊겼다 바로 돌아오면 그대로 방장)
    const host = room.players.get(room.hostId);
    if (host && !host.connected && host.discAt && t - host.discAt > C.HOST_HANDOFF_S * 1000
      && [...room.players.values()].some(q => q.connected)) { room.pickHost(); room.sendRoom(); }
    for (const p of [...room.players.values()]) {
      if (!p.connected && p.discAt && t - p.discAt > C.RECONNECT_GRACE_S * 1000) {
        if (room.state === 'lobby') room.remove(p.id);
        else if (room.match && !p.goneMarked) {
          p.goneMarked = true;
          room.match.markGone(p.id);
          if (room.hostId === p.id) { room.pickHost(); room.sendRoom(); }
        }
      }
    }
    const connected = [...room.players.values()].some(p => p.connected);
    if (!connected) {
      if (!room.emptySince) room.emptySince = t;
      else if (t - room.emptySince > C.EMPTY_ROOM_TTL_S * 1000) {
        for (const p of room.players.values()) tokens.delete(p.token);
        rooms.delete(code);
      }
    }
  }
}, 1000);

// 연결 유지 ping
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, C.HEARTBEAT_MS);

server.listen(PORT, () => {
  console.log(`그믐골 서버: http://localhost:${PORT}  (WebSocket /ws)`);
});
