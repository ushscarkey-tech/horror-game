// 산군(호랑이), 등지기가 놓은 등불, 드러난 창귀 자리: v2에서 새로 생긴 것들의 3D와 소리, 경고.
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import { CONFIG as C } from '/v2/shared/config.js';
import * as A from './assets.js';
import { makeTiger, animateTiger } from './tiger.js';
import { t } from './i18n.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b, k) => { const d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * k; };
const WARD_MAX = 6, MARK_MAX = 8;

export class NightFx {
  constructor(game) {
    this.game = game;
    this.tigers = [];
    this.wards = [];
    this.marks = [];
    this.near = Infinity;
    this.el = document.getElementById('tigerHud');
  }

  tigerObj(i) {
    if (!this.tigers[i]) {
      const obj = makeTiger(); obj.visible = false;
      this.game.scene.add(obj);
      this.tigers[i] = { obj, buf: [], x: 0, y: 0, yaw: 0, step: 0 };
    }
    return this.tigers[i];
  }

  onSnap(s) {
    const list = s.tg || [];
    list.forEach((q, i) => {
      const T = this.tigerObj(i), last = T.buf[T.buf.length - 1];
      if (last && Math.hypot(last.x - q[0], last.y - q[1]) > 6) T.buf.length = 0;
      T.buf.push({ t: s.st, x: q[0], y: q[1], yaw: q[2], ch: q[3] });
      if (T.buf.length > 20) T.buf.shift();
    });
    for (let i = list.length; i < this.tigers.length; i++) this.tigers[i].buf.length = 0;
    this.warn = s.tw;
    this.wardList = s.wards || [];
    this.seen = (s.me && s.me.gv) || [];
  }

  update(now, dt) {
    const g = this.game, me = g.me, cam = g.camera.position;
    const rt = Date.now() + (g.offset || 0) - C.INTERP_DELAY_MS;
    let near = Infinity, charging = false;
    for (const T of this.tigers) {
      const b = T.buf;
      T.obj.visible = b.length > 0 && !g.outro;
      if (!b.length) { T.on = false; continue; }
      let a = b[0], c = b[b.length - 1];
      for (let i = 0; i < b.length - 1; i++) if (b[i].t <= rt && b[i + 1].t >= rt) { a = b[i]; c = b[i + 1]; break; }
      const k = c.t > a.t ? clamp((rt - a.t) / (c.t - a.t), 0, 1) : 1;
      const x = a.x + (c.x - a.x) * k, y = a.y + (c.y - a.y) * k;
      if (!T.on) { T.on = true; T.x = x; T.y = y; T.yaw = c.yaw; }
      const moved = Math.min(1.5, Math.hypot(x - T.x, y - T.y));
      T.x = x; T.y = y; T.yaw = turn(T.yaw, c.yaw, Math.min(1, dt * 7));
      T.obj.position.set(x, 0, y); T.obj.rotation.y = T.yaw;
      animateTiger(T.obj, now / 1000, dt, moved, !!c.ch);
      const d = Math.hypot(x - me.x, y - me.y);
      if (d < near) { near = d; charging = !!c.ch; }
      // 묵직한 발소리와 낮은 그르렁거림
      T.step += moved;
      if (T.step > (c.ch ? 2.4 : 1.5)) {
        T.step = 0;
        g.audio.playSound('beastStep', { x, y: 0.2, z: y }, c.ch ? 1.5 : 1.1);
        const sd = Math.hypot(x - cam.x, y - cam.z);
        if (sd < 14 && !g.introActive) this.quake = Math.max(this.quake || 0, (1 - sd / 14) * 0.9);
      }
      if (now > (T.growlAt || 0)) { T.growlAt = now + 3200 + Math.random() * 2600; g.audio.playSound('growl', { x, y: 1.2, z: y }, 1.2); }
    }
    this.near = near;
    this.quake = Math.max(0, (this.quake || 0) - dt * 2.6);
    this.hud(now, near, charging);
    this.updateWards(now);
    this.updateMarks(now);
  }

  /** 화면 위 경고: 내려오기 전에는 남은 초, 지나가는 동안에는 지금 들킬 만한지 */
  hud(now, near, charging) {
    const g = this.game, me = g.me, H = me.role === 'human';
    const warn = this.warn !== undefined && this.warn !== null, walk = near < Infinity;
    const show = (warn || walk) && !g.introActive && !g.over && !g.death && !(H && me.jailed);
    let key = '', cls = '';
    if (show) {
      if (H && me.hidden !== null) { key = 'tg_hidden'; cls = 'safe'; }
      else if (warn) key = H ? 'tg_warn' : 'tg_warn_ghost';
      else if (!H) key = 'tg_walk_ghost';
      else {
        const R = me.crouch ? C.TIGER_SENSE_CROUCH : C.TIGER_SENSE;
        const moving = g.lastMoved > 0;
        if (moving) this.movedAt = now;
        const seen = near < R && now - (this.movedAt || 0) < 350;
        key = seen ? 'tg_seen' : near < C.TIGER_SENSE + 8 ? 'tg_still' : 'tg_far';
        cls = seen ? 'danger' : near < C.TIGER_SENSE + 8 ? 'safe' : '';
      }
    }
    const text = key ? t(key, { n: Math.ceil(this.warn || 0) }) : '';
    if (text !== this.lastText || cls !== this.lastCls) {
      this.lastText = text; this.lastCls = cls;
      this.el.className = text ? cls : 'hidden';
      this.el.innerHTML = text ? `<span class="seal">虎</span><b></b>` : '';
      if (text) this.el.lastChild.textContent = text;
    }
    // 가까이 있으면 화면이 조인다
    this.press = H && walk && show ? clamp(1 - (near - 4) / 22, 0, 1) * (charging ? 1 : 0.75) : 0;
  }

  updateWards(now) {
    const list = this.wardList || [];
    while (this.wards.length < Math.min(list.length, WARD_MAX)) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.34, 10), new THREE.MeshBasicMaterial({ color: 0xffc680 }));
      body.position.y = 0.24;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.18, 0.09, 10), new THREE.MeshLambertMaterial({ color: 0x8e241c }));
      top.position.y = 0.45;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10), new THREE.MeshLambertMaterial({ color: 0x263a74 }));
      base.position.y = 0.05;
      const glow = A.glowSprite(0xffa040, 3.4); glow.position.y = 0.35;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(C.JOB_WARD_RADIUS, 48), new THREE.MeshBasicMaterial({ map: A.glowTexture(), color: 0xff9a40, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
      pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05;
      const ring = new THREE.Mesh(new THREE.RingGeometry(C.JOB_WARD_RADIUS - 0.07, C.JOB_WARD_RADIUS, 64), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07;
      g.add(body, top, base, glow, pool, ring);
      g.userData = { glow, pool, ring };
      this.game.scene.add(g);
      this.wards.push(g);
    }
    this.wards.forEach((g, i) => {
      const w = list[i];
      g.visible = !!w;
      if (!w) return;
      g.position.set(w[0], 0, w[1]);
      const life = Math.min(1, w[2] / 3), fl = 0.92 + 0.08 * Math.sin(now / 160 + i);
      g.userData.glow.material.opacity = 0.8 * life * fl;
      g.userData.pool.material.opacity = 0.42 * life * fl;
      g.userData.ring.material.opacity = 0.45 * life;
    });
  }

  /** 무당 방울이나 등불로 드러난 창귀 자리 */
  updateMarks(now) {
    const pts = this.seen || [];
    while (this.marks.length < Math.min(pts.length, MARK_MAX)) {
      const s = A.textSprite('倀', { color: '#ff8a70', depthTest: false, height: 0.7, bg: 'rgba(60,4,2,.7)' });
      s.renderOrder = 11; this.game.scene.add(s); this.marks.push(s);
    }
    const cam = this.game.camera.position;
    this.marks.forEach((s, i) => {
      const p = pts[i];
      s.visible = !!p && !this.game.over;
      if (!s.visible) return;
      const sc = clamp(Math.hypot(p[0] - cam.x, p[1] - cam.z) * 0.05, 0.5, 3) * (1 + 0.08 * Math.sin(now / 130));
      s.position.set(p[0], 2.5, p[1]); s.scale.set(sc * s.userData.aspect, sc, 1);
    });
  }

  clear() {
    for (const T of this.tigers) { T.buf.length = 0; T.obj.visible = false; }
    this.warn = undefined; this.wardList = []; this.seen = [];
  }
  dispose() { this.el.className = 'hidden'; this.el.innerHTML = ''; }
}
