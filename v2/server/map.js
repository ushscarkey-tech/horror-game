// 그믐골 맵 데이터와 충돌 계산. 서버와 클라이언트가 같이 쓴다(/shared/map.js).
// 단위는 미터. 맵 좌표 (x, y)는 월드 (X, Z)에 대응한다. X 동쪽, Z 남쪽, Y 위쪽.
// 고정 데이터는 기획서 5번(120m 마을)을 그대로 옮겼다. 시드는 숲 나무 배치 같은 장식에만 쓴다.
//
// 맵 크기(MAP_SIZES)는 판마다 고른다. 120m가 원래 마을이고, 더 큰 맵은 원래 마을을 이렇게 늘려 만든다.
// - 담으로 둘러싼 마당(서당, 대장간, 부엌, 곳간), 울타리 밭, 가운데 마당, 민가는 크기를 그대로 둔 채 통째로 옮긴다.
// - 그 밖의 모든 자리(길 꺾이는 점, 덤불, 등불, 도구 후보지, 굴, 개울, 숲 경계 등)는 배율만큼 벌린다.
// - 벌어져서 생긴 빈 땅에는 작은 집터(초가, 덤불, 짚더미, 장독, 등불)와 나무 숲을 자동으로 채운다.
// 같은 크기면 늘 같은 맵이 나온다(시드와 무관). 서버는 방마다 getMap(size)를 쓰고,
// 화면은 판이 시작될 때 useMap(size)로 아래 export 값들을 그 크기로 바꾼다.

export const BASE_SIZE = 120;
export const MAP_SIZES = [120, 170, 240, 290];

// ================================================================ 120m 원본 데이터
const BASE = {};

// ---------------------------------------------------------------- 지형
BASE.FOREST_POLY = [
  [0, 0], [120, 0], [120, 17], [108, 19], [96, 21], [80, 19], [66, 22],
  [50, 20], [36, 22], [20, 19], [8, 22], [0, 20],
];
BASE.FOREST_TREE_COUNT = 30;

BASE.EDGE_TREES = [
  [3, 30], [4, 54], [3, 66], [2, 92], [5, 108], [3, 116], [118, 52], [118, 96],
  [100, 116], [74, 116], [40, 118], [14, 112], [104, 28], [6, 26], [118, 70],
];

BASE.STREAM = {
  points: [[108, 17], [110, 30], [113, 45], [111, 60], [114, 75], [112, 90], [115, 105], [113, 120]],
  width: 5.2,
};

export const PATH_WIDTH = 2.4;
BASE.PATHS = [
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
BASE.BUILDINGS = [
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
BASE.WALLS = [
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
BASE.FENCE = [[12, 26], [32, 26], [32, 44], [12, 44], [12, 26]]; // 장식, 충돌 없음, 높이 0.9

// ---------------------------------------------------------------- 장소
BASE.YARD = { x0: 42, y0: 62, x1: 70, y1: 82 };
BASE.DANGSAN = { x: 50, y: 69, canopy: 3.2, trunk: 0.7 };
BASE.SHRINE = { x: 80, y: 78, mound: 3.2, ring: 4.2, stones: 14, radius: 5 };
BASE.WELL = { x: 35, y: 86, r: 1.3 };
BASE.CLUE = { x: 60, y: 44, r: 2 };
// 호랑이 굴은 두 곳(북동쪽, 북서쪽). 잡힌 사람은 갇힌 사람이 적은 굴로 나뉘어 들어간다.
BASE.CAVES = [[92, 11.5], [24, 11.5]];
// 큰 맵에서 더 두는 굴(원본 좌표, 맵이 이 크기 이상일 때). 남쪽 사람이 북쪽 굴까지 너무 멀지 않게.
const EXTRA_CAVES = [
  { at: 200, x: 8.5, y: 40 },
  { at: 200, x: 100, y: 116 },
  { at: 260, x: 8.5, y: 113 },
];
const caveAt = (id, x, y, L = BASE_SIZE) => ({
  id, x, y, rock: 6.2, jail: 3,
  rescue: { x, y, r: 9.2 }, // 구출 구역: 굴 바위 둘레 전체(바위 바깥, 이 반경 안 어디서든)
  zone: 8.6,
  exit: { x, y: y < L / 2 ? y + 7.9 : y - 7.9 }, // 구출된 사람이 나오는 자리(바위 바깥, 마을 쪽)
});

BASE.GHOST_STARTS = [[62, 12], [66, 12], [70, 12]];
BASE.JANGSEUNG = [[54, 111.8], [62, 111.8]];
export const START_SLOTS = 30; // 사람 시작 자리 수(최대 인원 상한과 같게)

// ---------------------------------------------------------------- 도구
// 도구마다 후보지 6곳. 첫째가 기본. 판마다 서버가 거리 조건(config.js TOOL_*)에 맞는 조합 중에서 뽑는다.
// 사람 시작점에서 20m 안쪽 자리는 조건 때문에 절대 안 뽑히므로 두지 않는다.
BASE.TOOLS = [
  { key: 'siru', ko: '시루', ja: '甑(シル)', spots: [[87.6, 46.4], [41.0, 98.5], [92.0, 98.0], [95.0, 57.0], [28.0, 86.0], [62.0, 56.0]] },
  { key: 'soegarak', ko: '쇠가락', ja: '鉄の箸', spots: [[9.6, 66.0], [6.0, 80.0], [18.0, 100.5], [44.0, 88.0], [78.0, 32.0], [30.0, 74.0]] },
  { key: 'dol', ko: '돌', ja: '石', spots: [[104.0, 94.0], [104.5, 66.0], [88.0, 84.0], [103.0, 52.0], [38.0, 60.0], [96.0, 114.0]] },
  { key: 'maesil', ko: '매실', ja: '梅の実', spots: [[22.0, 33.0], [50.0, 30.5], [21.0, 47.5], [67.0, 33.5], [92.0, 30.0], [10.0, 108.0]] },
  { key: 'ssal', ko: '쌀알', ja: '米粒', spots: [[36.2, 99.2], [84.0, 44.5], [80.0, 105.0], [50.0, 90.0], [28.0, 66.0], [86.0, 68.0]] },
];

// ---------------------------------------------------------------- 숨을 곳
// 덤불: [x, y, 덩어리 수, 크기]
BASE.BUSHES = [
  [30, 56, 4, 3.0], [36, 24, 3, 2.5], [78, 26, 3, 2.5], [100, 33, 4, 3.0], [102, 66, 4, 3.5],
  [72, 90, 3, 2.6], [50, 98, 3, 2.2], [90, 72, 3, 2.5], [14, 47, 3, 2.5], [24, 74, 3, 2.6],
  [46, 57, 3, 2.2], [75, 56, 3, 2.2], [64, 108, 3, 2.5], [100, 106, 4, 3.0], [8, 100, 4, 3.0],
  [24, 116, 3, 2.5], [82, 114, 3, 3.0], [103, 74, 3, 2.5], [95, 43, 3, 2.0], [6, 38, 3, 2.5],
  [72, 47, 3, 1.8], [40, 46, 3, 1.8], [36, 80, 3, 2.2], [58, 74, 3, 1.6],
];
BASE.HAYSTACKS = [
  [44, 76], [66, 66], [54, 86], [26, 60], [76, 48], [94, 44], [66, 90], [100, 72], [8, 52],
  [45, 99], [82, 100], [20, 100], [46, 66],
];
export const HAY_RADIUS = 1.2;
BASE.JANGDOK = [[89.5, 59.2], [97.7, 47.2], [30.3, 99.3], [44.7, 109.4], [6, 84.7]];

// ---------------------------------------------------------------- 등불
BASE.LAMPS = [[58, 102], [43, 63], [69, 63], [24, 45], [88, 57], [98, 92], [16.6, 73], [60, 31]];
export const LAMP_HEIGHT = 1.6;

// ================================================================ 계산 도우미(크기와 무관)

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

function distToRect(px, py, x0, y0, x1, y1) {
  const dx = Math.max(x0 - px, 0, px - x1), dy = Math.max(y0 - py, 0, py - y1);
  return Math.hypot(dx, dy);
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

// 인원에 맞는 맵 크기(1인당 넓이가 비슷하게, 가장 가까운 크기)
export function autoMapSize(n, areaPerPlayer = 2880) {
  const ideal = Math.sqrt(areaPerPlayer * Math.max(1, n));
  return MAP_SIZES.reduce((b, s) => (Math.abs(s - ideal) < Math.abs(b - ideal) ? s : b), MAP_SIZES[0]);
}
export function normMapSize(v) {
  const n = Number(v);
  return MAP_SIZES.includes(n) ? n : BASE_SIZE;
}

// ================================================================ 크기별 맵 만들기

const cache = new Map();
// 큰 맵 빈 땅 채우는 방식: 'block' 골목 동네(기본, 2026-12 사용자 선택), 'scatter' 예전 외딴 집터, 'dense' 집터 촘촘히.
// plaza: 가운데 광장에 헛간·돌담 등 가림을 둔다(모든 크기). 비교 그림을 그릴 때만 바꾼다.
export const LAYOUT = { mode: 'block', plaza: true };
export function setLayout(o) { Object.assign(LAYOUT, o); cache.clear(); }
/** 이 크기(미터)의 맵. 같은 크기면 같은 객체를 돌려준다. */
export function getMap(size) {
  const L = normMapSize(size);
  if (!cache.has(L)) cache.set(L, makeMap(L));
  return cache.get(L);
}

function bboxOf(pts, m = 0) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x0: Math.min(...xs) - m, y0: Math.min(...ys) - m, x1: Math.max(...xs) + m, y1: Math.max(...ys) + m };
}

function makeMap(L) {
  const s = L / BASE_SIZE;
  const r1 = v => Math.round(v * 10) / 10;

  // ---- 통째로 옮기는 구역(크기 그대로). 안에 든 점은 구역 중심과 함께 옮긴다
  const groups = [];
  const yards = {};
  for (const w of BASE.WALLS) if (w.yard) (yards[w.yard] = yards[w.yard] || []).push(...w.pts);
  for (const k in yards) groups.push(bboxOf(yards[k], 0.6));
  groups.push(bboxOf(BASE.FENCE, 0.6));
  groups.push({ x0: BASE.YARD.x0 - 0.6, y0: BASE.YARD.y0 - 0.6, x1: BASE.YARD.x1 + 0.6, y1: BASE.YARD.y1 + 0.6 });
  const inside = (g, x, y) => x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1;
  for (const b of BASE.BUILDINGS) {
    if (groups.some(g => inside(g, b.x + b.w / 2, b.y + b.h / 2))) continue;
    groups.push({ x0: b.x - 1.5, y0: b.y - 1.5, x1: b.x + b.w + 1.5, y1: b.y + b.h + BUILDING.maruDepth + 1.5 });
  }
  for (const g of groups) { g.dx = (s - 1) * (g.x0 + g.x1) / 2; g.dy = (s - 1) * (g.y0 + g.y1) / 2; }
  // 원본 좌표 → 이 크기의 좌표
  const P = (x, y) => {
    for (const g of groups) if (inside(g, x, y)) return [r1(x + g.dx), r1(y + g.dy)];
    return [r1(x * s), r1(y * s)];
  };
  const Pp = ([x, y, ...rest]) => [...P(x, y), ...rest];

  const m = {
    MAP_SIZE: L, SCALE: s, mapPoint: P,
    // 원본 좌표를 옮기는 규칙(Godot판도 같은 계산을 한다): 이 네모 안의 점은 (dx, dy)만큼, 그 밖은 SCALE배
    MAP_GROUPS: groups.map(g => ({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, dx: g.dx, dy: g.dy })),
    // 크기와 무관한 값도 같이 둔다(서버는 이 객체만 들고 다닌다)
    BASE_SIZE, PATH_WIDTH, FOREST_PATHS, BUILDING, WALL_SPEC, HAY_RADIUS, LAMP_HEIGHT, STONE, START_SLOTS,
    mulberry32, pointInPoly, distToSeg, stoneLaunch,
  };
  m.FOREST_POLY = BASE.FOREST_POLY.map(([x, y]) => [r1(x * s), r1(y * s)]);
  m.FOREST_TREE_COUNT = Math.round(BASE.FOREST_TREE_COUNT * s * s);
  m.STREAM = { points: BASE.STREAM.points.map(([x, y]) => [r1(x * s), r1(y * s)]), width: BASE.STREAM.width };
  m.PATHS = BASE.PATHS.map(p => p.map(Pp));
  m.BUILDINGS = BASE.BUILDINGS.map(b => {
    const [x, y] = P(b.x + b.w / 2, b.y + b.h / 2);
    const dx = x - (b.x + b.w / 2), dy = y - (b.y + b.h / 2);
    return { ...b, x: r1(b.x + dx), y: r1(b.y + dy), maru: b.maru ? { ...b.maru, x: r1(b.maru.x + dx), y: r1(b.maru.y + dy) } : null };
  });
  m.WALLS = BASE.WALLS.map(w => ({ ...w, pts: w.pts.map(Pp) }));
  m.FENCE = BASE.FENCE.map(Pp);
  { const [x0, y0] = P(BASE.YARD.x0, BASE.YARD.y0), [x1, y1] = P(BASE.YARD.x1, BASE.YARD.y1); m.YARD = { x0, y0, x1, y1 }; }
  const at = (o) => { const [x, y] = P(o.x, o.y); return { ...o, x, y }; };
  m.DANGSAN = at(BASE.DANGSAN);
  m.SHRINE = at(BASE.SHRINE);
  m.WELL = at(BASE.WELL);
  m.CLUE = at(BASE.CLUE);
  const caves = BASE.CAVES.map(([x, y]) => P(x, y));
  for (const e of EXTRA_CAVES) if (L >= e.at) caves.push(P(e.x, e.y));
  m.CAVES = caves.map(([x, y], i) => caveAt(i, x, y, L));
  m.CAVE = m.CAVES[0];
  m.GHOST_STARTS = BASE.GHOST_STARTS.map(Pp);
  m.JANGSEUNG = BASE.JANGSEUNG.map(Pp);
  m.TOOLS = BASE.TOOLS.map(t => ({ ...t, spots: t.spots.map(Pp) }));
  m.BUSHES = BASE.BUSHES.map(Pp);
  m.HAYSTACKS = BASE.HAYSTACKS.map(Pp);
  m.JANGDOK = BASE.JANGDOK.map(Pp);
  m.LAMPS = BASE.LAMPS.map(Pp);
  m.EDGE_TREES = BASE.EDGE_TREES.map(([x, y]) => [r1(x * s), r1(y * s)]);
  m.GROVE_TREES = [];
  m.HAMLETS = 0; m.GROVES = 0;
  m.ENTRANCE = P(58, 116.5);
  // 사람 시작 자리: 마을 어귀(장승 뒤). 처음 10명은 길 위, 11~20번째는 동쪽 옆, 21~30번째는 서쪽 옆(5명씩 두 줄)
  const ex = m.ENTRANCE[0];
  m.HUMAN_STARTS = Array.from({ length: START_SLOTS }, (_, k) => {
    const blk = Math.floor(k / 10), j = k % 10;
    const x = blk === 0 ? ex - 4.5 + (j % 5) * 2.1 : blk === 1 ? ex + 6.5 + (j % 5) * 1.9 : ex - 15.4 + (j % 5) * 1.9;
    return [r1(x), r1(L - 4 + Math.floor(j / 5) * 2.0)];
  });
  m.streamXAt = makeStreamXAt(m.STREAM);

  if (LAYOUT.plaza) addPlaza(m);
  if (s > 1) (LAYOUT.mode === 'block' ? fillBlocks : fillVillage)(m);

  // 금줄: 당산나무 앞, 마을 어귀 장승 사이
  m.GEUMJUL = [
    { id: 0, x: m.DANGSAN.x, y: r1(m.DANGSAN.y + 2.6), kind: 'dangsan' },
    { id: 1, x: r1((m.JANGSEUNG[0][0] + m.JANGSEUNG[1][0]) / 2), y: r1(m.JANGSEUNG[0][1] - 1.2), kind: 'jangseung' },
  ];
  // 숨을 곳 목록. 시험하면서 줄이려면 위 배열에서 항목을 빼면 된다.
  const hs = [];
  m.BUSHES.forEach(([x, y]) => hs.push({ id: hs.length, kind: 'bush', x, y }));
  m.HAYSTACKS.forEach(([x, y]) => hs.push({ id: hs.length, kind: 'hay', x, y }));
  m.JANGDOK.forEach(([x, y]) => hs.push({ id: hs.length, kind: 'jar', x, y }));
  m.BUILDINGS.forEach(b => { if (b.maru) hs.push({ id: hs.length, kind: 'maru', x: b.maru.x, y: b.maru.y, building: b.key }); });
  m.HIDING_SPOTS = hs;
  addStonePiles(m);

  addFunctions(m);
  return m;
}

// ---------------------------------------------------------------- 돌무더기
// 길가(길 가장자리 바로 바깥)에 돌무더기를 고르게 흩어 둔다. 사람은 여기서 돌을 다시 채운다.
// 개수: 120m 6, 170m 11, 240m 20, 290m 27. 시드와 무관해서 서버·웹·Godot가 같은 자리를 쓴다.
export function stonePileCount(L) { return Math.round(6 * Math.pow(L / BASE_SIZE, 1.7)); }
function addStonePiles(m) {
  const L = m.MAP_SIZE;
  const r1 = v => Math.round(v * 10) / 10;
  const rects = [], circles = [], lines = [];
  for (const b of m.BUILDINGS) rects.push([b.x, b.y, b.x + b.w, b.y + b.h + (b.maru ? BUILDING.maruDepth : 0)]);
  for (const w of m.WALLS) lines.push([w.pts, 1.2]);
  lines.push([m.FENCE, 1.0]);
  circles.push([m.SHRINE.x, m.SHRINE.y, m.SHRINE.radius + 4], [m.WELL.x, m.WELL.y, 3.5], [m.CLUE.x, m.CLUE.y, 3.5], [m.DANGSAN.x, m.DANGSAN.y, 5]);
  for (const c of m.CAVES) circles.push([c.x, c.y, c.rescue.r + 3]);
  for (const [x, y] of m.LAMPS) circles.push([x, y, 2]);
  for (const [x, y, , r] of m.BUSHES) circles.push([x, y, r + 1.5]);
  for (const [x, y] of m.HAYSTACKS) circles.push([x, y, 2.6]);
  for (const [x, y] of m.JANGDOK) circles.push([x, y, 2.8]);
  for (const [x, y] of m.EDGE_TREES) circles.push([x, y, 1.6]);
  for (const t of m.TOOLS) for (const [x, y] of t.spots) circles.push([x, y, 5]);
  for (const g of m.GEUMJUL) circles.push([g.x, g.y, 4]);
  for (const [x, y] of m.JANGSEUNG) circles.push([x, y, 3]);
  circles.push([m.ENTRANCE[0], L - 4, 12]);
  for (const [x, y] of m.GHOST_STARTS) circles.push([x, y, 10]);
  const ok = (x, y) => {
    if (x < 4 || y < 4 || x > L - 4 || y > L - 4) return false;
    if (pointInPoly(x, y, m.FOREST_POLY)) return false;
    if (Math.abs(x - m.streamXAt(y)) < m.STREAM.width / 2 + 2.5) return false;
    for (const [cx, cy, r] of circles) if (Math.hypot(x - cx, y - cy) < r) return false;
    for (const [x0, y0, x1, y1] of rects) if (distToRect(x, y, x0, y0, x1, y1) < 1.5) return false;
    for (const [pts, hw] of lines) if (distToPolyline(x, y, pts) < hw) return false;
    // 다른 길 위에 놓이지 않게
    for (const p of m.PATHS) if (distToPolyline(x, y, p) < PATH_WIDTH / 2 + 0.5) return false;
    return true;
  };
  // 후보: 길을 따라 3m마다, 양쪽 가장자리 바깥 1m
  const cand = [];
  const off = PATH_WIDTH / 2 + 1.0;
  for (const p of m.PATHS) {
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 0.5) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      for (let d = 1.5; d < len; d += 3) {
        const x = ax + (bx - ax) * d / len, y = ay + (by - ay) * d / len;
        for (const sd of [1, -1]) {
          const cx = x + nx * off * sd, cy = y + ny * off * sd;
          if (ok(cx, cy)) cand.push([r1(cx), r1(cy)]);
        }
      }
    }
  }
  // 가장 먼 점 고르기: 호식총에서 가까운 것부터 시작해, 이미 고른 것들에서 가장 먼 후보를 차례로
  const n = Math.min(stonePileCount(L), cand.length);
  const piles = [];
  if (cand.length) {
    let first = cand[0], bd = Infinity;
    for (const c of cand) { const d = Math.hypot(c[0] - m.SHRINE.x, c[1] - m.SHRINE.y); if (d < bd) { bd = d; first = c; } }
    piles.push(first);
    const md = cand.map(c => Math.hypot(c[0] - first[0], c[1] - first[1]));
    while (piles.length < n) {
      let bi = -1, bv = -1;
      for (let i = 0; i < cand.length; i++) if (md[i] > bv) { bv = md[i]; bi = i; }
      if (bi < 0 || bv < 4) break;
      const c = cand[bi];
      piles.push(c);
      for (let i = 0; i < cand.length; i++) md[i] = Math.min(md[i], Math.hypot(cand[i][0] - c[0], cand[i][1] - c[1]));
    }
  }
  m.STONE_PILES = piles.map(([x, y], id) => ({ id, x, y }));
}

// ---------------------------------------------------------------- 빈 땅 채우기(큰 맵)
// 가장 넓게 빈 자리부터 작은 집터를 놓고, 그래도 남는 빈 땅에는 나무 숲을 둔다.
function fillVillage(m) {
  const L = m.MAP_SIZE;
  const r1 = v => Math.round(v * 10) / 10;
  const circles = []; // [x, y, r] 이미 차지한 자리
  const rects = [];   // [x0, y0, x1, y1]
  const lines = [];   // [점 목록, 반폭]
  for (const b of m.BUILDINGS) rects.push([b.x, b.y, b.x + b.w, b.y + b.h + (b.maru ? BUILDING.maruDepth : 0)]);
  for (const w of m.WALLS) lines.push([w.pts, 0.5]);
  { const f = bboxOf(m.FENCE); rects.push([f.x0, f.y0, f.x1, f.y1]); }
  rects.push([m.YARD.x0, m.YARD.y0, m.YARD.x1, m.YARD.y1]);
  for (const p of m.PATHS) lines.push([p, PATH_WIDTH / 2 + 1]);
  circles.push([m.SHRINE.x, m.SHRINE.y, m.SHRINE.radius + 5], [m.WELL.x, m.WELL.y, 3], [m.CLUE.x, m.CLUE.y, 3], [m.DANGSAN.x, m.DANGSAN.y, 5]);
  for (const c of m.CAVES) circles.push([c.x, c.y, c.rescue.r + 4]);
  for (const [x, y] of m.LAMPS) circles.push([x, y, 1.5]);
  for (const [x, y, , r] of m.BUSHES) circles.push([x, y, r + 1]);
  for (const [x, y] of m.HAYSTACKS) circles.push([x, y, 2]);
  for (const [x, y] of m.JANGDOK) circles.push([x, y, 2.5]);
  for (const [x, y] of m.EDGE_TREES) circles.push([x, y, 1.5]);
  for (const t of m.TOOLS) for (const [x, y] of t.spots) circles.push([x, y, 2.5]);
  for (const [x, y] of m.JANGSEUNG) circles.push([x, y, 2]);
  circles.push([m.ENTRANCE[0], L - 4, 16]);
  for (const [x, y] of m.GHOST_STARTS) circles.push([x, y, 8]);
  const forestEdge = m.FOREST_POLY.slice(2); // 숲 남쪽 경계선(맵 북쪽 가장자리 제외)

  const clearance = (x, y) => {
    if (pointInPoly(x, y, m.FOREST_POLY)) return -1;
    let d = Math.min(x, y, L - x, L - y) - 5;
    d = Math.min(d, m.streamXAt(y) - m.STREAM.width / 2 - x - 6);
    d = Math.min(d, distToPolyline(x, y, forestEdge) - 4);
    for (const [cx, cy, r] of circles) { const v = Math.hypot(x - cx, y - cy) - r; if (v < d) d = v; }
    for (const [x0, y0, x1, y1] of rects) { const v = distToRect(x, y, x0, y0, x1, y1) - 2; if (v < d) d = v; }
    for (const [pts, hw] of lines) { const v = distToPolyline(x, y, pts) - hw; if (v < d) d = v; }
    return d;
  };

  // 빈 정도(clearance)를 격자마다 한 번 구해 두고, 무엇을 놓을 때마다 그 둘레만 줄인다
  const step = 3;
  const cands = [];
  for (let y = step; y < L; y += step) for (let x = step; x < L; x += step) cands.push([x, y, clearance(x, y)]);
  const best = (need) => {
    let b = null, bd = need;
    for (const c of cands) if (c[2] > bd) { bd = c[2]; b = c; }
    return b;
  };
  const takeCircle = (cx, cy, r) => { for (const c of cands) { const v = Math.hypot(c[0] - cx, c[1] - cy) - r; if (v < c[2]) c[2] = v; } };
  const takeLine = (pts, hw) => { for (const c of cands) { const v = distToPolyline(c[0], c[1], pts) - hw; if (v < c[2]) c[2] = v; } };
  const HAMLET_NEED = LAYOUT.mode === 'dense' ? 6.5 : L < 200 ? 9 : 11, HAMLET_TAKE = LAYOUT.mode === 'dense' ? 7 : 10;
  let n = 0;
  for (let at = best(HAMLET_NEED); at; at = best(HAMLET_NEED)) {
    const [hx, hy] = at, f = n % 2 ? -1 : 1; // 번갈아 좌우를 뒤집어 같은 모양이 반복되지 않게
    const b = { key: 'hamlet' + n, ko: '', ja: '', hamlet: true, x: r1(hx - 5), y: r1(hy - 5), w: 10, h: 7, maru: { x: hx, y: r1(hy + 2.7), w: 8 } };
    m.BUILDINGS.push(b);
    m.BUSHES.push([r1(hx - 8.5 * f), r1(hy + 1), 3, 2.4], [r1(hx + 8 * f), r1(hy - 4), 3, 2.2]);
    m.HAYSTACKS.push([r1(hx + 6.5 * f), r1(hy + 6)]);
    m.JANGDOK.push([r1(hx - 7 * f), r1(hy - 7.5)]);
    if (n % 2 === 0) m.LAMPS.push([r1(hx + 2.5 * f), r1(hy + 6)]);
    takeCircle(hx, hy, HAMLET_TAKE);
    rects.push([b.x, b.y, b.x + b.w, b.y + b.h + BUILDING.maruDepth]);
    // 가까운 길까지 오솔길(집이나 담을 가로지르지 않을 때만)
    let near = null, nd = 45;
    for (const p of m.PATHS) for (let i = 0; i < p.length - 1; i++) {
      const r = distToSeg(hx, hy + 4, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
      if (r.d < nd) { nd = r.d; near = [r1(r.cx), r1(r.cy)]; }
    }
    if (near && nd > 3) {
      const a = [hx, r1(hy + 4.2)];
      let ok = true;
      for (let k = 1; k < 20 && ok; k++) {
        const x = a[0] + (near[0] - a[0]) * k / 20, y = a[1] + (near[1] - a[1]) * k / 20;
        for (const [x0, y0, x1, y1] of rects.slice(0, -1)) if (distToRect(x, y, x0, y0, x1, y1) < 1.6) { ok = false; break; }
        if (ok) for (const w of m.WALLS) if (distToPolyline(x, y, w.pts) < 1.6) { ok = false; break; }
      }
      if (ok) { m.PATHS.push([a, near]); takeLine([a, near], PATH_WIDTH / 2 + 1); }
    }
    n++;
  }
  m.HAMLETS = n;
  // 나무 숲: 그래도 넓게 빈 곳에 나무 3~5그루
  let g = 0;
  for (let at = best(9); at; at = best(9)) {
    const [gx, gy] = at, cnt = 3 + (g % 3);
    for (let k = 0; k < cnt; k++) {
      const a = g * 1.7 + k * (Math.PI * 2 / cnt), d = k === 0 ? 0 : 3.2 + (k % 2) * 1.3;
      m.GROVE_TREES.push([r1(gx + Math.cos(a) * d), r1(gy + Math.sin(a) * d)]);
    }
    takeCircle(gx, gy, 7);
    g++;
  }
  m.GROVES = g;
  m.EDGE_TREES = m.EDGE_TREES.concat(m.GROVE_TREES);
}

// ---------------------------------------------------------------- 광장 가림(모든 크기)
// 가운데 광장(28×20m)이 너무 트여 있어 헛간 하나, 돌담 한 토막, 짚더미·장독을 둔다. 길과 당산나무 금줄 자리는 비워 둔다.
function addPlaza(m) {
  const Y = m.YARD, r1 = v => Math.round(v * 10) / 10;
  const X = (x) => r1(Y.x0 + x), Yy = (y) => r1(Y.y0 + y);
  m.BUILDINGS.push({ key: 'plaza_shed', ko: '헛간', ja: '納屋', x: X(18), y: Yy(14), w: 7, h: 5, maru: { x: X(21.5), y: Yy(19.7), w: 5.5 } });
  m.WALLS.push({ kind: 'stone', yard: null, pts: [[X(4), Yy(16.5)], [X(11), Yy(16.5)]] });
  m.HAYSTACKS.push([X(12.5), Yy(19)]);
  m.JANGDOK.push([X(12), Yy(3.5)]);
  m.BUSHES.push([X(21.5), Yy(8.5), 3, 2.0]);
}

// ---------------------------------------------------------------- 골목 동네(큰 맵)
// 집 서너 채를 흙담으로 두른 동네(약 24×21m)를 빈 땅에 놓아, 동네 사이가 골목이 되게 한다.
// 동네마다 문 두 곳(남·동 또는 남·서), 안에 장독·짚더미, 담 밖 모퉁이에 덤불.
const BLOCK_TEMPLATES = [
  { w: 24, h: 21, bld: [[2, 2, 12, 7, 10], [16, 2, 6, 8, 0], [2, 12.5, 8, 5, 6]], walls: [[[11, 21], [0, 21], [0, 0], [24, 0], [24, 11]], [[24, 15.5], [24, 21], [15.5, 21]]],
    jar: [[19.5, 16]], hay: [[13, 16.5]], bush: [[-2.5, -2.5], [26.5, 23.5]] },
  { w: 22, h: 22, bld: [[2, 2, 10, 6, 8], [13.5, 2, 6.5, 6, 0], [6, 12.5, 11, 6, 9]], walls: [[[0, 10], [0, 0], [22, 0], [22, 22], [9.5, 22]], [[5, 22], [0, 22], [0, 14.5]]],
    jar: [[3, 17.5]], hay: [[19, 11]], bush: [[-2.5, 24.5], [24.5, -2.5]] },
  { w: 26, h: 18, bld: [[2, 2, 9, 6, 7], [14, 2, 10, 6, 8], [2, 11, 6, 5, 0]], walls: [[[0, 18], [0, 0], [11.5, 0]], [[15.5, 0], [26, 0], [26, 18], [17, 18]]],
    jar: [[22, 13]], hay: [[11, 14]], bush: [[-2.5, 20.5], [28.5, 9]] },
  // 작은 동네(길 사이 좁은 땅용): 두 채, ㄱ자 담
  { small: true, w: 17, h: 14, bld: [[1.5, 1.5, 9, 6, 7], [12, 1.5, 4, 7, 0]], walls: [[[0, 14], [0, 0], [17, 0], [17, 9]]],
    jar: [[14, 11.5]], hay: [[4, 11.5]], bush: [[19.5, 15.5]] },
  { small: true, w: 15, h: 13, bld: [[2, 2, 11, 6.5, 9]], walls: [[[0, 9], [0, 0], [6, 0]], [[9.5, 0], [15, 0], [15, 13], [11, 13]]],
    jar: [[3, 11]], hay: [[13, 11]], bush: [[-2.5, 15]] },
];
function fillBlocks(m) {
  const L = m.MAP_SIZE, r1 = v => Math.round(v * 10) / 10;
  const rects = [], circles = [], lines = [];
  for (const b of m.BUILDINGS) rects.push([b.x, b.y, b.x + b.w, b.y + b.h + (b.maru ? BUILDING.maruDepth : 0)]);
  for (const w of m.WALLS) lines.push([w.pts, 0.5]);
  { const f = bboxOf(m.FENCE); rects.push([f.x0, f.y0, f.x1, f.y1]); }
  rects.push([m.YARD.x0, m.YARD.y0, m.YARD.x1, m.YARD.y1]);
  for (const p of m.PATHS) lines.push([p, PATH_WIDTH / 2 + 1]);
  circles.push([m.SHRINE.x, m.SHRINE.y, m.SHRINE.radius + 5], [m.WELL.x, m.WELL.y, 3], [m.CLUE.x, m.CLUE.y, 3], [m.DANGSAN.x, m.DANGSAN.y, 5]);
  for (const c of m.CAVES) circles.push([c.x, c.y, c.rescue.r + 4]);
  for (const [x, y] of m.LAMPS) circles.push([x, y, 1.5]);
  for (const [x, y, , r] of m.BUSHES) circles.push([x, y, r + 1]);
  for (const [x, y] of m.HAYSTACKS) circles.push([x, y, 2]);
  for (const [x, y] of m.JANGDOK) circles.push([x, y, 2.5]);
  for (const [x, y] of m.EDGE_TREES) circles.push([x, y, 1.5]);
  for (const t of m.TOOLS) for (const [x, y] of t.spots) circles.push([x, y, 3]);
  for (const [x, y] of m.JANGSEUNG) circles.push([x, y, 2]);
  circles.push([m.ENTRANCE[0], L - 4, 16]);
  for (const [x, y] of m.GHOST_STARTS) circles.push([x, y, 8]);
  const forestEdge = m.FOREST_POLY.slice(2);
  const clearance = (x, y) => {
    if (pointInPoly(x, y, m.FOREST_POLY)) return -1;
    let d = Math.min(x, y, L - x, L - y) - 5;
    d = Math.min(d, m.streamXAt(y) - m.STREAM.width / 2 - x - 6);
    d = Math.min(d, distToPolyline(x, y, forestEdge) - 4);
    for (const [cx, cy, r] of circles) { const v = Math.hypot(x - cx, y - cy) - r; if (v < d) d = v; }
    for (const [x0, y0, x1, y1] of rects) { const v = distToRect(x, y, x0, y0, x1, y1) - 2; if (v < d) d = v; }
    for (const [pts, hw] of lines) { const v = distToPolyline(x, y, pts) - hw; if (v < d) d = v; }
    return d;
  };
  const step = 2;
  const cands = [];
  for (let y = step; y < L; y += step) for (let x = step; x < L; x += step) cands.push([x, y, clearance(x, y)]);
  // 네모(동네)가 들어갈 수 있는 자리: 네 모서리와 가운데가 모두 빈 곳
  const cl = (x, y) => { let best = null, bd = 1e9; const i = Math.round(x / step) - 1, j = Math.round(y / step) - 1; const n = Math.floor((L - 1) / step); if (i < 0 || j < 0 || i >= n || j >= n) return -1; return cands[j * n + i][2]; };
  const takeRect = (x0, y0, x1, y1, gap) => { for (const c of cands) { const v = distToRect(c[0], c[1], x0, y0, x1, y1) - gap; if (v < c[2]) c[2] = v; } };
  const takeCircle = (cx, cy, r) => { for (const c of cands) { const v = Math.hypot(c[0] - cx, c[1] - cy) - r; if (v < c[2]) c[2] = v; } };
  const takeLine = (pts, hw) => { for (const c of cands) { const v = distToPolyline(c[0], c[1], pts) - hw; if (v < c[2]) c[2] = v; } };
  let n = 0;
  const fits = (x0, y0, T) => {
    // 동네 네모와 바깥 1.5m가 모두 비어야 한다
    for (let yy = -1; yy <= T.h + 1; yy += 2) for (let xx = -1; xx <= T.w + 1; xx += 2) if (cl(x0 + xx, y0 + yy) < 1.5) return false;
    return true;
  };
  // 마을 가운데에 가까운 빈 자리부터(동네가 한데 모이게)
  const cx0 = L * 0.48, cy0 = L * 0.55;
  const byCenter = cands.slice().sort((a, b) => Math.hypot(a[0] - cx0, a[1] - cy0) - Math.hypot(b[0] - cx0, b[1] - cy0));
  for (;;) {
    let pick = null, pd = 1e9;
    for (const c of byCenter) {
      if (pick) break;
      if (c[2] < 5) continue;
      // 큰 동네를 먼저 맞춰 보고, 안 들어가면 작은 동네
      const big = BLOCK_TEMPLATES.filter(t => !t.small), small = BLOCK_TEMPLATES.filter(t => t.small);
      const order = [...big.map((_, i) => big[(i + n) % big.length]), ...small.map((_, i) => small[(i + n) % small.length])];
      for (let ti = 0; ti < order.length; ti++) {
        const T = order[ti];
        const x0 = c[0] - T.w / 2, y0 = c[1] - T.h / 2;
        const d = Math.hypot(c[0] - cx0, c[1] - cy0);
        if (d < pd && fits(x0, y0, T)) { pd = d; pick = [x0, y0, T]; break; }
      }
    }
    if (!pick) break;
    const [x0, y0, T] = pick, f = n % 2 === 1; // 홀수 번째는 좌우를 뒤집는다
    const X = (x, w = 0) => r1(x0 + (f ? T.w - x - w : x)), Yy = (y) => r1(y0 + y);
    T.bld.forEach(([bx, by, bw, bh, mw], k) => {
      const b = { key: `blk${n}_${k}`, ko: '', ja: '', hamlet: true, x: X(bx, bw), y: Yy(by), w: bw, h: bh, maru: mw ? { x: r1(X(bx, bw) + bw / 2), y: r1(Yy(by) + bh + 0.7), w: mw } : null };
      m.BUILDINGS.push(b);
    });
    for (const w of T.walls) m.WALLS.push({ kind: 'wall', yard: null, block: n, pts: w.map(([x, y]) => [X(x), Yy(y)]) });
    for (const [x, y] of T.jar) m.JANGDOK.push([X(x), Yy(y)]);
    for (const [x, y] of T.hay) m.HAYSTACKS.push([X(x), Yy(y)]);
    for (const [x, y] of T.bush) m.BUSHES.push([X(x), Yy(y), 3, 2.2]);
    if (n % 2 === 0) m.LAMPS.push([X(T.w / 2), Yy(T.h + 1.5)]);
    takeRect(x0, y0, x0 + T.w, y0 + T.h, 5); // 동네 사이 골목 5m
    // 남쪽 문에서 가까운 길까지 오솔길
    const gx = X(T.w / 2), gy = Yy(T.h + 1);
    let near = null, nd = 40;
    for (const p of m.PATHS) for (let i = 0; i < p.length - 1; i++) {
      const r = distToSeg(gx, gy, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
      if (r.d < nd) { nd = r.d; near = [r1(r.cx), r1(r.cy)]; }
    }
    if (near && nd > 3) { m.PATHS.push([[gx, gy], near]); takeLine([[gx, gy], near], PATH_WIDTH / 2 + 0.5); }
    n++;
  }
  m.HAMLETS = n;
  // 남은 빈 땅 1: 외딴 초가·헛간(동네가 안 들어가는 좁은 땅)
  const bestAt = (need) => { let b = null, bd = need; for (const c of cands) if (c[2] > bd) { bd = c[2]; b = c; } return b; };
  let k1 = 0;
  for (let at = bestAt(6.5); at; at = bestAt(6.5)) {
    const [hx, hy] = at, shed = k1 % 3 === 2, f = k1 % 2 ? -1 : 1;
    const w = shed ? 6 : 8, h = shed ? 5 : 5.5;
    const b = { key: `hut${k1}`, ko: '', ja: '', hamlet: true, x: r1(hx - w / 2), y: r1(hy - h / 2 - 0.7), w, h, maru: shed ? null : { x: r1(hx), y: r1(hy + h / 2), w: 6 } };
    m.BUILDINGS.push(b);
    if (shed) m.HAYSTACKS.push([r1(hx + 5 * f), r1(hy + 2)]); else m.BUSHES.push([r1(hx - 6.5 * f), r1(hy + 1.5), 3, 2.2]);
    takeRect(b.x, b.y, b.x + w, b.y + h + 1.4, 4.5);
    k1++;
  }
  m.HAMLETS += k1;
  // 남은 빈 땅 2: 덤불·짚더미·장독(숨을 곳)과 나무 무리로 시야를 끊는다
  let g = 0;
  for (let at = bestAt(4.5); at; at = bestAt(4.5)) {
    const [gx, gy] = at;
    if (g % 4 === 3) {
      const cnt = 4;
      for (let k = 0; k < cnt; k++) {
        const a = g * 1.7 + k * (Math.PI * 2 / cnt), d = k === 0 ? 0 : 2.6;
        m.GROVE_TREES.push([r1(gx + Math.cos(a) * d), r1(gy + Math.sin(a) * d)]);
      }
    } else if (g % 4 === 1) m.HAYSTACKS.push([r1(gx - 1.5), r1(gy)], [r1(gx + 1.5), r1(gy + 1.2)]);
    else if (g % 4 === 2) { m.JANGDOK.push([r1(gx), r1(gy)]); m.BUSHES.push([r1(gx + 3), r1(gy + 2), 2, 1.6]); }
    else m.BUSHES.push([r1(gx), r1(gy), 4, 2.6]);
    takeCircle(gx, gy, 5.5);
    g++;
  }
  m.GROVES = g;
  m.EDGE_TREES = m.EDGE_TREES.concat(m.GROVE_TREES);
}

function makeStreamXAt(STREAM) {
  // 개울 중심선의 y에서의 x
  return function streamXAt(y) {
    const p = STREAM.points;
    if (y <= p[0][1]) return p[0][0];
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[i + 1];
      if (y >= y0 && y <= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
    return p[p.length - 1][0];
  };
}

// ---------------------------------------------------------------- 크기에 묶인 계산 함수
function addFunctions(m) {
  const { MAP_SIZE, STREAM, CAVES, BUSHES, HAYSTACKS, FOREST_POLY, PATHS, EDGE_TREES, DANGSAN, SHRINE, WELL, BUILDINGS, WALLS } = m;
  const s = m.SCALE;
  const streamXAt = m.streamXAt;

  // 이 점에서 가장 가까운 굴
  m.nearestCave = function nearestCave(x, y) {
    let best = CAVES[0], bd = Infinity;
    for (const c of CAVES) { const d = Math.hypot(x - c.x, y - c.y); if (d < bd) { bd = d; best = c; } }
    return best;
  };

  m.ghostStart = function ghostStart(i) {
    const b = m.GHOST_STARTS[i % 3];
    return [b[0], b[1] + Math.floor(i / 3) * 2];
  };
  m.humanStart = function humanStart(i) {
    return m.HUMAN_STARTS[i % m.HUMAN_STARTS.length].slice();
  };

  // 숲 나무 배치(시드). 서버와 클라이언트가 같은 결과를 얻는다.
  const gx0 = 54 * s, gy0 = 8 * s, gx1 = 78 * s, gy1 = 17 * s; // 창귀 시작 자리는 비운다
  m.generateForestTrees = function generateForestTrees(seed) {
    const rnd = mulberry32((seed ^ 0x51ed270b) >>> 0);
    const trees = [];
    const blockers = [];
    BUSHES.forEach(([x, y, , r]) => blockers.push([x, y, r + 1]));
    HAYSTACKS.forEach(([x, y]) => blockers.push([x, y, 2.2]));
    const forestPaths = FOREST_PATHS.map(i => PATHS[i]);
    const tries = Math.round(8000 * s * s);
    for (let t = 0; t < tries && trees.length < m.FOREST_TREE_COUNT; t++) {
      const x = 1 + rnd() * (MAP_SIZE - 2), y = 0.5 + rnd() * 21.5 * s;
      if (!pointInPoly(x, y, FOREST_POLY)) continue;
      if (CAVES.some(c => Math.hypot(x - c.x, y - c.y) < 9)) continue;
      if (x >= gx0 && x <= gx1 && y >= gy0 && y <= gy1) continue;
      let bad = false;
      for (const p of forestPaths) if (distToPolyline(x, y, p) < 2 + PATH_WIDTH / 2) { bad = true; break; }
      if (bad) continue;
      for (const tr of trees) if (Math.hypot(tr.x - x, tr.y - y) < 5) { bad = true; break; }
      if (bad) continue;
      for (const [bx, by, br] of blockers) if (Math.hypot(bx - x, by - y) < br) { bad = true; break; }
      if (bad) continue;
      trees.push({ x, y, s: 0.8 + rnd() * 0.5, r: rnd() });
    }
    return trees;
  };

  // circles: {x,y,r,ghost:bool(창귀도 막힘)}, rects: {x0,y0,x1,y1,ghost}, segs: {ax,ay,bx,by,h(반두께),ghost}
  m.buildColliders = function buildColliders(seed) {
    const circles = [], rects = [], segs = [];
    for (const t of m.generateForestTrees(seed)) circles.push({ x: t.x, y: t.y, r: 0.5, ghost: true, top: 9 });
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
  };

  function stoneBlocked(x, y, h, col) {
    if (x < 0.5 || y < 0.5 || x > MAP_SIZE - 0.5 || y > MAP_SIZE - 0.5) return true;
    for (const c of col.circles) if (h < c.top && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r) return true;
    for (const q of col.rects) if (h < q.top && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
    for (const sg of col.segs) {
      if (h >= sg.top) continue;
      const dx = sg.bx - sg.ax, dy = sg.by - sg.ay, L2 = dx * dx + dy * dy || 1e-6;
      const k = Math.max(0, Math.min(1, ((x - sg.ax) * dx + (y - sg.ay) * dy) / L2));
      if (Math.hypot(x - sg.ax - dx * k, y - sg.ay - dy * k) < sg.h + 0.08) return true;
    }
    return false;
  }

  // 궤적: 점 목록 [x, y, h, t]와 끝점. 집, 담, 나무, 바위에 맞으면 그 자리에서 아래로 떨어진다.
  m.stoneArc = function stoneArc(Lc, col) {
    const pts = [[Lc.x, Lc.y, Lc.h, 0]];
    let { x, y, h, vx, vy, vh } = Lc, t = 0, wall = false;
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
  };

  // 원(플레이어)을 충돌체 밖으로 밀어낸다. ghost=true면 담장·돌담만 통과(집, 나무, 바위는 막힌다).
  m.resolveMove = function resolveMove(x, y, r, col, ghost) {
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
      for (const sg of col.segs) {
        if (ghost && !sg.ghost) continue;
        const res = distToSeg(x, y, sg.ax, sg.ay, sg.bx, sg.by);
        const min = sg.h + r;
        if (res.d < min) {
          const d = res.d || 1e-4;
          let nx = (x - res.cx) / d, ny = (y - res.cy) / d;
          if (res.d === 0) { nx = -(sg.by - sg.ay); ny = sg.bx - sg.ax; const Ln = Math.hypot(nx, ny); nx /= Ln; ny /= Ln; }
          x = res.cx + nx * min; y = res.cy + ny * min;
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
  };

  // 낚아채기: 창귀와 사람 사이를 집·나무·바위가 막는지(창귀는 담장을 통과하니 담장은 막지 않는다)
  m.grabBlocked = function grabBlocked(ax, ay, bx, by, col) {
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.max(2, Math.ceil(d / 0.15));
    for (let i = 1; i < n; i++) {
      const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n;
      for (const q of col.rects) if (q.ghost && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
      for (const c of col.circles) if (c.r >= 0.6 && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r) return true;
    }
    return false;
  };

  // 창귀가 벽 통과 중인지(담장·돌담 안). 집은 이제 창귀도 못 들어간다
  m.inWallish = function inWallish(x, y, col) {
    for (const q of col.rects) if (!q.ghost && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
    for (const sg of col.segs) if (distToSeg(x, y, sg.ax, sg.ay, sg.bx, sg.by).d < sg.h + 0.05) return true;
    return false;
  };

  // 감옥 안으로 제한
  m.clampJail = function clampJail(x, y, r) {
    const c = m.nearestCave(x, y); // 갇힌 사람은 자기 굴 안에 있으므로 가장 가까운 굴이 자기 굴
    const dx = x - c.x, dy = y - c.y;
    const d = Math.hypot(dx, dy) || 1e-4;
    const max = c.jail - r;
    if (d > max) { x = c.x + (dx / d) * max; y = c.y + (dy / d) * max; }
    return [x, y];
  };
}

// ================================================================ 지금 쓰는 맵(화면용)
// 화면(브라우저)은 한 번에 한 판만 하므로, 판이 시작될 때 useMap(size)로 아래 값들을 바꾼다.
// 서버는 방마다 크기가 다를 수 있으니 이 값들 대신 getMap(size)를 쓴다.
export let MAP_SIZE, SCALE, mapPoint, FOREST_POLY, FOREST_TREE_COUNT, EDGE_TREES, GROVE_TREES, STREAM, PATHS, BUILDINGS, WALLS, FENCE,
  YARD, DANGSAN, SHRINE, WELL, CLUE, CAVES, CAVE, GHOST_STARTS, HUMAN_STARTS, JANGSEUNG, ENTRANCE, TOOLS, BUSHES, HAYSTACKS, JANGDOK,
  HIDING_SPOTS, LAMPS, GEUMJUL, HAMLETS, GROVES, STONE_PILES,
  nearestCave, ghostStart, humanStart, streamXAt, generateForestTrees, buildColliders, stoneArc, resolveMove, grabBlocked, inWallish, clampJail;

export function useMap(size) {
  const m = getMap(size);
  ({
    MAP_SIZE, SCALE, mapPoint, FOREST_POLY, FOREST_TREE_COUNT, EDGE_TREES, GROVE_TREES, STREAM, PATHS, BUILDINGS, WALLS, FENCE,
    YARD, DANGSAN, SHRINE, WELL, CLUE, CAVES, CAVE, GHOST_STARTS, HUMAN_STARTS, JANGSEUNG, ENTRANCE, TOOLS, BUSHES, HAYSTACKS, JANGDOK,
    HIDING_SPOTS, LAMPS, GEUMJUL, HAMLETS, GROVES, STONE_PILES,
    nearestCave, ghostStart, humanStart, streamXAt, generateForestTrees, buildColliders, stoneArc, resolveMove, grabBlocked, inWallish, clampJail,
  } = m);
  return m;
}
useMap(BASE_SIZE);
