// 그믐 안개 연출(사람 화면에서만, 서버 규칙과 무관한 내 화면만의 헛것)
// 시야가 좁아진 동안 안개 속에 무언가 있는 것처럼:
//  - 헛것: 안개 끝(8~13m)에 창귀 같은 형체가 어슴푸레 섰다가, 다가가거나 몇 초 지나면 흩어진다(진짜 창귀와 구별이 어렵다)
//  - 붉은 눈: 더 먼 안개 속에서 두 눈이 떴다 감는다
//  - 속삭임과 등 뒤 발소리: 주위 아무 데서나 낮게
//  - 화면 가장자리가 숨 쉬듯 잿빛으로 조여 온다
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import * as A from './assets.js';

const PHANTOMS = 3, EYES = 4;
const rand = (a, b) => a + Math.random() * (b - a);

function eyeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,235,220,1)'); gr.addColorStop(0.18, 'rgba(255,60,40,.95)');
  gr.addColorStop(0.5, 'rgba(160,10,10,.35)'); gr.addColorStop(1, 'rgba(80,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FogFx {
  constructor(scene, audio, col) {
    this.scene = scene; this.audio = audio; this.col = col;
    this.k = 0; // 연출 세기 0~1
    this.ph = [];
    for (let i = 0; i < PHANTOMS; i++) {
      const g = A.makeGhostModel();
      g.visible = false;
      scene.add(g);
      this.ph.push({ g, state: 'off', t: 0, life: 0, vis: 0, next: rand(1.5, 4) + i * 2.5 });
    }
    const tex = eyeTexture();
    this.eyes = [];
    for (let i = 0; i < EYES; i++) {
      const grp = new THREE.Group();
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
      const a = new THREE.Sprite(mat), b = new THREE.Sprite(mat);
      a.position.x = -0.09; b.position.x = 0.09;
      a.scale.set(0.13, 0.13, 1); b.scale.set(0.13, 0.13, 1);
      grp.add(a, b); grp.visible = false;
      scene.add(grp);
      this.eyes.push({ grp, mat, a, b, state: 'off', t: 0, life: 0, next: rand(2, 6) + i * 1.7 });
    }
    this.nextWhisper = 2; this.nextStep = 6;
    this.vig = document.getElementById('fogVignette');
  }

  // 사람이 설 수 있는(집·바위 안이 아닌) 자리
  free(x, y) {
    if (x < 2 || y < 2 || x > M.MAP_SIZE - 2 || y > M.MAP_SIZE - 2) return false;
    const [rx, ry] = M.resolveMove(x, y, 0.5, this.col, true);
    return Math.hypot(rx - x, ry - y) < 0.05 && x < M.streamXAt(y) - 2;
  }
  spot(me, yaw, rMin, rMax, front) {
    for (let k = 0; k < 8; k++) {
      // front면 보는 쪽 ±70° 안(보이게), 아니면 아무 쪽이나
      const a = front ? yaw + rand(-1.2, 1.2) : rand(0, Math.PI * 2);
      const r = rand(rMin, rMax);
      const x = me.x - Math.sin(a) * r, y = me.y - Math.cos(a) * r;
      if (this.free(x, y)) return [x, y];
    }
    return null;
  }

  // active: 안개가 낀 동안 사람이고 갇히지·숨지 않았을 때
  update(now, dt, me, yaw, active, realGhostNear) {
    const tt = now / 1000;
    this.k += ((active ? 1 : 0) - this.k) * (1 - Math.exp(-dt * (active ? 0.7 : 1.5)));
    const on = this.k > 0.4 && active;
    if (this.vig) {
      this.vig.style.opacity = (this.k * (0.75 + 0.25 * Math.sin(tt * 1.3))).toFixed(3);
    }

    // 헛것
    for (const p of this.ph) {
      const g = p.g;
      if (p.state === 'off') {
        g.visible = false;
        if (!on) continue;
        p.next -= dt;
        if (p.next > 0 || realGhostNear < 6) continue;
        const s = this.spot(me, yaw, 8.5, 13, Math.random() < 0.7);
        if (!s) { p.next = 1; continue; }
        g.position.set(s[0], 0, s[1]);
        g.rotation.y = Math.atan2(-(me.x - s[0]), -(me.y - s[1])); // 나를 본다
        p.state = 'in'; p.t = 0; p.life = rand(2.5, 5); p.vis = 0;
        g.visible = true;
      } else {
        p.t += dt;
        const d = Math.hypot(g.position.x - me.x, g.position.z - me.y);
        if (p.state === 'in' && (p.t > p.life || d < 5.5 || !on)) {
          p.state = 'out';
          if (d < 7 && on) this.audio.playSound('whisper', { x: g.position.x, y: 1.6, z: g.position.z }, 0.7);
        }
        const target = p.state === 'in' ? Math.min(0.42, p.t / 1.6 * 0.42) : 0;
        p.vis += (target - p.vis) * (1 - Math.exp(-dt * (p.state === 'out' ? (d < 6 ? 9 : 2.5) : 2)));
        // 가끔 고개를 돌리거나 조금 다가선다
        if (p.state === 'in') {
          g.rotation.y = Math.atan2(-(me.x - g.position.x), -(me.y - g.position.z));
          if (p.t > p.life * 0.6) { const kx = (me.x - g.position.x) / d, ky = (me.y - g.position.z) / d; g.position.x += kx * dt * 0.6; g.position.z += ky * dt * 0.6; }
        }
        const u = g.userData;
        for (const m of u.mats) m.opacity = p.vis;
        u.faceMat.opacity = Math.min(1, p.vis * 1.4);
        A.animateGhost(g, tt + p.life * 7);
        if (p.state === 'out' && p.vis < 0.01) { p.state = 'off'; g.visible = false; p.next = rand(3, 7); }
      }
    }

    // 붉은 눈
    for (const e of this.eyes) {
      if (e.state === 'off') {
        e.grp.visible = false;
        if (!on) continue;
        e.next -= dt;
        if (e.next > 0) continue;
        const s = this.spot(me, yaw, 13, 21, Math.random() < 0.6);
        if (!s) { e.next = 1; continue; }
        e.grp.position.set(s[0], rand(0.5, 1.75), s[1]); // 낮게 웅크린 눈도 있다
        e.state = 'on'; e.t = 0; e.life = rand(1.6, 3.4);
        e.grp.visible = true;
      } else {
        e.t += dt;
        const d = Math.hypot(e.grp.position.x - me.x, e.grp.position.z - me.y);
        if (e.t > e.life || d < 9 || !on) { e.state = 'off'; e.grp.visible = false; e.next = rand(2.5, 6); continue; }
        // 뜨고(0.3초) 한 번 깜빡이고 감는다(0.25초)
        const open = Math.min(1, e.t / 0.3) * Math.min(1, (e.life - e.t) / 0.25);
        const blink = Math.abs(e.t - e.life * 0.5) < 0.08 ? 0.1 : 1;
        const sy = 0.13 * Math.max(0.05, open * blink);
        e.a.scale.set(0.13, sy, 1); e.b.scale.set(0.13, sy, 1);
        e.mat.opacity = 0.85 * open * this.k;
      }
    }

    // 속삭임, 등 뒤 발소리
    if (on) {
      this.nextWhisper -= dt;
      if (this.nextWhisper <= 0) {
        this.nextWhisper = rand(3, 6.5);
        const a = rand(0, Math.PI * 2), r = rand(3, 8);
        this.audio.playSound('whisper', { x: me.x + Math.cos(a) * r, y: 1.5, z: me.y + Math.sin(a) * r }, rand(0.35, 0.6));
      }
      this.nextStep -= dt;
      if (this.nextStep <= 0) {
        this.nextStep = rand(7, 12);
        // 바로 등 뒤에서 두세 걸음
        const n = 2 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          setTimeout(() => {
            if (!this.k) return;
            const r = 5 - i * 0.8;
            this.audio.playSound('ghostStep', { x: me.x + Math.sin(yaw) * r, y: 0.1, z: me.y + Math.cos(yaw) * r }, 0.55);
          }, i * 520);
        }
      }
    } else { this.nextWhisper = 1.5; this.nextStep = 5; }
  }

  dispose() {
    for (const p of this.ph) this.scene.remove(p.g);
    for (const e of this.eyes) this.scene.remove(e.grp);
    if (this.vig) this.vig.style.opacity = '0';
  }
}
