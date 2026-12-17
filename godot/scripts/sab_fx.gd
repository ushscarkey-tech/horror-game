class_name SabFx
extends Node3D
## 사보타지와 돌 던지기 화면 효과. 혼자 모드와 같이 하기(온라인)가 같이 쓴다.
## - 금줄: 당산나무 둘레와 마을 어귀 장승 사이에 걸린 새끼줄. 끊기면 떨어지고 그 자리가 붉게 깜빡인다.
## - 도깨비불: 진짜 도구와 똑같이 생긴 가짜. 가까이 가면 푸르게 흔들린다.
## - 돌: T를 누르는 동안 예상 궤도 점, 던지면 포물선으로 날아간다.

const C := preload("res://scripts/config.gd")
const WISP_KEYS := ["soegarak", "maesil", "siru"]

var col: MapCol
var rope_up: Array[Node3D] = []      # 걸린 금줄
var rope_down: Array[Node3D] = []    # 끊겨 늘어진 금줄
var marks: Array[Node3D] = []        # 금줄 자리 표시(끊긴 동안)
var gj_active := false
var gj_held := [false, false]
var wisps: Array[Node3D] = []
var wisp_on := [false, false, false]
var aim_mm: MultiMeshInstance3D
var stones: Array = []   # {node, pts, t, on_land: Callable}
var t := 0.0

var dangsan_rope: Node3D
var rope_a := Vector3(54, 2.25, 111.8)    # 장승 사이 금줄 두 끝(맵 크기마다 다시 정함)
var rope_b := Vector3(62, 2.25, 111.8)
var dangsan_at := Vector3(50, 0.05, 69)

func setup(c: MapCol, dangsan: Node3D, sem: Dictionary = {}) -> void:
	_build_map_parts(c, dangsan, sem)
	for i in C.WISP_COUNT:
		var w := ToolModels.make(WISP_KEYS[i % WISP_KEYS.size()])
		var blue := OmniLight3D.new()
		blue.name = "Blue"
		blue.light_color = Color("#6fa8ff")
		blue.light_energy = 0.0
		blue.omni_range = 2.2
		blue.position.y = 0.5
		w.add_child(blue)
		w.visible = false
		add_child(w)
		wisps.append(w)
	# 조준 점
	aim_mm = MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var sp := SphereMesh.new()
	sp.radius = 0.045
	sp.height = 0.09
	sp.radial_segments = 6
	sp.rings = 3
	mm.mesh = sp
	mm.instance_count = 40
	aim_mm.multimesh = mm
	aim_mm.material_override = Mat.simple("aim_dot", Color("#ffe2b0"), 1.0, 0.0, Color("#ffd090"), 0.8)
	aim_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	aim_mm.visible = false
	add_child(aim_mm)

## 맵(크기)이 바뀌면 금줄과 자리 표시를 새 자리에 다시 세운다
func rebuild(c: MapCol, dangsan: Node3D, sem: Dictionary) -> void:
	for n in rope_up:
		if is_instance_valid(n) and n != dangsan_rope:
			n.queue_free()
	for n in rope_down:
		if is_instance_valid(n):
			n.queue_free()
	for n in marks:
		if is_instance_valid(n):
			n.queue_free()
	rope_up.clear()
	rope_down.clear()
	marks.clear()
	gj_active = false
	_build_map_parts(c, dangsan, sem)

func _build_map_parts(c: MapCol, dangsan: Node3D, sem: Dictionary) -> void:
	col = c
	dangsan_rope = dangsan
	var js: Array = sem.get("jangseung", [])
	if js.size() >= 2:
		rope_a = Vector3(js[0]["x"], 2.25, js[0]["y"])
		rope_b = Vector3(js[1]["x"], 2.25, js[1]["y"])
	if sem.has("dangsan_tree"):
		dangsan_at = Vector3(sem["dangsan_tree"]["x"], 0.05, sem["dangsan_tree"]["y"])
	_build_ropes()
	for i in C.GEUMJUL.size():
		marks.append(_make_mark(C.GEUMJUL[i]))

func reset() -> void:
	set_geumjul(false, [false, false])
	set_wisps([])
	aim_mm.visible = false
	for s in stones:
		s["node"].queue_free()
	stones.clear()

# ------------------------------------------------------------------ 금줄

func _rope_mat() -> StandardMaterial3D:
	return Mat.simple("geumjul_rope", Color("#b89a62"), 0.95)

## 새끼줄(꼬인 짚)과 흰 종이 술을 점 목록을 따라 만든다
func _rope_along(pts: Array) -> Node3D:
	var n := Node3D.new()
	var paper := Mat.simple("geumjul_paper", Color("#efe9d8"), 0.9)
	paper.cull_mode = BaseMaterial3D.CULL_DISABLED
	for i in pts.size() - 1:
		var a: Vector3 = pts[i]
		var b: Vector3 = pts[i + 1]
		var seg := MeshInstance3D.new()
		var cy := CylinderMesh.new()
		cy.top_radius = 0.035
		cy.bottom_radius = 0.035
		cy.height = a.distance_to(b) + 0.02
		cy.radial_segments = 6
		cy.rings = 1
		seg.mesh = cy
		seg.material_override = _rope_mat()
		var mid := (a + b) * 0.5
		var up := (b - a).normalized()
		var side := up.cross(Vector3.UP if absf(up.y) < 0.9 else Vector3.RIGHT).normalized()
		seg.transform = Transform3D(Basis(side, up, side.cross(up)), mid)
		n.add_child(seg)
		# 두 칸마다 흰 종이 술
		if i % 2 == 0:
			var q := MeshInstance3D.new()
			var pm := QuadMesh.new()
			pm.size = Vector2(0.09, 0.26)
			q.mesh = pm
			q.material_override = paper
			q.position = mid + Vector3(0, -0.15, 0)
			q.rotation.y = float(i) * 0.7
			n.add_child(q)
	return n

func _build_ropes() -> void:
	# 장승 사이: 길 위 2.3m 높이로 처지게
	var a := rope_a
	var b := rope_b
	var up: Array = []
	var down: Array = []
	for i in 17:
		var k := i / 16.0
		var p := a.lerp(b, k)
		up.append(p + Vector3(0, -sin(k * PI) * 0.25, 0))
		# 끊긴 줄: 양쪽 장승에서 늘어져 땅에 닿는다
		var side := a if k < 0.5 else b
		var kk := k * 2.0 if k < 0.5 else (1.0 - k) * 2.0
		down.append(side + ((b - a) * 0.5 * kk if k < 0.5 else (a - b) * 0.5 * kk) * 0.35 + Vector3(0, -2.1 * kk, 0.15 * kk))
	rope_up.append(_rope_along(up))
	var d1: Array = down.slice(0, 9)
	var d2: Array = down.slice(9, 17)
	var dn := Node3D.new()
	dn.add_child(_rope_along(d1))
	dn.add_child(_rope_along(d2))
	rope_down.append(dn)
	# 당산나무: 줄기 둘레(1.5m 높이)
	var fallen: Array = []
	for i in 21:
		var ang := TAU * i / 20.0
		fallen.append(dangsan_at + Vector3(cos(ang) * (1.1 + 0.15 * sin(ang * 2.0)), 0, sin(ang) * (1.1 + 0.15 * sin(ang * 2.0))))
	rope_down.append(_rope_along(fallen))
	for n in rope_up:
		add_child(n)
	# 당산나무에는 마을을 지을 때 이미 금줄과 오색천이 걸려 있다
	rope_up.append(dangsan_rope)
	for n in rope_down:
		n.visible = false
		add_child(n)

func _make_mark(p: Vector2) -> Node3D:
	var n := Node3D.new()
	n.position = Vector3(p.x, 0, p.y)
	var ring := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = C.GEUMJUL_RADIUS - 0.12
	tm.outer_radius = C.GEUMJUL_RADIUS
	tm.rings = 48
	tm.ring_segments = 4
	ring.mesh = tm
	ring.scale = Vector3(1, 0.15, 1)
	ring.position.y = 0.05
	ring.name = "Ring"
	ring.material_override = Mat.simple("gj_ring", Color("#ff6a4a"), 1.0, 0.0, Color("#ff5a3a"), 2.5)
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(ring)
	var l := OmniLight3D.new()
	l.name = "Light"
	l.light_color = Color("#ff5a3a")
	l.omni_range = 5.0
	l.position.y = 1.6
	n.add_child(l)
	var lb := Label3D.new()
	lb.name = "Label"
	lb.text = I18n.t("gj_mark")
	lb.font_size = 56
	lb.outline_size = 10
	lb.modulate = Color("#ffb09a")
	lb.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lb.no_depth_test = true
	lb.fixed_size = true
	lb.pixel_size = 0.0009
	lb.position.y = 2.6
	n.add_child(lb)
	n.visible = false
	add_child(n)
	return n

func set_geumjul(active: bool, held: Array) -> void:
	if active != gj_active:
		gj_active = active
		for i in rope_up.size():
			rope_up[i].visible = not active
			rope_down[i].visible = active
	gj_held = held
	for i in marks.size():
		marks[i].visible = active
		(marks[i].get_node("Label") as Label3D).text = I18n.t("gj_mark")

# ------------------------------------------------------------------ 도깨비불

## list: [[x, y, 서버 번호], ...]
func set_wisps(list: Array) -> void:
	for i in wisps.size():
		wisp_on[i] = false
	for e in list:
		var i := int(e[2]) % wisps.size()
		wisp_on[i] = true
		wisps[i].position = Vector3(e[0], 0, e[1])
	for i in wisps.size():
		wisps[i].visible = wisp_on[i]

## i번 도깨비불의 겉모습 이름(줍기 문구에 쓴다)
func wisp_key(i: int) -> String:
	return WISP_KEYS[i % WISP_KEYS.size()]

# ------------------------------------------------------------------ 돌

func show_aim(L: Dictionary) -> void:
	var a := StoneArc.arc(L, col)
	var pts: Array = a["pts"]
	var mm := aim_mm.multimesh
	var n := mm.instance_count
	# 눈앞 1.5m 남짓은 건너뛴다(카메라에 너무 크게 보여서)
	var k0 := 0
	while k0 < pts.size() - 1 and float(pts[k0][3]) < 0.1:
		k0 += 1
	for i in n:
		var k := k0 + int(float(i) / n * (pts.size() - 1 - k0))
		var p: Array = pts[k]
		mm.set_instance_transform(i, Transform3D(Basis(), Vector3(p[0], p[2], p[1])))
	aim_mm.visible = true

func hide_aim() -> void:
	aim_mm.visible = false

## 돌을 날린다. 끝나면 on_land(끝점 Vector3, 벽에 맞음)를 부른다.
func throw_stone(L: Dictionary, on_land: Callable = Callable()) -> Dictionary:
	var a := StoneArc.arc(L, col)
	var m := MeshInstance3D.new()
	var sp := SphereMesh.new()
	sp.radius = 0.09
	sp.height = 0.15
	m.mesh = sp
	m.material_override = Mat.rock("thrown_stone", Color("#8a857c"), 0.0, 0.03)
	add_child(m)
	var s := {"node": m, "pts": a["pts"], "t": 0.0, "i": 0, "on_land": on_land, "end": a["end"]}
	stones.append(s)
	return s

# ------------------------------------------------------------------ 매 프레임

func update(dt: float, viewer: Vector2, viewer_human: bool) -> void:
	t += dt
	var pulse := 0.5 + 0.5 * sin(t * 5.5)
	for i in marks.size():
		if not marks[i].visible:
			continue
		var held: bool = i < gj_held.size() and gj_held[i]
		(marks[i].get_node("Light") as OmniLight3D).light_energy = 2.5 if held else 0.6 + 1.6 * pulse
		(marks[i].get_node("Ring") as MeshInstance3D).visible = held or pulse > 0.25
	for i in wisps.size():
		var w := wisps[i]
		if not w.visible:
			continue
		var d := Vector2(w.position.x, w.position.z).distance_to(viewer)
		var near := viewer_human and d < C.WISP_TELL_DIST
		var fl := 0.5 + 0.5 * sin(t * 11.0 + i)
		ToolModels.set_glow(w, d < C.TOOL_GLOW_DIST and not near, t)
		(w.get_node("Blue") as OmniLight3D).light_energy = (0.8 + 1.4 * fl) if near else 0.0
		w.position.y = 0.05 * fl if near else 0.0
	for k in range(stones.size() - 1, -1, -1):
		var s: Dictionary = stones[k]
		s["t"] += dt
		var pts: Array = s["pts"]
		while s["i"] < pts.size() - 1 and pts[s["i"] + 1][3] <= s["t"]:
			s["i"] += 1
		var i: int = s["i"]
		if i >= pts.size() - 1:
			var e: Dictionary = s["end"]
			if s["on_land"].is_valid():
				s["on_land"].call(Vector3(e["x"], 0.05, e["y"]), bool(e["wall"]))
			var n: Node3D = s["node"]
			n.position = Vector3(e["x"], 0.06, e["y"])
			stones.remove_at(k)
			var tw := create_tween()
			tw.tween_interval(4.0)
			tw.tween_callback(n.queue_free)
			continue
		var a: Array = pts[i]
		var b: Array = pts[i + 1]
		var f := clampf((s["t"] - a[3]) / maxf(1e-5, b[3] - a[3]), 0.0, 1.0)
		s["node"].position = Vector3(lerpf(a[0], b[0], f), lerpf(a[2], b[2], f), lerpf(a[1], b[1], f))

## 날아가는 돌이 지금 어디 있는지(혼자 모드에서 창귀에 맞았는지 볼 때)
func stone_positions() -> Array:
	var out: Array = []
	for s in stones:
		out.append(s)
	return out
