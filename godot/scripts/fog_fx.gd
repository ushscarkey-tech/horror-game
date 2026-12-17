class_name FogFx
extends Node3D
## 그믐 안개 연출(사람 화면에서만, 규칙과 무관한 내 화면만의 헛것). 웹판 public/fogfx.js와 같은 방식.
##  - 헛것: 안개 끝(8.5~13m)에 창귀 같은 형체가 섰다가, 다가가거나 몇 초 지나면 속삭임과 함께 사라진다
##  - 붉은 눈: 더 먼 안개 속에서 두 눈이 떴다 깜빡이고 감는다
##  - 속삭임과 등 뒤 발소리, 화면 가장자리가 숨 쉬듯 잿빛으로 조여 온다

const PHANTOMS := 3
const EYES := 4

var main: Node3D
var col: MapCol
var k := 0.0
var ph: Array = []
var eyes: Array = []
var next_whisper := 2.0
var next_step := 6.0
var steps_left := 0
var step_t := 0.0
var rng := RandomNumberGenerator.new()
var vig: ColorRect
var t := 0.0

func setup(m: Node3D, c: MapCol) -> void:
	main = m
	col = c
	rng.randomize()
	for i in PHANTOMS:
		var holder := Node3D.new()
		add_child(holder)
		var gm := GhostModel.build(holder)
		holder.visible = false
		ph.append({"n": holder, "cloth": gm["cloth"], "state": "off", "t": 0.0, "life": 0.0, "next": rng.randf_range(1.5, 4.0) + i * 2.5})
	var em := StandardMaterial3D.new()
	em.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	em.albedo_color = Color(1.0, 0.18, 0.1)
	em.emission_enabled = true
	em.emission = Color(1.0, 0.15, 0.08)
	em.emission_energy_multiplier = 4.0
	em.disable_fog = true
	for i in EYES:
		var g := Node3D.new()
		for sx in [-1.0, 1.0]:
			var e := MeshInstance3D.new()
			var sm := SphereMesh.new()
			sm.radius = 0.035
			sm.height = 0.07
			sm.radial_segments = 8
			sm.rings = 4
			e.mesh = sm
			e.material_override = em
			e.position.x = sx * 0.09
			g.add_child(e)
		g.visible = false
		add_child(g)
		eyes.append({"n": g, "state": "off", "t": 0.0, "life": 0.0, "next": rng.randf_range(2.0, 6.0) + i * 1.7})
	# 화면 가장자리
	var layer := CanvasLayer.new()
	layer.layer = 1
	add_child(layer)
	vig = ColorRect.new()
	vig.set_anchors_preset(Control.PRESET_FULL_RECT)
	vig.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Shader.new()
	sh.code = """shader_type canvas_item;
uniform float amt = 0.0;
void fragment() {
	vec2 d = (UV - 0.5) * vec2(1.25, 1.0);
	float r = length(d) * 1.6;
	float a = smoothstep(0.45, 1.05, r);
	COLOR = vec4(mix(vec3(0.47, 0.49, 0.52), vec3(0.16, 0.17, 0.2), smoothstep(0.7, 1.1, r)), a * 0.85 * amt);
}"""
	var mat := ShaderMaterial.new()
	mat.shader = sh
	vig.material = mat
	layer.add_child(vig)

func _free(x: float, y: float) -> bool:
	if x < 2.0 or y < 2.0 or x > col.MAP_SIZE - 2.0 or y > col.MAP_SIZE - 2.0:
		return false
	var p := Vector2(x, y)
	return col.resolve(p, 0.5, true).distance_to(p) < 0.05

func _spot(me: Vector2, yaw: float, rmin: float, rmax: float, front: bool) -> Variant:
	for i in 8:
		var a := yaw + rng.randf_range(-1.2, 1.2) if front else rng.randf_range(0.0, TAU)
		var r := rng.randf_range(rmin, rmax)
		var x := me.x - sin(a) * r
		var y := me.y - cos(a) * r
		if _free(x, y):
			return Vector2(x, y)
	return null

## active: 안개가 낀 동안 사람이고 갇히지·숨지 않았을 때. ghost_d: 가장 가까운 진짜 창귀 거리
func update(dt: float, me: Vector2, yaw: float, active: bool, ghost_d: float) -> void:
	t += dt
	k += ((1.0 if active else 0.0) - k) * (1.0 - exp(-dt * (0.7 if active else 1.5)))
	var on := k > 0.4 and active
	(vig.material as ShaderMaterial).set_shader_parameter("amt", k * (0.75 + 0.25 * sin(t * 1.3)))
	vig.visible = k > 0.01
	# 헛것
	for p in ph:
		var n: Node3D = p["n"]
		if p["state"] == "off":
			n.visible = false
			if not on:
				continue
			p["next"] -= dt
			if p["next"] > 0.0 or ghost_d < 6.0:
				continue
			var s = _spot(me, yaw, 8.5, 13.0, rng.randf() < 0.7)
			if s == null:
				p["next"] = 1.0
				continue
			n.position = Vector3(s.x, 0.1, s.y)
			p["state"] = "in"
			p["t"] = 0.0
			p["life"] = rng.randf_range(2.5, 5.0)
			n.visible = true
		else:
			p["t"] += dt
			var d := Vector2(n.position.x, n.position.z).distance_to(me)
			n.rotation.y = atan2(-(me.x - n.position.x), -(me.y - n.position.z))
			if p["t"] > p["life"] * 0.6 and d > 0.5:
				var dir := (me - Vector2(n.position.x, n.position.z)).normalized()
				n.position += Vector3(dir.x, 0, dir.y) * dt * 0.6
			n.position.y = 0.1 + sin(t * 1.4 + p["life"]) * 0.06
			var a := clampf(p["t"] / 1.6, 0.0, 1.0)
			(p["cloth"] as ShaderMaterial).set_shader_parameter("alpha_mul", a * 0.8)
			if p["t"] > p["life"] or d < 5.5 or not on:
				if d < 7.0 and on:
					main.sfx.play_at("whisperF", n.position + Vector3(0, 1.5, 0), 0.8)
				p["state"] = "off"
				n.visible = false
				p["next"] = rng.randf_range(3.0, 7.0)
	# 붉은 눈
	for e in eyes:
		var g: Node3D = e["n"]
		if e["state"] == "off":
			g.visible = false
			if not on:
				continue
			e["next"] -= dt
			if e["next"] > 0.0:
				continue
			var s = _spot(me, yaw, 13.0, 21.0, rng.randf() < 0.6)
			if s == null:
				e["next"] = 1.0
				continue
			g.position = Vector3(s.x, rng.randf_range(0.5, 1.75), s.y)
			g.rotation.y = atan2(-(me.x - s.x), -(me.y - s.y))
			e["state"] = "on"
			e["t"] = 0.0
			e["life"] = rng.randf_range(1.6, 3.4)
			g.visible = true
		else:
			e["t"] += dt
			var d := Vector2(g.position.x, g.position.z).distance_to(me)
			if e["t"] > e["life"] or d < 9.0 or not on:
				e["state"] = "off"
				g.visible = false
				e["next"] = rng.randf_range(2.5, 6.0)
				continue
			var open := minf(1.0, e["t"] / 0.3) * minf(1.0, (e["life"] - e["t"]) / 0.25)
			var blink := 0.1 if absf(e["t"] - e["life"] * 0.5) < 0.08 else 1.0
			g.scale = Vector3(1.0, maxf(0.05, open * blink), 1.0)
	# 속삭임, 등 뒤 발소리
	if on:
		next_whisper -= dt
		if next_whisper <= 0.0:
			next_whisper = rng.randf_range(3.0, 6.5)
			var a2 := rng.randf_range(0.0, TAU)
			var r2 := rng.randf_range(3.0, 8.0)
			main.sfx.play_at("whisperF", Vector3(me.x + cos(a2) * r2, 1.5, me.y + sin(a2) * r2), rng.randf_range(0.5, 0.8))
		next_step -= dt
		if next_step <= 0.0:
			next_step = rng.randf_range(7.0, 12.0)
			steps_left = 2 + (1 if rng.randf() < 0.5 else 0)
			step_t = 0.0
		if steps_left > 0:
			step_t -= dt
			if step_t <= 0.0:
				step_t = 0.52
				var rr := 2.0 + steps_left * 0.8
				main.sfx.play_at("ghostStep", Vector3(me.x + sin(yaw) * rr, 0.1, me.y + cos(yaw) * rr), 0.6)
				steps_left -= 1
	else:
		next_whisper = 1.5
		next_step = 5.0
		steps_left = 0

func reset() -> void:
	k = 0.0
	for p in ph:
		p["state"] = "off"
		p["n"].visible = false
	for e in eyes:
		e["state"] = "off"
		e["n"].visible = false
	vig.visible = false
