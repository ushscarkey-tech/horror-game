class_name SoloRules
extends Node
## 혼자 연습판의 돌 던지기, 창귀 봇의 능력(홀림, 호랑이 울음)과 사보타지(금줄, 안개, 도깨비불).
## 웹판 서버 규칙(server/rules.js)을 사람 한 명 기준으로 옮겼다.

const C := preload("res://scripts/config.gd")

var main: Node3D
var rng := RandomNumberGenerator.new()
# 돌
var stones := C.STONE_USES
var stone_ready := 0.0
var aiming := false
# 창귀 봇
var next_lure := 0.0
var next_roar := 0.0
var next_sab := 0.0
var used := {"geumjul": 0, "fog": 0, "wisp": 0}
# 사보타지 상태
var gj_until := -1.0
var gj_prog := 0.0
var fog_until := -1.0
var fog_tick := 0.0
var wisps: Array = []   # {pos: Vector2, gone: bool}
var wisp_until := -1.0
var now := 0.0

func setup(m: Node3D) -> void:
	main = m
	rng.randomize()
	main.ghost.unmasked.connect(_on_unmask)
	main.ghost.grab_windup.connect(_on_windup)

func disguised() -> bool:
	return main.ghost.disguised()

func _on_unmask(why: String) -> void:
	if main.mode != "play":
		return
	if main.ghost.state != "sleep":
		main.sfx.breath.play()
	if why == "stone" or why == "time":
		main.sfx.play_at("unmask", Vector3(main.ghost.pos2.x, 1.6, main.ghost.pos2.y), 1.0)
		if why == "stone" or main.ghost.pos2.distance_to(main.player.pos2) < 25.0:
			main.hud.show_msg(I18n.t("solo_unmask"), 3.0)

func _on_windup() -> void:
	if main.mode == "play":
		main.sfx.play_at("grab", Vector3(main.ghost.pos2.x, 1.6, main.ghost.pos2.y), 1.0)

func start() -> void:
	stones = C.STONE_USES
	main.piles.build(main.sem.get("stone_piles", []))
	stone_ready = 0.0
	aiming = false
	now = 0.0
	next_lure = C.SOLO_GHOST_DELAY_S + 35.0
	next_roar = C.SOLO_GHOST_DELAY_S + 80.0
	next_sab = C.SOLO_GHOST_DELAY_S + 25.0
	used = {"geumjul": 0, "fog": 0, "wisp": 0}
	gj_until = -1.0
	gj_prog = 0.0
	fog_until = -1.0
	wisps.clear()
	wisp_until = -1.0
	main.sab_fx.reset()
	main.fog_target = 0.0

func gj_active() -> bool:
	return gj_until > now

func fog_active() -> bool:
	return fog_until > now

func wisp_active() -> bool:
	return wisp_until > now

# ------------------------------------------------------------------ 매 프레임

func process(dt: float) -> void:
	now += dt
	main.piles.tick(dt)
	var p: Player = main.player
	var g: Ghost = main.ghost
	_stones(dt, p, g)
	if g.state != "sleep":
		_bot(dt, p, g)
	_sabotage(dt, p, g)
	# 화면 표시
	main.sab_fx.set_geumjul(gj_active(), [gj_prog > 0.0, gj_prog > 0.0])
	var ws: Array = []
	if wisp_active():
		for i in wisps.size():
			if not wisps[i]["gone"]:
				ws.append([wisps[i]["pos"].x, wisps[i]["pos"].y, i])
	main.sab_fx.set_wisps(ws)
	main.fog_target = 1.0 if fog_active() else 0.0
	var st := ""
	if gj_active():
		st = I18n.t("gj_status") % [int(ceil(gj_until - now)), "●" if gj_prog > 0.0 else "○", "●" if gj_prog > 0.0 else "○"]
	elif fog_active():
		st = I18n.t("fog_status") % int(ceil(fog_until - now))
	elif wisp_active():
		st = I18n.t("wisp_status") % int(ceil(wisp_until - now))
	if main.ghost.state != "sleep":
		main.hud.countdown_lbl.text = st
	main.hud.extra_lbl.text = I18n.t("stones_left") % stones

# ------------------------------------------------------------------ 돌

func _stones(_dt: float, p: Player, g: Ghost) -> void:
	var can := stones > 0 and not p.is_hidden()
	var eye: float = (C.EYE_HEIGHT_CROUCH if p.crouching else C.EYE_HEIGHT) + p.h
	if Input.is_action_pressed("throw") and can:
		aiming = true
		p.aim_t = 0.12
		main.sab_fx.show_aim(StoneArc.launch(p.pos2.x, p.pos2.y, eye, p.yaw, p.pitch))
	elif aiming:
		aiming = false
		main.sab_fx.hide_aim()
		if now < stone_ready:
			main.hud.show_msg(I18n.t("fail_cooldown"), 1.5)
		elif can:
			stones -= 1
			stone_ready = now + C.STONE_COOLDOWN_S
			p.throw_now()
			main.sab_fx.throw_stone(StoneArc.launch(p.pos2.x, p.pos2.y, eye, p.yaw, p.pitch), _stone_landed)
	elif Input.is_action_just_pressed("throw") and stones <= 0:
		main.hud.show_msg(I18n.t("fail_stone_none"), 1.5)
	# 날아가는 돌이 창귀에 맞았는지
	for s in main.sab_fx.stones:
		if s.get("hit", false) or g.state == "sleep":
			continue
		var n: Node3D = s["node"]
		var d := Vector2(n.position.x, n.position.z).distance_to(g.pos2)
		if d <= StoneArc.GHOST_R and n.position.y <= StoneArc.GHOST_H:
			s["hit"] = true
			if C.STONE_IMMUNE_WHILE_SLOW and g.is_slowed():
				# 이미 맞아 느려진 창귀: 튕겨 나갈 뿐
				main.sfx.play_at("stoneLand", n.position, 0.8)
				main.hud.show_msg(I18n.t("ev_stone_immune"), 2.5)
			else:
				g.hit_by_stone()
				main.sfx.play_at("stoneHit", n.position, 1.0)
				main.hud.show_msg(I18n.t("ev_stone_hit"), 2.5)
			# 그 자리에서 떨어진다
			s["end"] = {"x": n.position.x, "y": n.position.z, "t": s["t"], "wall": true}
			s["i"] = s["pts"].size() - 1
			s["on_land"] = Callable()

func _stone_landed(at: Vector3, _wall: bool) -> void:
	main.sfx.play_at("stoneLand", at, 1.0)
	main.ghost.hear(Vector2(at.x, at.z))

# ------------------------------------------------------------------ 창귀 봇

func _bot(_dt: float, p: Player, g: Ghost) -> void:
	var el: float = main.elapsed
	# 둔갑: 쫓는 중이 아니고 사람과 조금 떨어져 있을 때 등불 든 마을 사람 모습이 된다
	if el >= next_lure and g.state != "chase" and g.pos2.distance_to(p.pos2) > 18.0:
		next_lure = el + C.LURE_COOLDOWN_S + rng.randf() * 10.0
		g.disguise(C.DISGUISE_S)
		main.sfx.breath.stop()
	# 호랑이 울음: 5초 동안 사람 위치를 안다
	if el >= next_roar:
		next_roar = el + C.ROAR_COOLDOWN_S + rng.randf() * 20.0
		main.sfx.play_at("roar", Vector3.ZERO, 1.0, true)
		main.hud.show_msg(I18n.t("ev_reveal"), 3.0)
		g.reveal(C.ROAR_REVEAL_S)
	# 사보타지: 하나도 걸려 있지 않을 때
	if el >= next_sab and not gj_active() and not fog_active() and not wisp_active():
		var opts: Array = []
		for k in ["geumjul", "fog", "wisp"]:
			if used[k] < C.SAB_USES[k]:
				opts.append(k)
		if opts.has("geumjul") and main.placed > 0:
			opts.append("geumjul")
			opts.append("geumjul")
		if not opts.is_empty():
			start_sab(opts[rng.randi() % opts.size()])
		next_sab = el + C.SAB_COOLDOWN_S + rng.randf() * 20.0

func start_sab(k: String) -> void:
	used[k] = int(used[k]) + 1
	var g: Ghost = main.ghost
	match k:
		"geumjul":
			gj_until = now + C.GEUMJUL_S
			gj_prog = 0.0
			for sp in C.GEUMJUL:
				main.sfx.play_at("ropeSnap", Vector3(sp.x, 1.5, sp.y), 1.0)
			main.hud.show_msg(I18n.t("ev_sab_geumjul_solo") % int(C.GEUMJUL_S), 5.0)
			# 창귀는 가까운 금줄 앞에서 기다린다
			var best: Vector2 = C.GEUMJUL[0]
			for sp in C.GEUMJUL:
				if g.pos2.distance_to(sp) < g.pos2.distance_to(best):
					best = sp
			g.ambush = best + Vector2(3.0, -2.5)
		"fog":
			fog_until = now + C.FOG_S
			fog_tick = 0.0
			main.sfx.play_at("fogRoll", Vector3.ZERO, 0.8, true)
			main.hud.show_msg(I18n.t("ev_sab_fog"), 5.0)
		"wisp":
			wisp_until = now + C.WISP_S
			wisps.clear()
			for sp in _wisp_spots():
				wisps.append({"pos": sp, "gone": false})
			main.hud.show_msg(I18n.t("ev_sab_wisp"), 5.0)

## 이번 판에 안 쓰인 도구 후보지 중 진짜 도구와 떨어진 곳
func _wisp_spots() -> Array:
	var cands: Array = []
	for i in main.sem["tools"].size():
		var tl: Dictionary = main.sem["tools"][i]
		var real: Vector3 = main.tools[i]["pos"]
		for sp in tl["spots"]:
			var v := Vector2(sp["x"], sp["y"])
			if v.distance_to(Vector2(real.x, real.z)) > 0.5:
				cands.append(v)
	var far: Array = []
	for v in cands:
		var ok := true
		for t in main.tools:
			if t["state"] == 0 and v.distance_to(Vector2(t["pos"].x, t["pos"].z)) < 12.0:
				ok = false
		if ok:
			far.append(v)
	var pool: Array = far if far.size() >= C.WISP_COUNT else cands
	pool.shuffle()
	return pool.slice(0, C.WISP_COUNT)

# ------------------------------------------------------------------ 사보타지 진행

func _sabotage(dt: float, p: Player, g: Ghost) -> void:
	if gj_until > 0.0:
		if gj_prog >= C.GEUMJUL_HOLD_S:
			gj_until = -1.0
			gj_prog = 0.0
			g.ambush = Vector2.INF
			main.hud.show_msg(I18n.t("ev_sabok_geumjul"), 3.0)
			main.sfx.play_at("bell", Vector3(C.GEUMJUL[0].x, 1.5, C.GEUMJUL[0].y), 0.5)
		elif now >= gj_until:
			gj_until = -1.0
			gj_prog = 0.0
			g.ambush = Vector2.INF
			_fail_geumjul()
	if fog_until > 0.0:
		if now >= fog_until:
			fog_until = -1.0
			main.hud.show_msg(I18n.t("ev_sabok_fog"), 3.0)
		else:
			# 안개 속 등불: 웅크리지 않으면 창귀가 멀리서도 본다
			fog_tick -= dt
			if fog_tick <= 0.0:
				fog_tick = 1.5
				if not p.crouching and not p.is_hidden():
					g.hear(p.pos2, C.FOG_DOT_GHOST)
	if wisp_until > 0.0 and now >= wisp_until:
		wisp_until = -1.0
		wisps.clear()
		main.hud.show_msg(I18n.t("ev_sabok_wisp"), 3.0)

func _fail_geumjul() -> void:
	main.hud.show_msg(I18n.t("ev_sabfail_geumjul"), 4.5)
	main.sfx.play_at("roar", Vector3.ZERO, 0.8, true)
	main.ghost.reveal(C.GEUMJUL_FAIL_REVEAL_S)
	main.scatter_placed_tool()

## 금줄 자리에서 E를 누르고 있는 동안(혼자라 한 곳이면 된다)
func hold_geumjul(dt: float, holding: bool) -> float:
	if holding:
		gj_prog += dt
	else:
		gj_prog = maxf(0.0, gj_prog - dt * 0.5)
	return gj_prog / C.GEUMJUL_HOLD_S

func near_geumjul(pos: Vector2) -> int:
	if not gj_active():
		return -1
	for i in C.GEUMJUL.size():
		if pos.distance_to(C.GEUMJUL[i]) <= C.GEUMJUL_RADIUS:
			return i
	return -1

func near_wisp(pos: Vector2, best_d: float) -> int:
	if not wisp_active():
		return -1
	var best := -1
	for i in wisps.size():
		if wisps[i]["gone"]:
			continue
		var d: float = pos.distance_to(wisps[i]["pos"])
		if d <= best_d:
			best_d = d
			best = i
	return best

func burst_wisp(i: int) -> void:
	var w: Dictionary = wisps[i]
	w["gone"] = true
	var at: Vector2 = w["pos"]
	main.sfx.play_at("wispBurst", Vector3(at.x, 0.5, at.y), 1.0)
	main.hud.show_msg(I18n.t("ev_wisp_me"), 3.0)
	main.hud.fade.color.a = 0.35
	main.ghost.reveal(C.WISP_REVEAL_S)
	var left := false
	for x in wisps:
		if not x["gone"]:
			left = true
	if not left:
		wisp_until = -1.0
