// 모양 만들기. 기본 도형과 코드로 그린 텍스처만 쓴다.
// 나중에 모델 파일로 바꿀 때는 이 파일의 함수만 바꾸면 된다(같은 크기, 같은 원점 기준).
// 원점: 발밑 중앙, 앞쪽은 -Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from '/shared/map.js';
import * as TX from './textures.js';
import { P } from './photo.js';
import { getQuality } from './post.js';

const HIGH = () => getQuality() === 'high';

export const COLORS = {
  // 하늘(새벽으로 갈수록 sky0 -> sky1)
  sky0: new THREE.Color(0x1c2840),
  sky1: new THREE.Color(0x34405e),
  zenith0: new THREE.Color(0x020309),
  zenith1: new THREE.Color(0x0d1426),
  dawn: new THREE.Color(0x6a4a52),
  lamp: 0xffa45a,
  lantern: 0xffb064,
  // 빛 세기(physically based 단위, ACES 톤매핑 기준)
  lanternPower: 14,
  lampPower: 10,
};

// ---------------------------------------------------------------- 공용 텍스처 스프라이트
let _glow = null;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(255,255,255,.6)');
  grd.addColorStop(0.3, 'rgba(255,255,255,.2)');
  grd.addColorStop(0.6, 'rgba(255,255,255,.045)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c);
  _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}

export function glowSprite(color, size, opts = {}) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: opts.fog ?? false, depthTest: opts.depthTest ?? true,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}

export function textSprite(text, opts = {}) {
  const font = opts.font || '600 44px "Hiragino Sans","Yu Gothic UI","Noto Sans JP","Noto Sans KR",sans-serif';
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w; c.height = 72;
  g.font = font;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (opts.bg) { g.fillStyle = opts.bg; roundRect(g, 2, 6, w - 4, 60, 14); g.fill(); }
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.75)';
  g.strokeText(text, w / 2, 37);
  g.fillStyle = opts.color || '#e9e2d0';
  g.fillText(text, w / 2, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: opts.depthTest ?? true, fog: false, toneMapped: false });
  const s = new THREE.Sprite(mat);
  const h = opts.height || 0.3;
  s.scale.set(h * w / 72, h, 1);
  s.userData.aspect = w / 72;
  return s;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ---------------------------------------------------------------- 재질
const matCache = new Map();
export function lambert(color, extra = {}) {
  const key = color + '|' + Object.entries(extra).map(([k, v]) => k + ':' + (v && v.uuid ? v.uuid : v)).join(',');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
// 텍스처를 반복 크기만 바꿔 복제
export function texRep(tex, rx, ry) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(rx, ry);
  return t;
}

// ---------------------------------------------------------------- 지붕
// 한옥 기와지붕: 용마루에서 처마로 갈수록 완만해지고, 양 끝 처마가 살짝 들린다.
export function giwaRoofGeometry(L, D, H, upturn = 0.35) {
  const high = HIGH(), ribs = Math.round(L / 0.34), per = high ? 6 : 4, nu = ribs * per, rows = Math.round(D / 2 / 0.42), nv = rows * 2;
  const pos = [], uv = [], idx = [];
  for (const s of [-1, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      // 기왓장마다 한 단씩 겹친다(짝수 줄은 윗장 끝, 홀수 줄은 바로 아랫장 머리)
      const v = Math.min(1, (Math.floor(j / 2) + (j % 2 ? 0.96 : 0)) / rows), lift = j % 2 ? 0.045 : 0.0;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, x = (u - 0.5) * L, ends = Math.pow(Math.abs(2 * u - 1), 4);
        const ph = (i % per) / per, rib = Math.max(0, Math.sin((ph - 0.05) * Math.PI * 2)) * 0.1 - (ph > 0.55 ? 0.02 : 0);
        const y = H * Math.pow(1 - v, 1.55) + upturn * ends * v * v + rib + lift;
        pos.push(x, y, s * v * D / 2 * (1 + 0.04 * ends));
        uv.push(x / 2.6, v * D / 2 / 2.6);
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (s > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// 기와 색: 바위 사진을 짙은 먹빛으로 물들인다
const tileMat = () => lambert(0x6a7078, { ...P('rock', 1, 1), side: THREE.DoubleSide });

// 초가지붕: 두툼하게 겹쳐 얹은 짚, 아래로 처진 처마, 가운데가 도톰한 용마름
export function thatchRoofGeometry(L, D, H) {
  const high = HIGH(), nu = high ? 96 : 40, layers = 4, nv = high ? 24 : 12;
  const pos = [], uv = [], idx = [], rnd = M.mulberry32(Math.round(L * 31 + D * 7));
  const wob = [rnd() * 6, rnd() * 6, rnd() * 6], rag = Array.from({ length: nu + 1 }, () => rnd()); rag[nu] = rag[0];
  const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let j = 0; j <= nv + 2; j++) {
    const v = Math.min(1, j / nv), layer = v * layers, step = 0.07 * (layer - Math.floor(layer)) * (v < 1 ? 1 : 0);
    for (let i = 0; i <= nu; i++) {
      const a = i / nu * Math.PI * 2, x = sp(Math.cos(a), 0.62), z = sp(Math.sin(a), 0.72);
      const rx = L / 2 - D * 0.28 * (1 - v), k = v;
      const bump = Math.sin(a * 5 + wob[0]) * 0.05 + Math.sin(a * 11 + wob[1]) * 0.025 + (rag[i] - 0.5) * 0.035;
      let y = H * (1 - Math.pow(v, 1.9)) + step + bump * v + Math.sin(x * 2.2 + wob[2]) * 0.05 * (1 - v);
      let X = x * Math.max(0, rx) * Math.pow(k, 0.55), Z = z * D / 2 * k;
      if (j === nv + 1) { y -= 0.3 + rag[i] * 0.1; X *= 0.995; Z *= 0.99; } // 처마 두께(가지런히 자른 짚 끝)
      if (j === nv + 2) { y = -0.28; X *= 0.86; Z *= 0.84; }
      pos.push(X, y, Z);
      uv.push(i / nu * (L + D) / 1.5, v * D / 2 / 1.5 + (j > nv ? (j - nv) * 0.18 : 0));
    }
  }
  for (let j = 0; j < nv + 2; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// 지붕을 눌러 맨 새끼줄(그물처럼). 지붕 겉의 점을 그대로 따라간다
function thatchRopes(roof) {
  const p = roof.attributes.position, nu = 96, nv = 24, geos = [];
  const at = (j, i) => new THREE.Vector3().fromBufferAttribute(p, j * (nu + 1) + (i % nu)).multiplyScalar(1.004).add(new THREE.Vector3(0, 0.03, 0));
  const rope = (pts, closed) => geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 2, 0.022, 4, closed));
  for (let i = 0; i < nu; i += 4) rope([3, 7, 11, 15, 19, 22, 24].map(j => at(j, i)), false);
  for (const j of [9, 15, 20, 23]) rope(Array.from({ length: nu / 2 }, (_, i) => at(j, i * 2)), true);
  return mergeGeometries(geos);
}

// 흙담 위 기와: 작은 맞배지붕에 수키와를 줄지어 얹는다
export function wallRoof(segs, h, t, high) {
  const grp = new THREE.Group(), mat = tileMat(), w = t + 0.5, rise = 0.32;
  const base = instanced(prismGeometry(), lambert(0x24262a, { side: THREE.DoubleSide }), segs, ([ax, ay, bx, by]) => ({
    x: (ax + bx) / 2, y: h - 0.04, z: (ay + by) / 2, ry: -Math.atan2(by - ay, bx - ax), sx: Math.hypot(bx - ax, by - ay) + 0.9, sy: rise, sz: w,
  }));
  const ribs = [], ridge = [], slope = Math.hypot(w / 2, rise), tilt = Math.atan2(rise, w / 2);
  for (const [ax, ay, bx, by] of segs) {
    const len = Math.hypot(bx - ax, by - ay) + 0.8, ux = (bx - ax) / (len - 0.8), uy = (by - ay) / (len - 0.8), n = Math.round(len / (high ? 0.27 : 0.6)), ry = -Math.atan2(uy, ux);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const d = -0.4 + len * i / n; ribs.push({ x: ax + ux * d - uy * s * w * 0.27, y: h + rise * 0.46, z: ay + uy * d + ux * s * w * 0.27, ry, rx: s * tilt }); }
    ridge.push({ x: (ax + bx) / 2, y: h + rise - 0.02, z: (ay + by) / 2, ry, sx: len + 0.1 });
  }
  const rib = new THREE.CylinderGeometry(0.075, 0.085, slope * 1.12, high ? 7 : 4, 1).rotateX(Math.PI / 2);
  grp.add(base, instanced(rib, mat, ribs, o => o), instanced(new THREE.BoxGeometry(1, 0.12, 0.2), mat, ridge, o => o), instanced(new THREE.CylinderGeometry(0.09, 0.09, 1, 8).rotateZ(Math.PI / 2).translate(0, 0.08, 0), mat, ridge, o => o));
  return grp;
}

// ---------------------------------------------------------------- 늙은 당산나무, 새끼줄, 짚가리, 뼈
export function oldTrunk() {
  const g = new THREE.CylinderGeometry(0.3, 0.98, 5.4, 28, 14).translate(0, 2.7, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), low = Math.pow(Math.max(0, 1 - y / 2.2), 2);
    const k = 1 + 0.09 * Math.sin(a * 5 + y * 0.7) + 0.05 * Math.sin(a * 9 - y * 1.6) + low * (0.35 + 0.4 * Math.max(0, Math.sin(a * 6 + 1)));
    p.setXYZ(i, x * k + Math.sin(y * 0.8) * 0.1, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}
export function oldBranch() {
  const L = 6.2, g = new THREE.CylinderGeometry(0.03, 0.27, L, 10, 14).translate(0, L / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 1.3) * 0.26); p.setZ(i, p.getZ(i) + Math.sin(y * 0.9 + 1) * 0.3 - 0.25); }
  g.computeVertexNormals();
  return g;
}
export function ropeRing(r, t) {
  const g = new THREE.TorusGeometry(r, t, 7, 90).rotateX(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), d = Math.hypot(x, z) - r, q = Math.atan2(y, d), k = 1 + 0.28 * Math.sin(q * 2 + a * 60); p.setXYZ(i, Math.cos(a) * (r + d * k), y * k + Math.sin(a * 3) * t * 0.6, Math.sin(a) * (r + d * k)); }
  g.computeVertexNormals();
  return g;
}
export function hayGeometry(R, high) {
  const prof = [[R * 0.92, 0], [R * 1.02, 0.3], [R, 0.75], [R * 0.86, 1.2], [R * 0.6, 1.6], [R * 0.3, 1.88], [0.1, 2.05], [0, 2.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(high ? 18 : 9), high ? 32 : 16), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.035 * Math.sin(a * 7 + y * 4) + 0.03 * Math.sin(a * 13 - y * 9) - 0.05 * Math.exp(-Math.pow((y - 1.55) * 7, 2)); p.setXYZ(i, x * k, y, z * k); }
  g.computeVertexNormals();
  return g;
}
export function boneGeometry() {
  const bits = [new THREE.CylinderGeometry(0.022, 0.026, 0.34, 6).rotateZ(Math.PI / 2)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bits.push(new THREE.SphereGeometry(0.036, 7, 5).translate(sx * 0.18, 0, sz * 0.024));
  return mergeGeometries(bits);
}

// 박공(지붕 밑 삼각 벽): 지붕 곡선과 같은 모양
function gableShape(D, H, wallD) {
  const vw = wallD / D;
  const pts = [];
  for (let k = 0; k <= 12; k++) {
    const v = vw * (1 - k / 12);
    pts.push(new THREE.Vector2(-v * D / 2, H * Math.pow(1 - v, 1.55)));
  }
  for (let k = 1; k <= 12; k++) {
    const v = vw * (k / 12);
    pts.push(new THREE.Vector2(v * D / 2, H * Math.pow(1 - v, 1.55)));
  }
  pts.push(new THREE.Vector2(wallD / 2, 0), new THREE.Vector2(-wallD / 2, 0));
  return new THREE.ShapeGeometry(new THREE.Shape(pts));
}

// 맞배 모양 프리즘(담장 위 기와 등)
export function prismGeometry() {
  const a = [-0.5, 0, -0.5], b = [-0.5, 0, 0.5], c = [-0.5, 1, 0], a2 = [0.5, 0, -0.5], b2 = [0.5, 0, 0.5], c2 = [0.5, 1, 0];
  const tris = [a, b, c, a2, c2, b2, a, c, c2, a, c2, a2, b, b2, c2, b, c2, c];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- 건물
export const GIWA = new Set(['seodang', 'sarang', 'granary']); // 기와지붕(나머지는 초가)
export const LIT = new Set(['house2', 'house3', 'sarang']); // 안에 불이 켜진 집

export function makeBuilding(b) {
  const B = M.BUILDING;
  const grp = new THREE.Group();
  const cx = b.x + b.w / 2, cz = b.y + b.h / 2;
  grp.position.set(cx, 0, cz);
  const giwa = GIWA.has(b.key);

  // 기단(돌)
  const base = new THREE.Mesh(new THREE.BoxGeometry(b.w, B.base, b.h), lambert(0xe6e0d4, P('wall', Math.round(b.w / 1.8), 0.34, 1.6)));
  base.position.y = B.base / 2;
  grp.add(base);
  // 벽: 기와집은 흰 회벽, 초가는 흙벽
  const wallMat = giwa
    ? lambert(0xf0ebe0, P('lime', b.w / 3, 1))
    : lambert(0xe2d2ba, P('mud', b.w / 3, 1, 1.4));
  const ww = b.w - 0.6, wd = b.h - 0.6;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, B.wall, wd), wallMat);
  wall.position.y = B.base + B.wall / 2;
  grp.add(wall);
  // 기둥과 인방(나무 뼈대)
  const woodMat = lambert(0x9c7c60, P('wood', 1, 1, 1.4));
  const nx = Math.max(2, Math.round(ww / 2.6)), nz = Math.max(1, Math.round(wd / 2.6));
  const posts = [];
  for (let i = 0; i <= nx; i++) for (const zz of [-1, 1]) posts.push([-ww / 2 + ww * i / nx, zz * wd / 2]);
  for (let j = 1; j < nz; j++) for (const xx of [-1, 1]) posts.push([xx * ww / 2, -wd / 2 + wd * j / nz]);
  const postGeo = new THREE.CylinderGeometry(0.135, 0.155, B.wall + 0.1, HIGH() ? 12 : 7);
  for (const [x, z] of posts) { const p = new THREE.Mesh(postGeo, woodMat); p.position.set(x, B.base + B.wall / 2, z); grp.add(p); }
  for (const yy of [0.25, B.wall - 0.2]) {
    for (const zz of [-1, 1]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.1, 0.16, 0.12), woodMat); beam.position.set(0, B.base + yy, zz * (wd / 2 + 0.05)); grp.add(beam); }
    for (const xx of [-1, 1]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, wd + 0.1), woodMat); beam.position.set(xx * (ww / 2 + 0.05), B.base + yy, 0); grp.add(beam); }
  }
  // 남쪽 창호 문(띠살). 불 켜진 집은 따뜻하게 빛난다
  const lit = LIT.has(b.key);
  const doorMat = lit
    ? new THREE.MeshBasicMaterial({ map: TX.hanji(true), color: 0xffffff, fog: true })
    : lambert(0xffffff, { map: TX.hanji(false) });
  for (let i = 0; i < nx; i++) {
    const cxp = -ww / 2 + ww * (i + 0.5) / nx;
    const w = ww / nx * 0.62;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), doorMat);
    d.position.set(cxp, B.base + 1.3, wd / 2 + 0.02);
    grp.add(d);
  }
  if (lit) {
    // 문 앞 바닥에 비치는 따뜻한 빛
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(ww * 0.9, 3), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x5a3414, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    spill.rotation.x = -Math.PI / 2; spill.position.set(0, 0.03, b.h / 2 + 1.6);
    grp.add(spill);
  }

  // 지붕
  const along = b.w >= b.h;
  const Lr = (along ? b.w : b.h) + 1.6, Dr = (along ? b.h : b.w) + 2.2;
  const roofY = B.base + B.wall;
  if (giwa) {
    const roofMat = tileMat();
    const roof = new THREE.Mesh(giwaRoofGeometry(Lr, Dr, B.roof * 1.5, 0.45), roofMat);
    roof.position.y = roofY - 0.25;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(Lr - 0.6, 0.32, 0.42), lambert(0x6a6e76, P('rock', 3, 0.3)));
    ridge.position.y = roofY - 0.25 + B.roof * 1.5 + 0.1;
    const ends = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.5), lambert(0x62666e, P('rock', 0.4, 0.4)));
      e.position.set(sx * (Lr / 2 - 0.4), ridge.position.y + 0.15, 0); e.rotation.z = sx * 0.3;
      ends.push(e);
    }
    const gableMat = lambert(0xe4ddcf, { ...P('lime', 0.5, 0.5), side: THREE.DoubleSide });
    const roofGrp = new THREE.Group();
    roofGrp.add(roof, ridge, ...ends);
    const wallAlong = along ? wd : ww;
    for (const sx of [-1, 1]) {
      const gs = new THREE.Mesh(gableShape(Dr, B.roof * 1.5, wallAlong), gableMat);
      gs.rotation.y = Math.PI / 2;
      gs.position.set(sx * ((along ? ww : wd) / 2), roofY - 0.25, 0);
      roofGrp.add(gs);
    }
    // 서까래: 처마 밑으로 나란히 나온 둥근 나무, 처마 끝을 받치는 평고대
    {
      const rafters = [], n = Math.round(Lr / (HIGH() ? 0.42 : 0.9)), H2 = B.roof * 1.5, half = wallAlong / 2;
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const x = (i / n - 0.5) * (Lr - 0.5), e = Math.pow(Math.abs(2 * i / n - 1), 4) * 0.42;
        const y0 = H2 * Math.pow(1 - half / (Dr / 2) + 0.12, 1.55), y1 = e, z0 = half - 0.35, z1 = Dr / 2 - 0.12, len = Math.hypot(z1 - z0, y1 - y0);
        const g = new THREE.CylinderGeometry(0.062, 0.062, len, 7).rotateX(Math.PI / 2 + s * Math.atan2(y0 - y1, z1 - z0)); g.translate(x, roofY - 0.36 + (y0 + y1) / 2, s * (z0 + z1) / 2); rafters.push(g);
      }
      roofGrp.add(new THREE.Mesh(mergeGeometries(rafters), woodMat));
    }
    if (!along) roofGrp.rotation.y = Math.PI / 2;
    grp.add(roofGrp);
  } else {
    // 초가
    const rg = new THREE.Group(), H2 = B.roof * 1.6;
    const roof = new THREE.Mesh(thatchRoofGeometry(Lr + 0.5, Dr + 0.1, H2), lambert(0xf4deb0, { ...P('thatch', 1, 1, 1.5), side: THREE.DoubleSide }));
    rg.add(roof);
    if (HIGH()) rg.add(new THREE.Mesh(thatchRopes(roof.geometry), lambert(0x8a764c)));
    // 처마 밑 서까래
    const raf = [], n = Math.round(Lr / 0.62);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) raf.push(new THREE.CylinderGeometry(0.05, 0.055, 1.5, 6).rotateX(Math.PI / 2 + s * 0.2).translate((i / n - 0.5) * (Lr - 0.9), -0.24, s * (Dr / 2 - 0.85)));
    rg.add(new THREE.Mesh(mergeGeometries(raf), woodMat));
    rg.position.y = roofY - 0.08;
    if (!along) rg.rotation.y = Math.PI / 2;
    grp.add(rg);
  }
  // 마루(남쪽, 마루 밑이 숨을 곳)
  if (b.maru) {
    const mw = b.maru.w;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.12, B.maruDepth), lambert(0xd8b088, P('plank', mw / 2, 0.7)));
    slab.position.set(b.maru.x - cx, B.maruHeight + 0.06, b.h / 2 + B.maruDepth / 2);
    grp.add(slab);
    const under = new THREE.Mesh(new THREE.BoxGeometry(mw - 0.1, B.maruHeight, B.maruDepth - 0.1), lambert(0x050403));
    under.position.set(b.maru.x - cx, B.maruHeight / 2, b.h / 2 + B.maruDepth / 2);
    grp.add(under);
    const legs = Math.max(2, Math.round(mw / 2.5));
    for (let i = 0; i <= legs; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, B.maruHeight, 0.16), woodMat);
      leg.position.set(b.maru.x - cx - mw / 2 + 0.1 + (mw - 0.2) * i / legs, B.maruHeight / 2, b.h / 2 + B.maruDepth - 0.1);
      grp.add(leg);
    }
  }
  return grp;
}

// 창호지 그림자(서당, 사랑채 정면): 약하게 빛나는 판과 천천히 지나가는 사람 모양 그림자
export function makePaperWindow(b) {
  const grp = new THREE.Group();
  // 가운데 문 한 짝에 꼭 맞춘다
  const ww = b.w - 0.6, nx = Math.max(2, Math.round(ww / 2.6)), w = ww / nx * 0.62, h = 2.2;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: TX.hanji(true), color: 0xffffff }));
  grp.add(panel);
  const shadow = new THREE.Group();
  const sm = new THREE.MeshBasicMaterial({ color: 0x140c06, transparent: true, opacity: 0.8 });
  const body = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.0), sm); body.position.y = -0.3;
  const head = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16), sm); head.position.y = 0.36;
  const hat = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.05), sm); hat.position.y = 0.5;
  shadow.add(body, head, hat);
  shadow.position.z = 0.006;
  grp.add(shadow);
  grp.position.set(b.x + b.w / 2 - ww / 2 + ww * (Math.floor(nx / 2) + 0.5) / nx, M.BUILDING.base + 1.3, b.y + b.h - 0.3 + 0.03);
  grp.userData = { shadow, w };
  return grp;
}

// ---------------------------------------------------------------- 인스턴스와 합친 도형
export function instanced(geo, mat, items, setter, colorFn) {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    const o = setter(it, i);
    p.set(o.x, o.y, o.z);
    e.set(o.rx || 0, o.ry || 0, o.rz || 0);
    q.setFromEuler(e);
    s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
    if (colorFn) { colorFn(it, i, c); im.setColorAt(i, c); }
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
}

// 선분마다 상자를 만들어 하나로 합친다. 텍스처가 길이에 맞게 반복된다.
export function segmentMesh(segs, width, height, y, mat, uvLen = 2.5, extend = 0) {
  const geos = segs.map(([ax, ay, bx, by]) => {
    const len = Math.hypot(bx - ax, by - ay) + extend;
    const g = new THREE.BoxGeometry(len, height, width);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / uvLen, uv.getY(i) * Math.max(height, width) / uvLen);
    g.rotateY(-Math.atan2(by - ay, bx - ax));
    g.translate((ax + bx) / 2, y + height / 2, (ay + by) / 2);
    return g;
  });
  return new THREE.Mesh(mergeGeometries(geos), mat);
}

// 움직이지 않는 묶음을 재질별로 하나씩 합쳐 그리기 횟수를 줄인다
export function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) { if (o.isMesh) keep.push(o); return; }
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld);
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [] });
    buckets.get(key).geos.push(g);
  });
  const out = new THREE.Group();
  for (const { mat, geos } of buckets.values()) out.add(new THREE.Mesh(mergeGeometries(geos), mat));
  for (const o of keep) { o.updateMatrixWorld(true); const c = o.clone(); c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld); out.add(c); }
  return out;
}

export function polySegs(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) out.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
  return out;
}

// 풀 한 포기: 엇갈린 판 두 장
export function grassGeometry() {
  const a = new THREE.PlaneGeometry(1, 0.7); a.translate(0, 0.35, 0);
  const b = a.clone(); b.rotateY(Math.PI / 2);
  return mergeGeometries([a, b]);
}

// 옹기(장독) 단면
export function onggiGeometry() {
  const pts = [[0, 0], [0.22, 0], [0.32, 0.12], [0.42, 0.38], [0.43, 0.5], [0.36, 0.7], [0.26, 0.8], [0.25, 0.86], [0, 0.86]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 16);
}

// 바위: 울퉁불퉁한 구
export function rockGeometry(seed, detail = 2, amp = 0.22) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const rnd = M.mulberry32(seed);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rnd() - 0.5) * 2 * amp);
    const k = seen.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- 사람, 창귀
// 사람 모델은 human.js
export { makeHumanModel, animateHuman, humanLook } from './human.js';

// 창귀: 소복, 늘어뜨린 긴 머리, 잿빛 얼굴. 가장자리가 희미하게 빛난다.
function ghostMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: 0x8d97a6, map: TX.sobok(), emissive: 0x2a3446, emissiveMap: TX.sobok(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <opaque_fragment>', `
      float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
      outgoingLight += vec3(0.5, 0.62, 0.85) * pow(rim, 2.2) * 1.1;
      outgoingLight *= mix(0.25, 1.0, smoothstep(-0.2, 1.2, vY));
      diffuseColor.a *= smoothstep(-0.35, 0.35, vY);
      #include <opaque_fragment>`);
  };
  return mat;
}

// 창귀 얼굴: 잿빛 피부, 움푹 꺼진 검은 눈구멍 속 작은 흰 눈동자(서로 다른 곳을 본다),
// 눈 밑으로 흘러내린 검은 자국, 세로로 길게 벌어진 입, 입꼬리에서 뺨으로 갈라진 금.
let _ghostFace = null;
// 창귀 얼굴: 만화처럼 보이지 않게, 핏기 없는 사람 얼굴을 흐릿하게 그린다.
// 퀭하게 꺼진 눈두덩, 흐리게 탁해진 눈동자가 정면을 똑바로 본다. 입은 살짝 벌어져 아래로 처졌다.
function ghostFaceTextures() {
  if (_ghostFace) return _ghostFace;
  const W = 256, H = 320, S = 2;
  const r = M.mulberry32(29);
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const g = c.getContext('2d'); g.scale(S, S);
  const soft = (x, y, rx, ry, c0, c1, rot = 0) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
  };
  // 바탕 피부: 잿빛에 푸르스름, 가장자리로 갈수록 투명
  const sk = g.createRadialGradient(W / 2, H * 0.45, 8, W / 2, H * 0.5, W * 0.66);
  sk.addColorStop(0, 'rgba(196,198,190,1)'); sk.addColorStop(0.55, 'rgba(168,172,168,1)'); sk.addColorStop(0.85, 'rgba(120,126,130,.9)'); sk.addColorStop(1, 'rgba(90,96,104,0)');
  g.fillStyle = sk; g.fillRect(0, 0, W, H);
  // 얼룩과 거친 살결
  for (let i = 0; i < 900; i++) {
    const v = 70 + r() * 70;
    g.fillStyle = `rgba(${v},${v + 3},${v + 8},${0.025 + r() * 0.05})`;
    g.beginPath(); g.arc(r() * W, r() * H, 0.6 + r() * 6, 0, 7); g.fill();
  }
  // 얼굴 굴곡: 관자놀이, 광대 아래 꺼진 뺨, 턱 아래 그늘
  soft(W * 0.08, H * 0.36, 34, 70, 'rgba(30,34,44,.55)', 'rgba(30,34,44,0)');
  soft(W * 0.92, H * 0.36, 34, 70, 'rgba(30,34,44,.55)', 'rgba(30,34,44,0)');
  soft(W * 0.22, H * 0.66, 30, 52, 'rgba(34,38,48,.5)', 'rgba(34,38,48,0)', 0.2);
  soft(W * 0.78, H * 0.66, 30, 52, 'rgba(34,38,48,.5)', 'rgba(34,38,48,0)', -0.2);
  soft(W * 0.5, H * 0.97, 70, 26, 'rgba(20,22,30,.6)', 'rgba(20,22,30,0)');
  // 광대와 이마, 콧등의 희미한 밝은 면
  soft(W * 0.5, H * 0.2, 60, 30, 'rgba(226,226,218,.35)', 'rgba(226,226,218,0)');
  soft(W * 0.3, H * 0.55, 22, 14, 'rgba(220,220,212,.3)', 'rgba(220,220,212,0)');
  soft(W * 0.7, H * 0.55, 22, 14, 'rgba(220,220,212,.3)', 'rgba(220,220,212,0)');
  soft(W * 0.5, H * 0.5, 7, 34, 'rgba(225,225,216,.35)', 'rgba(225,225,216,0)');
  // 코: 콧등 옆 그늘, 콧망울 아래 그늘, 콧구멍
  soft(W * 0.44, H * 0.52, 7, 30, 'rgba(50,52,60,.35)', 'rgba(50,52,60,0)');
  soft(W * 0.56, H * 0.52, 7, 30, 'rgba(50,52,60,.35)', 'rgba(50,52,60,0)');
  soft(W * 0.5, H * 0.625, 20, 7, 'rgba(40,40,48,.45)', 'rgba(40,40,48,0)');
  for (const dx of [-7, 7]) soft(W * 0.5 + dx, H * 0.615, 4, 2.6, 'rgba(14,12,16,.9)', 'rgba(14,12,16,0)', dx * 0.04);
  // 실핏줄처럼 비치는 푸른 혈관(관자놀이, 이마)
  const vein = (x, y, a, n, w) => {
    g.strokeStyle = `rgba(60,72,96,${0.18 + r() * 0.16})`; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < n; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 4; y += Math.sin(a) * 4; g.lineTo(x, y); if (r() < 0.15 && w > 0.5) vein(x, y, a + (r() < 0.5 ? 0.8 : -0.8), n / 2, w * 0.6); }
    g.stroke();
  };
  for (const [x, y, a] of [[30, 90, 1.2], [226, 96, 1.9], [40, 160, 1.4], [216, 168, 1.7], [110, 40, 0.3], [150, 50, 2.6]]) vein(x, y, a, 12, 1.1);
  // 눈두덩: 깊고 넓게 꺼진 그늘(눈썹 없음)
  const EY = H * 0.405, EX = [W * 0.315, W * 0.685];
  for (const x of EX) {
    soft(x, EY - 2, 50, 40, 'rgba(12,12,18,.92)', 'rgba(26,26,36,0)');
    soft(x, EY + 2, 34, 20, 'rgba(4,4,8,.95)', 'rgba(10,10,16,0)');
    soft(x + (x < W / 2 ? 6 : -6), EY + 22, 26, 10, 'rgba(60,40,52,.35)', 'rgba(60,40,52,0)'); // 눈 밑 검붉은 그늘
  }
  // 눈: 가늘게 뜬 아몬드꼴, 탁한 흰자, 넓고 뿌연 눈동자, 아주 작은 동공이 정면을 본다
  for (const x of EX) {
    g.save(); g.translate(x, EY); const es = x < W / 2 ? 1.25 : 1.4; g.scale(es, es);
    const eye = () => { g.beginPath(); g.moveTo(-17, 1); g.bezierCurveTo(-9, -9, 9, -10, 17, -1); g.bezierCurveTo(9, 7, -9, 8, -17, 1); g.closePath(); };
    eye(); g.save(); g.clip();
    const sc = g.createLinearGradient(0, -10, 0, 8);
    sc.addColorStop(0, '#5a5a56'); sc.addColorStop(0.35, '#a6a498'); sc.addColorStop(1, '#8c8a80');
    g.fillStyle = sc; g.fillRect(-20, -12, 40, 24);
    g.strokeStyle = 'rgba(110,70,70,.35)'; g.lineWidth = 0.5;
    for (let k = 0; k < 6; k++) { const sd = k < 3 ? -1 : 1; g.beginPath(); g.moveTo(sd * 17, (r() - 0.5) * 4); g.quadraticCurveTo(sd * 12, (r() - 0.5) * 6, sd * 8, (r() - 0.5) * 4); g.stroke(); }
    const ir = g.createRadialGradient(0, -1, 0.5, 0, -1, 8.5);
    ir.addColorStop(0, '#2a2a2c'); ir.addColorStop(0.18, '#3c3e40'); ir.addColorStop(0.3, '#b8bcb8'); ir.addColorStop(0.85, '#8e9490'); ir.addColorStop(1, '#4a4c4c');
    g.fillStyle = ir; g.beginPath(); g.arc(0, -1, 8.5, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-20, -12, 40, 5); // 윗눈꺼풀 그림자
    g.restore();
    g.strokeStyle = 'rgba(10,8,12,.95)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-17, 1); g.bezierCurveTo(-9, -9, 9, -10, 17, -1); g.stroke();
    g.strokeStyle = 'rgba(70,40,46,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-16, 2); g.bezierCurveTo(-9, 8, 9, 7, 16, 0); g.stroke();
    g.restore();
  }
  // 입: 핏기 없는 입술이 살짝 벌어져 있고 입꼬리는 아래로 처졌다
  const MY = H * 0.745;
  soft(W * 0.5, MY + 2, 34, 14, 'rgba(40,36,44,.45)', 'rgba(40,36,44,0)');
  g.fillStyle = 'rgba(112,100,108,.75)';
  g.beginPath(); g.moveTo(W * 0.5 - 27, MY + 6); g.bezierCurveTo(W * 0.5 - 12, MY - 6, W * 0.5 + 12, MY - 6, W * 0.5 + 27, MY + 6);
  g.bezierCurveTo(W * 0.5 + 12, MY + 13, W * 0.5 - 12, MY + 13, W * 0.5 - 27, MY + 6); g.fill();
  g.fillStyle = 'rgba(4,2,6,.95)';
  g.beginPath(); g.moveTo(W * 0.5 - 22, MY + 5); g.bezierCurveTo(W * 0.5 - 9, MY - 1, W * 0.5 + 9, MY - 1, W * 0.5 + 22, MY + 5);
  g.bezierCurveTo(W * 0.5 + 8, MY + 9, W * 0.5 - 8, MY + 9, W * 0.5 - 22, MY + 5); g.fill();
  g.strokeStyle = 'rgba(40,30,38,.6)'; g.lineWidth = 0.6;
  for (let k = 0; k < 4; k++) { const x = W * 0.5 - 18 + r() * 36; g.beginPath(); g.moveTo(x, MY - 2 - r() * 2); g.lineTo(x + (r() - 0.5) * 3, MY + 1); g.stroke(); } // 갈라진 입술
  // 전체를 한 번 흐리게 덮는 어두운 기운(얼굴 아래쪽과 가장자리)
  const fog = g.createLinearGradient(0, 0, 0, H);
  fog.addColorStop(0, 'rgba(10,12,18,.2)'); fog.addColorStop(0.45, 'rgba(10,12,18,0)'); fog.addColorStop(1, 'rgba(10,12,18,.35)');
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = fog; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  const t1 = new THREE.CanvasTexture(c); t1.colorSpace = THREE.SRGBColorSpace; t1.anisotropy = 4;
  _ghostFace = { map: t1 };
  return _ghostFace;
}
// 머리 모양: 턱 쪽을 좁혀 달걀이 아니라 마른 얼굴처럼
function ghostHeadDeform(geo) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < 0) { const k = Math.min(1, -y / 0.16); x *= 1 - 0.3 * k * k; z *= 1 - 0.12 * k * k; }
    if (z < 0 && y > -0.05 && y < 0.06) x *= 0.97; // 광대 아래 살짝 꺼짐
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
// 머리 앞쪽 곡면에 얼굴을 붙인다(평면 좌표를 경도/위도로 보고 공 위에 감는다)
function ghostFaceGeometry(R) {
  const geo = new THREE.PlaneGeometry(0.27, 0.34, 18, 22);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const lon = p.getX(i) / R, lat = (p.getY(i) - 0.01) / R;
    p.setXYZ(i, -R * Math.cos(lat) * Math.sin(lon), R * Math.sin(lat), -R * Math.cos(lat) * Math.cos(lon));
  }
  return ghostHeadDeform(geo);
}
// 얼굴 앞으로 드리운 머리카락 한 가닥: 이마에서 얼굴 곡면을 따라 내려오다 턱 아래로 곧게 늘어진다
function veilStrand(x0, w, len, hc, hr) {
  const n = 30, geo = new THREE.PlaneGeometry(w, len, 1, n);
  const p = geo.attributes.position;
  const top = hc.y + hr.y * 0.92;
  let zMin = 0;
  const zs = [];
  for (let j = 0; j <= n; j++) {
    const y = top - j / n * len;
    const ux = x0 / hr.x, uy = (y - hc.y) / hr.y;
    const q = 1 - ux * ux - uy * uy;
    let zs0 = q > 0 ? -hr.z * Math.sqrt(q) : 0;
    if (uy < 0 && q > 0) zs0 *= 1 - 0.12 * Math.min(1, uy * uy);
    zMin = Math.min(zMin, zs0 - 0.016);
    zs.push(j === 0 ? zs0 - 0.01 : zMin);
  }
  for (let i = 0; i < p.count; i++) {
    const j = Math.round((len / 2 - p.getY(i)) / len * n);
    const y = top - j / n * len;
    const taper = 1 - 0.55 * (j / n) + 0.25 * Math.sin(j * 0.9 + x0 * 90) * (j / n);
    p.setXYZ(i, x0 + p.getX(i) * taper + Math.sin(j * 0.35 + x0 * 40) * 0.007 * (j / n), y, zs[j] - (j / n) * 0.02);
  }
  geo.computeVertexNormals();
  return geo;
}
let _hairTex = null;
function hairTexture() { // 가는 머리카락 다발 다섯 가지(아래로 갈수록 성기게)
  if (_hairTex) return _hairTex;
  const W = 640, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), r = M.mulberry32(41);
  for (let k = 0; k < 5; k++) for (let i = 0; i < 150; i++) {
    const x0 = k * 128 + 14 + r() * 100, end = H * (0.45 + Math.pow(r(), 0.6) * 0.54), cx = k * 128 + 64, pull = r() * 0.5, v = r() < 0.12 ? 34 + r() * 22 : 4 + r() * 12;
    g.strokeStyle = `rgba(${v},${v},${v + 3},${0.75 + r() * 0.25})`; g.lineWidth = 0.8 + r() * 2.2;
    g.beginPath(); g.moveTo(x0, 0); g.bezierCurveTo(x0 + (r() - 0.5) * 14, end * 0.35, x0 + (cx - x0) * pull + (r() - 0.5) * 22, end * 0.7, x0 + (cx - x0) * pull * 1.3 + (r() - 0.5) * 26, end); g.stroke();
  }
  _hairTex = new THREE.CanvasTexture(c); _hairTex.colorSpace = THREE.SRGBColorSpace; _hairTex.anisotropy = 4;
  return _hairTex;
}
export function makeGhostModel() {
  // 키 2.3m 남짓, 발 없이 떠 있다. 소복 자락은 너덜너덜하고, 팔은 무릎까지 늘어지고,
  // 긴 머리카락이 얼굴을 다 덮었다. 고개는 한쪽으로 꺾여 있다.
  const grp = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.28;
  body.rotation.x = -0.1; // 앞(-z)으로 살짝 굽음
  grp.add(body);
  const mat = ghostMaterial();
  // 소복: 아래 끝이 들쭉날쭉(너덜너덜)
  const seg = 72, rows = 22;
  const H = 1.85;
  const prof = (v) => { // v: 0(아래) ~ 1(어깨)
    const r = v > 0.85 ? 0.055 + 0.235 * Math.pow((1 - v) / 0.15, 0.6) : 0.29 + (0.85 - v) * 0.35;
    return r;
  };
  const rnd = M.mulberry32(77);
  const tear = Array.from({ length: seg + 1 }, (_, i) => (i === seg ? 0 : 0.05 + Math.pow(rnd(), 1.6) * 0.42));
  tear[seg] = tear[0];
  const pos = [], idx = [], uvs = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const low = Math.pow(1 - v, 0.8);
      const r = prof(v) * (1 + low * (0.075 * Math.sin(a * 5 + Math.sin(v * 5) * 0.5) + 0.05 * Math.sin(a * 11 + v * 3) + 0.022 * Math.sin(a * 19 - v * 4)) + 0.012 * Math.sin(a * 13 + v * 9));
      const y = j === 0 ? -tear[i] : v * H;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push(i / seg * 2, v);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const p0 = j * (seg + 1) + i, p1 = p0 + 1, p2 = p0 + seg + 1, p3 = p2 + 1;
    idx.push(p0, p2, p1, p1, p2, p3);
  }
  const robeGeo = new THREE.BufferGeometry();
  robeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  robeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  robeGeo.setIndex(idx);
  robeGeo.computeVertexNormals();
  const robe = new THREE.Mesh(robeGeo, mat);
  body.add(robe);

  // 목과 머리(앞으로 숙이고 옆으로 꺾임)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, H + 0.02, 0);
  body.add(headPivot);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.3, 8), mat);
  neck.position.y = 0.1;
  headPivot.add(neck);
  const headSkin = new THREE.MeshLambertMaterial({ color: 0x9aa2ae, emissive: 0x2a303c, transparent: true, opacity: 0, depthWrite: false });
  const head = new THREE.Mesh(ghostHeadDeform(new THREE.SphereGeometry(0.16, 20, 16)), headSkin);
  head.scale.set(0.9, 1.15, 1);
  head.position.y = 0.32;
  headPivot.add(head);

  // 머리카락: 가는 가닥 수십 개가 머리에서 허리까지, 앞을 완전히 덮는다
  const hairMat = new THREE.MeshBasicMaterial({ color: 0x020203, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hairMat);
  cap.position.y = 0.33; cap.scale.set(0.95, 1.15, 1.05); cap.rotation.x = 0.42; // 이마가 드러나게 뒤로 넘긴다
  headPivot.add(cap);
  const strands = new THREE.Group();
  const sr = M.mulberry32(5);
  const lockMat = new THREE.MeshBasicMaterial({ map: hairTexture(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  // 위에서 볼록하게 나와 아래로 갈수록 가늘게 흩어지는 머리 다발(그림 다섯 가지)
  const lock = (w, len, k) => {
    const g = new THREE.PlaneGeometry(w, len, 2, 10), p = g.attributes.position, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const f = 0.5 - p.getY(i) / len, x = p.getX(i) / w * 2;
      p.setXYZ(i, p.getX(i) * (1 - 0.35 * f) + Math.sin(f * 5 + k) * 0.012 * f, -f * len, 0.03 * Math.sin(Math.min(1, f * 5) * Math.PI / 2) - 0.02 * x * x);
      u.setX(i, (Math.floor(k * 5) % 5 + u.getX(i)) / 5);
    }
    return g;
  };
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * Math.PI * 2 + sr() * 0.1, front = Math.cos(a - Math.PI * 1.5); // 앞쪽(-z)이 1
    if (front > 0.72) continue; // 앞은 갈라져 얼굴이 드러난다
    const m = new THREE.Mesh(lock(0.13 + sr() * 0.06, 0.95 + sr() * 0.6 + Math.max(0, front) * 0.35, sr()), lockMat);
    m.position.set(Math.cos(a) * 0.14, 0.4 - sr() * 0.05, Math.sin(a) * 0.145);
    m.rotation.y = -a + Math.PI / 2 + (sr() - 0.5) * 0.5;
    m.userData.ph = sr() * 6.28;
    m.renderOrder = front > 0.2 ? 4 : 2.5;
    strands.add(m);
  }
  headPivot.add(strands);
  // 얼굴을 반쯤 가린 머리카락: 보는 사람 왼쪽 눈은 거의 다 덮이고, 오른쪽 눈만 틈으로 보인다
  const veil = new THREE.Group();
  const hc = { y: 0.32 }, hr = { x: 0.144, y: 0.184, z: 0.16 };
  const vx = [0.132, 0.118, 0.104, 0.093, 0.079, 0.066, 0.05, 0.036, 0.012, -0.022, -0.098, -0.124];
  vx.forEach((x0) => {
    const w = (x0 > 0.03 ? 0.008 : 0.005) + sr() * 0.006;
    const vg = veilStrand(x0 + (sr() - 0.5) * 0.004, w * 2.3, 0.5 + sr() * 0.4, hc, hr), vu = vg.attributes.uv, b = Math.floor(sr() * 5);
    for (let i = 0; i < vu.count; i++) vu.setX(i, (b + 0.25 + vu.getX(i) * 0.5) / 5); // 여러 올로 갈라진 가닥
    const m = new THREE.Mesh(vg, lockMat);
    m.renderOrder = 4;
    veil.add(m);
  });
  headPivot.add(veil);
  // 머리카락이 얼굴 위에 그려지게(이마와 양옆을 덮는다)
  cap.renderOrder = 4;
  // 얼굴: 갈라진 머리카락 사이로 잿빛 얼굴이 드러난다
  const FT = ghostFaceTextures();
  const faceSkin = new THREE.MeshLambertMaterial({ map: FT.map, color: 0xb8bcc4, emissive: 0xa8b0bc, emissiveMap: FT.map, emissiveIntensity: 0.32, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const face = new THREE.Mesh(ghostFaceGeometry(0.163), faceSkin);
  face.renderOrder = 3;
  head.add(face);
  head.renderOrder = 2;

  // 팔: 소매에서 늘어진 길고 가는 팔과 긴 손가락
  const skin = new THREE.MeshLambertMaterial({ color: 0x7d868f, emissive: 0x10141c, transparent: true, opacity: 0, depthWrite: false });
  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.205, H - 0.09, -0.02);
    shoulder.rotation.z = sx * 0.06;
    // 넓고 해진 소매
    const sg = new THREE.CylinderGeometry(0.075, 0.2, 0.78, 28, 8, true), sp = sg.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const y = sp.getY(i), k = (0.39 - y) / 0.78, a = Math.atan2(sp.getZ(i), sp.getX(i)), w = Math.sqrt(Math.min(1, k / 0.13 + 0.004)) + k * (0.13 * Math.sin(a * 4 + sx) + 0.07 * Math.sin(a * 9));
      sp.setXYZ(i, sp.getX(i) * w * 0.8, y - (k > 0.99 ? 0.03 + 0.13 * Math.abs(Math.sin(a * 3.5 + sx)) : 0) - k * 0.1 * Math.max(0, Math.sin(a)), sp.getZ(i) * w * 1.15);
    }
    sg.computeVertexNormals();
    const sleeve = new THREE.Mesh(sg, mat);
    sleeve.position.y = -0.36;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.029, 0.72, 10), skin);
    fore.position.y = -0.94;
    // 손: 길고 마디진 손가락과 손톱
    const parts = [new THREE.SphereGeometry(1, 12, 9).scale(0.042, 0.062, 0.02).translate(0, -0.03, 0)];
    for (let k = 0; k < 5; k++) {
      const th = k === 4, x0 = th ? -sx * 0.036 : (k - 1.5) * 0.021, len = th ? 0.13 : [0.2, 0.235, 0.225, 0.18][k], sp2 = th ? -sx * 0.42 : (k - 1.5) * 0.09;
      const q = [0, 0.4, 0.72, 1].map((f, j) => new THREE.Vector3(x0 + Math.sin(sp2) * len * f, -0.07 + (th ? 0.03 : 0) - Math.cos(sp2) * len * f * 0.96, -[0, 0.004, 0.022, 0.062][j]));
      const cv = new THREE.CatmullRomCurve3(q), tb = new THREE.TubeGeometry(cv, 12, 0.0082, 6), tp = tb.attributes.position;
      for (let i = 0; i <= 12; i++) { const c = cv.getPointAt(i / 12), f = 1.1 - i / 12 * 0.75 + 0.22 * Math.exp(-Math.pow((i / 12 - 0.42) / 0.07, 2)) + 0.18 * Math.exp(-Math.pow((i / 12 - 0.72) / 0.06, 2)); for (let j = 0; j <= 6; j++) { const n = i * 7 + j; tp.setXYZ(n, c.x + (tp.getX(n) - c.x) * f, c.y + (tp.getY(n) - c.y) * f, c.z + (tp.getZ(n) - c.z) * f); } }
      parts.push(tb);
    }
    const hand = new THREE.Mesh(mergeGeometries(parts), skin);
    hand.position.y = -1.3;
    shoulder.add(sleeve, fore, hand);
    body.add(shoulder);
    arms.push(shoulder);
  }
  // 발밑 그림자(떠 있는 것이 보이게)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02;
  grp.add(shadow);
  // 몸에서 피어오르는 검은 안개
  const mistMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
  const mists = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Sprite(mistMat.clone());
    m.userData.ph = i / 7;
    grp.add(m);
    mists.push(m);
  }

  const base = robeGeo.attributes.position.array.slice();
  grp.userData = {
    mats: [mat], faceMat: hairMat, lockMat, skin, headSkin, faceSkin, robe, base, headPivot, strands, arms, shadow, mists, body,
    tilt: 0.35, tiltTarget: 0.35, nextTwitch: 0,
  };
  return grp;
}
// 움직임: 자락이 천천히 흔들리고, 몸이 떠서 출렁이고, 고개가 가끔 툭 꺾인다(작은 각도, 깜빡임 없음)
const _hq = new THREE.Quaternion(), _hi = new THREE.Quaternion(), _hw = new THREE.Quaternion(), _hx = new THREE.Vector3(1, 0, 0);
export function animateGhost(g, t) {
  const u = g.userData;
  const p = u.robe.geometry.attributes.position;
  const base = u.base;
  for (let i = 0; i < p.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
    if (y > 0.9) continue;
    const a = Math.atan2(z, x);
    const k = (0.9 - y) / 0.9;
    const r = 1 + 0.14 * k * Math.sin(t * 1.9 + a * 3) + 0.07 * k * Math.sin(t * 1.1 - a * 6);
    p.setXYZ(i, x * r, y + 0.05 * k * Math.sin(t * 1.4 + a * 4), z * r);
  }
  p.needsUpdate = true;
  u.body.position.y = 0.28 + Math.sin(t * 0.9) * 0.06;
  // 고개 꺾임: 1.5~3.5초마다 새 각도로 빠르게 돌아간다
  if (t > u.nextTwitch) {
    u.tiltTarget = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.45);
    u.nextTwitch = t + 1.5 + Math.random() * 2;
  }
  u.tilt += (u.tiltTarget - u.tilt) * 0.25;
  u.headPivot.rotation.set(0.42 + Math.sin(t * 0.7) * 0.05, Math.sin(t * 0.3) * 0.2, u.tilt);
  // 머리카락은 고개가 꺾여도 아래로 늘어진다
  _hq.copy(u.headPivot.quaternion).invert().slerp(_hi, 0.22);
  for (const s of u.strands.children) {
    const d = s.userData;
    if (!d.q0) d.q0 = s.quaternion.clone();
    _hw.setFromAxisAngle(_hx, 0.03 + Math.sin(t * 1.3 + d.ph) * 0.06);
    s.quaternion.copy(_hq).multiply(d.q0).multiply(_hw);
  }
  u.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 0.8 + i * 2) * 0.08; });
  // 검은 안개가 몸을 따라 피어오른다
  const op = u.mats[0].opacity;
  u.mists.forEach((m) => {
    const ph = (t * 0.25 + m.userData.ph) % 1;
    const a = m.userData.ph * 6.28 + t * 0.2;
    m.position.set(Math.cos(a) * 0.35, 0.2 + ph * 2.2, Math.sin(a) * 0.35);
    const sc = 0.6 + ph * 1.2;
    m.scale.set(sc, sc, 1);
    m.material.opacity = op * 0.55 * Math.sin(ph * Math.PI);
  });
  u.shadow.material.opacity = Math.min(0.75, op * 1.1);
  u.skin.opacity = op; u.lockMat.opacity = u.faceMat.opacity;
  // 얼굴과 머리는 비치지 않게(창귀가 거의 다 나타나면 불투명)
  const solid = Math.min(1, op * 1.6);
  u.headSkin.opacity = solid; u.faceSkin.opacity = solid;
  u.headSkin.depthWrite = solid > 0.6;
}

// ---------------------------------------------------------------- 도구
export function makeToolModel(key) {
  const grp = new THREE.Group();
  const em = { emissive: 0x3a2208 };
  if (key === 'siru') {
    const pts = [[0.2, 0], [0.24, 0.02], [0.34, 0.3], [0.38, 0.34], [0.36, 0.36], [0.3, 0.33], [0.18, 0.04], [0, 0.04]].map(([x, y]) => new THREE.Vector2(x, y));
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), lambert(0x8a6c50, { ...em, side: THREE.DoubleSide }));
    grp.add(m);
  } else if (key === 'soegarak') {
    for (const dx of [-0.04, 0.04]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.62, 6), new THREE.MeshPhongMaterial({ color: 0x9a9ca0, emissive: 0x2a1a08, shininess: 60 }));
      m.rotation.z = Math.PI / 2; m.position.set(0, 0.03, dx); grp.add(m);
    }
  } else if (key === 'dol') {
    const m = new THREE.Mesh(rockGeometry(3, 1, 0.25), lambert(0x8a8880, { ...em, map: TX.stoneTex() }));
    m.scale.set(0.3, 0.22, 0.26); m.position.y = 0.18; grp.add(m);
  } else if (key === 'maesil') {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.05, 16), lambert(0x6a4a30, em));
    dish.position.y = 0.025; grp.add(dish);
    [[0, 0], [0.09, 0.04], [0.02, 0.09], [-0.07, 0.03]].forEach(([x, z]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshPhongMaterial({ color: 0x9cc463, emissive: 0x24340a, shininess: 40 }));
      m.position.set(x, 0.1, z); grp.add(m);
    });
  } else if (key === 'ssal') {
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.1, 0], [0.18, 0.1], [0.19, 0.12]].map(([x, y]) => new THREE.Vector2(x, y)), 16), lambert(0x6b5a42, { ...em, side: THREE.DoubleSide }));
    grp.add(bowl);
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lambert(0xf3eedf, { emissive: 0x3a3426 }));
    rice.scale.y = 0.35; rice.position.y = 0.1; grp.add(rice);
  }
  const glow = glowSprite(0xffa04a, 1.6);
  glow.position.y = 0.3;
  glow.material.opacity = 0;
  grp.add(glow);
  grp.userData = { glow };
  return grp;
}

// 마을 등불: 나무 기둥에 매단 종이 등롱
export function makeLampModel() {
  const grp = new THREE.Group();
  const woodM = lambert(0x8a6c52, P('wood', 1, 2));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, M.LAMP_HEIGHT + 0.5, 6), woodM);
  pole.position.y = (M.LAMP_HEIGHT + 0.5) / 2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), woodM);
  arm.position.set(0.22, M.LAMP_HEIGHT + 0.45, 0);
  const capMat = new THREE.MeshBasicMaterial({ map: TX.hanji(true), color: 0xffe0b0 });
  const box = new THREE.Mesh(new THREE.LatheGeometry([[0.11, -0.21], [0.165, -0.15], [0.18, 0], [0.165, 0.15], [0.11, 0.21]].map(([x, y]) => new THREE.Vector2(x, y)), 14), capMat);
  box.position.set(0.42, M.LAMP_HEIGHT + 0.12, 0);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.2, 0.08, 8), lambert(0x2a1e14));
  top.position.set(0.42, M.LAMP_HEIGHT + 0.37, 0);
  const glow = glowSprite(0xffa040, 1.5, { fog: true });
  glow.material.opacity = 0.55;
  glow.position.set(0.42, M.LAMP_HEIGHT + 0.12, 0);
  // 살, 매단 끈, 받침대
  const iron = lambert(0x1c130c), bits = [];
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; bits.push(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 4).translate(Math.cos(a) * 0.178, 0, Math.sin(a) * 0.178)); }
  bits.push(new THREE.CylinderGeometry(0.115, 0.1, 0.05, 12).translate(0, -0.23, 0), new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4).translate(0, 0.3, 0));
  const cage = new THREE.Mesh(mergeGeometries(bits), iron); cage.position.copy(box.position);
  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 5), woodM); brace.position.set(0.16, M.LAMP_HEIGHT + 0.27, 0); brace.rotation.z = -0.75;
  grp.add(pole, arm, box, top, glow, cage, brace);
  grp.userData = { capMat, glow, offMat: lambert(0x5a5040, { map: TX.hanji(false) }), box };
  return grp;
}

export function makeClueBoard() {
  const grp = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#9a8460'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#2a1e12'; g.font = '600 26px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  g.textAlign = 'center';
  ['虎食塚', '石 甑 鐵箸', '梅 米'].forEach((s, i) => g.fillText(s, 128, 50 + i * 40));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const side = lambert(0xa88868, P('plank', 1.2, 0.8));
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.07), [side, side, side, side, lambert(0xffffff, { map: t, emissive: 0x15100a }), side]);
  board.position.y = 1.35;
  grp.add(board);
  for (const x of [-0.55, 0.55]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), lambert(0x8a6c50, P('wood', 0.2, 1.4)));
    p.position.set(x, 0.9, -0.05); grp.add(p);
  }
  return grp;
}

// 장승: 깎은 얼굴과 관모, 몸통 글씨(天下大將軍, 地下女將軍). jangseung.js
export { makeJangseung } from './jangseung.js';
