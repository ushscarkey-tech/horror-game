// 그믐골 지도 내보내기(브라우저에서 실행). tools/export_map.py가 게임 서버 페이지에서 이 코드를 돌린다.
// 결과: { json, svg, glb(base64) }
//  - json: 모든 장소, 건물, 담장, 길, 숨을 곳, 등불, 나무, 돌 등과 크기·높이·회전(블렌더 좌표 포함)
//  - svg : 1m 격자 위에 모든 것을 표시한 측량 지도
//  - glb : 지금 게임 마을을 그대로 옮긴 3D 참고 모형(glTF, 블렌더에서 바로 가져오기)
// 좌표: 게임 지도 (x, y)는 x 동쪽, y 남쪽(미터, 0~120). 높이는 h(위쪽).
//       블렌더(glTF 가져오기와 같은 규칙): X = x, Y = -y, Z = h. 마을은 X 0~120, Y -120~0.
async function exportMap(seed, size = 120) {
  const THREE = await import('three');
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const BGU = await import('three/addons/utils/BufferGeometryUtils.js');
  const M = await import('/shared/map.js');
  const A = await import('/assets.js');
  const { createWorld } = await import('/world.js');
  M.useMap(size); // 맵 크기(120, 170, 240, 290)
  const MS = M.MAP_SIZE;

  const r3 = (v) => Math.round(v * 1000) / 1000;
  const r2 = (v) => Math.round(v * 100) / 100;
  const B = (x, y, h = 0) => [r3(x), r3(-y), r3(h)]; // 게임 지도 → 블렌더 위치
  const TAU = Math.PI * 2;

  // ------------------------------------------------------------ 장면 만들기(게임과 같은 코드, 높음 품질)
  const scene = new THREE.Scene();
  const W = createWorld(scene, seed, { quality: 'high' });
  scene.updateMatrixWorld(true);

  // three(Y 위, Z 남쪽) → 블렌더(Z 위, Y 북쪽) 변환 행렬
  const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const Pi = P.clone().invert();
  const toBlender = (mt) => {
    const mb = P.clone().multiply(mt).multiply(Pi);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    mb.decompose(pos, q, sc);
    const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'); // 블렌더 XYZ 오일러와 같은 회전
    return { location: [r3(pos.x), r3(pos.y), r3(pos.z)], rotation_euler: [r3(e.x), r3(e.y), r3(e.z)], scale: [r3(sc.x), r3(sc.y), r3(sc.z)] };
  };
  const bboxB = (box) => { // three 상자 → 블렌더 상자(min/max/size)
    const a = new THREE.Vector3(box.min.x, box.min.y, box.min.z).applyMatrix4(P);
    const b = new THREE.Vector3(box.max.x, box.max.y, box.max.z).applyMatrix4(P);
    const mn = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z)], mx = [Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z)];
    return { min: mn.map(r3), max: mx.map(r3), size: [0, 1, 2].map(i => r3(mx[i] - mn[i])) };
  };
  const geoInfo = (g) => {
    const info = { type: g.type };
    if (g.parameters) {
      const p = {};
      for (const [k, v] of Object.entries(g.parameters)) if (typeof v === 'number' || typeof v === 'boolean') p[k] = r3(v);
      info.params = p;
      // 블렌더 기본 도형으로 만들 때의 크기
      if (g.type === 'BoxGeometry') info.blender = { primitive: 'cube', dimensions: [p.width, p.depth, p.height] };
      if (g.type === 'CylinderGeometry') info.blender = { primitive: 'cone/cylinder (Z축)', radius_top: p.radiusTop, radius_bottom: p.radiusBottom, depth: p.height };
      if (g.type === 'SphereGeometry') info.blender = { primitive: 'uv_sphere', radius: p.radius };
    }
    g.computeBoundingBox();
    info.local_bbox = bboxB(g.boundingBox);
    info.vertices = g.attributes.position ? g.attributes.position.count : 0;
    return info;
  };
  const colorOf = (m) => (m && m.color ? '#' + m.color.getHexString() : null);

  // ------------------------------------------------------------ 장면 물체 목록(이름표 단위)
  const objects = [];
  const instanced = {};
  const skip = new Set(['sky_dome', 'stars', 'wisps', 'mist_sprite']);
  for (const o of scene.children) {
    if (!o.name || skip.has(o.name)) continue;
    o.updateMatrixWorld(true);
    if (o.isInstancedMesh) {
      const key = o.name;
      const list = instanced[key] || (instanced[key] = { name: key, geometry: geoInfo(o.geometry), color: colorOf(o.material), instances: [] });
      const m4 = new THREE.Matrix4(), c = new THREE.Color();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4);
        const t = toBlender(m4);
        const inst = { i: list.instances.length, ...t };
        if (o.instanceColor) { o.getColorAt(i, c); inst.color = '#' + c.getHexString(); }
        list.instances.push(inst);
      }
      continue;
    }
    const box = new THREE.Box3().setFromObject(o);
    const entry = { name: o.name, kind: o.type, ...toBlender(o.matrixWorld), world_bbox: isFinite(box.min.x) ? bboxB(box) : null };
    if (o.isMesh) { entry.geometry = geoInfo(o.geometry); entry.color = colorOf(o.material); entry.visible = o.visible; }
    if (o.isLight) { entry.light = { type: o.type, color: '#' + o.color.getHexString(), distance: r2(o.distance || 0) }; }
    if (o.children && o.children.length) {
      entry.parts = [];
      o.traverse((ch) => {
        if (ch === o || !ch.isMesh) return;
        const b2 = new THREE.Box3().setFromObject(ch);
        entry.parts.push({ name: ch.name || ch.geometry.type, color: colorOf(ch.material), world_bbox: bboxB(b2), geometry: ch.geometry.type, vertices: ch.geometry.attributes.position.count });
      });
    }
    objects.push(entry);
  }

  // ------------------------------------------------------------ 의미 있는 배치(게임 규칙에 쓰는 자료)
  const Bd = M.BUILDING;
  const buildings = M.BUILDINGS.map((b) => {
    const giwa = A.GIWA.has(b.key);
    const along = b.w >= b.h;
    return {
      key: b.key, ko: b.ko, ja: b.ja,
      footprint: { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, w: b.w, d: b.h },
      center: { x: r3(b.x + b.w / 2), y: r3(b.y + b.h / 2) }, center_blender: B(b.x + b.w / 2, b.y + b.h / 2),
      roof: giwa ? 'giwa(기와, 짙은 회색, 용마루 있음)' : 'choga(초가, 둥근 짚 지붕)',
      ridge_axis: along ? 'x(동서)' : 'y(남북)',
      heights: { base_stone: Bd.base, wall: Bd.wall, eave_at: r2(Bd.base + Bd.wall), roof_height: r2(giwa ? Bd.roof * 1.5 : Bd.roof * 1.6), ridge_top: r2(Bd.base + Bd.wall + (giwa ? Bd.roof * 1.5 + 0.26 : Bd.roof * 1.6 - 0.15)) },
      wall_inset: 0.3, roof_overhang: { along_ridge: 0.8, across: 1.1 },
      wall_color: giwa ? '#d8d0c0 회벽' : '#b89a78 흙벽',
      doors: '남쪽 벽(+y 쪽, 블렌더 -Y 쪽)에 창호문(띠살)이 기둥 칸마다 하나씩, 높이 2.2m, 바닥에서 0.6+0.2m',
      lit_inside: A.LIT.has(b.key),
      maru: b.maru ? { center_x: b.maru.x, width: b.maru.w, y0: b.y + b.h, y1: r2(b.y + b.h + Bd.maruDepth), depth: Bd.maruDepth, height: Bd.maruHeight, note: '마루 밑이 숨을 곳' } : null,
      collider: { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, ghost_passes: true },
    };
  });
  // 담장 구멍(문): 같은 마당 담장 조각의 끝점끼리 8m 안이면 그 사이가 문
  const gates = [];
  const byYard = {};
  M.WALLS.forEach((w, i) => { if (w.yard) (byYard[w.yard] ||= []).push(i); });
  for (const [yard, ids] of Object.entries(byYard)) {
    const ends = ids.flatMap(i => [[i, M.WALLS[i].pts[0]], [i, M.WALLS[i].pts[M.WALLS[i].pts.length - 1]]]);
    for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
      if (ends[a][0] === ends[b][0]) continue;
      const [ax, ay] = ends[a][1], [bx, by] = ends[b][1];
      const d = Math.hypot(ax - bx, ay - by);
      if (d < 8.5) gates.push({ yard, from: [ax, ay], to: [bx, by], width: r2(d), center: [r2((ax + bx) / 2), r2((ay + by) / 2)] });
    }
  }
  // 한 조각 안에서 시작과 끝이 가까운 경우(대장간 남쪽 문 등)
  M.WALLS.forEach((w) => {
    const a = w.pts[0], b = w.pts[w.pts.length - 1];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (w.yard && d > 0 && d < 8.5 && !gates.some(g => g.yard === w.yard && ((g.from[0] === a[0] && g.from[1] === a[1]) || (g.to[0] === a[0] && g.to[1] === a[1]))))
      gates.push({ yard: w.yard, from: a, to: b, width: r2(d), center: [r2((a[0] + b[0]) / 2), r2((a[1] + b[1]) / 2)] });
  });
  const walls = M.WALLS.map((w, i) => {
    const spec = M.WALL_SPEC[w.kind];
    const segs = [];
    for (let k = 0; k < w.pts.length - 1; k++) {
      const [ax, ay] = w.pts[k], [bx, by] = w.pts[k + 1];
      segs.push({ from: [ax, ay], to: [bx, by], length: r2(Math.hypot(bx - ax, by - ay)), angle_deg_blender: r2(Math.atan2(-(by - ay), bx - ax) * 180 / Math.PI) });
    }
    return { id: 'W' + i, kind: w.kind, kind_ko: w.kind === 'wall' ? '흙담(기와 얹음)' : '돌담', yard: w.yard, thickness: spec.t, height: spec.h, cap: w.kind === 'wall' ? { type: '기와 얹은 지붕(삼각 단면)', height: 0.38, width: r2(spec.t + 0.55), overhang_each_end: 0.45 } : null, points: w.pts, segments: segs };
  });
  const trees = (instanced.pine_trunk ? instanced.pine_trunk.instances : []).map((t, i) => ({ id: 'T' + i, x: r3(t.location[0]), y: r3(-t.location[1]), trunk_height: t.scale[2], trunk_scale: t.scale[0], in_map: t.location[0] >= 0 && t.location[0] <= MS && -t.location[1] >= 0 && -t.location[1] <= MS }));
  const forestTrees = M.generateForestTrees(seed);
  const col = M.buildColliders(seed);

  const semantic = {
    map_size: M.MAP_SIZE,
    // 원래 마을(120m) 좌표를 이 크기로 옮기는 규칙: groups 네모 안의 점은 (dx, dy)만큼 옮기고, 그 밖은 scale배
    map_transform: { scale: M.SCALE, groups: M.getMap(M.MAP_SIZE).MAP_GROUPS },
    forest_tree_count: M.FOREST_TREE_COUNT,
    ground: {
      village: { x0: 0, y0: 0, x1: MS, y1: MS, material: '흙(밝은 갈색 #9a8670)' },
      outer: { size: 520 + (MS - 120) * 2, material: '숲 바닥(#5a4a3a)', note: '마을 바깥 사방' },
      forest_north: { polygon: M.FOREST_POLY, material: '숲 바닥(#2f3a26 계열)', note: '북쪽 숲. 창귀 출발점과 호랑이 굴이 있다' },
      east_of_stream: { note: '개울 동쪽 2.6m부터는 갈 수 없는 숲 바닥', offset_from_stream_center: 2.6 },
    },
    stone_piles: (M.STONE_PILES || []).map(q => ({ id: q.id, x: q.x, y: q.y })),
    yard: { ...M.YARD, w: M.YARD.x1 - M.YARD.x0, d: M.YARD.y1 - M.YARD.y0, note: '중앙 마당(다진 흙)' },
    paths: M.PATHS.map((p, i) => ({ id: 'P' + i, width: M.PATH_WIDTH, points: p, forest_path: M.FOREST_PATHS.includes(i), length: r2(p.slice(1).reduce((s, q, k) => s + Math.hypot(q[0] - p[k][0], q[1] - p[k][1]), 0)) })),
    stream: { width: M.STREAM.width, points: M.STREAM.points, depth_visual: '수면 높이 0.02m, 바닥 -0.02m', bank_stones: (instanced.stream_bank_stone || { instances: [] }).instances.length },
    buildings,
    walls,
    gates,
    fence: { points: M.FENCE, height: 0.9, rails_at: [0.4, 0.75], post_spacing: 0.6, note: '싸리 울타리, 충돌 없음(장식)' },
    dangsan_tree: { ...M.DANGSAN, note: '당산나무(느티나무), 줄기 반지름 0.7, 높이 약 5m, 금줄과 오색천, 앞에 돌 제단(1.4×0.4×0.8, 나무 남쪽 1.6m)' },
    shrine: { ...M.SHRINE, note: '호식총 터: 돌무덤(반지름 3.2, 높이 약 2m 반구), 둘레 4.2m에 돌 14개, 의식 구역 반지름 5m' },
    well: { ...M.WELL, height: 0.85, frame: '양옆 기둥 2개(0.14×2.2), 가로대(높이 2.05), 두레박' },
    clue_board: { ...M.CLUE, facing: 'north(블렌더 +Y)', note: '서당 앞 단서판, 상호작용 반지름 2' },
    caves: M.CAVES.map(c => ({ ...c, note: '호랑이 굴: 바위 돔 반지름 6.2(높이 약 4.8, 바닥 0.6 아래로 묻힘), 남쪽에 입구 구멍(반원 반지름 2), 감옥 반지름 3, 구출 구역(굴 남쪽 4.5m) 반지름 3, 흰 돌 점선 원 반지름 8.6. 잡힌 사람은 갇힌 사람이 적은 굴로 들어간다' })),
    jangseung: M.JANGSEUNG.map(([x, y], i) => ({ x, y, text: i ? '地下女將軍' : '天下大將軍', height: 3.2, radius: 0.32 })),
    entrance: { x: M.ENTRANCE[0], y: MS, note: '마을 입구(남쪽, 장승 두 개 사이 길)' },
    human_starts: Array.from({ length: M.HUMAN_STARTS.length }, (_, i) => { const [x, y] = M.humanStart(i); return { i, x, y }; }),
    ghost_starts: Array.from({ length: 7 }, (_, i) => { const [x, y] = M.ghostStart(i); return { i, x, y }; }),
    lamps: M.LAMPS.map(([x, y], i) => ({ id: 'L' + i, x, y, lantern_height: M.LAMP_HEIGHT, pole_height: r2(M.LAMP_HEIGHT + 0.5), light_radius: 9 })),
    tools: M.TOOLS.map(t => ({ key: t.key, ko: t.ko, ja: t.ja, spots: t.spots.map(([x, y], k) => ({ x, y, default: k === 0 })) })),
    herb_spots: [], // 예전 약초 자리(지금 게임에 없음, Godot 내장 맵과 키를 맞추려고 둔다)
    geumjul_spots: M.GEUMJUL.map(g => ({ id: 'J' + g.id, x: g.x, y: g.y, kind: g.kind })),
    hiding_spots: M.HIDING_SPOTS.map(h => ({ ...h, label: 'H' + h.id })),
    bushes: M.BUSHES.map(([x, y, n, spread], i) => ({ x, y, lumps: n, spread, approx_radius: r2(spread * 0.45 + 1.4) })),
    haystacks: M.HAYSTACKS.map(([x, y]) => ({ x, y, radius: M.HAY_RADIUS, height: 2.0, rope_height: 1.55 })),
    jangdok: M.JANGDOK.map(([x, y]) => ({ x, y, base: { w: 3.4, d: 2.4, h: 0.12 }, jars: 6, layout: '3×2, 간격 0.95×1.0' })),
    trees: { forest_generated: forestTrees.length, edge_fixed: M.EDGE_TREES, list: trees, pine: '줄기(아래 0.32, 위 0.14, 높이 4.2~5.8×크기) + 둥근 잎 덩어리 4개' },
    colliders: col,
    grass_blades: (instanced.grass_blade || { instances: [] }).instances.length,
  };

  const json = {
    title: '그믐골 마을 지도 데이터',
    seed,
    units: 'meter',
    coordinates: {
      game: 'x 동쪽(0~120), y 남쪽(0~120), h 위쪽. 서버와 게임 코드가 쓰는 값',
      blender: 'X = x, Y = -y, Z = h. glTF(.glb)를 블렌더로 가져올 때와 같은 방향. 마을은 X 0~120, Y -120~0',
      rotation: 'rotation_euler는 블렌더 XYZ 오일러(라디안)',
      note: '숲 나무 위치, 덤불 덩어리, 돌 같은 장식은 시드에 따라 달라진다. 이 파일은 seed 값 기준',
    },
    semantic,
    scene_objects: objects,
    // 잎 카드(수천 장, 그래픽 장식)는 자료에서 뺀다
    instanced: Object.values(instanced).filter(v => !/cards$/.test(v.name)).map(v => ({ ...v, count: v.instances.length, instances: v.name === 'grass_blade' ? v.instances.map(t => t.location) : v.instances })),
  };

  // ------------------------------------------------------------ SVG 지도
  const svg = buildSvg(M, { ...semantic, __seed: seed }, instanced, A);
  if (size !== 120) return { json: JSON.stringify(json), svg, glb: '' }; // 3D 모형은 원래 마을만

  // ------------------------------------------------------------ GLB(3D 참고 모형)
  const exp = new THREE.Scene();
  for (const o of scene.children) {
    if (!o.name || skip.has(o.name) || o.name === 'ritual_ring' || o.name === 'tool_model' || o.name === 'herb_model' || o.name === 'mountain_ridges' || o.name === 'ground_outer') continue;
    if (o.isLight) continue;
    if (o.isInstancedMesh) {
      // 인스턴스를 하나의 메시로 굽는다(블렌더 가져오기가 확실하게)
      const parts = [];
      const m4 = new THREE.Matrix4(), c = new THREE.Color();
      const base = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const a of Object.keys(base.attributes)) if (!['position', 'normal', 'uv'].includes(a)) base.deleteAttribute(a);
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4);
        const g = base.clone().applyMatrix4(m4);
        if (o.instanceColor) {
          o.getColorAt(i, c);
          const n = g.attributes.position.count, arr = new Float32Array(n * 3);
          for (let k = 0; k < n; k++) { arr[k * 3] = c.r; arr[k * 3 + 1] = c.g; arr[k * 3 + 2] = c.b; }
          g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        }
        parts.push(g);
      }
      const merged = BGU.mergeGeometries(parts, false);
      if (!merged) continue;
      const mat = o.material.clone();
      if (o.instanceColor) mat.vertexColors = true;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = o.name;
      exp.add(mesh);
    } else {
      const c = o.clone(true);
      c.traverse(ch => { if (ch.isSprite || ch.isPoints) ch.visible = false; });
      exp.add(c);
    }
  }
  exp.updateMatrixWorld(true);
  const glb = await new GLTFExporter().parseAsync(exp, { binary: true, onlyVisible: true, maxTextureSize: 1024 });
  const bytes = new Uint8Array(glb);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { json: JSON.stringify(json), svg, glb: btoa(bin) };
}

// ================================================================ SVG
function buildSvg(M, S, inst, A) {
  const X0 = -36, Y0 = -40, X1 = M.MAP_SIZE + 38, Y1 = M.MAP_SIZE + 38; // 바깥 나무까지 보이게
  const PX = 25; // 1m = 25px
  const f = (v) => (Math.round(v * 100) / 100);
  const pts = (arr) => arr.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const T = (x, y, s, size = 0.9, opts = {}) => `<text x="${f(x)}" y="${f(y)}" font-size="${size}" ${opts.anchor ? `text-anchor="${opts.anchor}"` : 'text-anchor="middle"'} ${opts.fill ? `fill="${opts.fill}"` : ''} ${opts.weight ? `font-weight="${opts.weight}"` : ''} class="${opts.cls || 'lbl'}">${esc(s)}</text>`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${X0} ${Y0} ${X1 - X0} ${Y1 - Y0}" width="${(X1 - X0) * PX}" height="${(Y1 - Y0) * PX}">`);
  out.push(`<style>
    text { font-family: "Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo",sans-serif; }
    .lbl { fill: #1a1612; paint-order: stroke; stroke: rgba(255,255,255,.85); stroke-width: .18; }
    .sm { font-size: .42px; fill: #3a3228; paint-order: stroke; stroke: rgba(255,255,255,.8); stroke-width: .1; }
    .grid1 { stroke: rgba(0,0,0,.07); stroke-width: .02; } .grid5 { stroke: rgba(0,0,0,.14); stroke-width: .04; } .grid10 { stroke: rgba(0,0,0,.3); stroke-width: .07; }
    .ax { font-size: 1.1px; fill: #5a4a3a; }
    .col { fill: none; stroke: #d0281c; stroke-width: .06; stroke-dasharray: .3 .2; }
  </style>`);
  out.push(`<defs>
    <pattern id="forestHatch" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="2" fill="#cfe0c2"/><line x1="0" y1="0" x2="0" y2="2" stroke="#9cbf8c" stroke-width=".35"/></pattern>
    <pattern id="noGo" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="2" height="2" fill="#dfe6da"/><line x1="0" y1="0" x2="0" y2="2" stroke="#b0b8aa" stroke-width=".4"/></pattern>
    <pattern id="maru" width=".5" height=".5" patternUnits="userSpaceOnUse"><rect width=".5" height=".5" fill="#e8c89a"/><line x1="0" y1="0" x2=".5" y2="0" stroke="#a07a50" stroke-width=".06"/></pattern>
  </defs>`);
  // 바탕
  out.push(`<rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" fill="#e9e4da"/>`);
  out.push(`<rect x="0" y="0" width="${M.MAP_SIZE}" height="${M.MAP_SIZE}" fill="#f4ecdc" stroke="#6a5a48" stroke-width=".15"/>`);
  // 북쪽 숲, 개울 동쪽
  out.push(`<polygon points="${pts(S.ground.forest_north.polygon)}" fill="url(#forestHatch)" stroke="#6a8a5a" stroke-width=".12"/>`);
  const st = M.STREAM.points;
  const st0 = st[0][1], MSv = M.MAP_SIZE;
  const eastPoly = [[M.streamXAt(st0) + 2.6, st0], ...st.map(([x, y]) => [x + 2.6, y]), [MSv, MSv], [MSv, st0]];
  out.push(`<polygon points="${pts(eastPoly)}" fill="url(#noGo)" stroke="none"/>`);
  // 격자 1m / 5m / 10m
  const g = [];
  for (let v = Math.ceil(X0); v <= X1; v++) g.push(`<line x1="${v}" y1="${Y0}" x2="${v}" y2="${Y1}" class="${v % 10 === 0 ? 'grid10' : v % 5 === 0 ? 'grid5' : 'grid1'}"/>`);
  for (let v = Math.ceil(Y0); v <= Y1; v++) g.push(`<line x1="${X0}" y1="${v}" x2="${X1}" y2="${v}" class="${v % 10 === 0 ? 'grid10' : v % 5 === 0 ? 'grid5' : 'grid1'}"/>`);
  out.push(g.join(''));
  // 축 눈금(위, 아래: x / 왼쪽, 오른쪽: y와 블렌더 Y)
  for (let v = -30; v <= 150; v += 10) {
    out.push(`<text x="${v}" y="${Y0 + 1.6}" text-anchor="middle" class="ax">x ${v}</text><text x="${v}" y="${Y1 - 0.6}" text-anchor="middle" class="ax">x ${v}</text>`);
    out.push(`<text x="${X0 + 0.6}" y="${v + 0.4}" class="ax">y ${v} (B ${-v})</text><text x="${X1 - 0.6}" y="${v + 0.4}" text-anchor="end" class="ax">y ${v} (B ${-v})</text>`);
  }
  // 마당
  const Y = S.yard;
  out.push(`<rect x="${Y.x0}" y="${Y.y0}" width="${Y.w}" height="${Y.d}" fill="#ead9bb" stroke="#a88a60" stroke-width=".1" stroke-dasharray=".6 .3"/>`);
  out.push(T(Y.x1 - 0.5, Y.y1 - 0.6, `중앙 마당 ${Y.w}×${Y.d}m`, 0.8, { anchor: 'end' }));
  // 개울
  out.push(`<polyline points="${pts(st)}" fill="none" stroke="#8fb8d8" stroke-width="${M.STREAM.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  out.push(`<polyline points="${pts(st)}" fill="none" stroke="#5a8ab0" stroke-width=".08" stroke-dasharray=".8 .4"/>`);
  st.forEach(([x, y], i) => out.push(`<circle cx="${x}" cy="${y}" r=".2" fill="#2a5a80"/>` + T(x + 1.2, y - 0.5, `S${i} (${x},${y})`, 0.5, { anchor: 'start', cls: 'sm' })));
  out.push(T(M.streamXAt(60) + 0.2, 60, '개울 폭 5.2m', 0.9, { fill: '#1a4a70' }));
  out.push(T(117, 40, '개울 동쪽: 갈 수 없음', 0.9));
  // 길
  for (const p of S.paths) {
    out.push(`<polyline points="${pts(p.points)}" fill="none" stroke="#e0c99a" stroke-width="${M.PATH_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const p of S.paths) {
    out.push(`<polyline points="${pts(p.points)}" fill="none" stroke="#9a7a50" stroke-width=".06" stroke-dasharray=".5 .3"/>`);
    p.points.forEach(([x, y]) => out.push(`<circle cx="${x}" cy="${y}" r=".18" fill="#7a5a30"/>`));
    const k = Math.floor((p.points.length - 1) / 2), [ax, ay] = p.points[k], [bx, by] = p.points[k + 1];
    out.push(T((ax + bx) / 2, (ay + by) / 2 + 0.3, `${p.id}${p.forest_path ? '(숲길)' : ''} ${p.length}m`, 0.6, { fill: '#5a3a10' }));
  }
  // 등성이 바깥 나무 등 장식
  const dots = (name, color, rFn) => (inst[name] ? inst[name].instances.map(t => `<circle cx="${f(t.location[0])}" cy="${f(-t.location[1])}" r="${f(rFn(t))}" fill="${color}"/>`).join('') : '');
  out.push(dots('stream_bank_stone', '#8a8a86', t => t.scale[0] * 0.6));
  // 담장
  for (const w of S.walls) {
    const isWall = w.kind === 'wall';
    out.push(`<polyline points="${pts(w.points)}" fill="none" stroke="${isWall ? '#6a4a30' : '#7a7a76'}" stroke-width="${w.thickness}" stroke-linecap="square" stroke-linejoin="miter"/>`);
    w.segments.forEach(sg => {
      const mx = (sg.from[0] + sg.to[0]) / 2, my = (sg.from[1] + sg.to[1]) / 2;
      out.push(T(mx, my - 0.7, `${w.id} ${isWall ? '흙담' : '돌담'} ${sg.length}m h${w.height}`, 0.45, { cls: 'sm' }));
    });
    w.points.forEach(([x, y]) => out.push(T(x, y + 1.1, `(${x},${y})`, 0.4, { cls: 'sm' })));
  }
  for (const gt of S.gates) {
    out.push(`<line x1="${gt.from[0]}" y1="${gt.from[1]}" x2="${gt.to[0]}" y2="${gt.to[1]}" stroke="#c03020" stroke-width=".12" stroke-dasharray=".25 .2"/>`);
    out.push(T(gt.center[0], gt.center[1] + 0.25, `문 ${gt.width}m`, 0.6, { fill: '#a02010', weight: 700 }));
  }
  // 싸리 울타리
  out.push(`<polyline points="${pts(M.FENCE)}" fill="none" stroke="#8a6a40" stroke-width=".1" stroke-dasharray=".2 .4"/>`);
  out.push(T(22, 30, '싸리 울타리 h0.9 (충돌 없음)', 0.6));
  // 건물
  for (const b of S.buildings) {
    const F = b.footprint, giwa = b.roof.startsWith('giwa');
    out.push(`<rect x="${F.x0 - (b.ridge_axis.startsWith('x') ? 0.8 : 1.1)}" y="${F.y0 - (b.ridge_axis.startsWith('x') ? 1.1 : 0.8)}" width="${F.w + (b.ridge_axis.startsWith('x') ? 1.6 : 2.2)}" height="${F.d + (b.ridge_axis.startsWith('x') ? 2.2 : 1.6)}" fill="none" stroke="${giwa ? '#4a4e58' : '#a08a50'}" stroke-width=".08" stroke-dasharray=".4 .25"/>`);
    out.push(`<rect x="${F.x0}" y="${F.y0}" width="${F.w}" height="${F.d}" fill="${giwa ? '#9aa0aa' : '#dcc89a'}" stroke="#2a2420" stroke-width=".12"/>`);
    out.push(`<rect x="${F.x0 + 0.3}" y="${F.y0 + 0.3}" width="${F.w - 0.6}" height="${F.d - 0.6}" fill="none" stroke="#5a4a3a" stroke-width=".06"/>`);
    // 용마루
    const cx = F.x0 + F.w / 2, cy = F.y0 + F.d / 2;
    if (b.ridge_axis.startsWith('x')) out.push(`<line x1="${F.x0 - 0.5}" y1="${cy}" x2="${F.x1 + 0.5}" y2="${cy}" stroke="#2a2a30" stroke-width=".2"/>`);
    else out.push(`<line x1="${cx}" y1="${F.y0 - 0.5}" x2="${cx}" y2="${F.y1 + 0.5}" stroke="#2a2a30" stroke-width=".2"/>`);
    // 남쪽 문
    const ww = F.w - 0.6, nx = Math.max(2, Math.round(ww / 2.6));
    for (let i = 0; i < nx; i++) { const dx = F.x0 + 0.3 + ww * (i + 0.5) / nx, w = ww / nx * 0.62; out.push(`<line x1="${f(dx - w / 2)}" y1="${F.y1 - 0.3}" x2="${f(dx + w / 2)}" y2="${F.y1 - 0.3}" stroke="${b.lit_inside ? '#e09030' : '#f4f0e4'}" stroke-width=".22"/>`); }
    if (b.maru) out.push(`<rect x="${b.maru.center_x - b.maru.width / 2}" y="${b.maru.y0}" width="${b.maru.width}" height="${b.maru.depth}" fill="url(#maru)" stroke="#7a5a30" stroke-width=".06"/>` + T(b.maru.center_x, b.maru.y1 + 0.75, `마루 ${b.maru.width}×${b.maru.depth} h${b.maru.height}`, 0.45, { cls: 'sm' }));
    out.push(T(cx, cy - 0.6, `${b.ko} (${b.key})`, 1.2, { weight: 700 }));
    out.push(T(cx, cy + 0.7, `${F.w}×${F.d}m · ${giwa ? '기와' : '초가'} · 용마루 ${b.heights.ridge_top}m`, 0.55));
    out.push(T(cx, cy + 1.5, `(${F.x0},${F.y0})–(${F.x1},${F.y1})${b.lit_inside ? ' · 불 켜짐' : ''}`, 0.5, { cls: 'sm' }));
  }
  // 당산나무, 호식총, 우물, 단서판
  const D = M.DANGSAN;
  out.push(`<circle cx="${D.x}" cy="${D.y}" r="${D.canopy * 1.7}" fill="rgba(40,90,50,.25)" stroke="#2a5a3a" stroke-width=".08"/><circle cx="${D.x}" cy="${D.y}" r="${D.trunk}" fill="#6a4a30"/><rect x="${D.x - 0.7}" y="${D.y + 1.2}" width="1.4" height=".8" fill="#9a948a"/>`);
  out.push(T(D.x, D.y - D.canopy * 1.7 - 0.5, `당산나무 (${D.x},${D.y}) 줄기 r${D.trunk}`, 0.8, { weight: 700 }));
  const Sh = M.SHRINE;
  out.push(`<circle cx="${Sh.x}" cy="${Sh.y}" r="${Sh.radius}" fill="none" stroke="#d08030" stroke-width=".1" stroke-dasharray=".5 .3"/><circle cx="${Sh.x}" cy="${Sh.y}" r="${Sh.mound}" fill="#b8b4aa" stroke="#5a5650" stroke-width=".1"/>`);
  for (let i = 0; i < Sh.stones; i++) { const a = i / Sh.stones * Math.PI * 2; out.push(`<circle cx="${f(Sh.x + Math.cos(a) * Sh.ring)}" cy="${f(Sh.y + Math.sin(a) * Sh.ring)}" r=".3" fill="#7a7872"/>`); }
  out.push(T(Sh.x, Sh.y - Sh.radius - 0.6, `호식총 터 (${Sh.x},${Sh.y}) 무덤 r${Sh.mound} · 돌 원 r${Sh.ring} · 의식 r${Sh.radius}`, 0.7, { weight: 700 }));
  const Wl = M.WELL;
  out.push(`<circle cx="${Wl.x}" cy="${Wl.y}" r="${Wl.r + 0.12}" fill="#9a948a" stroke="#3a3632" stroke-width=".1"/><circle cx="${Wl.x}" cy="${Wl.y}" r="${Wl.r - 0.05}" fill="#1a2a3a"/>`);
  out.push(T(Wl.x, Wl.y - Wl.r - 0.8, `우물 (${Wl.x},${Wl.y}) r${Wl.r} h0.85`, 0.7, { weight: 700 }));
  const Cl = M.CLUE;
  out.push(`<circle cx="${Cl.x}" cy="${Cl.y}" r="${Cl.r}" fill="none" stroke="#7a5a30" stroke-width=".06" stroke-dasharray=".3 .2"/><rect x="${Cl.x - 0.7}" y="${Cl.y - 0.1}" width="1.4" height=".2" fill="#5a3a20"/>`);
  out.push(T(Cl.x, Cl.y + 2.8, `단서판 (${Cl.x},${Cl.y})`, 0.6));
  // 호랑이 굴(두 곳)
  for (const Cv of M.CAVES) {
  out.push(`<circle cx="${Cv.rescue.x}" cy="${Cv.rescue.y}" r="${Cv.rescue.r}" fill="rgba(80,160,220,.25)" stroke="#2a6a9a" stroke-width=".08"/>`);
  out.push(`<circle cx="${Cv.x}" cy="${Cv.y}" r="${Cv.zone}" fill="none" stroke="#8a8370" stroke-width=".14" stroke-dasharray=".6 .5"/><circle cx="${Cv.x}" cy="${Cv.y}" r="${Cv.rock}" fill="#a09a8e" stroke="#4a4640" stroke-width=".12"/><circle cx="${Cv.x}" cy="${Cv.y}" r="${Cv.jail}" fill="#5a3a30" opacity=".5"/>`);
  out.push(`<path d="M ${Cv.x - 2} ${f(Cv.y + Cv.rock + 0.15)} A 2 2 0 0 0 ${Cv.x + 2} ${f(Cv.y + Cv.rock + 0.15)} Z" fill="#000"/>`);
  out.push(`<circle cx="${Cv.exit.x}" cy="${Cv.exit.y}" r=".35" fill="#2a6a9a"/>`);
  out.push(T(Cv.x, Cv.y - 0.3, '호랑이 굴', 1.1, { weight: 700, fill: '#fff' }));
  out.push(T(Cv.x, Cv.y + 1.0, `바위 r${Cv.rock} · 감옥 r${Cv.jail}`, 0.55, { fill: '#fff' }));
  out.push(T(Cv.rescue.x + Cv.rescue.r + 0.4, Cv.rescue.y + 0.3, `구출 구역: 굴 둘레 r${Cv.rescue.r} 안(바위 밖)`, 0.55, { anchor: 'start' }));
  out.push(T(Cv.x, Cv.y - Cv.zone - 0.4, `흰 돌 점선 r${Cv.zone}`, 0.5, { cls: 'sm' }));
  }
  out.push(dots('cave_boulder', '#8a8478', t => t.scale[0] * 0.9));
  // 장승, 입구, 출발점
  for (const j of S.jangseung) out.push(`<circle cx="${j.x}" cy="${j.y}" r=".32" fill="#6e5440" stroke="#1e1915" stroke-width=".1"/>` + T(j.x, j.y - 0.8, `장승 ${j.text}`, 0.5));
  out.push(T(M.ENTRANCE[0], M.MAP_SIZE + 1.6, `▲ 마을 입구 (${M.ENTRANCE[0]},${M.MAP_SIZE})`, 0.9, { weight: 700 }));
  for (const h of S.human_starts) out.push(`<circle cx="${h.x}" cy="${h.y}" r=".35" fill="#e0a040" stroke="#7a4a10" stroke-width=".06"/><text x="${h.x}" y="${h.y + 0.15}" font-size=".4" text-anchor="middle" fill="#3a2000">${h.i}</text>`);
  out.push(T(60.5, 115, '사람 출발점 0~19', 0.55, { cls: 'sm' }));
  for (const gs of S.ghost_starts) out.push(`<circle cx="${gs.x}" cy="${gs.y}" r=".45" fill="#9fb0d0" stroke="#2a3a5a" stroke-width=".06"/><text x="${gs.x}" y="${gs.y + 0.15}" font-size=".45" text-anchor="middle">${gs.i}</text>`);
  out.push(T(66, 10.2, '창귀 출발점 0~4', 0.55));
  // 숨을 곳: 덤불, 짚더미, 장독대
  out.push(dots('bush_lump', '#3a6a42', t => t.scale[0] * 0.95));
  for (const h of S.haystacks) out.push(`<circle cx="${h.x}" cy="${h.y}" r="${h.radius}" fill="#e8d090" stroke="#8a6a30" stroke-width=".08"/><circle cx="${h.x}" cy="${h.y}" r=".75" fill="none" stroke="#5a3c18" stroke-width=".05"/>`);
  for (const jd of S.jangdok) out.push(`<rect x="${jd.x - 1.7}" y="${jd.y - 1.2}" width="3.4" height="2.4" fill="#b0aa9e" stroke="#5a5650" stroke-width=".06"/>`);
  out.push(dots('onggi_jar', '#4a2e1c', t => 0.42 * t.scale[0]));
  for (const h of S.hiding_spots) {
    const kind = { bush: '덤불', hay: '짚더미', jar: '장독', maru: '마루' }[h.kind];
    out.push(`<circle cx="${h.x}" cy="${h.y}" r=".22" fill="#1a4a2a"/>` + T(h.x, h.y + (h.kind === 'maru' ? 0.5 : -0.5), `${h.label} ${kind}`, 0.55, { weight: 700, fill: '#0a3a1a' }));
  }
  // 나무
  if (inst.pine_trunk) inst.pine_trunk.instances.forEach((t, i) => {
    const x = t.location[0], y = -t.location[1], s = t.scale[0];
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.9 * s + 0.6)}" fill="rgba(40,80,50,.22)" stroke="#3a6a42" stroke-width=".05"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(0.32 * s)}" fill="#6a4a30"/>`);
    out.push(`<text x="${f(x)}" y="${f(y - 0.5)}" text-anchor="middle" class="sm">T${i}</text>`);
  });
  // 등불, 약초, 도구 후보지
  for (const l of S.lamps) out.push(`<circle cx="${l.x}" cy="${l.y}" r="${l.light_radius}" fill="rgba(255,170,60,.06)" stroke="rgba(220,130,30,.4)" stroke-width=".05"/><circle cx="${l.x}" cy="${l.y}" r=".45" fill="#ffa030" stroke="#7a3a00" stroke-width=".08"/>` + T(l.x, l.y - 0.7, `${l.id} 등불 h${l.lantern_height}`, 0.55, { weight: 700, fill: '#7a3a00' }));
  for (const e of S.herb_spots || []) out.push(`<path d="M ${e.x} ${e.y - 0.5} L ${e.x + 0.4} ${e.y + 0.3} L ${e.x - 0.4} ${e.y + 0.3} Z" fill="#3aa060"/>` + T(e.x, e.y + 1.1, `${e.id} 약초`, 0.5, { fill: '#1a6a30' }));
  const tc = { siru: '#8a3a90', soegarak: '#3a5a9a', dol: '#5a5a5a', maesil: '#2a8a4a', ssal: '#b08a20' };
  for (const t of S.tools) t.spots.forEach((s, k) => out.push(`<rect x="${s.x - 0.35}" y="${s.y - 0.35}" width=".7" height=".7" fill="${tc[t.key]}" transform="rotate(45 ${s.x} ${s.y})"/>` + T(s.x, s.y + 1.1, `${t.ko} ${'①②③④⑤⑥'[k]}${s.default ? ' 기본' : ''}`, 0.5, { fill: tc[t.key], weight: 700 })));
  // 충돌체(빨간 점선)
  const C = S.colliders;
  out.push('<g id="colliders">' + C.circles.map(c => `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(c.r)}" class="col"/>`).join('') + C.rects.map(r => `<rect x="${r.x0}" y="${r.y0}" width="${f(r.x1 - r.x0)}" height="${f(r.y1 - r.y0)}" class="col"/>`).join('') + '</g>');
  // 제목, 범례, 축척, 방위
  out.push(`<g transform="translate(${X0 + 2} ${Y0 + 3})">
    <rect x="0" y="0" width="44" height="31" fill="rgba(255,255,255,.92)" stroke="#3a3228" stroke-width=".12"/>
    <text x="1.2" y="2.6" font-size="1.8" font-weight="700" fill="#1a1612">그믐골 마을 측량 지도</text>
    <text x="1.2" y="4.2" font-size=".7" fill="#3a3228">단위 m · 격자 1m(옅음) / 5m / 10m(진함) · 1m = ${PX}px · seed ${S.__seed ?? ''}</text>
    <text x="1.2" y="5.2" font-size=".7" fill="#3a3228">게임 좌표 (x 동, y 남) · 블렌더: X = x, Y = -y, Z = 높이 (표시 "B")</text>
    ${[
      ['#9aa0aa', '기와집(회색), 점선 = 지붕 처마 범위, 굵은 선 = 용마루'], ['#dcc89a', '초가집'], ['url(#maru)', '마루(숨을 곳)'],
      ['#6a4a30', '흙담(두께 0.5, 높이 2.2, 위 기와)'], ['#7a7a76', '돌담(두께 0.9, 높이 1.2)'], ['#e0c99a', '길(폭 2.4)'], ['#8fb8d8', '개울(폭 5.2)'],
      ['#3a6a42', '덤불 덩어리 / H번호 = 숨을 곳'], ['#e8d090', '짚더미(r1.2, h2.0)'], ['#b0aa9e', '장독대(3.4×2.4) + 항아리 6개'],
      ['#ffa030', '등불(L, 빛 반경 9m)'], ['#3aa060', '약초 자리(E)'], ['#8a3a90', '도구 후보지(①기본 ②③)'], ['rgba(40,80,50,.4)', '소나무(T, 원 = 잎 범위)'],
      ['#e0a040', '사람 출발점'], ['#9fb0d0', '창귀 출발점'], ['none', '빨간 점선 = 충돌 범위'], ['url(#forestHatch)', '북쪽 숲'], ['url(#noGo)', '갈 수 없는 곳'],
    ].map(([c, s], i) => `<rect x="1.2" y="${6.2 + i * 1.2}" width="1.6" height=".9" fill="${c}" stroke="${c === 'none' ? '#d0281c' : '#3a3228'}" stroke-width=".05" ${c === 'none' ? 'stroke-dasharray=".3 .2"' : ''}/><text x="3.3" y="${6.95 + i * 1.2}" font-size=".72" fill="#1a1612">${esc(s)}</text>`).join('')}
  </g>`);
  out.push(`<g transform="translate(${X1 - 16} ${Y1 - 8})"><rect x="0" y="0" width="10" height=".5" fill="#1a1612"/><rect x="0" y="0" width="5" height=".5" fill="#fff" stroke="#1a1612" stroke-width=".05"/><text x="0" y="1.6" font-size=".7">0</text><text x="5" y="1.6" font-size=".7" text-anchor="middle">5m</text><text x="10" y="1.6" font-size=".7" text-anchor="middle">10m</text></g>`);
  out.push(`<g transform="translate(${X1 - 6} ${Y0 + 6})"><path d="M 0 -3 L 1 1 L 0 .3 L -1 1 Z" fill="#1a1612"/><text x="0" y="-3.6" font-size="1.4" text-anchor="middle" font-weight="700">N (북, 블렌더 +Y)</text></g>`);
  out.push('</svg>');
  return out.join('\n');
}
