class_name FpHands
extends Node3D
## 1인칭 손(웹 v2 hands.js와 같은 모양과 동작). 카메라 자식.
## 사람: 오른손에 청사초롱, 왼손은 물건을 들거나 돌을 겨눌 때 올라온다. 창귀: 잿빛 손톱 손 둘.
## 벽에 묻히지 않게 작게 만들어 눈 가까이 둔다(보이는 크기는 같다).

const S := 0.42

var human: Node3D
var ghost: Node3D
var r_arm: Node3D
var r_wrist: Node3D
var l_arm: Node3D
var l_wrist: Node3D
var l_open: MeshInstance3D
var l_fist: MeshInstance3D
var stone: MeshInstance3D
var stick: Node3D
var lamp: Node3D
var claws := []
var mat: ShaderMaterial
var hold := Transform3D()     # 든 물건 자리(카메라 기준)
var k_carry := 0.0
var k_aim := 0.0
var k_act := 0.0
var k_mv := 0.0
var k_run := 0.0
var k_air := 0.0
var throw_t := 9.0
var sx := 0.0
var sy := 0.0
var sw := 0.0
var sw_v := 0.0
var last_yaw := INF
var last_pitch := 0.0
var t := 0.0

func _mi(p: Node3D, n: String, m: Material) -> MeshInstance3D:
	var o := MeshInstance3D.new()
	o.mesh = Kit.mesh(n)
	if m:
		o.material_override = m
	o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	o.extra_cull_margin = 2.0
	o.lod_bias = 100.0
	p.add_child(o)
	return o

## 소매와 손 사이 손목
func _wrist(p: Node3D) -> void:
	var st := SurfaceTool.new()
	st.append_from(Kit.cyl(0.029, 0.025, 0.2, 14, false), 0, Transform3D.IDENTITY)
	var a := st.commit_to_arrays()
	var n: int = a[Mesh.ARRAY_VERTEX].size()
	var uv2 := PackedVector2Array()
	uv2.resize(n)
	uv2.fill(Vector2(4, 0))   # 살색 자리
	var col := PackedColorArray()
	col.resize(n)
	col.fill(Color.WHITE)
	a[Mesh.ARRAY_TEX_UV2] = uv2
	a[Mesh.ARRAY_COLOR] = col
	var am := ArrayMesh.new()
	am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	var o := MeshInstance3D.new()
	o.mesh = am
	o.material_override = mat
	o.position.y = 0.08
	o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.add_child(o)

func _n(p: Node3D) -> Node3D:
	var o := Node3D.new()
	p.add_child(o)
	return o

func setup(pname := "") -> void:
	for c in get_children():
		c.free()
	scale = Vector3.ONE * S
	var lk := HumanRig.look(pname)
	mat = ShaderMaterial.new()
	mat.shader = load("res://shaders/v2/fp.gdshader")
	for k in ["coat", "skin", "cuff"]:
		mat.set_shader_parameter(k, lk[k])
	var w := "w" if lk["wide"] else "n"
	human = _n(self)
	r_arm = _n(human)
	r_wrist = _n(r_arm)
	_mi(r_arm, "fp_sleeve_%s_r" % w, mat)
	_wrist(r_arm)
	_mi(r_wrist, "fp_hand_r", mat).scale = Vector3.ONE * 1.02
	stick = _n(r_wrist)
	stick.position = Vector3(-0.022, -0.088, 0)
	stick.rotation.y = 0.2
	_mi(stick, "fp_stick", mat)
	lamp = _n(stick)
	lamp.position = Vector3(0, -0.012, -0.262)
	lamp.scale = Vector3.ONE * 0.62
	var lm := _mi(lamp, "lantern", null)
	lm.set_surface_override_material(0, HumanRig.silk())
	lm.set_surface_override_material(1, Kit.flat(Color("#1c130c"), 0.7))
	# 등불 둘레 빛 번짐
	var g := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(1.15, 1.15)
	g.mesh = q
	var gm := StandardMaterial3D.new()
	gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	gm.albedo_texture = Kit.tex("glow.webp")
	gm.albedo_color = Color(1.0, 0.6, 0.28, 0.3)
	gm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	gm.billboard_keep_scale = true
	gm.disable_fog = true
	g.material_override = gm
	g.position.y = -0.2
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	lamp.add_child(g)
	l_arm = _n(human)
	l_wrist = _n(l_arm)
	_mi(l_arm, "fp_sleeve_%s_l" % w, mat)
	_wrist(l_arm)
	l_open = _mi(l_wrist, "fp_hand_l_open", mat)
	l_fist = _mi(l_wrist, "fp_hand_l_fist", mat)
	stone = _mi(l_wrist, "fp_stone", mat)
	stone.position = Vector3(0.03, -0.1, 0)
	ghost = _n(self)
	var gmat := ShaderMaterial.new()
	gmat.shader = mat.shader
	gmat.set_shader_parameter("ghost", true)
	gmat.set_shader_parameter("gain", 0.55)
	claws = []
	for i in 2:
		var c := _n(ghost)
		_mi(c, "fp_claw_r" if i else "fp_claw_l", gmat)
		claws.append(c)
	human.visible = false
	ghost.visible = false

static func _yxz(x: float, y: float, z: float) -> Basis:
	return Basis.from_euler(Vector3(x, y, z), EULER_ORDER_YXZ)

static func _ease(x: float) -> float:
	x = clampf(x, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)

func throw_now() -> void:
	throw_t = 0.0

## s: bob, moving, run, yaw, pitch, carry, aim, act, air, lunge
func update(dt: float, s: Dictionary) -> void:
	t += dt
	var m := func(r: float) -> float: return 1.0 - exp(-dt * r)
	var yaw: float = s["yaw"]
	var pitch: float = s["pitch"]
	if last_yaw == INF:
		last_yaw = yaw
		last_pitch = pitch
	var dy := wrapf(yaw - last_yaw, -PI, PI)
	var dp := pitch - last_pitch
	last_yaw = yaw
	last_pitch = pitch
	# 고개를 돌리면 손이 조금 늦게 따라온다
	sx = clampf(lerpf(sx + dy * 0.12, 0.0, m.call(9.0)), -0.09, 0.09)
	sy = clampf(lerpf(sy - dp * 0.1, 0.0, m.call(9.0)), -0.07, 0.07)
	k_mv = lerpf(k_mv, 1.0 if s["moving"] else 0.0, m.call(8.0))
	k_run = lerpf(k_run, 1.0 if s["run"] else 0.0, m.call(7.0))
	k_air = lerpf(k_air, 1.0 if s["air"] else 0.0, m.call(10.0))
	var bob: float = s["bob"]
	var bx := sin(bob * 0.9) * 0.013 * k_mv * (1.0 + k_run)
	var by := -absf(cos(bob * 0.9)) * 0.014 * k_mv * (1.0 + k_run)
	position = Vector3(sx + bx, sy + by + sin(t * 1.4) * 0.003 + 0.03 * k_air, 0) * S
	if ghost.visible:
		var L: float = s["lunge"]
		for i in 2:
			var q := 1.0 if i else -1.0
			var w := sin(t * 0.9 + i * 2.0) * 0.012
			claws[i].transform = Transform3D(_yxz(lerpf(1.75, 2.0, L) + w, q * lerpf(0.25, 0.1, L), q * lerpf(0.45, 0.2, L)),
				Vector3(q * lerpf(0.36, 0.19, L), lerpf(-0.4, -0.13, L) + w, lerpf(-0.6, -0.82, L)))
		return
	k_carry = lerpf(k_carry, 1.0 if s["carry"] else 0.0, m.call(7.0))
	k_aim = lerpf(k_aim, 1.0 if s["aim"] else 0.0, m.call(12.0))
	k_act = lerpf(k_act, 1.0 if s["act"] else 0.0, m.call(9.0))
	throw_t += dt
	r_arm.transform = Transform3D(_yxz(1.78, 0.28, -0.1), Vector3(0.37, -0.375 - 0.03 * k_run, -0.55 + 0.03 * k_run))
	r_wrist.rotation.x = -0.62
	var d2 := minf(dt, 0.05)
	sw_v += (-sw * 40.0 - sw_v * 3.0 + sin(bob * 0.9) * 5.0 * k_mv + dy * 60.0) * d2
	sw = clampf(sw + sw_v * d2, -0.5, 0.5)
	lamp.basis = (Basis(Vector3.RIGHT, -(1.78 - 0.62)) * Basis(Vector3.BACK, sw * 0.5 - 0.1) * Basis(Vector3.UP, 0.4)).scaled_local(Vector3.ONE * 0.62)
	# 왼손
	var th := 0.0
	if throw_t < 0.42:
		th = sin(minf(1.0, throw_t / 0.3) * PI * 0.75) * (1.0 - _ease((throw_t - 0.28) / 0.14))
	var up := maxf(maxf(k_carry * (1.0 - k_aim), k_aim), maxf(k_act, 1.0 if th > 0.0 else 0.0))
	var fist: bool = s["aim"] or throw_t < 0.12 or (k_carry > 0.5 and not s["act"])
	l_fist.visible = fist
	l_open.visible = not fist
	stone.visible = s["aim"]
	var work := sin(t * 7.0) * 0.02 * k_act
	var x := lerpf(lerpf(-0.33, -0.3, k_aim), -0.15, k_act * (1.0 - k_aim)) + 0.2 * th
	var y := lerpf(-0.75, -0.33, _ease(up)) + 0.17 * k_aim + (0.06 + work) * k_act + 0.12 * th
	var z := -0.55 + 0.12 * k_aim - (0.12 - work) * k_act - 0.3 * th
	l_arm.transform = Transform3D(_yxz(lerpf(1.75, 2.5, k_aim) - 0.9 * th, -0.25, 0.35 + 0.8 * k_act), Vector3(x, y, z))
	l_wrist.rotation.x = -0.35 + 0.3 * sin(t * 7.0 + 1.0) * k_act
	l_arm.visible = up > 0.02
	hold = Transform3D(Basis.from_euler(Vector3(0.12, 0.5, 0.06)).scaled(Vector3.ONE * 0.4), position + Vector3(-0.25, lerpf(-0.7, -0.29, _ease(k_carry * (1.0 - k_aim))) + work, -0.66) * S)
	mat.set_shader_parameter("lamp_view", transform * (human.transform * (r_arm.transform * (r_wrist.transform * (stick.transform * (lamp.transform * Vector3(0, -0.2, 0)))))))
