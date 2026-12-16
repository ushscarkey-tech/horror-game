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
{ // 사보타지: 금줄 실패, 안개, 도깨비불
  const { m, evs } = mk(4); T += 20000;
  const g = m.ghosts()[0]; const hs = m.humans();
  for (const tl of m.tools.slice(0, 2)) { tl.state = 'placed'; tl.x = M.SHRINE.x; tl.y = M.SHRINE.y; }
  check(m.useAbility(g, 'sabGeumjul'), '금줄 끊기 발동');
  check(!m.useAbility(g, 'sabFog'), '다른 사보타지는 쿨타임');
  hs[0].x = M.GEUMJUL[0].x; hs[0].y = M.GEUMJUL[0].y;
  m.onInteract(hs[0].id, { kind: 'geumjul', id: 0, phase: 'start' });
  for (let i = 0; i < 20 * 10; i++) { T += 50; m.tick(0.05); }
  check(!!m.sab.geumjul && m.sab.geumjul.prog === 0, '금줄: 2명 이상 살아 있으면 한 곳만 붙잡아서는 안 풀림');
  T = m.sab.geumjul.until + 10; m.tick(0.05);
  check(evs.some(e => e.kind === 'sabFailed') && m.tools.filter(t => t.state === 'placed').length === 1, '금줄 실패: 놓인 도구 하나가 흩어짐');
  const snapG = m.snapshotFor(g.id);
  check(snapG.me.reveal && snapG.me.reveal.length === hs.length, '금줄 실패: 모든 사람이 창귀에게 드러남');
  T += 80000;
  check(m.useAbility(g, 'sabFog'), '안개 발동');
  hs.forEach((h, i) => { h.x = g.x + 10 + i; h.y = g.y; h.crouch = i === 0; });
  const sf = m.snapshotFor(g.id);
  check(sf.sab.fog > 30 && sf.me.reveal.length === hs.length - 1, '안개: 웅크리지 않은 사람만 창귀에게 보임');
  T += 36000; m.tick(0.05);
  check(!m.snapshotFor(g.id).sab.fog && evs.some(e => e.kind === 'sabResolved' && e.sab === 'fog'), '안개는 시간이 지나면 걷힘');
  T += 80000;
  check(m.useAbility(g, 'sabWisp'), '도깨비불 발동');
  const ws = m.snapshotFor(hs[1].id).sab.wisp;
  check(ws && ws.length === C.WISP_COUNT, '도깨비불: 가짜 도구 3개');
  const h = hs[1]; h.x = ws[0][0]; h.y = ws[0][1];
  m.onInteract(h.id, { kind: 'pickup', id: 100 + ws[0][3], phase: 'start' });
  for (let i = 0; i < 40; i++) { T += 50; m.tick(0.05); }
  check(evs.some(e => e.kind === 'wispBurst' && e.id === h.id) && h.carry.length === 0, '도깨비불을 주우면 터지고 도구는 안 생김');
  check((m.snapshotFor(g.id).me.reveal || []).length >= 1, '도깨비불에 걸린 사람은 드러남');
  for (const sp of M.GEUMJUL) check(M.resolveMove(sp.x, sp.y, C.PLAYER_RADIUS, m.col, false).every((v, i) => Math.abs(v - [sp.x, sp.y][i]) < 0.01), `금줄 자리 ${sp.kind}는 걸어 들어갈 수 있음`);
}
{ // 도구 자리: 판마다 다양하게, 모든 후보지가 걸어 갈 수 있고 언젠가는 뽑힘
  const col = M.buildColliders(7);
  const seen = new Set(), used = M.TOOLS.map(t => t.spots.map(() => 0));
  for (let s = 1; s <= 500; s++) {
    const idx = R.pickToolSpots(M.mulberry32(s * 7919));
    seen.add(idx.join(''));
    idx.forEach((k, i) => used[i][k]++);
  }
  check(seen.size >= 300, `도구 자리 조합이 판마다 달라짐(500판에 ${seen.size}가지)`);
  check(used.every(u => u.every(n => n > 0)), '도구 후보지가 모두 한 번 이상 뽑힘');
  for (const t of M.TOOLS) for (const [x, y] of t.spots) {
    const [a, b] = M.resolveMove(x, y, C.PLAYER_RADIUS, col, false);
    if (Math.hypot(a - x, b - y) > 0.01) check(false, `${t.ko} 후보지 (${x}, ${y})가 막힘`);
  }
}
{ // 물건 지키기 막기: 창귀가 도구 곁에 오래 버티면 경고 뒤 도구가 먼 후보지로 옮겨 감
  const { m, evs } = mk(3); T += 20000;
  const g = m.ghosts()[0], tl = m.tools[0];
  const ox = tl.x, oy = tl.y;
  g.x = ox + 3; g.y = oy;
  const step = (sec) => { for (let i = 0; i < sec * 20; i++) { T += 50; m.tick(0.05); g.lastPosAt = T; } };
  step(C.TOOL_GUARD_WARN_S + 0.2);
  check(evs.some(e => e.kind === 'guardWarn' && e.tool === 0), '오래 머물면 창귀에게 경고');
  check(tl.x === ox && tl.y === oy, '경고 때는 아직 제자리');
  g.x = ox + 40; step(3); g.x = ox + 3;
  step(C.TOOL_GUARD_S - C.TOOL_GUARD_WARN_S + 3 * C.TOOL_GUARD_DECAY_PER_S + 1);
  check(evs.some(e => e.kind === 'toolFled' && e.tool === 0), '버티면 도구가 옮겨 감');
  check(Math.hypot(tl.x - ox, tl.y - oy) >= C.TOOL_GUARD_MOVE_MIN, `원래 자리에서 멀리 옮겨 감(${Math.hypot(tl.x - ox, tl.y - oy).toFixed(1)}m)`);
  check(M.TOOLS[0].spots.some(([x, y]) => x === tl.x && y === tl.y), '옮겨 간 곳은 그 도구의 후보지');
  const t1 = m.tools[1]; g.x = t1.x + 30; g.y = t1.y; const before = [t1.x, t1.y];
  step(C.TOOL_GUARD_S + 2);
  check(t1.x === before[0] && t1.y === before[1], '멀리 있는 창귀는 상관없음');
}
{ // 숨은 사람은 포효·도깨비불 표시로도 창귀에게 드러나지 않음
  const { m } = mk(3); T += 20000;
  const [h, h2] = m.humans(), g = m.ghosts()[0];
  const s = M.HIDING_SPOTS[0];
  h.x = s.x; h.y = s.y; m.onInteract(h.id, { kind: 'hide', id: s.id });
  h.markUntil = T + 5000;
  g.x = 60; g.y = 60;
  g.ability = { kind: 'roar', readyAt: 0, uses: 2 };
  m.useAbility(g, 'roar');
  const rv = (m.snapshotFor(g.id).me.reveal || []);
  check(h.hidden !== null, '숨기 성공');
  check(!rv.some(([x, y]) => x === Math.round(s.x * 100) / 100 && y === Math.round(s.y * 100) / 100), '포효 때 숨은 사람 자리는 안 보임');
  check(rv.length === 1, '숨지 않은 사람은 포효로 드러남');
}
{ // 준비 안 한 사람이 나가도 이야기 시간을 다 기다리지 않음
  process.env.GMG_INTRO_S = '150';
  const conn = new Set(['p0', 'p1', 'p2']);
  const io = { send() {}, broadcast() {}, connected: (id) => conn.has(id) };
  const m = new R.Match({}, ['p0', 'p1', 'p2'].map(id => ({ id, name: id })), { seed: 7, duration: 600, ghosts: 1, bots: false, ghostDelay: 10 }, io);
  process.env.GMG_INTRO_S = '0';
  m.onReady('p0'); m.onReady('p1');
  check(m.inIntro && m.introUntil - T > 100000, '한 명이 준비 안 하면 기다림');
  conn.delete('p2'); T += 50; m.tick(0.05);
  check(m.introUntil - T <= C.INTRO_READY_COUNTDOWN_S * 1000, '그 사람이 끊기면 남은 사람끼리 곧 시작');
}
console.log(fails ? `실패 ${fails}` : '단위 시험 통과');
process.exit(fails ? 1 : 0);
