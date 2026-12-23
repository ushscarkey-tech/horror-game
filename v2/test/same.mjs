// v2가 v1과 같은 규칙으로 돌아가는지, 필요한 파일이 모두 내려가는지, 방을 만들어 시작할 수 있는지 본다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const V2 = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ROOT = path.join(V2, '..');
const PORT = process.env.PORT = String(4100 + Math.floor(Math.random() * 800));
process.env.GMG_INTRO_S = '0';
await import('../../server.js');
const base = `http://localhost:${PORT}`;
const get = async (u) => { const r = await fetch(base + u); assert.equal(r.status, 200, u); return r.text(); };

// 규칙 파일은 하나뿐이다
assert.ok(!fs.existsSync(path.join(V2, 'server')), 'v2에 규칙 사본이 없어야 한다');
for (const f of ['config.js', 'map.js']) assert.equal(await get('/shared/' + f), fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'));

// 첫 화면에서 이어지는 모든 모듈이 내려간다
const seen = new Set(), todo = ['/v2/main.js'];
while (todo.length) {
  const u = todo.pop();
  if (seen.has(u)) continue;
  seen.add(u);
  for (const m of (await get(u)).matchAll(/(?:from|import)\s*['"]([./][^'"]+)['"]/g)) todo.push(new URL(m[1], base + u).pathname);
}
assert.ok(seen.has('/v2/human.js') && seen.has('/v2/i18n.js'));
for (const f of fs.readdirSync(path.join(V2, 'public/a'))) assert.equal((await fetch(`${base}/v2/a/${f}`)).status, 200, f);

// 방을 만들고 둘이서 시작한다
const open = (name) => new Promise((ok, no) => {
  const s = new WebSocket(`ws://localhost:${PORT}/v2/ws`), got = [];
  s.on('error', no); s.on('message', (d) => got.push(JSON.parse(d)));
  s.wait = async (f) => { for (let i = 0; i < 100; i++) { const m = got.find(f); if (m) return m; await new Promise(r => setTimeout(r, 50)); } throw new Error(name + ': 답이 없음 ' + got.map(m => m.t)); };
  s.tell = (m) => s.send(JSON.stringify(m)); s.on('open', () => ok(s));
});
const a = await open('a'), b = await open('b');
a.tell({ t: 'create', name: 'さくら' });
const room = await a.wait(m => m.room || m.code), code = room.code || room.room.code;
b.tell({ t: 'join', code, name: '민준' });
await b.wait(m => m.room || m.code);
// 가시거리(안개 양): 정해 둔 값만 받고, 모두에게 같은 값이 간다
a.tell({ t: 'settings', settings: { view: 30 } });
a.tell({ t: 'settings', settings: { view: 9999 } });
b.tell({ t: 'settings', settings: { view: 200 } });
await new Promise(r => setTimeout(r, 200));
a.tell({ t: 'start' });
for (const s of [a, b]) assert.equal((await s.wait(m => m.t === 'start')).view, 30);
await Promise.all([a, b].map(async (s) => { assert.ok((await s.wait(m => m.t === 'start')).players.length >= 2); await s.wait(m => m.t === 'snap'); }));
console.log(`v2 확인 통과: 모듈 ${seen.size}개, 방 ${code}`);
process.exit(0);
