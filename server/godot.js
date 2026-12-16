// Godot 설치판이 시작할 때 받아 가는 데이터(/api/godot).
// - rules: server/config.js 값(함수는 빠짐) + 금줄 자리. Godot는 이름이 같은 값만 덮어쓴다.
// - godot: Godot판에만 있는 값(혼자 연습 판 길이 등).
// - map: docs/map/geumeumgol_map.json을 Godot 형식으로 줄인 것(semantic 그대로, instanced는 이름별 {p, r, s, c}).
// - update: public/godot/manifest.json. 새 게임 데이터(PCK)가 있으면 Godot가 그것만 받아서 얹는다.
// 서버를 다시 띄우면(배포하면) 다시 읽는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.js';
import * as M from './map.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  return { semantic: src.semantic, instanced };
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

let cached = null;
/** 응답 본문(JSON 문자열). 처음 한 번 만들고 계속 쓴다. */
export function godotPayload() {
  if (cached) return cached;
  const mapSrc = readJson('docs/map/geumeumgol_map.json');
  let map = null;
  try { map = mapSrc ? godotMap(mapSrc) : null; } catch (e) { console.error('godot map', e); }
  const body = {
    v: 1,
    rules: godotRules(),
    godot: GODOT_RULES,
    map,
    update: readJson('public/godot/manifest.json'),
  };
  cached = JSON.stringify(body);
  return cached;
}
