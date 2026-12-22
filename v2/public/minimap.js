// 미니맵(오른쪽 위), 큰 지도(M), "지금 할 일"과 목적지 표식.
// 물건은 내가 가까이에서 본 것만 표시한다. 물건이 놓일 만한 후보지는 흐린 점으로 보이고, 가 보면 지워진다.
import * as THREE from 'three';
import * as M from '/v2/shared/map.js';
import { CONFIG as C } from '/v2/shared/config.js';
import { t, getLang, onLang } from './i18n.js';
import { glowSprite } from './assets.js';

const TOOL_ICON = { siru: '甑', soegarak: '箸', dol: '石', maesil: '梅', ssal: '米' };
const SEE_DIST = 7;      // 이 거리 안에 들어온 물건은 기억한다
const CHECK_DIST = 4;    // 후보지 이 거리까지 가 보면 확인한 것으로 친다
// 작은 지도는 맵이 크면 내 둘레 이만큼(m)만 보여 준다(큰 지도 M은 늘 전체)
const SMALL_VIEW = 150;

// 바탕 지도(움직이지 않는 것)를 한 번 그려 둔다. 어두운 화면에서도 읽히게 밝은 색, 장소 이름 포함
function drawBase(size, fontRef = size) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const k = size / M.MAP_SIZE;
  const P = (x, y) => [x * k, y * k];
  const line = (pts, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.stroke(); };
  g.fillStyle = '#3a3226'; g.fillRect(0, 0, size, size);
  // 북쪽 숲
  g.fillStyle = '#26382a';
  g.beginPath(); M.FOREST_POLY.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y)))); g.fill();
  // 개울 동쪽(못 가는 곳)
  g.fillStyle = '#161a16';
  const st0 = M.STREAM.points[0][1], L = M.MAP_SIZE;
  g.beginPath(); g.moveTo(...P(M.streamXAt(st0), st0)); M.STREAM.points.forEach(([x, y]) => g.lineTo(...P(x, y))); g.lineTo(...P(L, L)); g.lineTo(...P(L, st0)); g.fill();
  line(M.STREAM.points, M.STREAM.width * k, '#3a6a8e');
  // 길(밝게)
  for (const p of M.PATHS) line(p, M.PATH_WIDTH * k, '#8a7656');
  const Y = M.YARD; g.fillStyle = '#5a4c38'; g.fillRect(Y.x0 * k, Y.y0 * k, (Y.x1 - Y.x0) * k, (Y.y1 - Y.y0) * k);
  // 담장
  for (const w of M.WALLS) line(w.pts, Math.max(1.5, (w.kind === 'stone' ? 0.9 : 0.7) * k), w.kind === 'stone' ? '#9a9890' : '#c0a882');
  // 집
  for (const b of M.BUILDINGS) {
    g.fillStyle = '#8c8578'; g.fillRect(b.x * k, b.y * k, b.w * k, b.h * k);
    g.strokeStyle = '#d8ccb4'; g.lineWidth = Math.max(1, size / 360); g.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k);
  }
  // 숨을 곳
  g.fillStyle = 'rgba(110,190,120,.9)';
  for (const s of M.HIDING_SPOTS) { g.beginPath(); g.arc(s.x * k, s.y * k, Math.max(2, 0.9 * k), 0, 7); g.fill(); }
  // 장소
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7); g.fill(); };
  dot(M.SHRINE.x, M.SHRINE.y, 3.2, '#c08a4a');
  g.strokeStyle = 'rgba(255,200,120,.7)'; g.lineWidth = Math.max(1, size / 300); g.beginPath(); g.arc(M.SHRINE.x * k, M.SHRINE.y * k, C.RITUAL_RADIUS * k, 0, 7); g.stroke();
  dot(M.WELL.x, M.WELL.y, 1.8, '#5a9ac8');
  dot(M.DANGSAN.x, M.DANGSAN.y, 2.6, '#3f7a4a');
  for (const c of M.CAVES) {
    // 구출 구역은 굴 둘레 띠(파랑), 가운데가 굴 바위
    dot(c.rescue.x, c.rescue.y, c.rescue.r, 'rgba(90,170,230,.45)');
    dot(c.x, c.y, c.rock, '#6a2a22');
    g.strokeStyle = 'rgba(200,190,170,.7)'; g.setLineDash([3, 3]); g.lineWidth = 1;
    g.beginPath(); g.arc(c.x * k, c.y * k, c.zone * k, 0, 7); g.stroke(); g.setLineDash([]);
  }
  // 이름(작은 지도에도)
  const ja = getLang() === 'ja';
  const fpx = Math.round(fontRef * 0.026);
  g.font = `700 ${fpx}px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = Math.max(2, fpx * 0.28); g.strokeStyle = 'rgba(0,0,0,.9)'; g.fillStyle = '#f6eedc';
  const label = (x, y, text) => { g.strokeText(text, x * k, y * k); g.fillText(text, x * k, y * k); };
  for (const b of M.BUILDINGS) if (b.ko) label(b.x + b.w / 2, b.y + b.h / 2, ja ? b.ja : b.ko);
  g.fillStyle = '#ffd59a';
  label(M.SHRINE.x, M.SHRINE.y - 6.5, t('place_shrine'));
  g.fillStyle = '#f6eedc';
  label(M.WELL.x, M.WELL.y - 3.6, t('place_well'));
  label(M.DANGSAN.x, M.DANGSAN.y - 4.6, t('place_dangsan'));
  g.fillStyle = '#ffb0a0';
  for (const c of M.CAVES) label(c.x - 1, c.y + 10.5, t('place_cave'));
  g.fillStyle = '#f6eedc';
  label(M.ENTRANCE[0], M.ENTRANCE[1], t('place_entrance'));
  // 북쪽 표시
  g.font = `700 ${fpx}px serif`; g.fillStyle = '#f6eedc';
  label(6, 5, ja ? '北' : '북');
  return cv;
}

export class Minimap {
  constructor(game) {
    this.game = game;
    this.known = new Map();      // 물건 번호 -> {x, y}
    this.checked = new Set();    // 확인한 후보지 번호
    this.small = document.getElementById('minimap');
    this.big = document.getElementById('bigmapCanvas');
    this.objEl = document.getElementById('objective');
    this.candidates = M.TOOLS.flatMap((tl, ti) => tl.spots.map(([x, y]) => ({ ti, x, y })));
    this.smallView = Math.min(M.MAP_SIZE, SMALL_VIEW);
    const mkBases = () => { this.baseSmall = drawBase(Math.round(580 * M.MAP_SIZE / this.smallView), 580); this.baseBig = drawBase(900); };
    mkBases();
    this.bigOpen = false;
    this.lastDraw = 0;
    this.target = null;
    // 3D 목적지 표식
    this.marker = glowSprite(0xffc070, 1.4, { depthTest: false });
    this.marker.renderOrder = 11;
    this.marker.visible = false;
    game.scene.add(this.marker);
    onLang(() => { mkBases(); this.lastDraw = 0; });
  }

  toggleBig(v) {
    this.bigOpen = v ?? !this.bigOpen;
    document.getElementById('bigmap').classList.toggle('hidden', !this.bigOpen);
    this.lastDraw = 0;
  }

  // ---------------------------------------------------------- 기억 갱신
  remember() {
    const g = this.game, me = g.me, s = g.snap;
    if (!s || me.role !== 'human') return;
    if (me.jailed || me.hidden !== null) return;
    s.tools.forEach((tl, i) => {
      if (tl.s !== 0) { this.known.delete(i); return; }
      if (Math.hypot(tl.x - me.x, tl.y - me.y) < SEE_DIST) this.known.set(i, { x: tl.x, y: tl.y });
      const k = this.known.get(i);
      // 기억한 자리에 가 봤는데 없으면(창귀가 옮겼으면) 지운다
      if (k && Math.hypot(k.x - me.x, k.y - me.y) < CHECK_DIST && Math.hypot(k.x - tl.x, k.y - tl.y) > 1.5) this.known.delete(i);
    });
    this.candidates.forEach((c, i) => { if (!this.checked.has(i) && Math.hypot(c.x - me.x, c.y - me.y) < CHECK_DIST) this.checked.add(i); });
  }

  // ---------------------------------------------------------- 지금 할 일
  objective() {
    const g = this.game, me = g.me, s = g.snap;
    if (!s) return { text: '' };
    const d = (x, y) => Math.hypot(x - me.x, y - me.y);
    const placed = s.tools.filter(tl => tl.s === 2).length;
    const anyJailed = s.players.some(p => p.r === 0 && p.j && !p.a && p.id !== me.id);
    // 갇힌 사람이 있는 굴 중 나에게 가까운 곳
    const jailCave = (() => {
      let best = null, bd = Infinity;
      for (const c of M.CAVES) {
        if (!s.players.some(p => p.r === 0 && p.j && !p.a && p.id !== me.id && p.x !== undefined && M.nearestCave(p.x, p.y) === c)) continue;
        const dd = d(c.exit.x, c.exit.y); if (dd < bd) { bd = dd; best = c; }
      }
      return best || M.CAVE;
    })();
    if (me.role === 'ghost') {
      if (g.wakeLeft > 0) return { text: t('obj_ghost_wait') };
      if (s.ritual >= 0) return { text: t('obj_ghost_ritual'), x: M.SHRINE.x, y: M.SHRINE.y };
      if (anyJailed) return { text: t('obj_ghost_guard'), x: jailCave.exit.x, y: jailCave.exit.y, soft: true };
      return { text: t('obj_ghost_hunt') };
    }
    if (me.jailed) return { text: t('obj_jailed') };
    if (s.tg && g.night.near < 45) return { text: t('obj_tiger') };
    if (s.ritual >= 0) return { text: t('obj_ritual'), x: M.SHRINE.x, y: M.SHRINE.y };
    const carrying = s.tools.filter(tl => tl.s === 1 && tl.by === me.id).length;
    if (carrying) return { text: t('obj_carry', { n: carrying }), x: M.SHRINE.x, y: M.SHRINE.y };
    if ((g.fear || 0) > 0.55) return { text: t('obj_danger') };
    if (anyJailed) return { text: t('obj_rescue'), x: jailCave.exit.x, y: jailCave.exit.y };
    if (s.sab.gj) {
      // 금줄: 아무도 안 붙잡은 곳 중 가까운 곳
      const free = M.GEUMJUL.filter((sp, i) => !s.sab.gj[2 + i]);
      const sp = (free.length ? free : M.GEUMJUL).reduce((a, b) => (d(a.x, a.y) < d(b.x, b.y) ? a : b));
      return { text: t('obj_geumjul', { s: Math.ceil(s.sab.gj[0]) }), x: sp.x, y: sp.y };
    }
    // 물건 찾기: 기억한 물건 중 가장 가까운 것, 없으면 아직 안 가 본 후보지 중 가장 가까운 곳
    let best = null, bd = Infinity;
    for (const [, k] of this.known) if (d(k.x, k.y) < bd) { bd = d(k.x, k.y); best = [k.x, k.y]; }
    if (best) return { text: t('obj_pick', { n: placed }), x: best[0], y: best[1] };
    const onGround = new Set(s.tools.map((tl, i) => (tl.s === 0 ? i : -1)).filter(i => i >= 0));
    this.candidates.forEach((c, i) => {
      if (this.checked.has(i) || !onGround.has(c.ti)) return;
      if (d(c.x, c.y) < bd) { bd = d(c.x, c.y); best = [c.x, c.y]; }
    });
    if (best) return { text: t('obj_find', { n: placed }), x: best[0], y: best[1], soft: true };
    return { text: t('obj_find', { n: placed }) };
  }

  // ---------------------------------------------------------- 매 프레임
  update(now) {
    const g = this.game;
    const show = !g.introActive && !g.over;
    this.small.parentElement.classList.toggle('hidden', !show);
    if (!show) { this.marker.visible = false; if (this.bigOpen) this.toggleBig(false); return; }
    this.remember();
    const obj = this.objective();
    if (obj.text !== this.lastObj) { this.objEl.textContent = obj.text; this.lastObj = obj.text; }
    this.target = obj.x !== undefined ? obj : null;
    // 3D 표식: 목적지 위에 은은한 빛(가까우면 사라짐)
    if (this.target && !g.me.jailed) {
      const dd = Math.hypot(this.target.x - g.me.x, this.target.y - g.me.y);
      this.marker.visible = dd > 4;
      this.marker.position.set(this.target.x, 2.6 + Math.sin(now / 500) * 0.15, this.target.y);
      const sc = Math.min(4, 1 + dd * 0.06);
      this.marker.scale.set(sc, sc, 1);
      this.marker.material.opacity = (this.target.soft ? 0.35 : 0.7) * Math.min(1, (dd - 4) / 4);
    } else this.marker.visible = false;
    if (now - this.lastDraw < 90) return;
    this.lastDraw = now;
    this.draw(this.small, this.baseSmall, now, false);
    if (this.bigOpen) this.draw(this.big, this.baseBig, now, true);
  }

  draw(cv, base, now, big) {
    const g = this.game, me = g.me, s = g.snap;
    const ctx = cv.getContext('2d');
    const W = cv.width;
    // 보이는 범위: 큰 지도는 전체, 작은 지도는 큰 맵이면 나를 가운데 둔 SMALL_VIEW m 네모
    const V = big ? M.MAP_SIZE : this.smallView;
    const ox = Math.max(0, Math.min(M.MAP_SIZE - V, me.x - V / 2)), oy = Math.max(0, Math.min(M.MAP_SIZE - V, me.y - V / 2));
    const k = W / V;
    const X = x => (x - ox) * k, Y = y => (y - oy) * k;
    ctx.clearRect(0, 0, W, W);
    const bk = base.width / M.MAP_SIZE;
    ctx.drawImage(base, ox * bk, oy * bk, V * bk, V * bk, 0, 0, W, W);
    if (!s) return;
    const H = me.role === 'human';
    const dot = (x, y, r, c, stroke) => { ctx.beginPath(); ctx.arc(X(x), Y(y), r, 0, 7); ctx.fillStyle = c; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); } };
    const fs = big ? 1.6 : 1.5;
    // 그믐 안개: 사람은 지도를 못 본다
    if (H && s.sab.fog) {
      ctx.clearRect(0, 0, W, W); ctx.fillStyle = 'rgb(150,155,165)'; ctx.fillRect(0, 0, W, W);
      ctx.fillStyle = '#2a2d33'; ctx.font = `700 ${Math.round(12 * fs)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('map_fog', { s: Math.ceil(s.sab.fog) }), W / 2, W / 2);
      return;
    }
    // 등불
    s.lamps.forEach((v, i) => dot(M.LAMPS[i][0], M.LAMPS[i][1], 2.5 * fs, v ? '#ffb050' : '#4a4030'));
    // 물건 후보지(사람만, 아직 안 가 본 곳)
    if (H) {
      const onGround = new Set(s.tools.map((tl, i) => (tl.s === 0 ? i : -1)).filter(i => i >= 0));
      this.candidates.forEach((c, i) => {
        if (this.checked.has(i) || !onGround.has(c.ti)) return;
        ctx.strokeStyle = 'rgba(255,205,130,.85)'; ctx.lineWidth = 1.4 * fs;
        ctx.setLineDash([2.5 * fs, 2 * fs]);
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), 4.2 * fs, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
      });
      // 본 물건
      ctx.font = `700 ${Math.round(11 * fs)}px "Hiragino Mincho ProN","Noto Serif CJK JP",serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [i, p] of this.known) {
        dot(p.x, p.y, 6 * fs, 'rgba(255,170,70,.9)');
        ctx.fillStyle = '#1a1006'; ctx.fillText(TOOL_ICON[M.TOOLS[i].key], X(p.x), Y(p.y) + 0.5);
      }
    }
    // 돌무더기(사람만): 빈 것은 흐리게
    if (H && s.pe && M.STONE_PILES) {
      const pe = new Set(s.pe.map(q => q[0]));
      for (const q of M.STONE_PILES) dot(q.x, q.y, 2.4 * fs, pe.has(q.id) ? 'rgba(110,108,100,.55)' : '#c9c3b5', '#111');
    }
    // 금줄 자리
    if (s.sab.gj) M.GEUMJUL.forEach((sp, i) => dot(sp.x, sp.y, 5 * fs, s.sab.gj[2 + i] ? '#ffd070' : '#ff6a4a', '#000'));
    // 호식총에 놓인 수
    const placed = s.tools.filter(tl => tl.s === 2).length;
    ctx.font = `700 ${Math.round(10 * fs)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = s.ritual >= 0 ? '#ffd070' : '#f0e0c0';
    ctx.fillText(`${placed}/5`, X(M.SHRINE.x), Y(M.SHRINE.y));
    // 다른 플레이어
    const reveal = g.revealPts || [];
    for (const r of g.remotes.values()) {
      if (!r.known) continue;
      if (H && r.role === 'human' && !r.hidden && !r.away) dot(r.x, r.y, 3 * fs, r.jailed ? '#777' : '#f0c27a');
      if (!H && r.role === 'ghost') dot(r.x, r.y, 3 * fs, '#9fb6e0');
    }
    if (!H) for (const [x, y] of reveal) dot(x, y, 3.5 * fs, '#ff7a5a');
    // 등지기 등불, 드러난 창귀, 산군
    for (const [x, y] of s.wards || []) { ctx.strokeStyle = 'rgba(255,176,96,.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(x), Y(y), C.JOB_WARD_RADIUS * k, 0, 7); ctx.stroke(); }
    if (H) for (const [x, y] of (s.me && s.me.gv) || []) dot(x, y, 4 * fs, '#ff5a40', '#2a0503');
    for (const [x, y] of s.tg || []) {
      const pr = (now / 700) % 1;
      ctx.strokeStyle = `rgba(255,120,40,${0.9 * (1 - pr)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(x), Y(y), (6 + pr * 12) * fs, 0, 7); ctx.stroke();
      dot(x, y, 6.5 * fs, '#d9641e', '#1a0803');
      ctx.font = `700 ${Math.round(9 * fs)}px "Hiragino Mincho ProN","Noto Serif CJK JP",serif`; ctx.fillStyle = '#140602'; ctx.fillText('虎', X(x), Y(y) + 0.5);
    }
    // 목적지
    if (this.target) {
      const pr = (now / 600) % 1;
      ctx.strokeStyle = `rgba(255,200,110,${1 - pr})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(this.target.x), Y(this.target.y), (4 + pr * 8) * fs, 0, 7); ctx.stroke();
    }
    // 나: 바라보는 쪽을 가리키는 삼각형
    const px = X(me.x), py = Y(me.y);
    const fx = -Math.sin(me.yaw), fy = -Math.cos(me.yaw);
    const sz = 6 * fs;
    ctx.fillStyle = H ? '#ffffff' : '#cfe0ff';
    ctx.beginPath();
    ctx.moveTo(px + fx * sz * 1.4, py + fy * sz * 1.4);
    ctx.lineTo(px - fx * sz * 0.8 + fy * sz * 0.8, py - fy * sz * 0.8 - fx * sz * 0.8);
    ctx.lineTo(px - fx * sz * 0.8 - fy * sz * 0.8, py - fy * sz * 0.8 + fx * sz * 0.8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    // 큰 지도에는 장소 이름
    if (big) {
      ctx.font = '700 22px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.fillStyle = '#f2ead6';
      const ja = getLang() === 'ja';
      const label = (x, y, text) => { ctx.strokeText(text, X(x), Y(y)); ctx.fillText(text, X(x), Y(y)); };
      label(M.GHOST_STARTS[1][0], 4, t('place_ghostStart'));
      // 범례
      const items = [['#ffcd82', 'legend_cand', 'ring'], ['#ffaa46', 'legend_seen'], ['#4a8a54', 'legend_hide'], ['#ffb050', 'legend_lamp'], ['#f0c27a', 'legend_mate']];
      ctx.font = '600 18px "Hiragino Sans","Noto Sans JP","Noto Sans KR",sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      // 왼쪽 위(숲)에 둔다: 마을 건물을 가리지 않게
      ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(10, 10, 270, items.length * 28 + 14);
      items.forEach(([c, key, kind], i) => {
        const y = 31 + i * 28;
        if (kind === 'ring') { ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(28, y, 7, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
        else { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(28, y, 7, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#efe6d2'; ctx.fillText(t(key), 44, y);
      });
    }
  }

  dispose() { this.game.scene.remove(this.marker); }
}
