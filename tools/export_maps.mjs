// 그믐골 지도 내보내기(Node + playwright-core). 크기마다 docs/map/의 지도 자료를 만든다.
// Godot 설치판은 서버(/api/godot)에서 이 JSON들을 받아 맵을 세운다(server/godot.js).
//   PORT=3000 node server.js &
//   node tools/export_maps.mjs [--url http://localhost:3000] [--seed 1] [--chrome /usr/bin/google-chrome]
// 만드는 파일:
//   120m: geumeumgol_map.json, geumeumgol_map.svg, geumeumgol_village.glb(예전 이름 그대로)
//   그 밖: sizes/geumeumgol_map_<크기>.json, sizes/geumeumgol_map_<크기>.svg
// playwright-core가 없으면: npm i --no-save playwright-core
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:3000'), seed = Number(arg('seed', 1));
const chrome = arg('chrome', process.env.CHROME || '/usr/bin/google-chrome');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'docs', 'map');
fs.mkdirSync(path.join(out, 'sizes'), { recursive: true });
const { chromium } = await import('playwright-core');
const code = fs.readFileSync(path.join(here, 'map-export.browser.js'), 'utf8');
const { MAP_SIZES } = await import('../server/map.js');

const b = await chromium.launch({ executablePath: chrome, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (const size of MAP_SIZES) {
  const pg = await b.newPage();
  pg.on('pageerror', e => console.error('[page error]', e.message));
  await pg.goto(url + '/?test=1&nobg=1');
  await pg.waitForFunction('document.readyState === "complete"');
  await pg.waitForTimeout(800);
  const res = await pg.evaluate(new Function('a', code + '\n return exportMap(a.seed, a.size);'), { seed, size });
  const data = JSON.parse(res.json);
  const base = size === 120 ? path.join(out, 'geumeumgol_map') : path.join(out, 'sizes', 'geumeumgol_map_' + size);
  fs.writeFileSync(base + '.json', JSON.stringify(data, null, 1));
  fs.writeFileSync(base + '.svg', res.svg);
  if (size === 120) fs.writeFileSync(path.join(out, 'geumeumgol_village.glb'), Buffer.from(res.glb, 'base64'));
  console.log(size, 'm:', Math.round(fs.statSync(base + '.json').size / 1024), 'KB json');
  await pg.close();
}
await b.close();
