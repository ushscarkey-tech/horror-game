// 사람의 직업. 저마다 늘 듣는 재주 하나와 Q로 쓰는 재주 하나가 있다.
//  mudang   무당   Q 방울: 가까운 창귀 자리를 잠깐 모두에게 보여 준다
//  posu     포수   돌을 더 많이 들고 더 자주 던진다. Q 산탄: 다음 돌이 맞으면 두 배로 오래 묶는다
//  simmani  심마니 물건을 빨리 줍는다. Q 산삼: 잠깐 기력이 줄지 않는다
//  uiwon    의원   굴에서 빨리 구한다. Q 침: 둘레 사람들의 기력을 채운다
//  deung    등지기 Q 등불 놓기: 땅에 둔 등불 둘레에서 창귀가 느려지고 드러난다
import { CONFIG as C } from './config.js';

const now = () => Date.now();
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const r2 = v => Math.round(v * 100) / 100;

export const stoneMax = (p) => (p.job === 'posu' ? C.JOB_POSU_STONES : C.STONE_USES);
export const stoneCooldown = (p) => (p.job === 'posu' ? C.JOB_POSU_COOLDOWN_S : C.STONE_COOLDOWN_S);
export function holdFactor(p, kind) {
  if (p.job === 'simmani' && kind === 'pickup') return C.JOB_SIMMANI_PICKUP;
  if (p.job === 'uiwon' && kind === 'rescue') return C.JOB_UIWON_RESCUE;
  return 1;
}

export function useJob(match, p) {
  const t = now();
  const fail = (why) => match.evTo(p.id, { kind: 'abilityFail', what: 'job', why });
  if (p.jailed || p.hidden !== null || p.away || match.inIntro) return;
  if (t < p.jobReadyAt) return fail('cooldown');
  const info = { kind: 'job', job: p.job, by: p.id };
  switch (p.job) {
    case 'mudang': {
      const R = C.JOB_BELL_RADIUS * match.M.SCALE;
      const near = match.ghosts().filter(g => !g.away && dist(g.x, g.y, p.x, p.y) <= R);
      match.bell = { until: t + C.JOB_BELL_S * 1000, ids: near.map(g => g.id) };
      for (const g of near) match.unmask(g, 'bell');
      info.n = near.length; info.dur = C.JOB_BELL_S;
      match.sound('bell', p.x, p.y, 0.8);
      break;
    }
    case 'posu': p.heavy = true; break;
    case 'simmani': p.stamina = 1; p.tired = false; p.freshUntil = t + C.JOB_GINSENG_S * 1000; info.dur = C.JOB_GINSENG_S; break;
    case 'uiwon': {
      const ids = match.aliveHumans().filter(h => dist(h.x, h.y, p.x, p.y) <= C.JOB_NEEDLE_RADIUS);
      for (const h of ids) { h.stamina = 1; h.tired = false; h.freshUntil = t + C.JOB_NEEDLE_S * 1000; }
      info.ids = ids.map(h => h.id); info.dur = C.JOB_NEEDLE_S;
      break;
    }
    case 'deung':
      match.wards.push({ x: r2(p.x), y: r2(p.y), until: t + C.JOB_WARD_S * 1000, by: p.id });
      match.sound('place', p.x, p.y, 0.6);
      break;
    default: return;
  }
  p.jobReadyAt = t + C.JOB_COOLDOWN_S[p.job] * 1000;
  match.ev(info, match.toHumans);
}

/** 놓인 등불: 둘레의 창귀를 느리게 한다 */
export function updateWards(match) {
  const t = now();
  match.wards = match.wards.filter(w => t < w.until);
  for (const g of match.ghosts()) g.warded = match.wards.some(w => dist(w.x, w.y, g.x, g.y) < C.JOB_WARD_RADIUS);
}
/** 사람에게 보여 줄 창귀 자리(무당 방울, 등지기 등불) */
export function seenGhosts(match) {
  const t = now();
  return match.ghosts().filter(g => !g.away && ((match.bell && t < match.bell.until && match.bell.ids.includes(g.id)) || (g.warded && match.wards.length))).map(g => [r2(g.x), r2(g.y)]);
}
