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
		model = holder
	else:
		model = _human()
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

func _human() -> Node3D:
	# 도포를 입고 갓을 쓴 사람, 손에 청사초롱
	var n := Node3D.new()
	var robe := MeshInstance3D.new()
	robe.mesh = Geo.lathe([[0.0, 1.5], [0.17, 1.48], [0.22, 1.35], [0.2, 1.0], [0.27, 0.45], [0.33, 0.05], [0.0, 0.05]], 18)
	robe.material_override = Mat.surface("dopo", Color("#d6d2c4"), Color("#8f8b80"), 3.0, 0.3, 0.95)
	n.add_child(robe)
	var belt := MeshInstance3D.new()
	var bc := CylinderMesh.new()
	bc.top_radius = 0.215
	bc.bottom_radius = 0.215
	bc.height = 0.05
	belt.mesh = bc
	belt.material_override = Mat.simple("belt", Color("#4a2a6a"))
	belt.position.y = 1.18
	n.add_child(belt)
	var head := MeshInstance3D.new()
	var hs := SphereMesh.new()
	hs.radius = 0.11
	hs.height = 0.25
	head.mesh = hs
	head.material_override = Mat.simple("skin_h", Color("#c09a7a"), 0.7)
	head.position.y = 1.62
	n.add_child(head)
	var brim := MeshInstance3D.new()
	var br := CylinderMesh.new()
	br.top_radius = 0.3
	br.bottom_radius = 0.3
	br.height = 0.01
	brim.mesh = br
	var gat := StandardMaterial3D.new()
	gat.albedo_color = Color(0.03, 0.03, 0.03, 0.85)
	gat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gat.roughness = 0.6
	brim.material_override = gat
	brim.position.y = 1.7
	n.add_child(brim)
	var crown := MeshInstance3D.new()
	var cr := CylinderMesh.new()
	cr.top_radius = 0.085
	cr.bottom_radius = 0.1
	cr.height = 0.16
	crown.mesh = cr
	crown.material_override = gat
	crown.position.y = 1.79
	n.add_child(crown)
	var lan := MeshInstance3D.new()
	lan.mesh = Geo.lathe([[0.0, 0.0], [0.07, 0.0], [0.1, 0.08], [0.1, 0.18], [0.07, 0.24], [0.0, 0.24]], 10)
	lan.material_override = Mat.simple("chorong_red", Color("#8a1f1f"), 0.7, 0.0, Color("#ff3a20"), 0.45)
	lan.position = Vector3(0.3, 0.85, -0.25)
	n.add_child(lan)
	lantern_light = OmniLight3D.new()
	lantern_light.light_color = Color("#ffc38a")
	lantern_light.light_energy = 1.3
	lantern_light.omni_range = 8.0
	lantern_light.light_volumetric_fog_energy = 0.6
	lantern_light.position = Vector3(0.3, 1.0, -0.25)
	# 사람이 많을 때 먼 등불 빛까지 계산하지 않게
	lantern_light.distance_fade_enabled = true
	lantern_light.distance_fade_begin = 30.0
	lantern_light.distance_fade_length = 8.0
	n.add_child(lantern_light)
	return n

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
	position = position.lerp(target, 1.0 - exp(-12.0 * dt))
	rotation.y = lerp_angle(rotation.y, target_yaw, 1.0 - exp(-10.0 * dt))
	if role == "human" and model:
		model.scale.y = lerpf(model.scale.y, 0.68 if crouch else 1.0, 0.2)
	if role == "ghost":
		model.position.y = 0.15 + sin(t * 1.4) * 0.08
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
		# 둔갑이 풀린 순간: 2초 동안 또렷하게
		unmask_t += dt
		if unmask_t < 2.0 and cloth_mat:
			cloth_mat.set_shader_parameter("alpha_mul", 1.0)
