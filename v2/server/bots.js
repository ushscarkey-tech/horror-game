// 빈 창귀 자리를 채우는 봇.
// - 보이는 사람(22m 안, 웅크린 사람은 9m 안, 숨지 않고 갇히지 않은)을 쫓는다.
// - 달리는 발소리(26m)나 떨어진 돌 소리(40m)가 들리면 그쪽으로 가 본다.
// - 돌에 맞으면 잠깐 멈췄다가 한동안 느려진다.
// - 아무도 없으면 숨을 곳을 돌아다니며 가끔 수색한다. 5초마다 능력이나 사보타지를 아무거나 쓴다.
// - 집, 나무, 바위는 못 지나가므로 1m 격자 길찾기(A*)로 돌아간다. 담장은 통과한다.

import { CONFIG as C } from './config.js';

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// 창귀가 갈 수 없는 칸(경기마다 한 번 만든다). 1칸 = 1m, 맵 크기만큼.
// 충돌체마다 그 둘레 칸만 칠한다(큰 맵에서도 빠르게).
function buildGrid(col, M) {
  const N = Math.ceil(M.MAP_SIZE);
  const g = new Uint8Array(N * N);
  const pad = C.PLAYER_RADIUS + 0.35;
  const cl = v => Math.max(0, Math.min(N - 1, v));
  const paint = (x0, y0, x1, y1, test) => {
    for (let cy = cl(Math.floor(y0)); cy <= cl(Math.ceil(y1)); cy++) for (let cx = cl(Math.floor(x0)); cx <= cl(Math.ceil(x1)); cx++) {
      if (!g[cy * N + cx] && test(cx + 0.5, cy + 0.5)) g[cy * N + cx] = 1;
    }
  };
  for (const c of col.circles) if (c.ghost) { const r = c.r + pad; paint(c.x - r, c.y - r, c.x + r, c.y + r, (x, y) => dist(x, y, c.x, c.y) < r); }
  for (const q of col.rects) if (q.ghost) paint(q.x0 - pad, q.y0 - pad, q.x1 + pad, q.y1 + pad, (x, y) => x > q.x0 - pad && x < q.x1 + pad && y > q.y0 - pad && y < q.y1 + pad);
  for (let cy = 0; cy < N; cy++) {
    const y = cy + 0.5;
    const sx = M.streamXAt(Math.max(y, M.STREAM.points[0][1])) - M.STREAM.width / 2 - pad;
    for (let cx = Math.max(0, Math.floor(sx - 0.5)); cx < N; cx++) if (cx + 0.5 > sx) g[cy * N + cx] = 1;
  }
  return { g, N };
}

// A*(이진 힙): 시작 칸에서 목표 칸까지 칸 목록(목표가 막혀 있으면 가장 가까운 빈 칸)
export function findPath(grid, sx, sy, tx, ty) {
  const { g: G, N } = grid;
  const ci = (x, y) => y * N + x;
  const clampC = (v) => Math.max(0, Math.min(N - 1, Math.floor(v)));
  let s = [clampC(sx), clampC(sy)], t = [clampC(tx), clampC(ty)];
  const free = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !G[ci(x, y)];
  const nearestFree = ([x, y]) => {
    if (free(x, y)) return [x, y];
    for (let r = 1; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (free(x + dx, y + dy)) return [x + dx, y + dy];
    return [x, y];
  };
  s = nearestFree(s); t = nearestFree(t);
  const start = ci(...s), goal = ci(...t);
  const NN = N * N;
  // 작업 배열은 격자마다 한 번 만들어 다시 쓴다(큰 맵에서 매번 만들면 느림). ep(세대)가 다른 칸은 처음 보는 칸.
  if (!grid.ws) grid.ws = { gS: new Float32Array(NN), from: new Int32Array(NN), fS: new Float32Array(NN), seen: new Uint32Array(NN), closed: new Uint32Array(NN), ep: 0 };
  const W = grid.ws;
  const ep = ++W.ep;
  const { gS, from, fS, seen } = W;
  const isClosed = (i) => W.closed[i] === ep;
  const gOf = (i) => (seen[i] === ep ? gS[i] : Infinity);
  const fromOf = (i) => (seen[i] === ep ? from[i] : -1);
  const h = (i) => { const x = i % N, y = (i / N) | 0; return Math.hypot(x - t[0], y - t[1]); };
  // 최소 힙(같은 칸이 여러 번 들어가도 closed로 거른다)
  const heap = [];
  const push = (i) => {
    heap.push(i);
    let k = heap.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (fS[heap[p]] <= fS[heap[k]]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && fS[heap[l]] < fS[heap[m]]) m = l;
        if (r < heap.length && fS[heap[r]] < fS[heap[m]]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  seen[start] = ep; gS[start] = 0; from[start] = -1; fS[start] = h(start); push(start);
  let iter = 0;
  const maxIter = Math.max(6000, NN / 2);
  while (heap.length && iter++ < maxIter) {
    const cur = pop();
    if (isClosed(cur)) continue;
    if (cur === goal) break;
    W.closed[cur] = ep;
    const x = cur % N, y = (cur / N) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!free(nx, ny)) continue;
      if (dx && dy && (!free(x + dx, y) || !free(x, y + dy))) continue; // 모서리 자르지 않기
      const ni = ci(nx, ny);
      if (isClosed(ni)) continue;
      const ng = gS[cur] + (dx && dy ? 1.414 : 1);
      if (ng < gOf(ni)) { seen[ni] = ep; gS[ni] = ng; from[ni] = cur; fS[ni] = ng + h(ni); push(ni); }
    }
  }
  if (fromOf(goal) < 0 && goal !== start) return null;
  const out = [];
  for (let i = goal; i !== start && i >= 0; i = fromOf(i)) out.push([i % N + 0.5, ((i / N) | 0) + 0.5]);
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

export function gridFor(match) {
  if (!match.botGrid) match.botGrid = buildGrid(match.col, match.M);
  return match.botGrid;
}

export function updateBot(match, p, dt) {
  const b = p.bot;
  const t = Date.now();
  if (p.role !== 'ghost') return;
  const M = match.M;
  gridFor(match);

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
  // 큰 맵에서는 길찾기가 무거우니 한 틱에 한 봇만 다시 찾는다(길이 없을 때는 바로)
  if (match._pfTick !== match.tickNo) { match._pfTick = match.tickNo; match._pfUsed = 0; }
  const want = !b.path || t > b.pathAt + 600 || dist(tx, ty, b.pathTx, b.pathTy) > 3;
  if (want && (!b.path || match._pfUsed < 1)) {
    match._pfUsed++;
    b.path = findPath(match.botGrid, p.x, p.y, tx, ty) || [[tx, ty]];
    b.pathAt = t; b.pathTx = tx; b.pathTy = ty;
  }
  while (b.path.length > 1 && dist(p.x, p.y, b.path[0][0], b.path[0][1]) < 0.8) b.path.shift();
  const wp = b.path.length ? (b.path.length === 1 && dist(tx, ty, b.path[0][0], b.path[0][1]) < 1.5 ? [tx, ty] : b.path[0]) : [tx, ty];
  const dx = wp[0] - p.x, dy = wp[1] - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.05) {
    const step = Math.min(d, C.SPEED_GHOST * C.BOT_SPEED_MUL * match.ghostSpeedMul(p) * dt);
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
