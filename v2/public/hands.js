// 1인칭 손: 사람은 오른손에 청사초롱, 왼손은 물건을 들거나 돌을 겨누거나 무언가를 할 때 올라온다.
// 창귀는 잿빛 손톱 손 둘, 낚아챌 때 앞으로 뻗는다. 벽에 묻히지 않게 작게 만들어 눈 가까이 둔다(보이는 크기는 같다).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { handGeometry, makeLantern, sleeveGeometry, humanLook } from './human.js';
import { glowSprite, makeToolModel, rockGeometry } from './assets.js';

const S = 0.42;
const lerp = (a, b, k) => a + (b - a) * k, sat = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = sat(x); return x * x * (3 - 2 * x); };

// 손 전용 재질: 옆에 든 등불과 달빛만으로 밝힌다(장면의 등불은 손에 너무 가까워 하얗게 탄다)
function viewMaterial(ghost) {
  return new THREE.ShaderMaterial({
    uniforms: { uL: { value: new THREE.Vector3(0.2, -0.2, -0.7) }, uP: { value: 1 }, uA: { value: 1 } }, vertexColors: true, side: THREE.DoubleSide, transparent: ghost,
    vertexShader: 'varying vec3 vN, vP, vC, vO; void main(){ vO = position; vC = color; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position,1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec3 uL; uniform float uP, uA; varying vec3 vN, vP, vC, vO;
      void main(){
        vec3 n = normalize(vN); if (dot(n, vP) > 0.0) n = -n;
        vec3 l = (uL - vP) / ${S.toFixed(2)}; float d = length(l); l /= d;
        float wrap = max(0.0, dot(n, l) * 0.75 + 0.25);
        vec3 c = vC * ((vec3(0.034, 0.038, 0.052) * (0.7 + 0.5 * n.y) + vec3(0.06, 0.032, 0.016) * uP) + vec3(1.0, 0.60, 0.33) * uP * wrap * 0.17 / (0.05 + d * d));
        ${ghost ? 'float r = 1.0 - abs(dot(n, normalize(vP))); c = vC * (0.10 + 0.22 * max(0.0, n.y * 0.6 + 0.4)) + vec3(0.10, 0.14, 0.22) * pow(r, 2.5);' : ''}
        gl_FragColor = vec4(c, uA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
const flat = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

// 팔 하나: 원점은 손목, 손은 -Y, 소매는 +Y. grip 0은 편 손
function arm(mat, look, side, grips) {
  const g = new THREE.Group(), wrist = new THREE.Group(); g.add(wrist);
  g.add(new THREE.Mesh(flat(mergeGeometries([flat(sleeveGeometry(look, side)), flat(tint(new THREE.CylinderGeometry(0.029, 0.025, 0.2, 14).translate(0, 0.08, 0), look.skin))])), mat));
  const hands = grips.map((k) => { const m = new THREE.Mesh(flat(handGeometry(look.skin, side, k, 12)), mat); m.scale.setScalar(1.02); wrist.add(m); return m; });
  return { g, wrist, hands, show(i) { hands.forEach((h, j) => { h.visible = i === j; }); } };
}
// 창귀 손: 길고 마른 손가락, 검은 손톱, 너덜너덜한 소매
function claw(mat, side) {
  const L = [], skin = 0xa2abb4, V = (x, y, z) => new THREE.Vector3(x, y, z);
  L.push(tint(new THREE.SphereGeometry(1, 14, 10).scale(0.02, 0.055, 0.04).translate(0, -0.05, 0), skin), tint(new THREE.CylinderGeometry(0.026, 0.02, 0.3, 12).translate(0, 0.13, 0), skin));
  for (let k = 0; k < 5; k++) {
    const th = k === 4, z = th ? -0.03 : -0.03 + k * 0.02, len = th ? 0.045 : [0.056, 0.064, 0.06, 0.046][k];
    let p = th ? V(0, -0.03, -0.03) : V(0, -0.09, z), a = 0.0, spread = th ? -0.75 : (k - 1.5) * 0.1; const pts = [p.clone()];
    for (let j = 0; j < 3; j++) { a += [0.12, 0.42, 0.5][j]; p = p.clone().add(V(-side * Math.sin(a) * len, -Math.cos(a) * len * Math.cos(spread), Math.sin(spread) * len)); pts.push(p); L.push(tint(new THREE.SphereGeometry(0.0095 - j * 0.0012, 8, 6).translate(p.x, p.y, p.z), 0x8a939e)); }
    L.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0078, 7), skin));
    const d = pts[3].clone().sub(pts[2]).normalize(), n = new THREE.ConeGeometry(0.0062, 0.05, 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); n.translate(p.x + d.x * 0.024, p.y + d.y * 0.024, p.z + d.z * 0.024);
    L.push(tint(n, 0x17120f));
  }
  L.push(sleeveGeometry({ coat: 0x8b909a, cuff: 0x5f6570, wide: 1.7, torn: true }, side));
  return new THREE.Mesh(mergeGeometries(L.map(flat)), mat);
}

export class Hands {
  constructor(role, name) {
    this.role = role; this.g = new THREE.Group(); this.g.scale.setScalar(S);
    this.k = { carry: 0, aim: 0, act: 0, throwT: 9, crouch: 0, lower: 1, sx: 0, sy: 0 }; this.lastYaw = null; this.tool = null; this.toolKey = null;
    const mat = this.mat = viewMaterial(role === 'ghost');
    if (role === 'ghost') {
      this.claws = [-1, 1].map((s) => { const p = new THREE.Group(); p.add(claw(mat, s)); this.g.add(p); return p; });
    } else {
      const look = humanLook(name);
      this.R = arm(mat, look, 1, [1]); this.L = arm(mat, look, -1, [0.35, 0.92]); this.g.add(this.R.g, this.L.g); this.L.show(0);
      // 등불 대와 초롱
      this.stick = new THREE.Group(); this.R.wrist.add(this.stick); this.stick.position.set(-0.022, -0.088, 0);
      const st = new THREE.CatmullRomCurve3([[0, 0, 0.12], [0, 0, -0.08], [0, 0.004, -0.2], [0, -0.01, -0.265]].map(p => new THREE.Vector3(...p)));
      this.stick.add(new THREE.Mesh(flat(tint(new THREE.TubeGeometry(st, 16, 0.0085, 9), 0x9a6c40)), mat));
      this.lamp = makeLantern(28); this.lamp.position.set(0, -0.012, -0.262); this.lamp.scale.setScalar(0.62); this.stick.add(this.lamp);
      this.glow = glowSprite(0xff9a48, 1.15); this.glow.position.set(0, -0.2, 0); this.glow.material.opacity = 0.42; this.lamp.add(this.glow);
      this.stone = new THREE.Mesh(flat(tint(rockGeometry(3, 1, 0.25).scale(0.045, 0.038, 0.042), 0x9a948a)), mat); this.stone.position.set(0.03, -0.1, 0); this.L.wrist.add(this.stone); this.stone.visible = false;
      this.hold = new THREE.Group(); this.g.add(this.hold);
    }
    this.g.traverse(o => { if (o.isMesh || o.isSprite) { o.frustumCulled = false; o.castShadow = o.receiveShadow = false; } });
  }
  setTool(key) {
    if (key === this.toolKey) return; this.toolKey = key;
    if (!key) return; // 내려가는 동안에는 그대로 보인다
    if (this.tool) this.hold.remove(this.tool);
    this.tool = makeToolModel(key); this.tool.userData.glow.visible = false; this.tool.scale.setScalar({ siru: 0.36, soegarak: 0.62, dol: 0.42, maesil: 0.6, ssal: 0.64 }[key] || 0.5); this.hold.add(this.tool);
    this.tool.traverse(o => { if (o.isMesh) { const c = o.material.color; o.material = new THREE.MeshBasicMaterial({ color: c.clone().multiply(new THREE.Color(0.62, 0.42, 0.26)), map: o.material.map || null, side: THREE.DoubleSide }); o.frustumCulled = false; this.shade(o); } });
  }
  // 든 물건도 등불 쪽이 밝게
  shade(o) { const g = o.geometry; if (!g.attributes.normal) return; const n = g.attributes.normal, a = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const v = 0.28 + 0.85 * Math.max(0, n.getX(i) * 0.7 + n.getY(i) * 0.5 + n.getZ(i) * -0.2) + 0.12 * Math.max(0, n.getY(i)); a.fill(v, i * 3, i * 3 + 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.material.vertexColors = true; }
  throwNow() { this.k.throwT = 0; }
  /** s: { bob, moving, run, yaw, pitch, aim, act, carry(도구 이름), air, lunge(0~1 뻗음), power(등불 세기 0~1), crouch, lowered } */
  update(t, dt, s) {
    const k = this.k, m = (a, r) => 1 - Math.exp(-dt * r) * 1 + a * 0;
    if (this.lastYaw === null) { this.lastYaw = s.yaw; this.lastPitch = s.pitch; }
    let dy = s.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = s.pitch - this.lastPitch; this.lastYaw = s.yaw; this.lastPitch = s.pitch;
    // 고개를 돌리면 손이 조금 늦게 따라온다
    k.sx = lerp(k.sx + dy * 0.12, 0, m(0, 9)); k.sy = lerp(k.sy - dp * 0.1, 0, m(0, 9)); k.sx = Math.max(-0.09, Math.min(0.09, k.sx)); k.sy = Math.max(-0.07, Math.min(0.07, k.sy));
    k.mv = lerp(k.mv || 0, s.moving ? 1 : 0, m(0, 8)); k.run = lerp(k.run || 0, s.run ? 1 : 0, m(0, 7));
    k.lower = lerp(k.lower, s.lowered ? 1 : 0, m(0, 5)); k.air = lerp(k.air || 0, s.air ? 1 : 0, m(0, 10));
    const bx = Math.sin(s.bob * 0.9) * 0.013 * k.mv * (1 + k.run), by = -Math.abs(Math.cos(s.bob * 0.9)) * 0.014 * k.mv * (1 + k.run), br = Math.sin(t * 1.4) * 0.003;
    this.g.position.set((k.sx + bx) * S, (k.sy + by + br - 0.35 * ease(k.lower) + 0.03 * k.air) * S, 0);
    if (this.role === 'ghost') {
      const L = s.lunge || 0;
      this.claws.forEach((c, i) => {
        const q = i ? 1 : -1, w = Math.sin(t * 0.9 + i * 2) * 0.012;
        c.position.set(q * lerp(0.36, 0.13, L), lerp(-0.4, -0.13, L) + w, lerp(-0.6, -0.82, L)); c.rotation.set(lerp(1.75, 1.68, L) + w, q * lerp(0.25, 0.1, L), q * lerp(0.45, 1.15, L), 'YXZ');
      });
      return;
    }
    k.carry = lerp(k.carry, s.carry ? 1 : 0, m(0, 7)); k.aim = lerp(k.aim, s.aim ? 1 : 0, m(0, 12)); k.act = lerp(k.act, s.act ? 1 : 0, m(0, 9)); k.throwT += dt; this.setTool(s.carry || null);
    // 오른손
    const R = this.R; R.g.position.set(0.37, -0.375 - 0.03 * k.run, -0.55 + 0.03 * k.run); R.g.rotation.set(1.78, 0.28, -0.1, 'YXZ'); R.wrist.rotation.x = -0.62; this.stick.rotation.y = 0.2;
    k.swV = (k.swV || 0) + (-(k.sw || 0) * 40 - (k.swV || 0) * 3 + Math.sin(s.bob * 0.9) * 5 * k.mv + dy * 60) * Math.min(dt, 0.05); k.sw = Math.max(-0.5, Math.min(0.5, (k.sw || 0) + k.swV * Math.min(dt, 0.05)));
    this.lamp.rotation.set(-(1.78 - 0.62), 0, 0); this.lamp.rotateZ(k.sw * 0.5 - 0.1); this.lamp.rotateY(0.4);
    // 왼손
    const th = k.throwT < 0.42 ? Math.sin(Math.min(1, k.throwT / 0.3) * Math.PI * 0.75) * (1 - ease((k.throwT - 0.28) / 0.14)) : 0;
    const up = Math.max(k.carry * (1 - k.aim), k.aim, k.act, th > 0 ? 1 : 0), L = this.L;
    const fist = s.aim || k.throwT < 0.12; L.show(fist || k.carry > 0.5 && !s.act ? 1 : 0); this.stone.visible = !!s.aim;
    const work = Math.sin(t * 7) * 0.02 * k.act;
    let x = -0.33, y = lerp(-0.75, -0.33, ease(up)), z = -0.55, rx = 1.75, ry = -0.25, rz = 0.35;
    x = lerp(x, -0.3, k.aim); y += 0.17 * k.aim; z += 0.12 * k.aim; rx = lerp(rx, 2.5, k.aim); // 돌을 어깨 위로
    x = lerp(x, -0.15, k.act * (1 - k.aim)); y += (0.06 + work) * k.act; z -= (0.12 - work) * k.act; rz += 0.8 * k.act;
    x += 0.2 * th; y += 0.12 * th; z -= 0.3 * th; rx -= 0.9 * th;
    L.g.position.set(x, y, z); L.g.rotation.set(rx, ry, rz, 'YXZ'); L.wrist.rotation.x = -0.35 + 0.3 * Math.sin(t * 7 + 1) * k.act;
    this.L.g.visible = up > 0.02;
    this.hold.visible = k.carry > 0.02 && !!this.tool;
    this.hold.position.set(-0.25, lerp(-0.7, -0.29, ease(k.carry * (1 - k.aim))) + work, -0.66); this.hold.rotation.set(0.12, 0.5, 0.06);
    // 빛
    this.mat.uniforms.uP.value = s.power; this.glow.material.opacity = 0.42 * s.power; this.lamp.userData.silk.material.color.setScalar(0.25 + 0.75 * s.power);
    this.g.updateMatrixWorld(true); const v = this.mat.uniforms.uL.value.set(0, -0.2, 0); this.lamp.localToWorld(v); if (this.g.parent) this.g.parent.worldToLocal(v);
  }
}
