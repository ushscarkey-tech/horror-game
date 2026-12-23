// 사진 질감(a/ 폴더, Poly Haven CC0. a/CREDITS.md). 페이지를 열 때 미리 받기 시작한다.
// P('wall', 1, 1)은 { map, normalMap }을 돌려주므로 재질에 바로 펼쳐 넣는다. 낮음 품질은 색만 쓴다.
import * as THREE from 'three';
import { getQuality } from './post.js';

const URLS = {
  wall: 1, clay: 1, mud: 1, lime: 1, pine: 1, zelk: 1, thatch: 1, path: 1, yard: 1, soil: 1, litter: 1, rock: 1, wood: 1, plank: 1, moss: 1,
  pinecard: 0, leafcard: 0, grass: 0, fern: 0,
};
const base = new Map();   // 파일 이름 → { tex, clones, ok }
const loader = new THREE.TextureLoader();
let left = 0, done;
/** 지금까지 부른 사진이 모두 들어오면(실패 포함) 끝난다 */
export const photosReady = new Promise(r => { done = r; });
const settle = () => { if (--left === 0) done(); };

function file(name, ext, srgb) {
  const key = name + ext;
  let e = base.get(key);
  if (e) return e;
  e = { tex: null, clones: [], ok: false };
  left++;
  e.tex = loader.load(new URL('./a/' + key, import.meta.url).href, () => {
    e.ok = true;
    for (const c of e.clones) c.needsUpdate = true;
    settle();
  }, undefined, settle);
  e.tex.wrapS = e.tex.wrapT = THREE.RepeatWrapping;
  e.tex.anisotropy = 4;
  if (srgb) e.tex.colorSpace = THREE.SRGBColorSpace;
  base.set(key, e);
  return e;
}
const made = new Map();
function rep(name, ext, srgb, rx, ry) {
  const key = name + ext + rx + ',' + ry;
  if (made.has(key)) return made.get(key);
  const e = file(name, ext, srgb);
  const t = e.tex.clone();
  t.repeat.set(rx, ry);
  if (e.ok) t.needsUpdate = true;
  e.clones.push(t);
  made.set(key, t);
  return t;
}
/** 사진 질감 한 벌. rx, ry는 반복 횟수, n은 요철 세기 */
export function P(name, rx = 1, ry = rx, n = 1) {
  const out = { map: rep(name, '.jpg', true, rx, ry) };
  if (getQuality() === 'high') { out.normalMap = rep(name, '_n.jpg', false, rx, ry); if (n !== 1) out.normalScale = vec(n); }
  return out;
}
const vecs = new Map();
const vec = (n) => { if (!vecs.has(n)) vecs.set(n, new THREE.Vector2(n, n)); return vecs.get(n); };
/** 잎, 풀처럼 비치는 그림 */
export function card(name) { return rep(name, '.webp', true, 1, 1); }

const q = getQuality();
for (const [k, tiled] of Object.entries(URLS)) {
  if (!tiled) { file(k, '.webp', true); continue; }
  file(k, '.jpg', true);
  if (q === 'high') file(k, '_n.jpg', false);
}
