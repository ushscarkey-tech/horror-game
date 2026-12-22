// 땅, 물, 바위 재질: 사진 질감 몇 장을 식으로 섞는다. 충돌은 그대로 평평하다(모양만 바뀜).
import * as THREE from 'three';
import * as M from '/shared/map.js';
import { P } from './photo.js';
import { windTime } from './foliage.js';

const PAD = 18; // 땅 그림이 마을 밖으로 더 나가는 폭(m)

// 땅 그림: R 다져진 흙(길, 마당), G 낙엽 깔린 숲 바닥, B 그늘(집·담·나무 밑, 땅과 닿는 곳이 어두워 떠 보이지 않는다)
function paintMask(trees, detail) {
  const MS = M.MAP_SIZE, S = MS + PAD * 2, px = detail;
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const g = cv.getContext('2d'), k = px / S;
  g.fillStyle = '#000'; g.fillRect(0, 0, px, px);
  g.setTransform(k, 0, 0, k, PAD * k, PAD * k);
  g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
  const line = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  const blob = (x, y, r, c, a = 1) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(0.5, `rgba(${c},${a * 0.55})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // 상자 둘레 번짐: 조금씩 큰 네모를 겹친다
  const soft = (x0, y0, x1, y1, w, c, a) => { const n = 6; for (let i = 1; i <= n; i++) { const m = w * i / n; g.fillStyle = `rgba(${c},${a / n})`; g.fillRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m); } };
  const R = '255,0,0', G = '0,255,0', B = '0,0,255';
  // 길
  for (const p of M.PATHS) for (const [w, a] of [[1.7, 0.4], [1.15, 0.3], [0.85, 0.3], [0.6, 0.2]]) { line(p); g.strokeStyle = `rgba(${R},${a})`; g.lineWidth = M.PATH_WIDTH * w; g.stroke(); }
  // 마당들
  const Y = M.YARD; soft(Y.x0 + 2, Y.y0 + 2, Y.x1 - 2, Y.y1 - 2, 3, R, 0.8);
  for (const b of M.BUILDINGS) { soft(b.x, b.y, b.x + b.w, b.y + b.h + 3, 2.2, R, 0.75); soft(b.x + 0.2, b.y + 0.2, b.x + b.w - 0.2, b.y + b.h + (b.maru ? 1.2 : -0.2), 1.1, B, 0.95); }
  for (const c of M.CAVES) { blob(c.x, c.y, 13, R, 0.75); blob(c.x, c.y, 8.6, B, 1); }
  blob(M.SHRINE.x, M.SHRINE.y, 9, R, 0.9); blob(M.SHRINE.x, M.SHRINE.y, 5, B, 1);
  blob(M.WELL.x, M.WELL.y, 5, R, 0.7); blob(M.WELL.x, M.WELL.y, 2.3, B, 1);
  // 숲
  line(M.FOREST_POLY); g.closePath(); g.fillStyle = `rgba(${G},.75)`; g.fill();
  g.strokeStyle = `rgba(${G},.12)`; for (const w of [1, 2.5, 4]) { g.lineWidth = w * 2; g.stroke(); }
  for (const t of trees) { blob(t.x, t.y, 3.6 * t.s, G, 0.8); blob(t.x, t.y, 1.5 * t.s, B, 0.9); }
  blob(M.DANGSAN.x, M.DANGSAN.y, 8, G, 0.7); blob(M.DANGSAN.x, M.DANGSAN.y, 3.4, B, 1);
  for (const [x, y, , sp] of M.BUSHES) blob(x, y, sp * 1.05, B, 1);
  for (const [x, y] of M.HAYSTACKS) blob(x, y, 2.1, B, 1);
  for (const [x, y] of M.JANGDOK) blob(x, y, 2.6, B, 0.9);
  for (const [x, y] of M.JANGSEUNG) blob(x, y, 1.1, B, 0.9);
  for (const [x, y] of M.LAMPS) blob(x, y, 0.6, B, 0.7);
  for (const w of M.WALLS) for (const a of [1.2, 2, 2.8]) { line(w.pts); g.strokeStyle = `rgba(${B},.32)`; g.lineWidth = M.WALL_SPEC[w.kind].t * a; g.stroke(); }
  // 개울가 젖은 흙
  for (const a of [1.15, 1.35, 1.6]) { line(M.STREAM.points); g.strokeStyle = `rgba(${B},.22)`; g.lineWidth = M.STREAM.width * a; g.stroke(); }
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.anisotropy = 4; tex.colorSpace = THREE.NoColorSpace;
  return { tex, S };
}

export function makeGround(outSize, trees, high) {
  const { tex, S } = paintMask(trees, high && M.MAP_SIZE > 130 ? 2048 : 1024);
  const soil = P('soil', 0.22, 0.22, 1.4);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, ...soil });
  const U = { uMask: { value: tex }, uPath: { value: P('yard').map }, uLitter: { value: P('litter').map }, uMS: { value: S }, uPad: { value: PAD } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec2 vGr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGr = uv;');
    sh.fragmentShader = 'uniform sampler2D uMask, uPath, uLitter; uniform float uMS, uPad; varying vec2 vGr;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 gs = texture2D( map, vMapUv ).rgb;
      vec3 far1 = texture2D( map, vMapUv * 0.137 + 0.31 ).rgb;          // 큰 얼룩(무늬가 반복돼 보이지 않게)
      vec3 gm = texture2D( uMask, ( vGr + uPad ) / uMS ).rgb;
      vec2 edge = abs( vGr - ( uMS * 0.5 - uPad ) ) / ( uMS * 0.5 );
      float outside = smoothstep( 0.86, 0.99, max( edge.x, edge.y ) );
      float n = gs.g * 1.3 + far1.r * 0.9 - 0.42;
      vec3 pa = texture2D( uPath, vGr * 0.31 ).rgb, pb = texture2D( uPath, vGr * 0.083 + 0.4 ).rgb;
      vec3 li = texture2D( uLitter, vGr * 0.42 ).rgb;
      float kp = smoothstep( 0.30, 0.72, gm.r + n * 0.55 ) * ( 1.0 - outside );
      float kl = smoothstep( 0.25, 0.8, max( gm.g, outside ) + n * 0.6 );
      vec3 gc = gs * vec3( 0.80, 0.88, 0.62 ) * ( 0.55 + far1.g * 1.35 );
      gc = mix( gc, li * vec3( 1.45, 1.3, 1.12 ), kl * 0.9 );
      gc = mix( gc, pa * vec3( 0.50, 0.465, 0.40 ) * ( 0.35 + pb.r * 1.2 ), kp );
      gc *= 1.0 - 0.72 * smoothstep( 0.0, 1.0, gm.b );
      diffuseColor.rgb *= gc * 1.25;`);
  };
  const geo = new THREE.PlaneGeometry(outSize, outSize, 24, 24).rotateX(-Math.PI / 2).translate(M.MAP_SIZE / 2, 0, M.MAP_SIZE / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.mask = tex;
  return mesh;
}

// 바위: 세 방향에서 사진을 비춰 이음매가 없고, 사진 밝기로 요철을 만든다
const rockMats = new Map();
export function rockMaterial(color = 0xffffff, scale = 0.35, side = THREE.FrontSide) {
  const key = color + '|' + scale + '|' + side;
  if (rockMats.has(key)) return rockMats.get(key);
  const mat = new THREE.MeshLambertMaterial({ color, map: P('rock').map, side });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vRp; varying vec3 vRn;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 rw = vec4( transformed, 1.0 ); vec3 rn = objectNormal;
      #ifdef USE_INSTANCING
        rw = instanceMatrix * rw; rn = mat3( instanceMatrix ) * rn;
      #endif
      vRp = ( modelMatrix * rw ).xyz; vRn = normalize( mat3( modelMatrix ) * rn );`);
    sh.fragmentShader = 'varying vec3 vRp; varying vec3 vRn;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 rb = pow( abs( normalize( vRn ) ), vec3( 4.0 ) ); rb /= rb.x + rb.y + rb.z;
      vec3 rq = vRp * ${scale.toFixed(3)};
      vec3 rc = texture2D( map, rq.zy ).rgb * rb.x + texture2D( map, rq.xz ).rgb * rb.y + texture2D( map, rq.xy ).rgb * rb.z;
      vec3 rc2 = texture2D( map, rq.zy * 3.3 ).rgb * rb.x + texture2D( map, rq.xz * 3.3 ).rgb * rb.y + texture2D( map, rq.xy * 3.3 ).rgb * rb.z;
      float rockH = rc.g * 0.7 + rc2.g * 0.45;
      diffuseColor.rgb *= rc * ( 0.45 + rc2.g * 0.75 ) * mix( 0.45, 1.0, smoothstep( -0.1, 0.9, vRp.y ) );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
        vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx ); float dt = dot( sx, r1 );
        vec2 dh = vec2( dFdx( rockH ), dFdy( rockH ) ) * 0.16; dh *= smoothstep( 30.0, 6.0, length( vViewPosition ) );
        normal = normalize( abs( dt ) * normal - sign( dt ) * ( dh.x * r1 + dh.y * r2 ) ); }`);
  };
  mat.customProgramCacheKey = () => 'rock' + scale;
  rockMats.set(key, mat);
  return mat;
}
// 굴 바위: 층지고 갈라진 큰 바위
export function crag(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  const r = M.mulberry32(seed), o = [r() * 50, r() * 50, r() * 50];
  const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const N = (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
    const L = (u, v, t) => u + (v - u) * t;
    return L(L(L(h3(i, j, k), h3(i + 1, j, k), a), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c);
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = N(x * 1.7 + o[0], y * 1.7 + o[1], z * 1.7 + o[2]), b = 1 - Math.abs(N(x * 3.6 + o[1], y * 5.2, z * 3.6 + o[0]) * 2 - 1), c = N(x * 11, y * 15 + o[2], z * 11);
    const k = 0.86 + a * 0.26 + (b * b) * 0.1 + (c - 0.5) * 0.035;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

// 개울: 흐르는 잔물결에 밤하늘과 등불이 비친다
export function waterMaterial() {
  const mat = new THREE.MeshPhongMaterial({ color: 0x0a141c, specular: 0x3c4650, shininess: 120, transparent: true, opacity: 0.93 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wq = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        wq = instanceMatrix * wq;
      #endif
      vWp = ( modelMatrix * wq ).xyz;`);
    sh.fragmentShader = 'uniform float uWind; varying vec3 vWp;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 wp = vWp.xz * vec2( 1.0, 0.45 ) + vec2( 0.0, - uWind * 0.55 );
      vec2 wa = vec2( 0.0 ); float wk = 1.6, wh = 0.5;
      for ( int i = 0; i < 4; i ++ ) {
        vec2 q = wp * wk + float( i ) * 7.1 + vec2( sin( uWind * 0.2 + float( i ) ), 0.0 );
        float e = 0.08, c0 = gmgNoise( q );
        wa += vec2( gmgNoise( q + vec2( e, 0.0 ) ) - c0, gmgNoise( q + vec2( 0.0, e ) ) - c0 ) / e * wh;
        wk *= 2.1; wh *= 0.55;
      }
      vec3 wn = normalize( vec3( - wa.x * 0.32, 1.0, - wa.y * 0.32 ) );
      normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );
      float fres = pow( 1.0 - max( dot( normal, normalize( vViewPosition ) ), 0.0 ), 3.0 );
      diffuseColor.rgb += mix( fogColor, vec3( dot( fogColor, vec3( 0.333 ) ) ), 0.62 ) * ( 0.10 + fres * 0.75 );`);
  };
  return mat;
}
