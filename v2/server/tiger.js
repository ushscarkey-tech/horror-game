// 산군(호랑이): 판 중간에 굴에서 나와 마을을 가로질러 다른 굴로 돌아간다.
// - 지나가는 동안 가까이에서 움직이는 사람을 알아채면 달려든다. 멈춰 있거나 숨어 있으면 지나친다(웅크려 걸으면 덜 들킨다).
// - 돌에 맞으면 달려들던 것을 멈춘다.
// - 창귀는 산군의 종이라 그동안 느려지고 사람을 잡지 못한다. 대신 가까이서 움직이는 사람이 창귀에게 보인다.
// - 마을에 한 사람만 남았으면 물어 가지 않고 놀라게만 한다(산군이 판을 끝내지 않게).
import { CONFIG as C } from './config.js';
import { gridFor, findPath } from './bots.js';

const now = () => Date.now();
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function initTiger(match) {
  match.tiger = { list: [], stage: null, warnUntil: 0, count: 0, nextAt: 0 };
}
const active = (match) => match.tiger.stage === 'walk';
export { active as tigerWalking };

function routes(match) {
  const M = match.M, grid = gridFor(match);
  const caves = M.CAVES.slice();
  const n = M.MAP_SIZE >= 240 ? 2 : 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = caves[(match.tiger.count + i * 2) % caves.length], b = caves[(match.tiger.count + i * 2 + 1) % caves.length];
    // 사람이 가장 많이 모인 쪽을 지나간다(혼자 떨어진 곳만 돌다 가지 않게). 아무도 없으면 마을 가운데
    const al = match.aliveHumans().filter(h => h.hidden === null);
    let via = [M.DANGSAN.x, M.DANGSAN.y];
    if (al.length) {
      const crowd = al.map(h => ({ h, k: al.filter(q => dist(q.x, q.y, h.x, h.y) < 25).length })).sort((p, q) => q.k - p.k);
      const pick = crowd[Math.min(i * 3, crowd.length - 1)].h;
      via = [pick.x + (match.rnd() - 0.5) * 14, pick.y + (match.rnd() - 0.5) * 14];
    }
    const L = M.MAP_SIZE - 3, cl = (v) => Math.max(3, Math.min(L, v));
    via = via.map(cl);
    const p1 = findPath(grid, a.exit.x, a.exit.y, via[0], via[1]) || [via];
    const last = p1[p1.length - 1] || via;
    const p2 = findPath(grid, last[0], last[1], b.exit.x, b.exit.y) || [[b.exit.x, b.exit.y]];
    const path = [...p1, ...p2];
    let len = 0, px = a.exit.x, py = a.exit.y;
    for (const [x, y] of path) { len += dist(px, py, x, y); px = x; py = y; }
    out.push({ x: a.exit.x, y: a.exit.y, yaw: 0, path, speed: Math.max(C.TIGER_WALK, len / C.TIGER_MAX_S), st: 'walk', target: null });
  }
  return out;
}

export function startTiger(match) {
  const T = match.tiger, t = now();
  T.stage = 'warn'; T.warnUntil = t + C.TIGER_WARN_S * 1000;
  match.ev({ kind: 'tiger', st: 'warn', dur: C.TIGER_WARN_S });
  match.ev({ kind: 'sound', name: 'roar', gain: 1 });
  for (const h of match.humans()) h.heat = 0;
}

/** 이번 틱에 산군이 이 사람의 움직임을 느꼈는지 */
function senses(tg, h, t) {
  if (t - (h.movedAt || 0) > 200) return false;
  return dist(tg.x, tg.y, h.x, h.y) < (h.crouch ? C.TIGER_SENSE_CROUCH : C.TIGER_SENSE);
}

export function updateTiger(match, dt) {
  const T = match.tiger, t = now();
  if (!T.stage) {
    const due = T.count === 0 ? match.elapsed >= match.duration * C.TIGER_AT[0] || match.tools.filter(q => q.state === 'placed').length >= C.TIGER_FIRST_PLACED
      : T.count < C.TIGER_AT.length && match.elapsed >= match.duration * C.TIGER_AT[T.count] && t > T.nextAt;
    // 의식이나 금줄과 겹치지 않게 기다린다
    if (due && !match.ghostsAsleep && !match.sab.geumjul && !(match.spell.sitting >= match.ritualNeed() && match.ritualOpen)) startTiger(match);
    return;
  }
  if (T.stage === 'warn') {
    if (t < T.warnUntil) return;
    T.stage = 'walk'; T.list = routes(match); T.count++;
    match.ev({ kind: 'tiger', st: 'walk' });
    return;
  }
  for (const tg of T.list) {
    let speed = tg.speed, goal = tg.path[0];
    if (t < (tg.stunUntil || 0)) continue;
    if (tg.target) {
      const h = match.ps.get(tg.target);
      if (!h || h.jailed || h.hidden !== null || h.away || t > tg.giveUpAt) { tg.target = null; tg.st = 'walk'; rejoin(match, tg); continue; }
      if (dist(tg.x, tg.y, h.x, h.y) < C.TIGER_CATCH) { bite(match, tg, h); tg.target = null; tg.st = 'walk'; tg.calmUntil = t + C.TIGER_CALM_S * 1000; rejoin(match, tg); continue; }
      speed = C.TIGER_CHARGE;
      if (!tg.cp || t > tg.cpAt + 400) { tg.cp = findPath(gridFor(match), tg.x, tg.y, h.x, h.y) || [[h.x, h.y]]; tg.cpAt = t; }
      while (tg.cp.length > 1 && dist(tg.x, tg.y, ...tg.cp[0]) < 0.8) tg.cp.shift();
      goal = tg.cp.length > 1 ? tg.cp[0] : [h.x, h.y];
    } else if (t > (tg.calmUntil || 0)) {
      for (const h of match.aliveHumans()) {
        if (h.hidden !== null) continue;
        if (senses(tg, h, t)) {
          h.heat = (h.heat || 0) + dt;
          if (h.heat >= C.TIGER_NOTICE_S) {
            h.heat = 0;
            tg.target = h.id; tg.st = 'charge'; tg.giveUpAt = t + C.TIGER_CHASE_S * 1000; tg.cp = null;
            match.ev({ kind: 'tiger', st: 'charge', id: h.id });
            match.sound('grab', tg.x, tg.y, 1);
            break;
          }
        } else h.heat = Math.max(0, (h.heat || 0) - dt * 0.5);
      }
      if (tg.target) continue;
    }
    if (!goal) { tg.gone = true; continue; }
    const dx = goal[0] - tg.x, dy = goal[1] - tg.y, d = Math.hypot(dx, dy);
    if (d < 0.7 && !tg.target) { tg.path.shift(); if (!tg.path.length) tg.gone = true; continue; }
    const step = Math.min(d, speed * dt);
    if (d > 1e-3) { tg.x += dx / d * step; tg.y += dy / d * step; tg.yaw = Math.atan2(-dx, -dy); }
  }
  T.list = T.list.filter(q => !q.gone);
  if (!T.list.length) { T.stage = null; T.nextAt = t + 30000; match.ev({ kind: 'tiger', st: 'gone' }); }
}

// 쫓다 만 자리에서 원래 가던 굴로 돌아간다
function rejoin(match, tg) {
  const end = tg.path[tg.path.length - 1] || [tg.x, tg.y];
  tg.path = findPath(gridFor(match), tg.x, tg.y, end[0], end[1]) || [end];
}

function bite(match, tg, h) {
  if (match.aliveHumans().length <= 1) {
    h.markUntil = now() + C.TIGER_SPARE_REVEAL_S * 1000;
    match.dropTools(h);
    match.ev({ kind: 'tiger', st: 'spare', id: h.id });
    match.sound('roar', tg.x, tg.y, 1);
    return;
  }
  match.catchHuman(h, null, 'tiger');
}

/** 돌이 산군에 맞았는지. 맞으면 휘청이고 쫓던 것을 그만둔다 */
export function stoneOnTiger(match, x, y, h, by) {
  if (!active(match)) return false;
  for (const tg of match.tiger.list) {
    if (dist(x, y, tg.x, tg.y) > 1.3 || h > 1.9) continue;
    tg.stunUntil = now() + C.TIGER_STUN_S * 1000; tg.calmUntil = tg.stunUntil + C.TIGER_CALM_S * 1000;
    if (tg.target) { tg.target = null; tg.st = 'walk'; rejoin(match, tg); }
    match.ev({ kind: 'tiger', st: 'hit', by });
    return true;
  }
  return false;
}
