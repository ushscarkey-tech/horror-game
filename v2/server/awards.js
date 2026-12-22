// 판이 끝났을 때의 상. 한 사람이 하나씩만 받고, 기록이 0이면 주지 않는다. 화면은 앞에서부터 보여 준다.
const LIST = [
  ['tongue', 'human', p => p.st.words, 3],        // 두 나라 말을 가장 많이 맞힘
  ['savior', 'human', p => p.st.rescues, 1],      // 가장 많이 구함
  ['bearer', 'human', p => p.st.placed, 1],       // 물건을 가장 많이 놓음
  ['hunter', 'ghost', p => p.st.catches, 1],      // 가장 많이 잡음(창귀)
  ['slinger', 'human', p => p.st.hits, 1],        // 돌을 가장 많이 맞힘
  ['escaper', 'human', p => p.st.escapes, 1],     // 스스로 굴을 빠져나옴
  ['runner', 'human', p => Math.round(p.st.dist), 100], // 가장 많이 걸음(m)
];
export function pickAwards(match) {
  const used = new Set(), out = [];
  const all = [...match.ps.values()].filter(p => !String(p.id).startsWith('bot') && !p.away);
  for (const [key, role, score, min] of LIST) {
    const best = all.filter(p => p.role === role && !used.has(p.id) && score(p) >= min).sort((a, b) => score(b) - score(a))[0];
    if (!best) continue;
    used.add(best.id);
    out.push({ key, id: best.id, name: best.name, n: score(best) });
  }
  return out;
}
