// 부하 시험: 13명이 한 방에 들어와 20Hz로 위치를 보낼 때 서버 틱과 스냅샷 주기를 잰다.
// 실행: node test/load.js  (서버를 따로 띄우지 않아도 된다)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5000 + Math.floor(Math.random() * 1000);
const N = Number(process.argv[2]) || 13, SECONDS = 15;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), GMG_INTRO_S: '0' }, stdio: 'ignore' });

async function main() {
  for (let i = 0; i < 50; i++) { try { if ((await (await fetch(`http://localhost:${PORT}/health`)).text()) === 'ok') break; } catch {} await sleep(100); }
  const cs = [];
  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    await new Promise(r => ws.on('open', r));
    const c = { ws, snaps: [], ticks: [], x: 0, y: 0, tp: 0, start: null };
    ws.on('message', d => {
      const m = JSON.parse(d);
      if (m.t === 'joined') c.code = m.code;
      if (m.t === 'start') { c.start = m; c.x = m.me.x; c.y = m.me.y; }
      if (m.t === 'snap') { c.snaps.push(Date.now()); c.ticks.push(m.tick); }
      if (m.t === 'event' && m.kind === 'teleport') { c.x = m.x; c.y = m.y; c.tp = m.tp; }
    });
    cs.push(c);
  }
  cs[0].ws.send(JSON.stringify({ t: 'create', name: 'p0' }));
  while (!cs[0].code) await sleep(20);
  cs[0].ws.send(JSON.stringify({ t: 'settings', settings: { ghosts: 'auto', maxPlayers: Math.max(N, 2) } }));
  await sleep(100);
  for (let i = 1; i < N; i++) cs[i].ws.send(JSON.stringify({ t: 'join', code: cs[0].code, name: 'p' + i }));
  await sleep(500);
  cs[0].ws.send(JSON.stringify({ t: 'start' }));
  while (cs.some(c => !c.start)) await sleep(20);
  const roles = cs.map(c => c.start.role);
  console.log(`${N}명, 역할: 창귀 ${roles.filter(r => r === 'ghost').length}, 사람 ${roles.filter(r => r === 'human').length}`);
  const t0 = Date.now();
  // 모두 원을 그리며 걷는다(사람끼리 멀리 떨어진 원, 창귀는 숲 안에서)
  const timer = setInterval(() => {
    const t = (Date.now() - t0) / 1000;
    cs.forEach((c, i) => {
      const r = 3, w = 0.8;
      c.ws.send(JSON.stringify({ t: 'pos', x: c.start.me.x + r * Math.cos(w * t + i) - r * Math.cos(i), y: c.start.me.y + r * Math.sin(w * t + i) - r * Math.sin(i), yaw: t, pitch: 0, run: true, tp: c.tp }));
    });
  }, 50);
  await sleep(SECONDS * 1000);
  clearInterval(timer);
  const all = cs.flatMap(c => c.ticks);
  const rates = cs.map(c => c.snaps.filter(s => s > t0 + 1000).length / (SECONDS - 1));
  const avgTick = all.reduce((a, b) => a + b, 0) / all.length;
  const maxTick = Math.max(...all);
  const minRate = Math.min(...rates);
  console.log(`서버 틱 처리 시간: 평균 ${avgTick.toFixed(2)}ms, 최대 ${maxTick.toFixed(2)}ms (한 틱 50ms)`);
  console.log(`클라이언트별 스냅샷 수신: 최소 ${minRate.toFixed(1)}Hz, 평균 ${(rates.reduce((a, b) => a + b, 0) / rates.length).toFixed(1)}Hz`);
  const ok = minRate >= 18 && maxTick < 25;
  console.log(ok ? '부하 시험 통과(20Hz 유지)' : '부하 시험 실패');
  cs.forEach(c => c.ws.close());
  srv.kill();
  process.exit(ok ? 0 : 1);
}
main().catch(e => { console.error(e); srv.kill(); process.exit(1); });
