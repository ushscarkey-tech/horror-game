// 그믐골 마을을 장면에 세운다. 게임 화면과 타이틀 배경이 같이 쓴다.
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import { CONFIG as C } from '/v2/shared/config.js';
import * as A from './assets.js';
import * as TX from './textures.js';
import * as F from './foliage.js';

const TAU = Math.PI * 2;

// quality: 'high' | 'low'
export function createWorld(scene, seed, { quality = 'high' } = {}) {
  const S = scene;
  // 내보내기(지도, 블렌더)용 이름표: L('이름') 뒤에 장면에 넣는 물체는 그 이름을 갖는다
  let LABEL = '';
  const L = (name) => { LABEL = name; };
  const addOrig = scene.add;
  scene.add = function (...objs) { for (const o of objs) if (o && !o.name && LABEL) o.name = LABEL; return addOrig.apply(this, objs); };
  const high = quality === 'high';
  const rnd = M.mulberry32(seed);
  const W = { scene, quality };
  // 맵 크기(판마다 다를 수 있다). 원래 마을(120m) 기준 값은 SC(배율)를 곱하고, 가운데는 MC를 쓴다
  const MS = M.MAP_SIZE, MC = MS / 2, SC = M.SCALE, GROW = MS - 120;

  // ---------------------------------------------------------------- 하늘
  S.fog = new THREE.FogExp2(A.COLORS.sky0.getHex(), 0.055);
  S.background = A.COLORS.sky0.clone();
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: A.COLORS.zenith0.clone() },
      uHorizon: { value: A.COLORS.sky0.clone() },
      uDawn: { value: A.COLORS.dawn.clone() },
      uDawnAmt: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uDawn; uniform float uDawnAmt; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(uHorizon, uZenith, smoothstep(-0.02, 0.55, h));
        float east = max(0.0, vDir.x) * 0.7 + 0.3;
        c += uDawn * uDawnAmt * pow(1.0 - clamp(abs(h), 0.0, 1.0), 7.0) * east;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), skyMat);
  sky.renderOrder = -10;
  L('sky_dome');
  S.add(sky);
  // 별(달 없는 밤). 반짝임 없이 고정
  const starPos = [];
  const sr = M.mulberry32(seed + 77);
  for (let i = 0; i < 900; i++) {
    const u = sr(), v = sr() * 0.92 + 0.08;
    const th = u * TAU, ph = Math.acos(v);
    starPos.push(Math.sin(ph) * Math.cos(th) * 300, Math.cos(ph) * 300, Math.sin(ph) * Math.sin(th) * 300);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xc8d2ea, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  L('stars');
  S.add(stars);
  // 산 능선: 두 겹, 안개 너머로 실루엣만
  const ridges = new THREE.Group();
  const mkRidge = (radius, hBase, hVar, color, seedK) => {
    const n = 220, pos = [], idx = [];
    const r2 = M.mulberry32(seed + seedK);
    const oct = [[3, r2() * TAU], [7, r2() * TAU], [17, r2() * TAU], [31, r2() * TAU]];
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      let h = hBase;
      oct.forEach(([f, p], k) => { h += Math.sin(a * f + p) * hVar / (k + 1.3); });
      // 북쪽(호랑이 굴 쪽)이 더 높고 험하다
      h += Math.max(0, -Math.sin(a)) * hVar * 0.9;
      const x = MC + Math.cos(a) * radius, z = MC + Math.sin(a) * radius;
      pos.push(x, -10, z, x, Math.max(4, h), z);
      if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
    ridges.add(m);
    return m;
  };
  W.farRidge = mkRidge(250 + GROW * 0.75, 52 + GROW * 0.12, 24, 0x0a0e19, 3);
  W.nearRidge = mkRidge(175 + GROW * 0.75, 30 + GROW * 0.08, 14, 0x05070c, 4);
  L('mountain_ridges');
  S.add(ridges);

  // ---------------------------------------------------------------- 빛
  W.hemi = new THREE.HemisphereLight(0x3a4866, 0x3a2c1e, 0.55);
  S.add(W.hemi);
  // 주변광 묶음: play(사람), ghost(창귀 시야), cinema(이야기 장면, 타이틀)
  const AMB = {
    play: [0xa0aed0, 0x6e5e48],
    ghost: [0x9eb0d4, 0x5a5a62],
    cinema: [0x9aabd6, 0x6a5440],
  };
  // 달빛(설명 장면에서만 켠다): 마을 전체가 푸르스름하게 보이도록 위에서 비추는 빛
  W.moon = new THREE.DirectionalLight(0xb8c8ff, 0);
  W.moon.position.set(MC - 30, 80, MC - 40);
  W.moon.target.position.set(MC, 0, MC + 10);
  S.add(W.moon, W.moon.target);
  // amount: 0(게임 중) ~ 1(설명 장면). 게임 중에도 길과 지붕이 보일 만큼 옅은 달빛을 남긴다
  W.playMoon = 2.4;
  W.setCinemaLight = (amount, base = W.playMoon) => { W.moon.intensity = base + (2.2 - base) * amount; };
  W.setAmbient = (mode, intensity) => {
    const [a, b] = AMB[mode] || AMB.play;
    W.hemi.color.setHex(a); W.hemi.groundColor.setHex(b);
    W.hemi.intensity = intensity;
  };

  // ---------------------------------------------------------------- 땅
  const outSize = 520 + GROW * 2;
  const out = new THREE.Mesh(new THREE.PlaneGeometry(outSize, outSize), A.lambert(0x5a4a3a, { map: A.texRep(TX.forestFloor(), 90 * outSize / 520, 90 * outSize / 520) }));
  out.rotation.x = -Math.PI / 2; out.position.set(MC, -0.02, MC);
  L('ground_outer');
  S.add(out);
  const dirt = TX.dirt();
  let dirtMap = dirt;
  if (SC !== 1) { dirtMap = dirt.clone(); dirtMap.repeat.copy(dirt.repeat).multiplyScalar(SC); dirtMap.needsUpdate = true; } // 큰 맵에서도 흙 무늬 크기가 같게
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MS, MS), A.lambert(0x9a8670, { map: dirtMap }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(MC, 0, MC);
  L('ground_village');
  S.add(ground);
  W.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const shp = new THREE.Shape(M.FOREST_POLY.map(([x, y]) => new THREE.Vector2(x, -y)));
  const forestMat = A.lambert(0xa09080, { map: A.texRep(TX.forestFloor(), 0.12, 0.12) });
  const forest = new THREE.Mesh(new THREE.ShapeGeometry(shp), forestMat);
  forest.rotation.x = -Math.PI / 2; forest.position.y = 0.004;
  L('forest_floor_north');
  S.add(forest);
  const Y = M.YARD;
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(Y.x1 - Y.x0, Y.y1 - Y.y0), A.lambert(0xa89478, { map: TX.yardTex() }));
  yard.rotation.x = -Math.PI / 2; yard.position.set((Y.x0 + Y.x1) / 2, 0.006, (Y.y0 + Y.y1) / 2);
  L('yard_central');
  S.add(yard);
  // 길
  const pathMat = A.lambert(0xb4a088, { map: TX.pathTex() });
  L('path_strips');
  S.add(A.segmentMesh(M.PATHS.flatMap(A.polySegs), M.PATH_WIDTH, 0.01, 0.008, pathMat, 2.4));
  L('path_joints');
  S.add(A.instanced(new THREE.CircleGeometry(M.PATH_WIDTH / 2, 14).rotateX(-Math.PI / 2), A.lambert(0xb4a088, { map: A.texRep(TX.pathTex(), 0.5, 0.5) }), M.PATHS.flatMap(p => p), ([x, y]) => ({ x, y: 0.019, z: y })));
  // 개울(흐르는 물결)
  const waterTex = A.texRep(TX.waterTex(), 1, 1);
  const water = new THREE.MeshPhongMaterial({ color: 0x9fb8c8, map: waterTex, emissive: 0x02060a, specular: 0x3a4a58, shininess: 70 });
  W.waterTex = waterTex;
  const st = M.STREAM.points;
  L('stream_water');
  S.add(A.segmentMesh(A.polySegs(st), M.STREAM.width, 0.02, -0.02, water, 4));
  L('stream_water_joints');
  S.add(A.instanced(new THREE.CircleGeometry(M.STREAM.width / 2, 18).rotateX(-Math.PI / 2), water, st, ([x, y]) => ({ x, y: 0.005, z: y })));
  // 개울가 돌
  const bankStones = [];
  const st0 = st[0][1];
  for (let i = 0; i < Math.round(70 * SC); i++) {
    const y = st0 + rnd() * (MS - st0), side = rnd() < 0.5 ? -1 : 1;
    bankStones.push([M.streamXAt(y) + side * (M.STREAM.width / 2 + 0.1 + rnd() * 0.4), y, 0.2 + rnd() * 0.35, rnd()]);
  }
  L('stream_bank_stone');
  S.add(A.instanced(A.rockGeometry(9, 1, 0.3), A.lambert(0x6a6862, { map: TX.stoneTex() }), bankStones, ([x, y, s, r]) => ({ x, y: s * 0.3, z: y, sx: s * 1.3, sy: s * 0.7, sz: s, ry: r * 6 })));
  // 개울 동쪽(갈 수 없는 곳)
  const eastShape = new THREE.Shape([new THREE.Vector2(M.streamXAt(st0) + 2.6, -st0), ...st.map(([x, y]) => new THREE.Vector2(x + 2.6, -y)), new THREE.Vector2(MS + 10, -MS), new THREE.Vector2(MS + 10, -st0)]);
  const east = new THREE.Mesh(new THREE.ShapeGeometry(eastShape), forestMat);
  east.rotation.x = -Math.PI / 2; east.position.y = 0.012;
  L('ground_east_of_stream');
  S.add(east);

  // ---------------------------------------------------------------- 소나무
  const trees = [
    ...M.generateForestTrees(seed).map(tr => ({ x: tr.x, y: tr.y, s: tr.s, r: tr.r })),
    ...M.EDGE_TREES.map(([x, y]) => ({ x, y, s: 0.9 + rnd() * 0.3, r: rnd() })),
  ];
  const ring = Math.round((high ? 60 : 40) * SC);
  for (let i = 0; i < ring; i++) {
    const side = i % 4, k = rnd() * (MS + 30) - 15, d = 3 + rnd() * (high ? 30 : 18);
    const x = side === 0 ? k : side === 1 ? MS + d : side === 2 ? k : -d;
    const y = side === 0 ? -d : side === 1 ? k : side === 2 ? MS + d : k;
    if (side === 1 && y > st0 && y < MS) continue; // 개울 쪽은 아래에서 따로
    trees.push({ x, y, s: 0.8 + rnd() * 0.7, r: rnd() });
  }
  for (let i = 0; i < Math.round(12 * SC); i++) {
    const y = st0 + 3 + rnd() * (MS - st0 + 10), x = M.streamXAt(Math.min(y, MS)) + 5 + rnd() * 18;
    trees.push({ x, y, s: 0.8 + rnd() * 0.5, r: rnd() });
  }
  W.treeCount = trees.length;
  const trunkMat = A.lambert(0xb08a6c, { map: TX.bark() });
  L('pine_trunk');
  S.add(A.instanced(new THREE.CylinderGeometry(0.14, 0.32, 1, 7).translate(0, 0.5, 0), trunkMat, trees,
    tr => ({ x: tr.x, y: 0, z: tr.y, sx: tr.s, sy: (4.2 + tr.r * 1.6) * tr.s, sz: tr.s, rx: (tr.r - 0.5) * 0.16, rz: (tr.r * 7 % 1 - 0.5) * 0.16 })));
  const clumps = [];
  for (const tr of trees) {
    const h = (4.2 + tr.r * 1.6) * tr.s;
    const n = 4;
    for (let k = 0; k < n; k++) {
      const a = tr.r * 20 + k * 2.1, d = k === 0 ? 0 : (0.9 + (k * 0.37 % 1) * 0.7) * tr.s;
      clumps.push({ x: tr.x + Math.cos(a) * d, y: h - 0.4 * k * tr.s + 0.3, z: tr.y + Math.sin(a) * d, s: tr.s * (k === 0 ? 1.9 : 1.4), r: (tr.r + k * 0.13) % 1 });
    }
  }
  L('pine_canopy_clump');
  const clumpCol = (c, i, col) => col.setRGB(0.07 + c.r * 0.04, 0.13 + c.r * 0.06, 0.09 + c.r * 0.03);
  S.add(A.instanced(A.rockGeometry(13, 1, 0.16), F.lumpMaterial(0xffffff, { soft: 0.75, scale: 3.2 }), clumps,
    c => ({ x: c.x, y: c.y, z: c.z, sx: c.s, sy: c.s * 0.48, sz: c.s * 0.9, ry: c.r * 6 }), clumpCol));
  if (high) {
    L('pine_needle_cards');
    S.add(F.leafCards(clumps.map(c => ({ x: c.x, y: c.y, z: c.z, sx: c.s, sy: c.s * 0.48, sz: c.s * 0.9, c: clumpCol(c, 0, new THREE.Color()) || null })),
      { pine: true, perArea: 1.6, size: 0.9, seed: seed + 5 }));
  }

  // ---------------------------------------------------------------- 건물
  for (const b of M.BUILDINGS) { L('building_' + b.key); S.add(A.mergeByMaterial(A.makeBuilding(b))); }
  L('paper_window');
  W.paperWindows = M.BUILDINGS.filter(b => b.key === 'seodang' || b.key === 'sarang').map(b => { const w = A.makePaperWindow(b); S.add(w); return w; });

  // ---------------------------------------------------------------- 담장
  const wallSegs = M.WALLS.filter(w => w.kind === 'wall').flatMap(w => A.polySegs(w.pts));
  const ws = M.WALL_SPEC.wall;
  L('clay_wall');
  S.add(A.segmentMesh(wallSegs, ws.t, ws.h, 0, A.lambert(0xffffff, { map: TX.stoneClay() }), 2.2, ws.t));
  L('clay_wall_roof');
  S.add(A.instanced(A.prismGeometry(), A.lambert(0x3a3c42, { side: THREE.DoubleSide }), wallSegs, ([ax, ay, bx, by]) => ({
    x: (ax + bx) / 2, y: ws.h, z: (ay + by) / 2, ry: -Math.atan2(by - ay, bx - ax), sx: Math.hypot(bx - ax, by - ay) + 0.9, sy: 0.38, sz: ws.t + 0.55,
  })));
  const stoneSegs = M.WALLS.filter(w => w.kind === 'stone').flatMap(w => A.polySegs(w.pts));
  L('stone_wall');
  S.add(A.segmentMesh(stoneSegs, M.WALL_SPEC.stone.t, M.WALL_SPEC.stone.h, 0, A.lambert(0xffffff, { map: TX.drystone() }), 2.0, M.WALL_SPEC.stone.t));
  // 낮은 싸리 울타리(장식)
  const fenceSegs = A.polySegs(M.FENCE);
  const twig = A.lambert(0x6a5238, { map: TX.wood() });
  L('fence_rail_top');
  S.add(A.segmentMesh(fenceSegs, 0.05, 0.05, 0.75, twig));
  L('fence_rail_low');
  S.add(A.segmentMesh(fenceSegs, 0.05, 0.05, 0.4, twig));
  const posts = [];
  for (const [ax, ay, bx, by] of fenceSegs) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 0.6);
    for (let i = 0; i < n; i++) posts.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n, rnd()]);
  }
  L('fence_post');
  S.add(A.instanced(new THREE.CylinderGeometry(0.025, 0.03, 1, 4), twig, posts, ([x, y, r]) => ({ x, y: 0.45, z: y, sy: 0.85 + r * 0.2, rz: (r - 0.5) * 0.1 })));

  // ---------------------------------------------------------------- 당산나무(느티나무, 금줄과 오색천)
  const D = M.DANGSAN;
  const dg = new THREE.Group(); dg.position.set(D.x, 0, D.y);
  const dTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, 5, 12), A.lambert(0x9a7a60, { map: A.texRep(TX.bark(), 3, 2) }));
  dTrunk.position.y = 2.5; dg.add(dTrunk);
  const branchGeo = new THREE.CylinderGeometry(0.12, 0.35, 4.2, 7).translate(0, 2.1, 0);
  for (let i = 0; i < 6; i++) {
    const br = new THREE.Mesh(branchGeo, dTrunk.material);
    br.position.y = 4.2; br.rotation.set(0.8 + (i % 2) * 0.25, i * 1.05, 0, 'YXZ');
    dg.add(br);
  }
  const crownGeo = A.rockGeometry(17, 2, 0.14);
  const crowns = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, d = i === 0 ? 0 : 2 + (i % 3) * 1.1;
    const cm = new THREE.Mesh(crownGeo, F.lumpMaterial(0x1a3020, { soft: 0.8, scale: 2.2 }));
    cm.position.set(Math.cos(a) * d, 6.6 + (i % 4) * 0.5 - d * 0.25, Math.sin(a) * d);
    cm.scale.set(2.4, 1.3, 2.4);
    dg.add(cm);
    crowns.push({ x: D.x + cm.position.x, y: cm.position.y, z: D.y + cm.position.z, sx: 2.4, sy: 1.3, sz: 2.4, c: new THREE.Color(0x1a3020) });
  }
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.045, 6, 28), A.lambert(0xd8ccae, { emissive: 0x15130e }));
  rope.rotation.x = Math.PI / 2; rope.position.y = 1.7; dg.add(rope);
  const clothTex = TX.clothTex();
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.55), new THREE.MeshLambertMaterial({ map: clothTex, side: THREE.DoubleSide }));
    strip.geometry = strip.geometry.clone();
    const uv = strip.geometry.attributes.uv;
    const u = (i % 5 + 0.5) / 5;
    for (let k = 0; k < uv.count; k++) uv.setX(k, u);
    strip.position.set(Math.cos(a) * 0.9, 1.45, Math.sin(a) * 0.9);
    strip.rotation.y = -a + Math.PI / 2;
    dg.add(strip);
  }
  const altar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.8), A.lambert(0x8a8478, { map: TX.stoneTex() }));
  altar.position.set(0, 0.2, 1.6); dg.add(altar);
  L('dangsan_tree');
  S.add(A.mergeByMaterial(dg));
  if (high) { L('dangsan_leaf_cards'); S.add(F.leafCards(crowns, { perArea: 1.1, size: 0.75, seed: seed + 13 })); }

  // ---------------------------------------------------------------- 호식총 터
  const Sh = M.SHRINE;
  const mound = new THREE.Mesh(new THREE.SphereGeometry(Sh.mound, 22, 10, 0, TAU, 0, Math.PI / 2), A.lambert(0xffffff, { map: A.texRep(TX.drystone(), 4, 2) }));
  mound.scale.y = 0.62; mound.position.set(Sh.x, 0, Sh.y);
  L('shrine_mound');
  S.add(mound);
  const stones = [];
  for (let i = 0; i < Sh.stones; i++) stones.push([Sh.x + Math.cos(i / Sh.stones * TAU) * Sh.ring, Sh.y + Math.sin(i / Sh.stones * TAU) * Sh.ring, i]);
  L('shrine_ring_stone');
  S.add(A.instanced(A.rockGeometry(21, 1, 0.3), A.lambert(0x8a8880, { map: TX.stoneTex() }), stones, ([x, y, i]) => ({ x, y: 0.22, z: y, ry: i, sx: 0.42, sy: 0.32, sz: 0.38 })));
  // 돌무덤 위 쌓인 작은 돌
  const pile = [];
  for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = rnd() * Sh.mound * 0.8; pile.push([Sh.x + Math.cos(a) * d, Sh.y + Math.sin(a) * d, d, rnd()]); }
  L('shrine_pile_stone');
  S.add(A.instanced(A.rockGeometry(22, 1, 0.3), A.lambert(0x7a7872, { map: TX.stoneTex() }), pile, ([x, y, d, r]) => ({ x, y: Sh.mound * 0.62 * Math.sqrt(Math.max(0, 1 - (d / Sh.mound) ** 2)) + 0.05, z: y, sx: 0.25 + r * 0.15, sy: 0.18, sz: 0.22, ry: r * 6 })));
  W.ritualRing = new THREE.Mesh(new THREE.RingGeometry(Sh.radius - 0.15, Sh.radius, 64), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  W.ritualRing.rotation.x = -Math.PI / 2; W.ritualRing.position.set(Sh.x, 0.03, Sh.y);
  L('ritual_ring');
  S.add(W.ritualRing);

  // ---------------------------------------------------------------- 우물(두레박 틀)
  const Wl = M.WELL;
  const well = new THREE.Mesh(new THREE.CylinderGeometry(Wl.r, Wl.r + 0.12, 0.85, 20, 1, true), A.lambert(0xffffff, { map: A.texRep(TX.drystone(), 3, 0.6), side: THREE.DoubleSide }));
  well.position.set(Wl.x, 0.42, Wl.y);
  const wellIn = new THREE.Mesh(new THREE.CircleGeometry(Wl.r - 0.05, 20), new THREE.MeshPhongMaterial({ color: 0x050a0e, shininess: 90, specular: 0x334455 }));
  wellIn.rotation.x = -Math.PI / 2; wellIn.position.set(Wl.x, 0.3, Wl.y);
  L('well');
  S.add(well, wellIn);
  const woodM = A.lambert(0x7a5a40, { map: TX.wood() });
  L('well_post');
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), woodM); p.position.set(Wl.x + sx * (Wl.r + 0.2), 1.1, Wl.y); S.add(p); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, Wl.r * 2 + 0.6, 8), woodM);
  L('well_crossbar');
  bar.rotation.z = Math.PI / 2; bar.position.set(Wl.x, 2.05, Wl.y); S.add(bar);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.25, 10), woodM);
  L('well_bucket');
  bucket.position.set(Wl.x + 0.3, 1.2, Wl.y); S.add(bucket);

  // ---------------------------------------------------------------- 서당 단서판, 장승
  L('clue_board');
  const clue = A.makeClueBoard(); clue.position.set(M.CLUE.x, 0, M.CLUE.y); clue.rotation.y = Math.PI; S.add(clue);
  const [j1, j2] = M.JANGSEUNG;
  L('jangseung_cheonha');
  const js1 = A.makeJangseung('天下大將軍'); js1.position.set(j1[0], 0, j1[1]); S.add(js1);
  L('jangseung_jiha');
  const js2 = A.makeJangseung('地下女將軍'); js2.position.set(j2[0], 0, j2[1]); S.add(js2);

  // ---------------------------------------------------------------- 호랑이 굴
  // 굴 두 곳(북동쪽, 북서쪽)
  const rockMat = A.lambert(0x8a8478, { map: A.texRep(TX.stoneTex(), 3, 3), side: THREE.DoubleSide });
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const Cv of M.CAVES) {
    const dome = new THREE.Mesh(A.rockGeometry(seed + 5 + Cv.id * 7, 3, 0.12), rockMat);
    dome.scale.set(Cv.rock, Cv.rock * 0.78, Cv.rock); dome.position.set(Cv.x, -0.6, Cv.y);
    L('cave_rock_dome');
    S.add(dome);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.0, 28, 0, Math.PI), holeMat);
    hole.position.set(Cv.x, 0.02, Cv.y + Cv.rock + 0.15);
    L('cave_entrance_hole');
    S.add(hole);
    const boulders = [];
    for (let i = 0; i < 14; i++) { const a = Math.PI * 0.15 + rnd() * Math.PI * 1.7 - Math.PI; const d = Cv.rock + 0.8 + rnd() * 2; boulders.push([Cv.x + Math.cos(a) * d, Cv.y + Math.sin(a) * d, 0.5 + rnd() * 1.1, rnd()]); }
    L('cave_boulder');
    S.add(A.instanced(A.rockGeometry(31, 1, 0.3), rockMat, boulders, ([x, y, s, r]) => ({ x, y: s * 0.35, z: y, sx: s, sy: s * 0.75, sz: s * 0.9, ry: r * 6 })));
    // 짐승 뼈처럼 흩어진 흰 돌(구출 구역 경계 점선)
    const dashes = [];
    for (let i = 0; i < 44; i++) dashes.push(i / 44 * TAU);
    L('cave_rescue_zone_dash');
    S.add(A.instanced(new THREE.BoxGeometry(0.6, 0.03, 0.12), new THREE.MeshBasicMaterial({ color: 0x8a8370 }), dashes, a => ({ x: Cv.x + Math.cos(a) * Cv.zone, y: 0.03, z: Cv.y + Math.sin(a) * Cv.zone, ry: -a + Math.PI / 2 })));
  }

  // ---------------------------------------------------------------- 숨을 곳
  const lumps = [];
  M.BUSHES.forEach(([x, y, n, spread], bi) => {
    const r2 = M.mulberry32(seed + bi * 977);
    for (let i = 0; i < n + 2; i++) {
      const a = r2() * TAU, d = r2() * spread * 0.45;
      lumps.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: (i < n ? 1.0 + r2() * 0.7 : 0.6 + r2() * 0.3), c: r2() });
    }
  });
  L('bush_lump');
  const lumpCol = (l, i, c) => c.setRGB(0.04 + l.c * 0.03, 0.085 + l.c * 0.045, 0.05 + l.c * 0.02);
  S.add(A.instanced(A.rockGeometry(41, 2, 0.18), F.lumpMaterial(0xffffff, { soft: 0.7, scale: 4.5 }), lumps,
    l => ({ x: l.x, y: l.r * 0.5, z: l.y, sx: l.r, sy: l.r * 0.78, sz: l.r, ry: l.x }), lumpCol));
  if (high) {
    L('bush_leaf_cards');
    S.add(F.leafCards(lumps.map(l => ({ x: l.x, y: l.r * 0.5, z: l.y, sx: l.r, sy: l.r * 0.78, sz: l.r, c: lumpCol(l, 0, new THREE.Color()) })),
      { perArea: 5.5, size: 0.6, seed: seed + 9, maxCards: 12000 }));
  }
  const hayMat = A.lambert(0xd8c49a, { map: A.texRep(TX.thatch(), 2, 1) });
  L('haystack');
  S.add(A.instanced(new THREE.LatheGeometry([[0, 2.0], [0.5, 1.85], [1.0, 1.3], [M.HAY_RADIUS, 0.6], [1.15, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 14), hayMat, M.HAYSTACKS, ([x, y]) => ({ x, y: 0, z: y, ry: x })));
  L('haystack_rope');
  S.add(A.instanced(new THREE.TorusGeometry(0.75, 0.04, 4, 16).rotateX(Math.PI / 2), A.lambert(0x3a2c18), M.HAYSTACKS, ([x, y]) => ({ x, y: 1.55, z: y })));
  const jars = [];
  M.JANGDOK.forEach(([x, y], ji) => {
    const r2 = M.mulberry32(seed + 31 + ji);
    for (let i = 0; i < 6; i++) jars.push({ x: x + (i % 3 - 1) * 0.95 + (r2() - 0.5) * 0.15, y: y + (Math.floor(i / 3) - 0.5) * 1.0, s: 0.8 + r2() * 0.45 });
  });
  const onggi = new THREE.MeshPhongMaterial({ color: 0x3a2618, specular: 0x4a3a30, shininess: 45 });
  L('onggi_jar');
  S.add(A.instanced(A.onggiGeometry(), onggi, jars, j => ({ x: j.x, y: 0.12, z: j.y, sx: j.s, sy: j.s, sz: j.s })));
  L('onggi_lid');
  S.add(A.instanced(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 16), onggi, jars, j => ({ x: j.x, y: 0.12 + 0.88 * j.s, z: j.y, sx: j.s, sz: j.s })));
  // 장독대 받침돌
  L('jangdok_base');
  S.add(A.instanced(new THREE.BoxGeometry(3.4, 0.12, 2.4), A.lambert(0x8a8478, { map: TX.stoneTex() }), M.JANGDOK, ([x, y]) => ({ x, y: 0.06, z: y })));

  // ---------------------------------------------------------------- 풀
  if (high) {
    const blades = [];
    const inRect = (x, y, x0, y0, x1, y1, m = 0) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
    const gr = M.mulberry32(seed + 99);
    // 풀은 넓이만큼 늘리되 너무 많아지지 않게 상한(큰 맵은 조금 성기게)
    const nBlades = Math.round(3600 * Math.min(SC * SC, 3));
    for (let tries = 0; blades.length < nBlades && tries < nBlades * 9; tries++) {
      const x = gr() * MS, y = gr() * MS;
      if (x > M.streamXAt(Math.max(y, st0)) - 3) continue;
      if (inRect(x, y, Y.x0, Y.y0, Y.x1, Y.y1, -2) && gr() < 0.85) continue;
      if (M.BUILDINGS.some(b => inRect(x, y, b.x, b.y, b.x + b.w, b.y + b.h + 1.6, 0.6))) continue;
      let onPath = false;
      for (const p of M.PATHS) { for (let i = 0; i < p.length - 1; i++) if (M.distToSeg(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]).d < 1.5) { onPath = true; break; } if (onPath) break; }
      if (onPath && gr() < 0.9) continue;
      blades.push({ x, y, s: 0.5 + gr() * 0.9, r: gr() });
    }
    const grassMat = new THREE.MeshLambertMaterial({ map: TX.grassTex(), alphaTest: 0.35, side: THREE.DoubleSide, color: 0x5e6a42 });
    W.grassUniform = { value: 0 };
    grassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = W.grassUniform;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        transformed.x += sin(uTime * 1.1 + ph) * 0.07 * uv.y;
        transformed.z += cos(uTime * 0.8 + ph) * 0.05 * uv.y;`);
    };
    L('grass_blade');
    S.add(A.instanced(A.grassGeometry(), grassMat, blades, b => ({ x: b.x, y: 0, z: b.y, sx: b.s, sy: b.s * (0.7 + b.r * 0.6), sz: b.s, ry: b.r * 6 }),
      (b, i, c) => c.setRGB(0.55 + b.r * 0.3, 0.6 + b.r * 0.25, 0.45)));
  }

  // ---------------------------------------------------------------- 낮게 깔린 안개(카메라를 향하는 부드러운 덩어리)
  W.mists = [];
  if (high) {
    const mt = TX.mistTex();
    // 한쪽에 몰리지 않게 격자에 고르게 흩어 놓는다(6x6 칸마다 하나, 칸 안에서만 조금 어긋남)
    const mg = Math.round(6 * SC), cell = MS / mg;
    for (let i = 0; i < mg * mg; i++) {
      const base = 0.06 + rnd() * 0.03;
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, color: 0x5a6680, transparent: true, opacity: base, depthWrite: false, fog: true }));
      const sz = 12 + rnd() * 8;
      m.scale.set(sz, sz * 0.3, 1);
      const cx = (i % mg) * cell * 1.08 - 12 + rnd() * 14, cz = Math.floor(i / mg) * cell * 1.08 - 12 + rnd() * 14;
      m.position.set(cx, 0.6 + rnd() * 0.6, cz);
      m.userData = { vx: (rnd() - 0.5) * 0.25, vz: (rnd() - 0.5) * 0.25, base };
      L('mist_sprite');
      S.add(m);
      W.mists.push(m);
    }
  }

  // ---------------------------------------------------------------- 떠도는 혼불(굴, 호식총, 당산나무 근처)
  const wispPos = [], wispBase = [];
  const centers = [...M.CAVES.map(c => [c.x, c.y + 4, 14]), [Sh.x, Sh.y, 8], [D.x, D.y, 7], [...M.mapPoint(36, 22), 8], [...M.mapPoint(100, 30), 10]];
  for (const [cx, cy, n] of centers) for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = 1 + rnd() * 6;
    wispBase.push(cx + Math.cos(a) * d, 0.6 + rnd() * 2.6, cy + Math.sin(a) * d, rnd() * TAU);
    wispPos.push(0, 0, 0);
  }
  const wispGeo = new THREE.BufferGeometry();
  wispGeo.setAttribute('position', new THREE.Float32BufferAttribute(wispPos, 3));
  const wisps = new THREE.Points(wispGeo, new THREE.PointsMaterial({ map: A.glowTexture(), color: 0x9fc4ff, size: 0.35, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  L('wisps');
  S.add(wisps);
  W.wisps = { pts: wisps, base: wispBase };

  // ---------------------------------------------------------------- 등불
  // 등불 빛(PointLight)은 많으면 모든 재질이 느려지므로, 큰 맵에서는 빛을 LAMP_LIGHTS개만 두고
  // 카메라에서 가까운 켜진 등불로 옮겨 단다(먼 등불은 등갓의 빛 번짐만 보인다).
  const LAMP_LIGHTS = 8;
  W.lamps = M.LAMPS.map(([x, y], i) => {
    L('lamp_post');
    const g = A.makeLampModel(); g.position.set(x, 0, y); g.rotation.y = i * 1.3; S.add(g);
    g.updateMatrixWorld(true);
    return { g, at: g.localToWorld(new THREE.Vector3(0.42, M.LAMP_HEIGHT + 0.12, 0)), light: null, on: true };
  });
  const lampPool = Array.from({ length: Math.min(LAMP_LIGHTS, W.lamps.length) }, (_, i) => {
    const light = new THREE.PointLight(A.COLORS.lamp, A.COLORS.lampPower, 10, 1.3);
    L('lamp_light');
    S.add(light);
    if (W.lamps.length <= LAMP_LIGHTS) { W.lamps[i].light = light; light.position.copy(W.lamps[i].at); }
    return light;
  });
  const pooled = W.lamps.length > LAMP_LIGHTS;
  let lampPickAt = -1;
  const pickLampLights = (cam) => {
    const lit = W.lamps.filter(l => l.on).map(l => [l, (l.at.x - cam.x) ** 2 + (l.at.z - cam.z) ** 2]).sort((a, b) => a[1] - b[1]);
    for (const l of W.lamps) l.light = null;
    lampPool.forEach((light, i) => {
      const e = lit[i];
      if (e) { light.position.copy(e[0].at); light.intensity = A.COLORS.lampPower; e[0].light = light; } else light.intensity = 0;
    });
  };
  W.setLamp = (i, on) => {
    const L = W.lamps[i];
    L.on = on;
    if (L.light && !pooled) L.light.intensity = on ? A.COLORS.lampPower : 0;
    L.g.userData.box.material = on ? L.g.userData.capMat : L.g.userData.offMat;
    L.g.userData.glow.visible = on;
    lampPickAt = -1;
  };

  // ---------------------------------------------------------------- 도구, 도깨비불(가짜 도구)
  L('tool_model');
  W.toolObjs = M.TOOLS.map((tool) => { const g = A.makeToolModel(tool.key); g.visible = false; S.add(g); return g; });
  // 돌무더기(사람이 돌을 다시 채우는 곳): 쌓인 돌(full)과, 비었을 때도 남는 바닥 돌(base)
  L('stone_piles');
  {
    const pileMat = A.lambert(0xa29d92, { map: TX.stoneTex() });
    const baseMat = A.lambert(0x77736b, { map: TX.stoneTex() });
    const geos = [A.rockGeometry(51, 2, 0.22), A.rockGeometry(52, 2, 0.25), A.rockGeometry(53, 2, 0.2)];
    W.pileObjs = (M.STONE_PILES || []).map((q, i) => {
      const r = M.mulberry32(9000 + i * 31);
      const full = new THREE.Group(), base = new THREE.Group();
      const put = (grp, mat, x, y, z, s, sy) => { const m = new THREE.Mesh(geos[Math.floor(r() * 3)], mat); m.position.set(x, y, z); m.scale.set(s, s * sy, s * (0.8 + r() * 0.4)); m.rotation.y = r() * 6; grp.add(m); };
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + r(), d = 0.55 + r() * 0.2; put(base, baseMat, Math.cos(a) * d, 0.05, Math.sin(a) * d, 0.2 + r() * 0.08, 0.5); }
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + r(), d = 0.3 + r() * 0.15; put(full, pileMat, Math.cos(a) * d, 0.12, Math.sin(a) * d, 0.17 + r() * 0.06, 0.75); }
      for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + r(), d = 0.12 + r() * 0.08; put(full, pileMat, Math.cos(a) * d, 0.3, Math.sin(a) * d, 0.15 + r() * 0.04, 0.75); }
      put(full, pileMat, 0, 0.45, 0, 0.14, 0.8);
      const g = new THREE.Group();
      const fm = A.mergeByMaterial(full), bm = A.mergeByMaterial(base);
      g.add(fm, bm);
      g.position.set(q.x, 0, q.y);
      g.userData.full = fm;
      S.add(g);
      return g;
    });
    W.setPile = (i, on) => { const g = W.pileObjs[i]; if (g) g.userData.full.visible = on; };
  }
  W.wispObjs = Array.from({ length: C.WISP_COUNT }, (_, i) => {
    const g = A.makeToolModel(M.TOOLS[(i * 2 + 1) % M.TOOLS.length].key);
    const blue = A.glowSprite(0x6fa8ff, 1.2); blue.position.y = 0.35; blue.material.opacity = 0; g.add(blue);
    g.userData.blue = blue; g.visible = false; S.add(g); return g;
  });
  // 금줄 자리 표시(끊긴 동안만)
  W.geumjulObjs = M.GEUMJUL.map(sp => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(C.GEUMJUL_RADIUS - 0.15, C.GEUMJUL_RADIUS, 40), new THREE.MeshBasicMaterial({ color: 0xff6a4a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
    const glow = A.glowSprite(0xff6a4a, 2.2); glow.position.y = 1.6; glow.material.opacity = 0.6; g.add(glow);
    g.position.set(sp.x, 0, sp.y); g.visible = false; g.userData = { ring, glow }; S.add(g); return g;
  });

  // ---------------------------------------------------------------- 매 프레임
  const tmp = new THREE.Vector3();
  W.setDawn = (frac) => {
    const k = Math.pow(frac, 1.6) * 0.8;
    const hz = A.COLORS.sky0.clone().lerp(A.COLORS.sky1, k);
    skyMat.uniforms.uHorizon.value.copy(hz);
    skyMat.uniforms.uZenith.value.copy(A.COLORS.zenith0).lerp(A.COLORS.zenith1, k);
    skyMat.uniforms.uDawnAmt.value = Math.max(0, (frac - 0.55) / 0.45) * 0.9;
    S.fog.color.copy(hz);
    S.background.copy(hz);
    starMat.opacity = 0.55 * (1 - Math.max(0, (frac - 0.6) / 0.4) * 0.8);
    return k;
  };
  W.update = (t, dt, camera) => {
    sky.position.copy(camera.position);
    if (pooled && (lampPickAt < 0 || t - lampPickAt > 0.5)) { lampPickAt = t; pickLampLights(camera.position); }
    stars.position.copy(camera.position);
    waterTex.offset.y = -t * 0.04;
    if (W.grassUniform) W.grassUniform.value = t;
    F.windTime.value = t;
    for (const m of W.mists) {
      m.position.x += m.userData.vx * dt; m.position.z += m.userData.vz * dt;
      if (m.position.x < -20) m.position.x = MS + 20; if (m.position.x > MS + 20) m.position.x = -20;
      if (m.position.z < -20) m.position.z = MS + 20; if (m.position.z > MS + 20) m.position.z = -20;
      // 가까이 가면 서서히 옅어진다: 안개 덩어리 안으로 들어가 갑자기 뿌옇게 되는 일이 없게
      const d = Math.hypot(m.position.x - camera.position.x, m.position.z - camera.position.z);
      const near = Math.min(1, Math.max(0, (d - 7) / 13));
      m.material.opacity = m.userData.base * near * near * (3 - 2 * near);
    }
    const p = W.wisps.pts.geometry.attributes.position, b = W.wisps.base;
    for (let i = 0; i < p.count; i++) {
      const ph = b[i * 4 + 3];
      p.setXYZ(i, b[i * 4] + Math.sin(t * 0.21 + ph) * 1.4, b[i * 4 + 1] + Math.sin(t * 0.33 + ph * 2) * 0.35, b[i * 4 + 2] + Math.cos(t * 0.17 + ph) * 1.4);
    }
    p.needsUpdate = true;
    for (const w of W.paperWindows) {
      const ph = t / 22 * TAU + w.position.x;
      w.userData.shadow.position.x = Math.sin(ph) * w.userData.w * 0.38;
    }
    void tmp;
  };
  delete scene.add; // 원래 add로 되돌린다
  return W;
}
