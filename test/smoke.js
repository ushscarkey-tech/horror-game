// 스모크 테스트: 서버를 띄우고 WebSocket 클라이언트 4개로 두 판을 흉내 낸다.
// 1판: 방 만들기, 참가, 시작, 이동, 도구 줍기, 잡기, 구출, 재접속, 시간 종료(창귀 승리)
// 2판: 같은 방에서 다시 하기, 도구 5종 모으기, 놓기, 의식(사람 승리)
// 실행: npm run smoke
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import * as M from '../server/map.js';
import { CONFIG as C } from '../server/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000 + Math.floor(Math.random() * 2000) + 1000;
const URL = `ws://localhost:${PORT}/ws`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)}s]`, ...a);
const T0 = Date.now();
let failed = false;
function check(cond, msg) {
  if (cond) log('  ok  ', msg);
  else { log('  FAIL', msg); failed = true; }
}

const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), GMG_ALLOW_SHORT: '1', GMG_INTRO_S: '30', GMG_GHOST_DELAY_S: '3' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvErr = '';
srv.stderr.on('data', d => { srvErr += d; process.stderr.write(d); });

class Bot {
  constructor(name) {
    this.name = name;
    this.events = [];
    this.waiters = [];
    this.snap = null;
    this.tp = 0;
  }
  connect() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(URL);
      this.ws.on('open', res);
      this.ws.on('error', rej);
      this.ws.on('message', d => this.onMsg(JSON.parse(d)));
    });
  }
  onMsg(m) {
    if (m.t === 'snap') {
      this.snap = m;
      if (m.me && m.me.tp > this.tp) this.tp = m.me.tp;
    } else if (m.t === 'start') {
      this.start = m; this.role = m.role; this.id = m.you;
      if (m.me) { this.x = m.me.x; this.y = m.me.y; this.tp = m.me.tp; }
    } else if (m.t === 'joined') { this.token = m.token; this.code = m.code; this.id = m.id; }
    else if (m.t === 'event' && m.kind === 'teleport') { this.x = m.x; this.y = m.y; this.tp = m.tp; }
    this.events.push(m);
    for (const w of this.waiters.slice()) if (w.pred(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.res(m); }
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  wait(pred, ms = 10000, what = '') {
    const found = this.events.find(pred);
    if (found) { this.events.splice(this.events.indexOf(found), 1); return Promise.resolve(found); }
    return new Promise((res, rej) => {
      const w = { pred, res };
      this.waiters.push(w);
      setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) { this.waiters.splice(i, 1); rej(new Error(`${this.name}: 기다림 시간 초과 ${what}`)); } }, ms);
    });
  }
  clearEvents() { this.events = []; }
  sendPos(run = true) { this.send({ t: 'pos', x: this.x, y: this.y, yaw: 0, pitch: 0, run, tp: this.tp }); }
  async moveTo(tx, ty, speed, stopDist = 0.3) {
    const dt = 1 / C.SEND_HZ;
    for (let i = 0; i < 2000; i++) {
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      if (d <= stopDist) return;
      const step = Math.min(d, speed * dt);
      this.x += dx / d * step; this.y += dy / d * step;
      this.sendPos();
      await sleep(dt * 1000);
    }
  }
  async hold(kind, id, ms) {
    this.send({ t: 'interact', kind, id, phase: 'start' });
    const t = Date.now();
    while (Date.now() - t < ms) { this.sendPos(); await sleep(50); }
  }
}

// 시작 전 이야기 시간: 움직여도 무시되고, 모두 준비를 누르면 4초 뒤 시작
async function introThenReady(bots) {
  await sleep(200);
  check(bots[0].snap && bots[0].snap.intro > 20, `이야기 시간 진행 중(${bots[0].snap && bots[0].snap.intro}s)`);
  const b0 = bots.find(b => b.role === 'human');
  const x0 = b0.x;
  b0.x += 2; b0.sendPos(); await sleep(150);
  const seen = bots[0].snap.players.find(p => p.id === b0.id);
  check(Math.abs(seen.x - x0) < 0.01, '이야기 시간에는 움직임이 무시됨');
  b0.x = x0;
  for (const b of bots) b.send({ t: 'ready' });
  const t0 = Date.now();
  while (bots[0].snap.intro > 0 && Date.now() - t0 < 8000) await sleep(100);
  check(bots[0].snap.intro === 0 && Date.now() - t0 < 6000, `모두 준비하면 곧 시작(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  // 창귀는 몇 초 늦게 움직인다
  const g = bots.find(b => b.role === 'ghost');
  await sleep(150);
  check(bots[0].snap.wake > 1, `창귀 깨어나기까지 ${bots[0].snap.wake}s`);
  const gx = g.x;
  g.x += 1.5; g.sendPos(); await sleep(150);
  const gs = bots[0].snap.players.find(p => p.id === g.id);
  check(Math.abs(gs.x - gx) < 0.01, '창귀는 깨어나기 전 움직일 수 없음');
  g.x = gx;
  const w = await bots[0].wait(m => m.t === 'event' && m.kind === 'ghostsWake', 5000, 'ghostsWake');
  check(!!w, '창귀가 깨어났다는 알림');
}

async function main() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://localhost:${PORT}/health`); if ((await r.text()) === 'ok') break; } catch {}
    await sleep(100);
  }
  log('서버 실행됨, 포트', PORT);

  const A = new Bot('A'), B = new Bot('B'), Cc = new Bot('C'), D = new Bot('D');
  const all = [A, B, Cc, D];
  for (const b of all) await b.connect();

  // 오류 처리
  B.send({ t: 'join', code: 'ZZZZ', name: 'B' });
  const e1 = await B.wait(m => m.t === 'error');
  check(e1.code === 'no_room', '없는 방 코드는 no_room 오류');

  A.send({ t: 'create', name: 'A' });
  await A.wait(m => m.t === 'joined');
  check(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(A.code), `방 코드 형식(${A.code})`);
  for (const b of [B, Cc, D]) { b.send({ t: 'join', code: A.code, name: b.name }); await b.wait(m => m.t === 'joined'); }
  const room = await A.wait(m => m.t === 'room' && m.players.length === 4);
  check(room.host === A.id, '만든 사람이 방장');

  // ------------------------------------------------------------ 1판
  // 인원 조정: 최대 4명이면 다섯 번째는 못 들어온다
  A.send({ t: 'settings', settings: { duration: 75, ghosts: 1, seed: 42, maxPlayers: 4 } });
  await A.wait(m => m.t === 'room' && m.settings.duration === 75 && m.settings.maxPlayers === 4);
  const F = new Bot('F'); await F.connect();
  F.send({ t: 'join', code: A.code, name: 'F' });
  const ef = await F.wait(m => m.t === 'error');
  check(ef.code === 'full', '최대 인원 4명으로 줄이면 다섯 번째는 full');
  F.ws.close();
  B.send({ t: 'start' }); // 방장이 아니면 무시
  await sleep(200);
  check(!all.some(b => b.start), '방장이 아니면 시작 못 함');
  A.send({ t: 'start' });
  await Promise.all(all.map(b => b.wait(m => m.t === 'start')));
  const ghosts = all.filter(b => b.role === 'ghost');
  const humans = all.filter(b => b.role === 'human');
  check(ghosts.length === 1 && humans.length === 3, `역할 배정: 창귀 ${ghosts.length}, 사람 ${humans.length}`);
  const G = ghosts[0], [H1, H2, H3] = humans;
  check(A.start.seed === 42, '시드 고정');
  await introThenReady(all);

  // 같은 방에 늦게 들어오기 막기
  const E = new Bot('E'); await E.connect();
  E.send({ t: 'join', code: A.code, name: 'E' });
  const e2 = await E.wait(m => m.t === 'error');
  check(e2.code === 'started', '시작한 방은 참가 불가(started)');
  E.ws.close();

  // 위치 방송
  for (let i = 0; i < 5; i++) { for (const b of all) b.sendPos(); await sleep(50); }
  await sleep(150);
  const sp = H2.snap.players.find(p => p.id === H1.id);
  check(sp && Math.abs(sp.x - H1.x) < 0.5, '다른 사람 위치가 스냅샷에 들어옴');

  // 순간이동 막기
  const bx = H3.x, by = H3.y;
  H3.x += 30; H3.sendPos();
  await H3.wait(m => m.t === 'event' && m.kind === 'teleport', 2000, '순간이동 교정');
  check(Math.hypot(H3.x - bx, H3.y - by) < 1, '순간이동은 서버가 되돌림');

  // 도구 줍기: H1이 가장 가까운 도구로
  const tools = A.start.tools;
  let ti = 0, best = Infinity;
  tools.forEach((t, i) => { const d = Math.hypot(t.x - H1.x, t.y - H1.y); if (d < best) { best = d; ti = i; } });
  log(`H1이 도구 ${M.TOOLS[ti].ko}(${best.toFixed(0)}m)로 이동`);
  await H1.moveTo(tools[ti].x, tools[ti].y, C.SPEED_RUN, 1.0);
  await H1.hold('pickup', ti, 1700);
  const pk = await H1.wait(m => m.t === 'event' && m.kind === 'pickup', 3000, 'pickup');
  check(pk.tool === ti && pk.by === H1.id, '도구 줍기');
  const snd = await G.wait(m => m.t === 'event' && m.kind === 'sound' && m.name === 'pickup', 1000, 'pickup sound');
  check(!!snd, '줍는 소리가 창귀에게 들림');

  // 잡기: 창귀가 H1에게 간다, H1은 그 자리에 있는다
  log('창귀가 H1에게 이동');
  const keepH1 = setInterval(() => H1.sendPos(), 50);
  await G.moveTo(H1.x, H1.y, C.SPEED_GHOST, 1.2);
  const ct = await H2.wait(m => m.t === 'event' && m.kind === 'caught', 4000, 'caught');
  clearInterval(keepH1);
  check(ct.id === H1.id, '창귀가 1.6m 안에서 잡음');
  await sleep(200);
  check(Math.hypot(H1.x - M.CAVE.x, H1.y - M.CAVE.y) <= M.CAVE.jail, '잡힌 사람은 굴 감옥으로');
  await sleep(100);
  const ts = H2.snap.tools[ti];
  check(ts.s === 0, '잡히면 들고 있던 도구가 떨어짐');

  // 감옥 밖으로 못 나감
  H1.x = M.CAVE.x + 2.9; H1.y = M.CAVE.y; H1.sendPos();
  H1.x = M.CAVE.x + 3.6; H1.sendPos();
  await sleep(150);
  const me1 = H2.snap.players.find(p => p.id === H1.id);
  check(Math.hypot(me1.x - M.CAVE.x, me1.y - M.CAVE.y) <= M.CAVE.jail, '갇힌 사람은 감옥 반경 3m 안');

  // 신호 보내기
  H1.send({ t: 'interact', kind: 'signal', phase: 'start' });
  const sg = await H2.wait(m => m.t === 'event' && m.kind === 'signal', 2000, 'signal');
  check(!!sg, '갇힌 사람의 신호가 사람에게 전달');

  // 창귀는 멀리 보내고 H2가 구출
  const gAway = G.moveTo(40, 60, C.SPEED_GHOST);
  log('H2가 굴 입구로 이동');
  await H2.moveTo(M.CAVE.exit.x, M.CAVE.exit.y - 1, C.SPEED_RUN, 0.05);
  // 입구가 아니라 굴 옆(동쪽)에서도 구출된다
  await H2.moveTo(M.CAVE.x + 7.6, M.CAVE.exit.y - 1, C.SPEED_RUN, 0.05);
  await H2.moveTo(M.CAVE.x + 7.6, M.CAVE.y, C.SPEED_RUN, 0.05);
  await H2.hold('rescue', 0, 3300);
  const rs = await H2.wait(m => m.t === 'event' && m.kind === 'rescued', 3000, 'rescued');
  check(rs.id === H1.id, '굴 옆(입구 아닌 곳)에서 3초 구출');
  await gAway;

  // 숨기와 수색
  const spot = M.HIDING_SPOTS.reduce((a, s) => Math.hypot(s.x - H3.x, s.y - H3.y) < Math.hypot(a.x - H3.x, a.y - H3.y) ? s : a);
  await H3.moveTo(spot.x, spot.y + 1.5, C.SPEED_RUN, 0.2);
  H3.send({ t: 'interact', kind: 'hide', id: spot.id, phase: 'start' });
  await H3.wait(m => m.t === 'event' && m.kind === 'hidden', 2000, 'hidden');
  await sleep(150);
  const hv = G.snap.players.find(p => p.id === H3.id);
  check(hv.h === 1 && hv.x === undefined, '창귀에게는 숨은 사람 위치가 안 보임');

  // 재접속: D의 연결을 끊고 토큰으로 이어서 하기
  const tok = D.token;
  D.ws.close();
  await sleep(300);
  const D2 = new Bot('D2'); await D2.connect();
  D2.send({ t: 'resume', token: tok });
  const st2 = await D2.wait(m => m.t === 'start', 3000, 'resume start');
  check(st2.you === D.id, '같은 토큰으로 재접속하면 같은 자리로 이어짐');
  D2.x = st2.me.x; D2.y = st2.me.y; D2.tp = st2.me.tp;
  const live = all.map(b => (b === D ? D2 : b));

  // 시간 종료 기다리기
  log('시간 종료 기다림');
  const keep = setInterval(() => { for (const b of live) if (b.role !== 'ghost' || true) try { b.sendPos(); } catch {} }, 100);
  const end1 = await A.wait(m => m.t === 'end', 60000, 'end');
  clearInterval(keep);
  check(end1.winner === 'ghost' && end1.reason === 'dawn', `1판 결과: ${end1.winner}/${end1.reason}`);

  // ------------------------------------------------------------ 2판: 의식
  for (const b of live) b.clearEvents();
  A.send({ t: 'restart' });
  await A.wait(m => m.t === 'room' && m.state === 'lobby', 3000, 'lobby');
  for (const b of live) { b.start = null; b.clearEvents(); }
  A.send({ t: 'settings', settings: { duration: 300, ghosts: 1, seed: 7 } });
  await A.wait(m => m.t === 'room' && m.settings.seed === 7);
  A.send({ t: 'start' });
  await Promise.all(live.map(b => b.wait(m => m.t === 'start', 3000, 'start2')));
  await introThenReady(live);
  const hs = live.filter(b => b.role === 'human');
  const G2 = live.find(b => b.role === 'ghost');
  // 능력과 사보타지
  check(G2.start.ability === 'lure', `창귀 능력 배정(${G2.start.ability})`);
  G2.send({ t: 'ability', kind: 'lure', x: G2.x + 10, y: G2.y + 10 });
  const lu = await hs[0].wait(m => m.t === 'event' && m.kind === 'sound' && ['pickup', 'door', 'bell', 'whisper'].includes(m.name), 2000, 'lure');
  check(!!lu, `홀림: 사람에게 가짜 소리(${lu.name})`);
  G2.send({ t: 'ability', kind: 'lure', x: G2.x, y: G2.y });
  const lf = await G2.wait(m => m.t === 'event' && m.kind === 'abilityFail', 2000, 'lure cd');
  check(lf.why === 'cooldown', '홀림 쿨타임');
  G2.send({ t: 'ability', kind: 'sabGeumjul' });
  const sj = await hs[0].wait(m => m.t === 'event' && m.kind === 'sabotage', 2000, 'sabGeumjul');
  await sleep(120);
  check(sj.sab === 'geumjul' && Array.isArray(hs[0].snap.sab.gj) && hs[0].snap.sab.gj[0] > 40, '금줄 끊기: 제한 시간과 함께 시작');
  G2.send({ t: 'ability', kind: 'sabFog' });
  const pf = await G2.wait(m => m.t === 'event' && m.kind === 'abilityFail', 2000, 'team cd');
  check(pf.why === 'cooldown', '사보타지 팀 공유 쿨타임');
  // 두 사람이 당산나무와 장승 금줄을 동시에 붙잡는다
  await Promise.all([0, 1].map(k => hs[k].moveTo(M.GEUMJUL[k].x, M.GEUMJUL[k].y, C.SPEED_RUN, 0.4)));
  const solo = hs[0].hold('geumjul', 0, 1500);
  await solo; await sleep(100);
  check(hs[0].snap.sab.gj && hs[0].snap.sab.gj[1] === 0, '금줄: 한 곳만 붙잡으면 진행이 안 됨');
  await Promise.all([0, 1].map(k => hs[k].hold('geumjul', k, 3600)));
  const gr = await hs[2].wait(m => m.t === 'event' && m.kind === 'sabResolved' && m.sab === 'geumjul', 3000, 'geumjul resolved');
  await sleep(120);
  check(!!gr && !hs[2].snap.sab.gj, '금줄: 두 곳을 동시에 붙잡으면 풀림');
  const tl = A.start.tools;
  log('2판: 사람 3명이 도구 5종을 모음');
  // 도구를 사람에게 나눠 준다
  const assign = [[0, 3], [1, 4], [2]];
  await Promise.all(hs.map(async (h, k) => {
    for (const i of assign[k]) {
      await h.moveTo(tl[i].x, tl[i].y, C.SPEED_RUN, 1.0);
      await h.hold('pickup', i, 1700);
      await h.wait(m => m.t === 'event' && m.kind === 'pickup' && m.tool === i, 3000, 'pickup ' + i);
    }
    await h.moveTo(M.SHRINE.x, M.SHRINE.y + 4.2, C.SPEED_RUN, 0.3);
    await h.hold('place', 0, 2300);
  }));
  const ro = await A.wait(m => m.t === 'event' && m.kind === 'ritualOpen', 3000, 'ritualOpen');
  check(!!ro, '도구 5종을 모두 놓으면 의식이 열림');
  // 사람 3명이면 의식 인원은 2명(C.ritualNeed). 한 명만 하면 진행 안 됨
  check(hs[0].snap.need === C.ritualNeed(3) && C.ritualNeed(3) === 2 && C.ritualNeed(4) === 2 && C.ritualNeed(7) === 3, `의식 인원: 사람 3~6명이면 2명(받은 값 ${hs[0].snap.need})`);
  hs[0].send({ t: 'interact', kind: 'ritual', phase: 'start' });
  const t2 = Date.now();
  while (Date.now() - t2 < 2000) { for (const h of hs) h.sendPos(); await sleep(50); }
  check(hs[0].snap.ritual === 0, '필요 인원(2명) 미만이면 의식이 진행되지 않음');
  hs[1].send({ t: 'interact', kind: 'ritual', phase: 'start' });
  const keep2 = setInterval(() => { for (const h of hs) h.sendPos(); }, 50);
  const end2 = await A.wait(m => m.t === 'end', 12000, 'end2');
  clearInterval(keep2);
  check(end2.winner === 'human' && end2.reason === 'ritual', `2판 결과: ${end2.winner}/${end2.reason}`);

  for (const b of live) b.ws.close();
}

main().catch(e => { log('오류', e.message); failed = true; }).finally(() => {
  srv.kill();
  if (srvErr.includes('Error')) failed = true;
  log(failed ? '스모크 테스트 실패' : '스모크 테스트 통과');
  process.exit(failed ? 1 : 0);
});
