// 두 나라 말 화면: 의식의 주문(말하기/듣고 고르기)과 굴 안의 말문.
// 서버가 보내는 me.spell / me.jail을 그대로 그린다. 고르기는 숫자 1~4 또는 누르기.
import { WORDS } from '/v2/shared/words.js';
import { CONFIG as C } from '/v2/shared/config.js';
import { wordSvg } from './wordart.js';
import { t, getLang } from './i18n.js';
import { escapeHtml } from './ui.js';

const $ = (id) => document.getElementById(id);

/** lang 말로 쓴 낱말. 큰 글자는 읽는 사람 나라의 소리, 작은 글자는 원래 글자 */
export const reading = (w, lang) => (lang === 'ko' ? { say: w.koRead, text: w.ko } : { say: w.jaRead, text: w.ja === w.kana ? w.ja : `${w.ja} ${w.kana}` });
/** 화면 언어로 쓴 뜻 */
export const meaning = (w) => (getLang() === 'ko' ? w.ko : w.ja);

/** 낱말을 그 나라 목소리로 읽는다(기기에 그 나라 목소리가 있을 때만) */
export function speak(w, lang, volume = 0.8) {
  try {
    const S = window.speechSynthesis;
    const v = S.getVoices().find(q => q.lang.replace('_', '-').toLowerCase().startsWith(lang));
    if (!v) return false;
    const u = new SpeechSynthesisUtterance(lang === 'ko' ? w.ko : w.kana);
    u.voice = v; u.lang = v.lang; u.rate = 0.85; u.volume = Math.max(0, Math.min(1, volume));
    S.cancel(); S.speak(u);
    return true;
  } catch { return false; }
}

export class SpellPanel {
  constructor(game) {
    this.game = game;
    this.el = $('spell');
    this.sig = '';
    this.view = null;
    this._click = (e) => { const b = e.target.closest('[data-w]'); if (b) { e.preventDefault(); e.stopPropagation(); this.choose([...b.parentElement.children].indexOf(b)); } };
    this.el.addEventListener('pointerdown', this._click);
  }

  /** 지금 숫자 키가 답 고르기로 쓰이는지 */
  get answering() { const v = this.view; return !!(v && v.opts && v.pick === undefined && this.picked !== v.id); }

  choose(n) {
    const v = this.view;
    if (!this.answering || n < 0 || n >= v.opts.length) return;
    this.picked = v.id; this.pickW = v.opts[n];
    this.game.net.send({ t: 'word', id: v.id, w: v.opts[n] });
    this.game.audio.playSound('ui', null, 0.6);
    this.draw();
  }

  update(me, hidden) {
    const v = hidden ? null : me.spell || me.jail || null;
    this.kind = me.spell ? 'spell' : 'jail';
    this.view = v;
    document.body.classList.toggle('quiz', !!v);
    if (!v) { if (this.sig) { this.sig = ''; this.el.classList.add('hidden'); } return; }
    const pick = v.pick ?? (this.picked === v.id && v.id !== undefined ? this.pickW : undefined);
    const sig = [this.kind, v.id, v.role, v.w, pick, v.done, v.ok, v.sit, v.need, v.shown && v.shown.w + ':' + v.shown.ok, getLang()].join('|');
    if (sig !== this.sig) {
      this.sig = sig;
      this.draw();
      // 끝난 낱말은 그 나라 목소리로 한 번 들려준다(굴 안에서는 맞혔을 때)
      if (v.shown && this.saidAt !== this.lastId) {
        this.saidAt = this.lastId;
        if (this.kind === 'jail' ? v.shown.ok : this.lastRole !== 'pick' || v.shown.ok) speak(WORDS[v.shown.w], this.lastLang || 'ko', this.game.audio.sfxVol);
      }
      if (v.id !== undefined) { this.lastId = v.id; this.lastLang = v.lang; this.lastRole = v.role; }
    }
    const bar = this.el.querySelector('.time i');
    if (bar && v.left !== undefined) bar.style.width = (v.left / C.SPELL_TIME_S * 100).toFixed(1) + '%';
  }

  cards(v, showSound, pick) {
    return `<div class="cards">${v.opts.map((o, n) => {
      const w = WORDS[o], r = reading(w, v.lang);
      return `<button class="wcard${pick === o ? ' on' : pick !== undefined ? ' off' : ''}" data-w="${o}"><kbd>${n + 1}</kbd>${wordSvg(w.key)}${showSound ? `<b>${escapeHtml(r.say)}</b>` : ''}</button>`;
    }).join('')}</div>`;
  }

  draw() {
    const v = this.view;
    if (!v) return;
    const el = this.el, jail = this.kind === 'jail';
    const pick = v.pick ?? (this.picked === v.id && v.id !== undefined ? this.pickW : undefined);
    const total = jail ? v.need : v.total, done = jail ? v.ok : v.done;
    const beads = `<div class="beads">${Array.from({ length: total }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</div>`;
    const foreign = v.lang !== undefined && v.lang !== getLang();
    let head = '', body = '';
    const big = (w, sub) => { const r = reading(WORDS[w], v.lang); return `<div class="say"><b>${escapeHtml(r.say)}</b><span>${escapeHtml(r.text)}</span>${sub || ''}</div>`; };
    if (v.shown) {
      const w = WORDS[v.shown.w];
      head = t(v.shown.ok ? 'sp_right' : 'sp_wrong');
      body = `<div class="reveal ${v.shown.ok ? 'ok' : 'no'}">${wordSvg(w.key)}<div><p>${escapeHtml(w.ko)} <small>${escapeHtml(w.koRead)}</small></p><p>${escapeHtml(w.ja)} <small>${escapeHtml(w.ja === w.kana ? '' : w.kana + ' ')}${escapeHtml(w.jaRead)}</small></p></div></div>`;
    } else if (jail) {
      if (v.id === undefined) { head = t('jq_wait'); }
      else { head = t('jq_head', { n: v.need - v.ok }); body = big(v.w) + this.cards(v, false, pick); }
    } else if (v.role === 'wait') { head = t('sp_wait', { a: v.sit, b: v.need }); }
    else if (v.role === 'say') { head = t('sp_say'); body = big(v.w); }
    else if (v.role === 'solo') { head = t('sp_solo'); body = big(v.w) + this.cards(v, false, pick); }
    else if (v.role === 'pick') {
      const name = (this.game.roster.get(v.by) || {}).name || '?';
      head = pick !== undefined ? t('sp_picked') : t('sp_pick', { name });
      body = this.cards(v, foreign, pick);
    } else if (v.role === 'watch') head = t('sp_watch');
    else head = t('sp_gap');
    el.className = (jail ? 'jail ' : '') + (v.role === 'say' && !v.shown ? 'speaking' : '');
    el.innerHTML = `<div class="shead">${beads}<h3>${escapeHtml(head)}</h3></div>${body}${v.left !== undefined ? '<div class="time"><i></i></div>' : ''}${!jail ? `<div class="sfoot">${escapeHtml(t((v.opts && !v.shown ? 'sp_stand' : 'sp_rise') + (this.game.touch ? '_touch' : '')))}</div>` : ''}`;
  }

  dispose() { document.body.classList.remove('quiz'); this.el.removeEventListener('pointerdown', this._click); this.el.classList.add('hidden'); this.sig = ''; }
}
