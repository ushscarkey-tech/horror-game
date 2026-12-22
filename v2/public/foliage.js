// 잎: 덤불, 소나무 가지, 당산나무 잎덩이.
// 1) 덩어리 재질: 각진 면 대신 둥글게 빛을 받고, 잎 무늬(월드 좌표 잡음)로 얼룩지고, 바람에 살짝 흔들린다.
// 2) 잎 카드(높음 품질): 덩어리 겉에 잎 뭉치 그림을 붙여 윤곽이 들쭉날쭉한 진짜 덤불처럼 보이게 한다.
// 둘 다 한 번의 그리기 호출(instancing)이라 빠르다. 충돌과 숨는 자리는 그대로(모양만 바뀜).
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';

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

// 잎 뭉치 그림(투명 배경). pine: 바늘잎
const texCache = {};
export function leafTexture(pine = false) {
  const k = pine ? 'pine' : 'leaf';
  if (texCache[k]) return texCache[k];
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = M.mulberry32(pine ? 91 : 57);
  if (pine) {
    // 가운데 가지에서 바늘잎이 사방으로
    for (let b = 0; b < 7; b++) {
      const a0 = r() * Math.PI * 2, len = 30 + r() * 26;
      const bx = S / 2 + Math.cos(a0) * len, by = S / 2 + Math.sin(a0) * len;
      for (let i = 0; i < 46; i++) {
        const t = r(), x = S / 2 + (bx - S / 2) * t, y = S / 2 + (by - S / 2) * t;
        const a = a0 + (r() - 0.5) * 2.2, l = 7 + r() * 9;
        const v = 70 + r() * 90;
        g.strokeStyle = `rgb(${v * 0.55 | 0},${v | 0},${v * 0.6 | 0})`;
        g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
  } else {
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * S * 0.4;
      const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
      const v = 80 + r() * 110;
      g.fillStyle = `rgb(${v * 0.62 | 0},${v | 0},${v * 0.5 | 0})`;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI * 2);
      g.beginPath(); g.ellipse(0, 0, 4 + r() * 4, 9 + r() * 6, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache[k] = t;
  return t;
}

const cardMats = {};
function cardMaterial(pine) {
  const k = pine ? 'p' : 'l';
  if (cardMats[k]) return cardMats[k];
  const mat = new THREE.MeshLambertMaterial({ map: leafTexture(pine), alphaTest: 0.45, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'uniform float uWind;\nvarying vec3 vLeafP;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND.replace('0.06 )', '0.09 )'));
  };
  mat.customProgramCacheKey = () => 'leafcard' + k;
  cardMats[k] = mat;
  return mat;
}

// 덩어리들(타원체: 중심 x,y,z, 반지름 sx,sy,sz, 색) 겉에 잎 카드를 흩뿌린다
export function leafCards(lumps, { perArea = 2.2, size = 0.55, pine = false, seed = 1, maxCards = 9000 } = {}) {
  const r = M.mulberry32(seed);
  const items = [];
  for (const L of lumps) {
    const area = 4 * Math.PI * Math.pow((L.sx * L.sy + L.sx * L.sz + L.sy * L.sz) / 3, 1);
    const n = Math.min(110, Math.max(6, Math.round(area * perArea)));
    for (let i = 0; i < n; i++) {
      // 위쪽 반구 위주(아래는 어차피 안 보인다)
      const u = r() * Math.PI * 2, v = Math.acos(1 - r() * 1.6);
      const nx = Math.sin(v) * Math.cos(u), ny = Math.cos(v), nz = Math.sin(v) * Math.sin(u);
      const out = 0.92 + r() * 0.18;
      items.push({
        x: L.x + nx * L.sx * out, y: L.y + ny * L.sy * out, z: L.z + nz * L.sz * out,
        nx, ny, nz, s: size * (0.7 + r() * 0.6) * Math.cbrt(L.sx * L.sy * L.sz) ** 0.5, spin: r() * Math.PI * 2,
        c: L.c, tint: r(),
      });
    }
  }
  if (items.length > maxCards) items.length = maxCards;
  const geo = new THREE.PlaneGeometry(1, 1);
  const im = new THREE.InstancedMesh(geo, cardMaterial(pine), items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1), nrm = new THREE.Vector3(), col = new THREE.Color();
  items.forEach((it, i) => {
    // 카드 면이 바깥을 보게(조금 비틀어서), 그 축으로 돌린다
    nrm.set(it.nx + (it.tint - 0.5) * 0.6, it.ny + 0.3, it.nz).normalize();
    q.setFromUnitVectors(zAxis, nrm);
    q2.setFromAxisAngle(zAxis, it.spin);
    q.multiply(q2);
    p.set(it.x, it.y, it.z); s.set(it.s, it.s, it.s);
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
    if (it.c) col.copy(it.c).multiplyScalar(1.7 + it.tint * 1.1); else col.setRGB(0.25, 0.4, 0.25);
    im.setColorAt(i, col);
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
}
