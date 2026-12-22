// 모바일(터치) 조작: 왼쪽 아래 조이스틱으로 이동, 화면 오른쪽을 끌어 둘러보기, 오른쪽 버튼으로 행동.
// 키보드와 같은 동작(game.keyDown / keyUp)을 부른다.
import { t, onLang } from './i18n.js';

export const IS_TOUCH = (() => {
  try {
    if (new URLSearchParams(location.search).get('touch') === '1') return true;
    return matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  } catch { return false; }
})();

const LOOK_SENS = 0.0055;

export class TouchControls {
  constructor(game) {
    this.game = game;
    game.touch = true;
    game.joy = { x: 0, z: 0, run: false };
    this.root = document.getElementById('touchUI');
    this.root.classList.remove('hidden');
    document.body.classList.add('touch');
    this.build();
    this.stickId = null; this.lookId = null;
    this._ts = (e) => this.onStart(e);
    this._tm = (e) => this.onMove(e);
    this._te = (e) => this.onEnd(e);
    const area = document.getElementById('touchArea');
    area.addEventListener('touchstart', this._ts, { passive: false });
    area.addEventListener('touchmove', this._tm, { passive: false });
    area.addEventListener('touchend', this._te, { passive: false });
    area.addEventListener('touchcancel', this._te, { passive: false });
    this.timer = setInterval(() => this.refresh(), 200);
    onLang(() => this.build());
  }

  // ---------------------------------------------------------- 버튼
  build() {
    const g = this.game;
    const H = g.me.role === 'human';
    const btn = (id, label, sub, cls = '') => `<button class="tbtn ${cls}" data-k="${id}"><b>${label}</b>${sub ? `<i>${sub}</i>` : ''}</button>`;
    let right = '';
    right += btn('KeyE', 'E', t('t_act'), 'big');
    right += btn('Space', '⤒', t('t_jump'));
    if (H) {
      right += btn('Run', '»', t('t_run'), 'toggle');
      right += btn('KeyC', '▁', t('t_crouch'), 'toggle crouch');
      right += btn('KeyT', '●', t('t_stone'));
      if (g.me.job) right += btn('KeyQ', t('jobSeal_' + g.me.job), t('jobQ_' + g.me.job), 'job');
      right += btn('Ping', '◎', t('t_ping'));
      right += btn('KeyR', '🔔', t('t_signal'), 'jail');
      right += btn('Tab', '👁', t('t_spect'), 'jail');
    } else {
      right += btn('Grab', '✋', t('grab'), 'big');
      right += btn('KeyQ', 'Q', t('ability_' + (g.me.ability || 'lure')));
      right += btn('KeyF', 'F', t('sabotage_geumjul'));
      right += btn('KeyG', 'G', t('sabotage_fog'));
      right += btn('KeyV', 'V', t('sabotage_wisp'));
    }
    document.getElementById('touchBtns').innerHTML = right;
    document.getElementById('touchTop').innerHTML =
      btn('KeyM', '▦', t('t_map'), 'small') + btn('KeyH', '?', t('help'), 'small') + btn('Menu', '☰', t('menu'), 'small');
    document.getElementById('pingWheel').innerHTML = ['here', 'ghost', 'tool', 'run', 'behind']
      .map((k, i) => `<button class="tbtn small" data-k="Digit${i + 1}"><b>${t('ping_' + k)}</b></button>`).join('');
    this.root.querySelectorAll('.tbtn').forEach(b => this.bindButton(b));
    this.refresh();
  }

  bindButton(b) {
    const k = b.dataset.k;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      const g = this.game;
      if (!g.active && k !== 'Menu') return;
      b.classList.add('on');
      if (k === 'Menu') { g.pause(); return; }
      if (k === 'Run') { g.joy.run = !g.joy.run; b.classList.toggle('lit', g.joy.run); return; }
      if (k === 'Ping') { document.getElementById('pingWheel').classList.toggle('hidden'); return; }
      if (k.startsWith('Digit')) document.getElementById('pingWheel').classList.add('hidden');
      g.keyDown(k);
      if (k !== 'KeyE' && k !== 'KeyT') g.keyUp(k); // E, T(돌 조준)는 누르고 있는 동안 유지
    };
    const up = (e) => {
      e.preventDefault(); e.stopPropagation();
      b.classList.remove('on');
      if (k === 'KeyE' || k === 'KeyT') this.game.keyUp(k);
    };
    b.addEventListener('touchstart', down, { passive: false });
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
    // 터치 화면이 아닌 곳에서 ?touch=1로 시험할 때
    b.addEventListener('mousedown', down);
    b.addEventListener('mouseup', up);
  }

  // 상황에 맞는 버튼만 보이기
  refresh() {
    const g = this.game;
    const H = g.me.role === 'human';
    const jailed = H && g.me.jailed;
    this.root.classList.toggle('hidden', !!(g.introActive || g.over || g.death));
    this.root.classList.toggle('jailed', jailed);
    const cb = this.root.querySelector('[data-k="KeyC"]'); if (cb) cb.classList.toggle('lit', !!g.me.crouch);
    const q = this.root.querySelector('.job'); if (q) q.classList.toggle('ready', !(g.me.jobCd > 0));
    const e = this.root.querySelector('[data-k="KeyE"]');
    if (e) {
      e.classList.toggle('ready', !!g.focus || g.me.hidden !== null);
      const sub = e.querySelector('i');
      if (sub) sub.textContent = g.me.hidden !== null ? t('t_unhide') : g.focus ? t('t_act') : t('t_act');
    }
  }

  // ---------------------------------------------------------- 조이스틱과 둘러보기
  onStart(e) {
    const g = this.game;
    if (!g.active) return;
    e.preventDefault();
    for (const tc of e.changedTouches) {
      const left = tc.clientX < window.innerWidth * 0.42;
      if (left && this.stickId === null) {
        this.stickId = tc.identifier;
        this.sx = tc.clientX; this.sy = tc.clientY;
        const base = document.getElementById('stickBase');
        base.style.left = this.sx + 'px'; base.style.top = this.sy + 'px';
        base.classList.add('on');
        this.moveKnob(0, 0);
        // 숨어 있으면 움직이려 할 때 나온다
        if (g.me.hidden !== null) { g.keyDown('KeyW'); g.keyUp('KeyW'); }
      } else if (!left && this.lookId === null) {
        this.lookId = tc.identifier;
        this.lx = tc.clientX; this.ly = tc.clientY;
      }
    }
  }
  onMove(e) {
    const g = this.game;
    e.preventDefault();
    for (const tc of e.changedTouches) {
      if (tc.identifier === this.stickId) {
        const R = 60;
        let dx = tc.clientX - this.sx, dy = tc.clientY - this.sy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        this.moveKnob(dx, dy);
        const k = Math.min(1, d / R);
        const dead = 0.12;
        const m = k < dead ? 0 : (k - dead) / (1 - dead);
        g.joy.x = d ? (dx / Math.max(d, 1e-3)) * m : 0;
        g.joy.z = d ? (dy / Math.max(d, 1e-3)) * m : 0;
      } else if (tc.identifier === this.lookId) {
        const dx = tc.clientX - this.lx, dy = tc.clientY - this.ly;
        this.lx = tc.clientX; this.ly = tc.clientY;
        g.me.yaw -= dx * LOOK_SENS;
        g.me.pitch = Math.max(-1.45, Math.min(1.45, g.me.pitch - dy * LOOK_SENS));
      }
    }
  }
  onEnd(e) {
    e.preventDefault();
    for (const tc of e.changedTouches) {
      if (tc.identifier === this.stickId) {
        this.stickId = null;
        this.game.joy.x = 0; this.game.joy.z = 0;
        document.getElementById('stickBase').classList.remove('on');
      } else if (tc.identifier === this.lookId) this.lookId = null;
    }
  }
  moveKnob(dx, dy) {
    document.getElementById('stickKnob').style.transform = `translate(${dx}px, ${dy}px)`;
  }

  dispose() {
    clearInterval(this.timer);
    const area = document.getElementById('touchArea');
    area.removeEventListener('touchstart', this._ts);
    area.removeEventListener('touchmove', this._tm);
    area.removeEventListener('touchend', this._te);
    area.removeEventListener('touchcancel', this._te);
    this.root.classList.add('hidden');
    document.body.classList.remove('touch');
  }
}
