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
var hands: FpHands
var look_name := ""
var holding_t := 0.0        # >0 이면 물건을 들고 있다(main/online이 매 프레임 채운다)
var aim_t := 0.0            # >0 이면 돌을 겨누는 중
var act_t := 0.0            # >0 이면 무언가를 하는 중(줍기, 의식, 금줄 고치기)
var lunge_k := 0.0          # 창귀 낚아채기 몸짓(0~1)

signal footstep(loud: float)

func _ready() -> void:
	cam = Camera3D.new()
	cam.fov = 72
	cam.near = 0.05
	cam.far = 900
	add_child(cam)
	_make_lantern()
	carry_node = Node3D.new()
	cam.add_child(carry_node)
	hands = FpHands.new()
	cam.add_child(hands)
	hands.setup(look_name)

func _make_lantern() -> void:
	# 등불 빛이 나오는 자리. 청사초롱 모양은 손(FpHands)과 몸(HumanRig)이 그린다
	lantern = Node3D.new()
	lantern.position = Vector3(0.4, -0.44, -0.85)
	cam.add_child(lantern)
	lantern_light = OmniLight3D.new()
	lantern_light.light_color = Color("#ffc38a")
	lantern_light.light_energy = 1.6
	lantern_light.omni_range = C.LANTERN_RADIUS
	lantern_light.omni_attenuation = 1.1
	lantern_light.shadow_enabled = true
	lantern_light.shadow_bias = 0.08
	lantern_light.light_volumetric_fog_energy = 0.6
	lantern_light.position = Vector3(0.025, 0.025, 0.05)
	lantern_light.shadow_caster_mask = 0xFFFFF & ~2   # 내 몸은 내 등불에 그림자를 만들지 않는다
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
	holding_t = maxf(0.0, holding_t - dt)
	aim_t = maxf(0.0, aim_t - dt)
	act_t = maxf(0.0, act_t - dt)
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
		body.manual = true
		body.setup("me", look_name, want_role, false)
		if body.rig:
			body.rig.mesh.layers = 2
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
	body.position = Vector3.ZERO
	body.rotation.y = yaw
	if body.rig == null:
		return
	body.rig.animate(body.t, get_process_delta_time(), {"v": speed_now, "run": running and speed_now > 0.4, "crouch": crouching, "carry": holding_t > 0.0, "air": h})
	# 내 등불 빛과 든 물건을 몸의 손 자리로 옮긴다
	var bx := Transform3D(Basis(Vector3.UP, yaw), global_position)
	lantern.global_transform = Transform3D(bx.basis, bx * body.rig.lamp_at - bx.basis * lantern_light.position)
	carry_node.global_transform = bx * body.rig.carry

# ------------------------------------------------------------------ 1인칭 손

## 내 이름으로 옷차림을 정한다(남이 보는 내 모습과 같다)
func set_look(n: String) -> void:
	if n == look_name and hands.human:
		return
	look_name = n
	hands.setup(n)
	if body:
		body.queue_free()
		body = null

func throw_now() -> void:
	hands.throw_now()

func _update_hands(dt: float, tp: bool) -> void:
	var fp := not tp and hidden_at == null and cam.current
	hands.human.visible = fp and not ghost_mode
	hands.ghost.visible = fp and ghost_mode
	if not fp:
		return
	hands.update(dt, {"bob": bob_t * 1.11, "moving": speed_now > 0.4, "run": running and speed_now > 0.4, "yaw": yaw, "pitch": pitch,
		"carry": holding_t > 0.0, "aim": aim_t > 0.0, "act": act_t > 0.0, "air": h > 0.05, "lunge": lunge_k})
	if not ghost_mode:
		carry_node.transform = hands.hold


func forward2() -> Vector2:
	return Vector2(-sin(yaw), -cos(yaw))

func eye_pos() -> Vector3:
	return cam.global_position

## 조준 기준점: 3인칭이어도 머리 자리
func head_pos() -> Vector3:
	return global_position + Vector3(0, eye, 0)
