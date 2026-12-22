// 산군(호랑이) 모델과 걸음. 등뼈를 따라 살을 입힌 몸통 하나, 관절 있는 다리 넷, 마디마디 흔들리는 꼬리.
// 줄무늬는 그림 파일 없이 정점 색으로 칠한다. 앞은 -z.
import * as THREE from 'three';
import { glowSprite } from './assets.js';

const ORANGE = new THREE.Color(0x98501c), DEEP = new THREE.Color(0x5c260c), CREAM = new THREE.Color(0xb8aa8e), INK = new THREE.Color(0x0b0806);
const sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const n1 = (x) => Math.sin(x * 1.7 + 0.3) * 0.5 + Math.sin(x * 3.9 + 1.7) * 0.3 + Math.sin(x * 7.3) * 0.2;

function furMaterial() {
  return new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1a10, emissiveIntensity: 0.55 });
}
// 마디 [z, y, 너비, 높이]를 부드럽게 이어 만든 살. paint(k, 위쪽 정도, 각도) → 색
function flesh(keys, segs, rings, paint) {
  const curve = (i, k) => {
    const n = keys.length - 1, f = Math.min(n - 1e-6, k * n), a = Math.floor(f), t = f - a;
    const p = (q) => keys[Math.max(0, Math.min(n, q))][i];
    const p0 = p(a - 1), p1 = p(a), p2 = p(a + 1), p3 = p(a + 2);
    return 0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const k = j / rings, z = curve(0, k), y = curve(1, k), w = Math.max(0.001, curve(2, k)), h = Math.max(0.001, curve(3, k));
    for (let s = 0; s <= segs; s++) {
      const a = s / segs * Math.PI * 2, up = Math.cos(a), sx = Math.sin(a);
      pos.push(sx * w, y + up * h, z);
      paint(c, k, up, a, z);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rings; j++) for (let s = 0; s < segs; s++) { const p = j * (segs + 1) + s, q = p + segs + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// 줄무늬: 등에서 굵고 배로 갈수록 가늘어지며 끊긴다
function coat(c, along, up, freq, belly = -0.35) {
  const wav = along * freq + n1(up * 2.2 + along * 3) * 0.55;
  const band = Math.abs(((wav % 1) + 1) % 1 - 0.5) * 2;
  const width = 0.30 + 0.22 * up + 0.10 * n1(along * 9 + up * 4);
  c.copy(ORANGE).lerp(DEEP, sm(0.2, 1, up) * 0.6).lerp(CREAM, sm(belly + 0.25, belly - 0.35, up));
  c.lerp(INK, sm(width + 0.10, width - 0.04, band) * sm(-0.95, -0.35, up));
}

export function makeTiger() {
  const grp = new THREE.Group(), mat = furMaterial();
  const body = new THREE.Group(); body.position.y = 1.12; grp.add(body);
  // 몸통: 엉덩이 → 허리 → 어깨 → 목
  const trunk = new THREE.Mesh(flesh([
    [1.32, 0.02, 0.02, 0.02], [1.26, 0.04, 0.24, 0.28], [0.95, 0.06, 0.37, 0.42], [0.45, 0.0, 0.35, 0.39], [-0.1, -0.03, 0.36, 0.41], [-0.62, 0.06, 0.42, 0.50], [-1.0, 0.14, 0.34, 0.42], [-1.32, 0.26, 0.25, 0.30], [-1.5, 0.30, 0.19, 0.22],
  ], 56, 170, (c, k, up, a, z) => coat(c, z, up, 4.4)), mat);
  body.add(trunk);

  // 머리: 넓적한 얼굴, 볼 털, 흰 주둥이, 이마의 王 무늬
  const head = new THREE.Group(); head.position.set(0, 0.36, -1.5); body.add(head);
  const skullGeo = new THREE.SphereGeometry(0.34, 72, 56);
  { const p = skullGeo.attributes.position, col = [], c = new THREE.Color();
    for (let q = 0; q < p.count; q++) {
      let x = p.getX(q) / 0.34, y = p.getY(q) / 0.34, z = p.getZ(q) / 0.34;
      const front = sm(0, 1, -z), low = sm(0.25, -0.55, y);
      const X = x * (0.30 + 0.07 * low - 0.05 * front * sm(0, 0.7, y)), Y = y * (y > 0 ? 0.235 : 0.27) - front * 0.05 * sm(0, 0.8, y), Z = z * 0.36 - front * 0.05;
      p.setXYZ(q, X, Y, Z);
      const ax = Math.abs(x);
      c.copy(ORANGE).lerp(DEEP, sm(0.3, 0.9, y) * 0.35);
      // 눈 위와 볼, 턱은 희게
      const brow = Math.exp(-((ax - 0.36) ** 2) / 0.018 - ((y - 0.44) ** 2) / 0.014) * front;
      c.lerp(CREAM, Math.min(1, brow * 1.3)); c.lerp(CREAM, sm(-0.12, -0.42, y) * sm(0.1, 0.35, front)); c.lerp(CREAM, sm(0.62, 0.86, ax) * sm(0.2, -0.3, y));
      let ink = 0;
      if (front > 0.25 && ax < 0.34) for (const [yy, w] of [[0.62, 0.30], [0.76, 0.24], [0.88, 0.16]]) ink = Math.max(ink, sm(0.045, 0.02, Math.abs(y - yy - ax * ax * 0.5)) * sm(w + 0.05, w, ax));
      if (front > 0.25) ink = Math.max(ink, sm(0.045, 0.02, ax) * sm(0.55, 0.62, y));
      // 볼과 뒤통수 줄
      const ring = Math.abs((((ax * 5.2 + y * 1.1 + n1(y * 5) * 0.16) % 1) + 1) % 1 - 0.5) * 2;
      ink = Math.max(ink, sm(0.36, 0.22, ring) * sm(0.56, 0.68, ax));
      const back = Math.abs((((z * 4 + n1(x * 4) * 0.2) % 1) + 1) % 1 - 0.5) * 2;
      ink = Math.max(ink, sm(0.45, 0.3, back) * sm(0.0, 0.25, z) * sm(-0.4, 0.1, y));
      c.lerp(INK, ink);
      col.push(c.r, c.g, c.b);
    }
    skullGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); skullGeo.computeVertexNormals(); }
  head.add(new THREE.Mesh(skullGeo, mat));
  const plain = (color, em = 0x1a1410) => new THREE.MeshLambertMaterial({ color, emissive: em, emissiveIntensity: 0.6 });
  const creamM = plain(0x86775f, 0x0c0a08), inkM = plain(0x0c0908, 0), noseM = plain(0x2c100c, 0x080403);
  const ball = (m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); head.add(o); return o; };
  const bridge = new THREE.MeshLambertMaterial({ color: 0x8a4619, emissive: 0x2a1a10, emissiveIntensity: 0.55 });
  // 콧등은 이마에서 코끝까지 길고 곧게, 주둥이는 앞으로 나오게
  ball(bridge, 0, 0.035, -0.40, 0.078, 0.078, 0.23).rotation.x = -0.16;
  for (const s of [-1, 1]) { ball(creamM, s * 0.066, -0.075, -0.50, 0.080, 0.064, 0.125); ball(creamM, s * 0.10, -0.10, -0.38, 0.11, 0.09, 0.15); }
  ball(noseM, 0, 0.012, -0.615, 0.056, 0.03, 0.03); ball(noseM, 0, -0.018, -0.612, 0.026, 0.03, 0.024);
  // 볼 갈기: 목 쪽으로 뻗친 털
  const ruffM = [creamM, inkM, bridge];
  for (const s of [-1, 1]) for (let q = 0; q < 15; q++) {
    const a = -1.15 + q / 14 * 1.75, o = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.27, 7), ruffM[q % 5 === 2 ? 1 : a > 0.05 ? 2 : 0]);
    o.position.set(s * (0.25 + 0.05 * Math.cos(a)), 0.27 * Math.sin(a) - 0.02, 0.0 + 0.02 * (q % 3));
    o.rotation.set(0.9, 0, 0); o.rotation.order = 'ZXY'; o.rotation.z = s * -(Math.PI / 2 - a * 0.9) ; o.scale.z = 0.45; head.add(o);
  }
  // 아래턱(달려들 때 벌어진다)과 송곳니
  const jaw = new THREE.Group(); jaw.position.set(0, -0.15, -0.2); head.add(jaw);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), creamM); chin.scale.set(0.105, 0.05, 0.24); chin.position.set(0, -0.03, -0.20); jaw.add(chin);
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), plain(0x26060a, 0x080102)); mouth.scale.set(0.085, 0.045, 0.21); mouth.position.set(0, 0.0, -0.20); jaw.add(mouth);
  const tooth = plain(0xf0e6cc, 0x6a6048);
  for (const s of [-1, 1]) {
    const up = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.11, 8), tooth); up.position.set(s * 0.056, -0.175, -0.555); up.rotation.x = Math.PI; head.add(up);
    const lo = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.095, 8), tooth); lo.position.set(s * 0.06, 0.055, -0.35); jaw.add(lo);
  }
  // 귀(뒤쪽은 검고 흰 점)
  for (const s of [-1, 1]) {
    ball(bridge, s * 0.215, 0.20, 0.06, 0.072, 0.085, 0.036).rotation.z = -s * 0.5; ball(inkM, s * 0.212, 0.197, 0.034, 0.045, 0.056, 0.022).rotation.z = -s * 0.5; ball(inkM, s * 0.22, 0.205, 0.085, 0.066, 0.078, 0.03).rotation.z = -s * 0.5;
  }
  // 눈: 검은 테두리, 금빛으로 빛남
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffc23a, fog: false });
  const eyes = [];
  for (const s of [-1, 1]) {
    ball(inkM, s * 0.128, 0.052, -0.325, 0.064, 0.036, 0.05).rotation.z = s * 0.45;
    const e = ball(eyeM, s * 0.126, 0.05, -0.355, 0.031, 0.021, 0.026); e.rotation.z = s * 0.45;
    ball(inkM, s * 0.122, 0.049, -0.378, 0.007, 0.012, 0.006);
    // 찌푸린 눈썹뼈: 안쪽이 낮아 노려보는 눈이 된다
    const br = ball(bridge, s * 0.125, 0.098, -0.33, 0.092, 0.034, 0.07); br.rotation.z = s * 0.5;
    const g = glowSprite(0xff9a22, 0.26); g.position.set(s * 0.126, 0.05, -0.42); head.add(g); eyes.push(g);
  }
  const wh = new THREE.BufferGeometry(), wp = [];
  for (const s of [-1, 1]) for (let q = 0; q < 5; q++) wp.push(s * 0.11, -0.06 - q * 0.016, -0.55, s * (0.34 + 0.02 * q), -0.03 - q * 0.05, -0.44);
  wh.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  head.add(new THREE.LineSegments(wh, new THREE.LineBasicMaterial({ color: 0xe8e0cc, transparent: true, opacity: 0.28 })));

  // 다리: 어깨(엉덩이) → 무릎 → 발
  const legs = [];
  const mkLeg = (x, z, hind) => {
    const hip = new THREE.Group(); hip.position.set(x, hind ? 0.0 : 0.02, z); body.add(hip);
    const L1 = 0.52, L2 = 0.55;
    const tube = (keys, freq) => { const g = flesh(keys, 24, 56, (c, k, up) => { coat(c, k * 0.55, 0.45, freq, -2); c.lerp(CREAM, sm(0.72, 1, k) * 0.45); }); g.rotateX(-Math.PI / 2); return g; };
    const upper = new THREE.Mesh(tube(hind ? [[0.24, 0, 0.02, 0.02], [0.16, 0, 0.17, 0.27], [-0.1, 0, 0.19, 0.29], [-0.36, 0, 0.12, 0.16], [-L1 - 0.04, 0, 0.09, 0.1]] : [[0.26, 0, 0.02, 0.02], [0.18, 0, 0.14, 0.22], [-0.08, 0, 0.155, 0.21], [-0.34, 0, 0.115, 0.135], [-L1 - 0.04, 0, 0.095, 0.1]], 9), mat);
    hip.add(upper);
    const knee = new THREE.Group(); knee.position.y = -L1; hip.add(knee);
    knee.add(new THREE.Mesh(tube([[0.1, 0, 0.02, 0.02], [0.05, 0, 0.095, 0.105], [-0.2, 0, 0.078, 0.082], [-0.42, 0, 0.076, 0.08], [-L2, 0, 0.08, 0.085]], 7), mat));
    const paw = new THREE.Group(); paw.position.y = -L2; knee.add(paw);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), creamM); pad.scale.set(0.115, 0.062, 0.16); pad.position.set(0, 0.0, -0.06); paw.add(pad);
    for (let q = -1; q <= 1; q++) { const cl = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.05, 6), inkM); cl.position.set(q * 0.055, -0.02, -0.215); cl.rotation.x = -Math.PI / 2 - 0.4; paw.add(cl); }
    legs.push({ hip, knee, paw, hind, side: Math.sign(x) });
  };
  mkLeg(-0.24, -0.72, false); mkLeg(0.24, -0.72, false); mkLeg(-0.22, 0.92, true); mkLeg(0.22, 0.92, true);

  // 꼬리
  const tail = []; let parent = body, py = 0.12, pz = 1.25;
  for (let q = 0; q < 9; q++) {
    const j = new THREE.Group(); j.position.set(0, py, pz); parent.add(j);
    const r0 = 0.075 - q * 0.004, g = new THREE.CylinderGeometry(r0 - 0.004, r0, 0.2, 14, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.09);
    j.add(new THREE.Mesh(g, q > 7 || q % 2 ? inkM : bridge));
    tail.push(j); parent = j; py = 0; pz = 0.175;
  }
  // 발밑 그림자
  const sh = glowSprite(0x000000, 1, { blending: THREE.NormalBlending }); sh.material.dispose();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 4), new THREE.MeshBasicMaterial({ map: sh.material.map, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; grp.add(shadow);

  grp.userData = { body, head, jaw, legs, tail, eyes, phase: 0, run: 0 };
  grp.scale.setScalar(1.18);
  return grp;
}

/** moved: 이번 프레임에 간 거리(m), charge: 달려드는 중 */
export function animateTiger(g, t, dt, moved, charge) {
  const u = g.userData;
  u.run += ((charge ? 1 : 0) - u.run) * Math.min(1, dt * 5);
  const R = u.run, go = Math.min(1, moved / Math.max(dt, 1e-3) / 2.5);
  u.go = (u.go || 0) + (go - (u.go || 0)) * Math.min(1, dt * 6);
  u.phase += moved * (3.1 - 1.2 * R);
  const p = u.phase, A = (0.42 + 0.35 * R) * u.go;
  u.legs.forEach((L, q) => {
    // 걸을 때: 네 박자, 달릴 때: 앞뒤 두 발씩
    const walk = [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5][q], gallop = [0, 0.5, Math.PI, Math.PI + 0.5][q];
    const a = p + walk * (1 - R) + gallop * R, s = Math.sin(a), lift = Math.max(0, Math.cos(a)) * u.go;
    const base = L.hind ? 0.22 : -0.12, bend = L.hind ? -0.42 : 0.22;
    L.hip.rotation.x = base + s * A * -1;
    L.knee.rotation.x = bend + (L.hind ? -1 : 1) * lift * (0.55 + 0.4 * R) * (L.hind ? 1 : -1) * 1;
    L.paw.rotation.x = -(L.hip.rotation.x + L.knee.rotation.x);
  });
  const b = u.body;
  b.position.y = 1.08 + Math.sin(p * 2) * 0.022 * u.go + Math.sin(p) * 0.09 * R;
  b.rotation.x = Math.sin(p) * 0.09 * R; b.rotation.z = Math.sin(p) * 0.03 * u.go * (1 - R);
  u.head.rotation.x = 0.10 + Math.sin(p * 2 + 0.6) * 0.04 * u.go - b.rotation.x; u.head.position.y = 0.36 - 0.10 * (1 - R);
  u.head.rotation.y = Math.sin(t * 0.7) * 0.32 * (1 - R);
  u.jaw.rotation.x = -0.06 - 0.5 * R - 0.03 * Math.sin(t * 2.2);
  u.tail.forEach((j, q) => { j.rotation.x = (q === 0 ? 0.75 - 0.6 * R : q < 5 ? 0.02 : -0.2); j.rotation.y = Math.sin(t * 1.5 - q * 0.55) * 0.12; });
  for (const e of u.eyes) e.material.opacity = 0.4 + 0.4 * R;
}
