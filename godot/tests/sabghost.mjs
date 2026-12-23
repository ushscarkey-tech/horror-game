// 웹 창귀 흉내: 방에 들어가 가만히 있다가 /tmp/sab_cmd 에 적힌 능력을 쓴다
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire((process.argv[2] || '/home/user/horror-game') + '/package.json');
const WebSocket = require('ws');
let code = null;
for (let i = 0; i < 300 && !code; i++) { try { code = fs.readFileSync('/tmp/room_code', 'utf8').trim(); } catch {} if (!code) await new Promise(r => setTimeout(r, 200)); }
const ws = new WebSocket('ws://127.0.0.1:3100/ws');
let last = '', role = null;
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', code, name: 'WebGhost' })));
ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'start') { role = m.role; console.log('[web] role', role); ws.send(JSON.stringify({ t: 'ready' })); } if (m.t === 'event' && m.kind !== 'sound') console.log('[web ev]', JSON.stringify(m).slice(0, 140)); if (m.t === 'end') { console.log('[web] end'); process.exit(0); } });
setInterval(() => { let c = ''; try { c = fs.readFileSync('/tmp/sab_cmd', 'utf8').trim(); } catch {} if (c && c !== last) { last = c; const k = c.split(':')[1]; console.log('[web] use', k); ws.send(JSON.stringify({ t: 'ability', kind: k })); } }, 100);
setTimeout(() => process.exit(0), 120000);
