// 시작 전: 역할 공개, 전설 이야기, 규칙. 끝난 뒤: 결말, 후일담, 기록.
import { t, tl, endingKey } from './i18n.js';
import { ui, escapeHtml } from './ui.js';
import { SHOTS, ROLE_SHOTS, TOUR } from './cinema.js';
import { WORDS } from '/v2/shared/words.js';
import { wordSvg } from './wordart.js';
import { reading, speak } from './spellui.js';
import { getLang } from './i18n.js';

const $ = ui.$;
const LEGEND_N = 5;

export class StoryIntro {
  constructor({ game, net, role, ability, job, words, ghosts, onFinish, onHelp }) {
    this.job = job; this.words = words || [];
    this.ghosts = ghosts || []; // [{name, me}] 이번 판의 창귀(모두에게 보여 준다)
    this.game = game; this.net = net; this.role = role; this.ability = ability; this.onFinish = onFinish; this.onHelp = onHelp;
    // 카드 목록: 역할 공개 -> 전설 5장 -> 규칙
    this.cards = [{ type: 'role', shot: ROLE_SHOTS[role] || ROLE_SHOTS.human }];
    for (let i = 0; i < LEGEND_N; i++) this.cards.push({ type: 'legend', i, shot: SHOTS[i] });
    // 마을 둘러보기: 장소마다 무엇을 하는 곳인지
    this.tourStart = this.cards.length;
    TOUR.forEach((shot, i) => this.cards.push({ type: 'tour', i, key: shot.tour, shot }));
    // 오늘 밤의 낱말: 의식과 굴에서 나올 말을 미리 읽어 본다
    if (this.words.length) this.cards.push({ type: 'words', shot: { ...ROLE_SHOTS.human, dur: 30 } });
    // 이기는 법(역할별로 자세히) → 규칙 요약
    this.cards.push({ type: 'win', shot: { ...TOUR[1], dur: 30 } });
    this.cards.push({ type: 'rules', shot: SHOTS[SHOTS.length - 1] });
    this.i = -1; this.readySent = false; this.done = false;
    document.body.classList.add('cinematic');
    ui.show('story');
    this._click = (e) => { if (e.target.closest('button')) return; this.next(); };
    this._key = (e) => {
      if (this.done || ui.visible('manual')) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') { e.preventDefault(); this.next(); }
      if (e.code === 'KeyH') { e.preventDefault(); this.onHelp && this.onHelp(); }
    };
    $('story').addEventListener('click', this._click);
    document.addEventListener('keydown', this._key);
    $('storyNext').onclick = () => this.next();
    // 건너뛰기: 이야기 중이면 마을 둘러보기로, 둘러보기 중이면 규칙으로
    // 건너뛰기: 이야기 중이면 둘러보기로, 둘러보기 중이면 이기는 법으로
    $('storySkip').onclick = () => this.go(this.cards[this.i].type === 'tour' ? this.cards.findIndex(c => c.type === 'words' || c.type === 'win') : this.cards[this.i].type === 'win' ? this.last : this.tourStart);
    $('storyHelp').onclick = () => this.onHelp && this.onHelp();
    this.timer = setInterval(() => this.tickWait(), 250);
    this.go(0);
  }

  get last() { return this.cards.length - 1; }

  next() {
    if (this.i >= this.last) { this.ready(); return; }
    this.go(this.i + 1);
  }

  go(i) {
    if (this.done || i === this.i) return;
    this.i = i;
    clearTimeout(this.auto);
    const card = $('storyCard');
    card.classList.add('fade');
    clearTimeout(this.swap);
    this.swap = setTimeout(() => { this.render(); card.classList.remove('fade'); }, this.i === 0 ? 50 : 700);
    const c = this.cards[i];
    this.game.setShot(c.shot);
    if (i < this.last) this.auto = setTimeout(() => this.go(i + 1), c.shot.dur * 1000);
  }

  render() {
    const card = $('storyCard');
    const c = this.cards[this.i];
    $('storyDots').innerHTML = this.cards.map((_, k) => `<i class="${k === this.i ? 'on' : ''}"></i>`).join('');
    $('rulesBg').classList.toggle('hidden', c.type !== 'rules' && c.type !== 'win' && c.type !== 'words');
    $('story').classList.toggle('wording', c.type === 'words');
    $('storySkip').classList.toggle('hidden', c.type === 'rules' || c.type === 'win' || c.type === 'words');
    $('storySkip').textContent = t(c.type === 'tour' ? 'skipTour' : 'skipStory');
    $('story').classList.toggle('touring', c.type === 'tour');
    $('storyHelp').classList.toggle('hidden', c.type !== 'rules');
    $('story').classList.toggle('role-reveal', c.type === 'role');
    $('story').dataset.role = this.role;
    if (c.type === 'role') {
      card.innerHTML = `<div class="you">${escapeHtml(t('youAre'))}</div>
        <div class="role-big ${this.role}"><span class="seal">${this.role === 'ghost' ? '倀' : '人'}</span>${escapeHtml(t('role_' + this.role))}</div>
        <p>${escapeHtml(t('roleLine_' + this.role))}</p>${this.jobLine()}${this.ghostNames()}`;
      $('storyNext').textContent = t('next');
    } else if (c.type === 'tour') {
      const roleKey = 'tour_' + c.key + '_' + this.role;
      const body = t(roleKey) !== roleKey ? t(roleKey) : t('tour_' + c.key);
      card.innerHTML = `<div class="tag">${escapeHtml(t('tourTag'))} · ${c.i + 1} / ${TOUR.length}</div><h2>${escapeHtml(t('tourName_' + c.key))}</h2><p>${escapeHtml(body)}</p>`;
      $('storyNext').textContent = t('next');
    } else if (c.type === 'words') {
      const other = getLang() === 'ko' ? 'ja' : 'ko';
      card.innerHTML = `<div class="tag">${escapeHtml(t('wordsTag'))}</div><h2>${escapeHtml(t('wordsTitle'))}</h2><p>${escapeHtml(t('wordsLine'))}</p><div class="night-words">${this.words.map(i => { const w = WORDS[i], r = reading(w, other); return `<button class="nword" data-i="${i}">${wordSvg(w.key)}<b>${escapeHtml(r.say)}</b><small>${escapeHtml(r.text)}</small></button>`; }).join('')}</div>`;
      card.querySelectorAll('.nword').forEach(b => { b.onclick = () => { clearTimeout(this.auto); speak(WORDS[+b.dataset.i], other); }; });
      $('storyNext').textContent = t('next');
    } else if (c.type === 'win') {
      const items = tl('howto_' + this.role).map(s => `<li>${escapeHtml(s)}</li>`).join('');
      card.innerHTML = `<div class="tag role-tag ${this.role}">${escapeHtml(t('youAre'))} ${escapeHtml(t('role_' + this.role))}</div><h2>${escapeHtml(t('howto_title_' + this.role))}</h2><ul class="win">${items}</ul>`;
      $('storyNext').textContent = t('next');
    } else if (c.type === 'legend') {
      const [title, body] = tl('story')[c.i];
      card.innerHTML = `<div class="tag">${escapeHtml(t('story_tag'))} · ${c.i + 1}</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(body)}</p>`;
      $('storyNext').textContent = t('next');
    } else {
      const ab = this.ability ? t('ability_' + this.ability) + ' (' + t('abilityDesc_' + this.ability) + ')' : '';
      const items = tl(this.role === 'ghost' ? 'rules_ghost' : 'rules_human').map(s => `<li>${escapeHtml(s.replace('{ability}', ab).replace('{jobDesc}', this.job ? t('jobDesc_' + this.job) : '').replace('{job}', this.job ? t('job_' + this.job) : ''))}</li>`).join('');
      card.innerHTML = `<div class="tag role-tag ${this.role}">${escapeHtml(t('youAre'))} ${escapeHtml(t('role_' + this.role))}</div><h2>${escapeHtml(t('rulesTitle'))}</h2><ol>${items}</ol>`;
      $('storyNext').textContent = t('readyBtn');
      $('storyNext').disabled = this.readySent;
    }
  }

  jobLine() {
    if (!this.job) return '';
    return `<div class="job-line"><span class="seal">${t('jobSeal_' + this.job)}</span><div><b>${escapeHtml(t('job_' + this.job))}</b><p>${escapeHtml(t('jobDesc_' + this.job))}</p></div></div>`;
  }

  ghostNames() {
    if (!this.ghosts.length) return '';
    const names = this.ghosts.map(g => `<b>${escapeHtml(g.name)}${g.me ? ' (' + escapeHtml(t('ghostsMe')) + ')' : ''}</b>`).join(' · ');
    return `<div class="ghost-names"><span>${escapeHtml(t('ghostsTonight'))}</span> ${names}</div>`;
  }

  ready() {
    if (this.readySent) return;
    this.readySent = true;
    $('storyNext').disabled = true;
    this.net.send({ t: 'ready' });
  }

  tickWait() {
    const g = this.game;
    const left = Math.ceil(g.introLeft || 0);
    const r = g.introReady;
    let s = left > 0 ? t('startsIn', { n: left }) : '';
    if (this.readySent && r) s = t('waitingOthers', { a: r[0], b: r[1] }) + '  ·  ' + s;
    $('storyWait').textContent = s;
    if (!g.introActive) this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    clearInterval(this.timer); clearTimeout(this.auto); clearTimeout(this.swap);
    $('story').removeEventListener('click', this._click);
    document.removeEventListener('keydown', this._key);
    ui.hide('story');
    document.body.classList.remove('cinematic');
    this.onFinish && this.onFinish();
  }
}

// 끝난 뒤: 결말, 후일담, 기록
export function playOutro({ winner, reason, stats, awards, isHost, onDone }) {
  document.body.classList.add('cinematic');
  ui.show('outro');
  const card = $('outroCard');
  const cards = [
    `<div class="tag">${escapeHtml(t('reason_' + reason))}</div><h2>${escapeHtml(t('win_' + winner))}</h2><p>${escapeHtml(t(endingKey(winner, reason)))}</p>`,
    `<p>${tl('epi_' + winner).map(escapeHtml).join('<br>')}</p>`,
  ];
  let i = -1, auto = 0, finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(auto);
    $('outro').removeEventListener('click', next);
    document.removeEventListener('keydown', key);
    ui.hide('outro');
    document.body.classList.remove('cinematic');
    ui.showEnd(winner, reason, isHost, stats, awards);
    onDone && onDone();
  };
  const show = (k) => {
    i = k;
    clearTimeout(auto);
    if (i >= cards.length) return finish();
    card.classList.add('fade');
    setTimeout(() => { card.innerHTML = cards[i]; card.classList.remove('fade'); }, i === 0 ? 50 : 700);
    auto = setTimeout(() => show(i + 1), i === 0 ? 8000 : 10000);
  };
  const next = () => show(i + 1);
  const key = (e) => { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); next(); } };
  $('outro').addEventListener('click', next);
  document.addEventListener('keydown', key);
  show(0);
  return { skip: finish };
}
