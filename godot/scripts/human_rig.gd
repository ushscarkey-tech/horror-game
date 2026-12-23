class_name HumanRig
extends Node3D
## 사람 모습(웹 v2 human.js와 같은 모델과 동작). 옷차림은 보이는 이름으로 정한다.
## 걷기, 뛰기, 앉기, 뜀, 등불 흔들림, 물건 들기. 등불 빛은 light 하나.

const COATS := ["e2dccd", "b9c7bd", "c9bfae", "a9b3c4", "d8c8ae", "c4b7bd", "9fb0a6", "d2cdc4"]
const VESTS := ["3c4a66", "5a3a34", "3f5146", "54483a", "4a3f58", "6a5638"]
const PANTS := ["d6cfbf", "c6bfb0", "b8b4ac"]
const SKINS := ["cea07c", "bc8c68", "d6ac8a", "b28262"]

var skel: Skeleton3D
var mesh: MeshInstance3D
var light: OmniLight3D
var carry := Transform3D()      # 왼손에 드는 물건 자리(이 노드 기준)
var lamp_at := Vector3(0.18, 0.8, -0.5)
var b := {}
var sn := 0.0
var ph := 0.0
var breath := 0.0
var gait := 0.0
var run_k := 0.0
var crouch_k := 0.0
var carry_k := 0.0
var sway := 0.0
var sway_v := 0.0
var tail := [0.0, 0.0]
var has_tail := false

static func hash_name(s: String) -> int:
	var h := 2166136261
	for i in s.length():
		h = ((h ^ s.unicode_at(i)) * 16777619) & 0xFFFFFFFF
	return h

static func look(n: String) -> Dictionary:
	var h := hash_name(n)
	var kind := (h >> 3) % 3
	var vest := Color(VESTS[(h >> 11) % VESTS.size()])
	var face := (h >> 18) % 4
	return {"h": h, "kind": kind, "coat": Color(COATS[(h >> 6) % COATS.size()]), "vest": vest, "pants": Color(PANTS[(h >> 15) % PANTS.size()]),
		"face": face, "skin": Color(SKINS[face]), "cuff": vest if kind == 1 else Color("ece7da"), "wide": kind == 0}

static func silk() -> StandardMaterial3D:
	var key := "human_silk"
	if Kit._c.has(key):
		return Kit._c[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = Kit.tex("silk.jpg")
	m.albedo_color = Color(1.1, 1.1, 1.1)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	Kit._c[key] = m
	return m

func setup(n: String) -> void:
	var lk := look(n)
	skel = (load("res://models/v2/human%d.scn" % lk["kind"]) as PackedScene).instantiate()
	add_child(skel)
	mesh = skel.get_node("Mesh")
	var cloth := Kit.shader("human_cloth", "human", {"tex": Kit.tex("linen.jpg"), "base": Color("#86837e"), "rep": Vector2(2, 2)})
	var plain := Kit.shader("human_plain", "human", {"base": Color("#908a84")})
	for s in mesh.mesh.get_surface_count():
		var m: Material
		match mesh.mesh.surface_get_name(s):
			"cloth":
				m = cloth
			"plain":
				m = plain
			"face":
				m = _face(lk["face"])
			"gat":
				m = _gat()
			"straw":
				m = Kit.photo("thatch", Color("#c8ac74"), Vector2(2, 2), 1.0, true)
			"silk":
				m = silk()
			_:
				m = Kit.flat(Color("#1c130c"), 0.7)
		mesh.set_surface_override_material(s, m)
	for k in ["coat", "vest", "pants", "skin", "cuff"]:
		mesh.set_instance_shader_parameter(k, lk[k])
	mesh.custom_aabb = AABB(Vector3(-0.9, -0.1, -0.9), Vector3(1.8, 2.2, 1.8))
	for i in skel.get_bone_count():
		b[skel.get_bone_name(i)] = i
	has_tail = b.has("tail_l")
	ph = (int(lk["h"]) % 100) / 16.0
	breath = (int(lk["h"]) % 63) / 10.0
	light = OmniLight3D.new()
	light.light_color = Color("#ffc38a")
	light.light_energy = 1.3
	light.omni_range = 8.0
	light.light_volumetric_fog_energy = 0.6
	light.position = Vector3(0.3, 1.0, -0.25)
	# 사람이 많을 때 먼 등불 빛까지 계산하지 않게
	light.distance_fade_enabled = true
	light.distance_fade_begin = 30.0
	light.distance_fade_length = 8.0
	add_child(light)
	animate(0.0, 0.016, {})

static func _face(i: int) -> StandardMaterial3D:
	var key := "face%d" % i
	if not Kit._c.has(key):
		var m := StandardMaterial3D.new()
		m.albedo_texture = Kit.tex("face%d.jpg" % i)
		m.albedo_color = Color("#b4aea8")
		m.roughness = 0.8
		m.metallic_specular = 0.25
		Kit._c[key] = m
	return Kit._c[key]

static func _gat() -> StandardMaterial3D:
	if not Kit._c.has("gat"):
		var m := StandardMaterial3D.new()
		m.albedo_texture = Kit.tex("gat.webp")
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		m.roughness = 0.7
		Kit._c["gat"] = m
	return Kit._c["gat"]

func _r(bone: String, x: float, y := 0.0, z := 0.0) -> void:
	skel.set_bone_pose_rotation(b[bone], Basis.from_euler(Vector3(x, y, z), EULER_ORDER_XYZ).get_rotation_quaternion())

## s: v(속도), run, crouch, carry, jailed, air
func animate(t: float, dt: float, s: Dictionary) -> void:
	var v := minf(8.0, s.get("v", 0.0))
	var rn: bool = s.get("run", false)
	var k := func(r: float) -> float: return 1.0 - exp(-dt * r)
	gait += ((minf(1.0, 0.45 + v / 5.0) if v > 0.25 else 0.0) - gait) * k.call(9.0)
	run_k += ((1.0 if rn else 0.0) - run_k) * k.call(7.0)
	crouch_k += ((1.0 if s.get("crouch", false) else 0.0) - crouch_k) * k.call(10.0)
	carry_k += ((1.0 if s.get("carry", false) else 0.0) - carry_k) * k.call(7.0)
	ph += dt * v * (1.75 if rn else 2.15)
	var g := gait
	var R := run_k
	var C := crouch_k
	var K := carry_k
	sn = sin(ph)
	var cs := cos(ph)
	var br := sin(t * 1.5 + breath)
	var jail := 1.0 if s.get("jailed", false) else 0.0
	var air := 1.0 if float(s.get("air", 0.0)) > 0.05 else 0.0
	var amp := (0.52 + R * 0.38) * g * (1.0 - C * 0.35)
	var rx := -(0.05 * g + 0.17 * R)
	skel.position = Vector3(0, -0.27 * C - 0.5 * jail + absf(cs) * 0.035 * g * (1.0 + R) - 0.02 * g + br * 0.002, 0)
	skel.basis = Basis.from_euler(Vector3(rx, sn * 0.05 * g, sn * 0.022 * g), EULER_ORDER_XYZ)
	for i in 2:
		var q := 1.0 if i else -1.0
		var sd := "_r" if i else "_l"
		var w := sn * q
		var lift := maxf(0.0, cs * -q)
		var fold := 0.95 * C + 1.5 * jail + 0.7 * air
		_r("hip" + sd, -w * amp + fold * (1.0 if jail else 0.82) + R * 0.1 * g, 0.0, q * (0.02 + 0.07 * C + 0.1 * jail))
		_r("knee" + sd, -(0.1 * g + lift * (0.75 + R * 0.75) * g + fold * (1.45 if jail else 1.55)))
		if has_tail:
			tail[i] += ((-w * amp * 0.62 + fold * 0.55 + R * g * -0.22) - tail[i]) * k.call(12.0)
			_r("tail" + sd, tail[i], 0.0, q * (0.015 + 0.05 * g + 0.06 * C))
			skel.set_bone_pose_scale(b["tail" + sd], Vector3(1, 1.0 - 0.3 * C - 0.35 * jail, 1))
	var cx := -(0.03 + 0.34 * C + 0.28 * jail)
	_r("chest", cx, -sn * 0.09 * g)
	_r("neck", 0.03 + 0.26 * C + 0.1 * g * R + 0.1 * jail, sin(t * 0.37 + breath) * 0.12 * (1.0 - g))
	# 오른팔: 등불을 앞으로 내민다. 왼팔: 흔들거나 물건을 안는다
	var rs := 0.5 + sn * 0.06 * g - 0.12 * C + br * 0.012
	var re := 1.0 + 0.35 * R * g
	_r("sh_r", rs, 0.0, 0.13)
	_r("el_r", re, 0.0, -0.06)
	var sw := -sn * (0.5 + R * 0.45) * g
	_r("sh_l", sw * (1.0 - K) + 0.55 * K + 0.35 * C, 0.0, -0.12 + 0.12 * K)
	_r("el_l", (0.28 + (0.95 * R + 0.15) * g) * (1.0 - K) + 1.15 * K, 0.0, 0.06 + 0.25 * K)
	# 초롱은 늘 아래로 늘어지고, 걸음에 따라 흔들린다
	var sd2 := minf(dt, 0.05)
	sway_v += (-sway * 38.0 - sway_v * 2.4 + sn * v * 2.2) * sd2
	sway = clampf(sway + sway_v * sd2, -0.6, 0.6)
	_r("hand_r", -(rx + cx + rs + re) + 0.18, 0.0, -0.07)
	_r("lamp", -0.18 + sway, 0.0, sn * 0.1 * g)
	lamp_at = skel.transform * (skel.get_bone_global_pose(b["lamp"]) * Vector3(0, -0.2, 0))
	light.position = lamp_at
	if K > 0.01:
		carry = Transform3D(Basis(), skel.transform * (skel.get_bone_global_pose(b["hand_l"]) * Vector3(0.05, -0.08, -0.02)) + Vector3(0.05, 0.02, -0.1))
