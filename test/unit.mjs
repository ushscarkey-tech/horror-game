// 서버 규칙 단위 시험(서버를 띄우지 않는다): 돌 맞히기, 달리기 기력(인터넷 지연), 굴 나눠 넣기와 구출
// 실행: GMG_INTRO_S=0 node test/unit.mjs
process.env.GMG_INTRO_S = '0';
let T = 1e12; Date.now = () => T;
const R = await import('../server/rules.js');
const M = await import('../server/map.js');
const { CONFIG: C } = await import('../server/config.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const mk = (n) => {
  const evs = [];
  const io = { send(id, m) { evs.push(m); }, broadcast(m) { evs.push(m); }, connected() { return true; } };
  const m = new R.Match({}, Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p' + i })), { seed: 7, duration: 600, ghosts: 1, bots: false, ghostDelay: 10 }, io);
  return { m, evs };
};

{ // 돌: 9m 앞 창귀에 맞으면 휘청(못 잡음) 뒤 느려짐
  const { m, evs } = mk(3); T += 20000;
  const [h, h2] = m.humans(), g = m.ghosts()[0];
  h.x = 60; h.y = 92; g.x = 60.3; g.y = 83;
  m.onThrow(h.id, { x: 60, y: 92, yaw: 0, pitch: 0.05, eye: 1.6 });
  for (let i = 0; i < 30; i++) { T += 50; m.tick(0.05); }
  check(evs.some(e => e.kind === 'stoneHit' && e.gid === g.id), '돌이 포물선으로 날아가 창귀에 맞음');
  check(g.slowUntil > T, '맞은 창귀는 느려짐');
  g.stunUntil = T + 500; h2.x = g.x + 0.5; h2.y = g.y; m.tick(0.05);
  check(!h2.jailed, '휘청이는 동안은 못 잡음');
  g.stunUntil = 0; m.tick(0.05);
  check(h2.jailed, '휘청임이 끝나면 다시 잡음');
  const arc = M.stoneArc(M.stoneLaunch(60, 100, 1.6, 0, 0.45), m.col);
  check(arc.end.t > 1 && Math.hypot(arc.end.x - 60, arc.end.y - 100) > 12, '위를 보고 던지면 멀리 날아감');
}
{ // 기력: 지연(0~200ms)이 있어도 6초 달리면 바닥
  const { m } = mk(3); T += 20000;
  const h = m.humans()[0]; h.x = 60; h.y = 100; h.lastPosAt = T;
  let seed = 1; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t0 = T; let prev = 0;
  for (let k = 1; k <= 125; k++) {
    const at = Math.max(prev + 1, k * 50 + r() * 200); prev = at;
    T = t0 + at; m.onPos(h.id, { x: 60, y: 100 - (k * 0.05) * 6.3 * (k <= 120 ? 1 : 0) - (k > 120 ? 37.8 : 0), yaw: 0, pitch: 0, run: k <= 120, tp: h.tp });
  }
  check(h.stamina < 0.1 && h.tired, `지연이 있어도 6초 달리면 기력이 바닥(서버 ${h.stamina.toFixed(2)})`);
}
{ // 굴: 나눠 넣고, 굴 옆에서 구출
  const { m } = mk(6);
  const hs = m.humans(), g = m.ghosts()[0];
  for (const h of hs.slice(0, 2)) m.catchHuman(h, g);
  check(M.nearestCave(hs[0].x, hs[0].y) !== M.nearestCave(hs[1].x, hs[1].y), '두 번째로 잡힌 사람은 다른 굴로');
  const cv = M.nearestCave(hs[1].x, hs[1].y), res = hs[4];
  res.x = cv.x - 7.6; res.y = cv.y - 2;
  check(m.validAction(res, 'rescue', 0), '굴 옆/뒤에서도 구출 가능');
  res.action = { kind: 'rescue', start: T, t: 0 }; m.completeAction(res);
  check(!hs[1].jailed && hs[0].jailed, '그 굴 사람만 풀려남');
}
console.log(fails ? `실패 ${fails}` : '단위 시험 통과');
process.exit(fails ? 1 : 0);
