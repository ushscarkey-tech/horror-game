// 웹 v2의 모델을 브라우저에서 만들어 파일로 뽑는다(1단계). 2단계는 build_assets.gd.
// 쓰는 법: 본 서버를 3100에 띄우고  node godot/tools/v2export/export.mjs /tmp/v2x
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp/v2x', BASE = process.env.BASE || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(), p = await b.newPage();
p.on('console', m => console.log('page:', m.text())); p.on('pageerror', e => console.log('ERR', e.message));
await p.route('**/v2/human.js', async r => { // 옷 색을 표시 색으로 바꿔 어느 자리인지 알아낸다
  const res = await r.fetch(); let t = await res.text();
  t = t.replace("export function humanLook(name = '') {", "export function humanLook(name = '') { if (globalThis.LOOK) return globalThis.LOOK;");
  t += '\nexport { faceTexture as _face, gatTexture as _gat, silkTexture as _silkT, linen as _linenT };';
  await r.fulfill({ response: res, body: t });
});
await p.route('**/v2/assets.js', async r => {
  const res = await r.fetch(); let t = await res.text();
  t += '\nexport { hairTexture as _hairT, ghostFaceTextures as _gface };';
  await r.fulfill({ response: res, body: t });
});
await p.route('**/v2/x.html', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><script type="importmap">{ "imports": { "three": "/vendor/three/three.module.js", "three/addons/": "/vendor/three-addons/" } }</script><body>` }));
await p.goto(BASE + '/v2/x.html');
const data = await p.evaluate(async () => {
  localStorage.setItem('gmg_quality', 'high');
  const THREE = await import('three');
  const post = await import('/v2/post.js'); post.setQuality('high');
  const H = await import('/v2/human.js'), A = await import('/v2/assets.js'), HD = await import('/v2/hands.js'), F = await import('/v2/foliage.js'), T = await import('/v2/terrain.js'), TX = await import('/v2/textures.js'), M = await import('/shared/map.js');
  const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
  const out = { meshes: {}, tex: {}, bones: {} };
  const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const SLOT = { coat: 0xff2000, vest: 0x20ff00, pants: 0x0020ff, skin: 0xff00ff, cuff: 0x00ffff };
  const slots = Object.values(SLOT).map(h => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [c.r / m, c.g / m, c.b / m]; });
  // 한 덩어리: 위치, 법선, uv, 색(자리면 밝기만), uv2.x = 자리 번호(0 없음, 1 coat ...)
  const dump = (g, mat4, extra = {}) => {
    g = g.clone(); if (mat4) g.applyMatrix4(mat4);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, F32 = (a) => a ? Float32Array.from({ length: a.count * a.itemSize }, (_, i) => a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize)) : null;
    const o = { n, pos: b64(F32(g.attributes.position)), nrm: b64(F32(g.attributes.normal)), ...extra };
    if (g.attributes.uv) { const u = F32(g.attributes.uv); for (let i = 1; i < u.length; i += 2) u[i] = 1 - u[i]; o.uv = b64(u); }
    if (g.attributes.color) {
      const c = F32(g.attributes.color), s = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const m = Math.max(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); if (m <= 0) continue;
        slots.forEach((q, k) => { if (Math.abs(c[i * 3] / m - q[0]) + Math.abs(c[i * 3 + 1] / m - q[1]) + Math.abs(c[i * 3 + 2] / m - q[2]) < 0.03) { s[i * 2] = k + 1; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = m; } });
      }
      o.col = b64(c); o.uv2 = b64(s);
    }
    if (g.attributes.skinIndex) { const si = g.attributes.skinIndex, a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = si.getX(i); o.bone = b64(a); }
    o.idx = b64(Int32Array.from(g.index ? g.index.array : Array.from({ length: n }, (_, i) => i)));
    return o;
  };
  const png = (t) => t.image.toDataURL('image/png');
  // ---- 사람 세 가지
  for (const kind of [0, 1, 2]) {
    globalThis.LOOK = { h: 1234, kind, coat: SLOT.coat, vest: SLOT.vest, pants: SLOT.pants, face: 0, skin: SLOT.skin, cuff: kind === 1 ? SLOT.vest : SLOT.cuff, wide: kind === 0 ? 1.5 : 1 };
    const g = H.makeHumanModel('x'), list = []; let skel = null;
    g.traverse(o => { if (o.isSkinnedMesh) skel = o.skeleton; });
    const names = new Map(), u = g.userData;
    names.set(u.root.children[0], 'x');
    const nm = [[u.legs[0].hip, 'hip_l'], [u.legs[0].knee, 'knee_l'], [u.legs[1].hip, 'hip_r'], [u.legs[1].knee, 'knee_r'], [u.chest, 'chest'], [u.arms[0].sh, 'sh_l'], [u.arms[0].el, 'el_l'], [u.arms[0].hand, 'hand_l'], [u.arms[1].sh, 'sh_r'], [u.arms[1].el, 'el_r'], [u.arms[1].hand, 'hand_r'], [u.neck, 'neck'], [u.head, 'head']];
    if (u.tails) nm.push([u.tails[0], 'tail_l'], [u.tails[1], 'tail_r']);
    const bn = new Map(nm); const bones = skel.bones.map((b, i) => ({ name: bn.get(b) || 'hat', parent: skel.bones.indexOf(b.parent), rest: skel.boneInverses[i].clone().invert().toArray() }));
    const lampRest = new THREE.Matrix4();
    // 초롱: 오른손 뼈 밑에 lamp 뼈를 하나 더 둔다
    const hr = skel.bones.indexOf(u.arms[1].hand), li = bones.length;
    const handRest = skel.boneInverses[hr].clone().invert();
    lampRest.copy(handRest).multiply(new THREE.Matrix4().makeTranslation(u.lantern.position.x, u.lantern.position.y - 0.004, u.lantern.position.z - 0.36));
    bones.push({ name: 'lamp', parent: hr, rest: lampRest.toArray() });
    const put = (geo, mat4, bone, m) => { const q = dump(geo, mat4, { mat: m }); const a = new Int32Array(q.n).fill(bone); q.bone = b64(a); list.push(q); };
    g.traverse(o => {
      if (o.isSkinnedMesh) { list.push(dump(o.geometry, null, { mat: o.geometry.attributes.uv ? 'cloth' : 'plain' })); return; }
      if (!o.isMesh || o === u.pool || o.parent === g) return;
      let q = o; const chain = new THREE.Matrix4(); let inLamp = false;
      while (q && !q.isBone && q !== u.lamp) { q.updateMatrix(); chain.premultiply(q.matrix); q = q.parent; }
      if (q === u.lamp) { inLamp = true; chain.premultiply(new THREE.Matrix4().makeScale(0.92, 0.92, 0.92)); }
      if (!q) return;
      const rest = inLamp ? lampRest : skel.boneInverses[skel.bones.indexOf(q)].clone().invert();
      const mk = inLamp ? (o === u.lamp.userData.silk ? 'silk' : 'lampframe') : (o.geometry.type === 'SphereGeometry' && o.material.map && o.parent === u.head) ? 'face' : o.parent === u.head ? 'face' : kind === 0 && o.material.transparent ? 'gat' : kind === 1 && !o.material.vertexColors ? 'straw' : 'plain';
      put(o.geometry, rest.clone().multiply(chain), inLamp ? li : skel.bones.indexOf(q), mk);
    });
    out.bones['human' + kind] = bones; out.meshes['human' + kind] = list;
  }
  // ---- 1인칭 손
  const flat = (g) => { g = g.index ? g : g; return g; };
  for (const wide of [1, 1.5]) for (const s of [-1, 1]) out.meshes[`fp_sleeve_${wide > 1 ? 'w' : 'n'}_${s < 0 ? 'l' : 'r'}`] = [dump(H.sleeveGeometry({ coat: SLOT.coat, cuff: SLOT.cuff, wide }, s), null, { mat: 'fp' })];
  for (const [n, s, k] of [['r', 1, 1], ['l_open', -1, 0.35], ['l_fist', -1, 0.92]]) out.meshes['fp_hand_' + n] = [dump(H.handGeometry(SLOT.skin, s, k, 12), null, { mat: 'fp' })];
  globalThis.LOOK = null;
  { const h = new HD.Hands('ghost', ''); h.claws.forEach((c, i) => { out.meshes['fp_claw_' + (i ? 'r' : 'l')] = [dump(c.children[0].geometry, null, { mat: 'fpg' })]; }); }
  { const h = new HD.Hands('human', 'x'); out.meshes.fp_stick = [dump(h.stick.children[0].geometry, null, { mat: 'fp' })]; out.meshes.fp_stone = [dump(h.stone.geometry, null, { mat: 'fp' })];
    const l = H.makeLantern(28); out.meshes.lantern = [dump(l.children[0].geometry, null, { mat: 'silk' }), dump(l.children[1].geometry, null, { mat: 'lampframe' })]; }
  // ---- 창귀
  {
    const g = A.makeGhostModel(), u = g.userData, L = {};
    const merged = (nodes, root, mat) => { root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(); return dump(mergeGeometries(nodes.map(o => { const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(inv.clone().multiply(o.matrixWorld)); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; })), null, { mat }); };
    u.headPivot.rotation.set(0, 0, 0);
    const hp = u.headPivot.children; // neck, head, cap, strands, veil
    out.meshes.ghost_robe = [dump(u.robe.geometry, null, { mat: 'sobok' })];
    out.meshes.ghost_head = [merged([hp[0]], u.headPivot, 'gskin'), merged([hp[1]], u.headPivot, 'gskin'), merged([hp[1].children[0]], u.headPivot, 'gface'), merged([hp[2]], u.headPivot, 'gcap'), merged(hp[4].children, u.headPivot, 'ghair')];
    // 머리 다발: 색 = 뿌리 자리(머리 기준), uv2 = 위상. 고개가 꺾여도 아래로 늘어지게 셰이더에서 돌린다
    const S = [], s = u.strands; s.children.forEach(m => { m.updateMatrix(); const q = m.geometry.toNonIndexed().applyMatrix4(m.matrix); const n = q.attributes.position.count, c = new Float32Array(n * 3), v = new Float32Array(n * 2); for (let i = 0; i < n; i++) { c.set([m.position.x + 0.5, m.position.y, m.position.z + 0.5], i * 3); v[i * 2] = m.userData.ph / 6.28; } q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.setAttribute('uv2x', new THREE.BufferAttribute(v, 2)); S.push(q); });
    { const q = mergeGeometries(S), d = dump(q, null, { mat: 'ghair' }); d.uv2 = b64(q.attributes.uv2x.array); d.col = b64(q.attributes.color.array); out.meshes.ghost_strands = [d]; }
    u.arms.forEach((a, i) => { out.meshes['ghost_arm_' + (i ? 'r' : 'l')] = [merged([a.children[0]], a, 'sobok'), merged([a.children[1], a.children[2]], a, 'gskin')]; });
  }
  // ---- 자연물, 소품
  const one = (n, g, mat) => { out.meshes[n] = [dump(g, null, { mat })]; };
  F.rocks().forEach((g, i) => { one('rock' + i, g, 'moss'); });
  for (let v = 0; v < 3; v++) {
    const g = new THREE.CylinderGeometry(0.5, 1, 1, 10, 9).translate(0, 0.5, 0), p = g.attributes.position, r2 = M.mulberry32(60 + v), a = r2() * 6.2832, a2 = a + 1.5 + r2() * 2;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), fl = 1 + Math.pow(1 - y, 8) * 0.75; p.setXYZ(i, p.getX(i) * 0.27 * fl + (Math.cos(a) * Math.sin(y * 3.1) * 0.34 + Math.cos(a2) * Math.sin(y * 6) * 0.1), y, p.getZ(i) * 0.27 * fl + (Math.sin(a) * Math.sin(y * 3.1) * 0.34 + Math.sin(a2) * Math.sin(y * 6) * 0.1)); }
    g.computeVertexNormals(); one('pine_trunk' + v, g, 'pine');
  }
  one('pine_bough', new THREE.CylinderGeometry(0.03, 0.085, 1, 5).translate(0, 0.5, 0).rotateZ(-Math.PI / 2), 'pine');
  one('lump', A.rockGeometry(13, 2, 0.16), 'lump'); one('lump_low', A.rockGeometry(13, 1, 0.16), 'lump');
  one('old_trunk', A.oldTrunk(), 'zelk'); one('old_branch', A.oldBranch(), 'zelk');
  one('rope_big', A.ropeRing(0.9, 0.05), 'rope'); one('rope_hay', A.ropeRing(0.78, 0.04), 'rope');
  one('hay', A.hayGeometry(M.HAY_RADIUS, true), 'thatch'); one('bone', A.boneGeometry(), 'bone');
  one('onggi', A.onggiGeometry(), 'glaze');
  for (let k = 0; k < 3; k++) {
    const g = T.crag(1 + 5 + k * 7, 30), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i) * 6.2, y = p.getY(i) * 6.2 * 0.78 - 0.6, z = p.getZ(i) * 6.2; const e = Math.hypot(x, y * 0.95); if (z > 0 && e < 3.1) z = Math.min(z, 6.1 - (e < 2.1 ? 0.5 : 0.15)); p.setXYZ(i, x, Math.max(y, -0.3), z); }
    g.computeVertexNormals(); one('cave' + k, g, 'rock');
  }
  for (const k of ['siru', 'soegarak', 'dol', 'maesil', 'ssal']) {
    const g = A.makeToolModel(k), L = []; g.updateMatrixWorld(true);
    g.traverse(o => { if (o.isMesh) { const c = o.material.color; L.push(dump(o.geometry, o.matrixWorld, { mat: 'tool', color: [c.r, c.g, c.b], rough: o.material.shininess ? 0.35 : 0.85 })); } });
    out.meshes['tool_' + k] = L;
  }
  { const g = A.makeLampModel(), kinds = ['wood', 'wood', 'paper', 'dark', 0, 'dark', 'wood'], by = {}; g.updateMatrixWorld(true); g.children.forEach((o, i) => { if (!o.isMesh) return; const q = o.geometry.toNonIndexed().applyMatrix4(o.matrixWorld); (by[kinds[i]] ||= []).push(q); }); out.meshes.lamp = ['wood', 'dark'].map(k => dump(mergeGeometries(by[k]), null, { mat: k })); out.meshes.lamp_paper = [dump(mergeGeometries(by.paper), null, { mat: 'paper' })]; }
  { const L = [new THREE.CylinderGeometry(1.3, 1.42, 0.85, 24, 1, true)]; one('well_wall', L[0], 'wall'); }
  // ---- 그림
  for (let i = 0; i < 4; i++) out.tex['face' + i] = png(H._face(i));
  Object.assign(out.tex, { gat: png(H._gat()), silk: png(H._silkT()), linen: png(H._linenT()), hair: png(A._hairT()), gface: png(A._gface().map), sobok: png(TX.sobok()), hanji_lit: png(TX.hanji(true)), hanji: png(TX.hanji(false)), glow: png(A.glowTexture()) });
  for (const n of ['LOOKS']) void n;
  return out;
});
for (const [k, v] of Object.entries(data.tex)) fs.writeFileSync(`${OUT}/${k}.png`, Buffer.from(v.split(',')[1], 'base64'));
fs.writeFileSync(`${OUT}/meshes.json`, JSON.stringify({ meshes: data.meshes, bones: data.bones }));
for (const [k, v] of Object.entries(data.meshes)) console.log(k, v.map(s => `${s.mat}:${Math.round(s.idx.length * 3 / 4 / 12)}`).join(' '));
await b.close();
