// 29명 부하 시험: 웹소켓 참가자 29명이 한 방에 들어가 판을 돌린다(맵 크기는 방 설정, 기본 자동).
// 사람은 아무 곳이나 걸어 다니고, 창귀는 가장 가까운 사람을 쫓아 낚아채기를 시도한다.
// 서버 쪽 한 틱 처리 시간은 서버를 GMG_TICK_STATS=1로 띄우면 서버 로그에 나온다.
// 실행: node test/load29.mjs [port=3100] [초=60] [인원=29] [mapSize=auto] [봇 창귀 수(혼자 연습처럼)]
import WebSocket from 'ws';
const PORT = +(process.argv[2] || 3100), SECS = +(process.argv[3] || 60), N = +(process.argv[4] || 29);
const MAPSIZE = process.argv[5] || 'auto';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const peers = [];
const ticks = [];
let code = null;
function mk(i) {
  return new Promise(res => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const p = { i, ws, id: null, role: null, x: 0, y: 0, tp: 0, snap: null, snaps: 0, bytes: 0, gaps: [], lastSnap: 0, target: null, events: {} };
    ws.on('open', () => ws.send(JSON.stringify(i === 0 ? { t: 'create', name: `P${i}` } : { t: 'join', code, name: `P${i}` })));
    ws.on('message', d => {
      const m = JSON.parse(d);
      if (m.t === 'joined') { p.id = m.id; if (i === 0) code = m.code; res(p); }
      if (m.t === 'start') { p.role = m.role; p.x = m.me.x; p.y = m.me.y; p.tp = m.me.tp; p.mapSize = m.mapSize; p.start = m; ws.send(JSON.stringify({ t: 'ready' })); }
      if (m.t === 'snap') {
        const t = performance.now();
        if (p.lastSnap) p.gaps.push(t - p.lastSnap);
        p.lastSnap = t; p.snap = m; p.snaps++; p.bytes += d.length; if (p.i === 0 && typeof m.tick === 'number') ticks.push(m.tick);
      }
      if (m.t === 'event') {
        p.events[m.kind] = (p.events[m.kind] || 0) + 1;
        if (m.kind === 'teleport' && (m.id === undefined || m.id === p.id)) { p.x = m.x; p.y = m.y; p.tp = m.tp; }
      }
      if (m.t === 'end') p.ended = m.winner;
      if (m.t === 'error') console.log('error', i, m);
    });
  });
}
peers.push(await mk(0));
const send = (p, m) => p.ws.readyState === 1 && p.ws.send(JSON.stringify(m));
send(peers[0], { t: 'settings', settings: { maxPlayers: 30, mapSize: MAPSIZE === 'auto' ? 'auto' : +MAPSIZE, duration: 1200, ghostDelay: 10, ...(process.argv[6] ? { bots: true, ghosts: +process.argv[6] } : {}) } });
for (let i = 1; i < N; i++) { peers.push(await mk(i)); await sleep(15); }
await sleep(300);
send(peers[0], { t: 'start' });
for (let k = 0; k < 100 && peers.some(p => !p.role); k++) await sleep(100);
const L = peers[0].mapSize;
const ghosts = peers.filter(p => p.role === 'ghost').length;
console.log(`참가 ${peers.length}명, 맵 ${L}m, 창귀 ${ghosts}, 사람 ${peers.length - ghosts}`);
const t0 = performance.now();
const iv = setInterval(() => {
  for (const p of peers) {
    if (!p.snap || p.ended) continue;
    let tx, ty;
    if (p.role === 'ghost') {
      let best = null, bd = 1e9;
      for (const q of p.snap.players) if (q.role === 'human' && q.x !== undefined && !q.jailed) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
      if (best) { tx = best.x; ty = best.y; if (bd < 2.4 && Math.random() < 0.05) send(p, { t: 'grab' }); }
    }
    if (tx === undefined) {
      if (!p.target || Math.hypot(p.target[0] - p.x, p.target[1] - p.y) < 1) p.target = [5 + Math.random() * (L - 10), 5 + Math.random() * (L - 10)];
      [tx, ty] = p.target;
    }
    const d = Math.hypot(tx - p.x, ty - p.y);
    const sp = (p.role === 'ghost' ? 4.4 : 3.2) * 0.05;
    if (d > 0.3) { const s = Math.min(d, sp); p.x += (tx - p.x) / d * s; p.y += (ty - p.y) / d * s; }
    const yaw = Math.atan2(-(tx - p.x), -(ty - p.y));
    send(p, { t: 'pos', x: p.x, y: p.y, yaw, pitch: 0, tp: p.tp });
  }
}, 50);
// 서버가 되돌린 위치(벽, 강) 따라가기
setInterval(() => { for (const p of peers) { const me = p.snap && p.snap.players.find(q => q.id === p.id); if (me && me.x !== undefined && Math.hypot(me.x - p.x, me.y - p.y) > 1.5) { p.x = me.x; p.y = me.y; p.target = null; } } }, 500);
await sleep(SECS * 1000);
clearInterval(iv);
const secs = (performance.now() - t0) / 1000;
const gaps = peers.flatMap(p => p.gaps.slice(20)).sort((a, b) => a - b);
const q = f => gaps[Math.floor(gaps.length * f)].toFixed(0);
const snapsPerSec = peers.reduce((s, p) => s + p.snaps, 0) / peers.length / secs;
const kbps = peers.reduce((s, p) => s + p.bytes, 0) / peers.length / secs / 1024;
const ev = {};
for (const p of peers) for (const [k, v] of Object.entries(p.events)) ev[k] = (ev[k] || 0) + v;
console.log(`${secs.toFixed(0)}초: 한 사람이 받은 화면 정보 초당 ${snapsPerSec.toFixed(1)}번, ${kbps.toFixed(1)} KB/s(서버 전체 보냄 ${(kbps * peers.length / 1024).toFixed(2)} MB/s)`);
console.log(`화면 정보 간격 ms: 중간 ${q(0.5)}, 95% ${q(0.95)}, 99% ${q(0.99)}, 최대 ${gaps.at(-1).toFixed(0)}`);
console.log('사건 수(모두 합):', JSON.stringify(ev));
ticks.sort((a, b) => a - b);
console.log(`서버 한 틱(50ms마다) 처리 시간 ms: 중간 ${ticks[ticks.length >> 1]}, 99% ${ticks[Math.floor(ticks.length * 0.99)]}, 최대 ${ticks.at(-1)}`);
console.log('끝난 사람:', peers.filter(p => p.ended).length);
process.exit(0);
