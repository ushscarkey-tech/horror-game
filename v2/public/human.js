// 사람: 한복 입은 마을 사람. 관절(어깨, 팔꿈치, 엉덩이, 무릎, 목)로 움직이고, 든 등불 빛이 옷에 비친다.
// 옷차림은 이름으로 정한다(둔갑한 창귀는 빌린 이름의 옷차림 그대로라 겉모습으로 구별되지 않는다).
// 원점: 발밑 가운데, 앞은 -Z. 크기와 이름표 높이는 예전 모델과 같다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from '/shared/map.js';
import { glowTexture, glowSprite } from './assets.js';
import { P } from './photo.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------------------------------------------------------------- 모양 도구
// 높이마다 타원을 쌓아 만든 통. rows: [y, rx, rz, 가운데z=0, 가운데x=0], arc: 도는 범위, fold: 옷 주름
function loft(rows, { seg = 22, a0 = 0, a1 = TAU, fold = 0, folds = 9, color = 0xffffff, seed = 0, smooth = 3 } = {}) {
  const at = (k, c) => { // 부드럽게 잇는 보간
    const i = Math.min(rows.length - 2, Math.floor(k)), f = k - i, g = (j) => rows[Math.max(0, Math.min(rows.length - 1, j))][c] || 0;
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  };
  const n = (rows.length - 1) * smooth, pos = [], uv = [], col = [], idx = [], c = new THREE.Color(color);
  for (let j = 0; j <= n; j++) {
    const k = Math.min(rows.length - 1.0001, j / smooth), y = at(k, 0), rx = at(k, 1), rz = at(k, 2), cz = at(k, 3), cx = at(k, 4), low = 1 - j / n;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (a1 - a0) * i / seg, w = 1 + fold * (Math.sin(a * folds + seed) * 0.6 + Math.sin(a * folds * 1.9 + seed * 3 + y * 3) * 0.4) * (0.25 + 0.75 * low);
      pos.push(cx + Math.cos(a) * rx * w, y, cz + Math.sin(a) * rz * w);
      uv.push(a / TAU * 3, y * 2);
      const sh = 1 - fold * 3.2 * Math.max(0, -Math.sin(a * folds + seed)) * low; // 주름 골은 어둡게
      col.push(c.r * sh, c.g * sh, c.b * sh);
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, d = a + seg + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const paint = (g, color) => { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const ball = (x, y, z, rx, ry, rz, color, a = 12, b = 9) => paint(new THREE.SphereGeometry(1, a, b).scale(rx, ry, rz).translate(x, y, z), color);
const tube = (pts, r, color, n = 10, m = 5) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, m), color);
const join = (list) => mergeGeometries(list.map(g => (g.index ? g : g)), false);
// 천 띠: 점을 따라 납작하게
function band(pts, w, color, nrm = V(0, 0, -1)) {
  const pos = [], uv = [], idx = [];
  pts.forEach((p, i) => {
    const d = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), s = new THREE.Vector3().crossVectors(d, nrm).normalize().multiplyScalar(w / 2);
    pos.push(p.x - s.x, p.y - s.y, p.z - s.z, p.x + s.x, p.y + s.y, p.z + s.z); uv.push(0, i, 1, i);
    if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b, b - 2, b, b - 1, b - 1, b, b + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [nrm.x, nrm.y, nrm.z, nrm.x, nrm.y, nrm.z]), 3));
  return paint(g, color);
}

// ---------------------------------------------------------------- 재질
let _linen = null;
function linen() { // 무명, 삼베 올과 구김
  if (_linen) return _linen;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), r = M.mulberry32(8), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 214 + ((x % 3 === 0) ? -13 : 0) + ((y % 3 === 0) ? -13 : 0) + (r() - 0.5) * 22, i = (y * S + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  _linen = new THREE.CanvasTexture(c); _linen.wrapS = _linen.wrapT = THREE.RepeatWrapping; _linen.colorSpace = THREE.SRGBColorSpace; _linen.repeat.set(2, 2);
  return _linen;
}
// 등불 빛이 몸에 비치는 재질. U.uLan: 등불 월드 위치(xyz)와 세기(w)
function litMaterial(U, opts) {
  const mat = new THREE.MeshLambertMaterial(opts);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLan = U;
    sh.vertexShader = 'varying vec3 vHw;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvHw = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = 'uniform vec4 uLan; varying vec3 vHw;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 hl = uLan.xyz - vHw; float hd = length( hl ); hl = ( viewMatrix * vec4( hl / max( hd, 0.05 ), 0.0 ) ).xyz;
      outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.62, 0.32 ) * uLan.w * 1.5 * ( 0.25 + 0.75 * max( dot( normal, hl ), 0.0 ) ) / ( 0.12 + hd * hd * 1.6 );
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'human';
  return mat;
}

// ---------------------------------------------------------------- 얼굴(공에 감는 그림: 앞은 가로 3/4 자리)
const faces = new Map();
function faceTexture(kind) {
  if (faces.has(kind)) return faces.get(kind);
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), r = M.mulberry32(300 + kind * 17), X = W * 0.75;
  const skin = [[206, 160, 124], [188, 140, 104], [214, 172, 138], [178, 130, 98]][kind % 4];
  const soft = (x, y, rx, ry, col, a) => { g.save(); g.translate(x, y); g.scale(1, ry / rx); const q = g.createRadialGradient(0, 0, 0, 0, 0, rx); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(-rx, -rx, rx * 2, rx * 2); g.restore(); };
  g.fillStyle = `rgb(${skin})`; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${90 + r() * 60},${50 + r() * 40},${30 + r() * 30},${r() * 0.07})`; g.beginPath(); g.arc(r() * W, r() * H, 1 + r() * 4, 0, 7); g.fill(); }
  // 굴곡 그늘과 붉은 기
  for (const s of [-1, 1]) { soft(X + s * 122, 270, 60, 120, '70,36,20', 0.5); soft(X + s * 62, 312, 44, 30, '196,92,66', 0.26); soft(X + s * 78, 348, 40, 44, '80,42,26', 0.26); }
  soft(X, 175, 90, 36, '255,226,190', 0.22); soft(X, 285, 11, 44, '255,222,186', 0.4); soft(X, 392, 36, 16, '255,214,178', 0.2);
  for (const s of [-1, 1]) {
    const ex = X + s * 55, ey = 252;
    soft(ex - s * 4, ey - 2, 38, 22, '84,44,28', 0.5); soft(ex, ey + 18, 32, 11, '96,50,36', 0.32);
    g.save(); g.translate(ex, ey); g.scale(s, 1);
    // 눈: 눈꺼풀, 흰자, 눈동자
    const eye = () => { g.beginPath(); g.moveTo(-25, 3); g.quadraticCurveTo(-4, -12, 26, -2); g.quadraticCurveTo(4, 11, -25, 3); g.closePath(); };
    eye(); g.save(); g.clip(); g.fillStyle = '#d9cdbd'; g.fillRect(-30, -14, 60, 30);
    g.fillStyle = '#1d110a'; g.beginPath(); g.arc(0, -1, 10.5, 0, 7); g.fill(); g.fillStyle = '#3a2314'; g.beginPath(); g.arc(0, 2, 6.5, 0, 7); g.fill(); g.fillStyle = '#050302'; g.beginPath(); g.arc(0, -1, 4.6, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,238,210,.95)'; g.beginPath(); g.arc(-3.5, -4.5, 2, 0, 7); g.fill(); g.fillStyle = 'rgba(30,14,8,.4)'; g.fillRect(-30, -14, 60, 7); g.restore();
    g.strokeStyle = 'rgba(28,14,9,.95)'; g.lineWidth = 3.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-26, 3); g.quadraticCurveTo(-4, -13, 28, -3); g.stroke();
    g.strokeStyle = 'rgba(92,48,32,.6)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-22, -7); g.quadraticCurveTo(0, -20, 25, -9); g.stroke(); g.beginPath(); g.moveTo(-20, 7); g.quadraticCurveTo(4, 14, 24, 1); g.stroke();
    // 눈썹(한 올씩)
    for (let i = 0; i < 74; i++) { const t = r(), bx = -27 + t * 60, by = -30 - Math.sin(t * 2.4) * 8 + (r() - 0.5) * (9 - t * 5) + (kind % 3) * 1.5; g.strokeStyle = `rgba(24,14,10,${0.4 + r() * 0.4})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + 6 + r() * 5, by - 3 + t * 6); g.stroke(); }
    g.restore();
    soft(X + s * 13, 318, 8, 6, '40,16,10', 0.75); soft(X + s * 19, 306, 11, 17, '96,46,30', 0.42);
  }
  soft(X, 330, 26, 8, '80,36,24', 0.4);
  // 입
  soft(X, 356, 38, 15, '110,52,40', 0.35); g.fillStyle = 'rgba(158,78,66,.85)';
  g.beginPath(); g.moveTo(X - 29, 355); g.quadraticCurveTo(X - 9, 344, X, 349); g.quadraticCurveTo(X + 9, 344, X + 29, 355); g.quadraticCurveTo(X, 371, X - 29, 355); g.fill();
  g.strokeStyle = 'rgba(56,20,16,.9)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(X - 30, 355); g.quadraticCurveTo(X, 359, X + 30, 355); g.stroke(); soft(X, 379, 22, 7, '70,34,24', 0.36);
  // 수염(어른 셋 중 둘)
  if (kind % 3 !== 1) for (let i = 0; i < 380; i++) {
    const m = i < 130, s = r() < 0.5 ? -1 : 1, x = m ? X + s * (5 + r() * 32) : X + (r() - 0.5) * 60, y = m ? 339 + Math.abs(x - X) * 0.22 + r() * 4 : 383 + r() * 26;
    g.strokeStyle = `rgba(26,17,13,${0.3 + r() * 0.35})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (x - X) * 0.12 + (r() - 0.5) * 4, y + (m ? 6 : 16) + r() * 9); g.stroke();
  }
  // 머리카락: 뒤와 옆, 이마 위로 당겨 올린 결
  const hair = (x, top) => { const d = Math.abs(((x - X + W * 1.5) % W) - W / 2); return d < 134 ? 118 + Math.pow(d / 134, 4) * 50 : d < 160 ? 168 + (d - 134) * 6.6 : 352 + Math.min(60, (d - 160) * 0.5) - top; };
  for (let x = -4; x < W; x += 2.2) for (let k = 0; k < 2; k++) { const y1 = hair(x, 0) + (r() - 0.5) * 12, v = 14 + r() * 24; g.strokeStyle = `rgb(${v + 5},${v},${v - 3})`; g.lineWidth = 3; g.beginPath(); g.moveTo(x, -2); g.lineTo(x + (r() - 0.5) * 5, y1 - 8); g.stroke(); g.strokeStyle = `rgba(${v + 5},${v},${v - 3},.4)`; g.beginPath(); g.moveTo(x, y1 - 10); g.lineTo(x, y1 + 2); g.stroke(); }
  // 망건
  g.fillStyle = 'rgba(14,11,10,.9)'; g.fillRect(0, 138, W, 25); g.strokeStyle = 'rgba(90,80,70,.25)'; g.lineWidth = 1; for (let x = 0; x < W; x += 6) { g.beginPath(); g.moveTo(x, 138); g.lineTo(x + 5, 163); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping;
  faces.set(kind, t);
  return t;
}
let _head = null;
function headGeometry() {
  if (_head) return _head;
  const g = new THREE.SphereGeometry(1, 44, 32), p = g.attributes.position, G = (v, m, s) => Math.exp(-Math.pow((v - m) / s, 2));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = Math.max(0, -z), jaw = Math.max(0, -y);
    let X = x * 0.083 * (1 - 0.36 * jaw * jaw - 0.02 * jaw), Y = y * 0.121, Z = z * 0.1;
    if (z > 0) Z *= 1 - jaw * 0.38; // 뒤통수에서 목으로
    // 코, 눈두덩, 광대, 입, 턱
    Z -= G(x, 0, 0.13) * (G(y, -0.27, 0.17) * 0.026 + G(y, -0.02, 0.2) * 0.009) * (f > 0.3 ? 1 : 0);
    for (const s of [-1, 1]) { Z += G(x, s * 0.36, 0.17) * G(y, 0.03, 0.13) * 0.0095 * (f > 0.3 ? 1 : 0); Z -= G(x, s * 0.5, 0.2) * G(y, -0.22, 0.2) * 0.0045; }
    Z -= G(x, 0, 0.27) * (G(y, -0.62, 0.12) * 0.006 + G(y, -0.86, 0.12) * 0.012) * (f > 0.1 ? 1 : 0); Z -= G(x, 0, 0.5) * G(y, 0.24, 0.14) * 0.004;
    p.setXYZ(i, X, Y, Z);
  }
  g.computeVertexNormals();
  return (_head = g);
}

// ---------------------------------------------------------------- 갓, 패랭이
let _gatTex = null;
function gatTexture() { // 말총으로 성기게 짠 양태(비친다)
  if (_gatTex) return _gatTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.translate(S / 2, S / 2); g.fillStyle = 'rgba(12,10,10,.62)'; g.beginPath(); g.arc(0, 0, S / 2, 0, 7); g.fill();
  g.strokeStyle = 'rgba(4,3,3,.85)'; g.lineWidth = 1; for (let r = 30; r < S / 2; r += 4) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  for (let i = 0; i < 180; i++) { const a = i / 180 * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 30, Math.sin(a) * 30); g.lineTo(Math.cos(a + 0.12) * S / 2, Math.sin(a + 0.12) * S / 2); g.stroke(); }
  g.lineWidth = 6; g.strokeStyle = 'rgba(6,5,5,1)'; g.beginPath(); g.arc(0, 0, S / 2 - 3, 0, 7); g.stroke();
  _gatTex = new THREE.CanvasTexture(c); _gatTex.colorSpace = THREE.SRGBColorSpace; return _gatTex;
}
const disc = (r0, r1, y0, y1, seg = 40) => { const g = new THREE.CylinderGeometry(r0, r1, y1 - y0, seg, 3, true).translate(0, (y0 + y1) / 2, 0), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, 0.5 + p.getX(i) / r1 / 2, 0.5 + p.getZ(i) / r1 / 2); return g; };

// ---------------------------------------------------------------- 손
/** 주먹 쥔 손(오른손 기준, 손바닥이 안쪽). 원점은 손목, -Y로 뻗는다 */
export function handGeometry(color, side = 1, grip = 1, detail = 8) {
  const L = [paint(new THREE.SphereGeometry(1, detail + 2, detail).scale(0.022, 0.044, 0.038).translate(0, -0.045, 0), color)];
  for (let k = 0; k < 4; k++) {
    const z = -0.028 + k * 0.0185, len = [0.036, 0.041, 0.038, 0.03][k], c = grip * 1.35;
    let p = V(0, -0.078 + Math.abs(k - 1.3) * 0.004, z), a = -0.1; const pts = [p.clone().add(V(0, 0.02, 0)), p.clone()];
    for (let j = 0; j < 3; j++) { a += c * (0.75 + j * 0.12); p = p.clone().add(V(-side * Math.sin(a) * len * (1 - j * 0.2), -Math.cos(a) * len * (1 - j * 0.2), 0)); pts.push(p); }
    L.push(tube(pts, 0.0092, color, 9, detail - 2), ball(p.x, p.y, p.z, 0.0092, 0.0092, 0.0092, color, 6, 5));
  }
  const tb = [V(0, -0.02, -0.03), V(-side * 0.012, -0.045, -0.044), V(-side * (0.02 + grip * 0.014), -0.074, -0.036), V(-side * (0.024 + grip * 0.022), -0.09, -0.022)];
  L.push(tube(tb, 0.0108, color, 8, detail - 2), ball(tb[3].x, tb[3].y, tb[3].z, 0.0108, 0.0108, 0.0108, color, 6, 5));
  return join(L);
}

// ---------------------------------------------------------------- 청사초롱
let _silk = null;
function silkTexture() {
  if (_silk) return _silk;
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), r = M.mulberry32(12);
  const q = g.createLinearGradient(0, 0, 0, H); [[0, '#7c1f12'], [0.18, '#c8482a'], [0.42, '#ffb067'], [0.56, '#ff9a55'], [0.675, '#d2583a'], [0.68, '#2c4a94'], [0.8, '#3a64b8'], [1, '#152450']].forEach(([a, k]) => q.addColorStop(a, k));
  g.fillStyle = q; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 2) { g.fillStyle = `rgba(0,0,0,${r() * 0.1})`; g.fillRect(x, 0, 1, H); } for (let y = 0; y < H; y += 2) { g.fillStyle = `rgba(0,0,0,${r() * 0.1})`; g.fillRect(0, y, W, 1); }
  for (let i = 0; i < 8; i++) { const x = i * 32, s = g.createLinearGradient(x - 9, 0, x + 9, 0); s.addColorStop(0, 'rgba(30,8,4,0)'); s.addColorStop(0.5, 'rgba(30,8,4,.62)'); s.addColorStop(1, 'rgba(30,8,4,0)'); g.fillStyle = s; g.fillRect(x - 9, 0, 18, H); if (!i) { g.fillRect(x + W - 9, 0, 18, H); } }
  g.fillStyle = 'rgba(255,214,140,.55)'; g.fillRect(0, H * 0.672, W, 3);
  _silk = new THREE.CanvasTexture(c); _silk.colorSpace = THREE.SRGBColorSpace; _silk.wrapS = THREE.RepeatWrapping; return _silk;
}
/** 청사초롱. 원점은 매다는 고리, 아래로 약 0.42m */
export function makeLantern(detail = 16) {
  const g = new THREE.Group();
  const prof = [[0.062, -0.35], [0.083, -0.335], [0.094, -0.27], [0.097, -0.2], [0.092, -0.135], [0.078, -0.09], [0.058, -0.08]].map(([x, y]) => new THREE.Vector2(x, y));
  const silk = new THREE.Mesh(new THREE.LatheGeometry(prof, detail), new THREE.MeshBasicMaterial({ map: silkTexture(), color: 0xffffff, fog: true, side: THREE.DoubleSide }));
  const bits = [new THREE.CylinderGeometry(0.066, 0.07, 0.014, detail).translate(0, -0.352, 0), new THREE.CylinderGeometry(0.05, 0.064, 0.02, detail).translate(0, -0.074, 0), new THREE.CylinderGeometry(0.012, 0.05, 0.02, detail).translate(0, -0.055, 0)];
  for (const s of [-1, 1]) bits.push(new THREE.CylinderGeometry(0.0025, 0.0025, 0.062, 4).rotateZ(s * 0.75).translate(s * 0.02, -0.024, 0));
  bits.push(new THREE.TorusGeometry(0.009, 0.0025, 5, 12));
  const red = [new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 4).translate(0, -0.383, 0), new THREE.SphereGeometry(0.009, 8, 6).translate(0, -0.41, 0), new THREE.CylinderGeometry(0.005, 0.013, 0.075, 8).translate(0, -0.452, 0)];
  // 등불 바로 곁이라 스스로 은은히 밝다(빛 계산 없이)
  const frame = new THREE.Mesh(mergeGeometries([...bits.map(q => paint(q, 0x4a2814)), ...red.map(q => paint(q, 0xa83020))]), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.add(silk, frame);
  g.userData.silk = silk;
  return g;
}

// ---------------------------------------------------------------- 사람
const COATS = [0xe2dccd, 0xb9c7bd, 0xc9bfae, 0xa9b3c4, 0xd8c8ae, 0xc4b7bd, 0x9fb0a6, 0xd2cdc4];
const VESTS = [0x3c4a66, 0x5a3a34, 0x3f5146, 0x54483a, 0x4a3f58, 0x6a5638];
// 이름으로 정하는 옷차림. kind 0 도포에 갓, 1 저고리와 배자에 패랭이, 2 두루마기에 두건
export function humanLook(name = '') {
  const h = hash(name), pick = (a, s) => a[(h >>> s) % a.length], kind = (h >>> 3) % 3, vest = pick(VESTS, 11), face = (h >>> 18) % 4;
  return { h, kind, coat: pick(COATS, 6), vest, pants: pick([0xd6cfbf, 0xc6bfb0, 0xb8b4ac], 15), face, skin: [0xcea07c, 0xbc8c68, 0xd6ac8a, 0xb28262][face], cuff: kind === 1 ? vest : 0xece7da, wide: kind === 0 ? 1.5 : 1 };
}
/** 1인칭 소매: 손목이 원점, 팔꿈치 쪽이 +Y */
export function sleeveGeometry({ coat, cuff, wide, torn }, seed = 1) {
  const w = 0.6 + wide * 0.4, o = { seg: 34, folds: 6, seed, fold: torn ? 0.09 : 0.045 };
  return join([loft([[0.035, 0.05 * w, 0.062 * w], [0.16, 0.058 * w, 0.07 * w], [0.34, 0.07 * w, 0.078 * w], [0.6, 0.085 * w, 0.09 * w]], { ...o, color: coat }), loft([[0.028, 0.052 * w, 0.064 * w], [0.075, 0.0545 * w, 0.0665 * w]], { ...o, color: cuff })]);
}

export function makeHumanModel(name = '') {
  const { h, kind, coat, vest, pants, face, skin, wide } = humanLook(name);
  const U = { value: new THREE.Vector4(0, 0.6, 0, 1) };
  const cloth = litMaterial(U, { color: 0x86837e, vertexColors: true, map: linen(), side: THREE.DoubleSide });
  const plain = litMaterial(U, { color: 0x908a84, vertexColors: true });
  const grp = new THREE.Group(), root = new THREE.Group(); grp.add(root);
  // 관절은 뼈, 옷과 살은 각각 한 덩어리로 묶어 그리기 횟수를 줄인다
  const J = (x, y, z, parent) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); return g; };
  const parts = new Map([[cloth, []], [plain, []]]);
  const add = (g, geo, mat = cloth) => { if (parts.has(mat)) { parts.get(mat).push([geo, g]); return null; } const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
  const HIP = 0.88, long = kind !== 1;

  // 다리: 통 넓은 바지, 발목 행전, 버선과 짚신
  const legs = [-1, 1].map((s) => {
    const hip = J(s * 0.095, HIP, 0, root), knee = J(0, -0.42, 0, hip);
    add(hip, loft([[-0.46, 0.082, 0.086], [-0.3, 0.1, 0.102], [-0.1, 0.108, 0.115], [0.04, 0.105, 0.12]], { seg: 14, fold: 0.045, folds: 6, color: pants, seed: s }));
    add(knee, join([loft([[-0.24, 0.058, 0.06, 0.004], [-0.17, 0.084, 0.088], [-0.05, 0.088, 0.092], [0.05, 0.082, 0.086]], { seg: 14, fold: 0.06, folds: 6, color: pants, seed: s + 2 }),
      loft([[-0.385, 0.036, 0.042, 0.004], [-0.3, 0.043, 0.047, 0.004], [-0.22, 0.055, 0.058, 0.004]], { seg: 12, color: 0xc9c1af })]));
    add(knee, join([ball(0, -0.416, -0.048, 0.044, 0.03, 0.112, 0xd8d2c4), paint(new THREE.CylinderGeometry(1, 1, 0.022, 16).scale(0.05, 1, 0.128).translate(0, -0.446, -0.045), 0x8a6e40),
      paint(new THREE.TorusGeometry(1, 0.13, 5, 18).rotateX(Math.PI / 2).scale(0.049, 0.1, 0.12).translate(0, -0.427, -0.045), 0xa88a54), tube([V(-0.045, -0.425, -0.06), V(0, -0.38, -0.09), V(0.045, -0.425, -0.06)], 0.006, 0x9a7c48, 6, 4)]), plain);
    return { hip, knee };
  });

  // 몸통
  const chest = J(0, HIP + 0.02, 0, root);
  const T = [loft([[-0.1, 0.135, 0.095], [0.05, 0.15, 0.108], [0.2, 0.172, 0.122, 0.004], [0.34, 0.186, 0.118, 0.008], [0.425, 0.168, 0.1, 0.01], [0.485, 0.1, 0.075, 0.012], [0.54, 0.056, 0.058, 0.008]], { seg: 26, fold: 0.012, color: coat })];
  // 깃과 동정(흰 깃), 고름
  const nk = [V(0.062, 0.535, 0.02), V(0.066, 0.505, -0.045), V(0.036, 0.43, -0.112), V(-0.02, 0.33, -0.124), V(-0.075, 0.25, -0.122)], nk2 = [V(-0.062, 0.535, 0.02), V(-0.066, 0.505, -0.045), V(-0.036, 0.43, -0.112), V(-0.006, 0.36, -0.121)];
  const dark = new THREE.Color(coat).multiplyScalar(0.72).getHex();
  for (const [q, z] of [[nk2, 0], [nk, -0.004]]) T.push(band(new THREE.CatmullRomCurve3(q.map(p => p.clone().add(V(0, 0, z - 0.004)))).getPoints(12), 0.046, dark, V(0, 0.25, -0.97)), band(new THREE.CatmullRomCurve3(q.map(p => p.clone().add(V(p.x > 0 ? -0.012 : 0.012, 0.008, z - 0.007)))).getPoints(12), 0.016, 0xf0ece0, V(0, 0.25, -0.97)));
  T.push(band([V(-0.07, 0.262, -0.128), V(-0.062, 0.2, -0.136), V(-0.078, 0.08, -0.14), V(-0.07, -0.05, -0.145)], 0.03, dark), band([V(-0.075, 0.262, -0.13), V(-0.1, 0.19, -0.136), V(-0.104, 0.06, -0.138)], 0.028, dark), ball(-0.072, 0.262, -0.13, 0.02, 0.015, 0.012, dark));
  if (long) T.push(loft([[0.13, 0.176, 0.135], [0.15, 0.179, 0.138], [0.17, 0.176, 0.135]], { seg: 22, color: kind === 0 ? 0x4a2a22 : dark })); // 세조대, 허리띠
  else { // 배자(조끼)
    T.push(loft([[-0.05, 0.176, 0.138], [0.1, 0.17, 0.13], [0.25, 0.184, 0.133, 0.004], [0.35, 0.194, 0.126, 0.008], [0.432, 0.172, 0.106, 0.01]], { seg: 24, color: vest, a0: -Math.PI / 2 + 0.42, a1: Math.PI * 1.5 - 0.42 }));
    T.push(loft([[-0.22, 0.2, 0.158], [-0.1, 0.178, 0.138], [0, 0.168, 0.13]], { seg: 24, fold: 0.03, color: coat }));
  }
  add(chest, join(T));
  // 긴 옷자락: 앞뒤가 트인 두 폭이 다리를 따라 흔들린다
  const tails = long ? [-1, 1].map((s) => {
    const t = J(s * 0.03, HIP + 0.02, 0, root), a = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    add(t, loft([[-0.6, 0.262, 0.262, 0, -s * 0.03], [-0.42, 0.226, 0.222, 0, -s * 0.03], [-0.2, 0.19, 0.17, 0, -s * 0.03], [-0.02, 0.168, 0.13, 0, -s * 0.03], [0.09, 0.162, 0.122, 0, -s * 0.03]], { seg: 20, a0: a - 0.14, a1: a + Math.PI + 0.14, fold: 0.05, folds: 8, color: coat, seed: s * 2 }));
    return t;
  }) : null;

  // 팔: 넓은 소매, 소매 끝동
  const arms = [-1, 1].map((s) => {
    const sh = J(s * 0.176, 0.4, 0.008, chest), el = J(0, -0.27, 0, sh);
    add(sh, loft([[-0.3, 0.064 * (0.8 + wide * 0.2), 0.07], [-0.15, 0.066, 0.074], [-0.02, 0.066, 0.076], [0.03, 0.048, 0.056], [0.052, 0.014, 0.018]], { seg: 14, fold: 0.03, folds: 5, color: coat, seed: s }));
    add(el, join([loft([[-0.215, 0.052 + 0.012 * wide, 0.07 * wide, 0.03 * (wide - 1)], [-0.1, 0.056, 0.074 * (0.6 + wide * 0.4), 0.02 * (wide - 1)], [0.03, 0.06, 0.069]], { seg: 16, fold: 0.035, folds: 6, color: coat, seed: s + 1 }),
      loft([[-0.222, 0.053 + 0.012 * wide, 0.071 * wide, 0.03 * (wide - 1)], [-0.19, 0.0545 + 0.011 * wide, 0.0715 * wide, 0.028 * (wide - 1)]], { seg: 16, color: kind === 1 ? vest : 0xece7da }), paint(new THREE.CylinderGeometry(0.026, 0.024, 0.12, 9).translate(0, -0.2, 0), skin)]));
    const hand = J(0, -0.245, 0, el);
    add(hand, handGeometry(skin, s, s > 0 ? 1 : 0.45, 7), plain);
    return { sh, el, hand };
  });

  // 목과 머리
  const neck = J(0, 0.5, 0.012, chest);
  add(neck, paint(new THREE.CylinderGeometry(0.045, 0.052, 0.14, 12).translate(0, 0.05, 0), skin), plain);
  const head = J(0, 0.185, -0.012, neck);
  {
    add(head, headGeometry(), litMaterial(U, { color: 0x908a84, map: faceTexture(face) }));
    const H = []; for (const s of [-1, 1]) H.push(ball(s * 0.082, -0.012, 0.012, 0.01, 0.028, 0.018, skin, 8, 6));
    H.push(ball(0, 0.128, 0.012, 0.024, 0.032, 0.024, 0x14100e, 10, 8)); // 상투
    if (kind === 2) { H.push(ball(0, 0.052, 0.012, 0.09, 0.078, 0.105, dark, 18, 12), loft([[0.022, 0.088, 0.104, 0.004], [0.04, 0.0905, 0.107, 0.004], [0.062, 0.088, 0.104, 0.004]], { seg: 22, color: coat }), band([V(0.01, 0.04, 0.115), V(0.03, -0.02, 0.135), V(0.035, -0.11, 0.13)], 0.03, coat, V(0, 0.1, 1)), band([V(-0.01, 0.04, 0.115), V(-0.03, -0.03, 0.14), V(-0.028, -0.09, 0.14)], 0.03, coat, V(0, 0.1, 1))); }
    add(head, join(H.map(g => { g.deleteAttribute('uv'); return g; })), plain);
    if (kind < 2) {
      const hat = J(0, 0.072, 0.008, head); hat.rotation.x = 0.05;
      if (kind === 0) {
        hat.add(new THREE.Mesh(disc(0.092, 0.265, -0.022, 0), new THREE.MeshLambertMaterial({ map: gatTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })));
        add(hat, join([paint(new THREE.CylinderGeometry(0.076, 0.094, 0.135, 28).translate(0, 0.068, 0), 0x181412), paint(new THREE.TorusGeometry(0.095, 0.004, 5, 28).rotateX(Math.PI / 2), 0x181412)]), plain);
      } else hat.add(new THREE.Mesh(join([disc(0.088, 0.2, -0.045, 0, 30), new THREE.SphereGeometry(0.094, 20, 9, 0, TAU, 0, Math.PI / 2).scale(1, 0.95, 1)]), new THREE.MeshLambertMaterial({ color: 0xc8ac74, ...P('thatch', 2, 2), side: THREE.DoubleSide })));
      // 갓끈
      add(head, join([-1, 1].map(s => tube([V(s * 0.086, 0.07, 0), V(s * 0.078, -0.06, -0.03), V(s * 0.03, -0.135, -0.055), V(0, -0.15, -0.062), V(s * 0.012, -0.2, -0.085), V(s * 0.014, -0.29, -0.115)], 0.0036, 0x15100e, 16, 4))), plain);
    }
  }

  // 등불: 오른손에 쥔 대와 그 끝에 매단 청사초롱
  const lantern = new THREE.Group(); arms[1].hand.add(lantern);
  lantern.add(new THREE.Mesh(tube([V(0, 0, 0.13), V(0, 0, -0.1), V(0, 0.012, -0.3), V(0, 0.0, -0.37)], 0.0085, 0x6a4a2c, 10, 6), plain));
  const lamp = makeLantern(14); lamp.position.set(0, -0.004, -0.36); lamp.scale.setScalar(0.92); lantern.add(lamp);
  lantern.position.set(-0.025, -0.092, 0);
  const dot = glowSprite(0xff9a48, 1.5); dot.position.set(0, -0.2, 0); lamp.add(dot);
  // 발치에 번지는 불빛
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff9444, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.scale.set(5.5, 1, 5.5); pool.position.set(0.2, 0.05, -0.45); pool.renderOrder = 1; grp.add(pool);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
  shade.position.y = 0.04; grp.add(shade);
  // 왼손에 드는 물건 자리
  const carry = new THREE.Group(); arms[0].hand.add(carry); carry.position.set(0.02, -0.12, -0.05);

  // 뼈에 붙은 조각들을 묶는다(기본 자세에서)
  grp.updateMatrixWorld(true);
  const bones = []; root.traverse(o => { if (o.isBone) bones.push(o); });
  const skel = new THREE.Skeleton(bones);
  for (const [mat, list] of parts) {
    const g = mergeGeometries(list.map(([geo, bone]) => {
      if (mat === plain) geo.deleteAttribute('uv');
      geo.applyMatrix4(bone.matrixWorld);
      const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), b = bones.indexOf(bone);
      for (let i = 0; i < n; i++) { si[i * 4] = b; sw[i * 4] = 1; }
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      return geo;
    }));
    const m = new THREE.SkinnedMesh(g, mat); grp.add(m); m.bind(skel, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.3); m.boundingBox = new THREE.Box3(V(-0.8, 0, -0.8), V(0.8, 2, 0.8));
  }

  grp.userData = { lantern, dot, body: chest, head, U, root, legs, arms, chest, neck, tails, lamp, pool, carry,
    ph: (h % 100) / 16, gait: 0, crouch: 0, run: 0, sway: 0, swayV: 0, breath: (h % 63) / 10, carryK: 0, reach: 0 };
  animateHuman(grp, 0, 0.016, {});
  return grp;
}

const _v = new THREE.Vector3();
/** 움직임. s: { v 속도(m/s), run, crouch, pitch 고개, carry 물건 듦, act 손 쓰는 중, jailed, air 뜬 높이, lit 등불 켜짐 } */
export function animateHuman(o, t, dt, s = {}) {
  const u = o.userData, k = (r) => 1 - Math.exp(-dt * r), v = Math.min(8, s.v || 0);
  u.gait += ((v > 0.25 ? Math.min(1, 0.45 + v / 5) : 0) - u.gait) * k(9);
  u.run += ((s.run ? 1 : 0) - u.run) * k(7); u.crouch += ((s.crouch ? 1 : 0) - u.crouch) * k(10);
  u.carryK += ((s.carry ? 1 : 0) - u.carryK) * k(7); u.reach += ((s.act ? 1 : 0) - u.reach) * k(8);
  u.ph += dt * v * (s.run ? 1.75 : 2.15);
  const g = u.gait, R = u.run, C = u.crouch, sn = Math.sin(u.ph), cs = Math.cos(u.ph), br = Math.sin(t * 1.5 + u.breath), jail = s.jailed ? 1 : 0, air = s.air > 0.05 ? 1 : 0;
  const amp = (0.52 + R * 0.38) * g * (1 - C * 0.35);
  u.root.position.y = -0.27 * C - 0.5 * jail + Math.abs(cs) * 0.035 * g * (1 + R) - 0.02 * g + br * 0.002; u.root.position.z = 0;
  u.root.rotation.set(-(0.05 * g + 0.17 * R + 0.0 * C), sn * 0.05 * g, sn * 0.022 * g);
  u.legs.forEach((L, i) => {
    const q = i ? 1 : -1, w = sn * q, lift = Math.max(0, cs * -q);
    const fold = 0.95 * C + 1.5 * jail + 0.7 * air;
    L.hip.rotation.x = -w * amp + fold * (jail ? 1 : 0.82) + R * 0.1 * g; L.knee.rotation.x = -(0.1 * g + lift * (0.75 + R * 0.75) * g + fold * (jail ? 1.45 : 1.55));
    L.hip.rotation.z = q * (0.02 + 0.07 * C + 0.1 * jail);
    if (u.tails) { const T = u.tails[i]; T.rotation.x += ((-w * amp * 0.62 + fold * 0.55 + R * g * -0.22) - T.rotation.x) * k(12); T.rotation.z = q * (0.015 + 0.05 * g + 0.06 * C); T.scale.y = 1 - 0.3 * C - 0.35 * jail; }
  });
  u.chest.rotation.set(-(0.03 + 0.34 * C + 0.28 * jail), -sn * 0.09 * g, 0); u.chest.scale.set(1 + br * 0.006, 1, 1 + br * 0.012);
  u.neck.rotation.x = 0.03 + 0.26 * C + 0.1 * g * R + 0.1 * jail + Math.max(-0.6, Math.min(0.6, s.pitch || 0)) * 0.7; u.neck.rotation.y = Math.sin(t * 0.37 + u.breath) * 0.12 * (1 - g);
  // 오른팔: 등불을 앞으로 내민다. 왼팔: 흔들거나, 물건을 안거나, 손을 뻗는다
  const [la, ra] = u.arms, lt = s.lit === false ? 0 : 1;
  ra.sh.rotation.set(0.5 * lt + sn * (0.06 + 0.5 * (1 - lt)) * g - 0.12 * C + br * 0.012, 0, 0.13); ra.el.rotation.set(1.0 * lt + 0.35 * R * g + 0.15 * (1 - lt), 0, -0.06);
  const sw = -sn * (0.5 + R * 0.45) * g, K = u.carryK, A = u.reach;
  la.sh.rotation.set((sw * (1 - K) + 0.55 * K) * (1 - A) + 1.05 * A + 0.35 * C * (1 - A), 0, -0.12 + 0.12 * K); la.el.rotation.set((0.28 + (0.95 * R + 0.15) * g) * (1 - K) * (1 - A) + 1.15 * K + (0.45 + 0.12 * Math.sin(t * 7)) * A, 0, 0.06 + 0.25 * K);
  // 초롱은 늘 아래로 늘어지고, 걸음에 따라 흔들린다
  u.swayV += (-(u.sway) * 38 - u.swayV * 2.4 + sn * v * 2.2) * Math.min(dt, 0.05); u.sway = Math.max(-0.6, Math.min(0.6, u.sway + u.swayV * Math.min(dt, 0.05)));
  // 대가 앞을 향하도록 손목을 맞춘다
  const down = u.root.rotation.x + u.chest.rotation.x + ra.sh.rotation.x + ra.el.rotation.x;
  ra.hand.rotation.x = -down + 0.18; ra.hand.rotation.z = -0.07;
  u.lamp.rotation.set(-0.18 + u.sway, 0, sn * 0.1 * g);
  u.carry.rotation.x = -(u.root.rotation.x + u.chest.rotation.x + la.sh.rotation.x + la.el.rotation.x);
  const on = lt && u.lantern.visible;
  if (o.parent) { u.lamp.updateWorldMatrix(true, false); _v.set(0, -0.2, 0).applyMatrix4(u.lamp.matrixWorld); u.U.value.set(_v.x, _v.y, _v.z, on ? 0.5 * (0.95 + 0.05 * Math.sin(t * 5 + u.breath)) : 0); }
  u.pool.visible = !!on;
}
