class_name Ghost
extends Node3D
## 창귀 봇. 키 2.3m, 발 없이 떠 있는 소복 차림. 1m 격자 A* 로 집을 돌아간다.

const C := preload("res://scripts/config.gd")

var col: MapCol
var sem: Dictionary
var grid := AStarGrid2D.new()
var pos2 := Vector2(62, 12)
var path: PackedVector2Array = []
var path_i := 0
var state := "sleep"   # sleep, patrol, chase, investigate, search
var target := Vector2.ZERO
var last_seen := Vector2.ZERO
var last_seen_t := -100.0
var search_t := 0.0
var repath_t := 0.0
var t := 0.0
var facing := 0.0
var rng := RandomNumberGenerator.new()
var patrol_points: Array[Vector2] = []
var model: Node3D
var cloth_mat: ShaderMaterial
var anim: GhostAnim
var mist: GPUParticles3D
var stun_until := -1.0     # 돌에 맞아 휘청(못 잡고 못 움직임)
var slow_until := -1.0     # 그 뒤 느려짐
var reveal_until := -1.0   # 호랑이 울음, 금줄 실패, 도깨비불: 사람 위치를 안다
var ambush := Vector2.INF  # 금줄이 끊긴 동안 기다릴 곳
var lunge_t := 99.0        # 낚아채기 뒤 지난 시간
var windup_t := -1.0       # 팔을 든 뒤 지난 시간(-1이면 안 듦)
signal grab_windup
var disguise_until := -1.0 # 둔갑(등불 든 마을 사람 모습) 끝나는 때
var disguise_node: HumanRig
signal unmasked(why: String)

func setup(c: MapCol, s: Dictionary, start: Vector2) -> void:
	col = c
	sem = s
	pos2 = start
	rng.seed = 7
	_build_grid()
	patrol_points.clear()
	for tl in sem["tools"]:
		for sp in tl["spots"]:
			patrol_points.append(Vector2(sp["x"], sp["y"]))
	for lp in sem["lamps"]:
		patrol_points.append(Vector2(lp["x"], lp["y"]))
	patrol_points.append(Vector2(sem["shrine"]["x"], sem["shrine"]["y"] - 6))
	state = "sleep"
	path = []
	stun_until = -1.0
	slow_until = -1.0
	reveal_until = -1.0
	ambush = Vector2.INF
	lunge_t = 99.0
	windup_t = -1.0
	if disguise_until > 0.0:
		disguise_until = -1.0
		_show_disguise(false)
	if model == null:
		_build_model()
	position = Vector3(pos2.x, 0, pos2.y)

func _build_grid() -> void:
	var n := col.N
	grid.region = Rect2i(0, 0, n, n)
	grid.cell_size = Vector2(1, 1)
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.update()
	var c := col.cells(true)
	for y in n:
		for x in n:
			if c[y * n + x] == 1:
				grid.set_point_solid(Vector2i(x, y), true)

func _build_model() -> void:
	model = Node3D.new()
	add_child(model)
	var gm := GhostModel.build(model)
	cloth_mat = gm["cloth"]
	anim = gm["root"]
	# 검은 안개
	mist = GPUParticles3D.new()
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.5
	pm.gravity = Vector3(0, 0.25, 0)
	pm.initial_velocity_min = 0.05
	pm.initial_velocity_max = 0.2
	pm.scale_min = 0.6
	pm.scale_max = 1.4
	var grad := Gradient.new()
	grad.set_color(0, Color(0, 0, 0, 0.0))
	grad.add_point(0.3, Color(0.02, 0.02, 0.03, 0.35))
	grad.set_color(grad.get_point_count() - 1, Color(0, 0, 0, 0))
	var gt := GradientTexture1D.new()
	gt.gradient = grad
	pm.color_ramp = gt
	mist.process_material = pm
	mist.amount = 40
	mist.lifetime = 2.5
	var q := QuadMesh.new()
	q.size = Vector2(0.8, 0.8)
	var qm := StandardMaterial3D.new()
	qm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	qm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	qm.vertex_color_use_as_albedo = true
	qm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	var tex := GradientTexture2D.new()
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(1.0, 0.5)
	var g2 := Gradient.new()
	g2.set_color(0, Color(1, 1, 1, 1))
	g2.set_color(1, Color(1, 1, 1, 0))
	tex.gradient = g2
	qm.albedo_texture = tex
	q.material = qm
	mist.draw_pass_1 = q
	mist.position.y = 0.8
	model.add_child(mist)
	# 희미한 푸른 빛(사람이 가까이서 알아볼 수 있게)
	var l := OmniLight3D.new()
	l.light_color = Color("#8fa8c8")
	l.light_energy = 0.35
	l.omni_range = 3.0
	l.position = Vector3(0, 1.6, -0.6)
	model.add_child(l)

func pick_patrol() -> void:
	target = patrol_points[rng.randi() % patrol_points.size()]
	_path_to(target)

func _path_to(dst: Vector2) -> void:
	var a := Vector2i(clampi(int(pos2.x), 0, 119), clampi(int(pos2.y), 0, 119))
	var b := Vector2i(clampi(int(dst.x), 0, 119), clampi(int(dst.y), 0, 119))
	if grid.is_point_solid(b):
		b = _nearest_open(b)
	if grid.is_point_solid(a):
		a = _nearest_open(a)
	var ids := grid.get_id_path(a, b, true)
	path = PackedVector2Array()
	for p in ids:
		path.append(Vector2(p.x + 0.5, p.y + 0.5))
	if path.size() > 0:
		path[path.size() - 1] = dst
	path_i = 0

func _nearest_open(c: Vector2i) -> Vector2i:
	for r in range(1, 6):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				var q := c + Vector2i(dx, dy)
				if grid.is_in_boundsv(q) and not grid.is_point_solid(q):
					return q
	return c

## 매 프레임. 사람 정보(위치, 숨음, 달리기, 웅크림)를 받아 움직이고, 잡으면 true
func step(dt: float, ppos: Vector2, p_hidden: bool, p_running: bool, p_crouch: bool, p_hide_spot: Variant, now: float) -> bool:
	t += dt
	_animate(dt)
	if state == "sleep" or state == "shot":
		return false
	var d := pos2.distance_to(ppos)
	var see_r: float = C.SOLO_BOT_SEE_CROUCH if p_crouch else C.SOLO_BOT_SEE
	if t < stun_until:
		# 돌에 맞아 휘청인다
		model.rotation.x = -0.35 * clampf((stun_until - t) / 0.9, 0.0, 1.0)
		return false
	var sees := not p_hidden and d < see_r and not col.los_blocked(pos2, ppos, false)
	if t < reveal_until and not p_hidden:
		sees = true
	if sees:
		if state != "chase":
			state = "chase"
		last_seen = ppos
		last_seen_t = now
	elif p_running and not p_hidden and d < C.SOLO_BOT_HEAR_RUN and state != "chase":
		state = "investigate"
		target = ppos
		_path_to(target)
	match state:
		"chase":
			repath_t -= dt
			if sees and not col.los_blocked(pos2, ppos, true):
				# 곧장 다가간다(담은 통과)
				path = PackedVector2Array([ppos])
				path_i = 0
			elif repath_t <= 0.0:
				repath_t = 0.4
				_path_to(last_seen)
			if not sees and now - last_seen_t > 0.2 and pos2.distance_to(last_seen) < 1.0:
				# 놓쳤다: 바로 옆에 숨을 곳이 있고 사람이 숨었으면 뒤진다
				if p_hidden and p_hide_spot != null and (p_hide_spot as Vector3).distance_to(Vector3(pos2.x, 0, pos2.y)) < 4.0 and now - last_seen_t < 4.0:
					state = "search"
					search_t = 0.0
					target = Vector2((p_hide_spot as Vector3).x, (p_hide_spot as Vector3).z)
				else:
					state = "patrol"
					pick_patrol()
		"investigate":
			if path_i >= path.size():
				state = "patrol"
				pick_patrol()
		"search":
			if pos2.distance_to(target) > C.SEARCH_RADIUS:
				path = PackedVector2Array([target])
				path_i = 0
			else:
				path = PackedVector2Array()
				search_t += dt
				if search_t >= C.SEARCH_HOLD_S:
					if p_hidden and p_hide_spot != null and Vector2((p_hide_spot as Vector3).x, (p_hide_spot as Vector3).z).distance_to(target) < 0.5:
						return true
					state = "patrol"
					pick_patrol()
		"patrol":
			if ambush != Vector2.INF and pos2.distance_to(ambush) > 2.0 and (path.size() == 0 or path[path.size() - 1].distance_to(ambush) > 1.0):
				_path_to(ambush)
			elif path_i >= path.size():
				if ambush != Vector2.INF:
					path = PackedVector2Array()
				else:
					pick_patrol()
	_follow(dt)
	if disguise_until > 0.0 and t >= disguise_until:
		unmask("time")
	if not p_hidden and pos2.distance_to(ppos) < C.CATCH_DIST:
		unmask("catch")
		return true
	# 낚아채기: 손 닿을 만큼 다가오면 팔을 들고(소리·몸짓), 잠깐 뒤 뻗는다. 그 사이 멀어지면 헛손질
	if windup_t >= 0.0:
		windup_t += dt
		if windup_t >= C.SOLO_GRAB_WINDUP_S:
			windup_t = -1.0
			lunge_t = 0.0
			if not p_hidden and pos2.distance_to(ppos) < C.SOLO_GRAB_HIT and not col.los_blocked(pos2, ppos, true):
				unmask("grab")
				return true
			# 헛손질: 잠깐 멈칫
			stun_until = t + C.SOLO_GRAB_MISS_STOP_S
	elif not p_hidden and state == "chase" and pos2.distance_to(ppos) < C.SOLO_GRAB_START and lunge_t > C.GRAB_MISS_CD_S and not col.los_blocked(pos2, ppos, true):
		windup_t = 0.0
		grab_windup.emit()
	return false

## 둔갑: dur초 동안 등불 든 마을 사람 모습
func disguise(dur: float) -> void:
	disguise_until = t + dur
	_show_disguise(true)

func disguised() -> bool:
	return disguise_until > 0.0

func unmask(why: String) -> void:
	if disguise_until <= 0.0:
		return
	disguise_until = -1.0
	_show_disguise(false)
	unmasked.emit(why)

func _show_disguise(on: bool) -> void:
	if on and disguise_node == null:
		disguise_node = HumanRig.new()
		disguise_node.setup("")
		disguise_node.position.y = -0.15
		add_child(disguise_node)
	if disguise_node:
		disguise_node.visible = on
	if model:
		model.visible = not on
	if mist:
		mist.visible = not on

## 숨은 사람을 우연히 지나가다 뒤져 보기(원작 BOT_SEARCH_CHANCE)
func maybe_search(spot: Vector3) -> void:
	if state == "patrol" and Vector2(spot.x, spot.z).distance_to(pos2) < 3.0 and rng.randf() < C.BOT_SEARCH_CHANCE * 0.02:
		state = "search"
		search_t = 0.0
		target = Vector2(spot.x, spot.z)

func _follow(dt: float) -> void:
	var budget: float = C.SOLO_SPEED_GHOST * dt * (C.STONE_SLOW_MUL if t < slow_until else 1.0)
	while budget > 0.0 and path_i < path.size():
		var wp := path[path_i]
		var to := wp - pos2
		var L := to.length()
		if L <= budget:
			pos2 = wp
			budget -= L
			path_i += 1
		else:
			pos2 += to / L * budget
			budget = 0.0
		if L > 0.01:
			facing = lerp_angle(facing, atan2(-to.x, -to.y), 0.25)
	pos2 = col.resolve(pos2, 0.35, true)

func _animate(dt: float) -> void:
	lunge_t += dt
	if disguise_node and disguise_node.visible:
		var v := pos2.distance_to(Vector2(position.x, position.z)) / maxf(dt, 0.001)
		disguise_node.animate(t, dt, {"v": v if v < 12.0 else 0.0, "run": v > 5.2})
		disguise_node.position.y = -(0.15 + sin(t * 1.4) * 0.08)
	position = Vector3(pos2.x, 0.15 + sin(t * 1.4) * 0.08, pos2.y)
	rotation.y = facing
	if model:
		# 가끔 몸이 툭 기운다(작은 각도)
		var tilt := 0.0
		var ph := fmod(t, 7.0)
		if ph > 5.5:
			tilt = sin((ph - 5.5) / 1.5 * PI) * 0.08
		model.rotation.z = tilt
		model.rotation.x = sin(t * 0.7) * 0.02
		anim.reach = 0.0
		if windup_t >= 0.0:
			anim.reach = 0.6 * clampf(windup_t / C.SOLO_GRAB_WINDUP_S, 0.0, 1.0)
			model.rotation.x = -0.25 * clampf(windup_t / C.SOLO_GRAB_WINDUP_S, 0.0, 1.0)
		elif lunge_t < 0.35:
			model.rotation.x = 0.35 * (1.0 - lunge_t / 0.35)
			anim.reach = 1.0 - lunge_t / 0.35

## 맞아서 느려진 중(이때 또 맞으면 효과 없음)
func is_slowed() -> bool:
	return t < slow_until

## 돌에 맞음
func hit_by_stone() -> void:
	unmask("stone")
	windup_t = -1.0
	stun_until = t + C.STONE_STUN_S
	slow_until = t + C.STONE_STUN_S + C.STONE_SLOW_S

## 소리를 들음(돌 떨어진 곳, 안개 속 등불 등): 쫓는 중이 아니면 가 본다
func hear(p: Vector2, maxd := C.BOT_HEAR_STONE) -> void:
	if state == "sleep" or state == "shot" or state == "chase" or state == "search":
		return
	if pos2.distance_to(p) > maxd:
		return
	state = "investigate"
	target = p
	_path_to(p)

## dur초 동안 사람 위치를 안다
func reveal(dur: float) -> void:
	reveal_until = t + dur

func wake() -> void:
	state = "patrol"
	pick_patrol()
