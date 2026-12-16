// 그믐골 맵 데이터와 충돌 계산. 서버와 클라이언트가 같이 쓴다(/shared/map.js).
// 단위는 미터. 맵 좌표 (x, y)는 월드 (X, Z)에 대응한다. X 동쪽, Z 남쪽, Y 위쪽.
// 고정 데이터는 기획서 5번을 그대로 옮겼다. 시드는 숲 나무 배치 같은 장식에만 쓴다.

export const MAP_SIZE = 120;

// ---------------------------------------------------------------- 지형
export const FOREST_POLY = [
  [0, 0], [120, 0], [120, 17], [108, 19], [96, 21], [80, 19], [66, 22],
  [50, 20], [36, 22], [20, 19], [8, 22], [0, 20],
];
export const FOREST_TREE_COUNT = 30;

export const EDGE_TREES = [
  [3, 30], [4, 54], [3, 66], [2, 92], [5, 108], [3, 116], [118, 52], [118, 96],
  [100, 116], [74, 116], [40, 118], [14, 112], [104, 28], [6, 26], [118, 70],
];

export const STREAM = {
  points: [[108, 17], [110, 30], [113, 45], [111, 60], [114, 75], [112, 90], [115, 105], [113, 120]],
  width: 5.2,
};

export const PATH_WIDTH = 2.4;
export const PATHS = [
  [[58, 120], [58, 112], [58, 92], [56, 84]],
  [[58, 62], [60, 50]],
  [[42, 72], [30, 70], [18, 70], [14, 70]],
  [[58, 98], [48, 103], [40, 104], [34, 104]],
  [[70, 66], [78, 58], [84, 54]],
  [[70, 76], [80, 78]],
  [[82, 82], [94, 90], [102, 93]],
  [[88, 44], [90, 34], [91, 22], [92, 16]],
  [[38, 39], [30, 36], [24, 34]],
  [[22, 40], [32, 48], [34, 60], [24, 68], [18, 70]],
  [[60, 14], [50, 18], [38, 24], [36, 30]],
  [[70, 16], [82, 20], [88, 26]],
  [[58, 92], [70, 92], [76, 88], [82, 82]],
  [[34, 104], [26, 94], [22, 86], [16, 78]],
  [[36, 30], [30, 23], [24, 19.6]], // 둘째 호랑이 굴(북서쪽)로 가는 길
];
export const FOREST_PATHS = [10, 11, 7]; // 기획서의 11, 12, 8번 길(0부터 셈)

// ---------------------------------------------------------------- 건물
export const BUILDING = { base: 0.6, wall: 3, roof: 1.2, maruDepth: 1.4, maruHeight: 0.5 };
export const BUILDINGS = [
  { key: 'seodang', ko: '서당', ja: '書堂', x: 42, y: 33.6, w: 14.4, h: 8, maru: { x: 49, y: 42.3, w: 12.4 } },
  { key: 'sarang', ko: '사랑채', ja: '舎廊棟', x: 59.6, y: 35, w: 10.8, h: 8.8, maru: { x: 65, y: 44.4, w: 9.2 } },
  { key: 'kitchen', ko: '부엌', ja: '台所', x: 82.4, y: 49.6, w: 10.4, h: 6, maru: null },
  { key: 'smithy', ko: '대장간', ja: '鍛冶場', x: 4, y: 69, w: 11.2, h: 8.8, maru: null },
  { key: 'granary', ko: '곳간', ja: '蔵', x: 30.4, y: 102.4, w: 13.2, h: 6.4, maru: { x: 37, y: 109.4, w: 11.2 } },
  { key: 'house1', ko: '민가1', ja: '民家1', x: 15, y: 50, w: 12, h: 8, maru: { x: 21, y: 58.7, w: 10 } },
  { key: 'house2', ko: '민가2', ja: '民家2', x: 86, y: 100, w: 12, h: 9, maru: { x: 92, y: 109.7, w: 10 } },
  { key: 'house3', ko: '민가3', ja: '民家3', x: 12, y: 88, w: 12, h: 9, maru: { x: 18, y: 97.7, w: 10 } },
  { key: 'house4', ko: '민가4', ja: '民家4', x: 66, y: 96, w: 12, h: 9, maru: { x: 72, y: 105.7, w: 10 } },
];

// ---------------------------------------------------------------- 담장
// kind: wall(흙담, 두께 0.5, 높이 2.2), stone(돌담, 두께 0.9, 높이 1.2). 끊긴 곳이 문이다.
export const WALL_SPEC = { wall: { t: 0.5, h: 2.2 }, stone: { t: 0.9, h: 1.2 } };
export const WALLS = [
  { kind: 'wall', yard: 'seodang', pts: [[56, 50], [38, 50], [38, 42]] },
  { kind: 'wall', yard: 'seodang', pts: [[38, 36], [38, 28], [74, 28], [74, 50], [64, 50]] },
  { kind: 'wall', yard: 'smithy', pts: [[18, 66], [18, 62], [2, 62], [2, 82], [18, 82], [18, 74]] },
  { kind: 'wall', yard: 'kitchen', pts: [[80, 50], [80, 62], [90, 62]] },
  { kind: 'wall', yard: 'kitchen', pts: [[94, 62], [100, 62], [100, 40], [92, 40]] },
  { kind: 'wall', yard: 'kitchen', pts: [[86, 40], [80, 40], [80, 46]] },
  { kind: 'wall', yard: 'granary', pts: [[48, 102], [48, 96], [26, 96], [26, 112], [48, 112], [48, 106]] },
  { kind: 'stone', yard: null, pts: [[105, 58], [106, 70], [106, 84]] },
  { kind: 'stone', yard: null, pts: [[106, 100], [107, 108], [108, 118]] },
];
export const FENCE = [[12, 26], [32, 26], [32, 44], [12, 44], [12, 26]]; // 장식, 충돌 없음, 높이 0.9

// ---------------------------------------------------------------- 장소
export const YARD = { x0: 42, y0: 62, x1: 70, y1: 82 };
export const DANGSAN = { x: 50, y: 69, canopy: 3.2, trunk: 0.7 };
export const SHRINE = { x: 80, y: 78, mound: 3.2, ring: 4.2, stones: 14, radius: 5 };
export const WELL = { x: 35, y: 86, r: 1.3 };
export const CLUE = { x: 60, y: 44, r: 2 };
// 호랑이 굴은 두 곳(북동쪽, 북서쪽). 잡힌 사람은 갇힌 사람이 적은 굴로 나뉘어 들어간다.
const caveAt = (id, x, y) => ({
  id, x, y, rock: 6.2, jail: 3,
  rescue: { x, y, r: 9.2 }, // 구출 구역: 굴 바위 둘레 전체(바위 바깥, 이 반경 안 어디서든)
  zone: 8.6,
  exit: { x, y: y + 7.9 }, // 구출된 사람이 나오는 자리(바위 바깥)
});
export const CAVES = [caveAt(0, 92, 11.5), caveAt(1, 24, 11.5)];
export const CAVE = CAVES[0]; // 예전 코드 호환(첫째 굴)
// 이 점에서 가장 가까운 굴
export function nearestCave(x, y) {
  let best = CAVES[0], bd = Infinity;
  for (const c of CAVES) { const d = Math.hypot(x - c.x, y - c.y); if (d < bd) { bd = d; best = c; } }
  return best;
}

export const GHOST_STARTS = [[62, 12], [66, 12], [70, 12]];
export function ghostStart(i) {
  const b = GHOST_STARTS[i % 3];
  return [b[0], b[1] + Math.floor(i / 3) * 2];
}
export function humanStart(i) {
  const k = i % 20;
  if (k < 10) return [53.5 + (k % 5) * 2.1, 116 + Math.floor(k / 5) * 2.0];
  // 11번째 사람부터는 입구 동쪽 옆에 선다(기획서 범위 밖, 인원 조정용)
  const j = k - 10;
  return [64.5 + (j % 5) * 1.9, 116 + Math.floor(j / 5) * 2.0];
}
export const JANGSEUNG = [[54, 111.8], [62, 111.8]];

// ---------------------------------------------------------------- 도구
// 도구마다 후보지 6곳. 첫째가 기본. 판마다 서버가 거리 조건(config.js TOOL_*)에 맞는 조합 중에서 뽑는다.
// 사람 시작점에서 20m 안쪽 자리는 조건 때문에 절대 안 뽑히므로 두지 않는다.
export const TOOLS = [
  { key: 'siru', ko: '시루', ja: '甑(シル)', spots: [[87.6, 46.4], [41.0, 98.5], [92.0, 98.0], [95.0, 57.0], [28.0, 86.0], [62.0, 56.0]] },
  { key: 'soegarak', ko: '쇠가락', ja: '鉄の箸', spots: [[9.6, 66.0], [6.0, 80.0], [18.0, 100.5], [44.0, 88.0], [78.0, 32.0], [30.0, 74.0]] },
  { key: 'dol', ko: '돌', ja: '石', spots: [[104.0, 94.0], [104.5, 66.0], [88.0, 84.0], [103.0, 52.0], [38.0, 60.0], [96.0, 114.0]] },
  { key: 'maesil', ko: '매실', ja: '梅の実', spots: [[22.0, 33.0], [50.0, 30.5], [21.0, 47.5], [67.0, 33.5], [92.0, 30.0], [10.0, 108.0]] },
  { key: 'ssal', ko: '쌀알', ja: '米粒', spots: [[36.2, 99.2], [84.0, 44.5], [80.0, 105.0], [50.0, 90.0], [28.0, 66.0], [86.0, 68.0]] },
];

// ---------------------------------------------------------------- 숨을 곳
export const BUSHES = [
  [30, 56, 4, 3.0], [36, 24, 3, 2.5], [78, 26, 3, 2.5], [100, 33, 4, 3.0], [102, 66, 4, 3.5],
  [72, 90, 3, 2.6], [50, 98, 3, 2.2], [90, 72, 3, 2.5], [14, 47, 3, 2.5], [24, 74, 3, 2.6],
  [46, 57, 3, 2.2], [75, 56, 3, 2.2], [64, 108, 3, 2.5], [100, 106, 4, 3.0], [8, 100, 4, 3.0],
  [24, 116, 3, 2.5], [82, 114, 3, 3.0], [103, 74, 3, 2.5], [95, 43, 3, 2.0], [6, 38, 3, 2.5],
  [72, 47, 3, 1.8], [40, 46, 3, 1.8], [36, 80, 3, 2.2], [58, 74, 3, 1.6],
];
export const HAYSTACKS = [
  [44, 76], [66, 66], [54, 86], [26, 60], [76, 48], [94, 44], [66, 90], [100, 72], [8, 52],
  [45, 99], [82, 100], [20, 100], [46, 66],
];
export const HAY_RADIUS = 1.2;
export const JANGDOK = [[89.5, 59.2], [97.7, 47.2], [30.3, 99.3], [44.7, 109.4], [6, 84.7]];

// 숨을 곳 목록. 시험하면서 줄이려면 위 배열에서 항목을 빼면 된다.
export const HIDING_SPOTS = (() => {
  const out = [];
  BUSHES.forEach(([x, y]) => out.push({ id: out.length, kind: 'bush', x, y }));
  HAYSTACKS.forEach(([x, y]) => out.push({ id: out.length, kind: 'hay', x, y }));
  JANGDOK.forEach(([x, y]) => out.push({ id: out.length, kind: 'jar', x, y }));
  BUILDINGS.forEach(b => { if (b.maru) out.push({ id: out.length, kind: 'maru', x: b.maru.x, y: b.maru.y, building: b.key }); });
  return out;
})();

// ---------------------------------------------------------------- 등불, 약초
export const LAMPS = [[58, 102], [43, 63], [69, 63], [24, 45], [88, 57], [98, 92], [16.6, 73], [60, 31]];
export const LAMP_HEIGHT = 1.6;
// 금줄: 당산나무 앞, 마을 어귀 장승 사이
export const GEUMJUL = [{ id: 0, x: 50, y: 71.6, kind: 'dangsan' }, { id: 1, x: 58, y: 110.6, kind: 'jangseung' }];

// ================================================================ 계산 도우미

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cy = ay + dy * t;
  return { d: Math.hypot(px - cx, py - cy), cx, cy };
}

function distToPolyline(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const r = distToSeg(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (r.d < best) best = r.d;
  }
  return best;
}

// 개울 중심선의 y에서의 x
export function streamXAt(y) {
  const p = STREAM.points;
  if (y <= p[0][1]) return p[0][0];
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[i + 1];
    if (y >= y0 && y <= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return p[p.length - 1][0];
}

// 숲 나무 배치(시드). 서버와 클라이언트가 같은 결과를 얻는다.
export function generateForestTrees(seed) {
  const rnd = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const trees = [];
  const blockers = [];
  BUSHES.forEach(([x, y, , s]) => blockers.push([x, y, s + 1]));
  HAYSTACKS.forEach(([x, y]) => blockers.push([x, y, 2.2]));
  for (let tries = 0; tries < 8000 && trees.length < FOREST_TREE_COUNT; tries++) {
    const x = 1 + rnd() * 118, y = 0.5 + rnd() * 21.5;
    if (!pointInPoly(x, y, FOREST_POLY)) continue;
    if (CAVES.some(c => Math.hypot(x - c.x, y - c.y) < 9)) continue;
    if (x >= 54 && x <= 78 && y >= 8 && y <= 17) continue;
    let bad = false;
    for (const pi of FOREST_PATHS) if (distToPolyline(x, y, PATHS[pi]) < 2 + PATH_WIDTH / 2) { bad = true; break; }
    if (bad) continue;
    for (const t of trees) if (Math.hypot(t.x - x, t.y - y) < 5) { bad = true; break; }
    if (bad) continue;
    for (const [bx, by, br] of blockers) if (Math.hypot(bx - x, by - y) < br) { bad = true; break; }
    if (bad) continue;
    trees.push({ x, y, s: 0.8 + rnd() * 0.5, r: rnd() });
  }
  return trees;
}

// ---------------------------------------------------------------- 충돌체
// circles: {x,y,r,ghost:bool(창귀도 막힘)}, rects: {x0,y0,x1,y1,ghost}, segs: {ax,ay,bx,by,h(반두께),ghost}
export function buildColliders(seed) {
  const circles = [], rects = [], segs = [];
  for (const t of generateForestTrees(seed)) circles.push({ x: t.x, y: t.y, r: 0.5, ghost: true, top: 9 });
  for (const [x, y] of EDGE_TREES) circles.push({ x, y, r: 0.5, ghost: true, top: 9 });
  circles.push({ x: DANGSAN.x, y: DANGSAN.y, r: DANGSAN.trunk, ghost: true, top: 12 });
  circles.push({ x: SHRINE.x, y: SHRINE.y, r: SHRINE.mound, ghost: true, top: 1.1 });
  circles.push({ x: WELL.x, y: WELL.y, r: WELL.r, ghost: true, top: 0.85 });
  for (const c of CAVES) circles.push({ x: c.x, y: c.y, r: c.rock, ghost: true, cave: true, top: c.rock * 0.78 - 0.6 });
  for (const b of BUILDINGS) {
    // 집은 창귀도 지나갈 수 없다(창귀는 담장만 통과)
    rects.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, ghost: true, top: BUILDING.base + BUILDING.wall + BUILDING.roof });
    if (b.maru) {
      rects.push({ x0: b.maru.x - b.maru.w / 2, y0: b.y + b.h, x1: b.maru.x + b.maru.w / 2, y1: b.y + b.h + BUILDING.maruDepth, ghost: true, top: BUILDING.maruHeight + 0.1 });
    }
  }
  for (const w of WALLS) {
    const spec = WALL_SPEC[w.kind];
    for (let i = 0; i < w.pts.length - 1; i++) {
      const [ax, ay] = w.pts[i], [bx, by] = w.pts[i + 1];
      segs.push({ ax, ay, bx, by, h: spec.t / 2, ghost: false, top: spec.h + (w.kind === 'wall' ? 0.3 : 0) });
    }
  }
  return { circles, rects, segs };
}

// ---------------------------------------------------------------- 돌 던지기(포물선)
// 서버와 화면이 같은 함수로 궤적을 계산한다. 그래서 던지기 전에 보여 주는 예상 궤도와 실제로 날아가는 길이 같다.
export const STONE = { speed: 15.5, g: 16, lift: 0.18, dt: 1 / 60, maxT: 3.5, ghostR: 0.8, ghostH: 2.6 };

// 던지는 사람 위치, 눈높이, 바라보는 방향(yaw, pitch; pitch는 위가 +)
export function stoneLaunch(x, y, eye, yaw, pitch) {
  const a = Math.max(-0.7, Math.min(1.15, pitch + STONE.lift));
  const fx = -Math.sin(yaw), fy = -Math.cos(yaw), c = Math.cos(a);
  // 오른손으로 던지므로 오른쪽 어깨(0.3m)에서 출발한다. 그래서 내 눈에도 포물선이 휘어 보인다
  const rx = Math.cos(yaw), ry = -Math.sin(yaw);
  return { x: x + fx * 0.35 + rx * 0.3, y: y + fy * 0.35 + ry * 0.3, h: Math.max(0.6, eye - 0.25), vx: fx * c * STONE.speed, vy: fy * c * STONE.speed, vh: Math.sin(a) * STONE.speed };
}

function stoneBlocked(x, y, h, col) {
  if (x < 0.5 || y < 0.5 || x > MAP_SIZE - 0.5 || y > MAP_SIZE - 0.5) return true;
  for (const c of col.circles) if (h < c.top && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r) return true;
  for (const q of col.rects) if (h < q.top && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
  for (const s of col.segs) {
    if (h >= s.top) continue;
    const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy || 1e-6;
    const k = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / L2));
    if (Math.hypot(x - s.ax - dx * k, y - s.ay - dy * k) < s.h + 0.08) return true;
  }
  return false;
}

// 궤적: 점 목록 [x, y, h, t]와 끝점. 집, 담, 나무, 바위에 맞으면 그 자리에서 아래로 떨어진다.
export function stoneArc(L, col) {
  const pts = [[L.x, L.y, L.h, 0]];
  let { x, y, h, vx, vy, vh } = L, t = 0, wall = false;
  const dt = STONE.dt;
  while (t < STONE.maxT) {
    const nx = x + vx * dt, ny = y + vy * dt;
    vh -= STONE.g * dt;
    const nh = h + vh * dt;
    t += dt;
    if (nh <= 0) {
      const k = h / Math.max(1e-6, h - nh); // 땅에 닿는 정확한 지점
      x += (nx - x) * k; y += (ny - y) * k; h = 0; t -= dt * (1 - k);
      pts.push([x, y, 0, t]);
      break;
    }
    if (stoneBlocked(nx, ny, nh, col)) {
      // 막힌 데 부딪혀 툭 떨어진다
      wall = true;
      const fall = Math.sqrt((2 * h) / STONE.g);
      const steps = Math.max(1, Math.ceil(fall / dt));
      for (let i = 1; i <= steps; i++) { const tt = (fall * i) / steps; pts.push([x, y, Math.max(0, h - 0.5 * STONE.g * tt * tt), t + tt]); }
      t += fall; h = 0;
      break;
    }
    x = nx; y = ny; h = nh;
    pts.push([x, y, h, t]);
  }
  return { pts, end: { x, y, t, wall } };
}

// 원(플레이어)을 충돌체 밖으로 밀어낸다. ghost=true면 담장·돌담만 통과(집, 나무, 바위는 막힌다).
export function resolveMove(x, y, r, col, ghost) {
  for (let iter = 0; iter < 3; iter++) {
    for (const c of col.circles) {
      if (ghost && !c.ghost) continue;
      const dx = x - c.x, dy = y - c.y;
      const min = c.r + r;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 1e-4;
        x = c.x + (dx / d) * min; y = c.y + (dy / d) * min;
      }
    }
    {
      for (const q of col.rects) {
        if (ghost && !q.ghost) continue;
        const cx = Math.max(q.x0, Math.min(x, q.x1));
        const cy = Math.max(q.y0, Math.min(y, q.y1));
        const dx = x - cx, dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 === 0) {
          // 안쪽: 가장 가까운 변으로
          const opts = [[x - q.x0, -1, 0], [q.x1 - x, 1, 0], [y - q.y0, 0, -1], [q.y1 - y, 0, 1]];
          opts.sort((a, b) => a[0] - b[0]);
          const [dd, sx, sy] = opts[0];
          x += sx * (dd + r); y += sy * (dd + r);
        } else if (d2 < r * r) {
          const d = Math.sqrt(d2);
          x = cx + (dx / d) * r; y = cy + (dy / d) * r;
        }
      }
      for (const s of col.segs) {
        if (ghost && !s.ghost) continue;
        const res = distToSeg(x, y, s.ax, s.ay, s.bx, s.by);
        const min = s.h + r;
        if (res.d < min) {
          const d = res.d || 1e-4;
          let nx = (x - res.cx) / d, ny = (y - res.cy) / d;
          if (res.d === 0) { nx = -(s.by - s.ay); ny = s.bx - s.ax; const L = Math.hypot(nx, ny); nx /= L; ny /= L; }
          x = res.cx + nx * min; y = res.cy + ny * min;
        }
      }
    }
    // 개울과 그 동쪽은 못 간다
    const sx = streamXAt(Math.max(y, STREAM.points[0][1])) - STREAM.width / 2 - r;
    if (x > sx) x = sx;
    // 맵 경계
    x = Math.max(r, Math.min(MAP_SIZE - r, x));
    y = Math.max(r, Math.min(MAP_SIZE - r, y));
  }
  return [x, y];
}

// 낚아채기: 창귀와 사람 사이를 집·나무·바위가 막는지(창귀는 담장을 통과하니 담장은 막지 않는다)
export function grabBlocked(ax, ay, bx, by, col) {
  const d = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.ceil(d / 0.15));
  for (let i = 1; i < n; i++) {
    const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n;
    for (const q of col.rects) if (q.ghost && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
    for (const c of col.circles) if (c.r >= 0.6 && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r) return true;
  }
  return false;
}

// 창귀가 벽 통과 중인지(담장·돌담 안). 집은 이제 창귀도 못 들어간다
export function inWallish(x, y, col) {
  for (const q of col.rects) if (!q.ghost && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
  for (const s of col.segs) if (distToSeg(x, y, s.ax, s.ay, s.bx, s.by).d < s.h + 0.05) return true;
  return false;
}

// 감옥 안으로 제한
export function clampJail(x, y, r) {
  const c = nearestCave(x, y); // 갇힌 사람은 자기 굴 안에 있으므로 가장 가까운 굴이 자기 굴
  const dx = x - c.x, dy = y - c.y;
  const d = Math.hypot(dx, dy) || 1e-4;
  const max = c.jail - r;
  if (d > max) { x = c.x + (dx / d) * max; y = c.y + (dy / d) * max; }
  return [x, y];
}
