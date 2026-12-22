// 시작 전 이야기와 끝 장면의 카메라 움직임.
// 좌표는 맵 (x, y)와 높이 h. 카드 하나에 장면 하나가 대응한다.
// 좌표는 원래 마을(120m) 기준이다. 큰 맵에서는 shotCamera가 그 크기에 맞게 옮긴다(placeShot).
//  - 기본: 바라보는 곳(lookFrom)을 맵 위 같은 장소로 옮기고 카메라도 같이 옮긴다(구도 그대로)
//  - fit 'each': 점마다 따로 옮긴다(입구, 굴 앞처럼 서 있는 자리가 중요한 장면)
//  - fit 'scale': 높이까지 배율만큼 늘린다(마을 전체를 내려다보는 장면)
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import { CONFIG as C } from '/v2/shared/config.js';

const ease = k => k * k * (3 - 2 * k);
const L = (a, b, k) => a + (b - a) * k;

// 역할 공개 장면: 사람은 마을 입구에서 마을 쪽을, 창귀는 숲속 굴 앞에서 마을 쪽을 본다
export const ROLE_SHOTS = {
  human: { fit: 'each', dur: 7, from: [58, 119, 1.6], to: [58, 114, 1.6], lookFrom: [58, 100, 1.8], lookTo: [57, 95, 1.6] },
  ghost: { fit: 'each', dur: 7, from: [66, 9, 1.9], to: [66, 14, 2.1], lookFrom: [66, 30, 1.0], lookTo: [62, 40, 1.2] },
};

// 마을 둘러보기: 장소마다 카메라가 날아가 머문다. key는 문구(tour_<key>)와 3D 이름표에 쓴다.
// 마을 둘러보기는 꼭 알아야 할 네 곳만(물건 후보지, 호식총 터, 숨을 곳, 호랑이 굴)
const TOUR_ALL = [
  { tour: 'entrance', dur: 6, from: [58, 130, 10], to: [58, 123, 7], lookFrom: [58, 104, 1], lookTo: [58, 102, 1] },
  { tour: 'yard', dur: 6, from: [34, 94, 17], to: [38, 89, 13], lookFrom: [54, 70, 1], lookTo: [54, 71, 1] },
  { tour: 'items', fit: 'scale', dur: 8, from: [60, 126, 64], to: [60, 114, 60], lookFrom: [58, 62, 0], lookTo: [58, 60, 0], candidates: true },
  { tour: 'shrine', dur: 7, from: [91, 95, 10], to: [88, 90, 7.5], lookFrom: [80, 78, 0.6], lookTo: [80, 78, 0.6] },
  { tour: 'hide', dur: 6, from: [35, 68, 4.5], to: [32, 66, 3.2], lookFrom: [24, 58, 0.6], lookTo: [24, 59, 0.6] },
  { tour: 'well', dur: 6, from: [27, 97, 6], to: [29, 93, 4.5], lookFrom: [35, 86, 0.5], lookTo: [35, 86, 0.5] },
  { tour: 'seodang', dur: 6, from: [63, 59, 6], to: [62, 53, 4.5], lookFrom: [54, 42, 1.5], lookTo: [59, 44, 1.2] },
  { tour: 'cave', dur: 7, from: [99, 30, 26], to: [96, 24, 20], lookFrom: [92, 12, 1], lookTo: [92, 13, 0.5] },
  { tour: 'forest', dur: 6, from: [66, 32, 13], to: [66, 27, 10], lookFrom: [66, 10, 1], lookTo: [66, 12, 1] },
];
export const TOUR = TOUR_ALL.filter(sh => ['items', 'shrine', 'hide', 'cave'].includes(sh.tour));
// 둘러보기 중 3D 이름표가 붙는 자리(높이 포함)
export const TOUR_LABELS = {
  entrance: [58, 112, 4], yard: [50, 69, 9.5], shrine: [80, 78, 4.5], hide: [26, 59, 3.5],
  well: [35, 86, 3.5], seodang: [60, 44, 4], cave: [92, 11.5, 7.5], forest: [66, 12, 5],
};

export const SHOTS = [
  // 0 그믐골: 남쪽 하늘에서 마을을 내려다보며 다가간다
  { fit: 'scale', dur: 9, from: [60, 150, 22], to: [60, 128, 13], lookFrom: [60, 70, 0], lookTo: [58, 84, 0] },
  // 1 호랑이: 굴 입구로 천천히 밀고 들어간다
  { dur: 9, from: [93, 33, 3.2], to: [92, 23, 2.0], lookFrom: [92, 11, 2.2], lookTo: [92, 12, 1.3] },
  // 2 창귀: 당산나무 아래에 누군가 서 있다
  { dur: 9, from: [43, 80, 1.7], to: [46, 77, 1.6], lookFrom: [50, 70, 2.0], lookTo: [52, 72.4, 1.5], phantom: true },
  // 3 호식총: 돌무덤 둘레를 돈다
  { dur: 9, orbit: { shrine: true, r: 9, h: 3.2, a0: 1.9, a1: 0.9, lookH: 1.0 } },
  // 4 오늘 밤: 호식총에서 떠올라 북쪽 숲과 굴을 바라본다
  { fit: 'each', dur: 9, from: [78, 92, 3], to: [70, 104, 24], lookFrom: [80, 78, 1], lookTo: [80, 30, 0] },
  // 5 규칙: 내가 설 자리에서 마을을 본다
  { dur: 40, self: true },
];

const tmpLook = new THREE.Vector3();

// 둘러보기 이름표 자리(지금 맵 크기)
export function tourLabel(key) {
  const [x, y, h] = TOUR_LABELS[key];
  return [...M.mapPoint(x, y), h];
}

// 원래 마을 기준 장면 좌표를 지금 맵 크기로
const placed = new WeakMap();
function placeShot(shot) {
  if (shot.orbit || shot.self || shot.path || !shot.from || M.SCALE === 1) return shot;
  const c = placed.get(shot);
  if (c && c.size === M.MAP_SIZE) return c.shot;
  const s = M.SCALE;
  let f;
  if (shot.fit === 'scale') f = ([x, y, h]) => [x * s, y * s, h * s];
  else if (shot.fit === 'each') f = ([x, y, h]) => [...M.mapPoint(x, y), h];
  else {
    const [ax, ay] = shot.lookFrom, [bx, by] = M.mapPoint(ax, ay);
    f = ([x, y, h]) => [x + bx - ax, y + by - ay, h];
  }
  const out = { ...shot, from: f(shot.from), to: f(shot.to), lookFrom: f(shot.lookFrom), lookTo: f(shot.lookTo) };
  placed.set(shot, { size: M.MAP_SIZE, shot: out });
  return out;
}

export function shotCamera(cam, shot, k, me) {
  const e = ease(k);
  shot = placeShot(shot);
  if (shot.orbit) {
    const o = shot.orbit;
    const a = L(o.a0, o.a1, e);
    const ox = o.shrine ? M.SHRINE.x : o.x, oy = o.shrine ? M.SHRINE.y : o.y;
    cam.position.set(ox + Math.cos(a) * o.r, o.h, oy + Math.sin(a) * o.r);
    cam.lookAt(ox, o.lookH, oy);
    return;
  }
  if (shot.self) {
    const yaw = me.yaw + Math.sin(k * Math.PI * 2) * 0.25;
    cam.position.set(me.x, C.EYE_HEIGHT, me.y);
    cam.rotation.set(-0.02, yaw, 0, 'YXZ');
    return;
  }
  if (shot.path === 'crane') {
    // 끝 장면: 내 자리에서 하늘로 올라가며 마을 가운데를 내려다본다
    const h = L(1.6, 30, e);
    const back = L(0, 14, e);
    const [cx, cz] = M.mapPoint(60, 72); // 마을 가운데(당산나무 마당)
    const dx = shot.x - cx, dz = shot.y - cz;
    const d = Math.hypot(dx, dz) || 1;
    cam.position.set(shot.x + dx / d * back, h, shot.y + dz / d * back);
    tmpLook.set(L(shot.x - Math.sin(shot.yaw) * 5, cx, e), L(1.6, 0, e), L(shot.y - Math.cos(shot.yaw) * 5, cz, e));
    cam.lookAt(tmpLook);
    return;
  }
  const [x0, y0, h0] = shot.from, [x1, y1, h1] = shot.to;
  cam.position.set(L(x0, x1, e), L(h0, h1, e), L(y0, y1, e));
  const [lx0, ly0, lh0] = shot.lookFrom, [lx1, ly1, lh1] = shot.lookTo;
  cam.lookAt(L(lx0, lx1, e), L(lh0, lh1, e), L(ly0, ly1, e));
}
