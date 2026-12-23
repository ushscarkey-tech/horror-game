// 그믐골 마을을 장면에 세운다. 게임 화면과 타이틀 배경이 같이 쓴다.
import * as THREE from 'three';
import * as M from '/shared/map.js';
import { CONFIG as C } from '/shared/config.js';
import * as A from './assets.js';
import * as TX from './textures.js';
import * as F from './foliage.js';
import { P } from './photo.js';
import { makeGround, rockMaterial, crag, waterMaterial } from './terrain.js';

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

  // ---------------------------------------------------------------- 나무 자리
  function makeTrees() {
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
  return trees;
  }

  // ---------------------------------------------------------------- 하늘
  S.fog = new THREE.FogExp2(A.COLORS.sky0.getHex(), 0.055);
  S.background = A.COLORS.sky0.clone();
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: A.COLORS.zenith0.clone() },
      uHorizon: { value: A.COLORS.sky0.clone() },
      uDawn: { value: A.COLORS.dawn.clone() },
      uDawnAmt: { value: 0 }, uTime: F.windTime, uMoon: { value: 0 }, uHaze: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uDawn; uniform float uDawnAmt, uTime, uMoon, uHaze; varying vec3 vDir;
      float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ return n2(p)*.5+n2(p*2.1+3.)*.27+n2(p*4.3+7.)*.15+n2(p*8.7)*.08; }
      void main(){ float h = vDir.y; vec3 c = mix(uHorizon, uZenith, smoothstep(-0.02 + uHaze * 0.2, 0.55 + uHaze * 0.25, h));
        float east = max(0.0, vDir.x) * 0.7 + 0.3;
        c += uDawn * uDawnAmt * pow(1.0 - clamp(abs(h), 0.0, 1.0), 7.0) * east;
        // 은하수: 비스듬한 띠
        vec3 ax = normalize(vec3(0.55, 0.42, -0.72)); float band = dot(vDir, ax);
        vec2 sp = vec2(atan(vDir.z, vDir.x) * 3.0, vDir.y * 5.0);
        float mw = exp(-band * band * 26.0) * smoothstep(0.02, 0.4, h);
        c += vec3(0.055, 0.062, 0.095) * mw * (0.25 + 1.3 * pow(fb(sp * 2.0 + 11.0), 1.6)) * (1.0 - uDawnAmt * 0.8);
        // 천천히 흐르는 엷은 구름
        vec2 cp = vDir.xz / max(h + 0.12, 0.05) * 0.9 + vec2(uTime * 0.004, uTime * 0.002);
        float cl = smoothstep(0.48, 0.82, fb(cp)) * smoothstep(0.03, 0.3, h);
        c = mix(c, uHorizon * 0.62 + uDawn * uDawnAmt * 0.12, cl * 0.6);
        // 그믐달: 새벽이 가까우면 동쪽 산 위로 가느다란 달이 뜬다
        vec3 md = normalize(vec3(0.93, 0.05 + uMoon * 0.2, 0.36)), mr = normalize(cross(md, vec3(0.,1.,0.))), mu = cross(mr, md);
        vec2 m = vec2(dot(vDir, mr), dot(vDir, mu)) * step(0.0, dot(vDir, md)) + step(dot(vDir, md), 0.0);
        float disc = smoothstep(0.0265, 0.0245, length(m)), bite = smoothstep(0.0265, 0.0285, length(m - vec2(0.0085, 0.0045)));
        c += (vec3(1.0, 0.9, 0.72) * disc * bite * 1.5 + vec3(0.10, 0.09, 0.08) * disc * 0.25 + vec3(0.16, 0.14, 0.12) * exp(-length(m) * 16.0)) * smoothstep(0.0, 0.25, uMoon) * (1.0 - cl * 0.7);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), skyMat);
  sky.renderOrder = 50; // 가려지지 않은 곳만 칠하게 맨 나중에
  L('sky_dome');
  S.add(sky);
  // 별(달 없는 밤). 반짝임 없이 고정
  const starPos = [];
  const sr = M.mulberry32(seed + 77);
  for (let i = 0; i < 1800; i++) {
    const u = sr(), v = sr() * 0.92 + 0.08;
    const th = u * TAU, ph = Math.acos(v);
    starPos.push(Math.sin(ph) * Math.cos(th) * 300, Math.cos(ph) * 300, Math.sin(ph) * Math.sin(th) * 300);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starCol = [];
  for (let i = 0; i < starPos.length / 3; i++) { const b = 0.18 + Math.pow(sr(), 5) * 1.5, w = sr(); starCol.push(b * (0.8 + w * 0.25), b * 0.9, b * (1.15 - w * 0.3)); }
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({ vertexColors: true, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.9, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  L('stars');
  S.add(stars);
  // 산 능선: 두 겹, 안개 너머로 실루엣만
  const ridges = new THREE.Group();
  const mkRidge = (radius, hBase, hVar, depth, seedK, jag) => {
    const n = 900, pos = [], idx = [];
    const r2 = M.mulberry32(seed + seedK);
    const oct = [[3, 1], [7, 0.7], [17, 0.42], [31, 0.25], [67, 0.12]].map(([f, a]) => [f, a, r2() * TAU]);
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      let h = hBase;
      for (const [f, k, p] of oct) h += (1 - Math.abs(Math.sin(a * f * 0.5 + p)) * 1.7) * hVar * k * 0.62;
      // 북쪽(호랑이 굴 쪽)이 더 높고 험하다
      h += Math.max(0, -Math.sin(a)) * hVar * 0.9 + (r2() - 0.5) * jag;
      const x = MC + Math.cos(a) * radius, z = MC + Math.sin(a) * radius;
      pos.push(x, -10, z, x, Math.max(5, h), z);
      if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    // 위는 산 색, 아래로 갈수록 하늘 지평선 색에 묻힌다(먼 산일수록 옅게)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uH: skyMat.uniforms.uHorizon, uK: { value: depth } }, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uH; uniform float uK; varying float vH;
        void main(){ gl_FragColor = vec4(uH * mix(max(0.9, uK), uK, smoothstep(0.0, 44.0, vH)), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    m.userData.k0 = depth;
    ridges.add(m);
    return m;
  };
  W.farRidge = mkRidge(290 + GROW * 0.75, 60 + GROW * 0.12, 26, 0.62, 3, 0.6);
  W.midRidge = mkRidge(235 + GROW * 0.75, 42 + GROW * 0.1, 19, 0.4, 9, 0.9);
  W.nearRidge = mkRidge(180 + GROW * 0.75, 25 + GROW * 0.08, 13, 0.2, 4, 1.8);
  L('mountain_ridges');
  ridges.children.forEach((m, i) => { m.renderOrder = 47 - i; });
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
  W.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const Y = M.YARD, st = M.STREAM.points, st0 = st[0][1];
  // 나무 자리는 땅에 낙엽과 그늘을 그릴 때도 쓴다
  const trees = makeTrees();
  W.treeCount = trees.length;
  L('ground');
  { const gm = makeGround(outSize, trees, high); gm.renderOrder = 40; S.add(gm); }
  // 개울
  const water = waterMaterial();
  L('stream_water');
  S.add(A.segmentMesh(A.polySegs(st), M.STREAM.width, 0.02, -0.004, water, 4));
  L('stream_water_joints');
  S.add(A.instanced(new THREE.CircleGeometry(M.STREAM.width / 2, 18).rotateX(-Math.PI / 2), water, st, ([x, y]) => ({ x, y: 0.014, z: y })));
  const mossMat = A.lambert(0xb8b4aa, P('moss'));
  // 개울가 돌: 큰 돌, 자갈, 물에 잠긴 돌
  const bankStones = [];
  for (let i = 0; i < Math.round((high ? 330 : 120) * SC); i++) {
    const y = st0 + rnd() * (MS - st0), side = rnd() < 0.5 ? -1 : 1, big = rnd() < 0.2, s = big ? 0.3 + rnd() * 0.45 : 0.1 + rnd() * 0.18;
    const d = rnd() < 0.12 ? rnd() * 2 : M.STREAM.width / 2 - 0.25 + rnd() * rnd() * 1.1;
    bankStones.push({ x: M.streamXAt(y) + side * d, y: s * 0.12, z: y, sx: s * 1.25, sy: s * (0.5 + rnd() * 0.3), sz: s, ry: rnd() * 6.28, k: rnd() });
  }
  L('stream_bank_stone');
  S.add(F.rockField(bankStones, mossMat));

  // ---------------------------------------------------------------- 소나무
  // 적송: 굽은 붉은 줄기, 옆으로 뻗은 가지, 층층이 퍼진 솔잎
  const trunkMat = A.lambert(0xd8a888, P('pine', 2, 3, 1.3));
  const bent = [0, 1, 2].map((v) => {
    const g = new THREE.CylinderGeometry(0.5, 1, 1, high ? 10 : 7, 9).translate(0, 0.5, 0), p = g.attributes.position, r2 = M.mulberry32(60 + v);
    const a = r2() * TAU, a2 = a + 1.5 + r2() * 2;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), flare = 1 + Math.pow(1 - y, 8) * 0.75;
      p.setXYZ(i, p.getX(i) * 0.27 * flare + (Math.cos(a) * Math.sin(y * 3.1) * 0.34 + Math.cos(a2) * Math.sin(y * 6.0) * 0.1), y, p.getZ(i) * 0.27 * flare + (Math.sin(a) * Math.sin(y * 3.1) * 0.34 + Math.sin(a2) * Math.sin(y * 6.0) * 0.1));
    }
    g.computeVertexNormals();
    return g;
  });
  const treeH = (tr) => (4.2 + tr.r * 1.6) * tr.s;
  L('pine_trunk');
  bent.forEach((g, v) => { const list = trees.filter((_, i) => i % 3 === v); if (list.length) S.add(A.instanced(g, trunkMat, list, tr => ({ x: tr.x, y: -0.05, z: tr.y, sx: tr.s, sy: treeH(tr) + 0.3, sz: tr.s, ry: tr.r * 17 }))); });
  const clumps = [], boughs = [];
  for (const tr of trees) {
    const h = treeH(tr), n = high ? 6 : 4;
    for (let k = 0; k < n; k++) {
      const a = tr.r * 20 + k * 2.4, d = k === 0 ? 0 : (0.75 + (k * 0.37 % 1) * 1.05) * tr.s, y = h - 0.34 * k * tr.s + 0.35;
      clumps.push({ x: tr.x + Math.cos(a) * d, y, z: tr.y + Math.sin(a) * d, s: tr.s * (k === 0 ? 1.25 : 1.05), r: (tr.r + k * 0.13) % 1 });
      if (k) boughs.push({ x: tr.x, z: tr.y, y: y - 0.55 * tr.s, a, d, s: tr.s });
    }
  }
  L('pine_bough');
  S.add(A.instanced(new THREE.CylinderGeometry(0.03, 0.085, 1, 5).translate(0, 0.5, 0).rotateZ(-Math.PI / 2), trunkMat, boughs, b => ({ x: b.x, y: b.y, z: b.z, ry: -b.a, rz: 0.4, sx: b.d * 1.05, sy: b.s, sz: b.s })));
  L('pine_canopy_clump');
  const clumpCol = (c, i, col) => col.setRGB(0.05 + c.r * 0.025, 0.075 + c.r * 0.03, 0.05 + c.r * 0.02);
  // 솔잎 속의 어두운 덩어리(낮음 품질에서는 이것이 잎이다)
  const core = high ? 0.62 : 1.35;
  S.add(A.instanced(A.rockGeometry(13, 2, 0.16), F.lumpMaterial(0xffffff, { soft: 0.75, scale: 3.2 }), clumps,
    c => ({ x: c.x, y: c.y, z: c.z, sx: c.s * core, sy: c.s * core * 0.46, sz: c.s * core * 0.9, ry: c.r * 6 }), clumpCol));
  L('pine_needle_cards');
  S.add(F.pineSprays(clumps, { per: high ? 17 : 6, seed: seed + 5 }));

  // ---------------------------------------------------------------- 건물
  for (const b of M.BUILDINGS) { L('building_' + b.key); S.add(A.mergeByMaterial(A.makeBuilding(b))); }
  L('paper_window');
  W.paperWindows = M.BUILDINGS.filter(b => b.key === 'seodang' || b.key === 'sarang').map(b => { const w = A.makePaperWindow(b); S.add(w); return w; });

  // ---------------------------------------------------------------- 담장
  const wallSegs = M.WALLS.filter(w => w.kind === 'wall').flatMap(w => A.polySegs(w.pts));
  const ws = M.WALL_SPEC.wall;
  L('clay_wall');
  S.add(A.segmentMesh(wallSegs, ws.t, ws.h, 0, A.lambert(0xffffff, P('clay', 1, 1, 1.5)), 2.2, ws.t));
  L('clay_wall_roof');
  S.add(A.wallRoof(wallSegs, ws.h, ws.t, high));
  const stoneSegs = M.WALLS.filter(w => w.kind === 'stone').flatMap(w => A.polySegs(w.pts));
  L('stone_wall');
  const wallPhoto = A.lambert(0xf2ece2, P('wall', 1, 1, 1.6));
  S.add(A.segmentMesh(stoneSegs, M.WALL_SPEC.stone.t, M.WALL_SPEC.stone.h, 0, wallPhoto, 1.7, M.WALL_SPEC.stone.t));
  // 돌담 위에 얹은 돌, 담 밑에 받친 돌: 반듯한 상자 윤곽을 지운다
  const along = (segs, step, f) => { for (const [ax, ay, bx, by] of segs) { const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / step); for (let i = 0; i <= n; i++) f(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, Math.atan2(by - ay, bx - ax), -(by - ay) / len, (bx - ax) / len); } };
  const caps = [], wr = M.mulberry32(seed + 71);
  along(stoneSegs, 0.36, (x, y, a, nx, ny) => { for (const sd of [-1, 0, 1]) caps.push({ x: x + nx * sd * 0.3 + (wr() - 0.5) * 0.1, y: M.WALL_SPEC.stone.h + 0.0, z: y + ny * sd * 0.3 + (wr() - 0.5) * 0.1, sx: 0.2 + wr() * 0.1, sy: 0.06 + wr() * 0.05, sz: 0.17 + wr() * 0.07, ry: -a + (wr() - 0.5) * 0.9, k: wr() }); });
  if (high) {
    along(stoneSegs, 0.5, (x, y, a, nx, ny) => { for (const sd of [-1, 1]) caps.push({ x: x + nx * sd * 0.47, y: 0.05, z: y + ny * sd * 0.47, sx: 0.2 + wr() * 0.16, sy: 0.12 + wr() * 0.12, sz: 0.15, ry: -a + (wr() - 0.5), k: wr() }); });
    along(wallSegs, 0.42, (x, y, a, nx, ny) => { for (const sd of [-1, 1]) caps.push({ x: x + nx * sd * 0.24, y: 0.08, z: y + ny * sd * 0.24, sx: 0.2 + wr() * 0.1, sy: 0.16 + wr() * 0.1, sz: 0.1 + wr() * 0.05, ry: -a + (wr() - 0.5) * 0.4, k: wr() }); });
  }
  L('wall_cap_stone');
  S.add(F.rockField(caps, A.lambert(0x9c968c, P('moss'))));
  // 낮은 싸리 울타리(장식)
  const fenceSegs = A.polySegs(M.FENCE);
  const twig = A.lambert(0xa89078, P('wood'));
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
  const dTrunk = new THREE.Mesh(A.oldTrunk(), A.lambert(0xb8a896, P('zelk', 3, 2, 1.6)));
  // 잎 속으로 들어갈수록 그늘져 어둡다
  { const old = dTrunk.material.onBeforeCompile, m = dTrunk.material = dTrunk.material.clone(); m.onBeforeCompile = (sh, r) => {
    old && old.call(m, sh, r);
    sh.vertexShader = 'varying float vBh;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBh = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
    sh.fragmentShader = 'varying float vBh;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix( 1.0, 0.1, smoothstep( 3.2, 5.9, vBh ) );');
  }; m.customProgramCacheKey = () => 'dangsan'; }
  dg.add(dTrunk);
  const branchGeo = A.oldBranch();
  for (let i = 0; i < 14; i++) {
    const br = new THREE.Mesh(branchGeo, dTrunk.material);
    br.position.y = 2.9 + (i % 4) * 0.4; br.scale.set(1 - (i % 3) * 0.2, 0.92 + (i % 3) * 0.1, 1 - (i % 3) * 0.2); br.rotation.set(0.5 + (i % 4) * 0.2, i * 2.4, 0, 'YXZ');
    dg.add(br);
  }
  const crownGeo = A.rockGeometry(17, 2, 0.14);
  const crowns = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, d = i === 0 ? 0 : 2 + (i % 3) * 1.1;
    const cm = new THREE.Mesh(crownGeo, F.lumpMaterial(0x0a120b, { soft: 0.8, scale: 2.2 }));
    cm.position.set(Math.cos(a) * d, 6.6 + (i % 4) * 0.5 - d * 0.25, Math.sin(a) * d);
    cm.scale.set(1.6, 0.75, 1.6); // 겉은 잎 카드가 덮는다
    dg.add(cm);
    crowns.push({ x: D.x + cm.position.x, y: cm.position.y, z: D.y + cm.position.z, sx: 2.4, sy: 1.3, sz: 2.4, c: new THREE.Color(0x1a3020) });
  }
  const rope = new THREE.Mesh(A.ropeRing(0.9, 0.05), A.lambert(0xc8b890, P('thatch', 14, 1)));
  rope.position.y = 1.7; dg.add(rope);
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
  const altar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.8), rockMaterial(0xc8c2b8, 0.5));
  altar.position.set(0, 0.2, 1.6); dg.add(altar);
  L('dangsan_tree');
  S.add(A.mergeByMaterial(dg));
  L('dangsan_leaf_cards'); S.add(F.leafCards(crowns, { perArea: high ? 6.5 : 1.8, size: high ? 0.95 : 1.4, seed: seed + 13, max: 330, round: true }));

  // ---------------------------------------------------------------- 호식총 터
  const Sh = M.SHRINE;
  // 돌무덤: 어두운 속 위에 진짜 돌을 켜켜이 쌓는다
  const mound = new THREE.Mesh(new THREE.SphereGeometry(Sh.mound * 0.95, 22, 10, 0, TAU, 0, Math.PI / 2), A.lambert(0x4a463f, P('wall', 5, 2)));
  mound.scale.y = 0.6; mound.position.set(Sh.x, 0, Sh.y);
  L('shrine_mound');
  S.add(mound);
  const heap = [], hr2 = M.mulberry32(77), rows = high ? 11 : 7;
  for (let j = 0; j < rows; j++) {
    const v = (j + 0.4) / rows * 1.5, rr = Math.cos(v) * Sh.mound * 0.95, hy = Math.sin(v) * Sh.mound * 0.6, sz = 0.42 - j * 0.013 * (11 / rows), n = Math.max(3, Math.round(TAU * rr / (sz * 1.35)));
    for (let i = 0; i < n; i++) { const a = (i + (j % 2) * 0.5 + (hr2() - 0.5) * 0.4) / n * TAU, q = 0.8 + hr2() * 0.5; heap.push({ x: Sh.x + Math.cos(a) * rr, y: hy, z: Sh.y + Math.sin(a) * rr, sx: sz * q, sy: sz * (0.5 + hr2() * 0.3), sz: sz * (0.7 + hr2() * 0.3), ry: -a + 1.57 + (hr2() - 0.5) * 0.7, rx: (hr2() - 0.5) * 0.4, rz: (hr2() - 0.5) * 0.3, k: hr2() }); }
  }
  // 둘레에 세운 돌
  for (let i = 0; i < Sh.stones; i++) { const a = i / Sh.stones * TAU; heap.push({ x: Sh.x + Math.cos(a) * Sh.ring, y: 0.14, z: Sh.y + Math.sin(a) * Sh.ring, sx: 0.34 + hr2() * 0.12, sy: 0.3 + hr2() * 0.22, sz: 0.3, ry: i * 1.7, rz: (hr2() - 0.5) * 0.3, k: hr2() }); }
  L('shrine_heap_stone');
  S.add(F.rockField(heap, mossMat));
  W.ritualRing = new THREE.Mesh(new THREE.RingGeometry(Sh.radius - 0.15, Sh.radius, 64), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  W.ritualRing.rotation.x = -Math.PI / 2; W.ritualRing.position.set(Sh.x, 0.03, Sh.y);
  L('ritual_ring');
  S.add(W.ritualRing);

  // ---------------------------------------------------------------- 우물(두레박 틀)
  const Wl = M.WELL;
  const well = new THREE.Mesh(new THREE.CylinderGeometry(Wl.r, Wl.r + 0.12, 0.85, 20, 1, true), A.lambert(0xe8e2d8, { ...P('wall', 4, 0.5, 1.6), side: THREE.DoubleSide }));
  well.position.set(Wl.x, 0.42, Wl.y);
  const wellIn = new THREE.Mesh(new THREE.CircleGeometry(Wl.r - 0.05, 20), new THREE.MeshPhongMaterial({ color: 0x050a0e, shininess: 90, specular: 0x334455 }));
  wellIn.rotation.x = -Math.PI / 2; wellIn.position.set(Wl.x, 0.3, Wl.y);
  L('well');
  S.add(well, wellIn);
  { const rim = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; rim.push({ x: Wl.x + Math.cos(a) * (Wl.r + 0.02), y: 0.84, z: Wl.y + Math.sin(a) * (Wl.r + 0.02), sx: 0.25, sy: 0.1 + rnd() * 0.05, sz: 0.2, ry: -a + 1.57, k: rnd() }, { x: Wl.x + Math.cos(a + 0.2) * (Wl.r + 0.25), y: 0.03, z: Wl.y + Math.sin(a + 0.2) * (Wl.r + 0.25), sx: 0.3, sy: 0.13, sz: 0.24, ry: a, k: rnd() }); } S.add(F.rockField(rim, mossMat)); }
  const woodM = A.lambert(0xa08468, P('wood'));
  L('well_post');
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), woodM); p.position.set(Wl.x + sx * (Wl.r + 0.2), 1.1, Wl.y); S.add(p); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, Wl.r * 2 + 0.6, 8), woodM);
  L('well_crossbar');
  bar.rotation.z = Math.PI / 2; bar.position.set(Wl.x, 2.05, Wl.y); S.add(bar);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.25, 10), woodM);
  L('well_bucket');
  bucket.position.set(Wl.x + 0.3, 1.2, Wl.y); S.add(bucket);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 5), A.lambert(0xa08c64)); cord.position.set(Wl.x + 0.3, 1.68, Wl.y); S.add(cord);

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
  const rockMat = rockMaterial(0x9a9488, 0.3);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const Cv of M.CAVES) {
    const fz = Cv.y + Cv.rock + 0.15; // 입구 면
    const cg = crag(seed + 5 + Cv.id * 7, high ? 30 : 12), cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i) * Cv.rock, y = cp.getY(i) * Cv.rock * 0.78 - 0.6, z = cp.getZ(i) * Cv.rock;
      // 입구 둘레는 뒤로 물러나 아가리처럼 파인다
      const e = Math.hypot(x, y * 0.95); if (z > 0 && e < 3.1) z = Math.min(z, Cv.rock - 0.1 - (e < 2.1 ? 0.5 : 0.15));
      cp.setXYZ(i, x, Math.max(y, -0.3), z);
    }
    cg.computeVertexNormals();
    const dome = new THREE.Mesh(cg, rockMat);
    dome.position.set(Cv.x, 0, Cv.y);
    L('cave_rock_dome');
    S.add(dome);
    // 굴 속: 안으로 갈수록 캄캄해지는 통로
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.0, 28, 0, Math.PI), holeMat);
    hole.position.set(Cv.x, 0.02, fz);
    L('cave_entrance_hole');
    S.add(hole);
    const boulders = [];
    // 입구 테두리 바위(이빨처럼 아래로 삐죽한 돌 몇 개)
    for (let i = 0; i <= 13; i++) { const a = Math.PI * i / 13, d = 2.12 + rnd() * 0.2, s = 0.5 + rnd() * 0.35; boulders.push({ x: Cv.x + Math.cos(a) * d, y: Math.sin(a) * d + 0.05, z: fz + 0.02, sx: s, sy: s * 0.8, sz: s * 0.65, ry: rnd() * 6, rz: a, k: rnd() }); }
    for (let i = 0; i < 5; i++) boulders.push({ x: Cv.x - 1.05 + i * 0.52, y: 1.72 - Math.abs(i - 2) * 0.2, z: fz + 0.1, sx: 0.12, sy: 0.3 + rnd() * 0.25, sz: 0.13, rz: Math.PI, ry: rnd() * 6, k: rnd() });
    for (let i = 0; i < 16; i++) { const a = Math.PI * 0.15 + rnd() * Math.PI * 1.7 - Math.PI, d = Cv.rock + 0.7 + rnd() * 2, s = 0.45 + rnd() * 1.0; boulders.push({ x: Cv.x + Math.cos(a) * d, y: s * 0.25, z: Cv.y + Math.sin(a) * d, sx: s, sy: s * 0.72, sz: s * 0.9, ry: rnd() * 6, k: rnd() }); }
    L('cave_boulder');
    S.add(F.rockField(boulders, rockMat));
    // 짐승 뼈처럼 흩어진 흰 돌(구출 구역 경계 점선)
    const dashes = [];
    for (let i = 0; i < 60; i++) dashes.push(i / 60 * TAU);
    L('cave_rescue_zone_dash');
    S.add(A.instanced(A.boneGeometry(), new THREE.MeshLambertMaterial({ color: 0xd8d0ba, emissive: 0x4a4636 }), dashes, (a, i) => ({ x: Cv.x + Math.cos(a) * Cv.zone, y: 0.04, z: Cv.y + Math.sin(a) * Cv.zone, ry: -a + Math.PI / 2 + ((i * 0.618) % 1 - 0.5) * 0.7, sx: 0.8 + (i * 0.37 % 1) * 0.5 })));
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
  const lumpCol = (l, i, c) => c.setRGB(0.018 + l.c * 0.01, 0.03 + l.c * 0.012, 0.016 + l.c * 0.006);
  S.add(A.instanced(A.rockGeometry(41, 2, 0.18), F.lumpMaterial(0xffffff, { soft: 0.7, scale: 4.5 }), lumps,
    l => ({ x: l.x, y: l.r * 0.48, z: l.y, sx: l.r * 0.84, sy: l.r * 0.64, sz: l.r * 0.84, ry: l.x }), lumpCol));
  L('bush_leaf_cards');
  S.add(F.leafCards(lumps.map(l => ({ x: l.x, y: l.r * 0.5, z: l.y, sx: l.r, sy: l.r * 0.78, sz: l.r })), { perArea: high ? 15 : 4.5, size: high ? 0.6 : 0.9, seed: seed + 9, max: 260 }));
  const hayMat = A.lambert(0xf0dcae, P('thatch', 4, 1.3, 1.4));
  L('haystack');
  S.add(A.instanced(A.hayGeometry(M.HAY_RADIUS, high), hayMat, M.HAYSTACKS, ([x, y]) => ({ x, y: 0, z: y, ry: x })));
  L('haystack_rope');
  S.add(A.instanced(A.ropeRing(0.78, 0.04), A.lambert(0xa08a5a, P('thatch', 12, 1)), M.HAYSTACKS, ([x, y]) => ({ x, y: 1.55, z: y })));
  const jars = [];
  M.JANGDOK.forEach(([x, y], ji) => {
    const r2 = M.mulberry32(seed + 31 + ji);
    for (let i = 0; i < 6; i++) jars.push({ x: x + (i % 3 - 1) * 0.95 + (r2() - 0.5) * 0.15, y: y + (Math.floor(i / 3) - 0.5) * 1.0, s: 0.8 + r2() * 0.45 });
  });
  const onggi = new THREE.MeshPhongMaterial({ color: 0x4a2f1f, specular: 0x7a6250, shininess: 60 });
  L('onggi_jar');
  S.add(A.instanced(A.onggiGeometry(), onggi, jars, j => ({ x: j.x, y: 0.12, z: j.y, sx: j.s, sy: j.s, sz: j.s })));
  L('onggi_lid');
  S.add(A.instanced(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 16), onggi, jars, j => ({ x: j.x, y: 0.12 + 0.88 * j.s, z: j.y, sx: j.s, sz: j.s })));
  // 장독대 받침돌
  L('jangdok_base');
  S.add(A.instanced(new THREE.BoxGeometry(3.4, 0.12, 2.4), rockMaterial(0xb8b2a8, 0.6), M.JANGDOK, ([x, y]) => ({ x, y: 0.06, z: y })));

  // ---------------------------------------------------------------- 풀
  {
    const blades = [];
    const inRect = (x, y, x0, y0, x1, y1, m = 0) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
    const gr = M.mulberry32(seed + 99);
    // 풀은 넓이만큼 늘린다. 칸으로 나눠 가까운 칸만 그린다
    const nBlades = Math.round((high ? 9000 : 1500) * Math.min(SC * SC, 5));
    const onPath = (x, y, m) => { for (const p of M.PATHS) for (let i = 0; i < p.length - 1; i++) if (M.distToSeg(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]).d < m) return true; return false; };
    // 무리 지어 난다: 자리마다 몇 포기씩
    for (let tries = 0; blades.length < nBlades && tries < nBlades * 3; tries++) {
      const cx = gr() * (MS + 16) - 8, cy = gr() * (MS + 16) - 8, tall = gr(), dry = gr(), n = 2 + Math.floor(gr() * 6);
      if (cx > M.streamXAt(Math.max(Math.min(cy, MS), st0)) - 2.9 && cx < M.streamXAt(Math.max(Math.min(cy, MS), st0)) + 3) continue;
      if (inRect(cx, cy, Y.x0, Y.y0, Y.x1, Y.y1, -1.5) && gr() < 0.93) continue;
      if (M.BUILDINGS.some(b => inRect(cx, cy, b.x, b.y, b.x + b.w, b.y + b.h + 2.2, 1.1))) continue;
      if (Math.hypot(cx - Sh.x, cy - Sh.y) < 6.4 || M.CAVES.some(c => Math.hypot(cx - c.x, cy - c.y) < 9.6) || Math.hypot(cx - Wl.x, cy - Wl.y) < 2.6) continue;
      if (onPath(cx, cy, 2.1)) continue;
      for (let i = 0; i < n; i++) blades.push({ x: cx + (gr() - 0.5) * 1.5, z: cy + (gr() - 0.5) * 1.5, s: 0.32 + tall * 0.38 + gr() * 0.3, r: gr(), d: dry });
    }
    L('grass_blade');
    W.grass = F.grassField(blades, { far: high ? 52 : 24 });
    S.add(W.grass);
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
  // 안개 양: d는 지금 안개 짙기(FogExp2). 짙을수록 하늘과 산도 안개빛에 묻힌다
  const HAZE = new THREE.Color(0x35404f);
  W.haze = 0;
  W.setHaze = (d) => {
    W.haze = Math.pow(THREE.MathUtils.clamp((d - 0.0085) / 0.036, 0, 1), 0.7);
    for (const r of ridges.children) r.material.uniforms.uK.value = r.userData.k0 + (1 - r.userData.k0) * Math.min(1, W.haze * 1.2);
    skyMat.uniforms.uHaze.value = W.haze;
  };
  W.setDawn = (frac) => {
    const k = Math.pow(frac, 1.6) * 0.8;
    const hz = A.COLORS.sky0.clone().lerp(A.COLORS.sky1, k).lerp(HAZE, W.haze * 0.6 * (1 - k * 0.6));
    skyMat.uniforms.uHorizon.value.copy(hz);
    skyMat.uniforms.uZenith.value.copy(A.COLORS.zenith0).lerp(A.COLORS.zenith1, k).lerp(hz, W.haze * 0.55);
    skyMat.uniforms.uDawnAmt.value = Math.max(0, (frac - 0.55) / 0.45) * 0.9;
    S.fog.color.copy(hz);
    S.background.copy(hz);
    skyMat.uniforms.uMoon.value = Math.max(0, (frac - 0.5) / 0.5);
    starMat.opacity = 0.9 * (1 - W.haze * 0.85) * (1 - Math.max(0, (frac - 0.6) / 0.4) * 0.8);
    return k;
  };
  W.update = (t, dt, camera) => {
    sky.position.copy(camera.position);
    if (pooled && (lampPickAt < 0 || t - lampPickAt > 0.5)) { lampPickAt = t; pickLampLights(camera.position); }
    stars.position.copy(camera.position);
    if (t - (W.cullAt || -9) > 0.3) { W.cullAt = t; F.cullFar(W.grass, camera.position); W.cull(camera.position); }
    F.windTime.value = t;
    for (const m of W.mists) {
      m.position.x += m.userData.vx * dt; m.position.z += m.userData.vz * dt;
      if (m.position.x < -20) m.position.x = MS + 20; if (m.position.x > MS + 20) m.position.x = -20;
      if (m.position.z < -20) m.position.z = MS + 20; if (m.position.z > MS + 20) m.position.z = -20;
      // 가까이 가면 서서히 옅어진다: 안개 덩어리 안으로 들어가 갑자기 뿌옇게 되는 일이 없게
      const d = Math.hypot(m.position.x - camera.position.x, m.position.z - camera.position.z);
      const near = Math.min(1, Math.max(0, (d - 7) / 13));
      m.material.opacity = m.userData.base * (1 + W.haze * 1.6) * near * near * (3 - 2 * near);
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
  // 안개에 완전히 묻힌 것은 그리지 않는다. 잎은 멀수록 성기게(안개 속이라 티가 나지 않는다)
  // visible은 게임이 쓰므로 여기서는 layers로 켜고 끈다. 달 그림자를 구울 때는 모두 켠다
  const still = [];
  const reg = (o) => {
    if (o.isMesh && o !== sky && !o.material.isShaderMaterial && o.geometry) {
      o.updateWorldMatrix(true, false);
      let b;
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); b = o.boundingSphere; } else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); b = o.geometry.boundingSphere; }
      const c = b.center.clone().applyMatrix4(o.matrixWorld), rad = b.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (rad < 60) still.push({ o, x: c.x, z: c.z, rad, full: o.userData.castLeaf ? o.count : 0 });
    }
    for (const k of o.children) reg(k);
  };
  const moving = new Set([...W.toolObjs, ...W.wispObjs, ...W.geumjulObjs]);
  for (const o of S.children) if (!moving.has(o) && !o.isLight && !o.isCamera) reg(o);
  W.cull = (cam, all = false) => {
    const vis = all ? 1e9 : (2.3 + 0.8 * (1 - W.haze)) / Math.max(0.004, S.fog.density) + 6;
    for (const q of still) {
      const d = Math.hypot(q.x - cam.x, q.z - cam.z) - q.rad;
      q.o.layers.mask = d < vis ? 1 : 0;
      if (q.full) q.o.count = all || d < 14 ? q.full : Math.ceil(q.full * (d < 32 ? 0.7 : 0.45));
    }
    if (all) W.cullAt = -9;
  };
  delete scene.add; // 원래 add로 되돌린다
  return W;
}
