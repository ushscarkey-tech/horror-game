class_name Player
extends Node3D
## 내 캐릭터. 움직임은 원작과 같은 2D 충돌(MapCol)을 쓴다.
## 시점: 1인칭(손과 등불이 보임) / 3인칭(어깨 뒤 카메라, 내 몸이 보임). F5 또는 마우스 휠로 바꾼다.

const C := preload("res://scripts/config.gd")

var col: MapCol
var pos2 := Vector2(55, 116)
var h := 0.0          # 땅에서 높이(점프)
var vel_y := 0.0
var yaw := PI          # 북쪽(-Z)을 본다
var pitch := 0.0
var stamina := 1.0
var exhausted := false
var crouching := false
var running := false
var hidden_at: Variant = null   # 숨은 자리 Vector3
var frozen := true
var ghost_mode := false
var move_locked := false   # 둘러보기만 된다(잠든 창귀)
var speed_mul := 1.0
var mouse_sens := 0.0022
var speed_now := 0.0
var bob_t := 0.0
var eye := C.EYE_HEIGHT

var cam: Camera3D
var lantern: Node3D
var lantern_light: OmniLight3D
var carry_node: Node3D

var jail_clamp := Callable()

# 시점
var third := false          # 3인칭인가
var third_dist := 2.6       # 원하는 카메라 거리(휠로 조절)
var cam_dist := 2.6         # 실제 거리(벽에 막히면 줄어든다)
const THIRD_MIN := 1.4
const THIRD_MAX := 4.5
var body: Avatar            # 3인칭에서 보이는 내 몸
var body_role := ""
# 1인칭 손
var hand_r: Node3D          # 등불 든 오른손(등불과 같이 흔들린다)
var hand_l: Node3D          # 왼손(물건을 들면 올라온다)
var ghost_hands: Node3D     # 창귀의 두 손
var ghost_l: Node3D
var ghost_r: Node3D
var holding_t := 0.0        # >0 이면 물건을 들고 있다(main/online이 매 프레임 채운다)
var lunge_k := 0.0          # 창귀 낚아채기 몸짓(0~1)
var carry_local := Transform3D()
var hand_t := 0.0   # 갇혔을 때 위치를 굴 안에 두는 함수(같이 하기)

signal footstep(loud: float)

func _ready() -> void:
	cam = Camera3D.new()
	cam.fov = 72
	cam.near = 0.05
	cam.far = 900
	add_child(cam)
	_make_lantern()
	carry_node = Node3D.new()
	carry_node.position = Vector3(-0.36, -0.42, -0.7)
	cam.add_child(carry_node)
	carry_local = carry_node.transform
	_make_hands()

func _make_lantern() -> void:
	# 청사초롱: 위는 붉고 아래는 푸른 비단, 나무 손잡이
	lantern = Node3D.new()
	lantern.position = Vector3(0.4, -0.44, -0.85)
	lantern.scale = Vector3.ONE * 0.5
	cam.add_child(lantern)
	var stick := MeshInstance3D.new()
	stick.mesh = Geo.box(Vector3(0.006, 0.12, 0.006))
	stick.material_override = Mat.simple("rope", Color("#3d3020"))
	stick.position = Vector3(0.0, 0.15, 0.0)
	lantern.add_child(stick)
	var top := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.05
	cyl.bottom_radius = 0.075
	cyl.height = 0.09
	top.mesh = cyl
	top.material_override = Mat.simple("chorong_red", Color("#8a1f1f"), 0.7, 0.0, Color("#ff3a20"), 0.45)
	top.position.y = 0.045
	lantern.add_child(top)
	var bot := MeshInstance3D.new()
	var cyl2 := CylinderMesh.new()
	cyl2.top_radius = 0.075
	cyl2.bottom_radius = 0.05
	cyl2.height = 0.11
	bot.mesh = cyl2
	bot.material_override = Mat.simple("chorong_blue", Color("#1f3a8a"), 0.7, 0.0, Color("#3a70ff"), 0.35)
	bot.position.y = -0.055
	lantern.add_child(bot)
	for m in [top, bot]:
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	lantern_light = OmniLight3D.new()
	lantern_light.light_color = Color("#ffc38a")
	lantern_light.light_energy = 1.6
	lantern_light.omni_range = C.LANTERN_RADIUS
	lantern_light.omni_attenuation = 1.1
	lantern_light.shadow_enabled = true
	lantern_light.shadow_bias = 0.08
	lantern_light.light_volumetric_fog_energy = 0.6
	lantern_light.position = Vector3(0.05, 0.05, 0.1)
	lantern.add_child(lantern_light)

func setup(c: MapCol, start: Vector2) -> void:
	col = c
	pos2 = start
	ghost_mode = false
	move_locked = false
	speed_mul = 1.0
	h = 0
	vel_y = 0
	yaw = 0.0
	pitch = 0.0
	stamina = 1.0
	exhausted = false
	hidden_at = null
	crouching = false
	jail_clamp = Callable()
	_apply()

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not frozen:
		yaw -= e.relative.x * mouse_sens
		pitch = clampf(pitch - e.relative.y * mouse_sens, -1.45, 1.45)
	# 마우스 휠: 1인칭에서 아래로 굴리면 3인칭, 3인칭에서 위로 끝까지 당기면 다시 1인칭
	if e is InputEventMouseButton and e.pressed and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not frozen:
		var mb := e as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			if not third:
				set_third(true)
				third_dist = 2.2
			else:
				third_dist = minf(THIRD_MAX, third_dist + 0.35)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and third:
			if third_dist <= THIRD_MIN + 0.01:
				set_third(false)
			else:
				third_dist = maxf(THIRD_MIN, third_dist - 0.35)

signal view_changed(third: bool)

func set_third(on: bool) -> void:
	if on == third:
		return
	third = on
	cam_dist = 0.6
	view_changed.emit(third)
	_apply()

func toggle_view() -> void:
	set_third(not third)

func is_hidden() -> bool:
	return hidden_at != null

func hide_in(p: Vector3) -> void:
	hidden_at = p

func unhide() -> void:
	if hidden_at != null:
		var hp: Vector3 = hidden_at
		hidden_at = null
		pos2 = col.resolve(Vector2(hp.x, hp.z) + Vector2(sin(yaw), cos(yaw)) * -1.2, C.PLAYER_RADIUS, false)

func step(dt: float) -> void:
	if frozen:
		_apply()
		return
	if hidden_at != null:
		speed_now = 0
		stamina = minf(1.0, stamina + dt / C.STAMINA_REGEN_S)
		_apply()
		return
	if move_locked:
		speed_now = 0.0
		_apply()
		return
	var input := Vector2(
		Input.get_action_strength("move_right") - Input.get_action_strength("move_left"),
		Input.get_action_strength("move_back") - Input.get_action_strength("move_forward"))
	if input.length() > 1.0:
		input = input.normalized()
	crouching = Input.is_action_pressed("crouch") and not ghost_mode
	var want_run := Input.is_action_pressed("run") and input.length() > 0.1 and not crouching and not ghost_mode
	if exhausted and stamina >= C.STAMINA_RESUME:
		exhausted = false
	running = want_run and not exhausted and stamina > 0.0
	var spd: float = C.SPEED_WALK
	if crouching:
		spd = C.SPEED_CROUCH
	elif running:
		spd = C.SPEED_RUN
	if ghost_mode:
		spd = C.SPEED_GHOST
	spd *= speed_mul
	if running:
		stamina -= dt / C.STAMINA_RUN_S
		if stamina <= 0.0:
			stamina = 0.0
			exhausted = true
	else:
		stamina = minf(1.0, stamina + dt / C.STAMINA_REGEN_S)
	# 이동 방향(카메라 기준). Godot 앞쪽은 -Z
	var fwd := Vector2(-sin(yaw), -cos(yaw))
	var right := Vector2(cos(yaw), -sin(yaw))
	var mv := (right * input.x - fwd * input.y) * spd * dt
	var before := pos2
	# 갇힌 동안은 웹판처럼 굴 안쪽 경계만 지킨다(충돌 계산을 하지 않는다).
	# 예전에는 충돌이 굴 밖으로 밀고 경계가 다시 당겨서 가만히 있어도 위치가 떨리고 발소리가 '탁탁탁' 계속 났다.
	if jail_clamp.is_valid():
		pos2 = jail_clamp.call(pos2 + mv)
	else:
		pos2 = col.resolve(pos2 + mv, C.PLAYER_RADIUS, ghost_mode)
	speed_now = pos2.distance_to(before) / maxf(dt, 0.0001)
	# 점프
	if Input.is_action_just_pressed("jump") and h <= 0.0 and not crouching and not ghost_mode:
		vel_y = C.JUMP_SPEED
	vel_y -= C.GRAVITY * dt
	h = maxf(0.0, h + vel_y * dt)
	if h <= 0.0:
		vel_y = 0.0
	# 발소리 박자
	if speed_now > 0.5 and h <= 0.0:
		var prev := bob_t
		bob_t += dt * speed_now * 1.9
		if floor(prev / PI) != floor(bob_t / PI) and not crouching:
			footstep.emit(1.0 if running else 0.5)
	_apply()

func _apply() -> void:
	var dt := get_process_delta_time()
	if dt <= 0.0:
		dt = 1.0 / 60.0
	hand_t += dt
	holding_t = maxf(0.0, holding_t - dt)
	var target_eye: float = C.EYE_HEIGHT_CROUCH if crouching else (2.05 if ghost_mode else C.EYE_HEIGHT)
	eye = lerpf(eye, target_eye, 0.2)
	# 숨었거나 장면 연출(잡힘·끝) 중에는 항상 1인칭
	var tp := third and hidden_at == null and not frozen
	if hidden_at != null:
		var hp: Vector3 = hidden_at
		position = Vector3(hp.x, 0, hp.z)
		cam.position = Vector3(0, C.EYE_HEIGHT_HIDDEN, 0)
		lantern.visible = false
	else:
		position = Vector3(pos2.x, h, pos2.y)
		var bob := sin(bob_t) * 0.035 * clampf(speed_now / 4.0, 0.0, 1.5)
		cam.position = Vector3(0, eye + bob, 0)
		lantern.visible = not ghost_mode
	cam.rotation = Vector3(pitch, yaw, 0)
	# 등불이 걸음에 따라 흔들린다
	lantern.rotation = Vector3(sin(bob_t * 0.5) * 0.06, 0, sin(bob_t) * 0.05)
	lantern.position = Vector3(0.4, -0.44, -0.85)
	carry_node.transform = carry_local
	for m in lantern.get_children():
		if m is MeshInstance3D:
			m.visible = true
	_update_body(tp)
	if tp:
		_place_third_cam(dt)
	_update_hands(dt, tp)

## 어깨 뒤 카메라. 집·담·나무에 막히면 앞으로 당긴다.
func _place_third_cam(dt: float) -> void:
	var fwd := Vector3(-sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var pivot := Vector3(0, eye + 0.12, 0) + right * 0.42
	var want := third_dist
	if col:
		var o := Vector2(pos2.x, pos2.y)
		var steps := int(ceil(third_dist / 0.15))
		for i in range(1, steps + 1):
			var d := third_dist * float(i) / float(steps)
			var p3 := pivot - fwd * d
			if col.blocked(pos2.x + p3.x, pos2.y + p3.z, 0.22, false):
				want = maxf(0.35, d - 0.25)
				break
		# 어깨 옆으로 비킨 자리도 벽 안이면 몸 가운데로
		if col.blocked(o.x + pivot.x, o.y + pivot.z, 0.15, false):
			pivot = Vector3(0, eye + 0.12, 0)
	# 줄어들 때는 바로, 늘어날 때는 천천히
	if want < cam_dist:
		cam_dist = want
	else:
		cam_dist = lerpf(cam_dist, want, 1.0 - exp(-4.0 * dt))
	var cp := pivot - fwd * cam_dist
	cp.y = maxf(cp.y, 0.3 - h)
	cam.position = cp
	# 카메라가 몸에 너무 붙으면 몸을 감춘다(머리 속이 보이지 않게)
	if body:
		body.visible = cam_dist > 0.7

## 3인칭에서 보이는 내 몸. 다른 사람이 보는 모습(Avatar)과 같다.
func _update_body(tp: bool) -> void:
	var want_role := "ghost" if ghost_mode else "human"
	if tp and (body == null or body_role != want_role):
		if body:
			body.queue_free()
		body = Avatar.new()
		add_child(body)
		body.setup("me", "", want_role, false)
		body_role = want_role
		if body.lantern_light:
			body.lantern_light.visible = false   # 빛은 내 등불(lantern_light)을 그대로 쓴다
		if body.cloth_mat:
			body.cloth_mat.set_shader_parameter("alpha_mul", 0.95)
	if body == null:
		return
	body.visible = tp
	if not tp:
		return
	# 걸을 때 몸이 살짝 오르내린다
	var lift := absf(sin(bob_t)) * 0.035 * clampf(speed_now / 4.0, 0.0, 1.5)
	body.target = Vector3(0, lift, 0)
	body.position = body.target
	body.target_yaw = yaw
	body.rotation.y = yaw
	body.crouch = crouching
	# 내 등불을 몸의 손 자리로 옮긴다(등불 모양은 몸 쪽 것을 쓰고 빛만 남긴다)
	var b := Basis(Vector3.UP, yaw)
	var sc := 0.68 if crouching else 1.0
	lantern.global_transform = Transform3D(b.scaled(Vector3.ONE * 0.5), global_position + b * Vector3(0.3, 1.0 * sc, -0.25))
	for m in lantern.get_children():
		if m is MeshInstance3D:
			m.visible = false
	carry_node.global_transform = Transform3D(b, global_position + b * Vector3(-0.32, 1.0 * sc, -0.3))

# ------------------------------------------------------------------ 1인칭 손

func _make_hands() -> void:
	var skin := Mat.simple("fp_skin", Color("#9a7258"), 0.85)
	var sleeve := Mat.simple("fp_sleeve", Color("#d2cdbf"), 0.95)
	var cuff := Mat.simple("fp_cuff", Color("#4a2a6a"), 0.9)
	# 오른손: 등불 손잡이 위를 주먹으로 쥔다. 등불(0.5배) 안에 두고 크기를 되돌린다.
	hand_r = Node3D.new()
	hand_r.position = Vector3(0, 0.25, 0)
	hand_r.scale = Vector3.ONE * 2.0
	lantern.add_child(hand_r)
	# 손바닥 덩어리와 말아 쥔 네 손가락
	_ell(hand_r, Vector3(0.012, 0.0, 0.018), Vector3(0.04, 0.05, 0.042), skin)
	for i in 4:
		var y := 0.03 - i * 0.02
		_cap(hand_r, Vector3(0.03, y, 0.006), Vector3(-0.012, y - 0.004, -0.018), 0.0115 - i * 0.0007, skin)
	_cap(hand_r, Vector3(0.02, 0.035, 0.03), Vector3(-0.012, 0.045, -0.004), 0.012, skin)   # 엄지
	var wr := Vector3(0.03, -0.035, 0.045)
	var dir_r := Vector3(0.22, -0.55, 0.62).normalized()
	_cap(hand_r, Vector3(0.012, -0.005, 0.025), wr + dir_r * 0.08, 0.03, skin)          # 손목
	_seg(hand_r, wr + dir_r * 0.06, wr + dir_r * 0.75, 0.06, 0.1, sleeve)             # 도포 소매
	_seg(hand_r, wr + dir_r * 0.055, wr + dir_r * 0.075, 0.062, 0.062, cuff)
	# 왼손: 손바닥을 위로 편다. 물건을 들면 화면 안으로 올라온다.
	hand_l = Node3D.new()
	cam.add_child(hand_l)
	_box(hand_l, Vector3(0, 0, 0), Vector3(0.085, 0.024, 0.09), skin)
	for i in 4:
		var x := -0.03 + i * 0.02
		var l := 0.075 - absf(i - 1.4) * 0.01
		_cap(hand_l, Vector3(x, 0.004, -0.04), Vector3(x + (i - 1.5) * 0.004, 0.022, -0.04 - l), 0.0105, skin)
	_cap(hand_l, Vector3(0.04, 0.0, -0.005), Vector3(0.075, 0.02, -0.05), 0.012, skin)     # 엄지(안쪽)
	var dir_l := Vector3(-0.25, -0.5, 0.62).normalized()
	_cap(hand_l, Vector3(0, -0.004, 0.035), Vector3(0, -0.004, 0.035) + dir_l * 0.08, 0.03, skin)
	_seg(hand_l, Vector3(0, -0.004, 0.035) + dir_l * 0.06, Vector3(0, -0.004, 0.035) + dir_l * 0.75, 0.06, 0.1, sleeve)
	_seg(hand_l, Vector3(0, -0.004, 0.035) + dir_l * 0.055, Vector3(0, -0.004, 0.035) + dir_l * 0.075, 0.062, 0.062, cuff)
	hand_l.position = Vector3(-0.42, -0.6, -0.66)
	# 창귀의 손: 잿빛으로 마르고, 길고 검은 손톱
	var gskin := Mat.simple("fp_gskin", Color("#5d6461"), 0.6)
	var nail := Mat.simple("fp_nail", Color("#15110c"), 0.35)
	var rag := Mat.simple("fp_rag", Color("#6e6a60"), 1.0)
	ghost_hands = Node3D.new()
	cam.add_child(ghost_hands)
	ghost_l = _ghost_hand(-1.0, gskin, nail, rag)
	ghost_r = _ghost_hand(1.0, gskin, nail, rag)
	ghost_hands.visible = false

func _ghost_hand(side: float, skin: Material, nail: Material, rag: Material) -> Node3D:
	var n := Node3D.new()
	ghost_hands.add_child(n)
	_ell(n, Vector3(0, 0, 0), Vector3(0.038, 0.014, 0.05), skin)   # 마른 손등
	for i in 4:
		var x := side * (-0.028 + i * 0.019)
		var spread := (i - 1.5) * 0.018 * side
		var a := Vector3(x, 0.0, -0.04)
		var m := Vector3(x + spread, -0.006, -0.1 - (0.012 if i == 1 or i == 2 else 0.0))
		var tip := m + Vector3(spread * 0.5, -0.03, -0.04)
		_cap(n, a, m, 0.0085, skin)
		_cap(n, m, tip, 0.0075, skin)
		var fd := (tip - m).normalized()
		_cap(n, tip + fd * 0.004, tip + fd * 0.03 + Vector3(0, -0.014, 0), 0.0045, nail)   # 손톱: 손끝에서 길게 굽어 나온다
	_cap(n, Vector3(-side * 0.035, -0.005, -0.01), Vector3(-side * 0.075, -0.02, -0.06), 0.009, skin)
	var dir := Vector3(side * 0.2, -0.5, 0.65).normalized()
	_cap(n, Vector3(0, 0, 0.035), Vector3(0, 0, 0.035) + dir * 0.28, 0.02, skin)       # 앙상한 팔목
	_seg(n, Vector3(0, 0, 0.035) + dir * 0.22, Vector3(0, 0, 0.035) + dir * 0.85, 0.055, 0.1, rag)  # 해진 소복
	return n

func _update_hands(dt: float, tp: bool) -> void:
	var fp := not tp and hidden_at == null and cam.current
	var human := fp and not ghost_mode
	hand_r.visible = human
	hand_l.visible = human
	ghost_hands.visible = fp and ghost_mode
	var moving := clampf(speed_now / 4.0, 0.0, 1.5)
	if human:
		# 물건을 들면 왼손이 받쳐 들고, 아니면 아래에서 걸음에 맞춰 흔들린다
		var hold := holding_t > 0.0
		var want := Vector3(-0.36, -0.465, -0.7) if hold else Vector3(-0.43, -0.56 + sin(bob_t) * 0.012 * moving, -0.66)
		hand_l.position = hand_l.position.lerp(want, 1.0 - exp(-10.0 * dt))
		hand_l.rotation = Vector3(0.1 if hold else 0.35, 0.15, 0.1 if hold else 0.35)
	if fp and ghost_mode:
		# 창귀: 두 손이 천천히 떨리며 앞을 더듬다가 낚아채면 앞으로 확 뻗는다
		var k := lunge_k
		for i in 2:
			var g: Node3D = ghost_l if i == 0 else ghost_r
			var sd := -1.0 if i == 0 else 1.0
			var tw := sin(hand_t * (1.7 + i * 0.4) + i) * 0.012 + sin(hand_t * 11.0 + i * 3.0) * 0.002
			g.position = Vector3(sd * (0.27 - 0.08 * k), -0.4 + tw + 0.1 * k + sin(bob_t) * 0.01 * moving, -0.6 - 0.32 * k)
			g.rotation = Vector3(0.35 - 0.5 * k, sd * (0.25 - 0.15 * k), sd * -0.2)

## 끝을 두 점에 맞춘 원뿔대(소매)
func _seg(parent: Node3D, a: Vector3, b: Vector3, ra: float, rb: float, mat: Material) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.bottom_radius = ra
	c.top_radius = rb
	c.height = a.distance_to(b)
	c.radial_segments = 14
	c.rings = 1
	m.mesh = c
	m.material_override = mat
	m.transform = Transform3D(_basis_y((b - a).normalized()), (a + b) * 0.5)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)
	return m

## 두 점을 잇는 캡슐(손가락 마디)
func _cap(parent: Node3D, a: Vector3, b: Vector3, r: float, mat: Material) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = a.distance_to(b) + r * 2.0
	c.radial_segments = 10
	c.rings = 3
	m.mesh = c
	m.material_override = mat
	m.transform = Transform3D(_basis_y((b - a).normalized()), (a + b) * 0.5)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)
	return m

func _ell(parent: Node3D, p: Vector3, half: Vector3, mat: Material) -> void:
	var m := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = 1.0
	s.height = 2.0
	s.radial_segments = 14
	s.rings = 8
	m.mesh = s
	m.material_override = mat
	m.transform = Transform3D(Basis.from_scale(half), p)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)

func _box(parent: Node3D, p: Vector3, size: Vector3, mat: Material) -> void:
	var m := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	# 납작한 손바닥: 캡슐을 눕혀 눌렀다
	c.radius = 0.5
	c.height = 1.6
	m.mesh = c
	m.material_override = mat
	m.transform = Transform3D(Basis(Vector3(1, 0, 0), PI / 2).scaled(Vector3(size.x, size.y, size.z / 1.6)), p)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)

static func _basis_y(up: Vector3) -> Basis:
	var ref := Vector3.FORWARD if absf(up.dot(Vector3.FORWARD)) < 0.95 else Vector3.RIGHT
	var x := up.cross(ref).normalized()
	var z := x.cross(up).normalized()
	return Basis(x, up, z)

func forward2() -> Vector2:
	return Vector2(-sin(yaw), -cos(yaw))

func eye_pos() -> Vector3:
	return cam.global_position

## 조준 기준점: 3인칭이어도 머리 자리
func head_pos() -> Vector3:
	return global_position + Vector3(0, eye, 0)
