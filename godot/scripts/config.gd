extends RefCounted
## 원작 server/config.js의 규칙 값 중 지금 쓰는 것. 아래 값은 내장 기본값이고,
## 시작할 때 서버(/api/godot)에서 받은 값으로 덮어쓴다(remote_data.gd). 이름이 같은 값만 바꾼다.

static var ROUND_SECONDS_SOLO := 300
static var GHOST_DELAY_S := 30
static var SPEED_WALK := 4.3
static var SPEED_RUN := 6.3
static var SPEED_CROUCH := 2.4
static var SPEED_GHOST := 5.4
static var STAMINA_RUN_S := 6.0
static var STAMINA_REGEN_S := 9.0
static var STAMINA_RESUME := 0.3
static var EYE_HEIGHT := 1.6
static var EYE_HEIGHT_CROUCH := 1.05
static var EYE_HEIGHT_HIDDEN := 0.4
static var PLAYER_RADIUS := 0.35
static var JUMP_SPEED := 5.2
static var GRAVITY := 19.0
static var CATCH_DIST := 1.1
# ---- 낚아채기(창귀 왼쪽 클릭): 앞쪽 손 닿는 거리 안의 사람을 잡는다(같이 하기는 서버가 판정)
static var GRAB_REACH := 2.6
static var GRAB_CONE_DEG := 55.0
static var GRAB_NEAR_ANY := 1.6
static var GRAB_CD_S := 0.5
static var GRAB_MISS_CD_S := 1.4
static var BOT_GRAB_REACH := 1.9
# ---- 혼자하기 봇 난이도(같이 하기 봇은 서버가 정한다)
static var SOLO_SPEED_GHOST := 4.5       # 걷기 4.3 < 봇 4.5 < 달리기 6.3
static var SOLO_BOT_SEE := 13.0
static var SOLO_BOT_SEE_CROUCH := 6.0
static var SOLO_BOT_HEAR_RUN := 20.0
static var SOLO_GHOST_DELAY_S := 40.0
static var SOLO_GRAB_START := 1.8        # 이 거리 안이면 팔을 들기 시작(소리·몸짓)
static var SOLO_GRAB_WINDUP_S := 0.45    # 들고 나서 뻗기까지
static var SOLO_GRAB_HIT := 1.5          # 뻗는 순간 이 안에 있어야 잡힌다
static var SOLO_GRAB_MISS_STOP_S := 0.8  # 헛손질하면 잠깐 멈칫
static var SOLO_LIVES := 3               # 목숨(잡혀도 처음 자리에서 다시, 마지막에 잡히면 짐)
static var SOLO_REST_S := 12.0           # 다시 시작한 뒤 창귀가 집에서 쉬는 시간
# ---- 둔갑(Q 능력, 예전 홀림): 사람들 눈에 등불 든 동료로 보인다
static var DISGUISE_S := 15.0
static var PICKUP_RADIUS := 2.0
static var PICKUP_HOLD_S := 1.5
static var PLACE_RADIUS := 5.0
static var PLACE_HOLD_S := 2.0
static var RITUAL_RADIUS := 5.0
static var RITUAL_HOLD_S := 8.0
static var RITUAL_DECAY_PER_S := 0.5
static var TOOL_GLOW_DIST := 6.0
static var HIDE_RADIUS := 2.0
static var SEARCH_RADIUS := 1.8
static var SEARCH_HOLD_S := 1.5
static var LANTERN_RADIUS := 10.0
static var GHOST_VISIBLE_NEAR := 8.0
static var BOT_SEE := 22.0
static var BOT_SEE_CROUCH := 9.0
static var BOT_HEAR_RUN := 26.0
static var BOT_SEARCH_CHANCE := 0.3
static var STONE_SLOW_MUL := 0.5
static var PING_SHOW_S := 5.0
static var SIGNAL_SHOW_S := 3.0

# ---- 돌 던지기(T 누르고 조준, 떼면 던짐)
static var STONE_USES := 3
static var STONE_PILE_RADIUS := 1.8
static var STONE_PILE_HOLD_S := 1.2
static var STONE_PILE_REGROW_S := 45.0
static var STONE_IMMUNE_WHILE_SLOW := true
static var STONE_COOLDOWN_S := 10.0
static var STONE_STUN_S := 0.9
static var STONE_SLOW_S := 4.0
static var BOT_HEAR_STONE := 40.0

# ---- 창귀 능력(혼자 모드의 봇이 쓴다)
static var ROAR_REVEAL_S := 5.0
static var ROAR_COOLDOWN_S := 90.0
static var LURE_COOLDOWN_S := 40.0

# ---- 사보타지(웹판 server/config.js와 같은 값)
static var SAB_COOLDOWN_S := 70.0
static var SAB_USES := {"geumjul": 1, "fog": 2, "wisp": 2}
static var GEUMJUL := [Vector2(50, 71.6), Vector2(58, 110.6)]   # 당산나무 앞, 마을 어귀 장승 사이
static var GEUMJUL_S := 45.0
static var GEUMJUL_HOLD_S := 3.0
static var GEUMJUL_RADIUS := 2.5
static var GEUMJUL_FAIL_REVEAL_S := 6.0
static var FOG_S := 35.0
static var FOG_LANTERN_RADIUS := 4.5
static var FOG_DOT_GHOST := 45.0
static var WISP_S := 60.0
static var WISP_COUNT := 3
static var WISP_REVEAL_S := 8.0
static var WISP_TELL_DIST := 2.5

# ---- 서버 값 적용
## 서버 이름이 다른 값(서버 이름 -> 여기 이름)
const ALIASES := {"SABOTAGE_TEAM_COOLDOWN_S": "SAB_COOLDOWN_S"}

## 서버 규칙(JSON)을 받아 같은 이름의 값만 바꾼다. 형이 안 맞는 값은 건너뛴다. 바꾼 개수를 돌려준다.
static func apply_rules(rules: Dictionary) -> int:
	var script: GDScript = load("res://scripts/config.gd")
	var n := 0
	for k in rules:
		var name: String = ALIASES.get(k, k)
		if name == "ALIASES":
			continue
		var cur = script.get(name)
		if cur == null:
			continue
		var v = rules[k]
		var nv = _coerce(cur, v)
		if nv == null:
			continue
		if nv != cur:
			script.set(name, nv)
			n += 1
	return n

static func _coerce(cur, v):
	match typeof(cur):
		TYPE_INT:
			if typeof(v) == TYPE_FLOAT or typeof(v) == TYPE_INT:
				return int(round(v))
		TYPE_FLOAT:
			if typeof(v) == TYPE_FLOAT or typeof(v) == TYPE_INT:
				return float(v)
		TYPE_BOOL:
			if typeof(v) == TYPE_BOOL:
				return v
		TYPE_STRING:
			if typeof(v) == TYPE_STRING:
				return v
		TYPE_DICTIONARY:
			if typeof(v) == TYPE_DICTIONARY:
				var d: Dictionary = cur.duplicate()
				for kk in v:
					if d.has(kk):
						var c2 = _coerce(d[kk], v[kk])
						if c2 != null:
							d[kk] = c2
				return d
		TYPE_ARRAY:
			# [[x, y], ...] -> Vector2 배열
			if typeof(v) == TYPE_ARRAY and cur.size() > 0 and typeof(cur[0]) == TYPE_VECTOR2:
				var out: Array = []
				for e in v:
					if typeof(e) == TYPE_ARRAY and e.size() >= 2:
						out.append(Vector2(e[0], e[1]))
					elif typeof(e) == TYPE_DICTIONARY and e.has("x"):
						out.append(Vector2(e["x"], e.get("y", e.get("z", 0.0))))
				return out if out.size() == cur.size() else null
	return null
