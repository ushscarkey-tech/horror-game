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
{ // 돌무더기: 다 쓰면 무더기에서 3개까지 다시 채우고, 무더기는 한동안 빈다. 느려진 창귀는 또 맞아도 효과 없음
  const { m, evs } = mk(3); T += 20000;
  const [h, h2] = m.humans(), g = m.ghosts()[0];
  check(m.M.STONE_PILES.length === M.stonePileCount(m.M.MAP_SIZE), `돌무더기 ${m.M.STONE_PILES.length}곳`);
  const q = m.M.STONE_PILES[0];
  h.stones = 0; h.x = q.x + 1; h.y = q.y; h.lastPosAt = T;
  m.onInteract(h.id, { kind: 'stones', id: 0, phase: 'start' });
  for (let i = 0; i < 40; i++) { T += 50; m.tick(0.05); }
  check(h.stones === C.STONE_USES, '돌무더기에서 돌을 다시 채움');
  check(evs.some(e => e.kind === 'pileTaken' && e.pile === 0), '무더기를 썼다고 알림');
  h2.stones = 1; h2.x = q.x - 1; h2.y = q.y; h2.lastPosAt = T;
  m.onInteract(h2.id, { kind: 'stones', id: 0, phase: 'start' });
  for (let i = 0; i < 40; i++) { T += 50; m.tick(0.05); }
  check(h2.stones === 1, '빈 무더기에서는 못 채움');
  check(m.snapshotFor(h2.id).pe.some(([i]) => i === 0), '스냅샷에 빈 무더기');
  T += C.STONE_PILE_REGROW_S * 1000; m.tick(0.05);
  m.onInteract(h2.id, { kind: 'stones', id: 0, phase: 'start' });
  for (let i = 0; i < 40; i++) { T += 50; m.tick(0.05); }
  check(h2.stones === C.STONE_USES, '다시 쌓이면 또 채움');
  h.stones = 3; h.x = 60; h.y = 92; g.x = 60.3; g.y = 83; h.lastPosAt = T; g.lastPosAt = T; h.stoneReadyAt = 0;
  g.slowUntil = T + 3000; g.stunUntil = 0;
  m.onThrow(h.id, { x: 60, y: 92, yaw: 0, pitch: 0.05, eye: 1.6 });
  for (let i = 0; i < 30; i++) { T += 50; m.tick(0.05); }
  check(evs.some(e => e.kind === 'stoneHit' && e.immune), '느려진 창귀는 또 맞아도 튕김');
  check(g.stunUntil < T, '튕기면 휘청이지 않음');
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
{ // 낚아채기: 앞쪽 손 닿는 거리 안은 잡고, 뒤쪽·멀리·집 너머는 헛손질
  const { m, evs } = mk(4); T += 20000;
  const g = m.ghosts()[0]; const [a, b, c] = m.humans();
  g.x = 60; g.y = 100; g.yaw = 0; // 북(-y)을 본다
  for (const h of [a, b, c]) { h.x = 10 + Math.random(); h.y = 10; }
  a.x = 60; a.y = 97.8; // 앞 2.2m
  check(m.grab(g, 0) === a && a.jailed, '앞쪽 2.2m 사람을 낚아챔');
  check(m.grab(g, 0) === null, '잡은 직후에는 잠깐 못 뻗음');
  T += 600;
  b.x = 60; b.y = 102.3; // 뒤 2.3m
  check(m.grab(g, 0) === false && !b.jailed, '등 뒤 2.3m는 헛손질');
  T += 800;
  check(m.grab(g, 0) === null, '헛손질하면 1.4초 동안 못 뻗음');
  T += 700;
  b.x = 60; b.y = 98.9; // 뒤가 아니라 앞 1.1m 안쪽: 방향 상관없음 영역
  b.x = 61.2; b.y = 100.5; // 옆 1.3m
  check(m.grab(g, 0) === b, '1.6m 안은 방향 상관없이 잡음');
  T += 600;
  c.x = 60; c.y = 96.2; // 앞 3.8m
  check(m.grab(g, 0) === false && !c.jailed, '앞 3.8m는 손이 안 닿음');
  T += 1500;
  // 집 너머: 첫 건물 옆에서
  const bd = M.BUILDINGS[0];
  g.x = bd.x - 0.6; g.y = bd.y + bd.h / 2; c.x = bd.x + 1.2; c.y = g.y;
  check(M.grabBlocked(g.x, g.y, c.x, c.y, m.col), '집 벽 너머는 막힘');
  check(m.grab(g, -Math.PI / 2) === false && !c.jailed, '집 너머 사람은 못 잡음');
  check(evs.some(e => e.kind === 'grab' && e.hit === a.id) && evs.some(e => e.kind === 'grab' && e.hit === null), '낚아채기 이벤트(잡음/헛손질)');
}
{ // 둔갑: 사람 화면에는 동료로, 낚아채면 풀림
  const { m, evs } = mk(4); T += 20000;
  const g = m.ghosts()[0]; g.ability = { kind: 'lure', readyAt: 0, uses: Infinity };
  const hs = m.humans(); hs.forEach((h, i) => { h.x = 20 + i * 5; h.y = 20; });
  g.x = 60; g.y = 100;
  check(m.useAbility(g, 'lure', 0, 0) && g.disguise, '둔갑 발동');
  const sh = m.snapshotFor(hs[0].id);
  const real = sh.players.find(e => e.id === g.id), fake = sh.players.find(e => e.id === 'dg_' + g.id);
  check(real && real.x === undefined && fake && fake.r === 0 && fake.x === 60 && hs.some(h => h.id === fake.as), '사람 화면: 창귀 자리는 비고 동료 모습(진짜 이름)으로 보임');
  const sg = m.snapshotFor(g.id);
  check(!sg.players.some(e => String(e.id).startsWith('dg_')) && sg.me.dg > 0, '창귀 자신에게는 둔갑 남은 시간');
  hs[1].x = 60; hs[1].y = 98;
  m.grab(g, 0);
  check(!g.disguise && evs.some(e => e.kind === 'unmask' && e.why === 'grab') && hs[1].jailed, '낚아채면 정체가 드러남');
  T += 41000;
  check(m.useAbility(g, 'lure', 0, 0), '쿨타임 뒤 다시 둔갑');
  T += C.DISGUISE_S * 1000 + 100; m.tick(0.05);
  check(!g.disguise && evs.some(e => e.kind === 'unmask' && e.why === 'time'), '시간이 다 되면 풀림');
}
{ // 봇 창귀 낚아채기: 팔을 들고(소리) 0.45초 뒤 뻗는다. 달려서 멀어지면 헛손질하고 멈칫
  const B = await import('../server/bots.js');
  const { m, evs } = mk(2); T += 20000;
  const h = m.humans()[0], g = m.ghosts()[0];
  g.bot = { target: null, nextAbility: T + 1e9, searchUntil: 0, wander: null, searched: new Map() };
  h.x = 60; h.y = 92; g.x = 60; g.y = 90.4; h.hidden = null;
  B.updateBot(m, g, 0.05);
  check(!h.jailed && g.bot.windAt && evs.some(e => e.kind === 'sound' && e.name === 'grab'), '봇: 1.6m에서 곧바로 잡지 않고 팔을 듦(소리)');
  T += 500; h.x = 60; h.y = 92; g.x = 60; g.y = 91; B.updateBot(m, g, 0.05);
  check(h.jailed, '봇: 그 자리에 있으면 잡힘');
  const { m: m2 } = mk(2); T += 20000;
  const h2 = m2.humans()[0], g2 = m2.ghosts()[0];
  g2.bot = { target: null, nextAbility: T + 1e9, searchUntil: 0, wander: null, searched: new Map() };
  h2.x = 60; h2.y = 92; g2.x = 60; g2.y = 90.4; h2.hidden = null;
  B.updateBot(m2, g2, 0.05);
  T += 500; h2.y = 95; g2.y = 91.2; B.updateBot(m2, g2, 0.05);
  check(!h2.jailed && g2.stunUntil > T, '봇: 달려서 멀어지면 헛손질하고 멈칫');
  check(C.SPEED_GHOST * C.BOT_SPEED_MUL > C.SPEED_WALK && C.SPEED_GHOST * C.BOT_SPEED_MUL < C.SPEED_RUN, '봇은 걷기보다 빠르고 달리기보다 느림');
}
{ // 창귀 정하기: 방장이 고른 사람
  const io = { send() {}, broadcast() {}, connected() { return true; } };
  const pl = Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, name: 'p' + i }));
  const m1 = new R.Match({}, pl, { seed: 3, duration: 600, ghosts: 1, ghostPick: 'host', ghostIds: ['p2', 'p4'], bots: false }, io);
  check(m1.ghosts().map(g => g.id).sort().join() === 'p2,p4', '방장이 고른 두 사람이 창귀');
  const m2 = new R.Match({}, pl, { seed: 3, duration: 600, ghosts: 1, ghostPick: 'host', ghostIds: ['gone'], bots: false }, io);
  check(m2.ghosts().length === 1, '고른 사람이 없으면 무작위(창귀 수 설정대로)');
  const m3 = new R.Match({}, pl.slice(0, 2), { seed: 3, duration: 600, ghosts: 1, ghostPick: 'host', ghostIds: ['p0', 'p1'], bots: false }, io);
  check(m3.humans().length === 1, '모두 골라도 사람은 한 명 남음');
}
{ // 맵 크기: 모든 크기에서 시작 자리, 도구 후보지, 숨을 곳, 금줄, 굴 출구가 막히지 않고 걸어서 갈 수 있음
  const B = await import('../server/bots.js');
  for (const L of M.MAP_SIZES) {
    const mp = M.getMap(L), col = mp.buildColliders(5);
    const grid = B._test.buildGrid(col, mp);
    const free = ([x, y]) => { const [rx, ry] = mp.resolveMove(x, y, C.PLAYER_RADIUS, col, false); return Math.hypot(rx - x, ry - y) < 0.05; };
    const pts = [
      ...mp.HUMAN_STARTS.map(p => ['사람 시작', p]),
      ...Array.from({ length: 7 }, (_, i) => ['창귀 시작', mp.ghostStart(i)]),
      ...mp.TOOLS.flatMap(t => t.spots.map(p => ['도구 ' + t.key, p])),
      ...mp.GEUMJUL.map(g => ['금줄', [g.x, g.y]]),
      ...mp.CAVES.map(c => ['굴 출구', [c.exit.x, c.exit.y]]),
      [ '호식총 앞', [mp.SHRINE.x, mp.SHRINE.y + mp.SHRINE.mound + 1]],
      ...mp.STONE_PILES.map(q => ['돌무더기', [q.x, q.y]]),
    ];
    const bad = pts.filter(([, p]) => !free(p)).map(([k, p]) => k + ' ' + p.join(','));
    check(!bad.length, `${L}m: 자리들이 막히지 않음 ${bad.slice(0, 4).join(' / ')}`);
    const [sx, sy] = mp.HUMAN_STARTS[0];
    const far = pts.concat(mp.HIDING_SPOTS.map(h => ['숨을 곳 ' + h.kind, [h.x, h.y]])).filter(([, [x, y]]) => {
      const path = B._test.findPath(grid, sx, sy, x, y);
      if (!path) return true;
      const end = path.length ? path[path.length - 1] : [sx, sy];
      return Math.hypot(end[0] - x, end[1] - y) > 3.5;
    }).map(([k, p]) => k + ' ' + p.join(','));
    check(!far.length, `${L}m: 시작 자리에서 모두 걸어 갈 수 있음(숨을 곳 ${mp.HIDING_SPOTS.length}곳) ${far.slice(0, 4).join(' / ')}`);
    const ss = new Set();
    for (let k = 1; k <= 60; k++) ss.add(R.pickToolSpots(M.mulberry32(k * 31), mp).join(''));
    check(ss.size >= 20, `${L}m: 도구 자리 조합이 다양함(60판에 ${ss.size}가지)`);
  }
  const io = { send() {}, broadcast() {}, connected() { return true; } };
  const pl = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p' + i }));
  const auto = n => new R.Match({}, pl(n), { seed: 3, duration: 600, ghosts: 'auto', bots: false, mapSize: 'auto' }, io);
  check(auto(5).mapSize === 120 && auto(10).mapSize === 170 && auto(20).mapSize === 240 && auto(29).mapSize === 290, '자동 맵 크기: 5명 120, 10명 170, 20명 240, 29명 290');
  const m29 = auto(29);
  check(m29.ghosts().length === 7 && m29.humans().length === 22, '29명: 창귀 7, 사람 22');
  const st = new Set(m29.humans().map(h => h.x + ',' + h.y));
  check(st.size === 22, '29명: 사람 시작 자리가 겹치지 않음');
  check(new R.Match({}, pl(4), { seed: 3, duration: 600, ghosts: 1, bots: false, mapSize: 240 }, io).M.MAP_SIZE === 240, '고른 맵 크기를 씀');
  check(m29.startPayload('p0').mapSize === 290, '시작 정보에 맵 크기');
}
console.log(fails ? `실패 ${fails}` : '단위 시험 통과');
process.exit(fails ? 1 : 0);
