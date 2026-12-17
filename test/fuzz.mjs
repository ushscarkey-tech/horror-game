// 무작위 판 시험: 서버 규칙(Match)을 빠른 가짜 시계로 여러 판 돌리며 예외와 상태 어긋남을 찾는다.
// 실행: node test/fuzz.mjs [판 수]
process.env.GMG_INTRO_S = '0';
process.env.GMG_GHOST_DELAY_S = '2';
process.env.GMG_SAB_CD_S = '5';
let T = 1_700_000_000_000;
Date.now = () => T;
const { Match } = await import('../server/rules.js');
const M = await import('../server/map.js');
const { CONFIG: C } = await import('../server/config.js');

const N = Number(process.argv[2] || 40);
const problems = new Map();
const bad = (k, info) => { if (!problems.has(k)) problems.set(k, { n: 0, info }); problems.get(k).n++; };
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

for (let g = 0; g < N; g++) {
  const seed = 1000 + g;
  let rs = seed; const rnd = () => ((rs = (rs * 1103515245 + 12345) % 2147483648) / 2147483648);
  const nh = 2 + (g % 6), real = nh + 1 + (g % 2);
  const players = Array.from({ length: real }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const sent = []; let ended = null;
  const room = { onMatchEnd: (w, r) => { ended = { w, r }; } };
  const io = { send: (id, m) => sent.push([id, m]), broadcast: (m) => sent.push(['*', m]), connected: () => true };
  const bots = g % 3 === 0;
  const m = new Match(room, players, { duration: 240, ghosts: 'auto', bots, seed, ghostDelay: 10, mapSize: [120, 170, 240, 290][g % 4] }, io);
  const cl = new Map(); // 클라이언트 흉내 상태
  for (const p of m.ps.values()) if (!p.bot) cl.set(p.id, { x: p.x, y: p.y, tp: p.tp, goal: null, hold: null });
  let tick = 0;
  try {
    while (!m.over && tick < 240 * 20 + 40) {
      T += 50; tick++;
      for (const [id, c] of cl) {
        const p = m.ps.get(id);
        // 이벤트 반영(텔레포트)
        if (p.tp !== c.tp) { c.x = p.x; c.y = p.y; c.tp = p.tp; c.goal = null; }
        if (rnd() < 0.002 && !p.away) { m.markGone(id); continue; }
        if (p.away) { if (rnd() < 0.02) m.markBack(id); else continue; }
        if (p.role === 'human') {
          if (p.hidden !== null) { if (rnd() < 0.02) m.onInteract(id, { kind: 'unhide' }); m.onPos(id, { x: c.x, y: c.y, tp: c.tp }); continue; }
          if (p.jailed) { if (rnd() < 0.01) m.onInteract(id, { kind: 'signal' }); m.onPos(id, { x: c.x + (rnd() - .5), y: c.y + (rnd() - .5), tp: c.tp }); continue; }
          // 목표 고르기
          if (!c.goal || (c.started && !p.action)) {
            c.started = false;
            const opts = [];
            m.tools.forEach((t, i) => { if (t.state === 'ground') opts.push([t.x, t.y, 'pickup', i]); });
            if (p.carry.length || m.ritualOpen) opts.push([m.M.SHRINE.x + 1, m.M.SHRINE.y + 1, p.carry.length ? 'place' : 'ritual', -1]);
            if (m.sab.geumjul) m.M.GEUMJUL.forEach(s => opts.push([s.x, s.y, 'geumjul', s.id]));
            m.M.CAVES.forEach(cv => { if (m.humans().some(q => q.jailed)) opts.push([cv.rescue.x, cv.rescue.y, 'rescue', -1]); });
            (m.sab.wisps || []).forEach((w, i) => { if (!w.gone) opts.push([w.x, w.y, 'pickup', 100 + i]); });
            const s = m.M.HIDING_SPOTS[Math.floor(rnd() * m.M.HIDING_SPOTS.length)];
            opts.push([s.x, s.y, 'hide', s.id]);
            c.goal = opts[Math.floor(rnd() * opts.length)];
          }
          const [gx, gy, kind, gid] = c.goal;
          const d = dist(c.x, c.y, gx, gy);
          if (d > 1) {
            const sp = C.SPEED_WALK * 0.05, nx = c.x + (gx - c.x) / d * sp, ny = c.y + (gy - c.y) / d * sp;
            c.x = nx; c.y = ny; // 서버는 벽을 검사하지 않으므로 곧장 간다(규칙 시험용)
          } else if (!p.action) {
            m.onInteract(id, { kind, id: gid, phase: 'start' });
            c.started = true;
          }
          m.onPos(id, { x: c.x, y: c.y, tp: c.tp, yaw: rnd() * 6, pitch: 0.3 });
          if (rnd() < 0.01) m.onThrow(id, { x: c.x, y: c.y, yaw: rnd() * 6, pitch: 0.4 });
          if (rnd() < 0.01) m.onPing(id, { kind: 'here', x: c.x, y: c.y });
        } else {
          // 창귀: 가장 가까운 보이는 사람에게
          const hs = m.aliveHumans().filter(h => h.hidden === null);
          let best = null, bd = 1e9;
          for (const h of hs) { const dd = dist(c.x, c.y, h.x, h.y); if (dd < bd) { bd = dd; best = h; } }
          if (best && bd > 0.3 && bd < 10) {
            const sp = C.SPEED_GHOST * 0.05 * 0.6, nx = c.x + (best.x - c.x) / bd * sp, ny = c.y + (best.y - c.y) / bd * sp;
            [c.x, c.y] = m.M.resolveMove(nx, ny, C.PLAYER_RADIUS, m.col, true);
          }
          m.onPos(id, { x: c.x, y: c.y, tp: c.tp });
          if (rnd() < 0.005) m.onAbility(id, { kind: ['sabGeumjul', 'sabFog', 'sabWisp', p.ability && p.ability.kind][Math.floor(rnd() * 4)], x: c.x, y: c.y });
          if (rnd() < 0.003) { const s = m.M.HIDING_SPOTS.find(s => dist(c.x, c.y, s.x, s.y) < 1.8); if (s) m.onInteract(id, { kind: 'search', id: s.id }); }
        }
      }
      m.tick(0.05);
      // 스냅샷도 만들어 본다
      for (const id of cl.keys()) JSON.stringify(m.snapshotFor(id));
      // ---- 불변식
      for (const t of m.tools) {
        if (t.state === 'carried') {
          const by = m.ps.get(t.by);
          if (!by || !by.carry.includes(t.i)) bad('carried tool owner mismatch', { g, tool: t.i });
          if (by && by.jailed) bad('jailed carries tool', { g });
        }
        if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) bad('tool NaN', { g });
      }
      for (const p of m.ps.values()) {
        for (const ti of p.carry) if (m.tools[ti].by !== p.id) bad('carry list stale', { g, p: p.id });
        if (p.jailed) { const cv = m.M.nearestCave(p.x, p.y); if (dist(p.x, p.y, cv.x, cv.y) > cv.jail + 0.2) bad('jailed outside cave', { g, p: p.id, x: p.x, y: p.y }); }
        if (p.jailed && p.hidden !== null) bad('jailed and hidden', { g });
        if (!Number.isFinite(p.x)) bad('player NaN', { g });
        if (p.role === 'ghost' && p.bot) { const inHouse = m.M.BUILDINGS.some(b => p.x > b.x + 0.5 && p.x < b.x + b.w - 0.5 && p.y > b.y + 0.5 && p.y < b.y + b.h - 0.5); if (inHouse) bad('bot ghost inside building', { g, x: p.x, y: p.y }); }
      }
      if (m.ritualOpen && !m.tools.every(t => t.state === 'placed')) bad('ritualOpen but tool not placed', { g });
    }
    if (!m.over) bad('match never ended', { g });
    if (m.over && !ended) bad('room not told of end', { g });
  } catch (e) { bad('EXCEPTION ' + e.message, { g, stack: e.stack.split('\n').slice(0, 4).join(' | ') }); }
  const res = m.endInfo ? m.endInfo.winner + '/' + m.endInfo.reason : 'none';
  const evc = {}; for (const [, x] of sent) if (x.t === 'event' && x.kind !== 'sound') { const k = x.kind + (x.why ? ':' + x.why + ':' + x.what : ''); evc[k] = (evc[k] || 0) + 1; }
  if (g < 3) console.log(JSON.stringify(evc));
  console.log(`판 ${g}: 사람 ${nh} 봇 ${bots} -> ${res} 잡힘 ${m.stats.catches} 구출 ${m.stats.rescues} 놓음 ${m.stats.placed} (${tick} 틱)`);
}
console.log('\n문제:', problems.size ? '' : '없음');
for (const [k, v] of problems) console.log(` - ${k} x${v.n}`, JSON.stringify(v.info));
process.exit(problems.size ? 1 : 0);
