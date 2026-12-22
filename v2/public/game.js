// 그믐골 게임 화면: Three.js 장면, 입력, 충돌, 보간, 렌더, 연출.
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import { CONFIG as C } from '/v2/shared/config.js';
import * as A from './assets.js';
import { createWorld } from './world.js';
import { makeRenderer, View, setupMoonShadows, getQuality } from './post.js';
import { SHOTS, shotCamera, TOUR_LABELS, tourLabel } from './cinema.js';
import { Minimap } from './minimap.js';
import { FogFx } from './fogfx.js';
import { IS_TOUCH, TouchControls } from './touch.js';
import { setVar } from './i18n.js';
import { ui } from './ui.js';
import { t } from './i18n.js';
import { SpellPanel } from './spellui.js';
import { NightFx } from './nightfx.js';
import { makeTiger, animateTiger } from './tiger.js';

const FOG_GREY = new THREE.Color(0x3a3f47);
const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angLerp = (a, b, k) => { let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * k; };
const PING_ICON = { here: '◎', ghost: '⚠', tool: '◆', run: '»', behind: '↺' };

export class Game {
  constructor({ net, audio, start, code, getHost, debug, onLeaveRequest, onIntroEnd, hints, onHelp }) {
    this.hints = hints || { trigger() {} };
    this.onHelp = onHelp;
    this.onIntroEnd = onIntroEnd;
    this.quality = getQuality();
    this.net = net;
    this.audio = audio;
    audio.inGame = true;
    this.code = code;
    this.getHost = getHost;
    this.debug = debug;
    this.onLeaveRequest = onLeaveRequest;
    this.over = false;
    this.disposed = false;
    this.applyStart(start);

    this.keys = new Set();
    this.holding = null;
    this.focus = null;
    this.pings = [];
    this.markers = [];
    this.spectateIdx = -1;
    this.lastSend = 0;
    this.offset = null;
    this.fps = 0;
    this.clock = new THREE.Clock();
    this.stepAcc = 0;

    this.initRenderer();
    this.buildWorld();
    if (this.quality === 'high') {
      setupMoonShadows(this.renderer, this.scene, this.world.moon);
      this.shadowBakeAt = performance.now() + 1500; // 물건이 다 놓인 뒤 한 번 더 굽는다
      this.perf = { n: 0, slow: 0, stage: 0 };
    }
    this.minimap = new Minimap(this);
    this.spell = new SpellPanel(this);
    this.night = new NightFx(this);
    if (IS_TOUCH) this.touchCtl = new TouchControls(this);
    this.buildTourLabels();
    this.bindInput();
    ui.buildTools();
    ui.menuControls(this.me.role);
    this.updateRoleHud();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ============================================================ 시작 정보
  applyStart(s) {
    // 이 판의 맵 크기로 맵 값(/shared/map.js)을 바꾼다. 옛 서버는 mapSize를 안 보내므로 120m
    this.mapSize = M.useMap(s.mapSize || M.BASE_SIZE).MAP_SIZE;
    this.seed = s.seed;
    this.duration = s.duration;
    this.elapsedAtStart = s.elapsed || 0;
    this.ghostDelay = s.ghostDelay || C.GHOST_DELAY_S;
    setVar('delay', this.ghostDelay);
    setVar('need', C.ritualNeed((s.players || []).filter(p => p.role === 'human').length));
    this.introLeft = s.intro || 0;
    this.introActive = this.introLeft > 0.5;
    this.shot = 0; this.shotStart = performance.now();
    this.outro = null;
    this.localStart = performance.now();
    this.col = M.buildColliders(this.seed);
    this.me = {
      id: s.you, role: s.role, ability: s.ability,
      x: s.me ? s.me.x : 58, y: s.me ? s.me.y : 116,
      yaw: s.me ? s.me.yaw : 0, pitch: 0, tp: s.me ? s.me.tp : 0,
      hidden: null, jailed: false, bob: 0, z: 0, vz: 0,
      stamina: 1, tired: false, crouch: false, stones: s.job === 'posu' ? C.JOB_POSU_STONES : C.STONE_USES,
      job: s.job || null, sit: false,
    };
    this.words = s.words || [];
    if (this.night) this.night.clear();
    this.roster = new Map();
    for (const p of s.players) this.roster.set(p.id, p);
    this.snap = null;
    this.tools = s.tools.map(tl => ({ s: 0, x: tl.x, y: tl.y, by: null }));
    this.pileEmpty = new Map(); // 빈 돌무더기 번호 → 다시 쌓이기까지 남은 초
  }

  // 같은 화면을 다시 쓰는 재접속(start를 또 받음)
  restartFrom(s) {
    this.applyStart(s);
    this.over = false;
    for (const r of this.remotes.values()) this.scene.remove(r.obj);
    this.remotes.clear();
    ui.menuControls(this.me.role);
    this.updateRoleHud();
  }

  // ============================================================ 렌더러
  initRenderer() {
    const el = document.getElementById('game');
    this.renderer = makeRenderer(el, this.quality);
    this.canvas = this.renderer.domElement;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 700);
    this.scene.add(this.camera);
    this.view = new View(this.renderer, this.scene, this.camera, this.quality);
  }

  // ============================================================ 마을 만들기(world.js)
  buildWorld() {
    const W = createWorld(this.scene, this.seed, { quality: this.quality });
    this.world = W;
    this.hemi = W.hemi;
    this.lamps = W.lamps;
    this.toolObjs = W.toolObjs;
    this.pileObjs = W.pileObjs || [];
    this.wispObjs = W.wispObjs;
    this.geumjulObjs = W.geumjulObjs;
    this.ritualRing = W.ritualRing;
    this.groundPlane = W.groundPlane;
    this.treeCount = W.treeCount;
    this.tools.forEach((tl, i) => { this.toolObjs[i].visible = true; this.toolObjs[i].position.set(tl.x, 0, tl.y); });

    // 내 등불(카메라에 붙는다)
    this.lantern = new THREE.PointLight(A.COLORS.lantern, A.COLORS.lanternPower, C.LANTERN_RADIUS, 1.15);
    this.lantern.position.set(0.28, -0.3, -0.35);
    this.camera.add(this.lantern);
    // 손에 든 청사초롱(화면 오른쪽 아래에 윗부분만 보인다)
    const lm = new THREE.Group();
    const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 12), new THREE.MeshBasicMaterial({ color: 0xffc27a }));
    const lt = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.018, 12), new THREE.MeshBasicMaterial({ color: 0x9a2e24 }));
    lt.position.y = 0.04;
    const lbo = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.014, 12), new THREE.MeshBasicMaterial({ color: 0x2a3e78 }));
    lbo.position.y = -0.038;
    const lh = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 4, 10, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a120c }));
    lh.position.y = 0.055;
    lm.add(lb, lt, lbo, lh);
    lm.position.set(0.24, -0.27, -0.55);
    this.lanternMesh = lm;
    this.camera.add(lm);

    // 이야기 장면용 창귀(당산나무 아래)
    this.phantom = A.makeGhostModel();
    this.phantom.position.set(52.2, 0, 72.4);
    this.phantom.rotation.y = 2.4;
    this.phantom.visible = false;
    this.scene.add(this.phantom);

    this.remotes = new Map();
    this.buildStoneFx();
    this.fogFx = new FogFx(this.scene, this.audio, this.col);
  }

  // ============================================================ 원격 플레이어
  remoteFor(id, asId) {
    let r = this.remotes.get(id);
    if (r) return r;
    // 'dg_'로 시작하면 둔갑한 창귀: 빌린 동료 이름의 사람 모습
    const info = String(id).startsWith('dg_') ? { name: (this.roster.get(asId) || {}).name || '?', role: 'human' } : (this.roster.get(id) || { name: '?', role: 'human' });
    const obj = info.role === 'ghost' ? A.makeGhostModel() : A.makeHumanModel();
    const job = info.role === 'human' ? (this.roster.get(asId || id) || {}).job : null;
    const label = A.textSprite(job ? `${t('jobSeal_' + job)} ${info.name}` : info.name, { height: 0.26 });
    label.position.y = info.role === 'ghost' ? 2.35 : 2.0;
    obj.add(label);
    obj.visible = false;
    this.scene.add(obj);
    r = { id, role: info.role, name: info.name, obj, label, buf: [], vis: 0, x: 0, y: 0, yaw: 0, pitch: 0, run: 0, known: false, lastStepX: null, lastStepY: null, hidden: false, jailed: false };
    this.remotes.set(id, r);
    return r;
  }

  // ============================================================ 입력
  bindInput() {
    this._kd = (e) => this.onKey(e, true);
    this._ku = (e) => this.onKey(e, false);
    this._mm = (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      const s = 0.0022;
      this.me.yaw -= e.movementX * s;
      this.me.pitch = clamp(this.me.pitch - e.movementY * s, -1.45, 1.45);
    };
    this._plc = () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) { ui.hide('clickToPlay'); ui.hide('menu'); }
      else if (!this.over && !this.disposed) {
        this.keys.clear();
        this.releaseHold();
        if (!ui.visible('intro')) ui.show('menu');
      }
    };
    document.addEventListener('keydown', this._kd);
    document.addEventListener('keyup', this._ku);
    document.addEventListener('mousemove', this._mm);
    // 창귀: 왼쪽 클릭으로 낚아채기
    this._md = (e) => { if (e.button === 0 && document.pointerLockElement === this.canvas && !this.over && !this.disposed) this.grab(); };
    document.addEventListener('mousedown', this._md);
    document.addEventListener('pointerlockchange', this._plc);
    this._blur = () => { this.keys.clear(); this.releaseHold(); };
    window.addEventListener('blur', this._blur);
  }

  // 조작 가능 상태: PC는 포인터 잠금, 모바일은 터치 조작이 켜져 있을 때
  get active() {
    return this.touchActive || document.pointerLockElement === this.canvas;
  }

  lock() {
    this.audio.init();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (this.touch) {
      // 모바일: 포인터 잠금 대신 터치 조작을 켠다(가능하면 전체 화면, 가로 고정)
      this.touchActive = true;
      ui.hide('clickToPlay'); ui.hide('menu');
      const el = document.documentElement;
      try {
        const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
        if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch {} }).catch(() => {});
      } catch {}
      return;
    }
    const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  }

  // 모바일 메뉴 버튼: 터치 조작을 멈추고 메뉴를 연다
  pause() {
    this.touchActive = false;
    this.keys.clear();
    this.releaseHold();
    if (this.joy) { this.joy.x = 0; this.joy.z = 0; }
    if (!this.over && !this.disposed) ui.show('menu');
  }

  onKey(e, down) {
    if (this.over || this.disposed) return;
    if (e.target && e.target.tagName === 'INPUT' && e.target.offsetParent !== null) return;
    const code = e.code;
    if (code === 'Tab' || code === 'Space') e.preventDefault();
    if (!this.active) return;
    if (down && e.repeat) return;
    if (down) this.keyDown(code); else this.keyUp(code);
  }

  // 키보드와 터치 버튼이 같이 쓰는 동작
  keyDown(code) {
    if (this.over || this.disposed || !this.active) return;
    if (ui.visible('clueBox')) { ui.hide('clueBox'); if (code !== 'KeyE') return; }
    {
      this.keys.add(code);
      const H = this.me.role === 'human';
      // 숨어 있을 때: E나 이동 키로 나온다
      if (this.me.hidden !== null && (code === 'KeyE' || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code))) {
        this.net.send({ t: 'interact', kind: 'unhide', phase: 'start' });
        return;
      }
      if (code === 'KeyH') { this.onHelp && this.onHelp(); return; }
      // 의식 자리에 앉아 있을 때: 이동 키나 E로 일어난다
      if (this.me.sit && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Space'].includes(code)) { this.standUp(); return; }
      if (H && /^Digit[1-4]$/.test(code) && this.spell.view && this.spell.view.opts) { this.spell.choose(+code.slice(5) - 1); return; }
      if (code === 'Space') { this.me.crouch = false; this.jump(); return; }
      if (code === 'KeyC' && H && !this.me.jailed) { this.me.crouch = !this.me.crouch; this.hints.trigger('crouch'); return; }
      if (code === 'KeyT' && H && !this.me.jailed) { if (!this.keyTHeld) this.startAim(); this.keyTHeld = true; return; }
      if (code === 'KeyM') { this.minimap.toggleBig(); return; }
      if (code === 'KeyE') this.pressE();
      else if (code === 'Grab' && !H) this.grab();
      else if (code === 'KeyQ') { if (!H) this.useAbility(this.me.ability); else if (!this.me.jailed) this.useAbility('job'); }
      else if (code === 'KeyF' && !H) this.useAbility('sabGeumjul');
      else if (code === 'KeyG' && !H) this.useAbility('sabFog');
      else if (code === 'KeyV' && !H) this.useAbility('sabWisp');
      else if (code === 'KeyR' && H && this.me.jailed) this.net.send({ t: 'interact', kind: 'signal', phase: 'start' });
      else if (code === 'Tab' && H && this.me.jailed) this.cycleSpectate();
      else if (H && /^Digit[1-5]$/.test(code) && !this.me.jailed) this.sendPing(C.PING_KINDS[+code.slice(5) - 1]);
    }
  }
  keyUp(code) {
    this.keys.delete(code);
    if (code === 'KeyE') this.releaseHold();
    if (code === 'KeyT') { this.keyTHeld = false; this.releaseAim(); }
  }

  // 돌 던지기: T를 누르고 있으면 예상 궤도(포물선)가 보이고, 떼면 그 궤도 그대로 던진다.
  // 궤도는 서버와 같은 함수(M.stoneArc)로 계산하므로 보이는 대로 날아간다. 창귀에 맞으면 휘청이고 느려진다.
  canThrow(quiet) {
    const me = this.me;
    if (this.introActive || this.over || this.death || me.hidden !== null || me.jailed || me.role !== 'human') return false;
    if ((me.stones ?? 0) <= 0) { if (!quiet) ui.toast(t('stoneNone'), { dur: 1.5 }); return false; }
    if ((me.stoneCd || 0) > 0) { if (!quiet) ui.toast(t('cooldown'), { dur: 1.2 }); return false; }
    return true;
  }
  startAim() {
    if (!this.canThrow()) return;
    this.aiming = true;
    this.hints.trigger('stoneAim');
  }
  releaseAim() {
    if (!this.aiming) return;
    this.aiming = false;
    this.aimFx.visible = false;
    if (!this.canThrow()) return;
    const L = this.launchNow();
    this.net.send({ t: 'throw', x: +this.me.x.toFixed(3), y: +this.me.y.toFixed(3), yaw: this.me.yaw, pitch: this.me.pitch, eye: L.eye });
    this.me.stoneCd = this.me.job === 'posu' ? C.JOB_POSU_COOLDOWN_S : C.STONE_COOLDOWN_S; // 서버 답을 기다리는 동안 다시 못 던지게
  }
  // 지금 던지면 어떻게 날아갈지(서버와 같은 눈높이 계산)
  launchNow() {
    const me = this.me;
    const eye = +((me.crouch ? C.EYE_HEIGHT_CROUCH : C.EYE_HEIGHT) + (me.z || 0)).toFixed(3);
    const L = M.stoneLaunch(me.x, me.y, eye, me.yaw, me.pitch);
    L.eye = eye;
    return L;
  }
  buildStoneFx() {
    const N = 140;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    g.setDrawRange(0, 0);
    const dots = new THREE.Points(g, new THREE.PointsMaterial({ map: A.glowTexture(), color: 0xf4e6c4, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    dots.frustumCulled = false; dots.renderOrder = 20;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.6, 32), new THREE.MeshBasicMaterial({ color: 0xf4e6c4, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 21;
    const fx = new THREE.Group();
    fx.add(dots, ring);
    fx.visible = false;
    this.scene.add(fx);
    this.aimFx = fx; this.aimDots = dots; this.aimRing = ring;
    this.stoneGeo = new THREE.DodecahedronGeometry(0.11, 0);
    this.stoneMat = new THREE.MeshLambertMaterial({ color: 0xc8c2b6, emissive: 0x4a463e });
    this.flying = [];
  }
  // 창귀 몸에 닿는지(보이는 창귀만, 예상 표시용)
  arcHitsGhost(pts) {
    for (let i = 1; i < pts.length; i++) {
      const [x, y, h] = pts[i];
      for (const r of this.remotes.values()) {
        if (r.role !== 'ghost' || !r.known || !r.obj.visible || r.vis < 0.05) continue;
        if (Math.hypot(x - r.x, y - r.y) <= M.STONE.ghostR && h <= M.STONE.ghostH + (r.z || 0)) return i;
      }
    }
    return -1;
  }
  updateAim() {
    if (this.aiming && !this.canThrow(true)) { this.aiming = false; }
    if (!this.aiming) { this.aimFx.visible = false; return; }
    const arc = M.stoneArc(this.launchNow(), this.col);
    const hitI = this.arcHitsGhost(arc.pts);
    const pts = hitI >= 0 ? arc.pts.slice(0, hitI + 1) : arc.pts;
    const pos = this.aimDots.geometry.attributes.position;
    let n = 0;
    // 0.5m 간격으로 점을 찍고, 눈앞 2m는 비운다(가까운 점이 화면을 가리지 않게)
    let acc = 0;
    for (let i = 1; i < pts.length && n < pos.count; i++) {
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      if (Math.hypot(pts[i][0] - this.me.x, pts[i][1] - this.me.y) < 2.2) continue;
      if (acc < 0.5) continue;
      acc = 0;
      pos.setXYZ(n++, pts[i][0], pts[i][2], pts[i][1]);
    }
    pos.needsUpdate = true;
    this.aimDots.geometry.setDrawRange(0, n);
    const last = pts[pts.length - 1];
    const hit = hitI >= 0;
    this.aimRing.position.set(last[0], hit ? last[2] : 0.06, last[1]);
    this.aimRing.rotation.x = hit ? 0 : -Math.PI / 2;
    if (hit) this.aimRing.lookAt(this.camera.position);
    const col = hit ? 0xff5040 : arc.end.wall ? 0xc8b890 : 0xf4e6c4;
    this.aimRing.material.color.setHex(col);
    this.aimDots.material.color.setHex(hit ? 0xffa090 : 0xf4e6c4);
    this.aimFx.visible = true;
  }
  // 날아가는 돌(모든 사람에게 보인다)
  spawnStone(m) {
    const arc = M.stoneArc(m.L, this.col);
    const mesh = new THREE.Mesh(this.stoneGeo, this.stoneMat);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12 * 3), 3));
    const trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: A.glowTexture(), color: 0xe4ecff, size: 0.32, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    trail.frustumCulled = false;
    mesh.position.set(m.L.x, m.L.h, m.L.y);
    this.scene.add(mesh, trail);
    this.flying.push({ sid: m.sid, arc, start: performance.now(), mesh, trail, hist: [], done: false, rest: 0 });
  }
  get stoneMax() { return this.me.job === 'posu' ? C.JOB_POSU_STONES : C.STONE_USES; }
  stoneHit(m) {
    const f = this.flying.find(q => q.sid === m.sid);
    if (f) { f.done = true; f.rest = performance.now() + 400; f.mesh.visible = false; }
    this.puff(m.x, m.h, m.y, 0xe8e0cc, 18, 2.2);
    if (m.tiger) return; // 알림은 tiger 이벤트가 한다
    if (m.immune) {
      if (m.by === this.me.id) ui.toast(t('stoneHitImmune'), { dur: 2.5 });
      return;
    }
    const r = this.remotes.get(m.gid);
    if (r) r.hitAt = performance.now();
    if (m.gid === this.me.id) {
      const now = performance.now();
      this.me.stunUntil = now + C.STONE_STUN_S * 1000; this.me.slowUntil = now + (C.STONE_STUN_S + C.STONE_SLOW_S) * 1000;
      this.hitShakeAt = now;
      ui.toast(t('stoneHitMe', { n: C.STONE_SLOW_S }), { dur: 3 });
      if (this.me.action) this.me.action = null;
    } else if (m.by === this.me.id) ui.toast(t('stoneHitGhost'), { dur: 3 });
    else if (this.me.role === 'human') ui.toast(t('stoneHitOther', { name: (this.roster.get(m.by) || {}).name || '?' }), { dur: 2.5 });
  }
  // 흙먼지/부서지는 돌가루
  puff(x, h, y, color, n, spread) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) { p[i * 3] = x; p[i * 3 + 1] = h; p[i * 3 + 2] = y; const a = Math.random() * TAU; const sp = spread * (0.4 + Math.random() * 0.6); v.push([Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: A.glowTexture(), color, size: 0.3, transparent: true, opacity: 0.8, depthWrite: false }));
    pts.frustumCulled = false;
    this.scene.add(pts);
    (this.puffs || (this.puffs = [])).push({ pts, v, start: performance.now() });
  }
  updateStones(now, dt) {
    for (let k = this.flying.length - 1; k >= 0; k--) {
      const f = this.flying[k];
      const el = (now - f.start) / 1000;
      const pts = f.arc.pts;
      if (!f.done) {
        let i = 1;
        while (i < pts.length - 1 && pts[i][3] < el) i++;
        const a = pts[i - 1], b = pts[i];
        const kk = clamp((el - a[3]) / Math.max(1e-4, b[3] - a[3]), 0, 1);
        const x = lerp(a[0], b[0], kk), h = lerp(a[2], b[2], kk), y = lerp(a[1], b[1], kk);
        f.mesh.position.set(x, h + 0.05, y);
        f.mesh.rotation.x += dt * 9; f.mesh.rotation.z += dt * 6;
        f.hist.push(x, h + 0.05, y); if (f.hist.length > 36) f.hist.splice(0, 3);
        if (el >= f.arc.end.t) {
          f.done = true; f.rest = now + 8000;
          f.mesh.position.set(f.arc.end.x, 0.08, f.arc.end.y);
          this.puff(f.arc.end.x, 0.1, f.arc.end.y, 0x8a7a60, 10, 1.2);
        }
      } else if (f.hist.length) f.hist.splice(0, 3);
      const tp = f.trail.geometry.attributes.position;
      for (let j = 0; j < 12; j++) { const o = Math.max(0, f.hist.length - 3 * (j + 1)); if (f.hist.length) tp.setXYZ(j, f.hist[o], f.hist[o + 1], f.hist[o + 2]); else tp.setXYZ(j, 0, -50, 0); }
      tp.needsUpdate = true;
      if (f.done && now > f.rest) {
        this.scene.remove(f.mesh, f.trail); f.trail.geometry.dispose(); f.trail.material.dispose();
        this.flying.splice(k, 1);
      }
    }
    if (this.puffs) for (let k = this.puffs.length - 1; k >= 0; k--) {
      const q = this.puffs[k], age = (now - q.start) / 1000;
      const pa = q.pts.geometry.attributes.position;
      for (let i = 0; i < q.v.length; i++) { const v = q.v[i]; v[1] -= 6 * dt; pa.setXYZ(i, pa.getX(i) + v[0] * dt, Math.max(0.02, pa.getY(i) + v[1] * dt), pa.getZ(i) + v[2] * dt); }
      pa.needsUpdate = true;
      q.pts.material.opacity = Math.max(0, 0.8 * (1 - age / 0.9));
      if (age > 0.9) { this.scene.remove(q.pts); q.pts.geometry.dispose(); q.pts.material.dispose(); this.puffs.splice(k, 1); }
    }
  }

  // 점프: 땅에 있을 때만. 숨어 있거나 이야기 중에는 안 됨. 깨어나기 전 창귀도 안 됨
  jump() {
    const me = this.me;
    if (this.introActive || me.hidden !== null || me.z > 0.01) return;
    if (me.role === 'ghost' && this.wakeLeft > 0) return;
    me.vz = C.JUMP_SPEED;
    this.hints.trigger('jump');
  }

  pressE() {
    const f = this.focus;
    if (!f || f.kind === 'pileEmpty') return;
    if (f.kind === 'hide' || f.kind === 'clue') {
      this.net.send({ t: 'interact', kind: f.kind, id: f.id, phase: 'start' });
      return;
    }
    if (f.kind === 'ritual') {
      // 의식: 한 번 눌러 앉는다. 누르고 있을 필요는 없다
      this.me.sit = true; this.sitAt = performance.now(); this.me.crouch = false;
      this.net.send({ t: 'interact', kind: 'ritual', id: 0, phase: 'start' });
      this.hints.trigger('spell');
      return;
    }
    this.holding = { kind: f.kind, id: f.id, start: performance.now() };
    this.net.send({ t: 'interact', kind: f.kind, id: f.id, phase: 'start' });
  }
  standUp() {
    if (!this.me.sit) return;
    this.me.sit = false; this.sitAt = performance.now();
    this.net.send({ t: 'interact', kind: 'ritual', phase: 'stop' });
  }
  releaseHold() {
    if (!this.holding) return;
    this.net.send({ t: 'interact', kind: this.holding.kind, phase: 'stop' });
    this.holding = null;
  }

  // 시선이 닿는 땅 위의 점(최대 거리)
  aimPoint(maxDist) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(this.groundPlane, hit)) {
      const d = Math.hypot(hit.x - this.me.x, hit.z - this.me.y);
      if (d <= maxDist) return [hit.x, hit.z];
    }
    const k = Math.min(maxDist, 15);
    return [this.me.x - Math.sin(this.me.yaw) * k, this.me.y - Math.cos(this.me.yaw) * k];
  }

  // 낚아채기: 서버가 판정한다. 화면은 바로 팔 뻗는 모습과 소리를 낸다
  grab() {
    const me = this.me;
    if (me.role !== 'ghost' || this.introActive || this.over || this.death || (this.wakeLeft > 0)) return;
    const n = performance.now();
    if (n < (me.grabReadyAt || 0) || n < (me.stunUntil || 0)) return;
    if (this.snap && this.snap.tg) { ui.toast(t('tg_noGrab'), { dur: 1.5 }); return; }
    me.grabReadyAt = n + C.GRAB_CD_S * 1000; // 서버 답(헛손질이면 더 길게)이 오기 전까지
    this.lungeAt = n;
    this.net.send({ t: 'grab', yaw: +me.yaw.toFixed(3) });
    this.audio.playSound('grab', null, 0.7);
    const cf = ui.$('clawFx'); if (cf) { cf.classList.remove('on'); void cf.offsetWidth; cf.classList.add('on'); }
    this.hints.trigger && this.hints.trigger('grab');
  }

  useAbility(kind) {
    if (!kind) return;
    const m = { t: 'ability', kind };
    if (kind === 'lure') { const [x, y] = this.aimPoint(C.LURE_RANGE); m.x = x; m.y = y; }
    this.net.send(m);
  }

  sendPing(kind) {
    const [x, y] = this.aimPoint(30);
    this.net.send({ t: 'ping', kind, x, y });
  }

  // 갇힌 사람: Tab으로 동료 시점 → 창귀 시점 → 내 시점 차례로 본다
  cycleSpectate() {
    const alive = [...this.remotes.values()].filter(r => r.known && !r.away && (r.role === 'ghost' || (!r.jailed && !r.hidden)))
      .sort((a, b) => (a.role === 'ghost') - (b.role === 'ghost'));
    if (!alive.length) { this.spectateIdx = -1; return; }
    this.spectateIdx = (this.spectateIdx + 1) % (alive.length + 1);
    if (this.spectateIdx === alive.length) this.spectateIdx = -1;
    this.spectateId = this.spectateIdx >= 0 ? alive[this.spectateIdx].id : null;
  }

  // ============================================================ 네트워크 수신
  onSnap(s) {
    const nowL = Date.now();
    const sample = s.st - nowL;
    if (this.offset === null || sample > this.offset) this.offset = sample;
    else this.offset = this.offset * 0.995 + sample * 0.005;
    this.snap = s;
    if (s.need) setVar('need', s.need);
    this.tools = s.tools;
    const seenDg = new Set();
    for (const e of s.players) {
      if (e.as !== undefined) seenDg.add(e.id);
      if (e.id === this.me.id) {
        this.me.jailed = !!e.j;
        if (!e.j) this.lastFreeAt = performance.now();
        continue;
      }
      const r = this.remoteFor(e.id, e.as);
      r.dg = !!e.dg;
      r.hidden = !!e.h; r.jailed = !!e.j; r.away = !!e.a;
      if (e.r === 1 && r.role !== 'ghost') this.convertRemote(r, 'ghost');
      if (e.x === undefined) { r.known = false; r.buf.length = 0; continue; }
      if (!r.known) { r.buf.length = 0; r.x = e.x; r.y = e.y; }
      r.known = true;
      r.buf.push({ t: s.st, x: e.x, y: e.y, yaw: e.yaw, pi: e.pi, run: e.run, z: e.z || 0 });
      r.crouch = !!e.cr;
      r.hit = e.hit | 0;
      if (r.buf.length > 30) r.buf.shift();
    }
    for (const r of this.remotes.values()) if (String(r.id).startsWith('dg_') && !seenDg.has(r.id)) { r.known = false; r.buf.length = 0; r.obj.visible = false; }
    const me = s.me || {};
    this.me.disguised = me.dg || 0;
    if (me.stones !== undefined) { this.me.stones = me.stones; this.me.stoneCd = me.stoneCd; }
    if (me.grab !== undefined && this.me.role === 'ghost') {
      const n = performance.now(), until = n + me.grab * 1000;
      if (me.grab > 0 || !this.lungeAt || n - this.lungeAt > 400) this.me.grabReadyAt = until;
    }
    if (me.slow !== undefined) { const n = performance.now(); this.me.slowUntil = n + me.slow * 1000; this.me.stunUntil = n + (me.stun || 0) * 1000; }
    // 서버 기력이 화면보다 한참 적을 때만 맞춘다(서버는 1초씩 묶어 계산하므로 조금 늦다. 위로 튀는 일은 없게)
    if (me.st !== undefined && me.st < this.me.stamina - 0.3) { this.me.stamina = me.st; if (me.st <= 0.01) this.me.tired = true; }
    const wasHidden = this.me.hidden;
    this.me.hidden = me.hid !== undefined ? me.hid : null;
    if (wasHidden !== null && this.me.hidden === null) document.body.classList.remove('hiding');
    if (this.me.hidden !== null) document.body.classList.add('hiding');
    this.night.onSnap(s);
    this.me.mul = me.mul; this.me.fresh = !!me.fresh; this.me.heavy = !!me.heavy; this.me.jobCd = me.job || 0;
    // 앉았는지는 서버가 정한다. 방금 앉거나 일어난 직후에는 서버 답을 기다린다
    if (performance.now() - (this.sitAt || 0) > 400) this.me.sit = !!me.spell;
    this.spell.update(me, !!this.death || this.over || this.introActive);
    if (me.jail && me.jail.id !== undefined && !this.death) this.hints.trigger('jailQuiz');
    if (me.act) ui.setProgress(me.act.p); else ui.setProgress(null);
    if (!me.act && this.holding && performance.now() - this.holding.start > 400) this.holding = null;
    ui.setTools(s.tools, this.me.id);
    if (this.me.role === 'ghost') ui.setGhostHud(me);
    this.revealPts = me.reveal || null;
    // 이전 상태와 비교해 등불, 약초
    s.lamps.forEach((v, i) => { if (!!v !== this.lamps[i].on) this.world.setLamp(i, !!v); });
    // 돌무더기: 빈 것은 쌓인 돌을 숨긴다(옛 서버는 pe가 없다)
    if (s.pe && this.world.setPile) {
      const pe = new Map(s.pe);
      for (let i = 0; i < this.pileObjs.length; i++) if (pe.has(i) !== this.pileEmpty.has(i)) this.world.setPile(i, !pe.has(i));
      this.pileEmpty = pe;
    }
    // 이야기 시간
    const wasIntro = this.introActive;
    this.introLeft = s.intro || 0;
    this.introReady = s.ready || null;
    this.wakeLeft = s.wake || 0;
    if (wasIntro && this.introLeft <= 0) {
      this.introActive = false;
      for (const spr of Object.values(this.tourLabels)) spr.visible = false;
      for (const c of this.candMarks) c.visible = false;
      this.onIntroEnd && this.onIntroEnd();
    }
    // 도깨비불(가짜 도구)과 금줄 자리
    this.wispObjs.forEach(w => (w.visible = false));
    (s.sab.wisp || []).forEach(([x, y, , i]) => { const w = this.wispObjs[i]; if (w) { w.visible = true; w.position.set(x, 0, y); } });
    this.geumjulObjs.forEach((g, i) => { g.visible = !!s.sab.gj; if (s.sab.gj) g.userData.held = !!s.sab.gj[2 + i]; });
  }

  convertRemote(r, role) {
    this.scene.remove(r.obj);
    this.remotes.delete(r.id);
    const info = this.roster.get(r.id); if (info) info.role = role;
  }

  onEvent(m) {
    const name = (id) => (this.roster.get(id) || {}).name || '?';
    const H = this.me.role === 'human';
    switch (m.kind) {
      case 'teleport':
        this.me.x = m.x; this.me.y = m.y; this.me.tp = m.tp;
        break;
      case 'sound':
        if (m.x === undefined) this.audio.playSound(m.name, null, m.gain);
        else this.audio.playSound(m.name, { x: m.x, y: 1.1, z: m.y }, m.gain);
        if (m.name === 'roar' && m.x === undefined && !(this.tigerWarnAt && performance.now() - this.tigerWarnAt < 600)) ui.toast(t('roar'), { dur: 3 });
        break;
      case 'ghostsWake':
        this.audio.playSound('wake', null, 0.8);
        ui.toast(t(H ? 'wake_human' : 'wake_ghost'), { warn: true, dur: 3.5 });
        break;
      case 'caught':
        if (m.id !== this.me.id && H) this.hints.trigger('someoneJailed');
        if (m.id === this.me.id) {
          this.me.jailed = true;
          this.releaseHold();
          this.spectateIdx = -1; this.spectateId = null;
          try { this.startDeath(m); } catch (err) { console.error('death scene', err); }
        } else if (m.by === this.me.id) {
          ui.toast(t('caughtBy_me', { name: name(m.id) }), { warn: true, dur: 3 });
        } else {
          ui.toast(t(m.how === 'tiger' ? 'tiger_took' : 'lampOutName', { name: name(m.id) }), { dur: 3.5 });
          ui.dim(0.45, 600);
        }
        if (m.id !== this.me.id) this.audio.playSound('lampOff', null, 0.8);
        break;
      case 'grab': {
        if (m.by === this.me.id) {
          if (!m.hit) { ui.toast(t('grabMiss'), { dur: 1 }); this.me.grabReadyAt = performance.now() + C.GRAB_MISS_CD_S * 1000; }
        } else {
          const r = this.remotes.get(m.by);
          if (r) r.lungeAt = performance.now();
          if (m.hit !== this.me.id) this.audio.playSound('grab', { x: m.x, y: 1.6, z: m.y }, 0.8);
        }
        break;
      }
      case 'disguise':
        if (m.id === this.me.id) ui.toast(t('disguiseMe', { name: name(m.as), s: m.dur }), { dur: 3 });
        else ui.toast(t('disguiseOther', { name: name(m.id), as: name(m.as) }), { dur: 2.5 });
        break;
      case 'unmask': {
        const r = this.remotes.get(m.id);
        if (r) r.unmaskAt = performance.now();
        const fake = this.remotes.get('dg_' + m.id);
        if (fake) { fake.known = false; fake.buf.length = 0; fake.obj.visible = false; }
        if (m.id === this.me.id) { if (m.why !== 'grab' && m.why !== 'catch') ui.toast(t('unmaskMe'), { dur: 2 }); }
        else if (H && m.why !== 'time') { ui.toast(t('unmasked', { name: name(m.as) }), { warn: true, dur: 3.5 }); ui.dim(0.35, 500); }
        else if (H) ui.toast(t('unmaskedQuiet', { name: name(m.as) }), { dur: 3 });
        break;
      }
      case 'tiger':
        if (m.st === 'warn') {
          this.tigerWarnAt = performance.now();
          ui.toast(t('tiger_warn'), { warn: true, dur: 4 }); ui.dim(0.35, 700);
          this.hints.trigger(H ? 'tiger' : 'tigerGhost');
        } else if (m.st === 'charge') {
          if (m.id === this.me.id) { ui.toast(t('tiger_chargeMe'), { warn: true, dur: 2.5 }); this.audio.playSound('chaseSting', null, 0.8); }
        } else if (m.st === 'spare') ui.toast(t(m.id === this.me.id ? 'tiger_spareMe' : 'tiger_spare', { name: name(m.id) }), { warn: m.id === this.me.id, dur: 4 });
        else if (m.st === 'hit') ui.toast(t(m.by === this.me.id ? 'tiger_hitMe' : 'tiger_hit', { name: name(m.by) }), { dur: 3 });
        else if (m.st === 'gone') ui.toast(t('tiger_gone'), { dur: 3 });
        break;
      case 'job': {
        const mine = m.by === this.me.id, key = 'job_' + m.job + '_';
        if (mine || (m.ids && m.ids.includes(this.me.id)) || m.job === 'mudang' || m.job === 'deung') ui.toast(t(key + (mine ? 'me' : 'other'), { name: name(m.by), n: m.n ?? (m.ids ? m.ids.length : 0), s: m.dur || 0 }), { dur: 3 });
        if (mine) this.audio.playSound('ui', null, 0.6);
        break;
      }
      case 'spell':
        if (!this.me.sit) ui.toast(t(m.ok ? 'spell_ok' : 'spell_no', { a: m.done, b: m.total }), { dur: 2.5 });
        break;
      case 'lastChance':
        ui.toast(t(H ? 'lastChance' : 'lastChance_ghost', { n: m.dur }), { warn: H, dur: 5 });
        break;
      case 'escaped':
        ui.toast(t(m.id === this.me.id ? 'escaped_me' : 'escaped', { name: name(m.id) }), { warn: m.id === this.me.id, dur: 3.5 });
        if (m.id === this.me.id) { this.spectateIdx = -1; this.spectateId = null; }
        break;
      case 'rescued':
        ui.toast(t('rescued', { name: name(m.id) }), { dur: 3 });
        if (m.id === this.me.id) { this.spectateIdx = -1; this.spectateId = null; }
        break;
      case 'pickup':
        if (m.by === this.me.id) this.hints.trigger('carrying');
        if (H) ui.toast(t('picked', { name: name(m.by), tool: t('tool_' + M.TOOLS[m.tool].key) }), { dur: 2.5 });
        break;
      case 'placed':
        ui.toast(t('placed', { tool: t('tool_' + M.TOOLS[m.tool].key) }), { dur: 2.5 });
        break;
      case 'ritualOpen':
        this.hints.trigger('ritualOpen');
        ui.toast(t('ritualOpen'), { warn: true, dur: 4 });
        break;
      case 'sabotage':
        if (H) this.hints.trigger('sab_' + m.sab);
        ui.toast(t('sab_' + m.sab), { warn: true, dur: C.SAB_WARN_S });
        if (m.sab === 'geumjul') for (const sp of M.GEUMJUL) this.addMarker(sp.x, sp.y, '⛩ ' + t('sabotage_geumjul'), '#ff9a7a', C.SAB_WARN_S + 2, 2.2, true);
        break;
      case 'sabResolved':
        ui.toast(t('sabResolved_' + m.sab), { dur: 3 });
        break;
      case 'sabFailed':
        ui.toast(t('sabFailed_' + m.sab), { warn: true, dur: 4.5 });
        if (H) ui.dim(0.4, 700);
        break;
      case 'wispBurst':
        if (m.id === this.me.id) { ui.toast(t('wispBurst'), { warn: true, dur: 3 }); ui.dim(0.5, 500); }
        else ui.toast(t('wispBurstOther', { name: name(m.id) }), { dur: 3 });
        this.addMarker(m.x, m.y, '🔥', '#6fa8ff', 2.5, 1.0);
        break;
      case 'clue':
        ui.show('clueBox');
        clearTimeout(this._clueT);
        this._clueT = setTimeout(() => ui.hide('clueBox'), 9000);
        break;
      case 'trapDone':
        ui.toast(t('trapDone', { tool: t('tool_' + M.TOOLS[m.tool].key) }), { dur: 2.5 });
        break;
      case 'guardWarn':
        ui.toast(t('guardWarn', { tool: t('tool_' + M.TOOLS[m.tool].key), left: m.left }), { warn: true, dur: 3.5 });
        break;
      case 'toolFled':
        ui.toast(t(this.me && this.me.role === 'ghost' ? 'toolFled_ghost' : 'toolFled_human', { tool: t('tool_' + M.TOOLS[m.tool].key) }), { dur: 3.5 });
        break;
      case 'searchEmpty':
        ui.toast(t('searchEmpty'), { dur: 1.5 });
        break;
      case 'signal':
        if (m.by !== this.me.id) ui.toast(t('signal'), { dur: C.SIGNAL_SHOW_S });
        { const cv = M.CAVES[m.cave | 0] || M.CAVE; this.addMarker(cv.exit.x, cv.exit.y - 1.5, '🔔', '#e9e2d0', C.SIGNAL_SHOW_S, 2.4, true); }
        break;
      case 'ping': {
        const label = PING_ICON[m.ping] + ' ' + t('ping_' + m.ping);
        this.addMarker(m.x, m.y, label, m.ping === 'ghost' || m.ping === 'behind' || m.ping === 'run' ? '#e6a08e' : '#e9e2d0', C.PING_SHOW_S, 1.2, false, name(m.by));
        this.audio.playSound('ui', null, 0.6);
        break;
      }
      case 'hidden':
        document.body.classList.add('hiding');
        this.me.hidden = m.spot;
        break;
      case 'actionDone':
      case 'actionFail':
        if (m.kind === 'actionFail' && m.why === 'tiger') ui.toast(t('tg_noGrab'), { dur: 1.5 });
        if (m.what === 'ritual') this.me.sit = false;
        this.holding = null;
        ui.setProgress(null);
        break;
      case 'abilityFail':
        ui.toast(t({ cooldown: 'cooldown', used: 'used', noTool: 'noTool', active: 'active', asleep: 'asleep' }[m.why] || 'cooldown'), { dur: 1.5 });
        break;
      case 'stoneOk':
        this.me.stones = m.left;
        ui.toast(t('stoneOk', { n: m.left }), { dur: 2 });
        break;
      case 'stonesGot':
        this.me.stones = m.left;
        ui.toast(t('stonesGot', { n: m.left }), { dur: 2 });
        break;
      case 'pileTaken':
        if (this.world.setPile) this.world.setPile(m.pile | 0, false);
        this.pileEmpty.set(m.pile | 0, m.dur || C.STONE_PILE_REGROW_S);
        break;
      case 'stoneFail':
        ui.toast(t(m.why === 'none' ? 'stoneNone' : 'cooldown'), { dur: 1.5 });
        break;
      case 'stone':
        this.spawnStone(m);
        break;
      case 'stoneHit':
        this.stoneHit(m);
        break;
      case 'abilityUsed':
        this.audio.playSound('ui', null, 0.5);
        break;
      case 'roleChange':
        if (m.id === this.me.id) { this.me.role = m.role; this.updateRoleHud(); }
        else { const r = this.remotes.get(m.id); if (r) this.convertRemote(r, m.role); }
        break;
    }
  }

  // 3D 표시(핑, 신호, 약초 단서). 안개와 벽 너머로도 보인다.
  addMarker(x, y, text, color, dur, h = 1.2, big = false, sub = '') {
    const spr = A.textSprite(sub ? `${text}  ·  ${sub}` : text, { color, depthTest: false, height: 0.5, bg: 'rgba(7,9,15,.55)' });
    spr.renderOrder = 10;
    spr.position.set(x, h + 0.8, y);
    this.scene.add(spr);
    this.markers.push({ spr, until: performance.now() + dur * 1000, big });
  }

  updateRoleHud() {
    const H = this.me.role === 'human';
    ui.setRole(this.me.role, this.me.job);
    if (this.touchCtl) this.touchCtl.build();
    document.body.classList.toggle('role-ghost', !H);
    document.body.classList.toggle('role-human', H);
    ui.$('ghostHud').classList.toggle('hidden', H);
    ui.$('humanHud').classList.toggle('hidden', !H);
    ui.$('toolsBar').classList.toggle('hidden', false);
    ui.setHumanHud(H ? '1 ' + t('ping_here') + '  2 ' + t('ping_ghost') + '  3 ' + t('ping_tool') + '  4 ' + t('ping_run') + '  5 ' + t('ping_behind') : '');
    this.lanternMesh.visible = H;
  }

  // ============================================================ 잡히는 장면(약 6.5초)
  // 0~0.7초 창귀 쪽으로 고개가 돌아간다 / ~2.4초 창귀가 천천히 미끄러져 온다
  // ~3.6초 창귀가 몸을 숙이고 내려와 머리카락 사이 얼굴이 눈앞에 멈춘다, 고개가 천천히 기운다
  // ~4.6초 서서히 검어지며 글 / ~6.5초 호랑이 굴에서 눈을 뜬다
  // 갑자기 튀어나오거나 큰 소리가 나지 않게 모두 서서히 바뀐다.
  startDeath(m) {
    const me = this.me;
    const px = m.x ?? me.x, py = m.y ?? me.y;
    let gx, gy;
    const r = m.by && this.remotes.get(m.by);
    const tg = m.how === 'tiger' && this.night.tigers.filter(q => q.on).sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
    if (r && r.known) { gx = r.x; gy = r.y; }
    else if (tg) { gx = tg.x; gy = tg.y; }
    else { gx = px - Math.sin(me.yaw) * 3; gy = py - Math.cos(me.yaw) * 3; }
    // 너무 가까우면 2.6m 뒤로 물려서 다가오는 모습이 보이게
    let dx = gx - px, dy = gy - py, d = Math.hypot(dx, dy) || 1;
    const tiger = m.how === 'tiger';
    if (tiger) { const k = 5.2 / d; gx = px + dx * k; gy = py + dy * k; d = 5.2; dx = gx - px; dy = gy - py; }
    else if (d < 2.6 || d > 4.5) { const dd = clamp(d, 2.6, 4.5); gx = px + dx / d * dd; gy = py + dy / d * dd; d = dd; }
    const toGhostYaw = Math.atan2(-(gx - px), -(gy - py));
    if (!this.deathGhost) { this.deathGhost = A.makeGhostModel(); this.scene.add(this.deathGhost); }
    this.deathGhost.visible = !tiger;
    if (tiger) {
      if (!this.deathTiger) { this.deathTiger = makeTiger(); this.scene.add(this.deathTiger); }
      this.deathTiger.visible = true;
    }
    this.deathShownAt = performance.now();
    this.death = { start: performance.now(), px, py, gx, gy, yaw0: me.yaw, pitch0: me.pitch, yaw1: toGhostYaw, by: m.by, tiger, card: false, done: false };
    this.spell.update({}, true);
    me.sit = false;
    // 화면을 가리는 것들을 치운다. 마지막 사람이 잡히면 판이 바로 끝나 스냅샷이 더 오지 않으므로
    // 숨기 상태(화면 위아래를 덮는 틈), 진행 막대, 큰 지도, 단서 창을 여기서 직접 끈다.
    me.hidden = null; me.hidePrev = null;
    document.body.classList.remove('hiding');
    ui.setProgress(null);
    if (this.minimap && this.minimap.bigOpen) this.minimap.toggleBig(false);
    ui.hide('clueBox');
    const pw = document.getElementById('pingWheel'); if (pw) pw.classList.add('hidden');
    document.body.classList.add('cinematic', 'dying');
    const el = ui.$('deathCard');
    el.querySelector('h2').textContent = t('death_title');
    el.querySelector('p').textContent = t(tiger ? 'death_sub_tiger' : 'death_sub');
    el.querySelector('.hint').textContent = t('death_hint');
    el.classList.remove('hidden', 'show');
    el.style.opacity = '0';
    this.audio.playSound('deathDrone', null, 0.8);
    if (tiger) this.audio.playSound('growl', { x: gx, y: 1.2, z: gy }, 1.5);
  }
  // 창귀에게 쫓길 때의 피드백(사람만): 긴장 음악, 첫 접근 때 낮은 화음, 가까우면 속삭임,
  // 화면 가장자리에 창귀가 있는 쪽이 붉게 번지는 표시, 시야가 조금 좁아지고 흔들린다.
  updateChase(now, fearRaw) {
    const me = this.me;
    const active = me.role === 'human' && !me.jailed && !this.death && !this.over && !this.introActive && !(this.wakeLeft > 0);
    const f = active ? this.fear : 0;
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || !!(this.joy && (this.joy.run || Math.hypot(this.joy.x, this.joy.z) > 0.95));
    if (active) this.audio.setChase(f, running); else this.audio.stopChase();
    // 처음 다가올 때(20초에 한 번)
    if (active && fearRaw > 0.45 && !(this.chaseOn) && now > (this.nextSting || 0)) {
      this.audio.playSound('chaseSting', null, 0.75);
      this.nextSting = now + 20000;
    }
    this.chaseOn = active && fearRaw > 0.3;
    // 아주 가까우면 창귀 쪽에서 속삭임
    const g = this.nearestGhostObj;
    if (active && g && this.nearestGhost < 7 && now > (this.nextWhisper || 0)) {
      this.audio.playSound('whisper', { x: g.x, y: 1.9, z: g.y }, 0.55);
      this.nextWhisper = now + 2800 + Math.random() * 3000;
    }
    // 방향 표시: 창귀가 있는 쪽 화면 가장자리가 붉게 번진다(심장 박동에 맞춰 천천히)
    const el = ui.$('ghostDir');
    if (el) {
      if (active && g && this.nearestGhost < 16) {
        const rel = angLerp(0, Math.atan2(-(g.x - me.x), -(g.y - me.y)) - me.yaw, 1);
        const op = clamp((16 - this.nearestGhost) / 11, 0, 1) * (Math.abs(rel) > 0.55 ? 1 : 0.45);
        const pulse = 0.85 + 0.15 * Math.sin(now / 1000 * TAU * (0.95 + f * 0.7));
        el.style.opacity = String(op * pulse);
        // 화면 가장자리(타원) 위의 점: 앞이면 위, 뒤면 아래, 왼쪽이면 왼쪽
        const sx = -Math.sin(rel), sy = -Math.cos(rel), m = Math.max(Math.abs(sx), Math.abs(sy));
        const dot = el.firstElementChild;
        dot.style.left = (50 + sx / m * 50) + '%'; dot.style.top = (50 + sy / m * 50) + '%';
      } else el.style.opacity = '0';
    }
  }
  // 판이 끝났는데(사람 모두 잡힘) 내가 바로 직전까지 자유로운 사람이었으면 = 내가 마지막으로 잡힌 사람.
  // 잡힌 알림을 어떤 이유로 놓쳤더라도 잡히는 장면을 틀어 준다.
  ensureLastDeath(m) {
    if (this.death || this.me.role !== 'human' || m.winner !== 'ghost' || m.reason !== 'allCaught') return;
    if (this.deathShownAt && performance.now() - this.deathShownAt < 10000) return;
    if (!this.lastFreeAt || performance.now() - this.lastFreeAt > 2500) return;
    let by = null, bd = Infinity;
    for (const r of this.remotes.values()) {
      if (r.role !== 'ghost' || !r.known) continue;
      const d = Math.hypot(r.x - this.me.x, r.y - this.me.y);
      if (d < bd) { bd = d; by = r.id; }
    }
    this.me.jailed = true;
    try { this.startDeath({ id: this.me.id, by: bd < 6 ? by : null, x: this.me.x, y: this.me.y }); } catch (err) { console.error('death scene', err); }
  }
  get deathLeft() { return this.death ? Math.max(0, 6500 - (performance.now() - this.death.start)) : 0; }
  updateDeath(now) {
    const D = this.death;
    const t = (now - D.start) / 1000;
    const cam = this.camera;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const el = ui.$('deathCard');
    const T_BLACK = 3.9, T_CARD = 4.6, T_DONE = 5.7, T_END = 6.5;
    if (D.tiger && t < T_DONE) this.tigerDeath(D, t, now, ease);
    else if (t < T_DONE) {
      const g = this.deathGhost, u = g.userData;
      // 창귀: 2.4초까지 1.85m 앞으로 미끄러져 오고, 그 뒤 조금씩 더 다가온다
      const k = ease((t - 0.3) / 2.1);
      const dx = D.gx - D.px, dy = D.gy - D.py, d = Math.hypot(dx, dy) || 1;
      const dist = lerp(d, 1.85, k) - 0.22 * ease((t - 3.0) / 1.6);
      const lean = ease((t - 2.2) / 1.4);
      g.position.set(D.px + dx / d * dist, -0.78 * lean, D.py + dy / d * dist);
      g.rotation.y = Math.atan2(D.px - g.position.x, D.py - g.position.z) + Math.PI;
      const op = Math.min(0.92, ease(t / 0.5) * 0.92);
      u.mats[0].opacity = op; u.faceMat.opacity = Math.min(1, op * 1.3);
      A.animateGhost(g, now / 1000);
      // 몸을 숙이고 내려오며 얼굴을 눈높이에 맞춘다. 고개는 천천히 한쪽으로 기운다
      u.body.rotation.x = -0.1 - 0.44 * lean;
      u.body.position.y = 0.28 + Math.sin(now / 1000 * 0.9) * 0.06 * (1 - lean);
      u.headPivot.rotation.x = lerp(u.headPivot.rotation.x, -0.12 - u.body.rotation.x, lean);
      u.headPivot.rotation.y *= 1 - lean;
      u.headPivot.rotation.z = lerp(u.headPivot.rotation.z * 0.5, 0.3, ease((t - 2.6) / 2.4));
      u.arms.forEach((a, i) => { a.rotation.x = -0.25 * lean + Math.sin(t * 0.8 + i) * 0.05; a.rotation.z = 0; });
      // 카메라: 창귀 얼굴을 놓치지 않고 바라본다(돌아보는 동안은 원래 시선에서 섞는다)
      g.updateMatrixWorld(true);
      const hp = u.headPivot.localToWorld(new THREE.Vector3(0, 0.3, 0));
      const sink = ease((t - 2.8) / 1.2);
      cam.position.set(D.px, C.EYE_HEIGHT - 0.12 * sink + Math.sin(t * 1.6) * 0.008, D.py);
      const vx = hp.x - cam.position.x, vy = hp.y - cam.position.y, vz = hp.z - cam.position.z;
      const lookYaw = Math.atan2(-vx, -vz), lookPitch = Math.atan2(vy, Math.hypot(vx, vz));
      const turn = ease(t / 0.7);
      // 얼굴이 다가오는 동안 화각을 서서히 좁혀 얼굴이 화면을 채우게
      if (D.fov0 === undefined) D.fov0 = cam.fov;
      cam.fov = lerp(D.fov0, 42, ease((t - 2.0) / 2.2)); cam.updateProjectionMatrix();
      cam.rotation.set(lerp(D.pitch0, lookPitch, turn), angLerp(D.yaw0, lookYaw, turn) + Math.sin(t * 1.3) * 0.01, 0.05 * sink, 'YXZ');
      // 창귀 숨소리를 바로 앞에서
      this.audio.ghostVoice('__death', { x: hp.x, y: hp.y, z: hp.z }, t < T_BLACK + 0.3);
      this.audio.setHeart(t < 3.0 ? 1 : 0);
    }
    // 화면: 3.9초부터 어두워져 4.6초에 완전히 검다 → 글이 나타난다 → 5.7초부터 밝아진다
    const black = t < T_BLACK ? 0 : t < T_CARD ? ease((t - T_BLACK) / (T_CARD - T_BLACK)) : t < T_DONE ? 1 : 1 - ease((t - T_DONE) / (T_END - T_DONE));
    el.style.opacity = String(black);
    if (t > T_CARD && !D.card) { D.card = true; el.classList.add('show'); this.audio.playSound('drag', null, 0.7); this.audio.playSound('lampOff', null, 0.6); }
    if (t > T_DONE && !D.done) {
      D.done = true;
      if (D.fov0 !== undefined) { cam.fov = D.fov0; cam.updateProjectionMatrix(); }
      this.deathGhost.visible = false;
      if (this.deathTiger) this.deathTiger.visible = false;
      this.audio.ghostVoice('__death', null, false);
      el.classList.remove('show');
    }
    if (t >= T_END) this.endDeath();
    return t < T_DONE; // true면 카메라를 이 장면이 잡고 있다
  }
  // 산군에게 물려 가는 장면: 낮게 다가오다가 덮친다
  tigerDeath(D, t, now, ease) {
    const cam = this.camera, g = this.deathTiger;
    const dx = D.gx - D.px, dy = D.gy - D.py, d = Math.hypot(dx, dy) || 1;
    const leap = ease((t - 1.7) / 0.9);
    const dist = d - 1.3 * ease(t / 1.7) - (d - 1.3 - 3.3) * leap;
    g.position.set(D.px + dx / d * dist, 0, D.py + dy / d * dist);
    g.rotation.y = Math.atan2(D.px - g.position.x, D.py - g.position.z) + Math.PI;
    const dt = Math.min(0.05, (now - (D.last || now)) / 1000), moved = Math.abs((D.dist ?? dist) - dist);
    D.last = now; D.dist = dist;
    animateTiger(g, now / 1000, dt, moved, t > 1.4);
    g.updateMatrixWorld(true);
    const hp = g.userData.head.localToWorld(new THREE.Vector3(0, 0, -0.2));
    const sink = ease((t - 1.9) / 1.2);
    cam.position.set(D.px, C.EYE_HEIGHT - 0.2 * sink, D.py);
    const vx = hp.x - cam.position.x, vy = hp.y - cam.position.y, vz = hp.z - cam.position.z, k = ease(t / 0.6);
    if (D.fov0 === undefined) D.fov0 = cam.fov;
    cam.fov = lerp(D.fov0, 50, leap); cam.updateProjectionMatrix();
    cam.rotation.set(lerp(D.pitch0, Math.atan2(vy, Math.hypot(vx, vz)), k), angLerp(D.yaw0, Math.atan2(-vx, -vz), k), 0.09 * sink, 'YXZ');
    if (t > 1.6 && !D.roared) { D.roared = true; this.audio.playSound('roar', null, 0.8); }
    this.audio.setHeart(t < 3 ? 1 : 0);
  }
  endDeath() {
    if (!this.death) return;
    if (this.death.fov0 !== undefined) { this.camera.fov = this.death.fov0; this.camera.updateProjectionMatrix(); }
    this.death = null;
    if (this.deathGhost) this.deathGhost.visible = false;
    if (this.deathTiger) this.deathTiger.visible = false;
    this.audio.ghostVoice('__death', null, false);
    const el = ui.$('deathCard');
    el.classList.add('hidden'); el.classList.remove('show'); el.style.opacity = '0';
    document.body.classList.remove('dying');
    if (!this.introActive && !this.outro) document.body.classList.remove('cinematic');
    if (!this.over) { this.hints.trigger('jailed'); ui.toast(t('jailed'), { dur: 3 }); }
  }

  // 이야기 카드가 바뀌면 카메라 장면도 바꾼다
  setShot(shot) {
    this.shotObj = shot; this.shotStart = performance.now();
    // 마을 둘러보기: 지금 장소의 이름표만 밝게, 물건 후보지 표시
    const cur = shot && shot.tour;
    for (const [key, spr] of Object.entries(this.tourLabels)) {
      spr.visible = !!cur;
      spr.material.opacity = key === cur ? 1 : 0.35;
      const h = key === cur ? 1.1 : 0.7;
      spr.scale.set(h * spr.userData.aspect, h, 1);
    }
    for (const c of this.candMarks) c.visible = !!(shot && shot.candidates);
  }

  buildTourLabels() {
    this.tourLabels = {};
    for (const key of Object.keys(TOUR_LABELS)) {
      const [x, y, h] = tourLabel(key);
      const spr = A.textSprite(t('tourName_' + key), { color: '#f2dcb0', depthTest: false, height: 0.8, bg: 'rgba(10,6,6,.6)' });
      spr.position.set(x, h, y);
      spr.renderOrder = 12;
      spr.visible = false;
      this.scene.add(spr);
      this.tourLabels[key] = spr;
    }
    this.candMarks = M.TOOLS.flatMap(tl => tl.spots).map(([x, y]) => {
      const g = A.glowSprite(0xffb050, 5 * M.SCALE, { depthTest: false });
      g.position.set(x, 1.2, y); g.renderOrder = 12; g.visible = false;
      this.scene.add(g);
      return g;
    });
  }

  end() {
    if (this.death) this.endDeath();
    this.audio.stopChase && this.audio.stopChase();
    const gd = ui.$('ghostDir'); if (gd) gd.style.opacity = '0';
    this.over = true;
    this.audio.stopGhostVoices();
    this.spell.update({}, true); this.night.clear();
    ui.setFear(0);
    // 끝 장면: 내 자리에서 천천히 하늘로 올라가며 마을을 내려다본다
    const cx = this.camera.position.x, cz = this.camera.position.z;
    this.outro = { start: performance.now(), shot: { dur: 26, path: 'crane', x: cx, y: cz, yaw: this.me.yaw } };
    this.keys.clear();
    this.releaseHold();
    document.body.classList.remove('hiding');
    if (document.pointerLockElement) document.exitPointerLock();
    ui.setPrompt(null); ui.setProgress(null);
  }

  // ============================================================ 매 프레임
  loop() {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.2, this.clock.getDelta());
    const now = performance.now();
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    if (!this.over) this.updateLocal(dt, now);
    this.updateRemotes(now, dt);
    this.night.update(now, dt);
    this.updateWorldFx(now, dt);
    this.updateStones(now, dt);
    this.updateCamera(now);
    this.updateAim();
    this.updateHud(now);
    this.minimap.update(now);
    this.view.render();
    if (this.shadowBakeAt && now > this.shadowBakeAt) { this.renderer.shadowMap.needsUpdate = true; this.shadowBakeAt = 0; }
    if (this.perf) this.watchPerf(dt);
    if (this.debug) this.drawDebug();
  }

  // 높음 품질에서 프레임이 계속 떨어지면(40fps 아래가 대부분) 무거운 것부터 하나씩 끈다:
  // 1단계 달빛 그림자, 2단계 마무리 색 보정과 빛 번짐. 탭을 내렸다 온 순간처럼 튀는 프레임은 세지 않는다.
  watchPerf(dt) {
    const P = this.perf;
    if (document.hidden || dt > 0.15) return;
    P.n++; if (dt > 1 / 40) P.slow++;
    if (P.n < 240) return;
    const bad = P.slow / P.n > 0.6;
    P.n = 0; P.slow = 0;
    if (!bad || P.stage >= 2) return;
    P.stage++;
    if (P.stage === 1) {
      this.world.moon.castShadow = false;
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    } else { if (this.view.grade) this.view.grade.enabled = false; if (this.view.scatter) this.view.scatter.enabled = false; }
    console.info('graphics: lowered to stage', P.stage);
  }

  updateLocal(dt, now) {
    const me = this.me;
    if (this.introActive || (this.death && this.deathLeft > 900)) { this.focus = null; return; }
    const H = me.role === 'human';
    const locked = this.active;
    let mx = 0, mz = 0;
    const frozen = !H && this.wakeLeft > 0;
    // 점프(위아래만, 클라이언트에서 계산)
    if (me.z > 0 || me.vz > 0) {
      me.vz -= C.GRAVITY * dt;
      me.z += me.vz * dt;
      if (me.z <= 0) {
        if (me.vz < -3) this.audio.playSound('land', { x: me.x, y: 0.1, z: me.y }, H ? 0.5 : 0.25);
        me.z = 0; me.vz = 0;
      }
    }
    // 앉아 있을 때 조이스틱을 밀면 일어난다
    if (me.sit && this.joy && Math.hypot(this.joy.x, this.joy.z) > 0.3) this.standUp();
    if (locked && me.hidden === null && !frozen && !me.sit) {
      if (this.keys.has('KeyW')) mz -= 1;
      if (this.keys.has('KeyS')) mz += 1;
      if (this.keys.has('KeyA')) mx -= 1;
      if (this.keys.has('KeyD')) mx += 1;
      // 모바일 조이스틱(아날로그)
      if (this.joy && (this.joy.x || this.joy.z)) { mx += this.joy.x; mz += this.joy.z; }
    }
    const joyRun = this.joy && Math.hypot(this.joy.x, this.joy.z) > 0.92;
    const wantRun = H && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || joyRun || (this.joy && this.joy.run)) && !me.jailed;
    // 기력이 바닥나면 STAMINA_RESUME까지 찰 때까지 못 달린다
    const run = wantRun && !me.tired;
    if (run) me.crouch = false;
    if (me.jailed || !H) me.crouch = false;
    let speed = H ? (run ? C.SPEED_RUN : me.crouch ? C.SPEED_CROUCH : C.SPEED_WALK) : C.SPEED_GHOST;
    // 돌에 맞은 창귀: 잠깐 멈칫, 그 뒤 한동안 느리게
    if (!H && now < (me.stunUntil || 0)) speed = 0;
    // 돌, 산군, 등지기 등불로 느려진 정도는 서버가 한 번에 알려 준다
    else if (!H) speed *= me.mul ?? 1;
    const len = Math.hypot(mx, mz);
    const moving = len > 0;
    this.lastMoved = 0;
    if (moving) {
      // 조이스틱을 조금만 밀면 천천히(키보드는 항상 1)
      speed *= Math.max(0.35, Math.min(1, len));
      mx /= len; mz /= len;
      const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
      // 앞(-Z)은 (-sin, -cos), 오른쪽은 (cos, -sin)
      const dx = (mx * cos + mz * sin) * speed * dt;
      const dy = (-mx * sin + mz * cos) * speed * dt;
      // 프레임이 느려도 벽을 뚫지 않게 0.25m 이하로 나눠 움직인다
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25));
      let nx = me.x, ny = me.y;
      for (let i = 0; i < steps; i++) {
        nx += dx / steps; ny += dy / steps;
        if (me.jailed) [nx, ny] = M.clampJail(nx, ny, C.PLAYER_RADIUS);
        else [nx, ny] = M.resolveMove(nx, ny, C.PLAYER_RADIUS, this.col, !H);
      }
      const moved = Math.hypot(nx - me.x, ny - me.y);
      this.lastMoved = moved;
      me.x = nx; me.y = ny;
      me.bob += moved * (run ? 1.4 : 1.8);
      this.stepAcc += moved;
      const stride = H ? (run ? 1.7 : 1.3) : 1.9;
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        if (!(H && me.crouch)) this.audio.playSound(H ? 'step' : 'ghostStep', { x: me.x, y: 0.1, z: me.y }, H ? (run ? 0.35 : 0.18) : 0.15);
      }
    }
    // 실제로 움직였을 때만 달린 것으로 친다(벽에 막혀 제자리면 기력이 줄지 않는다)
    me.run = run && moving && this.lastMoved > speed * dt * 0.5;
    // 기력: 달리면 6초에 바닥, 쉬면 9초에 가득
    if (H) {
      if (me.fresh) { me.stamina = 1; me.tired = false; }
      else if (me.run) me.stamina = Math.max(0, me.stamina - dt / C.STAMINA_RUN_S);
      else me.stamina = Math.min(1, me.stamina + dt / C.STAMINA_REGEN_S);
      if (me.stamina <= 0 && !me.tired) { me.tired = true; this.audio.playSound('pant', null, 0.6); this.hints.trigger('tired'); }
      if (me.tired && me.stamina >= C.STAMINA_RESUME) me.tired = false;
    }
    if (now - this.lastSend > 1000 / C.SEND_HZ) {
      this.lastSend = now;
      this.net.send({ t: 'pos', x: +me.x.toFixed(3), y: +me.y.toFixed(3), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), run: me.run, cr: me.crouch ? 1 : 0, hidden: me.hidden !== null, tp: me.tp, z: +me.z.toFixed(2) });
    }
    this.findFocus();
    if (this.focus) this.hints.trigger('focus_' + this.focus.kind);
  }

  findFocus() {
    const me = this.me, s = this.snap;
    let f = null;
    if (!s || me.hidden !== null || this.over || me.sit) { this.focus = null; return; }
    const d = (x, y) => Math.hypot(x - me.x, y - me.y);
    if (me.role === 'ghost') {
      let best = C.SEARCH_RADIUS;
      for (const sp of M.HIDING_SPOTS) { const dd = d(sp.x, sp.y); if (dd <= best) { best = dd; f = { kind: 'search', id: sp.id }; } }
      this.focus = f; return;
    }
    if (me.jailed) { this.focus = null; return; }
    const anyJailed = s.players.some(p => p.r === 0 && p.j && !p.a);
    const carrying = s.tools.some(tl => tl.s === 1 && tl.by === me.id);
    const dShrine = d(M.SHRINE.x, M.SHRINE.y);
    // 굴 둘레 어디서든: 그 굴에 갇힌 사람이 있을 때만 구출
    const rescueCave = anyJailed && M.CAVES.find(c => d(c.rescue.x, c.rescue.y) <= c.rescue.r && s.players.some(p => p.r === 0 && p.j && !p.a && p.x !== undefined && M.nearestCave(p.x, p.y) === c));
    if (rescueCave) f = { kind: 'rescue', id: rescueCave.id };
    else if (s.ritual >= 0 && dShrine <= C.RITUAL_RADIUS) f = { kind: 'ritual', id: 0 };
    else if (carrying && dShrine <= C.PLACE_RADIUS) f = { kind: 'place', id: 0 };
    if (!f && s.sab.gj) for (const sp of M.GEUMJUL) if (d(sp.x, sp.y) <= C.GEUMJUL_RADIUS) f = { kind: 'geumjul', id: sp.id };
    if (!f) {
      // 도깨비불(가짜 도구)도 진짜처럼 '줍기'로 보인다
      let best = C.PICKUP_RADIUS;
      s.tools.forEach((tl, i) => { if (tl.s === 0) { const dd = d(tl.x, tl.y); if (dd <= best) { best = dd; f = { kind: 'pickup', id: i }; } } });
      (s.sab.wisp || []).forEach(([x, y, , i]) => { const dd = d(x, y); if (dd <= best) { best = dd; f = { kind: 'pickup', id: 100 + i }; } });
    }
    // 돌무더기: 돌이 다 차 있지 않을 때만
    if (!f && s.pe && (me.stones ?? 0) < this.stoneMax && M.STONE_PILES) {
      let best = C.STONE_PILE_RADIUS;
      for (const q of M.STONE_PILES) {
        const dd = d(q.x, q.y);
        if (dd <= best) { best = dd; f = this.pileEmpty.has(q.id) ? { kind: 'pileEmpty', id: q.id } : { kind: 'stones', id: q.id }; }
      }
    }
    if (!f && d(M.CLUE.x, M.CLUE.y) <= C.CLUE_RADIUS) f = { kind: 'clue', id: 0 };
    if (!f) {
      let best = C.HIDE_RADIUS;
      for (const sp of M.HIDING_SPOTS) { const dd = d(sp.x, sp.y); if (dd <= best) { best = dd; f = { kind: 'hide', id: sp.id }; } }
    }
    this.focus = f;
  }

  updateRemotes(now, dt) {
    const renderT = Date.now() + (this.offset || 0) - C.INTERP_DELAY_MS;
    const viewerGhost = this.me.role === 'ghost';
    const cam = this.camera.position;
    let nearestGhost = Infinity, nearestHuman = Infinity, nearestGhostObj = null;
    const lit = []; // 사람 등불 위치(창귀가 비치는지)
    for (const r of this.remotes.values()) {
      if (!r.known || !r.buf.length) { r.obj.visible = false; continue; }
      // 보간
      const b = r.buf;
      let a = b[0], c = b[b.length - 1];
      for (let i = 0; i < b.length - 1; i++) if (b[i].t <= renderT && b[i + 1].t >= renderT) { a = b[i]; c = b[i + 1]; break; }
      const span = c.t - a.t;
      const k = span > 0 ? clamp((renderT - a.t) / span, 0, 1) : 1;
      const nx = lerp(a.x, c.x, k), ny = lerp(a.y, c.y, k);
      const moved = Math.hypot(nx - r.x, ny - r.y);
      r.x = nx; r.y = ny;
      r.yaw = angLerp(a.yaw, c.yaw, k); r.pitch = lerp(a.pi, c.pi, k); r.run = c.run;
      r.z = lerp(a.z || 0, c.z || 0, k);
      r.obj.position.set(r.x, r.z, r.y);
      r.obj.rotation.y = r.yaw;
      // 발소리
      if (moved > 0 && moved < 2) {
        r.stepAcc = (r.stepAcc || 0) + moved;
        const stride = r.role === 'ghost' ? 1.9 : r.run ? 1.7 : 1.3;
        if (r.stepAcc > stride) {
          r.stepAcc = 0;
          if (r.role === 'ghost') this.audio.playSound('ghostStep', { x: r.x, y: 0.1, z: r.y }, 0.6);
          else if (!r.hidden && !r.jailed && !r.crouch) this.audio.playSound('step', { x: r.x, y: 0.1, z: r.y }, r.run ? 1.6 : 0.6); // 웅크린 사람은 소리가 없다
        }
      }
      if (r.role === 'human' && !r.hidden && !r.jailed && !r.away) lit.push([r.x, r.y]);
      if (r.role === 'ghost') { const dg = Math.hypot(r.x - this.me.x, r.y - this.me.y); if (dg < nearestGhost) { nearestGhost = dg; nearestGhostObj = r; } }
      if (r.role === 'human' && !r.hidden && !r.jailed && !r.away) nearestHuman = Math.min(nearestHuman, Math.hypot(r.x - this.me.x, r.y - this.me.y));
    }
    this.nearestHuman = nearestHuman;
    if (this.me.role === 'human' && !this.me.jailed && this.me.hidden === null) lit.push([this.me.x, this.me.y]);
    this.nearestGhost = nearestGhost; this.nearestGhostObj = nearestGhostObj;

    for (const r of this.remotes.values()) {
      if (!r.known) { if (r.role === 'ghost') this.audio.ghostVoice(r.id, null, false); continue; }
      const d = Math.hypot(r.x - cam.x, r.y - cam.z);
      const ud = r.obj.userData;
      if (r.role === 'human') {
        const show = !r.hidden && !r.away && this.spectateId !== r.id;
        r.obj.visible = show;
        if (!show) continue;
        // 웅크린 사람은 낮게
        r.obj.scale.y += ((r.crouch ? 0.68 : 1) - r.obj.scale.y) * Math.min(1, dt * 10);
        const dotRange = viewerGhost ? C.LANTERN_DOT_GHOST : C.LANTERN_DOT_HUMAN;
        const dotOn = !r.jailed;
        ud.dot.visible = dotOn && d < dotRange;
        ud.dot.material.opacity = clamp((dotRange - d) / 4, 0, 1) * 0.9;
        ud.lantern.visible = dotOn;
        // 이름은 사람끼리, 가까울 때만. 갇힌 사람 이름은 흐리게
        r.label.visible = !viewerGhost && d < 12;
        r.label.material.opacity = r.jailed ? 0.3 : clamp((12 - d) / 3, 0, 1);
      } else {
        // 창귀: 사람 등불이 닿거나 가까울 때만 어슴푸레
        let target;
        if (viewerGhost) target = 0.55;
        else {
          let litBy = d < C.GHOST_VISIBLE_NEAR;
          const lr = (this.snap && this.snap.sab.fog ? C.FOG_LANTERN_RADIUS : C.LANTERN_RADIUS) * 0.7;
          for (const [lx, ly] of lit) if (Math.hypot(lx - r.x, ly - r.y) < lr) { litBy = true; break; }
          for (const L of this.lamps) if (L.on && Math.hypot(L.g.position.x - r.x, L.g.position.z - r.y) < 6) { litBy = true; break; }
          target = litBy ? (d < 4 ? 0.88 : d < C.GHOST_VISIBLE_NEAR ? 0.75 : 0.5) : 0;
        }
        // 사람에게만 창귀 숨소리가 들린다(깨어난 뒤)
        this.audio.ghostVoice(r.id, { x: r.x, y: 1.7 + r.z, z: r.y }, !viewerGhost && !this.introActive && !this.over && !(this.wakeLeft > 0) && d < 30);
        r.vis = lerp(r.vis, target, 1 - Math.exp(-dt * 3));
        r.obj.visible = r.vis > 0.01;
        for (const m of ud.mats) m.opacity = r.vis;
        ud.faceMat.opacity = Math.min(1, r.vis * 1.6);
        r.label.visible = viewerGhost && d < 14;
        r.label.material.opacity = 0.6;
        if (this.death && this.death.by === r.id && this.deathLeft > 900) r.obj.visible = false;
        if (this.spectateId === r.id) r.obj.visible = false; // 갇힌 사람이 이 창귀 시점을 보는 중
        // 돌에 맞으면 1.5초 동안 드러나고, 휘청이는 동안 뒤로 젖혀진다
        const sinceHit = r.hitAt ? (now - r.hitAt) / 1000 : 99;
        // 둔갑이 풀린 순간: 2초 동안 또렷하게 드러난다
        const sinceUn = r.unmaskAt ? (now - r.unmaskAt) / 1000 : 99;
        if (sinceUn < 2 && !viewerGhost) { r.vis = Math.max(r.vis, 0.9 * (1 - sinceUn / 2) + 0.1); r.obj.visible = true; for (const m of ud.mats) m.opacity = r.vis; ud.faceMat.opacity = Math.min(1, r.vis * 1.6); }
        if (sinceHit < 1.5 && !viewerGhost) { r.vis = Math.max(r.vis, 0.85 * (1 - sinceHit / 1.5) + 0.1); r.obj.visible = true; for (const m of ud.mats) m.opacity = r.vis; ud.faceMat.opacity = Math.min(1, r.vis * 1.6); }
        if (r.obj.visible) A.animateGhost(r.obj, now / 1000 + r.x * (r.hit ? 0.5 : 1));
        // 낚아채기: 두 팔을 앞으로 확 뻗었다 거둔다(0.55초)
        const sl = r.lungeAt ? (now - r.lungeAt) / 550 : 9;
        if (sl < 1) {
          const k = sl < 0.25 ? sl / 0.25 : 1 - (sl - 0.25) / 0.75;
          ud.arms.forEach((a) => { a.rotation.x = 1.45 * k; });
          if (r.obj.visible) { r.vis = Math.max(r.vis, 0.8 * k); for (const m of ud.mats) m.opacity = r.vis; }
        }
        const stag = r.hit === 2 || sinceHit < C.STONE_STUN_S ? Math.max(0, 1 - sinceHit / 1.2) : 0;
        r.obj.rotation.x = -0.35 * stag + (stag ? Math.sin(now / 40) * 0.05 * stag : 0);
      }
    }
  }

  updateWorldFx(now, dt) {
    const s = this.snap;
    const me = this.me;
    const H = me.role === 'human';
    // 새벽: 하늘과 안개가 아주 천천히 밝아진다
    const el = s ? s.el : this.elapsedAtStart + (now - this.localStart) / 1000;
    const frac = clamp(el / this.duration, 0, 1);
    const k = this.world.setDawn(frac);
    this.frac = frac;
    this.world.update(now / 1000, dt, this.camera);
    // 설명 장면(역할, 전설, 마을 둘러보기, 규칙)과 끝 장면은 달빛을 켜고 밝게, 안개를 걷어 잘 보이게
    const cine = this.introActive || !!this.outro;
    this.cineLight = lerp(this.cineLight ?? (cine ? 1 : 0), cine ? 1 : 0, 1 - Math.exp(-dt * 1.5));
    const cl = this.cineLight;
    // 그믐 안개가 끼면 달빛도 줄고 안개가 아주 짙어진다(사람 화면)
    const lampsOut = !!(s && s.sab && s.sab.fog) && H;
    this.world.setCinemaLight(cl, lampsOut ? 1.2 : this.world.playMoon);
    this.renderer.toneMappingExposure = 2.05 + 0.05 * cl;
    let fogT;
    if (cl > 0.5) {
      this.world.setAmbient('cinema', 2.4);
      fogT = 0.008;
    } else if (H) {
      this.world.setAmbient('play', (lampsOut ? 2.8 : 4.0) + 0.3 * k);
      fogT = (lampsOut ? 0.05 : 0.009) - 0.002 * k;
    } else {
      // 창귀 시야: 조금 더 멀리, 푸르게
      this.world.setAmbient('ghost', 4.0 + 0.3 * k);
      fogT = 0.009;
    }
    // 안개 짙기는 몇 초에 걸쳐 바뀐다(등불 끄기, 새벽 등으로 갑자기 바뀌지 않게)
    const fg = this.scene.fog;
    fg.density += (fogT - fg.density) * (1 - Math.exp(-dt * (cl > 0.5 ? 3 : 0.8)));
    // 그믐 안개: 안개 빛을 잿빛으로(밤하늘색 대신)
    this.fogTint = lerp(this.fogTint || 0, lampsOut ? 1 : 0, 1 - Math.exp(-dt * 0.8));
    if (this.fogTint > 0.01) fg.color.lerp(FOG_GREY, 0.55 * this.fogTint);
    // 안개 속 헛것·붉은 눈·속삭임(내 화면만)
    if (this.fogFx) this.fogFx.update(now, dt, me, me.yaw, lampsOut && !me.jailed && me.hidden === null && !this.death && !this.over && !this.introActive, this.nearestGhost ?? Infinity);

    // 내 등불
    const dark = !!(s && s.sab.fog);
    const spect = this.spectateId && this.remotes.get(this.spectateId);
    const lanternOn = ((H && !me.jailed && me.hidden === null) || !!spect) && !this.introActive && !this.outro;
    this.lantern.distance = dark ? C.FOG_LANTERN_RADIUS : C.LANTERN_RADIUS;
    let inten = 0;
    if (lanternOn) {
      const tt = now / 1000;
      const ng = spect ? Infinity : this.nearestGhost;
      if (ng < C.LANTERN_SWAY_DIST) {
        // 창귀가 가까우면 천천히 출렁이며 약간 어두워진다(1.1Hz, 깜빡임 없음)
        const closeness = 1 - ng / C.LANTERN_SWAY_DIST;
        inten = A.COLORS.lanternPower * (1 - 0.3 * closeness) * (1 + 0.16 * closeness * Math.sin(tt * TAU * 1.1));
      } else inten = A.COLORS.lanternPower * (0.97 + 0.03 * Math.sin(tt * TAU * 0.5));
      if (dark) inten *= 0.8;
    }
    this.lantern.intensity = inten;
    if (this.death) {
      // 잡히는 장면: 등불이 천천히 흔들리다(1.5Hz) 꺼진다
      const dt2 = (now - this.death.start) / 1000;
      const fade = dt2 < 4.4 ? clamp(1 - (dt2 - 1.2) / 2.8, 0.22, 1) : 0;
      this.lantern.intensity = A.COLORS.lanternPower * fade * (0.75 + 0.25 * Math.sin(dt2 * TAU * 1.5));
      this.lanternMesh.visible = fade > 0.05 && me.role === 'human';
    }
    // 창귀가 가까울수록: 심장 소리, 화면 가장자리가 어두워지고 붉어진다(서서히)
    let fear = 0;
    if (H && !me.jailed && !this.introActive && !this.over && !(this.wakeLeft > 0)) {
      const ng = this.nearestGhost;
      fear = Math.max(clamp(1 - (ng - 3) / 15, 0, 1), this.night.press || 0);
    }
    this.fear = lerp(this.fear || 0, fear, 1 - Math.exp(-dt * 1.5));
    if (!this.death) this.audio.setHeart(this.fear);
    ui.setFear(this.fear);
    this.updateChase(now, fear);
    if (this.fear > 0.35) this.hints.trigger('ghostNear');
    this.lanternMesh.visible = H && !me.jailed && me.hidden === null && !spect && !this.introActive && !this.outro;
    // 걸을 때 등불이 흔들림(2Hz 이하)
    const sway = Math.sin(me.bob * 0.9);
    this.lantern.position.set(0.28 + sway * 0.03, -0.3 + Math.abs(sway) * 0.02, -0.35);
    this.lanternMesh.position.set(0.24 + sway * 0.008, -0.27 + Math.abs(sway) * 0.006, -0.55);
    this.lanternMesh.rotation.z = sway * 0.08;

    // 풀벌레: 창귀가 25m 안이면 끊긴다
    if (H) {
      const ng = this.nearestGhost;
      if (ng < C.CRICKET_CUT_DIST) this.audio.setCrickets(false);
      else if (ng > C.CRICKET_BACK_DIST) this.audio.setCrickets(true);
    } else this.audio.setCrickets(true);

    // 도구
    const cam = this.camera.position;
    this.tools.forEach((tl, i) => {
      const g = this.toolObjs[i];
      if (tl.s === 1) { g.visible = false; return; }
      g.visible = true;
      if (tl.s === 2) {
        const a = i / 5 * TAU;
        g.position.set(M.SHRINE.x + Math.cos(a) * 1.7, 1.55, M.SHRINE.y + Math.sin(a) * 1.7);
      } else g.position.set(tl.x, 0, tl.y);
      const d = Math.hypot(g.position.x - cam.x, g.position.z - cam.z);
      g.userData.glow.material.opacity = tl.s === 2 ? 0.35 : clamp((C.TOOL_GLOW_DIST - d) / 2, 0, 1) * 0.55;
    });
    // 도깨비불: 멀리서는 진짜 도구와 똑같이 빛나고, 가까이 가면 푸르게 흔들린다
    for (const w of this.wispObjs) {
      if (!w.visible) continue;
      const d = Math.hypot(w.position.x - cam.x, w.position.z - cam.z);
      const near = H && d < C.WISP_TELL_DIST;
      const fl = 0.5 + 0.5 * Math.sin(now / 90 + w.position.x);
      w.userData.glow.material.opacity = clamp((C.TOOL_GLOW_DIST - d) / 2, 0, 1) * 0.55 * (near ? 0.4 : 1);
      w.userData.blue.material.opacity = near ? 0.35 + 0.4 * fl : 0;
      w.position.y = near ? 0.04 * fl : 0;
    }
    // 금줄 자리: 붙잡고 있는 곳은 밝게, 빈 곳은 깜빡인다
    for (const g of this.geumjulObjs) {
      if (!g.visible) continue;
      const pulse = 0.5 + 0.5 * Math.sin(now / 180);
      g.userData.ring.material.opacity = g.userData.held ? 0.85 : 0.25 + 0.4 * pulse;
      g.userData.glow.material.opacity = g.userData.held ? 0.9 : 0.3 + 0.4 * pulse;
    }
    // 의식 진행
    const rp = s && s.ritual >= 0 ? s.ritual : -1;
    this.ritualRing.material.opacity = rp < 0 ? 0 : 0.15 + rp * 0.7;


    // 표시(핑 등): 거리와 상관없이 읽히도록 크기 조절
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const mk = this.markers[i];
      const left = mk.until - now;
      if (left <= 0) { this.scene.remove(mk.spr); mk.spr.material.map.dispose(); mk.spr.material.dispose(); this.markers.splice(i, 1); continue; }
      const d = mk.spr.position.distanceTo(cam);
      const sc = clamp(d * 0.05, 0.45, 3) * (mk.big ? 1.4 : 1);
      mk.spr.scale.set(sc * mk.spr.userData.aspect, sc, 1);
      mk.spr.material.opacity = clamp(left / 600, 0, 1);
    }
    // 호랑이 울음: 창귀 화면에 사람 위치
    if (!this.revealMarks) this.revealMarks = [];
    const pts = this.me.role === 'ghost' ? (this.revealPts || []) : [];
    while (this.revealMarks.length < pts.length) {
      const sp = A.glowSprite(0x9fc0ff, 2.5, { depthTest: false });
      sp.renderOrder = 9;
      this.scene.add(sp);
      this.revealMarks.push(sp);
    }
    this.revealMarks.forEach((sp, i) => {
      sp.visible = i < pts.length;
      if (sp.visible) sp.position.set(pts[i][0], 1.2, pts[i][1]);
    });
  }

  updateCamera(now) {
    const me = this.me;
    const cam = this.camera;
    if (this.death && !this.outroPending && this.updateDeath(now)) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      this.audio.setListener(cam.position, fwd, new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion));
      return;
    }
    if (this.introActive || this.outro) {
      const shot = this.outro ? this.outro.shot : this.shotObj || SHOTS[0];
      const st = this.outro ? this.outro.start : this.shotStart;
      const k = clamp((now - st) / (shot.dur * 1000), 0, 1);
      shotCamera(cam, shot, k, this.me);
      this.phantom.visible = !this.outro && !!shot.phantom;
      if (this.phantom.visible) {
        A.animateGhost(this.phantom, now / 1000);
        const op = 0.55 * clamp(k * 3, 0, 1);
        this.phantom.userData.mats[0].opacity = op;
        this.phantom.userData.faceMat.opacity = Math.min(1, op * 1.6);
      }
      // 둘러보기 이름표: 멀리 있어도 읽히게 거리에 맞춰 크기 조절
      const cur = shot.tour;
      if (cur) for (const [key, spr] of Object.entries(this.tourLabels)) {
        const d = spr.position.distanceTo(cam.position);
        const h = (key === cur ? 0.075 : 0.045) * Math.max(8, d);
        spr.scale.set(h * spr.userData.aspect, h, 1);
      }
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      this.audio.setListener(cam.position, fwd, new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion));
      return;
    }
    this.phantom.visible = false;
    const spect = this.me.jailed && this.spectateId ? this.remotes.get(this.spectateId) : null;
    if (spect && spect.known && !spect.jailed && !spect.hidden) {
      cam.position.set(spect.x, spect.role === 'ghost' ? 2.05 : C.EYE_HEIGHT, spect.y);
      cam.rotation.set(spect.pitch, spect.yaw, 0, 'YXZ');
      if (cam.fov !== 72) { cam.fov = 72; cam.updateProjectionMatrix(); }
    } else {
      if (this.spectateId) { this.spectateId = null; this.spectateIdx = -1; }
      let x = me.x, y = me.y, eye = C.EYE_HEIGHT;
      if (me.hidden !== null) {
        const sp = M.HIDING_SPOTS[me.hidden];
        if (sp) { x = sp.x; y = sp.y; }
        eye = C.EYE_HEIGHT_HIDDEN;
      }
      // 웅크리면 눈높이가 부드럽게 내려간다
      me.eyeK = (me.eyeK ?? 0) + (((me.crouch && me.hidden === null) ? 1 : 0) - (me.eyeK ?? 0)) * Math.min(1, 0.2);
      if (me.hidden === null) eye -= (C.EYE_HEIGHT - C.EYE_HEIGHT_CROUCH) * me.eyeK;
      const bob = me.hidden === null ? Math.sin(me.bob * 1.8) * 0.035 : 0;
      // 쫓길 때: 시야가 조금 좁아지고(터널), 1Hz 이하로 아주 작게 흔들린다
      const fr = me.role === 'human' && !me.jailed ? (this.fear || 0) : 0;
      const tt = now / 1000;
      const shake = fr * fr;
      const qk = this.night.quake || 0; // 산군 발소리에 땅이 울린다
      cam.position.set(x + Math.sin(tt * 0.9) * 0.012 * shake, eye + bob + (me.hidden === null ? me.z : 0) + Math.sin(tt * 0.7 + 1) * 0.01 * shake - Math.abs(Math.sin(tt * 38)) * 0.035 * qk - (this.sitK || 0) * 0.65, y);
      this.sitK = (this.sitK || 0) + ((me.sit ? 1 : 0) - (this.sitK || 0)) * 0.12;
      const hs = this.hitShakeAt ? Math.max(0, 1 - (now - this.hitShakeAt) / 700) : 0;
      cam.rotation.set(me.pitch + Math.sin(tt * 0.83) * 0.006 * shake + Math.sin(tt * 47) * 0.03 * hs + 0.08 * hs, me.yaw + Math.sin(tt * 0.61 + 2) * 0.008 * shake + Math.sin(tt * 39 + 1) * 0.03 * hs, Math.sin(tt * 0.5) * 0.018 * shake + 0.06 * hs, 'YXZ');
      const lg = this.lungeAt ? (now - this.lungeAt) / 450 : 9;
      let fov = 72 - 9 * fr;
      if (lg < 1) {
        const k = lg < 0.3 ? lg / 0.3 : 1 - (lg - 0.3) / 0.7;
        fov -= 7 * k;
        cam.position.x -= Math.sin(me.yaw) * 0.35 * k; cam.position.z -= Math.cos(me.yaw) * 0.35 * k; cam.position.y -= 0.15 * k;
      }
      if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    this.audio.setListener(cam.position, fwd, up);
  }

  updateHud(now) {
    const me = this.me, s = this.snap;
    ui.setWake(this.introActive || this.over ? 0 : this.wakeLeft || 0, me.role);
    ui.setClock(this.frac || 0);
    ui.setTopLeft(this.code, this.net.rtt, this.debug ? `${Math.round(this.fps)}fps` : '');
    if (this.over) return;
    const H = me.role === 'human';
    // 달리기 기력, 웅크림, 돌
    const mh = ui.$('moveHud');
    const showMove = H && !me.jailed && !this.introActive;
    mh.classList.toggle('hidden', !showMove);
    if (showMove) {
      mh.firstElementChild.firstElementChild.style.width = (me.stamina * 100).toFixed(1) + '%';
      mh.classList.toggle('tired', !!me.tired);
      mh.classList.toggle('full', me.stamina > 0.995 && !me.run);
      ui.$('crouchTag').textContent = me.crouch ? t('crouchOn') : '';
      const cd = Math.ceil(me.stoneCd || 0);
      ui.$('stoneTag').textContent = cd > 0 && me.stones > 0 ? t('stoneTagCd', { n: me.stones, cd }) : t('stoneTag', { n: me.stones ?? 0 });
      ui.setJob(me.job, me.jobCd || 0, me.heavy, me.fresh);
    }
    // 감옥
    const jailHud = ui.$('jailHud');
    jailHud.classList.toggle('hidden', !(H && me.jailed));
    ui.$('crosshair').classList.toggle('hidden', me.hidden !== null);
    if (H && me.jailed) {
      const cd = s && s.me ? Math.ceil(s.me.sig || 0) : 0;
      ui.$('signalBtn').textContent = cd > 0 ? t('act_signalCd', { n: cd }) : t('act_signal');
      ui.$('signalBtn').disabled = cd > 0;
      const sp = this.spectateId && this.remotes.get(this.spectateId);
      ui.$('jailSpect').textContent = sp ? t(sp.role === 'ghost' ? 'spectatingGhost' : 'spectating', { name: sp.name }) : t('spectate');
      ui.setPrompt(null);
      return;
    }
    if (me.hidden !== null) { ui.setPrompt(t('act_unhide')); return; }
    if (me.sit) { ui.setPrompt(null); return; }
    const f = this.focus;
    if (!f) { ui.setPrompt(null); return; }
    if (f.kind === 'pileEmpty') { ui.setPrompt(t('pileEmpty', { s: Math.ceil(this.pileEmpty.get(f.id) || 0) })); return; }
    const instant = f.kind === 'hide' || f.kind === 'clue' || f.kind === 'ritual';
    const toolKey = f.id >= 100 ? M.TOOLS[((f.id - 100) * 2 + 1) % M.TOOLS.length].key : f.kind === 'pickup' ? M.TOOLS[f.id].key : '';
    const txt = f.kind === 'pickup' ? t('act_pickup', { tool: t('tool_' + toolKey) }) : t('act_' + f.kind);
    const sfx = this.touch ? '_touch' : '';
    ui.setPrompt(txt, instant ? t('pressE' + sfx) : t('holdE' + sfx));
  }

  // ============================================================ 디버그(?debug=1)
  drawDebug() {
    const cv = document.getElementById('debugMap');
    if (!cv) return;
    const g = cv.getContext('2d');
    const k = cv.width / M.MAP_SIZE;
    const P = (x, y) => [x * k, y * k];
    g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#16201a';
    g.beginPath(); M.FOREST_POLY.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.fill();
    g.strokeStyle = '#1f3b52'; g.lineWidth = M.STREAM.width * k;
    g.beginPath(); M.STREAM.points.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.stroke();
    g.strokeStyle = '#3a3026'; g.lineWidth = M.PATH_WIDTH * k;
    for (const p of M.PATHS) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.stroke(); }
    g.fillStyle = '#555';
    for (const b of M.BUILDINGS) g.fillRect(b.x * k, b.y * k, b.w * k, b.h * k);
    g.strokeStyle = '#888'; g.lineWidth = 1.5;
    for (const w of M.WALLS) { g.beginPath(); w.pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.stroke(); }
    const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * k, y * k, r, 0, TAU); g.fill(); };
    for (const c of this.col.circles) dot(c.x, c.y, Math.max(1, c.r * k), c.cave ? '#444' : '#203024');
    for (const sp of M.HIDING_SPOTS) dot(sp.x, sp.y, 2.5, '#2f6b3a');
    const s = this.snap;
    if (s) {
      s.lamps.forEach((v, i) => dot(M.LAMPS[i][0], M.LAMPS[i][1], 3, v ? '#ffb050' : '#553'));
      s.tools.forEach(tl => { if (tl.s !== 1) dot(tl.x, tl.y, 4, tl.s === 2 ? '#fff' : '#ff8'); });
      (s.sab.wisp || []).forEach(([x, y]) => dot(x, y, 4, '#8af'));
    }
    dot(M.SHRINE.x, M.SHRINE.y, 4, '#c9a');
    for (const c of M.CAVES) dot(c.x, c.y, 4, '#a55');
    for (const r of this.remotes.values()) if (r.known) dot(r.x, r.y, 4, r.role === 'ghost' ? '#9cf' : r.jailed ? '#777' : r.hidden ? '#585' : '#fa5');
    dot(this.me.x, this.me.y, 5, '#fff');
    g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(this.me.x * k, this.me.y * k);
    g.lineTo((this.me.x - Math.sin(this.me.yaw) * 6) * k, (this.me.y - Math.cos(this.me.yaw) * 6) * k); g.stroke();
    const txt = document.getElementById('debugText');
    if (txt) txt.textContent =
      `fps ${this.fps.toFixed(0)}  rtt ${Math.round(this.net.rtt)}ms  tick ${s ? s.tick : '-'}ms\n` +
      `me ${this.me.role} (${this.me.x.toFixed(1)}, ${this.me.y.toFixed(1)}) tp${this.me.tp} ${this.me.hidden !== null ? 'hidden' : ''}${this.me.jailed ? 'jailed' : ''}\n` +
      `seed ${this.seed}  rem ${s ? s.rem : '-'}s  ritual ${s ? s.ritual : '-'}  draw ${this.renderer.info.render.calls}`;
  }

  dispose() {
    this.audio.inGame = false;
    this.audio.stopChase && this.audio.stopChase();
    { const gd = ui.$('ghostDir'); if (gd) gd.style.opacity = '0'; }
    this.disposed = true;
    if (this.death) this.endDeath();
    if (this.touchCtl) this.touchCtl.dispose();
    this.spell.dispose(); this.night.dispose();
    this.minimap.toggleBig(false);
    this.audio.stopGhostVoices();
    ui.setFear(0); ui.setWake(0); ui.setRole(null);
    document.body.classList.remove('role-ghost', 'role-human');
    document.removeEventListener('keydown', this._kd);
    document.removeEventListener('keyup', this._ku);
    document.removeEventListener('mousemove', this._mm);
    document.removeEventListener('mousedown', this._md);
    if (this.fogFx) this.fogFx.dispose();
    document.removeEventListener('pointerlockchange', this._plc);
    window.removeEventListener('blur', this._blur);
    document.body.classList.remove('hiding');
    if (document.pointerLockElement) document.exitPointerLock();
    this.view.dispose();
  }
}
