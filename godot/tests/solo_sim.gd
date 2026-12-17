extends SceneTree
## 혼자하기 난이도 확인: 사람 흉내 봇이 실제 판(창귀 봇, 사보타지, 호랑이 울음 포함)을 끝까지 한다.
## 사람 봇은 걷고, 창귀가 보이면 등지고 달리고, 창귀가 가까우면 줍기·놓기를 미룬다(평범한 플레이어 정도).
## 실행: godot --headless --fixed-fps 60 --path . -s res://tests/solo_sim.gd -- [판 수]
const C := preload("res://scripts/config.gd")
var main
var path: PackedVector2Array = []
var path_i := 0
var path_goal := Vector2.INF
var repath := 0.0
var flee_until := -1.0
var hgrid: AStarGrid2D
var hidden_ok := 0.0

func _hgrid() -> AStarGrid2D:
	if hgrid and hgrid.region.size.x == main.ghost.grid.region.size.x:
		return hgrid
	hgrid = AStarGrid2D.new()
	var n: int = main.ghost.grid.region.size.x
	hgrid.region = Rect2i(0, 0, n, n)
	hgrid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	hgrid.update()
	var c: PackedByteArray = main.col.cells(false)
	for y in n:
		for x in n:
			if c[y * n + x] == 1:
				hgrid.set_point_solid(Vector2i(x, y), true)
	return hgrid

func _open(gr: AStarGrid2D, c: Vector2i) -> Vector2i:
	for r in range(1, 6):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				var q := c + Vector2i(dx, dy)
				if gr.is_in_boundsv(q) and not gr.is_point_solid(q):
					return q
	return c

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	run.call_deferred()

func _path(to: Vector2) -> void:
	var g := _hgrid()
	var n: int = g.region.size.x
	var a := Vector2i(clampi(int(main.player.pos2.x), 0, n - 1), clampi(int(main.player.pos2.y), 0, n - 1))
	var b := Vector2i(clampi(int(to.x), 0, n - 1), clampi(int(to.y), 0, n - 1))
	if g.is_point_solid(a):
		a = _open(g, a)
	if g.is_point_solid(b):
		b = _open(g, b)
	path = PackedVector2Array()
	for p in g.get_id_path(a, b, true):
		path.append(Vector2(p.x + 0.5, p.y + 0.5))
	if path.size() > 0:
		path[path.size() - 1] = to
	path_i = 0
	path_goal = to

func _release() -> void:
	for a in ["move_forward", "run", "interact", "crouch"]:
		Input.action_release(a)

func play_one() -> Dictionary:
	main.start_solo()
	main.intro.finish()
	await process_frame
	path = PackedVector2Array()
	path_goal = Vector2.INF
	flee_until = -1.0
	hidden_ok = 0.0
	var shrine := Vector2(main.sem["shrine"]["x"], main.sem["shrine"]["y"])
	var g: Ghost = main.ghost
	var p: Player = main.player
	var chased := 0
	var was_chase := false
	var n: int = g.grid.region.size.x
	while main.mode == "play" or main.mode == "caught":
		await process_frame
		if main.mode == "caught":
			_release()
			flee_until = -1.0
			continue
		var now: float = main.elapsed
		if OS.has_environment("SIMDBG") and Engine.get_process_frames() % 120 == 0:
			print("  t=%.0f p=%s g=%s %s carry=%d placed=%d path=%d/%d goal=%s hold=%s" % [now, p.pos2, g.pos2, g.state, main.carrying, main.placed, path_i, path.size(), path_goal, main.hold_kind])
		var awake: bool = g.state != "sleep"
		var gd: float = g.pos2.distance_to(p.pos2)
		var sees: bool = awake and gd < 14.0 and not main.col.los_blocked(p.pos2, g.pos2, false)
		if g.state == "chase" and not was_chase:
			chased += 1
		was_chase = g.state == "chase"
		var goal := Vector2.INF
		var hold := false
		var run := false
		# 숨어 있으면: 창귀가 멀어지고 쫓지 않으면 나온다
		if p.is_hidden():
			_release()
			if g.state != "chase" and g.state != "search" and gd > 12.0:
				hidden_ok += 1.0 / 60.0
			else:
				hidden_ok = 0.0
			if hidden_ok > 2.0:
				p.unhide()
				main.hide_spot_now = null
				hidden_ok = 0.0
			continue
		if (sees and gd < 12.0) or (g.state == "chase" and gd < 16.0):
			flee_until = now + 2.5
		if now < flee_until:
			# 쫓기면: 창귀보다 내가 더 가까운 숨을 곳으로 달려가 숨는다. 없으면 등지고 달린다
			var hs: Variant = null
			var hbest := -1e9
			for h in main.hide_spots:
				var h2 := Vector2(h.x, h.z)
				var dm := h2.distance_to(p.pos2)
				var dg := h2.distance_to(g.pos2)
				if dm < 25.0 and dm < dg - 1.5:
					var sc := dg - dm * 1.3
					if sc > hbest:
						hbest = sc
						hs = h
			if hs != null:
				goal = Vector2(hs.x, hs.z)
				if goal.distance_to(p.pos2) < C.HIDE_RADIUS * 0.9:
					p.hide_in(hs)
					main.hide_spot_now = hs
					_release()
					continue
			else:
				var away := (p.pos2 - g.pos2).normalized()
				var best := Vector2.INF
				var bs := -1e9
				for k in 12:
					var ang := away.angle() + (k - 6) * 0.35
					var c := p.pos2 + Vector2.from_angle(ang) * 14.0
					c = c.clamp(Vector2(3, 3), Vector2(n - 3, n - 3))
					var ci := Vector2i(int(c.x), int(c.y))
					if _hgrid().is_point_solid(ci):
						continue
					var sc2 := c.distance_to(g.pos2) - absf(k - 6) * 0.6
					if sc2 > bs:
						bs = sc2
						best = c
				goal = best if best != Vector2.INF else p.pos2 + away * 6.0
			run = true
		elif main.carrying >= 0 or main.placed >= 5:
			goal = shrine + (p.pos2 - shrine).normalized() * 2.5
			hold = p.pos2.distance_to(shrine) < 4.0 and (gd > 9.0 or not awake)
		else:
			var bd := 1e9
			for t in main.tools:
				if t["state"] == 0:
					var d := p.pos2.distance_to(Vector2(t["pos"].x, t["pos"].z))
					if d < bd:
						bd = d
						goal = Vector2(t["pos"].x, t["pos"].z)
			hold = bd < 1.2 and (gd > 9.0 or not awake)
		repath -= 1.0 / 60.0
		if goal != Vector2.INF and (repath <= 0.0 or goal.distance_to(path_goal) > 2.0):
			repath = 0.5
			_path(goal)
		while path_i < path.size() and p.pos2.distance_to(path[path_i]) < 0.5:
			path_i += 1
		var moving := path_i < path.size() and not hold
		if moving:
			var to := path[path_i] - p.pos2
			p.yaw = atan2(-to.x, -to.y)
			Input.action_press("move_forward")
		else:
			Input.action_release("move_forward")
		if run and moving:
			Input.action_press("run")
		else:
			Input.action_release("run")
		if hold:
			Input.action_press("interact")
		else:
			Input.action_release("interact")
	_release()
	var r := {"win": main.end_win if main.mode == "end" else false, "mode": main.mode, "placed": main.placed,
		"t": main.elapsed, "chased": chased, "lives": main.lives}
	# 잡힌 장면이 끝날 때까지 기다린다
	for i in 600:
		if main.mode == "end":
			break
		await process_frame
	r["win"] = main.end_win
	return r

func run() -> void:
	await process_frame
	var games := 6
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		games = int(args[0])
	# 그 뒤 인수: 이름=값 (예: SOLO_SPEED_GHOST=4.2)
	for a in args.slice(1):
		var kv: PackedStringArray = a.split("=")
		if kv[0] == "size":
			main.practice_size = int(kv[1])
			continue
		C.apply_rules({kv[0]: float(kv[1])})
		print(a)
	var wins := 0
	for i in games:
		var r: Dictionary = await play_one()
		print("판 %d: %s(%s) 놓음 %d, %.0f초, 쫓김 %d번, 남은 목숨 %d" % [i + 1, "승리" if r["win"] else "패배", r["mode"], r["placed"], r["t"], r["chased"], r["lives"]])
		if r["win"]:
			wins += 1
	print("결과: %d/%d 승리" % [wins, games])
	quit()
