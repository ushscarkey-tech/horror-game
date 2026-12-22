// HUD, 알림, 오버레이. 게임 로직은 game.js, 문구는 i18n.js.
import { t, endingKey } from './i18n.js';
import * as M from '/v2/shared/map.js';

const $ = (id) => document.getElementById(id);
const TOOL_ICON = { siru: '甑', soegarak: '箸', dol: '石', maesil: '梅', ssal: '米' };

export const ui = {
  $,
  show(id) { $(id).classList.remove('hidden'); },
  hide(id) { $(id).classList.add('hidden'); },
  visible(id) { return !$(id).classList.contains('hidden'); },

  // ---------------------------------------------------------- 도구 칸
  buildTools() {
    const bar = $('toolsBar');
    bar.innerHTML = '';
    M.TOOLS.forEach((tool, i) => {
      const d = document.createElement('div');
      d.className = 'tslot';
      d.id = 'tslot' + i;
      d.innerHTML = `<div class="ic">${TOOL_ICON[tool.key]}</div><div class="nm"></div>`;
      bar.appendChild(d);
    });
    this.relabelTools();
  },
  relabelTools() {
    M.TOOLS.forEach((tool, i) => { const el = $('tslot' + i); if (el) el.querySelector('.nm').textContent = t('tool_' + tool.key); });
  },
  // states: [{s:0 ground|1 carried|2 placed, by}], myId
  setTools(tools, myId) {
    tools.forEach((tl, i) => {
      const el = $('tslot' + i);
      if (!el) return;
      const cls = tl.s === 2 ? 'placed' : tl.s === 1 ? (tl.by === myId ? 'carried' : 'other') : '';
      el.className = 'tslot ' + cls;
    });
  },

  // ---------------------------------------------------------- 시계(하늘 아이콘)
  setClock(frac) {
    // frac: 지난 비율 0~1. 원이 점점 밝아지며 채워진다.
    const a = Math.min(0.9999, Math.max(0, frac)) * Math.PI * 2;
    const x = 17 + 13 * Math.sin(a), y = 17 - 13 * Math.cos(a);
    const large = a > Math.PI ? 1 : 0;
    const light = Math.round(60 + 140 * frac);
    $('clock').innerHTML =
      `<circle cx="17" cy="17" r="14" fill="none" stroke="rgba(233,226,208,.35)" stroke-width="1"/>` +
      `<path d="M17 17 L17 4 A13 13 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z" fill="rgb(${light},${Math.round(light * 0.92)},${Math.round(light * 0.8)})" opacity=".8"/>`;
  },

  // ---------------------------------------------------------- 상호작용 문구와 진행 막대
  setPrompt(text, key) {
    const el = $('prompt');
    if (!text) { el.innerHTML = ''; return; }
    el.innerHTML = (key ? `<span class="key">${key}</span>` : '') + escapeHtml(text);
  },
  setProgress(p) {
    const el = $('progress');
    if (p == null) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.firstElementChild.style.width = Math.round(Math.min(1, p) * 100) + '%';
  },

  // ---------------------------------------------------------- 알림
  toast(text, opts = {}) {
    const box = $('toasts');
    const d = document.createElement('div');
    d.className = 'toast' + (opts.warn ? ' warn' : '');
    d.textContent = text;
    box.appendChild(d);
    while (box.children.length > 4) box.firstChild.remove();
    const dur = (opts.dur || 3) * 1000;
    setTimeout(() => { d.style.opacity = '0'; }, dur);
    setTimeout(() => d.remove(), dur + 900);
  },
  // 화면을 천천히 어둡게 했다가 돌린다(깜빡임 없음)
  dim(level = 0.6, holdMs = 700) {
    const el = $('dim');
    el.style.opacity = String(level);
    clearTimeout(this._dimT);
    this._dimT = setTimeout(() => { el.style.opacity = '0'; }, holdMs);
  },

  // ---------------------------------------------------------- 위쪽 정보
  setTopLeft(code, rtt, extra = '') {
    $('topLeft').textContent = `${t('roomLabel')} ${code}  ·  ${Math.round(rtt)}ms${extra ? '  ·  ' + extra : ''}`;
  },

  // ---------------------------------------------------------- 창귀 HUD
  setGhostHud(me) {
    if (!me) return;
    const el = $('ghostHud');
    const ab = me.ab;
    const sab = me.sab || { cd: 0 };
    const line = (key, name, cd, uses, infinite) => {
      const off = cd > 0 || (!infinite && uses <= 0);
      const state = cd > 0 ? Math.ceil(cd) + 's' : (!infinite && uses <= 0) ? t('used') : t('ready');
      const u = infinite ? '' : ` · ${t('usesLeft', { n: Math.max(0, uses) })}`;
      return `<div class="${off ? 'off' : ''}"><span class="k">${key}</span>${escapeHtml(name)}  <span>${state}${u}</span></div>`;
    };
    let h = `<div class="left">${escapeHtml(t('humansLeft', { n: me.left ?? '-' }))}</div>`;
    if (me.dg) h += `<div class="left" style="color:#f0c27a">${escapeHtml(t('disguiseLeft', { s: Math.ceil(me.dg) }))}</div>`;
    h += line(document.body.classList.contains('touch') ? '✋' : 'LMB', t('grab'), me.grab || 0, 0, true);
    if (ab) h += line('Q', t('ability_' + ab.k), ab.cd, ab.u, ab.u === -1);
    h += line('F', t('sabotage_geumjul'), sab.cd, sab.geumjul ?? 0, false);
    h += line('G', t('sabotage_fog'), sab.cd, sab.fog ?? 0, false);
    h += line('V', t('sabotage_wisp'), sab.cd, sab.wisp ?? 0, false);
    el.innerHTML = h;
  },
  // 창귀가 가까울 때 화면 가장자리 어둠(0~1)
  setFear(v) {
    const el = $('fear');
    if (!el) return;
    el.style.opacity = String(Math.min(1, v * 1.1));
    document.body.style.setProperty('--grain', String(0.06 + v * 0.12));
  },
  // 창귀가 깨어나기까지 남은 시간
  setWake(sec, role) {
    const el = $('wake');
    if (!el) return;
    if (!sec || sec <= 0) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('ghost', role === 'ghost');
    const n = Math.ceil(sec);
    el.querySelector('.big').textContent = n;
    el.querySelector('.msg').textContent = t(role === 'ghost' ? 'wakeWait_ghost' : 'wakeWait_human');
  },
  setRole(role, job) {
    const el = $('roleBadge');
    if (!el) return;
    if (!role) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.className = 'role-badge ' + role;
    el.innerHTML = `<span class="seal">${role === 'ghost' ? '倀' : '人'}</span><span>${escapeHtml(t('role_' + role))}</span>${job ? `<span class="jb">${escapeHtml(t('job_' + job))}</span>` : ''}`;
  },
  // 직업 재주(Q)와 남은 시간
  setJob(job, cd, heavy, fresh) {
    const el = $('jobTag');
    if (!job) { el.textContent = ''; return; }
    const st = heavy ? t('job_heavy') : fresh ? t('job_fresh') : cd > 0 ? t('sec', { n: Math.ceil(cd) }) : t('ready');
    el.className = heavy || fresh ? 'on' : cd > 0 ? 'wait' : '';
    el.textContent = `Q ${t('jobQ_' + job)} · ${st}`;
  },
  setHumanHud(text) { $('humanHud').textContent = text || ''; },

  // ---------------------------------------------------------- 오버레이
  showIntro(role, abilityKind, onClose) {
    $('introRole').textContent = t('role_' + role);
    $('introText').textContent = t('intro_' + role);
    let ctrl = t('controls_common') + '<br>' + t(role === 'ghost' ? 'controls_ghost' : 'controls_human');
    if (role === 'ghost' && abilityKind) ctrl += `<br><br>Q · ${escapeHtml(t('ability_' + abilityKind))}: ${escapeHtml(t('abilityDesc_' + abilityKind))}`;
    $('introCtrl').innerHTML = ctrl;
    this.show('intro');
    const close = () => { this.hide('intro'); clearTimeout(this._introT); $('introClose').onclick = null; onClose && onClose(); };
    $('introClose').onclick = close;
    clearTimeout(this._introT);
    this._introT = setTimeout(close, 5000);
  },
  menuControls(role) {
    $('menuCtrl').innerHTML = t('controls_common') + '<br>' + t(role === 'ghost' ? 'controls_ghost' : 'controls_human');
  },
  showEnd(winner, reason, isHost, stats, awards) {
    $('endAwards').innerHTML = (awards || []).slice(0, 5).map(a => `<li><span class="seal">${escapeHtml(t('aw_seal_' + a.key))}</span><div><b>${escapeHtml(t('aw_' + a.key))}</b><p>${escapeHtml(a.name)}</p><small>${escapeHtml(t('awn_' + a.key, { n: a.n }))}</small></div></li>`).join('');
    $('endAwards').classList.toggle('hidden', !(awards && awards.length));
    const st = $('endStats');
    if (stats) {
      const m = Math.floor(stats.seconds / 60), sec = stats.seconds % 60;
      const cells = [
        [stats.placed + ' / 5', 'st_placed'], [stats.catches, 'st_catches'], [stats.rescues, 'st_rescues'],
        [t('minSec', { m, s: sec }), 'st_time'], [stats.survivors + ' / ' + stats.humans, 'st_survivors'],
      ];
      st.innerHTML = cells.map(([v, k]) => `<div><b>${escapeHtml(v)}</b><span>${escapeHtml(t(k))}</span></div>`).join('');
      st.classList.remove('hidden');
    } else st.classList.add('hidden');
    $('endTitle').textContent = t('win_' + winner);
    $('endReason').textContent = t('reason_' + reason);
    $('endText').textContent = t(endingKey(winner, reason));
    $('againBtn').disabled = !isHost;
    $('endNote').textContent = isHost ? '' : t('waitHostAgain');
    this.show('endOverlay');
  },
};

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
