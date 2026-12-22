// 그믐골 v2 규칙 상수. 서버와 클라이언트가 같이 읽는다(/shared/config.js 로 서빙).
// 시험하면서 바꿀 값은 전부 여기에 둔다. 14번 "아직 정해지지 않은 규칙"도 여기 있다.

export const CONFIG = {
  // ---- 네트워크와 방 ----
  TICK_HZ: 20,                 // 서버 게임 루프와 스냅샷 방송 주기
  SEND_HZ: 20,                 // 클라이언트가 자기 위치를 보내는 주기
  INTERP_DELAY_MS: 100,        // 받은 위치를 보간할 때 지연
  MAX_PLAYERS: 13,            // 기본 최대 인원(방장이 로비에서 바꾼다)
  MAX_PLAYERS_LIMIT: 30,      // 서버가 받는 최대 인원 상한(map.js START_SLOTS와 같게)
  MAX_PLAYER_CHOICES: [4, 6, 8, 10, 13, 16, 20, 24, 30],
  GHOST_CHOICES: [1, 2, 3, 4, 5, 6, 7],
  // 맵 크기(m, map.js MAP_SIZES). 'auto'는 시작할 때 인원에 맞춰 1인당 넓이가 MAP_AREA_PER_PLAYER에 가깝게 고른다
  // (120m 맵에 5명이 하던 느낌 = 1인당 약 2880㎡: 10명 170m, 20명 240m, 29명 290m)
  MAP_SIZE_CHOICES: ['auto', 120, 170, 240, 290],
  MAP_SIZE_DEFAULT: 'auto',
  MAP_AREA_PER_PLAYER: 2880,
  MIN_PLAYERS: 2,              // 봇 채우기를 켜면 1명으로도 시작
  ROOM_CODE_CHARS: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_CODE_LEN: 4,
  NAME_MAX: 12,
  RECONNECT_GRACE_S: 30,       // 끊긴 자리를 유지하는 시간
  HOST_HANDOFF_S: 4,           // 방장이 이만큼 끊겨 있으면 다음 사람에게 방장을 넘긴다
  EMPTY_ROOM_TTL_S: 60,        // 빈 방 삭제까지
  HEARTBEAT_MS: 25000,

  // ---- 한 판 ----
  ROUND_SECONDS: 1200,
  ROUND_CHOICES: [300, 600, 1200],
  FINAL_BELL_S: 60,            // 마지막 몇 초부터 낮은 종을 울릴지
  FINAL_BELL_EVERY_S: 15,
  // 의식에 필요한 사람 수: 사람이 2~6명이면 2명, 7명 이상이면 3명(남은 사람이 더 적으면 남은 사람 모두)
  ritualNeed(n) { return n <= 1 ? 1 : n <= 6 ? 2 : 3; },
  ghostCountAuto(n) { return n <= 5 ? 1 : n <= 9 ? 2 : n <= 14 ? 3 : n <= 17 ? 4 : n <= 20 ? 5 : n <= 25 ? 6 : 7; },
  // 시작 전 전설 이야기(모두가 준비를 누르면 일찍 시작)
  INTRO_SECONDS: 150,         // 역할, 전설, 마을 둘러보기, 규칙(모두 준비하면 일찍 끝)
  INTRO_READY_COUNTDOWN_S: 4,
  GHOST_DELAY_S: 30,          // 판이 시작되고 창귀가 움직이기까지(사람이 먼저 흩어진다). 로비에서 바꾼다
  GHOST_DELAY_CHOICES: [10, 30, 60],

  // ---- 이동 ----
  SPEED_WALK: 4.3,
  SPEED_RUN: 6.3,              // 기력이 있을 때만(아래 STAMINA)
  SPEED_CROUCH: 2.4,           // 웅크려 걷기(C): 발소리가 나지 않는다
  SPEED_GHOST: 5.4,            // 걷는 사람보다 빠르고 달리는 사람보다 느리다
  // 달리기 기력(사람): 가득 찬 상태에서 이만큼 달릴 수 있고, 쉬면 이만큼 걸려 다시 찬다
  STAMINA_RUN_S: 6,
  STAMINA_REGEN_S: 9,
  STAMINA_RESUME: 0.3,         // 다 쓰면 이만큼 찰 때까지 못 달린다
  EYE_HEIGHT_CROUCH: 1.05,
  // 돌 던지기(T 누르고 조준, 떼면 던짐): 포물선으로 날아가 떨어진 곳에서 소리가 난다.
  // 창귀에게 맞으면 잠깐 휘청이고(못 잡음) 한동안 느려진다
  STONE_USES: 3,              // 처음 들고 있는 돌이자 들 수 있는 최대 개수
  STONE_COOLDOWN_S: 10,
  // 돌무더기: 마을 길가 곳곳. 곁에서 E를 길게 누르면 돌을 최대치까지 채우고, 무더기는 한동안 비었다가 다시 쌓인다
  STONE_PILE_RADIUS: 1.8,
  STONE_PILE_HOLD_S: 1.2,
  STONE_PILE_REGROW_S: 45,
  // 맞아서 느려진 동안 또 맞으면 아무 효과가 없다(여럿이 번갈아 던져 창귀를 계속 묶어 두지 못하게)
  STONE_IMMUNE_WHILE_SLOW: true,
  STONE_STUN_S: 0.9,
  STONE_SLOW_S: 4,
  STONE_SLOW_MUL: 0.5,
  PLAYER_RADIUS: 0.35,
  EYE_HEIGHT: 1.6,
  EYE_HEIGHT_HIDDEN: 0.4,
  JUMP_SPEED: 5.2,            // 점프 높이 약 0.7m(담은 못 넘는다)
  GRAVITY: 19,
  SPEED_CHECK_SLACK: 1.6,      // 서버 속도 검사 여유 배수(느슨하게)

  // ---- 잡기, 굴, 구출 ----
  CATCH_DIST: 1.1,          // 몸이 닿으면 그냥 잡힌다
  // 낚아채기(창귀, 왼쪽 클릭): 앞으로 팔을 뻗어 손이 닿는 거리 안, 바라보는 쪽 부채꼴 안의 사람을 잡는다.
  // 겹쳐야만 잡히던 때는 인터넷 지연 때문에 너무 잡기 힘들었다. 헛손질하면 잠깐 다시 못 뻗는다.
  GRAB_REACH: 2.6,           // 손이 닿는 거리(m)
  GRAB_LAG_SLACK: 0.6,       // 지연 여유: 서버 위치로 이만큼 더 멀어도 잡힌다
  GRAB_CONE_DEG: 55,         // 바라보는 방향에서 좌우 이 각도 안(1.6m 안은 방향 상관없음)
  GRAB_NEAR_ANY: 1.6,
  GRAB_CD_S: 0.5,            // 잡은 뒤 다시 뻗기까지
  GRAB_MISS_CD_S: 1.4,       // 헛손질 뒤 다시 뻗기까지
  RESCUE_HOLD_S: 3,
  SIGNAL_COOLDOWN_S: 20,
  SIGNAL_SHOW_S: 3,
  GHOST_JAIL_KEEPOUT: 0,       // 14번: 창귀가 구출 지점 이 반경 안에 못 들어오게(0 = 막지 않음)
  JAILED_TURN_GHOST_S: 0,      // 14번: 갇힌 지 이 초가 지나면 창귀가 됨(0 = 안 됨)

  // ---- 도구와 의식 ----
  PICKUP_RADIUS: 2,
  PICKUP_HOLD_S: 1.5,
  PLACE_RADIUS: 5,
  PLACE_HOLD_S: 2,
  RITUAL_RADIUS: 5,
  // 주문(두 나라 말): 필요한 인원이 둘러앉으면 한 마디씩 나온다. 한 사람이 소리 내어 읽고 나머지가 그림을 고른다(spell.js)
  NIGHT_WORDS: 10,             // 이번 판에 나올 낱말 수(시작 이야기에서 미리 보여 준다)
  SPELL_ROUNDS: 5,             // 맞혀야 하는 마디 수
  SPELL_ROUNDS_FEW: 3,         // 사람이 3명 이하일 때
  SPELL_OPTIONS: 4,
  SPELL_TIME_S: 14,            // 한 마디 제한 시간
  SPELL_GAP_S: 1.4,
  SPELL_FAIL_GAP_S: 3,
  // 말문(굴 탈출): 갇힌 사람이 상대 나라 말을 이만큼 맞히면 스스로 나온다. 다시 잡힐 때마다 더 많이
  JAIL_WORDS: 5,
  JAIL_WORDS_MORE: 4,
  LAST_CHANCE_HUMANS: 3,       // 사람이 이만큼 이하면 모두 갇혀도 한 번은 바로 지지 않는다
  LAST_CHANCE_S: 60,
  JAIL_QUIZ_DELAY_S: 9,        // 잡히는 장면이 끝난 뒤부터
  JAIL_OK_GAP_S: 2,
  JAIL_WRONG_GAP_S: 5,
  // 도구 자리 조건(m, 120m 맵 기준. 큰 맵에서는 맵 배율만큼 늘린다). 기획서는 35/30/25였지만 그러면 맞는 조합이 거의 없어 매판 같은 자리만 나왔다.
  // 지금 후보지(도구마다 6곳)로 25/20/20이면 맞는 조합이 1350가지다.
  TOOL_MIN_GAP: 25,
  TOOL_FROM_HUMAN_START: 20,
  TOOL_FROM_GHOST_START: 20,
  // 위 조건에 맞는 조합이 없으면 아래 순서로 조건을 줄여 다시 뽑는다.
  // [도구끼리, 사람 시작에서, 창귀 시작에서]. 끄면 항상 첫 번째 후보지.
  TOOL_RELAX: true,
  TOOL_RELAX_LEVELS: [[20, 20, 20], [15, 15, 15]],
  TOOL_GLOW_DIST: 6,
  // 물건 지키기 막기: 창귀가 바닥의 도구 곁(반경)에 오래 머물면 도구가 창귀의 기운을 꺼려 다른 후보지로 옮겨 간다.
  // 곁에 있는 동안 초가 쌓이고, 떠나 있으면 초당 DECAY만큼 줄어든다. WARN_S가 되면 그 창귀에게 경고한다. 0이면 끔.
  TOOL_GUARD_RADIUS: 10,
  TOOL_GUARD_S: 15,
  TOOL_GUARD_WARN_S: 9,
  TOOL_GUARD_DECAY_PER_S: 1,
  TOOL_GUARD_MOVE_MIN: 20,     // (120m 맵 기준, 맵 배율만큼 늘린다) 옮겨 갈 자리는 원래 자리와 창귀들에게서 이만큼은 떨어진 곳(없으면 창귀에게서 가장 먼 곳)
  CLUE_RADIUS: 2,

  // ---- 숨기와 수색 ----
  HIDE_RADIUS: 2,
  SEARCH_RADIUS: 1.8,
  SEARCH_HOLD_S: 1.5,

  // ---- 등불 ----
  LANTERN_RADIUS: 10,
  LANTERN_DOT_HUMAN: 20,       // 다른 사람 등불 점이 보이는 거리(사람 시점)
  LANTERN_DOT_GHOST: 25,       // (창귀 시점)
  GHOST_VISIBLE_NEAR: 8,       // 사람에게 창귀가 어슴푸레 보이는 거리

  // ---- 창귀 능력(Q) ----
  // 창귀에게 앞에서부터 하나씩 나눠 준다.
  ABILITY_ORDER: ['lure', 'trap', 'roar'],
  // 둔갑(예전 이름 홀림, 키는 lure 그대로): 사람들 눈에 등불 든 동료(진짜 동료 이름)로 보인다.
  // 낚아채기(맞든 헛손질이든), 몸으로 잡기, 돌에 맞기, 시간이 다 되면 정체가 드러난다.
  DISGUISE_S: 15,
  LURE_RANGE: 20,
  LURE_COOLDOWN_S: 40,
  LURE_USES: Infinity,
  TRAP_COOLDOWN_S: 60,
  TRAP_USES: 2,
  ROAR_COOLDOWN_S: 90,
  ROAR_USES: 2,
  ROAR_REVEAL_S: 5,

  // ---- 사보타지(F, G, V): 창귀 팀이 같이 쓰는 방해 ----
  // 금줄 끊기(F): 당산나무와 마을 어귀 장승의 금줄이 끊긴다. 제한 시간 안에 두 곳을 '동시에' 붙잡아 다시 걸어야 한다
  //   (살아 있는 사람이 1명이면 한 곳만). 못 막으면 호식총에 놓인 도구 하나가 흩어지고 모든 사람이 창귀에게 드러난다.
  // 그믐 안개(G): 짙은 안개. 사람은 등불이 줄고 지도가 막히며, 창귀는 웅크리지 않은 사람의 등불을 멀리서도 본다.
  // 도깨비불(V): 진짜 도구와 똑같이 빛나는 가짜 도구가 생긴다. 주우려 하면 터지면서 그 사람이 한동안 드러난다.
  SABOTAGES: ['geumjul', 'fog', 'wisp'],
  SAB_USES: { geumjul: 1, fog: 2, wisp: 2 },
  SABOTAGE_TEAM_COOLDOWN_S: 70,
  SAB_WARN_S: 4,
  GEUMJUL_S: 45,
  GEUMJUL_HOLD_S: 3,
  GEUMJUL_RADIUS: 2.5,
  GEUMJUL_FAIL_REVEAL_S: 6,
  FOG_S: 35,
  FOG_LANTERN_RADIUS: 4.5,
  FOG_DOT_GHOST: 45,
  WISP_S: 60,
  WISP_COUNT: 3,
  WISP_REVEAL_S: 8,
  WISP_TELL_DIST: 2.5,         // 이 안까지 다가가면 가짜 빛이 푸르게 흔들린다

  // ---- 벽 통과 ----
  PHASE_WINDOW_S: 10,
  PHASE_MAX_LEVEL: 3,

  // ---- 산군(호랑이, tiger.js) ----
  TIGER_AT: [0.3, 0.65],       // 판이 이만큼 지났을 때 내려온다
  TIGER_FIRST_PLACED: 2,       // 또는 물건이 이만큼 놓이면 첫 번째가 바로 온다
  TIGER_WARN_S: 6,             // 울음소리가 나고 굴에서 나오기까지
  TIGER_WALK: 5,
  TIGER_MAX_S: 30,             // 마을을 가로지르는 데 걸리는 최대 시간(큰 맵이면 더 빨리 걷는다)
  TIGER_CHARGE: 8.6,
  TIGER_SENSE: 20,             // 움직이는 사람을 느끼는 거리
  TIGER_SENSE_CROUCH: 8,
  TIGER_NOTICE_S: 0.7,         // 이만큼 계속 움직이면 들킨다
  TIGER_CHASE_S: 5,
  TIGER_CATCH: 1.7,
  TIGER_CALM_S: 4,
  TIGER_STUN_S: 2,
  TIGER_SPARE_REVEAL_S: 8,
  TIGER_GHOST_MUL: 0.6,        // 산군이 지나가는 동안 창귀 빠르기(잡지도 못한다)

  // ---- 직업(jobs.js) ----
  JOBS: ['mudang', 'uiwon', 'posu', 'deung', 'simmani'],
  JOB_COOLDOWN_S: { mudang: 45, uiwon: 40, posu: 40, deung: 60, simmani: 45 },
  JOB_BELL_RADIUS: 40,
  JOB_BELL_S: 4,
  JOB_POSU_STONES: 5,
  JOB_POSU_COOLDOWN_S: 5,
  JOB_POSU_HEAVY: 2,
  JOB_SIMMANI_PICKUP: 0.4,
  JOB_GINSENG_S: 7,
  JOB_UIWON_RESCUE: 0.4,
  JOB_NEEDLE_RADIUS: 8,
  JOB_NEEDLE_S: 3,
  JOB_WARD_S: 25,
  JOB_WARD_RADIUS: 6,
  JOB_WARD_MUL: 0.5,

  // ---- 핑 ----
  PING_COOLDOWN_S: 1.5,
  PING_SHOW_S: 5,
  PING_KINDS: ['here', 'ghost', 'tool', 'run', 'behind'],

  // ---- 소리 ----
  SOUND_MAX_DIST: 60,
  CRICKET_CUT_DIST: 25,        // 창귀가 이 안에 들어오면 풀벌레가 줄어든다
  CRICKET_BACK_DIST: 28,       // 이 밖으로 나가면 돌아온다(기획서의 15m는 25m보다 작아 히스테리시스가 거꾸로라 28m로 둠)
  LANTERN_SWAY_DIST: 15,

  // ---- 봇 ----
  BOT_ABILITY_EVERY_S: 5,
  BOT_GRAB_REACH: 1.8,         // 봇 창귀가 팔을 들기 시작하는 거리(소리가 난다)
  BOT_GRAB_WINDUP_S: 0.45,     // 팔을 들고 나서 뻗기까지(그 사이 달리면 피할 수 있다)
  BOT_GRAB_HIT: 1.5,           // 뻗는 순간 이 안에 있어야 잡힌다
  BOT_GRAB_MISS_STOP_S: 0.8,   // 헛손질하면 잠깐 멈칫
  BOT_SPEED_MUL: 0.83,         // 봇 창귀 빠르기(창귀 빠르기에 곱함, 걷기보다 빠르고 달리기보다 느림)
  BOT_SEE: 13,                 // 봇 창귀가 사람을 알아보는 거리
  BOT_SEE_CROUCH: 6,           // 웅크린 사람
  BOT_HEAR_RUN: 22,            // 달리는 발소리를 듣는 거리
  BOT_HEAR_STONE: 40,          // 돌 떨어지는 소리를 듣는 거리
  BOT_SEARCH_CHANCE: 0.3,
};
