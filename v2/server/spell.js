// 두 나라 말: 호식총 의식의 주문 맞히기와, 굴에 갇힌 사람의 말문 열기.
//
// 의식: 필요한 인원이 호식총에 둘러앉으면 주문이 한 마디씩 나온다. 한 사람(말하는 이)에게만 상대 나라 말이
//   소리 나는 대로 보이고, 나머지는 그 소리를 듣고 그림을 고른다. 절반 넘게 맞히면 한 마디 완성.
//   그 말을 모국어로 쓰는 사람에게는 그림만, 아닌 사람에게는 그림 밑에 소리도 보인다(같은 나라 사람끼리도 할 수 있게).
// 말문: 갇힌 사람은 상대 나라 말을 보고 그림을 고른다. 정해진 수를 맞히면 스스로 굴을 빠져나온다.
import { CONFIG as C } from './config.js';
import { WORDS, otherLang } from './words.js';

const now = () => Date.now();

function shuffled(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 이번 판에 나올 낱말(적게 정해 두어 판을 하는 동안 익힐 수 있게) */
export function pickNightWords(rnd) {
  return shuffled(WORDS.map((_, i) => i), rnd).slice(0, C.NIGHT_WORDS);
}
function pickQuestion(match, avoid) {
  const pool = match.words.filter(w => w !== avoid);
  const w = pool[Math.floor(match.rnd() * pool.length)];
  const wrong = shuffled(match.words.filter(q => q !== w), match.rnd).slice(0, C.SPELL_OPTIONS - 1);
  return { w, opts: shuffled([w, ...wrong], match.rnd) };
}

// ------------------------------------------------------------------ 의식
export function spellTotal(match) {
  return match.humans().filter(h => !h.away).length <= 3 ? C.SPELL_ROUNDS_FEW : C.SPELL_ROUNDS;
}
const sitters = (match) => match.aliveHumans().filter(h => h.hidden === null && h.action && h.action.kind === 'ritual');

function newRound(match, sit) {
  const R = match.spell;
  // 말하는 이: 덜 말한 사람부터. 그중에서도 자기가 읽을 말을 모국어로 알아듣는 사람이 옆에 있는 사람 먼저
  const heard = (p) => sit.some(q => q !== p && q.lang === otherLang(p.lang));
  const order = sit.slice().sort((a, b) => (heard(b) - heard(a)) || (a.spoke - b.spoke) || (a.spokeAt - b.spokeAt));
  const sp = order[0];
  const q = pickQuestion(match, R.lastW);
  sp.spoke++; sp.spokeAt = now();
  R.lastW = q.w;
  R.q = {
    id: ++match.quizSeq, ...q, speaker: sp.id, lang: otherLang(sp.lang), solo: sit.length === 1,
    voters: sit.filter(p => p !== sp).map(p => p.id), votes: new Map(), until: now() + C.SPELL_TIME_S * 1000,
  };
}

function endRound(match, ok) {
  const R = match.spell, q = R.q;
  R.q = null;
  R.nextAt = now() + (ok ? C.SPELL_GAP_S : C.SPELL_FAIL_GAP_S) * 1000;
  R.shown = { w: q.w, ok };
  if (ok) {
    R.done++;
    for (const id of [...q.voters, q.speaker]) {
      const p = match.ps.get(id);
      if (p && (id === q.speaker || q.votes.get(id) === q.w)) p.st.words++;
    }
  } else R.done = Math.max(0, R.done - 1);
  match.ev({ kind: 'spell', ok, w: q.w, done: R.done, total: spellTotal(match) }, match.toHumans);
  const S = match.M.SHRINE;
  match.sound(ok ? 'bell' : 'ropeSnap', S.x, S.y, ok ? 0.5 : 1);
  // 틀린 주문은 창귀 봇에게도 들린다
  if (!ok) match.lastNoise = { x: S.x, y: S.y, at: now(), kind: 'spell' };
}

/** 의식 한 틱. 다 외우면 true */
export function updateSpell(match) {
  const R = match.spell, t = now();
  const sit = sitters(match);
  R.sitting = sit.length;
  if (sit.length < match.ritualNeed()) { R.q = null; return false; }
  const total = spellTotal(match);
  if (R.done >= total) return true;
  if (!R.q) {
    if (t >= R.nextAt) newRound(match, sit);
    return false;
  }
  const q = R.q;
  const inSit = (id) => sit.some(p => p.id === id);
  if (!inSit(q.speaker)) { R.q = null; R.nextAt = t + 800; return false; }
  const voters = q.solo ? [q.speaker] : q.voters.filter(inSit);
  if (!voters.length) { R.q = null; R.nextAt = t + 800; return false; }
  const right = voters.filter(id => q.votes.get(id) === q.w).length;
  const wrong = voters.filter(id => q.votes.has(id) && q.votes.get(id) !== q.w).length;
  const need = Math.ceil(voters.length / 2);
  if (right >= need) endRound(match, true);
  else if (wrong > voters.length - need || t >= q.until) endRound(match, false);
  return R.done >= total;
}

export function resetSpell(match) { match.spell = { done: 0, q: null, nextAt: 0, lastW: -1, shown: null, sitting: 0 }; }

/** 둘러앉은 사람에게 보낼 화면 정보 */
export function spellView(match, p) {
  if (!match.ritualOpen || !p.action || p.action.kind !== 'ritual') return null;
  const R = match.spell, q = R.q, t = now();
  const v = { done: R.done, total: spellTotal(match), sit: R.sitting, need: match.ritualNeed() };
  if (!q) { v.role = R.sitting < v.need ? 'wait' : 'gap'; if (v.role === 'gap' && R.shown) v.shown = R.shown; return v; }
  v.id = q.id; v.lang = q.lang; v.left = Math.max(0, Math.round((q.until - t) / 100) / 10); v.by = q.speaker;
  if (q.speaker === p.id) { v.role = q.solo ? 'solo' : 'say'; v.w = q.w; if (q.solo) v.opts = q.opts; }
  else if (q.voters.includes(p.id)) { v.role = 'pick'; v.opts = q.opts; }
  else v.role = 'watch';
  if (q.votes.has(p.id)) v.pick = q.votes.get(p.id);
  return v;
}

// ------------------------------------------------------------------ 말문(굴 탈출)
export function startJailQuiz(match, p) {
  p.jailN = (p.jailN || 0) + 1;
  p.quiz = { ok: 0, need: C.JAIL_WORDS + (p.jailN - 1) * C.JAIL_WORDS_MORE, q: null, nextAt: now() + C.JAIL_QUIZ_DELAY_S * 1000, shown: null };
}
export function updateJailQuiz(match, p) {
  const z = p.quiz;
  if (!z || !p.jailed) return;
  if (!z.q && now() >= z.nextAt) z.q = { id: ++match.quizSeq, ...pickQuestion(match, z.lastW) };
}
export function jailView(p) {
  const z = p.quiz;
  if (!p.jailed || !z) return null;
  const v = { ok: z.ok, need: z.need, lang: otherLang(p.lang) };
  if (z.q) { v.id = z.q.id; v.w = z.q.w; v.opts = z.q.opts; } else if (z.shown) v.shown = z.shown;
  return v;
}

/** 그림을 고름({t:'word', id, w}). 의식과 굴이 같은 메시지를 쓴다 */
export function onWord(match, p, m) {
  const id = m.id | 0, w = m.w | 0;
  if (p.jailed) {
    const z = p.quiz;
    if (!z || !z.q || z.q.id !== id || !z.q.opts.includes(w)) return;
    const ok = w === z.q.w;
    z.lastW = z.q.w; z.shown = { w: z.q.w, ok }; z.q = null;
    z.nextAt = now() + (ok ? C.JAIL_OK_GAP_S : C.JAIL_WRONG_GAP_S) * 1000;
    if (!ok) return;
    z.ok++; p.st.words++;
    if (z.ok >= z.need) match.escapeJail(p);
    return;
  }
  const q = match.spell.q;
  if (!q || q.id !== id || !q.opts.includes(w) || q.votes.has(p.id)) return;
  if (!(q.solo ? q.speaker === p.id : q.voters.includes(p.id))) return;
  if (!p.action || p.action.kind !== 'ritual') return;
  q.votes.set(p.id, w);
}
