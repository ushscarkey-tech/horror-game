// 설명서 창(H 키, 메뉴, 접속 화면)과 초보 안내(상황별 한 번씩 뜨는 도움말).
import * as M from '/v2/shared/map.js';
import { t, tl, onLang, getLang } from './i18n.js';
import { ui, escapeHtml } from './ui.js';

const $ = ui.$;

// ---------------------------------------------------------------- 설명서
export class Manual {
  constructor() {
    this.tab = 'goal';
    this.onClose = null;
    $('manualClose').onclick = () => this.close();
    $('manual').addEventListener('click', (e) => { if (e.target.id === 'manual') this.close(); });
    document.addEventListener('keydown', (e) => {
      if (!ui.visible('manual')) return;
      if (e.code === 'Escape' || e.code === 'KeyH') { e.preventDefault(); e.stopPropagation(); this.close(); }
      if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        const ids = tl('manual').map(s => s.id);
        const i = ids.indexOf(this.tab) + (e.code === 'ArrowRight' ? 1 : -1);
        this.show(ids[(i + ids.length) % ids.length]);
      }
    }, true);
    onLang(() => { if (ui.visible('manual')) this.render(); });
  }
  open(tab, onClose) {
    if (tab) this.tab = tab;
    this.onClose = onClose || null;
    if (document.pointerLockElement) document.exitPointerLock();
    ui.show('manual');
    this.render();
  }
  close() {
    ui.hide('manual');
    const f = this.onClose; this.onClose = null;
    f && f();
  }
  show(tab) { this.tab = tab; this.render(); }
  render() {
    const secs = tl('manual');
    $('manualTitle').textContent = t('manualTitle');
    $('manualTabs').innerHTML = secs.map(s => `<button class="tab ${s.id === this.tab ? 'on' : ''}" data-tab="${s.id}">${escapeHtml(s.title)}</button>`).join('');
    $('manualTabs').querySelectorAll('button').forEach(b => { b.onclick = () => this.show(b.dataset.tab); });
    const sec = secs.find(s => s.id === this.tab) || secs[0];
    const body = $('manualBody');
    if (sec.id === 'map') {
      body.innerHTML = `<p class="note">${escapeHtml(t('mapNote'))}</p><canvas id="manualMap" width="720" height="720"></canvas>`;
      drawMap($('manualMap'));
    } else {
      body.innerHTML = `<dl>${sec.items.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>`;
    }
    body.scrollTop = 0;
  }
}

// 지도: 맵 데이터로 그린다(물건 위치는 표시하지 않음)
function drawMap(cv) {
  const g = cv.getContext('2d');
  const k = cv.width / M.MAP_SIZE;
  const P = (x, y) => [x * k, y * k];
  const line = (pts, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.stroke(); };
  g.fillStyle = '#1a1510'; g.fillRect(0, 0, cv.width, cv.height);
  // 숲
  g.fillStyle = '#121a12';
  g.beginPath(); M.FOREST_POLY.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.fill();
  for (const tr of M.generateForestTrees(1)) { g.fillStyle = '#1c2a1c'; g.beginPath(); g.arc(tr.x * k, tr.y * k, 5 / M.SCALE, 0, 7); g.fill(); }
  // 개울과 그 동쪽
  g.fillStyle = '#0d0f0d';
  const st0 = M.STREAM.points[0][1], L = M.MAP_SIZE;
  g.beginPath(); g.moveTo(...P(M.streamXAt(st0), st0)); M.STREAM.points.forEach(([x, y]) => g.lineTo(...P(x, y))); g.lineTo(...P(L, L)); g.lineTo(...P(L, st0)); g.fill();
  line(M.STREAM.points, M.STREAM.width * k, '#1d3344');
  // 길
  for (const p of M.PATHS) line(p, M.PATH_WIDTH * k, '#3a3024');
  // 중앙 마당
  const Y = M.YARD; g.fillStyle = '#2a2219'; g.fillRect(Y.x0 * k, Y.y0 * k, (Y.x1 - Y.x0) * k, (Y.y1 - Y.y0) * k);
  // 담장
  for (const w of M.WALLS) line(w.pts, (w.kind === 'stone' ? 0.9 : 0.6) * k, w.kind === 'stone' ? '#6a6862' : '#8a7a62');
  // 건물
  const ja = getLang() === 'ja';
  g.font = '600 15px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const b of M.BUILDINGS) {
    g.fillStyle = '#5a554c'; g.fillRect(b.x * k, b.y * k, b.w * k, b.h * k);
    if (b.ko) g.fillStyle = '#e9e2d0', g.fillText(ja ? b.ja : b.ko, (b.x + b.w / 2) * k, (b.y + b.h / 2) * k);
  }
  // 숨을 곳, 등불
  for (const s of M.HIDING_SPOTS) { g.fillStyle = '#3f7a4a'; g.beginPath(); g.arc(s.x * k, s.y * k, Math.max(2, 4 / M.SCALE), 0, 7); g.fill(); }
  for (const [x, y] of M.LAMPS) { g.fillStyle = '#ffb050'; g.beginPath(); g.arc(x * k, y * k, 5, 0, 7); g.fill(); }
  // 장소
  const place = (x, y, key, color, r = 9) => {
    g.fillStyle = color; g.beginPath(); g.arc(x * k, y * k, r, 0, 7); g.fill();
    g.fillStyle = '#f2ead6'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 4;
    g.strokeText(t(key), x * k, y * k - r - 11); g.fillText(t(key), x * k, y * k - r - 11);
  };
  g.font = '700 17px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif';
  for (const c of M.CAVES) place(c.x, c.y, 'place_cave', '#7a2a22', 16);
  place(M.SHRINE.x, M.SHRINE.y, 'place_shrine', '#c08a4a', 12);
  place(M.WELL.x, M.WELL.y, 'place_well', '#4a7aa0');
  place(M.DANGSAN.x, M.DANGSAN.y, 'place_dangsan', '#2f5a3a');
  place(M.CLUE.x, M.CLUE.y, 'place_clue', '#9a8460', 6);
  place(...M.GHOST_STARTS[1], 'place_ghostStart', '#9fb0d0', 7);
  place(...M.ENTRANCE, 'place_entrance', '#e3a457', 8);
  // 범례
  g.font = '500 14px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif'; g.textAlign = 'left';
  const lg = [['#ffb050', 'legend_lamp'], ['#3f7a4a', 'legend_hide'], ['#8a7a62', 'legend_wall']];
  lg.forEach(([c, key], i) => {
    const y = cv.height - 24 - i * 22;
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(8, y - 10, 150, 20);
    g.fillStyle = c; g.beginPath(); g.arc(20, y, 5, 0, 7); g.fill();
    g.fillStyle = '#e9e2d0'; g.fillText(t(key), 32, y);
  });
  // 방위
  g.fillStyle = '#e9e2d0'; g.textAlign = 'center'; g.font = '700 16px serif';
  g.fillText(ja ? '北' : '북', cv.width - 24, 24);
}

// ---------------------------------------------------------------- 초보 안내
// 상황마다 한 번씩 왼쪽에 안내 상자가 뜬다. 메뉴에서 끄고 켤 수 있다.
export class Hints {
  constructor() {
    this.shown = new Set();
    this.queue = [];
    this.enabled = true;
    try {
      const v = localStorage.getItem('gmg_hints');
      if (v === '0') this.enabled = false;
      // 세 판 하고 나면 기본으로 끈다(직접 켠 경우는 유지)
      const n = Number(localStorage.getItem('gmg_games') || 0);
      if (v === null && n >= 3) this.enabled = false;
    } catch {}
    this.force = false;
  }
  setEnabled(v) {
    this.enabled = v;
    try { localStorage.setItem('gmg_hints', v ? '1' : '0'); } catch {}
    if (!v) this.hide();
  }
  get on() { return this.enabled || this.force; }
  reset() { this.shown.clear(); this.queue = []; this.hide(); }
  trigger(key) {
    if (!this.on || this.shown.has(key)) return;
    const tk = 'hint_' + key + '_touch';
    let text = document.body.classList.contains('touch') && t(tk) !== tk ? t(tk) : t('hint_' + key);
    if (!text || text === 'hint_' + key) { this.shown.add(key); return; }
    this.shown.add(key);
    this.queue.push(text);
    if (!this.current) this.next();
  }
  next() {
    const text = this.queue.shift();
    const el = $('hintBox');
    if (!text) { this.current = null; el.classList.add('hidden'); return; }
    this.current = text;
    el.querySelector('.txt').textContent = text;
    el.classList.remove('hidden');
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.next(), Math.max(6000, text.length * 110));
  }
  hide() { clearTimeout(this.timer); this.current = null; this.queue = []; $('hintBox').classList.add('hidden'); }
}
