// 잎: 덤불, 소나무 가지, 당산나무 잎덩이.
// 1) 덩어리 재질: 각진 면 대신 둥글게 빛을 받고, 잎 무늬(월드 좌표 잡음)로 얼룩지고, 바람에 살짝 흔들린다.
// 2) 잎 카드(높음 품질): 덩어리 겉에 잎 뭉치 그림을 붙여 윤곽이 들쭉날쭉한 진짜 덤불처럼 보이게 한다.
// 둘 다 한 번의 그리기 호출(instancing)이라 빠르다. 충돌과 숨는 자리는 그대로(모양만 바뀜).
import * as THREE from 'three';
import * as M from '/shared/map.js';
import { card } from './photo.js';
import { ROCKS } from './rocks.js';
import { getQuality } from './post.js';

export const windTime = { value: 0 };

const NOISE = `
  float lfH( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float lfN( vec3 x ) {
    vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( lfH( i ), lfH( i + vec3( 1, 0, 0 ) ), f.x ), mix( lfH( i + vec3( 0, 1, 0 ) ), lfH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( lfH( i + vec3( 0, 0, 1 ) ), lfH( i + vec3( 1, 0, 1 ) ), f.x ), mix( lfH( i + vec3( 0, 1, 1 ) ), lfH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
  }`;

// 바람: 위쪽일수록, 위치마다 위상이 다르게 천천히
const WIND = `
  vec4 lfW = modelMatrix * vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    lfW = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
  #endif
  vLeafP = lfW.xyz;
  float lfPh = lfW.x * 0.21 + lfW.z * 0.17;
  float lfAmp = clamp( lfW.y * 0.025, 0.0, 0.06 );
  transformed.x += sin( uWind * 0.9 + lfPh ) * lfAmp * 0.6;
  transformed.z += cos( uWind * 0.7 + lfPh * 1.3 ) * lfAmp * 0.45;`;

const cache = new Map();
// 덩어리 재질. soft: 법선을 공 모양 쪽으로 기울여 각진 면을 없앤다(0~1)
export function lumpMaterial(color = 0xffffff, { soft = 0.8, scale = 5.0 } = {}) {
  const key = color + '|' + soft + '|' + scale;
  if (cache.has(key)) return cache.get(key);
  const mat = new THREE.MeshLambertMaterial({ color });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'uniform float uWind;\nvarying vec3 vLeafP;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = normalize( mix( objectNormal, normalize( position ), ${soft.toFixed(2)} ) );`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
    sh.fragmentShader = 'varying vec3 vLeafP;\n' + NOISE + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 q = vLeafP * ${scale.toFixed(2)};
          float n1 = lfN( q ), n2 = lfN( q * 2.7 + 3.1 ), n3 = lfN( vLeafP * 0.7 );
          // 잎 사이 그늘(어두운 틈)과 햇잎(밝은 끝)
          float leaf = smoothstep( 0.25, 0.75, n1 * 0.6 + n2 * 0.4 );
          diffuseColor.rgb *= mix( 0.3, 1.15, leaf ) * mix( 0.85, 1.12, n3 );
          // 아래쪽은 더 어둡게(속으로 갈수록 빛이 덜 든다)
          diffuseColor.rgb *= mix( 0.6, 1.0, smoothstep( -0.4, 0.6, normalize( vNormal ).y * 0.5 + 0.5 ) );
        }`);
  };
  mat.customProgramCacheKey = () => 'lump' + soft + scale;
  cache.set(key, mat);
  return mat;
}

const cardMats = {};
function cardMaterial(pine) {
  const k = pine ? 'p' : 'l';
  if (cardMats[k]) return cardMats[k];
  const mat = new THREE.MeshLambertMaterial({ map: card(pine ? 'pinecard' : 'leafcard'), alphaTest: 0.4, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'uniform float uWind;\nvarying vec3 vLeafP;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND.replace('0.06 )', '0.09 )'));
    // 뒷면도 바깥쪽 법선을 그대로 써서 잎덩이가 둥글게 빛을 받게 한다
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  mat.customProgramCacheKey = () => 'leafcard' + k;
  cardMats[k] = mat;
  return mat;
}

// ---------------------------------------------------------------- 칸 나누기
// 같은 모양을 칸(cell m)마다 따로 묶어 화면 밖 칸은 그리지 않게 한다. far를 주면 그보다 먼 칸도 끈다(update에서)
export function chunked(geo, mat, items, matrixOf, { cell = 40, far = 0, color, mix = false } = {}) {
  const buckets = new Map();
  for (const it of items) { const k = Math.floor(it.x / cell) + ',' + Math.floor(it.z / cell); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(it); }
  const grp = new THREE.Group(), m = new THREE.Matrix4(), c = new THREE.Color();
  const mr = M.mulberry32(items.length + 3);
  for (const list of buckets.values()) {
    // 멀리서는 앞쪽 일부만 그리므로 고르게 섞어 둔다
    if (mix) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(mr() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    let x = 0, z = 0;
    list.forEach((it, i) => { matrixOf(it, m); im.setMatrixAt(i, m); if (color) { color(it, c); im.setColorAt(i, c); } x += it.x; z += it.z; });
    im.userData.at = [x / list.length, z / list.length];
    im.computeBoundingSphere();
    grp.add(im);
  }
  grp.userData.far = far; grp.userData.cell = cell;
  return grp;
}
export function cullFar(grp, cam) {
  const f = grp.userData.far; if (!f) return;
  for (const im of grp.children) im.visible = Math.hypot(im.userData.at[0] - cam.x, im.userData.at[1] - cam.z) < f + grp.userData.cell * 0.5;
}

const Z = new THREE.Vector3(0, 0, 1);
// 덩어리들(타원체: 중심 x,y,z, 반지름 sx,sy,sz, 색) 겉에 잎 카드를 흩뿌린다
export function leafCards(lumps, { perArea = 2.2, size = 0.55, seed = 1, max = 110, cell = 26, round = false } = {}) {
  const r = M.mulberry32(seed), items = [];
  for (const L of lumps) {
    const area = 4 * Math.PI * (L.sx * L.sy + L.sx * L.sz + L.sy * L.sz) / 3;
    const n = Math.min(max, Math.max(6, Math.round(area * perArea)));
    for (let i = 0; i < n; i++) {
      const u = r() * Math.PI * 2, v = Math.acos(1 - r() * (round ? 2 : 1.6)); // 위쪽 위주(아래는 어차피 안 보인다)
      const nx = Math.sin(v) * Math.cos(u), ny = Math.cos(v), nz = Math.sin(v) * Math.sin(u), out = 0.9 + r() * 0.2;
      items.push({ x: L.x + nx * L.sx * out, y: L.y + ny * L.sy * out, z: L.z + nz * L.sz * out, nx, ny, nz,
        s: size * (0.75 + r() * 0.6), spin: r() * 6.283, t: r(), low: ny });
    }
  }
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const g = chunked(new THREE.PlaneGeometry(1, 1), cardMaterial(false), items, (it, m) => {
    n.set(it.nx + (it.t - 0.5) * 0.7, it.ny + 0.25, it.nz).normalize();
    q.setFromUnitVectors(Z, n).multiply(q2.setFromAxisAngle(Z, it.spin));
    m.compose(p.set(it.x, it.y, it.z), q, s.setScalar(it.s));
  }, { cell, mix: true, color: (it, c) => { const k = (0.42 + it.t * 0.4) * (0.7 + 0.3 * Math.max(0, it.low)); c.setRGB(k * (0.8 + it.t * 0.2), k, k * 0.9); } });
  g.children.forEach(o => { o.userData.castLeaf = true; });
  return g;
}
// 솔가지: 잎덩이 가운데에서 사방으로 뻗어 끝이 조금 처진 가지(카드 아래 가운데가 가지 밑동)
export function pineSprays(clumps, { per = 12, seed = 1 } = {}) {
  const r = M.mulberry32(seed), items = [];
  for (const L of clumps) for (let i = 0; i < per; i++) {
    const a = (i + r() * 0.7) / per * 6.283 * 2, up = i < per / 2 ? 0.05 - r() * 0.3 : 0.25 + r() * 0.75;
    items.push({ x: L.x + Math.cos(a) * L.s * 0.22, y: L.y + (r() - 0.4) * L.s * 0.35, z: L.z + Math.sin(a) * L.s * 0.22, a, up, roll: (r() - 0.5) * 1.3, s: L.s * (0.9 + r() * 0.4), t: r() });
  }
  const geo = new THREE.PlaneGeometry(1, 1.05, 1, 2).translate(0, 0.42, 0);
  { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.16 * Math.pow(Math.max(0, p.getY(i)), 2)); geo.computeVertexNormals(); }
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), R = new THREE.Matrix4(), S = new THREE.Vector3();
  const g = chunked(geo, cardMaterial(true), items, (it, m) => {
    Y.set(Math.cos(it.a) * Math.cos(it.up), Math.sin(it.up), Math.sin(it.a) * Math.cos(it.up));
    X.set(-Math.sin(it.a), 0, Math.cos(it.a)).applyAxisAngle(Y, it.roll);
    N.crossVectors(X, Y); if (N.y < 0) { X.negate(); N.negate(); }
    R.makeBasis(X, Y, N);
    m.copy(R).scale(S.setScalar(it.s)).setPosition(it.x, it.y, it.z);
  }, { mix: true, color: (it, c) => { const k = 0.62 + it.t * 0.5; c.setRGB(k * 0.88, k, k * 0.92); } });
  g.children.forEach(o => { o.userData.castLeaf = true; });
  return g;
}

// ---------------------------------------------------------------- 풀
let grassMat = null;
export function grassField(items, { far = 60 } = {}) {
  if (!grassMat) {
    grassMat = new THREE.MeshLambertMaterial({ map: card('grass'), alphaTest: 0.32, side: THREE.DoubleSide });
    grassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = windTime;
      sh.vertexShader = 'uniform float uWind;\nvarying float vGh;\n' + sh.vertexShader
        // 풀은 땅과 같은 쪽으로 빛을 받아야 땅에 잘 섞인다
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_INSTANCING\nvMapUv.x = ( vMapUv.x + floor( fract( instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.7 ) * 4.0 ) ) * 0.25;\n#endif')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGh = uv.y;
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
          float gust = 0.6 + 0.4 * sin( uWind * 0.31 + ph * 0.4 );
          transformed.x += sin( uWind * 1.3 + ph ) * 0.09 * uv.y * uv.y * gust;
          transformed.z += cos( uWind * 0.9 + ph * 1.7 ) * 0.06 * uv.y * uv.y * gust;`);
      sh.fragmentShader = 'varying float vGh;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix( 0.35, 1.0, smoothstep( 0.0, 0.55, vGh ) );')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
    };
  }
  const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const g = a.clone().rotateY(k * Math.PI / 3 + 0.2), o = pos.length / 3;
    pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array);
    for (const i of g.index.array) idx.push(i + o);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  return chunked(geo, grassMat, items, (it, m) => {
    m.compose(p.set(it.x, -0.03, it.z), q.setFromEuler(e.set((it.r - 0.5) * 0.2, it.r * 40, 0)), s.set(it.s * 0.9, it.s * (0.75 + it.r * 0.6), it.s * 0.9));
  }, { cell: 20, far, color: (it, c) => { const k = 0.5 + it.r * 0.45; c.setRGB(k * (0.92 + it.d * 0.4), k, k * (0.85 - it.d * 0.2)); } });
}

// ---------------------------------------------------------------- 바위(사진으로 뜬 모양)
const b64 = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
let rockGeos = null;
export function rocks() {
  return rockGeos || (rockGeos = ROCKS.map(o => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(b64(o.p, Int16Array), v => v / 32767), 3));
    const n = Float32Array.from(b64(o.n, Int16Array), v => v / 32767);
    // 모양을 반지름 1로 폈으므로 법선도 맞춘다
    for (let i = 0; i < n.length; i += 3) { const x = n[i] * o.h[0], y = n[i + 1] * o.h[1], z = n[i + 2] * o.h[2], l = Math.hypot(x, y, z) || 1; n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l; }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(b64(o.u, Uint16Array), (v, i) => (i % 2 ? 1 - v / 65535 : v / 65535)), 2));
    g.setIndex(new THREE.BufferAttribute(b64(o.i, Uint16Array), 1));
    // 작은 돌은 면을 줄인 것을 쓴다(점은 같이 쓴다)
    const s = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) s.setAttribute(k, g.attributes[k]);
    s.setIndex(new THREE.BufferAttribute(b64(o.j, Uint16Array), 1));
    g.userData.small = s;
    return g;
  }));
}
// 바위 뿌리기: items { x, y(높이), z, sx, sy, sz, ry, k(0~1, 모양 고르기) }
export function rockField(items, mat) {
  const geos = rocks(), grp = new THREE.Group(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const big = (it) => getQuality() === 'high' && Math.max(it.sx, it.sy, it.sz) > 0.7;
  geos.forEach((full, gi) => [full, full.userData.small].forEach((geo, small) => {
    const list = items.filter(it => Math.floor(it.k * 5.999) === gi && big(it) === !small);
    if (list.length) grp.add(...chunked(geo, mat, list, (it, m) => m.compose(p.set(it.x, it.y, it.z), q.setFromEuler(e.set(it.rx || 0, it.ry || 0, it.rz || 0)), s.set(it.sx, it.sy, it.sz)),
      { cell: 60, color: (it, c) => { const v = 0.75 + ((it.k * 37) % 1) * 0.35; c.setRGB(v, v, v); } }).children);
  }));
  return grp;
}
