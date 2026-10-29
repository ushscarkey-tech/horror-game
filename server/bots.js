// 빈 창귀 자리를 채우는 아주 단순한 봇.
// 가장 가까운 사람(숨지 않고 갇히지 않은)에게 직선으로 다가가고, 벽은 통과한다.
// 보이는 사람이 없으면 숨을 곳을 돌아다니며 가끔 수색한다. 5초마다 능력이나 사보타지를 아무거나 쓴다.

import { CONFIG as C } from './config.js';
import * as M from './map.js';

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function updateBot(match, p, dt) {
  const b = p.bot;
  const t = Date.now();
  if (p.role !== 'ghost') return;

  // 수색 중이면 멈춰 있는다(match.tick이 진행을 처리)
  if (p.action && p.action.kind === 'search') return;

  const targets = match.humans().filter(h => !h.jailed && h.hidden === null && !h.away);
  let tx, ty;
  let nearest = null, nd = Infinity;
  for (const h of targets) {
    const d = dist(p.x, p.y, h.x, h.y);
    if (d < nd) { nd = d; nearest = h; }
  }
  if (nearest && nd < 45) {
    tx = nearest.x; ty = nearest.y;
    b.wander = null;
  } else {
    if (!b.wander || dist(p.x, p.y, b.wander.x, b.wander.y) < 1.2) {
      const spots = M.HIDING_SPOTS;
      const s = spots[Math.floor(match.rnd() * spots.length)];
      b.wander = { x: s.x, y: s.y, spot: s.id };
    }
    tx = b.wander.x; ty = b.wander.y;
  }

  // 숨을 곳 가까이 오면 가끔 수색
  for (const s of M.HIDING_SPOTS) {
    if (dist(p.x, p.y, s.x, s.y) > C.SEARCH_RADIUS) continue;
    const last = b.searched.get(s.id) || 0;
    if (t - last < 20000) continue;
    b.searched.set(s.id, t);
    if (match.rnd() < C.BOT_SEARCH_CHANCE || (b.wander && b.wander.spot === s.id)) {
      p.action = { kind: 'search', id: s.id, start: t, t: 0 };
      if (b.wander && b.wander.spot === s.id) b.wander = null;
      return;
    }
  }

  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.05) {
    const step = Math.min(d, C.SPEED_GHOST * 0.97 * dt);
    let nx = p.x + (dx / d) * step, ny = p.y + (dy / d) * step;
    // 나무에 걸리면 옆으로 비킨다
    const [rx, ry] = M.resolveMove(nx, ny, C.PLAYER_RADIUS, match.col, true);
    if (dist(rx, ry, p.x, p.y) < step * 0.3) {
      const side = (Math.floor(t / 1500) % 2 ? 1 : -1);
      nx = p.x + (-dy / d) * step * side; ny = p.y + (dx / d) * step * side;
      [p.x, p.y] = M.resolveMove(nx, ny, C.PLAYER_RADIUS, match.col, true);
    } else { p.x = rx; p.y = ry; }
    p.yaw = Math.atan2(-dx, -dy); // three.js 기준: yaw 0이면 -Z(북)를 본다
    match.checkPhase(p);
  }

  // 능력
  if (t >= b.nextAbility) {
    b.nextAbility = t + C.BOT_ABILITY_EVERY_S * 1000;
    const opts = [];
    if (p.ability && t >= p.ability.readyAt && p.ability.uses > 0) opts.push(p.ability.kind);
    if (t >= match.sab.readyAt) {
      if (match.sab.used.lamps < C.SABOTAGE_USES && !match.sab.lamps) opts.push('sabLamps');
      if (match.sab.used.plague < C.SABOTAGE_USES && !match.sab.plague) opts.push('sabPlague');
    }
    if (opts.length) {
      const k = opts[Math.floor(match.rnd() * opts.length)];
      let lx, ly;
      if (k === 'lure') {
        const a = match.rnd() * Math.PI * 2, r = 8 + match.rnd() * 12;
        const base = nearest || p;
        lx = base.x + Math.cos(a) * r; ly = base.y + Math.sin(a) * r;
        const dd = dist(lx, ly, p.x, p.y);
        if (dd > C.LURE_RANGE) { lx = p.x + (lx - p.x) * C.LURE_RANGE / dd; ly = p.y + (ly - p.y) * C.LURE_RANGE / dd; }
      }
      match.useAbility(p, k, lx, ly);
    }
  }
}
