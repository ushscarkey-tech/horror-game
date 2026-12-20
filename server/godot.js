// Godot 설치판이 시작할 때 받아 가는 데이터(/api/godot).
// - rules: server/config.js 값(함수는 빠짐) + 금줄 자리. Godot는 이름이 같은 값만 덮어쓴다.
// - godot: Godot판에만 있는 값(혼자 연습 판 길이 등).
// - map: docs/map/geumeumgol_map.json을 Godot 형식으로 줄인 것(semantic 그대로, instanced는 이름별 {p, r, s, c}). 120m 맵.
// - maps: 다른 맵 크기({"170": map, ...}, docs/map/sizes/geumeumgol_map_<크기>.json). 판이 시작될 때 서버가 알려 주는 크기를 쓴다.
// - update: public/godot/manifest.json. 새 게임 데이터(PCK)가 있으면 Godot가 그것만 받아서 얹는다.
// 서버를 다시 띄우면(배포하면) 다시 읽는다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.js';
import * as M from './map.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// 서버 버전: 판 규칙·맵·웹 화면 파일 내용으로 만든 짧은 값. 배포하면 바뀐다.
export const SERVER_VER = (() => {
  const h = crypto.createHash('sha1');
  for (const dir of ['server', 'public']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).sort()) if (/\.(js|html)$/.test(f)) h.update(f).update(fs.readFileSync(path.join(ROOT, dir, f)));
  }
  h.update(fs.readFileSync(path.join(ROOT, 'server.js')));
  return h.digest('hex').slice(0, 10);
})();
/** 지금 배포된 Godot 게임 데이터 빌드(public/godot/manifest.json) */
export function godotLatestBuild() {
  try { return Number(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/godot/manifest.json'), 'utf8')).build) || 0; } catch { return 0; }
}

/** Godot판에만 있는 규칙 값. 바꾸면 다음 실행부터 Godot에 적용된다. */
export const GODOT_RULES = {
  ROUND_SECONDS_SOLO: 300,
};

const r3 = v => v.map(x => Math.round(x * 1000) / 1000);

export function godotMap(src) {
  const instanced = {};
  for (const it of src.instanced || []) {
    const list = (it.instances || []).filter(i => i.location && i.rotation_euler && i.scale);
    if (!list.length) continue;
    instanced[it.name] = list.map(i => {
      const o = { p: r3(i.location), r: r3(i.rotation_euler), s: r3(i.scale) };
      if (i.color) o.c = i.color;
      return o;
    });
  }
  // 돌무더기 자리는 맵 자료(docs/map)를 다시 만들지 않아도 되게 여기서 넣는다(혼자하기용. 같이 하기는 서버가 start로 알려 준다)
  const semantic = { ...src.semantic };
  if (!semantic.stone_piles) {
    const mp = M.getMap(M.normMapSize(Number(semantic.map_size) || M.BASE_SIZE));
    semantic.stone_piles = mp.STONE_PILES.map(q => ({ id: q.id, x: q.x, y: q.y }));
  }
  return { semantic, instanced };
}

export function godotRules() {
  // JSON으로 바꾸면 함수는 빠지고 Infinity는 null이 된다(Godot는 null을 건너뛴다).
  const rules = JSON.parse(JSON.stringify(CONFIG));
  rules.GEUMJUL = M.GEUMJUL.map(g => [g.x, g.y]);
  return rules;
}

function readJson(rel) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch { return null; }
}

let cached = null, cachedGz = null;
/** gzip으로 줄인 응답 본문(맵이 여러 개라 크다). Godot HTTPRequest는 gzip을 알아서 푼다. */
export function godotPayloadGz() {
  if (!cachedGz) cachedGz = zlib.gzipSync(godotPayload(), { level: 9 });
  return cachedGz;
}
/** 응답 본문(JSON 문자열). 처음 한 번 만들고 계속 쓴다. */
export function godotPayload() {
  if (cached) return cached;
  const mapSrc = readJson('docs/map/geumeumgol_map.json');
  let map = null;
  try { map = mapSrc ? godotMap(mapSrc) : null; } catch (e) { console.error('godot map', e); }
  const maps = {};
  for (const size of M.MAP_SIZES) {
    if (size === M.BASE_SIZE) continue;
    const src = readJson(`docs/map/sizes/geumeumgol_map_${size}.json`);
    try { if (src) maps[size] = godotMap(src); } catch (e) { console.error('godot map', size, e); }
  }
  const body = {
    v: 1,
    ver: SERVER_VER,
    rules: godotRules(),
    godot: GODOT_RULES,
    map,
    maps,
    update: readJson('public/godot/manifest.json'),
  };
  cached = JSON.stringify(body);
  return cached;
}
