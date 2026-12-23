class_name Avatar
extends Node3D
## 다른 참가자 모습(웹에서 들어온 사람도 똑같이 보인다). 서버 스냅샷 위치를 부드럽게 따라간다.

var id := ""
var pname := ""
var role := "human"
var target := Vector3.ZERO
var target_yaw := 0.0
var has_pos := false
var hidden_now := false
var jailed := false
var crouch := false
var model: Node3D
var cloth_mat: ShaderMaterial
var label: Label3D
var lantern_light: OmniLight3D
var t := 0.0
var rig: HumanRig
var ghost_anim: GhostAnim
var carrying := false      # 물건을 들었다(online이 매 프레임 채운다)
var manual := false        # 내 몸(3인칭): 움직임을 player.gd가 직접 준다
var speed := 0.0
var last_pos := Vector3.INF
var hit_t := 99.0   # 돌에 맞은 뒤 지난 시간
var lunge_t := 99.0 # 낚아채기 뒤 지난 시간
var unmask_t := 99.0 # 둔갑이 풀린 뒤 지난 시간
var pitch := 0.0
var away := false
var spectated := false  # 갇힌 사람이 이 사람 시점으로 보는 중(몸은 숨긴다)

func setup(pid: String, n: String, r: String, show_name: bool) -> void:
	id = pid
	pname = n
	role = r
	if role == "ghost":
		var holder := Node3D.new()
		add_child(holder)
		var gm := GhostModel.build(holder)
		cloth_mat = gm["cloth"]
		ghost_anim = gm["root"]
		model = holder
	else:
		model = _human(n)
		add_child(model)
	label = Label3D.new()
	label.text = n
	label.font_size = 40
	label.pixel_size = 0.006
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position.y = 2.15 if role == "human" else 2.6
	label.modulate = Color(0.95, 0.9, 0.8, 0.85)
	label.outline_size = 6
	label.no_depth_test = false
	label.fixed_size = false
	label.visible = show_name
	add_child(label)
	visible = false

## 옷차림은 보이는 이름으로 정한다(둔갑한 창귀도 빌린 이름의 옷차림)
func _human(n := "") -> HumanRig:
	rig = HumanRig.new()
	rig.setup(n)
	lantern_light = rig.light
	return rig

func apply(e: Dictionary) -> void:
	hidden_now = e.has("h")
	jailed = e.has("j")
	crouch = e.has("cr")
	if e.has("x"):
		target = Vector3(e["x"], float(e.get("z", 0.0)), e["y"])
		# 처음 보이거나 순간이동(잡혀서 굴로, 구출, 숨었다 나옴)이면 미끄러지지 않고 바로 옮긴다
		if not has_pos or Vector2(position.x, position.z).distance_to(Vector2(target.x, target.z)) > 6.0:
			position = target
		has_pos = true
	elif role == "ghost":
		# 위치를 안 보내 줌(둔갑 중): 다시 나타나면 미끄러지지 않고 바로 그 자리에
		has_pos = false
	target_yaw = float(e.get("yaw", 0.0))
	pitch = float(e.get("pi", 0.0))
	away = e.has("a")
	visible = has_pos and not hidden_now and not away and e.has("x") and not spectated
	if role == "ghost" and e.get("hit", 0) == 2:
		model.rotation.z = sin(t * 30.0) * 0.1

func _process(dt: float) -> void:
	t += dt
	if not manual:
		position = position.lerp(target, 1.0 - exp(-12.0 * dt))
		rotation.y = lerp_angle(rotation.y, target_yaw, 1.0 - exp(-10.0 * dt))
		if last_pos != Vector3.INF:
			var d := Vector2(position.x - last_pos.x, position.z - last_pos.z).length() / maxf(dt, 0.001)
			speed = lerpf(speed, d if d < 12.0 else 0.0, 1.0 - exp(-10.0 * dt))
		last_pos = position
		if rig and visible:
			rig.animate(t, dt, {"v": speed, "run": speed > 5.2, "crouch": crouch, "jailed": jailed, "carry": carrying, "air": position.y})
	if role == "ghost":
		model.position.y = 0.15 + sin(t * 1.4) * 0.08
		ghost_anim.reach = 0.0
		# 돌에 맞으면 뒤로 젖혀졌다가 돌아온다
		hit_t += dt
		var stag := maxf(0.0, 1.0 - hit_t / 1.2)
		model.rotation.x = -0.35 * stag + sin(t * 25.0) * 0.05 * stag
		# 낚아채기: 몸이 앞으로 확 쏠렸다 돌아온다(0.55초)
		lunge_t += dt
		model.position.z = 0.0
		if lunge_t < 0.55:
			var k := lunge_t / 0.14 if lunge_t < 0.14 else 1.0 - (lunge_t - 0.14) / 0.41
			model.rotation.x += 0.45 * k
			model.position.z = -0.6 * k
			ghost_anim.reach = k
		# 둔갑이 풀린 순간: 2초 동안 또렷하게
		unmask_t += dt
		if unmask_t < 2.0 and cloth_mat:
			cloth_mat.set_shader_parameter("alpha_mul", 1.0)
