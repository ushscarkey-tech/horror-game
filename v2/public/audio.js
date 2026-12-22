// Web Audio로 코드에서 만드는 소리. 파일은 쓰지 않는다.
// 나중에 파일로 바꿀 수 있게 모든 소리는 playSound(name, position, gain) 하나로 부른다.
// position이 없으면 방향 없는 소리(호랑이 울음, 종소리 등).

const MAX_DIST = 60;

// ---------------------------------------------------------------- 배경 음악
// 플랫·샵 네 음을 오르골처럼 천천히 되풀이한다. 음을 바꾸려면 이 줄만 고치면 된다.
export const BGM_NOTES = ['D#4', 'A#3', 'C#4', 'F#3'];
const BGM_STEP_S = 2.1;      // 음 하나의 길이(느리게)
const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteFreq(n) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) return 440;
  const semi = NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * Math.pow(2, (semi - 69) / 12);
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    // 기본 볼륨을 올렸다(예전 저장값 gmg_vol은 무시하고 새 키를 쓴다)
    this.volume = 0.85;
    try { const v = parseFloat(localStorage.getItem('gmg_vol2')); if (v >= 0 && v <= 1) this.volume = v; } catch {}
    this.listenerPos = { x: 0, y: 0, z: 0 };
    this.cricketLevel = 1;
    this.music = 0.6;
    try { const v = parseFloat(localStorage.getItem('gmg_music')); if (v >= 0 && v <= 1) this.music = v; } catch {}
    this.bgmMode = null;
    this.ghostVoices = new Map();
    // 소리 보정 설정(처음 설정 창이나 메뉴에서 바꾼다)
    const num = (k, d) => { try { const v = parseFloat(localStorage.getItem(k)); if (v >= 0 && v <= 1) return v; } catch {} return d; };
    this.sfxVol = num('gmg_sfx', 1);     // 효과음(발소리, 창귀 숨소리 등)
    this.ambVol = num('gmg_amb', 1);     // 주변 소리(풀벌레, 바람)
    this.swapLR = false; this.outMode = 'phones';
    try { this.swapLR = localStorage.getItem('gmg_swap') === '1'; if (localStorage.getItem('gmg_out') === 'speakers') this.outMode = 'speakers'; } catch {}
    this.listenerFwd = { x: 0, y: 0, z: -1 };
  }
  // 헤드폰이면 HRTF(앞뒤까지 구분), 스피커면 좌우만 나누는 방식이 더 또렷하다
  panModel() { return this.outMode === 'speakers' ? 'equalpower' : 'HRTF'; }

  // 사용자 입력 뒤에 한 번 호출(브라우저 자동 재생 정책)
  init() {
    if (this.ctx) { this.unlock(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.unlock();
    // 탭을 다시 열거나 전화가 끝난 뒤 멈춘 소리를 되살린다
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.unlock(); });
    // 마스터: 컴프레서 -> 볼륨 -> 상한 -> 출력
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -20;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.ceiling = ctx.createGain();
    this.ceiling.gain.value = 1.0; // 상한 게인(갑자기 큰 소리는 앞의 컴프레서가 막는다)
    // 컴프레서 뒤 보정 게인: 전체가 너무 작게 들리지 않게
    this.makeup = ctx.createGain(); this.makeup.gain.value = 1.8;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3; this.limiter.knee.value = 0; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001; this.limiter.release.value = 0.1;
    // 마지막에 좌우를 바꿀 수 있는 단(이어폰을 반대로 꼈거나 좌우가 바뀐 장치)
    this.split = ctx.createChannelSplitter(2);
    this.merge = ctx.createChannelMerger(2);
    this.comp.connect(this.makeup).connect(this.master).connect(this.ceiling).connect(this.limiter).connect(this.split);
    this.wireLR();
    this.merge.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxVol;
    this.sfx.connect(this.comp);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = this.ambVol;
    this.ambBus.connect(this.comp);
    this.amb = ctx.createGain();
    this.amb.gain.value = 0;
    this.amb.connect(this.ambBus);
    this.noise = this.makeNoise();
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(4.5);
    this.reverbOut = ctx.createGain(); this.reverbOut.gain.value = 0.9;
    this.reverb.connect(this.reverbOut).connect(this.comp);
    this.bgmBus = ctx.createGain(); this.bgmBus.gain.value = 0;
    this.bgmBus.connect(this.comp);
    this.bgmBus.connect(this.reverb);
    this.heart = ctx.createGain(); this.heart.gain.value = 0;
    this.heart.connect(this.comp);
    this.heartNext = 0; this.heartRate = 1; this.heartLevel = 0;
    this.startCrickets();
    if (this.pendingBgm) { const m = this.pendingBgm; this.pendingBgm = null; this.setBgm(m); }
  }

  // 모바일(특히 아이폰) 소리 잠금 풀기: 사용자 입력 안에서 불러야 한다
  unlock() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch {} }
    // 아주 짧은 무음 버퍼를 한 번 재생하면 iOS가 소리 출력을 연다
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0);
    } catch {}
    // 아이폰 무음 스위치가 켜져 있어도 들리게: 오디오 세션을 '재생'으로 바꾼다(iOS 17 이상)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    // 그보다 오래된 iOS: 무음 HTML 오디오를 반복 재생하면 미디어 재생으로 취급된다
    if (/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document && !this.silentEl) {
      try {
        const el = document.createElement('audio');
        el.src = silentWav();
        el.loop = true; el.setAttribute('playsinline', ''); el.volume = 0.01;
        const p = el.play(); if (p && p.catch) p.catch(() => {});
        this.silentEl = el;
      } catch {}
    }
  }

  makeImpulse(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buf;
  }

  // ------------------------------------------------------------ 배경 음악
  // mode: 'menu'(접속, 로비) | 'story'(이야기) | 'play'(게임 중, 작게) | 'end' | null(끔)
  setBgm(mode) {
    if (!this.ctx) { this.pendingBgm = mode; return; }
    this.bgmMode = mode;
    const lvl = { menu: 0.8, story: 0.75, play: 0.3, end: 0.7 }[mode] ?? 0;
    this.bgmBus.gain.setTargetAtTime(lvl * this.music, this.ctx.currentTime, 1.2);
    if (mode && !this.bgmTimer) {
      this.bgmStep = 0;
      this.bgmNext = this.ctx.currentTime + 0.3;
      this.startDrone();
      this.bgmTimer = setInterval(() => this.bgmTick(), 200);
    }
  }
  setMusic(v) {
    this.music = v;
    try { localStorage.setItem('gmg_music', String(v)); } catch {}
    if (this.ctx) this.setBgm(this.bgmMode);
  }
  bgmTick() {
    const ctx = this.ctx;
    while (this.bgmNext < ctx.currentTime + 0.6) {
      const i = this.bgmStep % BGM_NOTES.length;
      const loop = Math.floor(this.bgmStep / BGM_NOTES.length);
      let f = noteFreq(BGM_NOTES[i]);
      // 되풀이할 때마다 아주 조금씩 음이 처진다(태엽이 풀리는 오르골처럼), 4바퀴마다 제자리
      f *= Math.pow(2, -(loop % 4) * 9 / 1200);
      // 가끔 한 옥타브 아래에서 울린다
      if (loop % 3 === 2 && i === 3) f /= 2;
      this.musicBox(f, this.bgmNext, i === 0 ? 1 : 0.8);
      // 음 사이 길이가 조금씩 흔들린다
      this.bgmNext += BGM_STEP_S * (1 + (Math.random() - 0.5) * 0.08) + (i === 3 ? BGM_STEP_S * 0.6 : 0);
      this.bgmStep++;
    }
  }
  musicBox(f, t, v) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.5 * v;
    out.connect(this.bgmBus);
    // 오르골 소리: 기본음 + 종 같은 배음(어긋난 비율)
    [[1, 1, 2.8], [2.0, 0.25, 1.4], [2.76, 0.18, 0.9], [5.4, 0.06, 0.4]].forEach(([r, a, d], k) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      o.detune.value = (k === 0 ? -6 : 4) + (Math.random() - 0.5) * 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.1);
    });
    // 같은 음을 낮게 어긋나게 겹쳐 맥놀이(불안한 느낌)
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f / 2 * 1.004;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(0.05, t + 0.4);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    o2.connect(g2).connect(out); o2.start(t); o2.stop(t + 3.3);
  }
  // 낮게 깔리는 드론: 첫 음의 두 옥타브 아래, 살짝 어긋난 두 톱니파가 천천히 맥놀이
  startDrone() {
    if (this.drone) return;
    const ctx = this.ctx;
    const base = noteFreq(BGM_NOTES[0]) / 4;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoG = ctx.createGain(); lfoG.gain.value = 90;
    lfo.connect(lfoG).connect(lp.frequency); lfo.start();
    const g = ctx.createGain(); g.gain.value = 0.05;
    for (const [r, det] of [[1, -7], [1, 7], [1.5 * Math.pow(2, -1 / 12), 0]]) {
      // 세 번째는 증4도(트라이톤) 가까이: 1.5배에서 반음 내림
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = base * r; o.detune.value = det;
      const og = ctx.createGain(); og.gain.value = r === 1 ? 0.5 : 0.18;
      o.connect(og).connect(lp); o.start();
    }
    lp.connect(g).connect(this.bgmBus);
    this.drone = g;
  }

  // ------------------------------------------------------------ 심장 소리(창귀가 가까울수록 빠르고 크게, 서서히)
  setHeart(level) {
    if (!this.ctx) return;
    this.heartLevel += (level - this.heartLevel) * 0.05;
    const L = this.heartLevel;
    this.heart.gain.setTargetAtTime(L * 0.55, this.ctx.currentTime, 0.3);
    if (L < 0.03) return;
    const rate = 0.95 + L * 0.7; // 1.65Hz 이하
    const t = this.ctx.currentTime;
    if (this.heartNext < t) this.heartNext = t + 0.05;
    while (this.heartNext < t + 0.3) {
      this.thump(this.heartNext, 1); this.thump(this.heartNext + 0.17, 0.6);
      this.heartNext += 1 / rate;
    }
  }
  thump(t, v) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7 * v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.heart); o.start(t); o.stop(t + 0.25);
  }

  // ------------------------------------------------------------ 소리 보정
  wireLR() {
    try { this.split.disconnect(); } catch {}
    this.split.connect(this.merge, 0, this.swapLR ? 1 : 0);
    this.split.connect(this.merge, 1, this.swapLR ? 0 : 1);
  }
  setSwap(on) {
    this.swapLR = !!on;
    try { localStorage.setItem('gmg_swap', on ? '1' : '0'); } catch {}
    if (this.ctx) this.wireLR();
  }
  setOutMode(m) {
    this.outMode = m === 'speakers' ? 'speakers' : 'phones';
    try { localStorage.setItem('gmg_out', this.outMode); } catch {}
    for (const v of this.ghostVoices.values()) v.p.panningModel = this.panModel();
  }
  setSfx(v) {
    this.sfxVol = v;
    try { localStorage.setItem('gmg_sfx', String(v)); } catch {}
    if (this.ctx) this.sfx.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  setAmb(v) {
    this.ambVol = v;
    try { localStorage.setItem('gmg_amb', String(v)); } catch {}
    if (this.ctx) this.ambBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  // 듣는 사람 기준 위치(오른쪽 x, 앞 f 미터)를 실제 좌표로 바꾼다
  relPos(right, front, up = 0) {
    const f = this.listenerFwd, p = this.listenerPos;
    const fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl;
    // 오른쪽 = 앞 x 위(0,1,0)
    const rx = -fz, rz = fx;
    return { x: p.x + rx * right + fx * front, y: p.y + up, z: p.z + rz * right + fz * front };
  }
  // 보정용 시험 소리. kind: far(멀리 창귀 발소리) left right front back circle
  testSound(kind) {
    if (!this.ctx) return;
    this.unlock();
    if (!this.inGame) this.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    clearInterval(this.testTimer);
    const at = (right, front) => this.relPos(right, front);
    if (kind === 'circle') {
      // 창귀 발소리가 앞 → 오른쪽 → 뒤 → 왼쪽으로 한 바퀴(6초)
      let i = 0;
      this.testTimer = setInterval(() => {
        const a = i / 12 * Math.PI * 2;
        this.s_ghostStep(at(Math.sin(a) * 4, Math.cos(a) * 4), 0.6); // 게임과 같은 크기
        if (++i > 12) clearInterval(this.testTimer);
      }, 500);
      return;
    }
    const spots = { left: [-4, 0], right: [4, 0], front: [0, 4], back: [0, -4], far: [0, 15] };
    const [r, f] = spots[kind] || [0, 4];
    let i = 0;
    this.testTimer = setInterval(() => {
      if (kind === 'far') this.s_ghostStep(at(r, f), 0.6); // 게임과 같은 크기
      else this.s_step(at(r, f), 1.2);
      if (++i >= (kind === 'far' ? 4 : 3)) clearInterval(this.testTimer);
    }, kind === 'far' ? 650 : 420);
  }

  // ------------------------------------------------------------ 추격(창귀가 다가올 때)
  // level 0~1. 높은 현악 떨림(불협 화음)이 서서히 차오르고, 달리면 내 헐떡이는 숨소리가 섞인다.
  setChase(level, running) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.chase) {
      const out = ctx.createGain(); out.gain.value = 0;
      out.connect(this.comp); out.connect(this.reverb);
      // 반음 차이 나는 높은 음 세 개(E5, F5, B♭5): 불안한 화음
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
      const trem = ctx.createGain(); trem.gain.value = 0.6;
      const tl = ctx.createOscillator(); tl.frequency.value = 7.5; // 현 떨림(소리의 떨림이라 화면 깜빡임과 무관)
      const tlg = ctx.createGain(); tlg.gain.value = 0.4;
      tl.connect(tlg).connect(trem.gain); tl.start();
      const oscs = [];
      for (const f of [659.3, 698.5, 932.3]) {
        for (const det of [-9, 9]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
          const g = ctx.createGain(); g.gain.value = 0.05; o.connect(g).connect(bp); o.start(); oscs.push(o);
        }
      }
      // 아주 낮게 깔리는 웅웅거림(점점 올라간다)
      const low = ctx.createOscillator(); low.type = 'sawtooth'; low.frequency.value = 41;
      const llp = ctx.createBiquadFilter(); llp.type = 'lowpass'; llp.frequency.value = 140;
      const lg = ctx.createGain(); lg.gain.value = 0.35; low.connect(llp).connect(lg).connect(out); low.start();
      bp.connect(trem).connect(out);
      // 헐떡임
      const breath = ctx.createGain(); breath.gain.value = 0; breath.connect(this.comp);
      this.chase = { out, low, bp, breath, nextBreath: 0, level: 0 };
    }
    const C = this.chase;
    C.level += (level - C.level) * 0.06;
    const L = C.level;
    C.out.gain.setTargetAtTime(Math.pow(L, 1.6) * 0.32, t, 0.25);
    C.low.frequency.setTargetAtTime(41 + 14 * L, t, 0.5);
    C.bp.frequency.setTargetAtTime(700 + 900 * L, t, 0.5);
    // 헐떡임: 무서운데 달리고 있으면 들숨/날숨(1.4Hz 이하)
    const pant = running && L > 0.3;
    C.breath.gain.setTargetAtTime(pant ? 0.5 : 0, t, 0.3);
    if (pant) {
      if (C.nextBreath < t) C.nextBreath = t + 0.05;
      while (C.nextBreath < t + 0.4) {
        this.breathPuff(C.nextBreath, true); this.breathPuff(C.nextBreath + 0.34, false);
        C.nextBreath += 0.72 - 0.12 * L;
      }
    }
  }
  breathPuff(t, inhale) {
    const ctx = this.ctx;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = inhale ? 1500 : 900; f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(inhale ? 0.22 : 0.3, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    s.connect(f).connect(g).connect(this.chase.breath); s.start(t, Math.random(), 0.35);
  }
  // 창귀가 처음 가까이 왔을 때: 낮은 불협 화음이 1초에 걸쳐 차오르다 사그라진다(갑자기 크지 않게)
  s_chaseSting(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this.out(null, gain);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1800, t + 1.1); lp.frequency.linearRampToValueAtTime(400, t + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 1.0); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    for (const f of [77.8, 82.4, 116.5, 155.6, 164.8]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.03, t + 3);
      const og = ctx.createGain(); og.gain.value = 0.16; o.connect(og).connect(lp); o.start(t); o.stop(t + 3.3);
    }
    lp.connect(g).connect(out); g.connect(this.reverb);
  }
  stopChase() { if (this.chase && this.ctx) { this.chase.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); this.chase.breath.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); this.chase.level = 0; } }

  // ------------------------------------------------------------ 창귀 숨소리(위치가 따라다니는 3D 소리)
  ghostVoice(id, pos, on) {
    if (!this.ctx) return;
    let v = this.ghostVoices.get(id);
    if (!v && on) {
      const ctx = this.ctx;
      const p = ctx.createPanner();
      p.panningModel = this.panModel(); p.distanceModel = 'inverse'; p.refDistance = 2; p.maxDistance = 30; p.rolloffFactor = 1.6;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 1.4;
      const breath = ctx.createGain(); breath.gain.value = 0;
      // 느린 숨(0.22Hz): 들숨, 날숨
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.22 + Math.random() * 0.05;
      const lg = ctx.createGain(); lg.gain.value = 0.16;
      const off = ctx.createConstantSource(); off.offset.value = 0.1;
      lfo.connect(lg).connect(breath.gain); off.connect(breath.gain);
      // 아주 낮게 웅웅거리는 목소리
      const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 58 + Math.random() * 6;
      const hlp = ctx.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 160;
      const hg = ctx.createGain(); hg.gain.value = 0.05;
      const out = ctx.createGain(); out.gain.value = 0;
      src.connect(bp).connect(breath).connect(out);
      hum.connect(hlp).connect(hg).connect(out);
      out.connect(p).connect(this.sfx);
      src.start(); lfo.start(); off.start(); hum.start();
      v = { p, out, nodes: [src, lfo, off, hum] };
      this.ghostVoices.set(id, v);
    }
    if (!v) return;
    const t = this.ctx.currentTime;
    v.out.gain.setTargetAtTime(on ? 1 : 0, t, 0.4);
    if (pos) { v.p.positionX.setTargetAtTime(pos.x, t, 0.05); v.p.positionY.setTargetAtTime(pos.y, t, 0.05); v.p.positionZ.setTargetAtTime(pos.z, t, 0.05); }
  }
  stopGhostVoices() {
    for (const v of this.ghostVoices.values()) { try { v.nodes.forEach(n => n.stop()); v.out.disconnect(); } catch {} }
    this.ghostVoices.clear();
    if (this.heart) this.heart.gain.value = 0;
    this.heartLevel = 0;
  }

  setVolume(v) {
    this.volume = v;
    try { localStorage.setItem('gmg_vol2', String(v)); } catch {}
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // 청취자 위치와 방향(매 프레임 카메라와 맞춘다)
  setListener(pos, fwd, up) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    const t = this.ctx.currentTime;
    this.listenerPos = { x: pos.x, y: pos.y, z: pos.z };
    this.listenerFwd = { x: fwd.x, y: fwd.y, z: fwd.z };
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02); L.upY.setTargetAtTime(up.y, t, 0.02); L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  // 위치가 있으면 HRTF 패너를 거친 출력 노드, 없으면 sfx
  // far: 멀리서도 들려야 하는 소리(창귀 발소리). 거리에 따라 덜 줄어든다
  out(position, gain = 1, far = false) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = Math.min(gain, 1.5);
    if (position) {
      const p = ctx.createPanner();
      p.panningModel = this.panModel();
      p.distanceModel = 'inverse';
      p.refDistance = far ? 6 : 3;
      p.maxDistance = MAX_DIST;
      p.rolloffFactor = far ? 0.7 : 1.2;
      if (p.positionX) { p.positionX.value = position.x; p.positionY.value = position.y; p.positionZ.value = position.z; }
      else p.setPosition(position.x, position.y, position.z);
      g.connect(p).connect(this.sfx);
    } else g.connect(this.sfx);
    return g;
  }

  playSound(name, position, gain = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (position) {
      const lp = this.listenerPos;
      const d = Math.hypot(position.x - lp.x, position.y - lp.y, position.z - lp.z);
      if (d > MAX_DIST) return;
    }
    const fn = this['s_' + name];
    if (fn) fn.call(this, position, gain);
  }

  // ------------------------------------------------------------ 앰비언트: 풀벌레
  startCrickets() {
    const ctx = this.ctx;
    const mk = (freq, rate, chirp, pan, level) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const am = ctx.createGain(); am.gain.value = 0;
      // 빠른 떨림
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = chirp;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.5;
      lfo.connect(lfoG).connect(am.gain);
      if (ctx.createConstantSource) { const o1 = ctx.createConstantSource(); o1.offset.value = 0.5; o1.connect(am.gain); o1.start(); }
      // 느린 울음 단위
      const gate = ctx.createGain(); gate.gain.value = 0;
      const lfo2 = ctx.createOscillator(); lfo2.type = 'square'; lfo2.frequency.value = rate;
      const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.5;
      lfo2.connect(lfo2G).connect(gate.gain);
      const off = ctx.createConstantSource ? ctx.createConstantSource() : null;
      if (off) { off.offset.value = 0.5; off.connect(gate.gain); off.start(); }
      const lvl = ctx.createGain(); lvl.gain.value = level;
      const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      osc.connect(am).connect(gate).connect(lvl);
      if (pn) { pn.pan.value = pan; lvl.connect(pn).connect(this.amb); } else lvl.connect(this.amb);
      osc.start(); lfo.start(); lfo2.start();
    };
    mk(4300, 1.3, 38, -0.6, 0.026);
    mk(4900, 0.9, 45, 0.5, 0.02);
    mk(3800, 1.7, 30, 0.1, 0.018);
    mk(5400, 0.7, 52, -0.2, 0.012);
    // 아주 낮은 바람
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 280;
    const wg = ctx.createGain(); wg.gain.value = 0.02;
    src.connect(lp).connect(wg).connect(this.ambBus);
    src.start();
    this.amb.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
  }

  // 창귀가 가까이 오면 풀벌레가 끊긴다(0.5초에 걸쳐)
  setCrickets(on) {
    if (!this.ctx) return;
    const target = on ? 1 : 0.04;
    if (target === this.cricketLevel) return;
    this.cricketLevel = target;
    this.amb.gain.setTargetAtTime(target, this.ctx.currentTime, 0.17);
  }

  // ------------------------------------------------------------ 소리들
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  noiseSrc() { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loopStart = Math.random(); return s; }

  // 발소리: 짧은 노이즈 펄스
  s_step(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700 + Math.random() * 300;
    const g = ctx.createGain();
    this.env(g, t, 0.005, 0.5, 0.09);
    s.connect(f).connect(g).connect(this.out(pos, gain));
    s.start(t, Math.random() * 1.5, 0.12);
  }
  // 창귀 발소리: 무겁게 쿵 하는 낮은 소리 + 맨발이 흙을 끄는 "스윽" + 짧은 바스락(방향을 알기 쉽게 높은 소리를 섞는다)
  // 15m 밖에서도 들리고, 30m쯤에서 희미해진다. 사람 발소리(짧고 가벼운 소리)와 구별된다.
  s_ghostStep(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this.out(pos, gain, true);
    // 쿵
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(78, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const og = ctx.createGain(); this.env(og, t, 0.012, 0.9, 0.3);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.35);
    // 끄는 소리
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(520, t); f.frequency.linearRampToValueAtTime(900, t + 0.3); f.Q.value = 0.9;
    const g = ctx.createGain(); this.env(g, t + 0.03, 0.08, 0.9, 0.3);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 1.5, 0.5);
    // 바스락
    const s2 = this.noiseSrc();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
    const g2 = ctx.createGain(); this.env(g2, t + 0.01, 0.004, 0.35, 0.06);
    s2.connect(hp).connect(g2).connect(out);
    s2.start(t, Math.random() * 1.5, 0.1);
  }
  // 돌 던지기: 휙 하는 바람 소리
  s_stoneThrow(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.25); f.Q.value = 1.5;
    const g = ctx.createGain(); this.env(g, t, 0.05, 0.5, 0.25);
    s.connect(f).connect(g).connect(this.out(pos, gain));
    s.start(t, Math.random(), 0.4);
  }
  // 돌이 떨어지는 소리: 딱 + 데구루루. 멀리서도 들린다(창귀를 꾀는 소리)
  s_stoneLand(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this.out(pos, gain, true);
    for (let k = 0; k < 4; k++) {
      const tt = t + [0, 0.16, 0.27, 0.34][k];
      const s = this.noiseSrc();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600 + k * 300; f.Q.value = 3;
      const g = ctx.createGain(); this.env(g, tt, 0.002, [1.0, 0.55, 0.35, 0.2][k], 0.07);
      s.connect(f).connect(g).connect(out); s.start(tt, Math.random(), 0.1);
    }
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
    const og = ctx.createGain(); this.env(og, t, 0.003, 0.6, 0.12);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.2);
  }
  // 돌이 창귀에 맞음: 둔탁한 퍽 소리 + 짧고 낮은 신음(쉿)
  s_stoneHit(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this.out(pos, gain, true);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    const og = ctx.createGain(); this.env(og, t, 0.002, 1.0, 0.2);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.3);
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = ctx.createGain(); this.env(g, t, 0.002, 0.8, 0.09);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random(), 0.15);
    // 창귀의 쉰 숨: 낮게 내려가는 띠 잡음
    const h = this.noiseSrc();
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.Q.value = 6;
    hf.frequency.setValueAtTime(1300, t + 0.08); hf.frequency.exponentialRampToValueAtTime(380, t + 0.75);
    const hg = ctx.createGain(); hg.gain.setValueAtTime(0, t + 0.08); hg.gain.linearRampToValueAtTime(0.55, t + 0.18); hg.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    h.connect(hf).connect(hg).connect(out); h.start(t + 0.08, Math.random(), 0.8);
  }
  // 기력이 바닥났을 때 거친 숨 두 번
  s_pant(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const s = this.noiseSrc();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = k ? 900 : 1400; f.Q.value = 0.8;
      const g = ctx.createGain(); this.env(g, t + k * 0.42, 0.08, 0.35, 0.3);
      s.connect(f).connect(g).connect(this.out(null, gain)); s.start(t + k * 0.42, Math.random(), 0.45);
    }
  }
  // 벽 통과: 낮은 마찰음 "스윽"
  s_phase(pos, level = 1) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.7);
    const g = ctx.createGain();
    const peak = Math.min(1.1, 0.35 + 0.3 * level); // 단계마다 커지되 상한
    this.env(g, t, 0.12, peak, 0.6);
    s.connect(f).connect(g).connect(this.out(pos, 1));
    s.start(t, Math.random(), 0.9);
  }
  // 도구 줍는 소리: 나무 두드림 두 번 + 작은 울림
  s_pickup(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(pos, gain);
    for (const dt of [0, 0.11]) {
      const s = this.noiseSrc();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 6;
      const g = ctx.createGain(); this.env(g, t + dt, 0.002, 0.9, 0.07);
      s.connect(f).connect(g).connect(o); s.start(t + dt, Math.random(), 0.1);
    }
    const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 520;
    const g2 = ctx.createGain(); this.env(g2, t + 0.05, 0.01, 0.12, 0.5);
    osc.connect(g2).connect(o); osc.start(t); osc.stop(t + 0.7);
  }
  s_place(pos, gain) { this.s_pickup(pos, gain * 0.8); }
  // 문 소리: 삐걱
  s_door(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t); osc.frequency.linearRampToValueAtTime(95, t + 0.6);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 18;
    lfo.connect(lg).connect(osc.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3;
    const g = ctx.createGain(); this.env(g, t, 0.06, 0.25, 0.6);
    osc.connect(f).connect(g).connect(this.out(pos, gain));
    osc.start(t); lfo.start(t); osc.stop(t + 0.8); lfo.stop(t + 0.8);
  }
  // 덤불, 짚 바스락
  s_rustle(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 5; i++) g.gain.setTargetAtTime(0.15 + Math.random() * 0.25, t + i * 0.07, 0.01), g.gain.setTargetAtTime(0.02, t + i * 0.07 + 0.03, 0.02);
    g.gain.setTargetAtTime(0.0001, t + 0.4, 0.05);
    s.connect(f).connect(g).connect(this.out(pos, gain));
    s.start(t, Math.random(), 0.6);
  }
  // 작은 종(구출 신호)
  s_bell(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(pos, gain);
    [[880, 0.25], [1320, 0.12], [2210, 0.05]].forEach(([fr, a]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = fr;
      const g = ctx.createGain(); this.env(g, t, 0.004, a, 1.6);
      osc.connect(g).connect(o); osc.start(t); osc.stop(t + 1.8);
    });
  }
  // 마지막 60초의 낮은 종
  s_finalBell(_pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(null, gain * 0.8);
    [[110, 0.3], [220, 0.15], [331, 0.07], [523, 0.03]].forEach(([fr, a]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = fr;
      const g = ctx.createGain(); this.env(g, t, 0.01, a, 4);
      osc.connect(g).connect(o); osc.start(t); osc.stop(t + 4.2);
    });
  }
  // 기침
  s_cough(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(pos, gain);
    for (const dt of [0, 0.22]) {
      const s = this.noiseSrc();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520 + Math.random() * 200; f.Q.value = 1.5;
      const g = ctx.createGain(); this.env(g, t + dt, 0.01, 0.55, 0.16);
      s.connect(f).connect(g).connect(o); s.start(t + dt, Math.random(), 0.2);
    }
  }
  // 둔갑이 풀림: 사람 목소리 같던 떨림이 낮고 쉰 소리로 꺾인다
  s_unmask(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.9);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.9);
    const g = ctx.createGain(); this.env(g, t, 0.02, 0.35, 0.9);
    o.connect(f).connect(g).connect(this.out(pos, gain)); o.start(t); o.stop(t + 1.1);
    const s = this.noiseSrc();
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1400; nf.Q.value = 0.9;
    const ng = ctx.createGain(); this.env(ng, t, 0.01, 0.25, 0.7);
    s.connect(nf).connect(ng).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.8);
  }
  // 낚아채기: 천이 확 찢어지듯 지나가는 바람 소리와 낮은 툭
  s_grab(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.12); f.frequency.exponentialRampToValueAtTime(500, t + 0.32);
    const g = ctx.createGain(); this.env(g, t, 0.02, 0.55, 0.3);
    s.connect(f).connect(g).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.4);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t + 0.1); o.frequency.exponentialRampToValueAtTime(50, t + 0.4);
    const g2 = ctx.createGain(); this.env(g2, t + 0.1, 0.01, 0.3, 0.3);
    o.connect(g2).connect(this.out(pos, gain)); o.start(t + 0.1); o.stop(t + 0.5);
  }
  // 속삭임: 대역 통과 노이즈에 들쭉날쭉한 크기
  s_whisper(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 2.5;
    const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 1200; f2.gain.value = 6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    let tt = t;
    for (let i = 0; i < 9; i++) {
      const len = 0.08 + Math.random() * 0.12;
      g.gain.setTargetAtTime(0.15 + Math.random() * 0.25, tt, 0.02);
      g.gain.setTargetAtTime(0.01, tt + len, 0.03);
      tt += len + 0.04 + Math.random() * 0.08;
    }
    g.gain.setTargetAtTime(0.0001, tt, 0.05);
    s.connect(f).connect(f2).connect(g).connect(this.out(pos, gain));
    s.start(t, Math.random(), tt - t + 0.3);
  }
  // 호랑이 울음: 낮은 톱니파와 느린 하강, 방향 없음, 상한 있음
  s_roar(_pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(null, Math.min(gain, 0.8));
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, t); osc.frequency.exponentialRampToValueAtTime(48, t + 2.6);
    const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(97.5, t); osc2.frequency.exponentialRampToValueAtTime(49, t + 2.6);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(220, t + 2.6);
    const s = this.noiseSrc();
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 400;
    const ng = ctx.createGain(); ng.gain.value = 0.25;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.6);
    g.gain.setValueAtTime(0.35, t + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    osc.connect(f); osc2.connect(f); s.connect(nf).connect(ng).connect(f);
    f.connect(g).connect(o);
    osc.start(t); osc2.start(t); s.start(t, 0, 3.1);
    osc.stop(t + 3.1); osc2.stop(t + 3.1);
  }
  // 누군가 잡혔을 때: 낮고 부드러운 소리(비명 없음)
  s_caught(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(180, t); osc.frequency.exponentialRampToValueAtTime(70, t + 1.2);
    const g = ctx.createGain(); this.env(g, t, 0.05, 0.3, 1.2);
    osc.connect(g).connect(this.out(pos, gain)); osc.start(t); osc.stop(t + 1.4);
  }
  // 등불이 꺼지는 소리(내 화면 효과용, 방향 없음)
  s_lampOff(_pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2000, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.5);
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.2, 0.5);
    s.connect(f).connect(g).connect(this.out(null, gain)); s.start(t, Math.random(), 0.6);
  }
  s_lampsOut(_p, gain) { this.s_lampOff(null, gain); }
  // 금줄 끊기: 짚 새끼줄이 툭 끊어지는 소리와 낮은 울림
  s_ropeSnap(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
    const g = ctx.createGain(); this.env(g, t, 0.003, 0.5, 0.12);
    s.connect(f).connect(g).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.2);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t + 0.05); o.frequency.exponentialRampToValueAtTime(45, t + 1.6);
    const g2 = ctx.createGain(); this.env(g2, t + 0.05, 0.05, 0.35, 1.5);
    o.connect(g2).connect(this.out(pos, gain)); o.start(t); o.stop(t + 1.8);
  }
  // 그믐 안개: 길게 밀려오는 바람 소리(방향 없음)
  s_fogRoll(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(180, t); f.frequency.linearRampToValueAtTime(700, t + 2); f.frequency.linearRampToValueAtTime(220, t + 4.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 1.8); g.gain.linearRampToValueAtTime(0.0001, t + 4.5);
    s.connect(f).connect(g).connect(this.out(null, gain)); s.start(t, Math.random(), 4.6);
  }
  // 도깨비불이 터짐: 푸석 터지는 소리 뒤로 높은 웃음 같은 떨림
  s_wispBurst(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200;
    const g = ctx.createGain(); this.env(g, t, 0.005, 0.6, 0.35);
    s.connect(f).connect(g).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.45);
    const o = ctx.createOscillator(); o.type = 'triangle';
    const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 60;
    lfo.connect(lg).connect(o.frequency);
    o.frequency.setValueAtTime(900, t + 0.1); o.frequency.exponentialRampToValueAtTime(500, t + 1.4);
    const g2 = ctx.createGain(); this.env(g2, t + 0.1, 0.05, 0.18, 1.2);
    o.connect(g2).connect(this.out(pos, gain)); o.start(t + 0.1); lfo.start(t + 0.1); o.stop(t + 1.5); lfo.stop(t + 1.5);
  }
  s_lamp(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
    const g = ctx.createGain(); this.env(g, t, 0.05, 0.25, 0.4);
    s.connect(f).connect(g).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.5);
  }
  // 산군 발소리: 무거운 쿵
  s_beastStep(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime, out = this.out(pos, gain, true);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.28);
    const og = ctx.createGain(); this.env(og, t, 0.01, 1, 0.36);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.42);
    const s = this.noiseSrc(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
    const g = ctx.createGain(); this.env(g, t, 0.006, 0.6, 0.16);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random(), 0.22);
  }
  // 산군 그르렁거림: 낮은 톱니파를 빠르게 떤다
  s_growl(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime, out = this.out(pos, gain, true);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(58, t); o.frequency.linearRampToValueAtTime(74, t + 0.5); o.frequency.linearRampToValueAtTime(48, t + 1.5);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + 0.5); f.frequency.linearRampToValueAtTime(200, t + 1.5);
    const trem = ctx.createGain(); trem.gain.value = 0.6;
    const l = ctx.createOscillator(); l.type = 'sine'; l.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 0.4;
    l.connect(lg).connect(trem.gain); l.start(t); l.stop(t + 1.7);
    const g = ctx.createGain(); this.env(g, t, 0.25, 0.7, 1.3);
    o.connect(f).connect(trem).connect(g).connect(out); o.start(t); o.stop(t + 1.7);
  }
  s_land(pos, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = this.noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); this.env(g, t, 0.004, 0.8, 0.14);
    s.connect(f).connect(g).connect(this.out(pos, gain)); s.start(t, Math.random(), 0.2);
  }
  // 창귀가 깨어날 때: 낮은 징 같은 울림 두 번(천천히, 상한 있음)
  s_wake(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(null, Math.min(gain, 0.7));
    for (const [dt, f] of [[0, noteFreq('D#2')], [1.6, noteFreq('A#1')]]) {
      [[1, 0.35], [2.03, 0.12], [2.9, 0.06]].forEach(([r, a]) => {
        const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f * r;
        const g = ctx.createGain(); this.env(g, t + dt, 0.08, a, 3.5);
        osc.connect(g).connect(o); osc.start(t + dt); osc.stop(t + dt + 3.8);
      });
    }
  }
  // 잡히는 장면: 낮게 깔렸다가 서서히 커지는 울림(갑자기 크지 않게 3초에 걸쳐)
  s_deathDrone(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(null, Math.min(gain, 0.8));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(200, t); lp.frequency.linearRampToValueAtTime(700, t + 3.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 3.0);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
    for (const [f, det] of [[noteFreq('D#2'), -8], [noteFreq('D#2'), 8], [noteFreq('A2'), 0]]) {
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f; osc.detune.value = det;
      osc.frequency.linearRampToValueAtTime(f * 0.94, t + 4.5);
      osc.connect(lp); osc.start(t); osc.stop(t + 4.7);
    }
    lp.connect(g).connect(o);
    if (this.reverb) g.connect(this.reverb);
  }
  // 어둠 속에서 끌려가는 소리: 흙 위를 쓸리는 노이즈가 멀어진다
  s_drag(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = this.out(null, gain);
    const src = this.noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 4; i++) {
      g.gain.setTargetAtTime(0.35 * (1 - i * 0.2), t + i * 0.32, 0.06);
      g.gain.setTargetAtTime(0.03, t + i * 0.32 + 0.2, 0.08);
    }
    g.gain.setTargetAtTime(0.0001, t + 1.4, 0.2);
    src.connect(bp).connect(g).connect(o); src.start(t, Math.random(), 2.2);
  }
  s_ui(_p, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 660;
    const g = ctx.createGain(); this.env(g, t, 0.005, 0.08 * gain, 0.15);
    osc.connect(g).connect(this.sfx); osc.start(t); osc.stop(t + 0.2);
  }
}

// 0.5초짜리 무음 WAV(data URI)
function silentWav() {
  const rate = 8000, n = 4000;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let bin = ''; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i++) bin += String.fromCharCode(u[i]);
  return 'data:audio/wav;base64,' + btoa(bin);
}
