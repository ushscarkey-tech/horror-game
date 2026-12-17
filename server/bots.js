// 빈 창귀 자리를 채우는 봇.
// - 보이는 사람(22m 안, 웅크린 사람은 9m 안, 숨지 않고 갇히지 않은)을 쫓는다.
// - 달리는 발소리(26m)나 떨어진 돌 소리(40m)가 들리면 그쪽으로 가 본다.
// - 돌에 맞으면 잠깐 멈췄다가 한동안 느려진다.
// - 아무도 없으면 숨을 곳을 돌아다니며 가끔 수색한다. 5초마다 능력이나 사보타지를 아무거나 쓴다.
// - 집, 나무, 바위는 못 지나가므로 1m 격자 길찾기(A*)로 돌아간다. 담장은 통과한다.

import { CONFIG as C } from './config.js';
import * as M from './map.js';

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const N = M.MAP_SIZE; // 1칸 = 1m

// 창귀가 갈 수 없는 칸(경기마다 한 번 만든다)
function buildGrid(col) {
  const g = new Uint8Array(N * N);
  const pad = C.PLAYER_RADIUS + 0.35;
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) {
    const x = cx + 0.5, y = cy + 0.5;
    let b = 0;
    for (const c of col.circles) if (c.ghost && dist(x, y, c.x, c.y) < c.r + pad) { b = 1; break; }
    if (!b) for (const q of col.rects) if (q.ghost && x > q.x0 - pad && x < q.x1 + pad && y > q.y0 - pad && y < q.y1 + pad) { b = 1; break; }
    if (!b && x > M.streamXAt(Math.max(y, M.STREAM.points[0][1])) - M.STREAM.width / 2 - pad) b = 1;
    g[cy * N + cx] = b;
  }
  return g;
}

// A*: 시작 칸에서 목표 칸까지 칸 목록(목표가 막혀 있으면 가장 가까운 빈 칸)
function findPath(grid, sx, sy, tx, ty) {
  const ci = (x, y) => y * N + x;
  const clampC = (v) => Math.max(0, Math.min(N - 1, Math.floor(v)));
  let s = [clampC(sx), clampC(sy)], t = [clampC(tx), clampC(ty)];
  const free = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !grid[ci(x, y)];
  const nearestFree = ([x, y]) => {
    if (free(x, y)) return [x, y];
    for (let r = 1; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (free(x + dx, y + dy)) return [x + dx, y + dy];
    return [x, y];
  };
  s = nearestFree(s); t = nearestFree(t);
  const start = ci(...s), goal = ci(...t);
  const gS = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  const open = [start]; gS[start] = 0;
  const inOpen = new Uint8Array(N * N); inOpen[start] = 1;
  const h = (i) => { const x = i % N, y = (i / N) | 0; return Math.hypot(x - t[0], y - t[1]); };
  const fS = new Float32Array(N * N).fill(Infinity); fS[start] = h(start);
  let iter = 0;
  while (open.length && iter++ < 6000) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (fS[open[k]] < fS[open[bi]]) bi = k;
    const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop(); inOpen[cur] = 0;
    if (cur === goal) break;
    closed[cur] = 1;
    const x = cur % N, y = (cur / N) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!free(nx, ny)) continue;
      if (dx && dy && (!free(x + dx, y) || !free(x, y + dy))) continue; // 모서리 자르지 않기
      const ni = ci(nx, ny);
      if (closed[ni]) continue;
      const ng = gS[cur] + (dx && dy ? 1.414 : 1);
      if (ng < gS[ni]) { gS[ni] = ng; from[ni] = cur; fS[ni] = ng + h(ni); if (!inOpen[ni]) { open.push(ni); inOpen[ni] = 1; } }
    }
  }
  if (from[goal] < 0 && goal !== start) return null;
  const out = [];
  for (let i = goal; i !== start && i >= 0; i = from[i]) out.push([i % N + 0.5, ((i / N) | 0) + 0.5]);
  out.reverse();
  // 일직선으로 보이는 칸은 건너뛰어 부드럽게
  const lineFree = (ax, ay, bx, by) => {
    const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L * 2);
    for (let k = 1; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; if (!free(Math.floor(x), Math.floor(y))) return false; }
    return true;
  };
  const smooth = [];
  let ax = sx, ay = sy;
  for (let k = 0; k < out.length; k++) {
    const nxt = out[k + 1];
    if (nxt && lineFree(ax, ay, nxt[0], nxt[1])) continue;
    smooth.push(out[k]); ax = out[k][0]; ay = out[k][1];
  }
  return smooth;
}

export function updateBot(match, p, dt) {
  const b = p.bot;
  const t = Date.now();
  if (p.role !== 'ghost') return;
  if (!match.botGrid) match.botGrid = buildGrid(match.col);

  // 수색 중이면 멈춰 있는다(match.tick이 진행을 처리)
  if (p.action && p.action.kind === 'search') return;
  // 돌에 맞아 휘청이는 동안은 멈춘다
  if (t < p.stunUntil) { b.windAt = 0; return; }

  // ---- 무엇을 쫓을지: 보이는 사람 > 들린 소리 > 돌아다니기
  const targets = match.humans().filter(h => !h.jailed && h.hidden === null && !h.away);
  let tx, ty, nearest = null, nd = Infinity;
  for (const h of targets) {
    const d = dist(p.x, p.y, h.x, h.y);
    const see = h.crouch ? C.BOT_SEE_CROUCH : C.BOT_SEE;
    const heard = h.run && !h.crouch && d < C.BOT_HEAR_RUN;
    if ((d < see || heard) && d < nd) { nd = d; nearest = h; }
  }
  if (nearest) {
    tx = nearest.x; ty = nearest.y;
    b.wander = null; b.investigate = { x: nearest.x, y: nearest.y, until: t + 6000 }; // 놓치면 마지막 본 자리로
  } else if (match.lastNoise && t - match.lastNoise.at < 1500 && dist(p.x, p.y, match.lastNoise.x, match.lastNoise.y) < C.BOT_HEAR_STONE && (!b.heardAt || b.heardAt < match.lastNoise.at)) {
    b.heardAt = match.lastNoise.at;
    b.investigate = { x: match.lastNoise.x, y: match.lastNoise.y, until: t + 12000 };
    tx = b.investigate.x; ty = b.investigate.y;
  } else if (b.investigate && t < b.investigate.until && dist(p.x, p.y, b.investigate.x, b.investigate.y) > 1.5) {
    tx = b.investigate.x; ty = b.investigate.y;
  } else if (match.sab.geumjul) {
    // 금줄이 끊긴 동안: 가까운 금줄 자리에서 기다린다(사람이 고치러 온다)
    const g = M.GEUMJUL.reduce((a, c) => (dist(p.x, p.y, c.x, c.y) < dist(p.x, p.y, a.x, a.y) ? c : a));
    const a = (p.id.length * 1.7) % (Math.PI * 2);
    tx = g.x + Math.cos(a) * 4; ty = g.y + Math.sin(a) * 4;
  } else {
    b.investigate = null;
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

  // ---- 길찾기: 0.6초마다 또는 목표가 3m 넘게 바뀌면 다시 찾는다
  if (!b.path || t > b.pathAt + 600 || dist(tx, ty, b.pathTx, b.pathTy) > 3) {
    b.path = findPath(match.botGrid, p.x, p.y, tx, ty) || [[tx, ty]];
    b.pathAt = t; b.pathTx = tx; b.pathTy = ty;
  }
  while (b.path.length > 1 && dist(p.x, p.y, b.path[0][0], b.path[0][1]) < 0.8) b.path.shift();
  const wp = b.path.length ? (b.path.length === 1 && dist(tx, ty, b.path[0][0], b.path[0][1]) < 1.5 ? [tx, ty] : b.path[0]) : [tx, ty];
  const dx = wp[0] - p.x, dy = wp[1] - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.05) {
    const step = Math.min(d, C.SPEED_GHOST * C.BOT_SPEED_MUL * (t < p.slowUntil ? C.STONE_SLOW_MUL : 1) * dt);
    const [rx, ry] = M.resolveMove(p.x + (dx / d) * step, p.y + (dy / d) * step, C.PLAYER_RADIUS, match.col, true);
    p.x = rx; p.y = ry;
    p.yaw = Math.atan2(-dx, -dy); // three.js 기준: yaw 0이면 -Z(북)를 본다
    match.checkPhase(p);
  }

  // 낚아채기: 손 닿을 만큼 다가오면 팔을 들고(소리), 잠깐 뒤 뻗는다. 그 사이 달려서 멀어지면 헛손질하고 멈칫
  if (b.windAt) {
    if (t - b.windAt >= C.BOT_GRAB_WINDUP_S * 1000) {
      b.windAt = 0;
      const h = match.ps.get(b.windId);
      const yaw = h ? Math.atan2(-(h.x - p.x), -(h.y - p.y)) : p.yaw;
      const r = match.grab(p, yaw, C.BOT_GRAB_HIT);
      if (r === false) p.stunUntil = t + C.BOT_GRAB_MISS_STOP_S * 1000;
    }
  } else if (nearest && !nearest.jailed && dist(p.x, p.y, nearest.x, nearest.y) < C.BOT_GRAB_REACH && t >= p.grabReadyAt) {
    b.windAt = t; b.windId = nearest.id;
    match.sound('grab', p.x, p.y, 0.8);
  }

  // 능력
  if (t >= b.nextAbility) {
    b.nextAbility = t + C.BOT_ABILITY_EVERY_S * 1000;
    const opts = [];
    if (p.ability && t >= p.ability.readyAt && p.ability.uses > 0) opts.push(p.ability.kind);
    // 사보타지는 어느 것도 걸려 있지 않을 때만. 금줄은 도구가 호식총에 놓였을 때 더 자주 고른다
    if (t >= match.sab.readyAt && !C.SABOTAGES.some(k => match.sabActive(k))) {
      for (const k of C.SABOTAGES) if (match.sab.used[k] < C.SAB_USES[k]) opts.push('sab' + k[0].toUpperCase() + k.slice(1));
      if (opts.includes('sabGeumjul') && match.tools.some(tl => tl.state === 'placed')) opts.push('sabGeumjul', 'sabGeumjul');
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
export const _test = { buildGrid, findPath };
