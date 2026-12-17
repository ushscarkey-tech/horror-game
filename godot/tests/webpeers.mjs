// 웹 참가자 둘 흉내(net_bugfix_test.gd와 같이 씀): WebA(사람), WebB(창귀, seed 4에서).
// /tmp/peer_cmd 의 줄(JSON)을 차례로 실행하고, 받은 사건은 /tmp/peer_log 에 적는다.
// 실행: node tests/webpeers.mjs <horror-game 폴더>
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire((process.argv[2] || '/home/user/horror-game') + '/package.json');
const WebSocket = require('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (s) => fs.appendFileSync('/tmp/peer_log', s + '\n');
fs.writeFileSync('/tmp/peer_log', '');
let code = null;
for (let i = 0; i < 300 && !code; i++) { try { code = fs.readFileSync('/tmp/room_code', 'utf8').trim(); } catch {} if (!code) await sleep(200); }
const peers = {};
function mk(name) {
  return new Promise(res => {
    const ws = new WebSocket('ws://127.0.0.1:3100/ws');
    const p = { name, ws, role: null, x: 0, y: 0, tp: 0, snap: null, id: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', code, name })));
    ws.on('message', d => {
      const m = JSON.parse(d);
      if (m.t === 'joined') { p.id = m.id; res(p); }
      if (m.t === 'start') { p.role = m.role; p.x = m.me.x; p.y = m.me.y; p.tp = m.me.tp; log(`${name} start ${m.role}`); ws.send(JSON.stringify({ t: 'ready' })); }
      if (m.t === 'snap') p.snap = m;
      if (m.t === 'event') {
        if (m.kind === 'teleport') { p.x = m.x; p.y = m.y; p.tp = m.tp; }
        if (m.kind !== 'sound') log(`${name} ev ${JSON.stringify(m)}`);
      }
      if (m.t === 'end') log(`${name} end ${m.winner}`);
    });
  });
}
peers.A = await mk('WebA');
await sleep(300);
peers.B = await mk('WebB');
const send = (p, m) => p.ws.readyState === 1 && p.ws.send(JSON.stringify(m));
let done = 0, goto = {};
setInterval(() => {
  let lines = [];
  try { lines = fs.readFileSync('/tmp/peer_cmd', 'utf8').split('\n').filter(Boolean); } catch {}
  for (; done < lines.length; done++) {
    const c = JSON.parse(lines[done]);
    const p = peers[c.who];
    if (c.goto) goto[c.who] = c.goto; // 'godot', 'A' 또는 [x, y]
    if (c.stop) delete goto[c.who];
    if (c.msg) send(p, c.msg);
    if (c.close) p.ws.terminate();
  }
  // 걷기: 초당 4m
  for (const [who, g] of Object.entries(goto)) {
    const p = peers[who];
    if (!p.snap) continue;
    let tx, ty;
    if (g === "A") { const e = p.snap.players.find(q => q.id === peers.A.id); if (!e || e.x === undefined) continue; tx = e.x; ty = e.y; }
    else if (g === 'godot') { const e = p.snap.players.find(q => q.id !== peers.A.id && q.id !== peers.B.id); if (!e || e.x === undefined) continue; tx = e.x; ty = e.y; }
    else [tx, ty] = g;
    const d = Math.hypot(tx - p.x, ty - p.y);
    if (d > 0.3) { const s = Math.min(d, 0.2); p.x += (tx - p.x) / d * s; p.y += (ty - p.y) / d * s; }
    send(p, { t: 'pos', x: p.x, y: p.y, yaw: 0, pitch: 0, tp: p.tp });
  }
}, 50);
setTimeout(() => process.exit(0), 150000);
