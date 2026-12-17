class_name Player
extends Node3D
## 1인칭 사람. 움직임은 원작과 같은 2D 충돌(MapCol)을 쓴다.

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

var jail_clamp := Callable()   # 갇혔을 때 위치를 굴 안에 두는 함수(같이 하기)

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
	var target_eye: float = C.EYE_HEIGHT_CROUCH if crouching else (2.05 if ghost_mode else C.EYE_HEIGHT)
	eye = lerpf(eye, target_eye, 0.2)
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

func forward2() -> Vector2:
	return Vector2(-sin(yaw), -cos(yaw))

func eye_pos() -> Vector3:
	return cam.global_position
