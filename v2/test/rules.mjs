// v2 규칙 시험: 시간을 직접 흘려 보내며(빠르게) 주문, 말문, 산군, 직업, 상을 확인한다.
import assert from 'node:assert';
let T = 1_000_000;
Date.now = () => T;
process.env.GMG_INTRO_S = '0'; process.env.GMG_GHOST_DELAY_S = '0';
const { Match } = await import('../server/rules.js');
const { CONFIG: C } = await import('../server/config.js');

const langs = ['ko', 'ja', 'ja', 'ja'];
function make(n, opts = {}) {
  const evs = [];
  const io = { send: (id, m) => evs.push({ to: id, ...m }), broadcast: (m) => evs.push(m), connected: () => true };
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, lang: opts.lang || langs[i % 4] }));
  const room = { onMatchEnd: (w, r) => { m.result = [w, r]; } };
  const m = new Match(room, players, { duration: 1200, ghosts: 1, bots: true, seed: opts.seed || 7, ghostDelay: 0, mapSize: opts.map || 120 }, io);
  m.evs = evs;
  const run = (s, each) => { for (let i = 0; i < s * 20 && !m.over; i++) { T += 50; m.tick(0.05); each && each(); } };
  T += 200;
  // 봇이 시험을 방해하지 않게 묶어 둔다
  if (!opts.keepBot) for (const g of m.ghosts()) { g.stunUntil = Infinity; g.slowUntil = Infinity; g.x = 2; g.y = 2; }
  if (!opts.tiger) m.tiger.count = 9;
  return { m, run, evs, H: m.humans() };
}
const openRitual = (m) => { for (const t of m.tools) t.state = 'placed'; m.ritualOpen = true; };
const sit = (m, p) => { m.teleport(p, m.M.SHRINE.x + 1.5, m.M.SHRINE.y + 1.5); m.onInteract(p.id, { kind: 'ritual', id: 0, phase: 'start' }); };
const say = (n, x) => console.log(`${x ? '통과' : '실패'}  ${n}`);
const test = (n, f) => { try { f(); say(n, true); } catch (e) { say(n, false); console.log(e.message.split('\n').slice(0, 6).join('\n')); process.exitCode = 1; } };
const spells = (m, p) => m.snapshotFor(p.id).me.spell;

test('의식: 말하는 이는 상대 나라 말, 나머지는 그림. 모두 맞히면 다섯 마디에 이긴다', () => {
  const { m, run, H } = make(5); openRitual(m); H.slice(0, 3).forEach(p => sit(m, p));
  const speakers = new Set();
  run(60, () => {
    for (const p of H.slice(0, 3)) {
      const v = spells(m, p); if (!v || v.id === undefined) continue;
      if (v.role === 'say') { speakers.add(p.id); assert.notEqual(v.lang, p.lang); assert.equal(v.opts, undefined); }
      else { assert.equal(v.w, undefined, '고르는 사람에게 답이 새면 안 된다'); if (v.pick === undefined) m.onWord(p.id, { id: v.id, w: m.spell.q.w }); }
    }
  });
  assert.deepEqual(m.result, ['human', 'ritual']); assert.ok(speakers.size >= 2, '말하는 이가 돌아가야 한다');
  assert.ok(m.endInfo.awards.some(a => a.key === 'tongue'));
});
test('의식: 틀리면 한 마디 뒤로, 시간이 지나도 틀린 것', () => {
  const { m, run, H } = make(3); openRitual(m); H.slice(0, 2).forEach(p => sit(m, p)); m.spell.done = 2;
  run(20, () => { const q = m.spell.q; if (q && m.spell.done === 2) for (const id of q.voters) m.onWord(id, { id: q.id, w: q.opts.find(o => o !== q.w) }); });
  assert.ok(m.evs.some(e => e.kind === 'spell' && !e.ok && e.done === 1));
  const before = m.spell.done; run(C.SPELL_TIME_S + 6); assert.ok(m.spell.done <= before);
});
test('의식: 일어나면 멈춘다', () => {
  const { m, run, H } = make(3); openRitual(m); H.slice(0, 2).forEach(p => sit(m, p)); run(1); assert.ok(m.spell.q);
  m.onInteract(H[0].id, { kind: 'ritual', phase: 'stop' }); run(0.2); assert.equal(m.spell.q, null);
  assert.equal(spells(m, H[0]) ?? null, null); assert.equal(spells(m, H[1]).role, 'wait');
});
test('의식: 혼자 하는 판은 읽고 혼자 고른다(세 마디)', () => {
  const { m, run, H } = make(1); openRitual(m); sit(m, H[0]);
  run(30, () => { const v = spells(m, H[0]); if (v && v.id && v.pick === undefined) { assert.equal(v.role, 'solo'); assert.equal(v.total, 3); m.onWord(H[0].id, { id: v.id, w: v.w }); } });
  assert.deepEqual(m.result, ['human', 'ritual']);
});
const answerJail = (m, p, right = true) => { const j = m.snapshotFor(p.id).me.jail; if (j && j.id !== undefined) m.onWord(p.id, { id: j.id, w: right ? j.w : j.opts.find(o => o !== j.w) }); };
test('말문: 다섯 개 맞히면 스스로 나온다. 다시 잡히면 아홉 개', () => {
  const { m, run, H } = make(4); const p = H[0]; m.catchHuman(p, m.ghosts()[0]); assert.ok(p.jailed);
  let s = 0; run(60, () => { if (p.jailed) { s += 0.05; answerJail(m, p); } });
  assert.ok(!p.jailed); console.log(`      나오는 데 걸린 시간 ${s.toFixed(0)}초(바로 맞힐 때)`);
  assert.equal(m.snapshotFor(p.id).me.jail, undefined);
  m.catchHuman(p, m.ghosts()[0]); assert.equal(m.snapshotFor(p.id).me.jail.need, 9);
});
test('말문: 찍기만 하면 훨씬 오래 걸린다', () => {
  const { m, run, H } = make(4); const p = H[0]; m.catchHuman(p, m.ghosts()[0]); let n = 0;
  run(20, () => { const b = p.quiz.q; answerJail(m, p, false); if (b && !p.quiz.q) n++; }); assert.equal(p.quiz.ok, 0); assert.ok(n >= 2 && n <= 4, String(n));
});
test('혼자 하는 판: 첫 번째는 바로 지지 않고, 나온 뒤 또 잡히면 진다', () => {
  const { m, run, H } = make(1); const p = H[0]; m.catchHuman(p, m.ghosts()[0]); run(3); assert.ok(!m.over);
  run(50, () => p.jailed && answerJail(m, p)); assert.ok(!p.jailed && !m.over);
  m.catchHuman(p, m.ghosts()[0]); run(1); assert.deepEqual(m.result, ['ghost', 'allCaught']);
});
test('혼자 하는 판: 시간 안에 못 나오면 진다', () => { const { m, run, H } = make(1); m.catchHuman(H[0], m.ghosts()[0]); run(C.LAST_CHANCE_S + 2); assert.deepEqual(m.result, ['ghost', 'allCaught']); });

// 산군 옆에 사람을 세워 두고 움직이거나 멈춰 본다
function meet(moving, crouch, setup) {
  const { m, run, H, evs } = make(4, { tiger: true }); const p = H[0]; m.elapsedBase = 0;
  for (const h of H.slice(1)) { h.hidden = 0; }
  m.tiger.count = 0; m.startedAt = T - C.TIGER_AT[0] * 1200 * 1000; run(C.TIGER_WARN_S + 0.5);
  assert.equal(m.tiger.stage, 'walk'); setup && setup(m, p);
  let k = 0;
  run(8, () => { const tg = m.tiger.list[0]; if (!tg || p.jailed) return; const [x, y] = m.M.resolveMove(tg.x + 5, tg.y + 1, 0.4, m.col, false); p.x = x; p.y = y; p.crouch = !!crouch; if (moving) p.movedAt = T; k++; });
  return { m, p, evs, run };
}
test('산군: 멈춰 있으면 지나간다', () => { const { p } = meet(false); assert.ok(!p.jailed); });
test('산군: 움직이면 물려 간다', () => { const { p, evs } = meet(true); assert.ok(p.jailed); assert.ok(evs.some(e => e.kind === 'caught' && e.how === 'tiger')); });
test('산군: 지나간 뒤 끝나고, 창귀는 그동안 느리고 못 잡는다', () => {
  const { m, run } = meet(false); const g = m.ghosts()[0]; g.slowUntil = 0; g.stunUntil = 0;
  assert.equal(m.ghostSpeedMul(g), C.TIGER_GHOST_MUL); const h = m.humans()[1]; h.hidden = null; h.x = g.x; h.y = g.y; h.movedAt = 0; run(0.2); assert.ok(!h.jailed);
  g.stunUntil = Infinity; run(40); assert.equal(m.tiger.stage, null); assert.ok(m.evs.some(e => e.kind === 'tiger' && e.st === 'gone'));
});
test('산군: 마지막 한 사람은 물어 가지 않는다', () => {
  const { m, run, H, evs } = make(1, { tiger: true }); m.tiger.count = 0; m.startedAt = T - 0.31 * 1200 * 1000; run(C.TIGER_WARN_S + 0.5); const p = H[0];
  run(10, () => { const tg = m.tiger.list[0]; if (tg) { const [x, y] = m.M.resolveMove(tg.x + 3, tg.y, 0.4, m.col, false); p.x = x; p.y = y; p.movedAt = T; } });
  assert.ok(!p.jailed); assert.ok(evs.some(e => e.st === 'spare'));
});
test('직업: 다섯 가지가 고르게 나뉘고 재주가 듣는다', () => {
  const { m, H, run } = make(6); assert.equal(new Set(H.slice(0, 5).map(h => h.job)).size, 5);
  const by = (j) => H.find(h => h.job === j), g = m.ghosts()[0]; g.slowUntil = 0;
  g.x = by('mudang').x + 5; g.y = by('mudang').y;
  for (const j of C.JOBS) m.onAbility(by(j).id, { kind: 'job' });
  const s = m.snapshotFor(H[0].id); assert.ok(s.me.gv && s.me.gv.length === 1); assert.equal(s.wards.length, 1);
  assert.equal(by('posu').heavy, true); assert.equal(by('posu').stones, 5); assert.ok(by('simmani').freshUntil > T);
  g.x = by('deung').x; g.y = by('deung').y + 3; g.stunUntil = Infinity; run(0.1); assert.equal(m.ghostSpeedMul(g), C.JOB_WARD_MUL);
  m.onAbility(by('deung').id, { kind: 'job' }); assert.equal(m.wards.length, 1, '쿨타임');
});
test('29명이 큰 맵에서 20분: 오류 없이 돌고 틱이 가볍다', () => {
  const { m, run, H } = make(29, { map: 290, tiger: true, keepBot: true }); let worst = 0, sum = 0, n = 0, size = 0;
  run(1200, () => {
    for (const p of H) if (!p.jailed && p.hidden === null) { const [x, y] = m.M.resolveMove(p.x + Math.cos(T / 9000 + p.x) * 0.2, p.y + Math.sin(T / 7000) * 0.2, 0.4, m.col, false); m.onPos(p.id, { x, y, tp: p.tp }); } else if (p.jailed) answerJail(m, p, Math.random() < 0.5);
    worst = Math.max(worst, m.tickMs); sum += m.tickMs; if (++n % 200 === 0) size = Math.max(size, JSON.stringify(m.snapshotFor(H[0].id)).length);
  });
  console.log(`      평균 ${(sum / n).toFixed(2)}ms, 최대 ${worst.toFixed(1)}ms, 스냅샷 최대 ${size}바이트, 결과 ${m.result || '진행 중'}, 산군 ${m.tiger.count}번`);
  assert.ok(sum / n < 5); assert.ok(m.endInfo ? Array.isArray(m.endInfo.awards) : true);
});
