#!/usr/bin/env python3
"""그믐골 지도 내보내기.

게임 서버를 켠 상태에서 실행한다:
    PORT=3000 node server.js &
    python3 tools/export_map.py [--url http://localhost:3000] [--seed 1] [--out docs/map]

만드는 파일:
    geumeumgol_map.json  모든 배치와 크기(게임 좌표 + 블렌더 좌표)
    geumeumgol_map.svg   1m 격자 측량 지도(확대해도 깨지지 않음)
    geumeumgol_map.png   같은 지도의 그림(1m = 25px)
    geumeumgol_village.glb  지금 게임 마을의 3D 참고 모형(블렌더 File > Import > glTF)
"""
import argparse, base64, json, os, sys, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--url', default='http://localhost:3000')
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'docs', 'map'))
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
code = open(os.path.join(os.path.dirname(__file__), 'map-export.browser.js'), encoding='utf-8').read()

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page()
    pg.on('pageerror', lambda e: print('[page error]', e, file=sys.stderr))
    pg.goto(a.url + '/?test=1&nobg=1')
    pg.wait_for_function('document.readyState === "complete"')
    time.sleep(1)
    res = pg.evaluate('async (seed) => { ' + code + '\n return await exportMap(seed); }', a.seed)
    data = json.loads(res['json'])
    with open(os.path.join(a.out, 'geumeumgol_map.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    with open(os.path.join(a.out, 'geumeumgol_map.svg'), 'w', encoding='utf-8') as f:
        f.write(res['svg'])
    with open(os.path.join(a.out, 'geumeumgol_village.glb'), 'wb') as f:
        f.write(base64.b64decode(res['glb']))
    # PNG: SVG를 그대로 띄워 찍는다
    w = int(res['svg'].split('width="')[1].split('"')[0]); h = int(res['svg'].split('height="')[1].split('"')[0])
    pg2 = b.new_page(viewport={'width': w, 'height': h})
    pg2.set_content('<html><body style="margin:0">' + res['svg'] + '</body></html>')
    time.sleep(1)
    pg2.screenshot(path=os.path.join(a.out, 'geumeumgol_map.png'), full_page=False, timeout=120000)
    b.close()
for n in ['geumeumgol_map.json', 'geumeumgol_map.svg', 'geumeumgol_map.png', 'geumeumgol_village.glb']:
    print(n, os.path.getsize(os.path.join(a.out, n)) // 1024, 'KB')
