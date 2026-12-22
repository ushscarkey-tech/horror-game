// 그믐골 규칙: 역할 배정, 도구 스폰, 잡기, 구출, 숨기, 의식, 능력, 사보타지(금줄, 안개, 도깨비불), 승패.
// 서버 권한이다. 클라이언트는 위치와 요청만 보낸다.

import { CONFIG as C } from './config.js';
import * as MAPS from './map.js';
import { updateBot } from './bots.js';
import { pickNightWords, updateSpell, resetSpell, spellView, spellTotal, startJailQuiz, updateJailQuiz, jailView, onWord } from './spell.js';
import { initTiger, updateTiger, stoneOnTiger, tigerWalking } from './tiger.js';
import { useJob, updateWards, seenGhosts, stoneMax, stoneCooldown, holdFactor } from './jobs.js';
import { pickAwards } from './awards.js';

const now = () => Date.now();
const r2 = v => Math.round(v * 100) / 100;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 도구 위치 뽑기(4번 "도구 위치 무작위")
// 거리 조건(도구끼리, 사람 시작점에서, 창귀 시작점에서)을 만족하는 조합을 모두 구해 두고,
// 도구 순서를 섞어 하나씩 고른다. 도구마다 "아직 맞는 조합이 남는 자리" 중에서 고르게 뽑으므로
// 특정 자리만 계속 나오지 않는다. 맞는 조합이 없으면 TOOL_RELAX_LEVELS 순서로 조건을 줄이고,
// 끝까지 없으면 첫 번째 후보지를 쓴다.
const validToolCombos = (() => {
  const cache = new Map();
  return (M, gap, fromH, fromG) => {
    const key = M.MAP_SIZE + '/' + gap + '/' + fromH + '/' + fromG;
    if (cache.has(key)) return cache.get(key);
    const humans = Array.from({ length: 10 }, (_, i) => M.humanStart(i));
    const spotOk = ([x, y]) => humans.every(([hx, hy]) => dist(x, y, hx, hy) >= fromH)
      && M.GHOST_STARTS.every(([gx, gy]) => dist(x, y, gx, gy) >= fromG);
    const out = [];
    const walk = (i, idx) => {
      if (i === M.TOOLS.length) { out.push(idx.slice()); return; }
      M.TOOLS[i].spots.forEach((sp, k) => {
        if (!spotOk(sp)) return;
        for (let j = 0; j < i; j++) {
          const o = M.TOOLS[j].spots[idx[j]];
          if (dist(sp[0], sp[1], o[0], o[1]) < gap) return;
        }
        idx.push(k); walk(i + 1, idx); idx.pop();
      });
    };
    walk(0, []);
    cache.set(key, out);
    return out;
  };
})();

// 거리 조건은 120m 맵 기준이라 큰 맵에서는 배율만큼 늘린다.
export function pickToolSpots(rnd, M = MAPS.getMap(MAPS.BASE_SIZE)) {
  const levels = [[C.TOOL_MIN_GAP, C.TOOL_FROM_HUMAN_START, C.TOOL_FROM_GHOST_START]];
  if (C.TOOL_RELAX) levels.push(...C.TOOL_RELAX_LEVELS);
  for (const lv of levels) {
    const [gap, fromH, fromG] = lv.map(v => v * M.SCALE);
    let pool = validToolCombos(M, gap, fromH, fromG);
    if (!pool.length) continue;
    const order = shuffle(M.TOOLS.map((_, i) => i), rnd);
    for (const t of order) {
      const ks = [...new Set(pool.map(c => c[t]))];
      const k = ks[Math.floor(rnd() * ks.length)];
      pool = pool.filter(c => c[t] === k);
    }
    return pool[0].slice();
  }
  return M.TOOLS.map(() => 0);
}

export class Match {
  // players: [{id,name,bot}], settings: {duration, ghosts:'auto'|n, bots:bool, seed}
  constructor(room, players, settings, io) {
    this.room = room;
    this.io = io; // { send(id,msg), broadcast(msg, filterFn) }
    this.seed = settings.seed >>> 0;
    // 맵 크기: 'auto'면 봇까지 합친 인원으로 고른다
    const nReal = players.length;
    const nAll = settings.bots ? nReal + Math.max(1, Math.min(C.GHOST_CHOICES.at(-1), settings.ghosts === 'auto' ? C.ghostCountAuto(nReal + 1) : Number(settings.ghosts))) : nReal;
    this.mapSize = settings.mapSize == null || settings.mapSize === 'auto' ? MAPS.autoMapSize(nAll, C.MAP_AREA_PER_PLAYER) : MAPS.normMapSize(settings.mapSize);
    this.M = MAPS.getMap(this.mapSize);
    this.rnd = MAPS.mulberry32(this.seed ^ 0xa5a5a5a5);
    this.col = this.M.buildColliders(this.seed);
    this.duration = settings.duration;
    this.ghostDelay = C.GHOST_DELAY_CHOICES.includes(Number(settings.ghostDelay)) ? Number(settings.ghostDelay) : C.GHOST_DELAY_S;
    // 시작 전 이야기 시간. 이 동안은 시계가 돌지 않고 아무도 움직이지 않는다.
    const intro = process.env.GMG_INTRO_S !== undefined ? Number(process.env.GMG_INTRO_S) : C.INTRO_SECONDS;
    this.introUntil = now() + intro * 1000;
    this.startedAt = this.introUntil;
    this.stats = { catches: 0, rescues: 0, placed: 0, endedAt: 0 };
    this.wasAsleep = true;
    this.over = false;
    this.ps = new Map();

    // ---- 역할 배정
    const real = players.slice();
    let ghostIds = [];
    let botCount = 0;
    if (settings.bots) {
      // 봇 채우기: 실제 참가자는 모두 사람, 창귀 자리는 봇
      const n = settings.ghosts === 'auto' ? C.ghostCountAuto(real.length + 1) : Number(settings.ghosts);
      botCount = Math.max(1, Math.min(C.GHOST_CHOICES.at(-1), n));
    } else {
      const n = settings.ghosts === 'auto' ? C.ghostCountAuto(real.length) : Number(settings.ghosts);
      const g = Math.max(1, Math.min(n, real.length - 1));
      // 방장이 고른 창귀(지금 들어와 있는 사람만, 사람이 한 명은 남게). 아무도 안 골랐으면 무작위
      const picked = settings.ghostPick === 'host' ? (settings.ghostIds || []).filter(id => real.some(p => p.id === id)).slice(0, real.length - 1) : [];
      ghostIds = picked.length ? picked : shuffle(real.map(p => p.id), this.rnd).slice(0, g);
    }
    let gi = 0, hi = 0;
    const humanOrder = shuffle(real.filter(p => !ghostIds.includes(p.id)).map(p => p.id), this.rnd);
    const jobs = shuffle(C.JOBS.slice(), this.rnd);
    const mk = (id, name, role, bot) => {
      const st = role === 'ghost' ? this.M.ghostStart(gi) : this.M.humanStart(hi);
      const p = {
        id, name, role, bot,
        x: st[0], y: st[1], yaw: role === 'ghost' ? Math.PI : 0, pitch: 0, run: false,
        lastPosAt: now(), tp: 0,
        hidden: null, hidePrev: null,
        jailed: false, jailedAt: 0,
        away: false,
        carry: [],
        action: null,
        ability: null,
        signalReadyAt: 0, pingReadyAt: 0,
        stamina: 1, tired: false, crouch: false,
        lang: (real.find(q => q.id === id) || {}).lang === 'ko' ? 'ko' : 'ja',
        job: role === 'human' ? jobs[hi % jobs.length] : null, jobReadyAt: 0, freshUntil: 0, heavy: false,
        movedAt: 0, spoke: 0, spokeAt: 0,
        // 시상에 쓰는 기록
        st: { words: 0, rescues: 0, placed: 0, hits: 0, catches: 0, escapes: 0, dist: 0, free: 0 },
        stones: 0, stoneReadyAt: 0,
        stunUntil: 0, slowUntil: 0, hitAt: 0, grabReadyAt: 0, disguise: null,
        phase: { inside: false, last: 0, level: 0 },
        markUntil: 0,
        bot: bot ? { target: null, nextAbility: now() + 4000, searchUntil: 0, wander: null, searched: new Map() } : null,
      };
      if (role === 'ghost') {
        const kind = C.ABILITY_ORDER[gi % C.ABILITY_ORDER.length];
        p.ability = { kind, readyAt: 0, uses: kind === 'lure' ? C.LURE_USES : kind === 'trap' ? C.TRAP_USES : C.ROAR_USES };
        gi++;
      } else { hi++; p.stones = stoneMax(p); }
      this.ps.set(id, p);
      return p;
    };
    for (const id of ghostIds) mk(id, real.find(p => p.id === id).name, 'ghost', false);
    for (let b = 0; b < botCount; b++) mk('bot' + (b + 1), (settings.botName || '倀鬼') + (b + 1), 'ghost', true);
    for (const id of humanOrder) mk(id, real.find(p => p.id === id).name, 'human', false);

    // ---- 도구
    const idx = pickToolSpots(this.rnd, this.M);
    this.tools = this.M.TOOLS.map((t, i) => ({
      i, key: t.key, spot: idx[i], x: t.spots[idx[i]][0], y: t.spots[idx[i]][1],
      state: 'ground', by: null, everPicked: false, guard: 0, warned: false,
    }));
    this.words = pickNightWords(this.rnd);
    this.quizSeq = 0;
    resetSpell(this);
    initTiger(this);
    this.wards = []; this.bell = null;
    this.ritualOpen = false;
    this.flying = []; this.stoneSeq = 0;
    // 돌무더기: 비었다가 다시 쌓이는 시각(0이면 돌이 있다)
    this.piles = (this.M.STONE_PILES || []).map(() => 0);
    this.clueRead = false;

    // ---- 등불(장식, 늘 켜짐)과 사보타지
    this.lamps = this.M.LAMPS.map(() => true);
    this.sab = {
      readyAt: 0, used: { geumjul: 0, fog: 0, wisp: 0 },
      geumjul: null,   // { until, prog }
      fogUntil: 0,
      wisps: [],       // [{ x, y, until, gone }]
    };
    this.nextBellAt = 0;
    this.revealUntil = 0;
    this.tickMs = 0;
  }

  // ------------------------------------------------------------ 조회
  get inIntro() { return now() < this.introUntil; }
  get ghostDelayS() { return process.env.GMG_GHOST_DELAY_S !== undefined ? Number(process.env.GMG_GHOST_DELAY_S) : this.ghostDelay; }
  get ghostsAsleep() { return now() < this.startedAt + this.ghostDelayS * 1000; }
  get elapsed() { return Math.max(0, ((this.stats.endedAt || now()) - this.startedAt) / 1000); }
  get remaining() { return Math.max(0, this.duration - this.elapsed); }
  humans() { return [...this.ps.values()].filter(p => p.role === 'human'); }
  // 의식 인원: 판의 사람 수로 정하고, 지금 살아 있는 사람이 더 적으면 그 수
  ritualNeed() { return Math.max(1, Math.min(C.ritualNeed(this.humans().filter(h => !h.away).length), this.aliveHumans().length)); }
  ghosts() { return [...this.ps.values()].filter(p => p.role === 'ghost'); }
  aliveHumans() { return this.humans().filter(p => !p.jailed && !p.away); }

  startPayload(id) {
    const me = this.ps.get(id);
    return {
      t: 'start',
      you: id,
      role: me ? me.role : 'spectator',
      ability: me && me.ability ? me.ability.kind : null,
      seed: this.seed,
      mapSize: this.mapSize,
      duration: this.duration,
      elapsed: this.elapsed,
      intro: Math.max(0, (this.introUntil - now()) / 1000),
      ghostDelay: this.ghostDelayS,
      players: [...this.ps.values()].map(p => ({ id: p.id, name: p.name, role: p.role, bot: !!p.bot, job: p.job, lang: p.lang })),
      tools: this.tools.map(t => ({ x: t.x, y: t.y })),
      job: me ? me.job : null,
      words: this.words,
      piles: (this.M.STONE_PILES || []).map(q => [q.x, q.y]),
      me: me ? { x: me.x, y: me.y, yaw: me.yaw, tp: me.tp } : null,
    };
  }

  // ------------------------------------------------------------ 이벤트 보내기
  ev(msg, filter) { this.io.broadcast({ t: 'event', ...msg }, filter); }
  evTo(id, msg) { this.io.send(id, { t: 'event', ...msg }); }
  sound(name, x, y, gain = 1, filter) { this.ev({ kind: 'sound', name, x: r2(x), y: r2(y), gain }, filter); }
  toHumans = (id) => { const p = this.ps.get(id); return !p || p.role === 'human'; };
  toGhosts = (id) => { const p = this.ps.get(id); return !p || p.role === 'ghost'; };

  teleport(p, x, y) {
    p.x = x; p.y = y; p.tp++;
    p.lastPosAt = now();
    if (!p.bot) this.evTo(p.id, { kind: 'teleport', x: r2(x), y: r2(y), tp: p.tp });
  }

  // 사람의 달리기 기력. 화면이 보낸 '달리는 중' 표시로 줄이고 늘린다.
  // (예전에는 도착 간격으로 속도를 쟀는데, 인터넷 지연으로 위치가 몰려 오면 달려도 거의 안 줄어서
  //  화면 막대가 서버 값으로 튀어 올라가는 문제가 있었다.)
  // 표시를 속여도 1초 평균 속도가 걷기보다 확실히 빠르면 달린 것으로 본다. 다 쓰면 걷는 속도까지만 허용.
  updateStamina(p, run, ddt, moved) {
    const w = p.stWin || (p.stWin = { d: 0, t: 0, run: 0 });
    w.d += moved; w.t += ddt; if (run) w.run += ddt;
    if (w.t < 1) return;
    if (now() < p.freshUntil) { p.stamina = 1; w.d = 0; w.t = 0; w.run = 0; return; }
    const fast = w.d / w.t > C.SPEED_WALK * 1.25;
    const runT = fast ? w.t : w.run;
    p.stamina = Math.max(0, Math.min(1, p.stamina - runT / C.STAMINA_RUN_S + (w.t - runT) / C.STAMINA_REGEN_S));
    w.d = 0; w.t = 0; w.run = 0;
    if (p.stamina <= 0) p.tired = true;
    if (p.tired && p.stamina >= C.STAMINA_RESUME) p.tired = false;
  }

  // ------------------------------------------------------------ 입력 처리
  onPos(id, m) {
    const p = this.ps.get(id);
    if (!p || this.over || p.bot) return;
    if (p.away) p.away = false; // 돌아옴
    if (this.inIntro) return;
    if (p.role === 'ghost' && this.ghostsAsleep) { p.yaw = +m.yaw || 0; p.pitch = +m.pitch || 0; return; }
    if ((m.tp | 0) !== p.tp) return; // 순간이동 전에 보낸 낡은 위치
    p.yaw = +m.yaw || 0; p.pitch = +m.pitch || 0; p.run = !!m.run; p.crouch = !!m.cr && p.role === 'human';
    p.z = Math.max(0, Math.min(1.5, +m.z || 0));
    const t = now();
    if (p.hidden !== null) {
      // 숨어 있는 동안에도 기력은 찬다(화면과 같게)
      if (p.role === 'human') this.updateStamina(p, false, Math.min(1, (t - p.lastPosAt) / 1000), 0);
      p.lastPosAt = t;
      return;
    }
    let x = +m.x, y = +m.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const dt = Math.max(0.02, (t - p.lastPosAt) / 1000);
    if (p.role === 'human') this.updateStamina(p, !!m.run, Math.min(dt, 0.5), dist(x, y, p.x, p.y));
    let vmax = p.role === 'ghost' ? C.SPEED_GHOST : p.tired ? C.SPEED_WALK : C.SPEED_RUN;
    // 돌에 맞은 창귀: 화면에 전해질 시간(0.5초)을 준 뒤 느린 속도로 검사
    if (p.role === 'ghost' && t > p.hitAt + 500 && t < p.slowUntil) vmax *= C.STONE_SLOW_MUL;
    const allowed = vmax * C.SPEED_CHECK_SLACK * dt + 1.0;
    if (dist(x, y, p.x, p.y) > allowed) {
      // 순간이동 막기: 마지막 위치로 되돌림
      this.teleport(p, p.x, p.y);
      return;
    }
    if (p.jailed) [x, y] = this.M.clampJail(x, y, C.PLAYER_RADIUS);
    if (p.role === 'ghost' && C.GHOST_JAIL_KEEPOUT > 0) {
      const d = Math.min(...M.CAVES.map(c => dist(x, y, c.rescue.x, c.rescue.y)));
      if (d < C.GHOST_JAIL_KEEPOUT) { this.teleport(p, p.x, p.y); return; }
    }
    const moved = dist(x, y, p.x, p.y);
    if (moved > 0.02) p.movedAt = t;
    p.st.dist += moved;
    p.x = x; p.y = y; p.lastPosAt = t;
    if (p.role === 'ghost') this.checkPhase(p);
  }

  checkPhase(p) {
    const inside = this.M.inWallish(p.x, p.y, this.col);
    if (inside && !p.phase.inside) {
      const t = now();
      p.phase.level = (t - p.phase.last < C.PHASE_WINDOW_S * 1000) ? Math.min(C.PHASE_MAX_LEVEL, p.phase.level + 1) : 1;
      p.phase.last = t;
      this.sound('phase', p.x, p.y, p.phase.level);
    }
    p.phase.inside = inside;
  }

  onInteract(id, m) {
    const p = this.ps.get(id);
    if (!p || this.over) return;
    if (m.phase === 'stop') {
      if (p.action && (!m.kind || p.action.kind === m.kind)) p.action = null;
      return;
    }
    const kind = String(m.kind || '');
    const iid = m.id;
    const H = p.role === 'human', G = p.role === 'ghost';
    const fail = (why) => this.evTo(id, { kind: 'actionFail', what: kind, why });

    if (kind === 'unhide') {
      if (p.hidden === null) return;
      const back = p.hidePrev || { x: p.x, y: p.y + 2 };
      p.hidden = null; p.hidePrev = null;
      this.teleport(p, back.x, back.y);
      return;
    }
    if (p.hidden !== null || p.away) return;
    if (H && p.jailed && kind !== 'signal') return;
    if (G && tigerWalking(this)) return fail('tiger');

    if (kind === 'hide') {
      if (!H) return;
      const s = this.M.HIDING_SPOTS[iid | 0];
      if (!s || dist(p.x, p.y, s.x, s.y) > C.HIDE_RADIUS + 0.6) return fail('far');
      for (const q of this.ps.values()) if (q.hidden === s.id) return fail('taken');
      p.action = null;
      p.hidden = s.id; p.hidePrev = { x: p.x, y: p.y };
      p.x = s.x; p.y = s.y;
      this.sound(s.kind === 'maru' || s.kind === 'jar' ? 'door' : 'rustle', s.x, s.y, 0.5);
      this.evTo(id, { kind: 'hidden', spot: s.id });
      return;
    }
    if (kind === 'signal') {
      if (!H || !p.jailed) return;
      if (now() < p.signalReadyAt) return fail('cooldown');
      p.signalReadyAt = now() + C.SIGNAL_COOLDOWN_S * 1000;
      const cv = this.M.nearestCave(p.x, p.y);
      this.ev({ kind: 'signal', x: cv.x, y: cv.y, cave: cv.id, by: p.id }, this.toHumans);
      this.sound('bell', cv.rescue.x, cv.rescue.y, 0.8);
      return;
    }
    if (kind === 'clue') {
      if (!H || dist(p.x, p.y, this.M.CLUE.x, this.M.CLUE.y) > C.CLUE_RADIUS + 0.6) return;
      if (!this.clueRead) { this.clueRead = true; this.ev({ kind: 'clue', by: p.id }, this.toHumans); }
      else this.evTo(id, { kind: 'clue', by: p.id, again: true });
      return;
    }

    // 길게 누르기 동작
    const holds = {
      pickup: H, place: H, rescue: H, ritual: H, geumjul: H, stones: H,
      search: G,
    };
    if (!holds[kind]) return;
    if (!this.validAction(p, kind, iid)) return fail('invalid');
    p.action = { kind, id: iid, start: now(), t: 0 };
  }

  holdTime(kind) {
    return {
      pickup: C.PICKUP_HOLD_S, place: C.PLACE_HOLD_S, rescue: C.RESCUE_HOLD_S,
      ritual: Infinity, geumjul: C.GEUMJUL_HOLD_S, search: C.SEARCH_HOLD_S, stones: C.STONE_PILE_HOLD_S,
    }[kind];
  }

  // 동작을 계속할 수 있는지(범위, 상태)
  validAction(p, kind, iid) {
    const slack = 0.6;
    switch (kind) {
      case 'pickup': {
        if ((iid | 0) >= 100) {
          const w = this.sab.wisps[(iid | 0) - 100];
          return !!w && !w.gone && now() < w.until && dist(p.x, p.y, w.x, w.y) <= C.PICKUP_RADIUS + slack;
        }
        const t = this.tools[iid | 0];
        return t && t.state === 'ground' && dist(p.x, p.y, t.x, t.y) <= C.PICKUP_RADIUS + slack;
      }
      case 'place':
        return p.carry.length > 0 && dist(p.x, p.y, this.M.SHRINE.x, this.M.SHRINE.y) <= C.PLACE_RADIUS + slack;
      case 'ritual':
        return this.ritualOpen && dist(p.x, p.y, this.M.SHRINE.x, this.M.SHRINE.y) <= C.RITUAL_RADIUS + slack;
      case 'rescue': {
        // 서 있는 굴 입구에 그 굴에 갇힌 사람이 있어야 한다
        const cv = this.M.CAVES.find(c => dist(p.x, p.y, c.rescue.x, c.rescue.y) <= c.rescue.r + slack);
        return !!cv && this.humans().some(q => q.jailed && !q.away && this.M.nearestCave(q.x, q.y) === cv);
      }
      case 'geumjul': {
        const g = this.M.GEUMJUL[iid | 0];
        return !!this.sab.geumjul && !!g && dist(p.x, p.y, g.x, g.y) <= C.GEUMJUL_RADIUS + slack;
      }
      case 'search': {
        const s = this.M.HIDING_SPOTS[iid | 0];
        return s && dist(p.x, p.y, s.x, s.y) <= C.SEARCH_RADIUS + slack;
      }
      case 'stones': {
        const q = (this.M.STONE_PILES || [])[iid | 0];
        return !!q && p.stones < stoneMax(p) && now() >= (this.piles[iid | 0] || 0) && dist(p.x, p.y, q.x, q.y) <= C.STONE_PILE_RADIUS + slack;
      }
    }
    return false;
  }

  completeAction(p) {
    const a = p.action;
    p.action = null;
    switch (a.kind) {
      case 'pickup': {
        if ((a.id | 0) >= 100) { this.burstWisp(p, (a.id | 0) - 100); break; }
        const t = this.tools[a.id | 0];
        t.state = 'carried'; t.by = p.id; t.everPicked = true;
        p.carry.push(t.i);
        this.sound('pickup', t.x, t.y, 1);
        this.ev({ kind: 'pickup', tool: t.i, by: p.id });
        break;
      }
      case 'place': {
        for (const ti of p.carry) {
          const t = this.tools[ti];
          t.state = 'placed'; t.by = null;
          t.x = this.M.SHRINE.x; t.y = this.M.SHRINE.y;
          this.stats.placed++; p.st.placed++;
          this.ev({ kind: 'placed', tool: ti, by: p.id });
        }
        p.carry = [];
        this.sound('place', this.M.SHRINE.x, this.M.SHRINE.y, 0.8);
        if (!this.ritualOpen && this.tools.every(t => t.state === 'placed')) {
          this.ritualOpen = true;
          this.ev({ kind: 'ritualOpen' });
        }
        break;
      }
      case 'rescue': {
        // 구하는 사람이 서 있는 굴에서, 먼저 갇힌 사람부터 한 명
        const cv = this.M.CAVES.reduce((b, c) => (dist(p.x, p.y, c.rescue.x, c.rescue.y) < dist(p.x, p.y, b.rescue.x, b.rescue.y) ? c : b));
        const jailed = this.humans().filter(q => q.jailed && !q.away && this.M.nearestCave(q.x, q.y) === cv).sort((a, b) => a.jailedAt - b.jailedAt);
        const q = jailed[0];
        if (q) {
          q.jailed = false; q.quiz = null;
          const ang = this.rnd() * Math.PI - Math.PI / 2;
          this.teleport(q, cv.exit.x + Math.sin(ang) * 1.5, cv.exit.y + Math.abs(Math.cos(ang)) * 0.8);
          this.stats.rescues++; p.st.rescues++;
          this.ev({ kind: 'rescued', id: q.id, by: p.id });
          this.sound('bell', cv.rescue.x, cv.rescue.y, 0.6);
        }
        break;
      }
      case 'stones': {
        const i = a.id | 0, q = this.M.STONE_PILES[i];
        const got = stoneMax(p) - p.stones;
        p.stones = stoneMax(p);
        this.piles[i] = now() + C.STONE_PILE_REGROW_S * 1000;
        this.sound('stoneLand', q.x, q.y, 0.5);
        this.ev({ kind: 'pileTaken', pile: i, by: p.id, dur: C.STONE_PILE_REGROW_S });
        if (!p.bot) this.evTo(p.id, { kind: 'stonesGot', n: got, left: p.stones });
        break;
      }
      case 'search': {
        const s = this.M.HIDING_SPOTS[a.id | 0];
        this.sound('rustle', s.x, s.y, 0.9);
        const victim = [...this.ps.values()].find(q => q.hidden === s.id);
        if (victim) this.catchHuman(victim, p);
        else this.evTo(p.id, { kind: 'searchEmpty', spot: s.id });
        break;
      }
    }
    if (!p.bot) this.evTo(p.id, { kind: 'actionDone', what: a.kind });
  }

  // 도깨비불(가짜 도구)을 주우려 함: 터지면서 그 사람이 한동안 창귀에게 드러난다
  burstWisp(p, i) {
    const w = this.sab.wisps[i];
    if (!w || w.gone) return;
    w.gone = true;
    p.markUntil = now() + C.WISP_REVEAL_S * 1000;
    this.ev({ kind: 'wispBurst', id: p.id, x: r2(w.x), y: r2(w.y), dur: C.WISP_REVEAL_S });
    this.sound('wispBurst', w.x, w.y, 1);
    this.lastNoise = { x: w.x, y: w.y, at: now(), kind: 'wisp' };
  }

  sabActive(key) {
    const t = now();
    if (key === 'geumjul') return !!this.sab.geumjul;
    if (key === 'fog') return t < this.sab.fogUntil;
    if (key === 'wisp') return this.sab.wisps.some(w => !w.gone && t < w.until);
    return false;
  }

  // 도깨비불 자리: 이번 판에 안 쓰인 도구 후보지 중 진짜 도구와 떨어진 곳
  wispSpots() {
    const cands = [];
    this.M.TOOLS.forEach((tool, i) => tool.spots.forEach((sp, k) => { if (k !== this.tools[i].spot) cands.push(sp); }));
    const far = cands.filter(([x, y]) => this.tools.every(tl => tl.state !== 'ground' || dist(x, y, tl.x, tl.y) > 12));
    return shuffle(far.length >= C.WISP_COUNT ? far : cands, this.rnd).slice(0, C.WISP_COUNT);
  }

  startSabotage(p, key) {
    const t = now();
    if (key === 'geumjul') {
      this.sab.geumjul = { until: t + C.GEUMJUL_S * 1000, prog: 0 };
      this.sound('ropeSnap', this.M.GEUMJUL[0].x, this.M.GEUMJUL[0].y, 1);
      this.sound('ropeSnap', this.M.GEUMJUL[1].x, this.M.GEUMJUL[1].y, 1);
    } else if (key === 'fog') {
      this.sab.fogUntil = t + C.FOG_S * 1000;
      this.ev({ kind: 'sound', name: 'fogRoll', gain: 0.8 });
    } else if (key === 'wisp') {
      this.sab.wisps = this.wispSpots().map(([x, y]) => ({ x, y, until: t + C.WISP_S * 1000, gone: false }));
    }
    this.ev({ kind: 'sabotage', sab: key, by: p.id, dur: key === 'geumjul' ? C.GEUMJUL_S : key === 'fog' ? C.FOG_S : C.WISP_S });
  }

  // 금줄을 못 다시 걸었다: 호식총의 도구 하나가 제자리로 흩어지고(의식도 다시), 모두 드러난다
  failGeumjul() {
    this.sab.geumjul = null;
    const placed = this.tools.filter(tl => tl.state === 'placed');
    let tool = null;
    if (placed.length) {
      const tl = placed[Math.floor(this.rnd() * placed.length)];
      tl.state = 'ground'; tl.by = null; tl.everPicked = true;
      [tl.x, tl.y] = this.M.TOOLS[tl.i].spots[tl.spot];
      this.stats.placed = Math.max(0, this.stats.placed - 1);
      this.ritualOpen = false; resetSpell(this);
      for (const h of this.humans()) if (h.action && h.action.kind === 'ritual') h.action = null;
      tool = tl.i;
    }
    this.revealUntil = Math.max(this.revealUntil, now() + C.GEUMJUL_FAIL_REVEAL_S * 1000);
    this.ev({ kind: 'sabFailed', sab: 'geumjul', tool, dur: C.GEUMJUL_FAIL_REVEAL_S });
    this.ev({ kind: 'sound', name: 'roar', gain: 0.8 });
  }

  updateSabotage(dt, t) {
    const g = this.sab.geumjul;
    if (g) {
      const alive = this.aliveHumans().filter(h => h.hidden === null);
      const held = this.M.GEUMJUL.map(sp => alive.some(h => h.action && h.action.kind === 'geumjul' && (h.action.id | 0) === sp.id));
      const ok = alive.length >= 2 ? held.every(Boolean) : held.some(Boolean);
      if (ok) g.prog += dt; else g.prog = Math.max(0, g.prog - dt * 0.5);
      if (g.prog >= C.GEUMJUL_HOLD_S) {
        this.sab.geumjul = null;
        for (const h of this.humans()) if (h.action && h.action.kind === 'geumjul') { h.action = null; if (!h.bot) this.evTo(h.id, { kind: 'actionDone', what: 'geumjul' }); }
        this.ev({ kind: 'sabResolved', sab: 'geumjul' });
        this.sound('bell', this.M.GEUMJUL[0].x, this.M.GEUMJUL[0].y, 0.5);
      } else if (t >= g.until) this.failGeumjul();
    }
    if (this.sab.fogUntil && t >= this.sab.fogUntil) { this.sab.fogUntil = 0; this.ev({ kind: 'sabResolved', sab: 'fog' }); }
    if (this.sab.wisps.length && this.sab.wisps.every(w => w.gone || t >= w.until)) { this.sab.wisps = []; this.ev({ kind: 'sabResolved', sab: 'wisp' }); }
  }

  // 창귀가 바닥의 도구 곁에 오래 버티면 도구가 다른 후보지로 옮겨 간다
  updateToolGuard(dt) {
    const gs = this.ghosts().filter(g => !g.away);
    for (const tl of this.tools) {
      if (tl.state !== 'ground') { tl.guard = 0; tl.warned = false; continue; }
      const near = gs.filter(g => dist(g.x, g.y, tl.x, tl.y) <= C.TOOL_GUARD_RADIUS);
      if (near.length) tl.guard += dt;
      else tl.guard = Math.max(0, tl.guard - dt * C.TOOL_GUARD_DECAY_PER_S);
      if (tl.guard < C.TOOL_GUARD_WARN_S * 0.5) tl.warned = false;
      if (near.length && !tl.warned && tl.guard >= C.TOOL_GUARD_WARN_S) {
        tl.warned = true;
        const left = Math.max(1, Math.round(C.TOOL_GUARD_S - tl.guard));
        for (const g of near) if (!g.bot) this.evTo(g.id, { kind: 'guardWarn', tool: tl.i, left });
      }
      if (tl.guard >= C.TOOL_GUARD_S) this.fleeTool(tl, gs);
    }
  }

  fleeTool(tl, gs) {
    const ox = tl.x, oy = tl.y;
    const gd = ([x, y]) => (gs.length ? Math.min(...gs.map(g => dist(x, y, g.x, g.y))) : Infinity);
    const opts = this.M.TOOLS[tl.i].spots.map((sp, k) => ({ k, sp, g: gd(sp) }))
      .filter(o => dist(o.sp[0], o.sp[1], ox, oy) >= C.TOOL_GUARD_MOVE_MIN * this.M.SCALE);
    tl.guard = 0; tl.warned = false;
    if (!opts.length) return;
    const far = opts.filter(o => o.g >= C.TOOL_GUARD_MOVE_MIN * this.M.SCALE);
    const pick = far.length ? far[Math.floor(this.rnd() * far.length)] : opts.reduce((a, b) => (b.g > a.g ? b : a));
    tl.spot = pick.k;
    [tl.x, tl.y] = pick.sp;
    this.sound('whisper', ox, oy, 0.8);
    this.ev({ kind: 'toolFled', tool: tl.i, x: r2(ox), y: r2(oy) });
  }

  // 둔갑이 풀린다(사람들에게 정체가 드러남)
  unmask(p, why) {
    if (!p || !p.disguise) return;
    const as = p.disguise.as;
    p.disguise = null;
    this.ev({ kind: 'unmask', id: p.id, as, why, x: r2(p.x), y: r2(p.y) });
    if (why !== 'time') this.sound('unmask', p.x, p.y, 1);
  }

  // 산군이 지나가는 동안과 등지기의 등불 곁에서는 창귀가 느려진다
  ghostSpeedMul(p) {
    return (now() < p.slowUntil ? C.STONE_SLOW_MUL : 1) * (tigerWalking(this) ? C.TIGER_GHOST_MUL : 1) * (p.warded ? C.JOB_WARD_MUL : 1);
  }

  // 들고 있던 도구를 그 자리에 떨어뜨린다
  dropTools(h) {
    for (const ti of h.carry) {
      const t = this.tools[ti];
      t.state = 'ground'; t.by = null;
      t.x = h.x + (this.rnd() - 0.5) * 1.2; t.y = h.y + (this.rnd() - 0.5) * 1.2;
      [t.x, t.y] = this.M.resolveMove(t.x, t.y, 0.4, this.col, false);
    }
    h.carry = [];
  }

  // 말문을 열어 스스로 굴을 빠져나온다
  escapeJail(h) {
    const cv = this.M.nearestCave(h.x, h.y);
    h.jailed = false; h.quiz = null; h.st.escapes++;
    const ang = this.rnd() * Math.PI - Math.PI / 2;
    this.teleport(h, cv.exit.x + Math.sin(ang) * 1.5, cv.exit.y + Math.abs(Math.cos(ang)) * 0.8);
    this.ev({ kind: 'escaped', id: h.id });
    this.sound('bell', cv.rescue.x, cv.rescue.y, 0.6);
  }

  catchHuman(h, by, how) {
    if (h.jailed || h.role !== 'human') return;
    if (by) by.st.catches++;
    if (by && by.disguise) this.unmask(by, 'catch');
    const px = h.x, py = h.y;
    this.dropTools(h);
    h.action = null;
    h.hidden = null; h.hidePrev = null;
    h.jailed = true; h.jailedAt = now();
    startJailQuiz(this, h);
    // 갇힌 사람이 적은 굴로 나눠 넣는다(같으면 번갈아)
    const counts = this.M.CAVES.map(c => this.humans().filter(q => q !== h && q.jailed && !q.away && this.M.nearestCave(q.x, q.y) === c).length);
    const min = Math.min(...counts);
    const opts = this.M.CAVES.filter((c, i) => counts[i] === min);
    const cv = opts.length > 1 ? opts[this.stats.catches % opts.length] : opts[0];
    const a = this.rnd() * Math.PI * 2, rr = this.rnd() * 1.5;
    this.teleport(h, cv.x + Math.cos(a) * rr, cv.y + Math.sin(a) * rr);
    this.stats.catches++;
    this.ev({ kind: 'caught', id: h.id, by: by ? by.id : null, how: how || undefined, x: r2(px), y: r2(py) });
    this.sound('caught', px, py, 0.7);
  }

  // 이야기를 다 봤거나 건너뜀. 모두 준비되면 몇 초 뒤 시작
  onReady(id) {
    const p = this.ps.get(id);
    if (!p || !this.inIntro) return;
    p.ready = true;
    this.checkAllReady();
  }
  // 접속한 사람이 모두 준비됐으면 곧 시작. 준비 안 한 사람이 나가도(끊겨도) 다시 확인한다
  // (예전에는 마지막으로 남은 '준비 안 함'이 나가면 이야기 시간 150초를 다 기다렸다)
  checkAllReady() {
    if (!this.inIntro) return;
    const humansIn = [...this.ps.values()].filter(q => !q.bot && !q.away && this.io.connected(q.id));
    if (!humansIn.length || !humansIn.some(q => q.ready)) return;
    if (humansIn.some(q => !q.ready)) return;
    const t = now() + C.INTRO_READY_COUNTDOWN_S * 1000;
    if (t < this.introUntil) { this.introUntil = t; this.startedAt = t; }
  }

  onWord(id, m) { const p = this.ps.get(id); if (p && !this.over && p.role === 'human') onWord(this, p, m); }

  onAbility(id, m) {
    const p = this.ps.get(id);
    if (p && !this.over && p.role === 'human' && m.kind === 'job') return useJob(this, p);
    if (!p || this.over || p.role !== 'ghost') return;
    this.useAbility(p, String(m.kind || ''), +m.x, +m.y);
  }

  useAbility(p, kind, tx, ty) {
    const t = now();
    const fail = (why) => { if (!p.bot) this.evTo(p.id, { kind: 'abilityFail', what: kind, why }); return false; };
    if (kind.startsWith('sab')) {
      const key = kind.slice(3).toLowerCase();
      if (!C.SABOTAGES.includes(key)) return fail('none');
      if (this.ghostsAsleep) return fail('asleep');
      if (t < this.sab.readyAt) return fail('cooldown');
      if (this.sab.used[key] >= C.SAB_USES[key]) return fail('used');
      if (C.SABOTAGES.some(k => this.sabActive(k))) return fail('active');
      this.sab.used[key]++;
      const cd = process.env.GMG_SAB_CD_S !== undefined ? Number(process.env.GMG_SAB_CD_S) : C.SABOTAGE_TEAM_COOLDOWN_S;
      this.sab.readyAt = t + cd * 1000;
      this.startSabotage(p, key);
      return true;
    }
    const ab = p.ability;
    if (this.ghostsAsleep) return fail('asleep');
    if (!ab || ab.kind !== kind) return fail('none');
    if (t < ab.readyAt) return fail('cooldown');
    if (ab.uses <= 0) return fail('used');
    if (kind === 'lure') {
      // 둔갑: 살아 있는 동료 하나의 모습과 이름을 빌린다(숨지 않은 사람 우선)
      const alive = this.aliveHumans().filter(h => h.hidden === null);
      const pool = alive.length ? alive : this.humans().filter(h => !h.away);
      if (!pool.length) return fail('none');
      const as = pool[Math.floor(this.rnd() * pool.length)];
      p.disguise = { as: as.id, until: t + C.DISGUISE_S * 1000 };
      this.ev({ kind: 'disguise', id: p.id, as: as.id, dur: C.DISGUISE_S }, this.toGhosts);
      ab.readyAt = t + C.LURE_COOLDOWN_S * 1000;
    } else if (kind === 'trap') {
      const cands = this.tools.filter(tl => tl.state === 'ground' && !tl.everPicked);
      if (!cands.length) return fail('noTool');
      const tl = cands[Math.floor(this.rnd() * cands.length)];
      const others = this.M.TOOLS[tl.i].spots.map((_, i) => i).filter(i => i !== tl.spot);
      tl.spot = others[Math.floor(this.rnd() * others.length)];
      [tl.x, tl.y] = this.M.TOOLS[tl.i].spots[tl.spot];
      ab.readyAt = t + C.TRAP_COOLDOWN_S * 1000;
      ab.uses--;
      this.ev({ kind: 'trapDone', tool: tl.i }, this.toGhosts);
    } else if (kind === 'roar') {
      ab.readyAt = t + C.ROAR_COOLDOWN_S * 1000;
      ab.uses--;
      this.revealUntil = t + C.ROAR_REVEAL_S * 1000;
      this.ev({ kind: 'sound', name: 'roar', gain: 1 });
      this.ev({ kind: 'reveal', dur: C.ROAR_REVEAL_S }, this.toGhosts);
    } else return fail('none');
    if (!p.bot) this.evTo(p.id, { kind: 'abilityUsed', what: kind });
    return true;
  }

  // 낚아채기: 창귀가 앞으로 팔을 뻗는다. 손 닿는 거리·부채꼴 안에 사람이 있으면 잡고, 없으면 헛손질(잠깐 못 뻗음)
  onGrab(id, m = {}) {
    const p = this.ps.get(id);
    if (!p || p.role !== 'ghost') return;
    const yaw = Number.isFinite(+m.yaw) ? +m.yaw : p.yaw;
    this.grab(p, yaw);
  }
  grab(p, yaw = p.yaw, reach = C.GRAB_REACH + C.GRAB_LAG_SLACK) {
    const t = now();
    if (this.over || this.inIntro || p.role !== 'ghost' || this.ghostsAsleep || tigerWalking(this)) return null;
    if (t < p.stunUntil || t < p.grabReadyAt) return null;
    const fx = -Math.sin(yaw), fy = -Math.cos(yaw);
    const cosMax = Math.cos(C.GRAB_CONE_DEG * Math.PI / 180);
    let best = null, bd = Infinity;
    for (const h of this.humans()) {
      if (h.jailed || h.hidden !== null || h.away) continue;
      const dx = h.x - p.x, dy = h.y - p.y, d = Math.hypot(dx, dy);
      if (d > reach) continue;
      if (d > C.GRAB_NEAR_ANY && (dx * fx + dy * fy) / d < cosMax) continue;
      if (Math.abs((h.z || 0) - (p.z || 0)) > 1.6) continue;
      if (this.M.grabBlocked(p.x, p.y, h.x, h.y, this.col)) continue;
      if (d < bd) { bd = d; best = h; }
    }
    const hit = !!best;
    this.unmask(p, 'grab');
    p.grabReadyAt = t + (hit ? C.GRAB_CD_S : C.GRAB_MISS_CD_S) * 1000;
    this.ev({ kind: 'grab', by: p.id, x: r2(p.x), y: r2(p.y), yaw: r2(yaw), hit: hit ? best.id : null });
    if (hit) this.catchHuman(best, p);
    return hit ? best : false;
  }

  // 돌 던지기: 화면에서 보여 준 예상 궤도 그대로 포물선으로 날아간다(this.M.stoneArc를 서버와 화면이 같이 쓴다)
  onThrow(id, m = {}) {
    const p = this.ps.get(id);
    const t = now();
    if (!p || this.over || this.inIntro || p.role !== 'human' || p.jailed || p.away || p.hidden !== null) return;
    if (p.stones <= 0 || t < p.stoneReadyAt) { this.evTo(p.id, { kind: 'stoneFail', why: p.stones <= 0 ? 'none' : 'cooldown' }); return; }
    p.stones--; p.stoneReadyAt = t + stoneCooldown(p) * 1000;
    // 화면이 보낸 위치가 서버 위치와 가까우면 그대로 쓴다(예상 궤도와 맞추려고)
    let x = +m.x, y = +m.y;
    if (!Number.isFinite(x) || !Number.isFinite(y) || dist(x, y, p.x, p.y) > 2) { x = p.x; y = p.y; }
    const yaw = Number.isFinite(+m.yaw) ? +m.yaw : p.yaw;
    const pitch = Number.isFinite(+m.pitch) ? Math.max(-1.45, Math.min(1.45, +m.pitch)) : p.pitch;
    const eye0 = (p.crouch ? C.EYE_HEIGHT_CROUCH : C.EYE_HEIGHT) + (p.z || 0);
    const eye = Number.isFinite(+m.eye) ? Math.max(C.EYE_HEIGHT_CROUCH, Math.min(C.EYE_HEIGHT + 1.6, +m.eye)) : eye0;
    const L = this.M.stoneLaunch(x, y, eye, yaw, pitch);
    const arc = this.M.stoneArc(L, this.col);
    const sid = ++this.stoneSeq;
    this.flying.push({ sid, by: p.id, arc, t0: t, i: 1, heavy: p.heavy });
    p.heavy = false;
    this.ev({ kind: 'stone', sid, by: p.id, L });
    this.sound('stoneThrow', x, y, 0.6);
    this.evTo(p.id, { kind: 'stoneOk', left: p.stones });
  }

  // 날아가는 돌: 지나간 점마다 창귀에 맞았는지 본다
  updateStones(t) {
    for (let k = this.flying.length - 1; k >= 0; k--) {
      const f = this.flying[k];
      const el = (t - f.t0) / 1000;
      const pts = f.arc.pts;
      let hit = null;
      while (f.i < pts.length && pts[f.i][3] <= el && !hit) {
        const [x, y, h] = pts[f.i];
        for (const g of this.ghosts()) {
          if (g.away) continue;
          if (dist(x, y, g.x, g.y) <= this.M.STONE.ghostR && h <= this.M.STONE.ghostH + (g.z || 0)) { hit = { g, x, y, h }; break; }
        }
        if (!hit && stoneOnTiger(this, x, y, h, f.by)) hit = { tiger: true, x, y, h };
        f.i++;
      }
      if (hit && hit.tiger) {
        const q = this.ps.get(f.by); if (q) q.st.hits++;
        this.ev({ kind: 'stoneHit', sid: f.sid, by: f.by, tiger: 1, x: r2(hit.x), y: r2(hit.y), h: r2(hit.h) });
        this.sound('stoneHit', hit.x, hit.y, 1);
        this.flying.splice(k, 1);
      } else if (hit && C.STONE_IMMUNE_WHILE_SLOW && t < hit.g.slowUntil) {
        // 이미 맞아 느려진 창귀: 튕겨 나갈 뿐 아무 효과 없다
        this.ev({ kind: 'stoneHit', sid: f.sid, by: f.by, gid: hit.g.id, x: r2(hit.x), y: r2(hit.y), h: r2(hit.h), immune: 1 });
        this.sound('stoneLand', hit.x, hit.y, 0.8);
        this.lastNoise = { x: hit.x, y: hit.y, at: t, kind: 'stone' };
        this.flying.splice(k, 1);
      } else if (hit) {
        const g = hit.g;
        const mul = f.heavy ? C.JOB_POSU_HEAVY : 1;
        g.hitAt = t; g.stunUntil = t + C.STONE_STUN_S * mul * 1000; g.slowUntil = t + (C.STONE_STUN_S + C.STONE_SLOW_S) * mul * 1000;
        const thrower = this.ps.get(f.by); if (thrower) thrower.st.hits++;
        if (g.action) { if (!g.bot) this.evTo(g.id, { kind: 'actionFail', what: g.action.kind, why: 'hit' }); g.action = null; }
        this.ev({ kind: 'stoneHit', sid: f.sid, by: f.by, gid: g.id, x: r2(hit.x), y: r2(hit.y), h: r2(hit.h) });
        this.unmask(g, 'stone');
        this.sound('stoneHit', hit.x, hit.y, 1);
        this.lastNoise = { x: hit.x, y: hit.y, at: t, kind: 'stone' };
        this.flying.splice(k, 1);
      } else if (f.i >= pts.length) {
        const e = f.arc.end;
        this.sound('stoneLand', e.x, e.y, 1);
        this.lastNoise = { x: e.x, y: e.y, at: t, kind: 'stone' };
        this.flying.splice(k, 1);
      }
    }
  }

  onPing(id, m) {
    const p = this.ps.get(id);
    if (!p || this.over || p.role !== 'human' || p.away) return;
    if (now() < p.pingReadyAt) return;
    const kind = C.PING_KINDS.includes(m.kind) ? m.kind : 'here';
    let x = +m.x, y = +m.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) { x = p.x; y = p.y; }
    if (dist(x, y, p.x, p.y) > 40) { x = p.x; y = p.y; }
    p.pingReadyAt = now() + C.PING_COOLDOWN_S * 1000;
    this.ev({ kind: 'ping', ping: kind, x: r2(x), y: r2(y), by: p.id }, this.toHumans);
  }

  // 접속이 끊긴 지 오래되었거나 나감
  markGone(id) {
    const p = this.ps.get(id);
    if (!p) return;
    if (p.role === 'ghost') {
      p.bot = { target: null, nextAbility: now() + 3000, searchUntil: 0, wander: null, searched: new Map() };
      p.action = null;
    } else {
      p.away = true;
      p.action = null;
    }
  }
  markBack(id) {
    const p = this.ps.get(id);
    if (!p) return;
    p.away = false;
    if (p.role === 'ghost' && p.bot && !String(p.id).startsWith('bot')) { p.bot = null; p.action = null; }
  }

  // ------------------------------------------------------------ 틱
  tick(dt) {
    if (this.over) return;
    if (this.inIntro) { this.checkAllReady(); return; }
    const t0 = process.hrtime.bigint();
    const t = now();

    const asleep = this.ghostsAsleep;
    if (this.wasAsleep && !asleep) this.ev({ kind: 'ghostsWake' });
    this.wasAsleep = asleep;
    // 봇
    this.tickNo = (this.tickNo || 0) + 1;
    if (!asleep) for (const p of this.ps.values()) if (p.bot) updateBot(this, p, dt);
    if (this.flying.length) this.updateStones(t);

    updateTiger(this, dt);
    updateWards(this);
    for (const h of this.humans()) {
      if (h.jailed) updateJailQuiz(this, h);
      else if (!h.away) h.st.free += dt;
    }

    // 잡기(창귀 1.6m)
    for (const g of asleep || tigerWalking(this) ? [] : this.ghosts()) {
      if (t < g.stunUntil) continue; // 돌에 맞아 휘청이는 동안은 못 잡는다
      for (const h of this.humans()) {
        if (h.jailed || h.hidden !== null || h.away) continue;
        if (dist(g.x, g.y, h.x, h.y) <= C.CATCH_DIST) this.catchHuman(h, g);
      }
    }

    // 길게 누르기 동작
    for (const p of this.ps.values()) {
      if (!p.action) continue;
      if (p.hidden !== null || (p.jailed && p.action.kind !== 'signal') || !this.validAction(p, p.action.kind, p.action.id)) {
        if (!p.bot) this.evTo(p.id, { kind: 'actionFail', what: p.action.kind, why: 'moved' });
        p.action = null; continue;
      }
      if (p.action.kind === 'ritual' || p.action.kind === 'geumjul') continue;
      p.action.t += dt;
      if (p.action.t >= this.holdTime(p.action.kind) * holdFactor(p, p.action.kind)) this.completeAction(p);
    }

    // 의식
    if (this.ritualOpen) {
      if (updateSpell(this)) return this.finish('human', 'ritual');
    }

    // 사보타지
    this.updateSabotage(dt, t);
    // 둔갑 시간 끝
    for (const g of this.ghosts()) if (g.disguise && (t >= g.disguise.until || this.ps.get(g.disguise.as)?.away)) this.unmask(g, 'time');

    // 물건 지키기 막기
    if (!asleep && C.TOOL_GUARD_S > 0) this.updateToolGuard(dt);

    // 14번: 갇힌 사람이 창귀가 되는 규칙(기본 꺼짐)
    if (C.JAILED_TURN_GHOST_S > 0) {
      for (const h of this.humans()) {
        if (h.jailed && t - h.jailedAt > C.JAILED_TURN_GHOST_S * 1000) {
          h.role = 'ghost'; h.jailed = false; h.ability = null;
          const st = this.M.ghostStart(0);
          this.teleport(h, st[0], st[1]);
          this.ev({ kind: 'roleChange', id: h.id, role: 'ghost' });
        }
      }
    }

    // 마지막 종소리
    const rem = this.remaining;
    if (rem <= C.FINAL_BELL_S && t >= this.nextBellAt) {
      this.ev({ kind: 'sound', name: 'finalBell', gain: 1 });
      this.nextBellAt = t + C.FINAL_BELL_EVERY_S * 1000;
    }

    // 승패
    if (this.humans().length > 0 && this.aliveHumans().length === 0) {
      // 남은 사람이 모두 갇혔으면 창귀 승리(나간 사람만 남은 경우도 포함)
      const anyJailed = this.humans().some(h => h.jailed);
      // 몇 명 안 되는 판에서는 모두 갇혀도 한 번은 말문을 열고 나올 시간을 준다(혼자 하는 판이 한 번에 끝나지 않게)
      if (anyJailed && this.humans().filter(h => !h.away).length <= C.LAST_CHANCE_HUMANS && !(this.lastChance && t >= this.lastChance)) {
        if (!this.lastChance) { this.lastChance = t + C.LAST_CHANCE_S * 1000; this.ev({ kind: 'lastChance', dur: C.LAST_CHANCE_S }); }
        this.lastChanceOn = true;
        if (rem > 0) return;
      }
      return this.finish('ghost', anyJailed ? 'allCaught' : 'allGone');
    }
    if (this.lastChanceOn) { this.lastChanceOn = false; this.lastChance = 1; } // 나왔으면 다음에는 바로 끝난다
    if (rem <= 0) return this.finish('ghost', 'dawn');

    this.tickMs = Number(process.hrtime.bigint() - t0) / 1e6;
  }

  sabSnap(t) {
    const g = this.sab.geumjul;
    const out = {};
    if (g) {
      const held = this.M.GEUMJUL.map(sp => this.aliveHumans().some(h => h.action && h.action.kind === 'geumjul' && (h.action.id | 0) === sp.id) ? 1 : 0);
      out.gj = [Math.max(0, Math.round((g.until - t) / 100) / 10), Math.round((g.prog / C.GEUMJUL_HOLD_S) * 100) / 100, held[0], held[1]];
    }
    if (t < this.sab.fogUntil) out.fog = Math.round((this.sab.fogUntil - t) / 100) / 10;
    const ws = this.sab.wisps.filter(w => !w.gone && t < w.until);
    if (ws.length) out.wisp = this.sab.wisps.map((w, i) => [r2(w.x), r2(w.y), !w.gone && t < w.until ? 1 : 0, i]).filter(w => w[2]);
    return out;
  }

  finish(winner, reason) {
    if (this.over) return;
    this.over = true;
    this.stats.endedAt = now();
    const humans = this.humans();
    this.endInfo = {
      winner, reason,
      stats: {
        placed: this.tools.filter(t => t.state === 'placed').length,
        catches: this.stats.catches, rescues: this.stats.rescues,
        seconds: Math.round(this.elapsed),
        survivors: humans.filter(h => !h.jailed && !h.away).length, humans: humans.length,
      },
      awards: pickAwards(this),
    };
    this.io.broadcast({ t: 'end', ...this.endInfo });
    if (this.room && this.room.onMatchEnd) this.room.onMatchEnd(winner, reason);
  }

  // ------------------------------------------------------------ 스냅샷
  snapshotFor(id) {
    const me = this.ps.get(id);
    const viewerGhost = me && me.role === 'ghost';
    const t = now();
    const players = [];
    for (const p of this.ps.values()) {
      const e = { id: p.id, r: p.role === 'ghost' ? 1 : 0, yaw: r2(p.yaw), pi: r2(p.pitch), run: p.run ? 1 : 0 };
      const concealed = p.role === 'human' && p.hidden !== null && viewerGhost;
      if (p.hidden !== null) e.h = 1;
      if (p.jailed) e.j = 1;
      if (p.away) e.a = 1;
      if (p.carry.length) e.c = p.carry.slice();
      if (p.z > 0.02) e.z = r2(p.z);
      if (p.crouch || (p.action && p.action.kind === 'ritual')) e.cr = 1; // 의식 자리에 앉은 사람도 낮게
      if (p.role === 'ghost' && t < p.slowUntil) e.hit = t < p.stunUntil ? 2 : 1;
      if (!concealed || p.id === id) { e.x = r2(p.x); e.y = r2(p.y); }
      // 둔갑한 창귀: 사람에게는 창귀 자리를 비우고, 'dg_' 아이디로 등불 든 동료(빌린 이름)를 따로 보낸다
      if (p.disguise && !viewerGhost && p.id !== id) {
        delete e.x; delete e.y;
        players.push(e);
        players.push({ id: 'dg_' + p.id, r: 0, as: p.disguise.as, yaw: r2(p.yaw), pi: 0, run: p.run ? 1 : 0, x: r2(p.x), y: r2(p.y) });
        continue;
      }
      if (p.disguise) e.dg = 1;
      players.push(e);
    }
    const s = {
      t: 'snap',
      st: t,
      rem: Math.round(this.remaining * 10) / 10,
      el: Math.round(this.elapsed * 10) / 10,
      players,
      tools: this.tools.map(tl => {
        // 함정 풀기로 옮겨진 도구는 따로 알리지 않는다(빛은 6m 안에서만 보이므로 멀리서는 모른다)
        return { s: tl.state === 'ground' ? 0 : tl.state === 'carried' ? 1 : 2, x: r2(tl.x), y: r2(tl.y), by: tl.by };
      }),
      lamps: this.lamps.map(v => (v ? 1 : 0)),
      // 비어 있는 돌무더기 [번호, 다시 쌓이기까지 남은 초]
      pe: this.piles.map((u, i) => [i, u]).filter(([, u]) => u > t).map(([i, u]) => [i, Math.round((u - t) / 100) / 10]),
      ritual: this.ritualOpen ? Math.round((this.spell.done / spellTotal(this)) * 100) / 100 : -1,
      // 산군 [x, y, 방향, 달려드는 중]. tw: 내려오기까지 남은 초
      tg: tigerWalking(this) ? this.tiger.list.map(q => [r2(q.x), r2(q.y), r2(q.yaw), q.target ? 1 : 0]) : undefined,
      tw: this.tiger.stage === 'warn' ? Math.max(0, Math.round((this.tiger.warnUntil - t) / 100) / 10) : undefined,
      wards: this.wards.length ? this.wards.map(w => [w.x, w.y, Math.round((w.until - t) / 100) / 10]) : undefined,
      need: this.ritualNeed(),
      // 사보타지 상태. gj: 금줄 [남은 초, 진행 0~1, 당산나무 붙잡음, 장승 붙잡음], fog: 안개 남은 초, wisp: 도깨비불 [[x,y,남음]]
      sab: this.sabSnap(t),
      tick: Math.round(this.tickMs * 100) / 100,
      intro: this.inIntro ? Math.round((this.introUntil - t) / 100) / 10 : 0,
      wake: Math.max(0, Math.round((this.startedAt + this.ghostDelayS * 1000 - t) / 100) / 10),
      ready: this.inIntro ? [[...this.ps.values()].filter(q => !q.bot && q.ready).length, [...this.ps.values()].filter(q => !q.bot && !q.away).length] : undefined,
    };
    if (me) {
      const m = { tp: me.tp };
      if (me.action) {
        const hold = this.holdTime(me.action.kind) * holdFactor(me, me.action.kind);
        if (me.action.kind !== 'ritual') m.act = { k: me.action.kind, p: me.action.kind === 'geumjul' ? (this.sab.geumjul ? this.sab.geumjul.prog / C.GEUMJUL_HOLD_S : 1) : me.action.t / hold };
      }
      if (me.hidden !== null) m.hid = me.hidden;
      if (me.role === 'ghost') {
        if (me.ability) m.ab = { k: me.ability.kind, cd: Math.max(0, (me.ability.readyAt - t) / 1000), u: me.ability.uses === Infinity ? -1 : me.ability.uses };
        m.sab = { cd: Math.max(0, (this.sab.readyAt - t) / 1000) };
        m.grab = Math.max(0, Math.round((me.grabReadyAt - t) / 100) / 10);
        if (me.disguise) m.dg = Math.max(0, Math.round((me.disguise.until - t) / 100) / 10);
        for (const k of C.SABOTAGES) m.sab[k] = C.SAB_USES[k] - this.sab.used[k];
        m.left = this.aliveHumans().length;
        if (t < me.slowUntil) { m.slow = Math.round((me.slowUntil - t) / 100) / 10; m.stun = Math.max(0, Math.round((me.stunUntil - t) / 100) / 10); }
        // 드러난 사람: 포효·금줄 실패(모두), 도깨비불에 걸린 사람, 안개 속 웅크리지 않은 사람의 등불
        const fog = t < this.sab.fogUntil;
        // 숨은 사람은 어떤 경우에도 드러나지 않는다(예전에는 포효·금줄 실패·도깨비불 표시로 숨은 자리가 새어 나갔다)
        const tw = tigerWalking(this);
        m.mul = this.ghostSpeedMul(me);
        const rv = this.aliveHumans().filter(h => h.hidden === null && ((tw && t - h.movedAt < 300 && !h.crouch && dist(h.x, h.y, me.x, me.y) < C.FOG_DOT_GHOST) || t < this.revealUntil || t < h.markUntil ||
          (fog && !h.crouch && dist(h.x, h.y, me.x, me.y) < C.FOG_DOT_GHOST)));
        if (rv.length) m.reveal = rv.map(h => [r2(h.x), r2(h.y)]);
      } else {
        m.job = Math.max(0, Math.round((me.jobReadyAt - t) / 100) / 10);
        if (me.heavy) m.heavy = 1;
        if (t < me.freshUntil) m.fresh = 1;
        const sv = spellView(this, me), jv = jailView(me), gv = seenGhosts(this);
        if (sv) m.spell = sv;
        if (jv) m.jail = jv;
        if (gv.length) m.gv = gv;
        m.sig = Math.max(0, (me.signalReadyAt - t) / 1000);
        m.st = Math.round(me.stamina * 100) / 100;
        m.stones = me.stones; m.stoneCd = Math.max(0, Math.round((me.stoneReadyAt - t) / 100) / 10);
      }
      s.me = m;
    }
    return s;
  }
}
