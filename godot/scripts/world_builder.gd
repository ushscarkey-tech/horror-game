class_name WorldBuilder
## map.json(원작에서 뽑은 실제 배치)으로 마을 전체를 세운다.
## 배치와 치수는 원작과 같고, 모양과 재질만 새로 만든다.

var dangsan_rope: Node3D   # 당산나무 금줄과 오색천
var root: Node3D
var sem: Dictionary
var inst: Dictionary
var quality := 2  # 0 낮음, 1 중간, 2 높음
var rng := RandomNumberGenerator.new()
var L := 120.0   # 맵 한 변(m)
var SC := 1.0    # 원래 마을(120m)에 대한 배율

## 다른 스크립트가 쓰는 것
var lamp_lights: Array[OmniLight3D] = []
var house_lights: Array[OmniLight3D] = []
var wisps: Array[Node3D] = []
var grass_node: GrassGroup

func _init(parent: Node3D, data: Dictionary, q := 2) -> void:
	root = Node3D.new()
	root.name = "World"
	parent.add_child(root)
	sem = data["semantic"]
	inst = data["instanced"]
	L = Geo.map_size(sem)
	SC = L / 120.0
	quality = q
	rng.seed = 1

func build() -> void:
	_ground()
	_stream()
	_mountains()
	for b in sem["buildings"]:
		_building(b)
	for w in sem["walls"]:
		_wall(w)
	_fence()
	_trees()
	_outer_forest()
	_bushes()
	_haystacks()
	_jangdok()
	_dangsan()
	_shrine()
	_well()
	_clue_board()
	_jangseung()
	_caves()
	_lamps()
	_bank_stones()
	_flush_stones()
	_grass()
	_wisps()
	_ruler_colliders()

# ------------------------------------------------------------------ 칸 나누기
# 같은 모양을 칸마다 따로 묶는다. 화면 밖 칸, 먼 칸은 그리지 않는다.

const LEAF_FAR := 46.0   # 이보다 먼 나무는 성긴 잎으로 바꾼다

## items: [Transform3D, Color]
func _chunk(mesh: Mesh, mat: Material, items: Array, cell := 30.0, shadow := true, near := 0.0, far := 0.0, parent: Node3D = null) -> Array:
	var by := {}
	for it in items:
		var o: Vector3 = it[0].origin
		var k := Vector2i(floori(o.x / cell), floori(o.z / cell))
		if not by.has(k):
			by[k] = []
		by[k].append(it)
	var out := []
	for k in by:
		var list: Array = by[k]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.mesh = mesh
		mm.instance_count = list.size()
		for i in list.size():
			mm.set_instance_transform(i, list[i][0])
			mm.set_instance_color(i, list[i][1])
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mi.visibility_range_begin = near
		mi.visibility_range_end = far
		(parent if parent else root).add_child(mi)
		out.append(mi)
	return out

## 이끼 낀 돌 모으기: 담 위, 개울가, 무덤, 우물의 돌을 한꺼번에 칸으로 묶는다
var _stones := []
func _stone(at: Vector3, size: Vector3, rot := Vector3.ZERO, k := -1.0) -> void:
	if k < 0.0:
		k = rng.randf()
	var v := 0.75 + fmod(k * 37.0, 1.0) * 0.35
	_stones.append([Transform3D(Basis.from_euler(rot) * Basis.from_scale(size), at), Color(v, v, v), int(k * 2.999)])

func _flush_stones() -> void:
	# 칸마다 돌 모양 셋만 섞는다(그리는 횟수를 줄인다)
	const CELL := 30.0
	var by := {}
	for s in _stones:
		var o: Vector3 = s[0].origin
		var g: int = (absi(floori(o.x / CELL) + floori(o.z / CELL)) * 3 + s[2]) % 6
		if not by.has(g):
			by[g] = []
		by[g].append(s)
	var mat := Kit.photo("moss", Color("#b8b4aa"), Vector2.ONE, 1.0, false, true)
	for g in by:
		_chunk(Kit.mesh("rock%d" % g), mat, by[g], CELL, quality >= 2, 0.0, 75.0)
	_stones.clear()

var _mask: Image            # 시드 1의 숲 나무 그늘을 뺀 땅 그림
var _mask_tex: ImageTexture
var _mask_res := 4
var _ground_mat: ShaderMaterial

## 땅 그림에 둥근 자국을 찍는다. ch: 0 길, 1 낙엽, 2 그늘, 3 젖은 흙
func _blob(d: PackedByteArray, n: int, x: float, y: float, r: float, ch: int, a: float) -> void:
	var res := _mask_res
	for py in range(maxi(0, int((y - r) * res)), mini(n - 1, int((y + r) * res)) + 1):
		for px in range(maxi(0, int((x - r) * res)), mini(n - 1, int((x + r) * res)) + 1):
			var q := Vector2((px + 0.5) / res - x, (py + 0.5) / res - y).length() / r
			if q < 1.0:
				var v := a * (1.0 - q) * (1.0 - q * 0.2)
				var i := (py * n + px) * 4 + ch
				d[i] = mini(255, d[i] + int(v * 255))

## 네모 둘레가 w만큼 번진 자국
func _soft(d: PackedByteArray, n: int, x0: float, y0: float, x1: float, y1: float, w: float, ch: int, a: float) -> void:
	var res := _mask_res
	for py in range(maxi(0, int((y0 - w) * res)), mini(n - 1, int((y1 + w) * res)) + 1):
		var y := (py + 0.5) / res
		var dy := maxf(0.0, maxf(y0 - y, y - y1))
		for px in range(maxi(0, int((x0 - w) * res)), mini(n - 1, int((x1 + w) * res)) + 1):
			var x := (px + 0.5) / res
			var dx := maxf(0.0, maxf(x0 - x, x - x1))
			var q := 1.0 - maxf(dx, dy) / w
			if q > 0.0:
				var i := (py * n + px) * 4 + ch
				d[i] = mini(255, d[i] + int(q * a * 255))

## 선 둘레 자국(반폭 hw, 가장자리 edge만큼 번짐). 겹치면 큰 값
func _line(d: PackedByteArray, n: int, pts: Array, hw: float, edge: float, ch: int, a: float) -> void:
	var res := _mask_res
	for k in pts.size() - 1:
		var p := Vector2(pts[k][0], pts[k][1])
		var q := Vector2(pts[k + 1][0], pts[k + 1][1])
		var e := q - p
		var ll := maxf(e.length_squared(), 0.0001)
		for py in range(maxi(0, int((minf(p.y, q.y) - hw) * res)), mini(n - 1, int((maxf(p.y, q.y) + hw) * res)) + 1):
			var y := (py + 0.5) / res
			for px in range(maxi(0, int((minf(p.x, q.x) - hw) * res)), mini(n - 1, int((maxf(p.x, q.x) + hw) * res)) + 1):
				var v := Vector2((px + 0.5) / res, y) - p
				var dd := (v - e * clampf(v.dot(e) / ll, 0.0, 1.0)).length()
				if dd < hw:
					var i := (py * n + px) * 4 + ch
					var b := int(clampf((hw - dd) / edge, 0.0, 1.0) * a * 255)
					if b > d[i]:
						d[i] = b

func _ground() -> void:
	_mask_res = 4 if L <= 130.0 else (3 if L <= 180.0 else 2)  # 1m에 몇 픽셀(큰 맵은 줄여서 시작이 늦지 않게)
	var res := _mask_res
	var n := int(L) * res
	var d := PackedByteArray()
	d.resize(n * n * 4)
	d.fill(0)
	# 북쪽 숲: 낙엽
	var poly: Array = sem["ground"]["forest_north"]["polygon"]
	var pv := PackedVector2Array()
	var fy := 0.0
	for q in poly:
		pv.append(Vector2(q[0], q[1]) * res)
		fy = maxf(fy, q[1])
	for py in mini(n, int((fy + 1.0) * res)):
		# 가로줄이 숲 둘레와 만나는 곳 사이만 채운다
		var xs := []
		for k in pv.size():
			var a := pv[k]
			var b := pv[(k + 1) % pv.size()]
			if (a.y <= py + 0.5) != (b.y <= py + 0.5):
				xs.append(a.x + (b.x - a.x) * (py + 0.5 - a.y) / (b.y - a.y))
		xs.sort()
		for k in range(0, xs.size() - 1, 2):
			for px in range(maxi(0, int(xs[k])), mini(n, int(xs[k + 1]))):
				d[(py * n + px) * 4 + 1] = 190
	for p in sem["paths"]:
		_line(d, n, p["points"], p["width"] * 0.85, p["width"] * 0.5, 0, 1.0)
	var yd: Dictionary = sem["yard"]
	_soft(d, n, yd["x0"] + 2, yd["y0"] + 2, yd["x1"] - 2, yd["y1"] - 2, 3.0, 0, 0.8)
	for b in sem["buildings"]:
		var f: Dictionary = b["footprint"]
		_soft(d, n, f["x0"], f["y0"], f["x1"], f["y1"] + 3.0, 2.2, 0, 0.75)
		_soft(d, n, f["x0"] + 0.2, f["y0"] + 0.2, f["x1"] - 0.2, f["y1"] + (1.2 if b.get("maru") != null else -0.2), 1.1, 2, 0.95)
	for c in sem["caves"]:
		_blob(d, n, c["x"], c["y"], 13, 0, 1.0)
		_blob(d, n, c["x"], c["y"], 8.6, 2, 1.0)
	var sh: Dictionary = sem["shrine"]
	_blob(d, n, sh["x"], sh["y"], 9, 0, 1.0)
	_blob(d, n, sh["x"], sh["y"], 5, 2, 1.0)
	_blob(d, n, sem["well"]["x"], sem["well"]["y"], 5, 0, 0.8)
	_blob(d, n, sem["well"]["x"], sem["well"]["y"], 2.3, 2, 1.0)
	for x in _inst_xfs("pine_trunk"):
		_blob(d, n, x.origin.x, x.origin.z, 3.6, 1, 0.8)
	var dt: Dictionary = sem["dangsan_tree"]
	_blob(d, n, dt["x"], dt["y"], 8, 1, 0.7)
	_blob(d, n, dt["x"], dt["y"], 3.4, 2, 1.0)
	for b in sem["bushes"]:
		_blob(d, n, b["x"], b["y"], b["spread"] * 1.05, 2, 1.0)
	for h in sem["haystacks"]:
		_blob(d, n, h["x"], h["y"], 2.1, 2, 1.0)
	for j in sem["jangdok"]:
		_blob(d, n, j["x"], j["y"], 2.6, 2, 0.9)
	for j in sem["jangseung"]:
		_blob(d, n, j["x"], j["y"], 1.1, 2, 0.9)
	for w in sem["walls"]:
		for sg in w["segments"]:
			_line(d, n, [sg["from"], sg["to"]], w["thickness"] * 1.5, w["thickness"], 2, 0.9)
	_line(d, n, sem["stream"]["points"], sem["stream"]["width"] * 0.5 + 1.6, 1.6, 3, 1.0)
	_mask = Image.create_from_data(n, n, false, Image.FORMAT_RGBA8, d)
	_ground_mat = ShaderMaterial.new()
	_ground_mat.shader = load("res://shaders/v2/ground.gdshader")
	_ground_mat.set_shader_parameter("map_size", L)
	_ground_mat.set_shader_parameter("soil", Kit.tex("soil.jpg"))
	_ground_mat.set_shader_parameter("soil_n", Kit.tex("soil_n.jpg"))
	_ground_mat.set_shader_parameter("yard", Kit.tex("yard.jpg"))
	_ground_mat.set_shader_parameter("litter", Kit.tex("litter.jpg"))
	var plane := PlaneMesh.new()
	plane.size = Vector2(700, 700) + Vector2.ONE * (L - 120.0) * 2.0
	plane.subdivide_width = 8
	plane.subdivide_depth = 8
	var g := _mi(plane, _ground_mat, Transform3D(Basis(), Vector3(L * 0.5, 0, L * 0.5)), false)
	g.name = "Ground"

## 이 판 숲 나무 밑 그늘까지 넣은 땅 그림을 올린다
func _upload_mask(trees: Array) -> void:
	var n := _mask.get_width()
	var d := _mask.get_data()
	for t in trees:
		_blob(d, n, t["x"], t["y"], 3.6 * t["s"], 1, 0.8)
		_blob(d, n, t["x"], t["y"], 1.5 * t["s"], 2, 0.9)
	var img := Image.create_from_data(n, n, false, Image.FORMAT_RGBA8, d)
	img.generate_mipmaps()
	_mask_tex = ImageTexture.create_from_image(img)
	_ground_mat.set_shader_parameter("mask", _mask_tex)

func _stream() -> void:
	var st: Dictionary = sem["stream"]
	var pts: Array = st["points"].duplicate()
	pts.insert(0, [pts[0][0] - 1.0, pts[0][1] - 4.0])
	pts.append([pts[-1][0], L + 80.0])
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/water.gdshader")
	_mi(Geo.ribbon(pts, st["width"], 0.03), mat, Transform3D.IDENTITY, false)
	# 이음새 원판
	var disc := CylinderMesh.new()
	disc.top_radius = st["width"] * 0.5
	disc.bottom_radius = st["width"] * 0.5
	disc.height = 0.01
	disc.radial_segments = 24
	for p in pts:
		_mi(disc, mat, Transform3D(Basis(), Vector3(p[0], 0.028, p[1])), false)

func _bank_stones() -> void:
	# 개울가 돌: 큰 돌, 자갈, 물에 잠긴 돌
	var col := MapCol.new(sem)
	var st0: float = sem["stream"]["points"][0][1]
	var hw: float = sem["stream"]["width"] * 0.5
	for i in roundi(260 * SC):
		var y := rng.randf_range(st0, L)
		var s := rng.randf_range(0.3, 0.75) if rng.randf() < 0.2 else rng.randf_range(0.1, 0.28)
		var dd := rng.randf() * 2.0 if rng.randf() < 0.12 else hw - 0.25 + rng.randf() * rng.randf() * 1.1
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		_stone(Vector3(col.stream_x_at(y) + side * dd, s * 0.12, y), Vector3(s * 1.25, s * rng.randf_range(0.5, 0.8), s), Vector3(0, rng.randf() * TAU, 0))

var _ridges := []

## 안개 양(0~1)과 지평선 색. 먼 산도 안개빛에 묻히고, 안개에 완전히 묻힌 것은 그리지 않는다(view 0이면 다 그린다)
func set_haze(h: float, horizon: Color, view: float) -> void:
	for r in _ridges:
		r[0].set_shader_parameter("sky_horizon", horizon)
		r[0].set_shader_parameter("depth", r[1] + (1.0 - r[1]) * minf(1.0, h * 1.2))
	_view = view if view < 150.0 else 0.0
	for c in root.get_children():
		_cull(c)

var _view := 0.0

func _cull(n: Node) -> void:
	if n == grass_node:
		return
	if n is GeometryInstance3D:
		if not n.has_meta("far"):
			var b: AABB = n.get_aabb()
			n.set_meta("rad", b.size.length() * 0.5)
			n.set_meta("far", n.visibility_range_end)
		var rad: float = n.get_meta("rad")
		if rad < 60.0:
			var far: float = n.get_meta("far")
			var lim := _view * 1.15 + rad
			n.visibility_range_end = far if _view <= 0.0 else (lim if far <= 0.0 else minf(far, lim))
	for c in n.get_children():
		_cull(c)

func _mountains() -> void:
	# 산 능선 세 겹: 위는 산 색, 아래로 갈수록 하늘 지평선 색에 묻힌다(먼 산일수록 옅게)
	var grow := L - 120.0
	for lay in [[290.0 + grow * 0.75, 60.0 + grow * 0.12, 26.0, 0.62, 0.6], [235.0 + grow * 0.75, 42.0 + grow * 0.1, 19.0, 0.4, 0.9], [180.0 + grow * 0.75, 25.0 + grow * 0.08, 13.0, 0.2, 1.8]]:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var r2 := RandomNumberGenerator.new()
		r2.seed = int(lay[0])
		var oct := []
		for o in [[3, 1.0], [7, 0.7], [17, 0.42], [31, 0.25], [67, 0.12]]:
			oct.append([o[0], o[1], r2.randf() * TAU])
		const SEG := 600
		var first := 0.0
		for i in SEG + 1:
			var a := TAU * i / SEG
			var h: float = lay[1]
			for o in oct:
				h += (1.0 - absf(sin(a * o[0] * 0.5 + o[2])) * 1.7) * lay[2] * o[1] * 0.62
			h += maxf(0.0, -sin(a)) * lay[2] * 0.9 + (r2.randf() - 0.5) * lay[4]
			var c := Vector3(L * 0.5 + cos(a) * lay[0], -10, L * 0.5 + sin(a) * lay[0])
			st.add_vertex(c)
			st.add_vertex(Vector3(c.x, maxf(5.0, h), c.z))
			if i < SEG:
				var b := i * 2
				for q in [b, b + 1, b + 2, b + 1, b + 3, b + 2]:
					st.add_index(q)
		var m := ShaderMaterial.new()
		m.shader = load("res://shaders/v2/ridge.gdshader")
		m.set_shader_parameter("depth", lay[3])
		_ridges.append([m, lay[3]])
		_mi(st.commit(), m, Transform3D.IDENTITY, false)

func _building(b: Dictionary) -> void:
	var fp: Dictionary = b["footprint"]
	var h: Dictionary = b["heights"]
	var node := Node3D.new()
	node.name = b["key"]
	node.position = Vector3((fp["x0"] + fp["x1"]) * 0.5, 0, (fp["y0"] + fp["y1"]) * 0.5)
	root.add_child(node)
	const NEAR := 48.0
	for high in [true, false]:
		var m := MeshInstance3D.new()
		m.mesh = Kit.house(b, high)
		if high:
			m.visibility_range_end = NEAR
		else:
			m.visibility_range_begin = NEAR
		node.add_child(m)
	var wd: float = fp["d"] - b["wall_inset"] * 2
	if b["lit_inside"]:
		var l := OmniLight3D.new()
		l.light_color = Color("#ffa04a")
		l.light_energy = 2.2
		l.omni_range = 9.0
		l.omni_attenuation = 1.4
		l.position = Vector3(0, h["base_stone"] + 1.4, wd * 0.5 + 1.2)
		l.light_volumetric_fog_energy = 1.5
		node.add_child(l)
		house_lights.append(l)
	if b["key"] == "smithy":
		# 대장간 화덕 불빛
		var fire := OmniLight3D.new()
		fire.light_color = Color("#ff6a2a")
		fire.light_energy = 1.4
		fire.omni_range = 6
		fire.position = Vector3(0, 1.2, wd * 0.5 + 0.8)
		node.add_child(fire)
		house_lights.append(fire)

func _wall(w: Dictionary) -> void:
	var stone: bool = w["kind"] == "stone"
	var th: float = w["thickness"]
	var hh: float = w["height"]
	var bag := Kit.Bag.new()
	var tile := Kit.photo("rock", Color("#6a7078"), Vector2.ONE, 1.0, true)
	var body := Kit.photo("wall", Color("#f2ece2"), Vector2.ONE, 1.6) if stone else Kit.photo("clay", Color.WHITE, Vector2.ONE, 1.5)
	var uvl := 1.7 if stone else 2.2
	for s in w["segments"]:
		var a := Vector3(s["from"][0], 0, s["from"][1])
		var b := Vector3(s["to"][0], 0, s["to"][1])
		var mid := (a + b) * 0.5
		var ln := a.distance_to(b)
		var yaw := atan2(-(b.z - a.z), b.x - a.x)
		var bas := Basis(Vector3.UP, yaw)
		var u := (b - a) / maxf(ln, 0.01)
		var nn := Vector3(-u.z, 0, u.x)
		bag.box(Vector3(ln + th, hh, th), body, mid + Vector3(0, hh * 0.5, 0), Vector2((ln + th) / uvl, hh / uvl), bas)
		if stone:
			# 담 위에 얹은 돌과 밑에 받친 돌: 반듯한 상자 윤곽을 지운다
			var nc := ceili(ln / 0.42)
			for i in nc + 1:
				for sd in [-1, 0, 1]:
					_stone(a + u * ln * i / nc + nn * (sd * 0.3 + rng.randf_range(-0.05, 0.05)) + Vector3(0, hh, 0), Vector3(rng.randf_range(0.22, 0.33), rng.randf_range(0.07, 0.12), rng.randf_range(0.17, 0.25)), Vector3(0, yaw + rng.randf_range(-0.45, 0.45), 0))
		else:
			# 기와 얹음
			var cw: float = th + 0.5
			var rise := 0.32
			var pm := PrismMesh.new()
			pm.size = Vector3(cw, rise, ln + 0.9)
			var tri := ArrayMesh.new()
			tri.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, pm.get_mesh_arrays())
			bag.add(tri, tile, Transform3D(bas * Basis(Vector3.UP, PI * 0.5), mid + Vector3(0, hh - 0.04 + rise * 0.5, 0)))
			var slope := Vector2(cw * 0.5, rise).length()
			var tilt := atan2(rise, cw * 0.5)
			var len2 := ln + 0.8
			var nr := roundi(len2 / 0.3)
			var rib := Kit.cyl(0.075, 0.085, slope * 1.12, 6, true)
			for i in nr + 1:
				for sd in [-1, 1]:
					bag.add(rib, tile, Transform3D(bas * Basis(Vector3.RIGHT, PI * 0.5 + sd * tilt), a + u * (-0.4 + len2 * i / nr) + nn * sd * cw * 0.27 + Vector3(0, hh + rise * 0.46, 0)))
			bag.box(Vector3(len2 + 0.1, 0.12, 0.2), tile, mid + Vector3(0, hh + rise - 0.02, 0), Vector2.ZERO, bas)
			bag.add(Kit.cyl(0.09, 0.09, len2 + 0.1, 8), tile, Transform3D(bas * Basis(Vector3.BACK, PI * 0.5), mid + Vector3(0, hh + rise + 0.06, 0)))
		var nf := ceili(ln / 0.6)
		for i in nf + 1:
			for sd in [-1, 1]:
				_stone(a + u * ln * i / nf + nn * sd * (th * 0.5 + 0.0) + Vector3(0, 0.07, 0), Vector3(rng.randf_range(0.2, 0.36), rng.randf_range(0.13, 0.25), 0.14), Vector3(0, yaw + rng.randf_range(-0.3, 0.3), 0))
	_mi(bag.commit(), null).material_override = null

func _fence() -> void:
	var f: Dictionary = sem["fence"]
	var bag := Kit.Bag.new()
	var wood := Kit.photo("wood", Color("#a89078"), Vector2.ONE, 1.4)
	var post := Kit.cyl(0.025, 0.03, 1.0, 4, false)
	for x in _inst_xfs("fence_post"):
		bag.add(post, wood, x)
	var pts: Array = f["points"]
	for k in pts.size() - 1:
		var a := Vector3(pts[k][0], 0, pts[k][1])
		var b := Vector3(pts[k + 1][0], 0, pts[k + 1][1])
		for rh in f["rails_at"]:
			bag.box(Vector3(a.distance_to(b), 0.05, 0.05), wood, (a + b) * 0.5 + Vector3(0, rh, 0), Vector2.ZERO, Basis(Vector3.UP, atan2(-(b.z - a.z), b.x - a.x)))
	var mi := _mi(bag.commit(), null)
	mi.material_override = null
	mi.visibility_range_end = 60.0

# ------------------------------------------------------------------ 소나무: 굽은 붉은 줄기, 옆으로 뻗은 가지, 층층이 퍼진 솔잎

## trees: {x, y, s, r}. 만든 노드 목록을 돌려준다
func _pines(trees: Array, parent: Node3D = null, shadow := true) -> Array:
	var r := RandomNumberGenerator.new()
	r.seed = 5 + trees.size()
	var trunks := [[], [], []]
	var boughs := []
	var cores := []
	var near := []
	var far := []
	const W := Color.WHITE
	for t in trees:
		var s: float = t["s"]
		var tr: float = t["r"]
		var h: float = (4.2 + tr * 1.6) * s
		var at := Vector3(t["x"], 0, t["y"])
		# 같은 칸의 나무는 줄기 모양이 같다(그리는 횟수를 줄인다)
		var v := absi(floori(at.x / 30.0) * 3 + floori(at.z / 30.0)) % 3
		trunks[v].append([Transform3D(Basis(Vector3.UP, tr * 17.0) * Basis.from_scale(Vector3(s, h + 0.3, s)), at - Vector3(0, 0.05, 0)), W])
		for k in 6:
			var a := tr * 20.0 + k * 2.4
			var d := 0.0 if k == 0 else (0.75 + fmod(k * 0.37, 1.0) * 1.05) * s
			var c := at + Vector3(cos(a) * d, h - 0.34 * k * s + 0.35, sin(a) * d)
			var cs := s * (1.25 if k == 0 else 1.05)
			var cr := fmod(tr + k * 0.13, 1.0)
			cores.append([Transform3D(Basis(Vector3.UP, cr * 6.0) * Basis.from_scale(Vector3(cs, cs * 0.46, cs * 0.9) * 0.68), c), Color(0.05 + cr * 0.025, 0.075 + cr * 0.03, 0.05 + cr * 0.02)])
			if k:
				boughs.append([Transform3D(Basis(Vector3.UP, -a) * Basis(Vector3.BACK, 0.4) * Basis.from_scale(Vector3(d * 1.05, s, s)), Vector3(at.x, c.y - 0.55 * s, at.z)), W])
			_sprays(near, c, cs, 13, r, 1.0)
			_sprays(far, c, cs, 4, r, 1.75)
	var bark := Kit.photo("pine", Color("#d8a888"), Vector2(2, 3), 1.3, false, true)
	var out := []
	for v in 3:
		out += _chunk(Kit.mesh("pine_trunk%d" % v), bark, trunks[v], 30.0, shadow, 0.0, 0.0, parent)
	out += _chunk(Kit.mesh("pine_bough"), bark, boughs, 30.0, false, 0.0, LEAF_FAR, parent)
	var lm := Kit.lump()
	out += _chunk(Kit.mesh("lump_low"), lm, cores, 30.0, shadow, 0.0, 0.0, parent)
	out += _chunk(_spray_mesh(), Kit.card(true), near, 30.0, shadow and quality >= 2, 0.0, LEAF_FAR, parent)
	out += _chunk(_spray_mesh(), Kit.card(true), far, 30.0, false, LEAF_FAR, 0.0, parent)
	return out

## 솔가지: 잎덩이 가운데에서 사방으로 뻗어 끝이 조금 처진 가지 그림
func _sprays(out: Array, c: Vector3, cs: float, per: int, r: RandomNumberGenerator, big: float) -> void:
	for i in per:
		var a := (i + r.randf() * 0.7) / per * TAU * 2.0
		var up := 0.05 - r.randf() * 0.3 if i < per / 2.0 else 0.25 + r.randf() * 0.75
		var y := Vector3(cos(a) * cos(up), sin(up), sin(a) * cos(up))
		var x := Vector3(-sin(a), 0, cos(a)).rotated(y, (r.randf() - 0.5) * 1.3)
		var n := x.cross(y)
		if n.y < 0.0:
			x = -x
			n = -n
		var s := cs * r.randf_range(0.9, 1.3) * big
		var k := 0.62 + r.randf() * 0.5
		out.append([Transform3D(Basis(x * s, y * s, n * s), c + Vector3(cos(a) * cs * 0.22, (r.randf() - 0.4) * cs * 0.35, sin(a) * cs * 0.22)), Color(k * 0.88, k, k * 0.92)])

static var _spray: ArrayMesh
static func _spray_mesh() -> ArrayMesh:
	if _spray == null:
		var v := PackedVector3Array()
		var uv := PackedVector2Array()
		var idx := PackedInt32Array()
		for j in 3:
			var y := j * 0.525 - 0.105
			for i in 2:
				v.append(Vector3(i - 0.5, y, -0.16 * pow(maxf(0.0, y), 2.0)))
				uv.append(Vector2(i, 1.0 - j * 0.5))
			if j:
				var b := j * 2 - 2
				idx.append_array([b, b + 2, b + 1, b + 1, b + 2, b + 3])
		_spray = Kit.from_arrays(v, uv, idx)
	return _spray

func _trees() -> void:
	# 시드 1의 북쪽 숲 나무는 빼고(판마다 set_forest로 다시 세운다) 나머지만 세운다
	var seed1 := Forest.generate(sem, 1)
	var list := []
	for x in _inst_xfs("pine_trunk"):
		var o: Vector3 = x.origin
		var f := false
		for t in seed1:
			if absf(t["x"] - o.x) < 0.05 and absf(t["y"] - o.z) < 0.05:
				f = true
		if not f:
			var s: float = x.basis.x.length()
			list.append({"x": o.x, "y": o.z, "s": s, "r": clampf((x.basis.y.length() / s - 4.2) / 1.6, 0.0, 1.0)})
	_pines(list)
	set_forest(seed1)

var _forest_nodes: Array = []

## 북쪽 숲 나무 30그루를 이 판의 시드대로 세운다(웹과 같은 자리)
func set_forest(trees: Array) -> void:
	for n in _forest_nodes:
		n.queue_free()
	_forest_nodes = _pines(trees)
	for n in _forest_nodes:
		_cull(n)
	_upload_mask(trees)

func _outer_forest() -> void:
	# 마을 밖 숲(장식, 충돌 없음)
	var list := []
	var col := MapCol.new(sem)
	var st0: float = sem["stream"]["points"][0][1]
	for i in roundi(110 * SC):
		var k := rng.randf_range(-20, L + 20)
		var d := 5.0 + 34.0 * rng.randf()
		var side := i % 4
		var x := k if side % 2 == 0 else (L + d if side == 1 else -d)
		var y := k if side % 2 == 1 else (-d if side == 0 else L + d)
		if absf(x - col.stream_x_at(clampf(y, st0, L))) < 4.5 and y > st0 - 6.0:
			continue
		list.append({"x": x, "y": y, "s": rng.randf_range(0.9, 1.6), "r": rng.randf()})
	_pines(list, null, false)

# ------------------------------------------------------------------ 잎 덩어리

## 덩어리(타원체 [중심, 반지름]) 겉에 잎 그림을 흩뿌린다
func _leaves(out: Array, c: Vector3, rad: Vector3, per: float, size: float, most: int, all_round := false) -> void:
	var area := 4.0 * PI * (rad.x * rad.y + rad.x * rad.z + rad.y * rad.z) / 3.0
	for i in clampi(roundi(area * per), 6, most):
		var u := rng.randf() * TAU
		var v := acos(1.0 - rng.randf() * (2.0 if all_round else 1.6))
		var n := Vector3(sin(v) * cos(u), cos(v), sin(v) * sin(u))
		var t := rng.randf()
		var z := (n + Vector3((t - 0.5) * 0.7, 0.25, 0)).normalized()
		var x := z.cross(Vector3.UP if absf(z.y) < 0.95 else Vector3.RIGHT).normalized().rotated(z, rng.randf() * TAU)
		var s := size * rng.randf_range(0.75, 1.35)
		var k := (0.42 + t * 0.4) * (0.7 + 0.3 * maxf(0.0, n.y))
		out.append([Transform3D(Basis(x * s, z.cross(x) * s, z * s), c + n * rad * rng.randf_range(0.9, 1.1)), Color(k * (0.8 + t * 0.2), k, k * 0.9)])

func _quad() -> QuadMesh:
	var q := QuadMesh.new()
	q.size = Vector2.ONE
	return q

func _bushes() -> void:
	var cores := []
	var cards := []
	var few := []
	for x in _inst_xfs("bush_lump"):
		var rad := Vector3(x.basis.x.length(), x.basis.y.length(), x.basis.z.length())
		var c := rng.randf()
		var at: Vector3 = x.origin
		cores.append([Transform3D(Basis(Vector3.UP, at.x) * Basis.from_scale(rad * 0.86), at), Color(0.018 + c * 0.01, 0.03 + c * 0.012, 0.016 + c * 0.006)])
		_leaves(cards, at, rad, 9.0, 0.68, 150)
		_leaves(few, at, rad, 2.4, 1.1, 40)
	_chunk(Kit.mesh("lump_low"), Kit.lump(), cores, 30.0)
	_chunk(_quad(), Kit.card(false), cards, 30.0, quality >= 2, 0.0, 40.0)
	_chunk(_quad(), Kit.card(false), few, 30.0, false, 40.0, 90.0)

func _haystacks() -> void:
	var hay := []
	var rope := []
	for h in sem["haystacks"]:
		hay.append([Transform3D(Basis(Vector3.UP, h["x"]), Vector3(h["x"], 0, h["y"])), Color.WHITE])
		rope.append([Transform3D(Basis(), Vector3(h["x"], h["rope_height"], h["y"])), Color.WHITE])
	_chunk(Kit.mesh("hay"), Kit.photo("thatch", Color("#f0dcae"), Vector2(4, 1.3), 1.4, false, true), hay, 40.0)
	_chunk(Kit.mesh("rope_hay"), Kit.photo("thatch", Color("#a08a5a"), Vector2(12, 1), 1.0, false, true), rope, 40.0, false, 0.0, 40.0)

func _jangdok() -> void:
	var bag := Kit.Bag.new()
	for j in sem["jangdok"]:
		var base: Dictionary = j["base"]
		_mi(Kit.ubox(Vector3(base["w"], base["h"], base["d"])), Kit.rock(Color("#b8b2a8"), 0.6), Transform3D(Basis(), Vector3(j["x"], base["h"] * 0.5, j["y"])))
	var jars := []
	var lids := []
	for x in _inst_xfs("onggi_jar"):
		jars.append([x, Color.WHITE])
	for x in _inst_xfs("onggi_lid"):
		lids.append([x, Color.WHITE])
	_chunk(Kit.mesh("onggi"), Kit.glaze(), jars, 30.0)
	_chunk(Kit.cyl(0.3, 0.3, 0.05, 16), Kit.glaze(), lids, 30.0)

func _dangsan() -> void:
	var t: Dictionary = sem["dangsan_tree"]
	var p := Vector3(t["x"], 0, t["y"])
	var bark := Kit.shader("oldbark", "bark", {"tex": Kit.tex("zelk.jpg"), "nrm": Kit.tex("zelk_n.jpg")})
	var bag := Kit.Bag.new()
	bag.add(Kit.mesh("old_trunk"), bark)
	for i in 14:
		var k := 1.0 - (i % 3) * 0.2
		bag.add(Kit.mesh("old_branch"), bark, Transform3D(Basis(Vector3.UP, i * 2.4) * Basis(Vector3.RIGHT, 0.5 + (i % 4) * 0.2) * Basis.from_scale(Vector3(k, 0.92 + (i % 3) * 0.1, k)), Vector3(0, 2.9 + (i % 4) * 0.4, 0)))
	_mi(bag.commit(), bark, Transform3D(Basis(), p))
	var cores := []
	var cards := []
	for i in 14:
		var a := i * 2.4
		var d := 0.0 if i == 0 else 2.0 + (i % 3) * 1.1
		var c := p + Vector3(cos(a) * d, 6.6 + (i % 4) * 0.5 - d * 0.25, sin(a) * d)
		cores.append([Transform3D(Basis.from_scale(Vector3(1.6, 0.75, 1.6)), c), Color(0.003, 0.006, 0.0033)])
		_leaves(cards, c, Vector3(2.4, 1.3, 2.4), 4.6, 1.08, 240, true)
	_chunk(Kit.mesh("lump"), Kit.lump(), cores, 200.0)
	_chunk(_quad(), Kit.card(false), cards, 200.0, quality >= 2)
	_mi(Kit.ubox(Vector3(1.4, 0.4, 0.8)), Kit.rock(Color("#c8c2b8"), 0.5), Transform3D(Basis(), p + Vector3(0, 0.2, 1.6)))
	# 금줄과 오색천. 금줄 사보타지 때 통째로 숨기려고 한 묶음으로 둔다
	dangsan_rope = Node3D.new()
	root.add_child(dangsan_rope)
	_mi(Kit.mesh("rope_big"), Kit.photo("thatch", Color("#c8b890"), Vector2(14, 1)), Transform3D(Basis(), p + Vector3(0, 1.7, 0))).reparent(dangsan_rope)
	var cloth_cols := [Color("#a83232"), Color("#d8b840"), Color("#3a62a8"), Color("#e8e4d8"), Color("#3a7a48")]
	for k in 15:
		var a := TAU * k / 15.0
		var m := Kit.photo("linen", cloth_cols[k % 5], Vector2(0.4, 2), 1.0, true) if ResourceLoader.exists("res://textures/v2/linen_n.jpg") else Kit.flat(cloth_cols[k % 5])
		_mi(Geo.box(Vector3(0.1, 0.55, 0.008)), m, Transform3D(Basis(Vector3.UP, -a + PI * 0.5), p + Vector3(cos(a) * 0.93, 1.42, sin(a) * 0.93))).reparent(dangsan_rope)

func _shrine() -> void:
	var s: Dictionary = sem["shrine"]
	var p := Vector3(s["x"], 0, s["y"])
	var R: float = s["mound"]
	# 돌무덤: 어두운 속 위에 진짜 돌을 켜켜이 쌓는다
	var mound := SphereMesh.new()
	mound.radius = R * 0.95
	mound.height = R * 0.95
	mound.is_hemisphere = true
	mound.radial_segments = 22
	mound.rings = 8
	_mi(mound, Kit.photo("wall", Color("#4a463f"), Vector2(5, 2)), Transform3D(Basis.from_scale(Vector3(1, 0.6, 1)), p))
	for j in 11:
		var v := (j + 0.4) / 11.0 * 1.5
		var rr := cos(v) * R * 0.95
		var sz := 0.42 - j * 0.013
		var n := maxi(3, roundi(TAU * rr / (sz * 1.35)))
		for i in n:
			var a := (i + (j % 2) * 0.5 + rng.randf_range(-0.2, 0.2)) / n * TAU
			var q := rng.randf_range(0.8, 1.3)
			_stone(p + Vector3(cos(a) * rr, sin(v) * R * 0.6, sin(a) * rr), Vector3(sz * q, sz * rng.randf_range(0.5, 0.8), sz * rng.randf_range(0.7, 1.0)), Vector3(rng.randf_range(-0.2, 0.2), -a + 1.57 + rng.randf_range(-0.35, 0.35), rng.randf_range(-0.15, 0.15)))
	for x in _inst_xfs("shrine_ring_stone"):
		_stone(Vector3(x.origin.x, 0.14, x.origin.z), Vector3(rng.randf_range(0.34, 0.46), rng.randf_range(0.3, 0.52), 0.3), Vector3(0, rng.randf() * TAU, rng.randf_range(-0.15, 0.15)))
	# 의식 원(희미하게)
	var ring := TorusMesh.new()
	ring.inner_radius = s["radius"] - 0.08
	ring.outer_radius = s["radius"]
	ring.rings = 64
	ring.ring_segments = 6
	_mi(ring, Mat.simple("ritual_ring", Color(0.3, 0.1, 0.1), 0.9, 0.0, Color(0.6, 0.15, 0.1), 0.6), Transform3D(Basis.from_scale(Vector3(1, 0.2, 1)), p + Vector3(0, 0.02, 0)), false)

func _well() -> void:
	var w: Dictionary = sem["well"]
	var p := Vector3(w["x"], 0, w["y"])
	var r: float = w["r"]
	_mi(Kit.mesh("well_wall"), Kit.photo("wall", Color("#e8e2d8"), Vector2(4, 0.5), 1.6, true), Transform3D(Basis(), p + Vector3(0, 0.42, 0)))
	_mi(Kit.cyl(r - 0.05, r - 0.05, 0.02, 20), Mat.simple("well_dark", Color(0.01, 0.02, 0.028), 0.06), Transform3D(Basis(), p + Vector3(0, 0.3, 0)), false)
	for i in 18:
		var a := i / 18.0 * TAU
		_stone(p + Vector3(cos(a) * (r + 0.02), 0.84, sin(a) * (r + 0.02)), Vector3(0.25, rng.randf_range(0.1, 0.15), 0.2), Vector3(0, -a + 1.57, 0))
		_stone(p + Vector3(cos(a + 0.2) * (r + 0.25), 0.03, sin(a + 0.2) * (r + 0.25)), Vector3(0.3, 0.13, 0.24), Vector3(0, a, 0))
	var wood := Kit.photo("wood", Color("#a08468"), Vector2.ONE, 1.4)
	var bag := Kit.Bag.new()
	for sx in [-1, 1]:
		bag.box(Vector3(0.14, 2.2, 0.14), wood, Vector3(sx * (r + 0.2), 1.1, 0))
	bag.add(Kit.cyl(0.06, 0.06, r * 2 + 0.6, 8), wood, Transform3D(Basis(Vector3.BACK, PI / 2), Vector3(0, 2.05, 0)))
	bag.add(Kit.cyl(0.16, 0.12, 0.25, 10), wood, Transform3D(Basis(), Vector3(0.3, 1.2, 0)))
	bag.add(Kit.cyl(0.012, 0.012, 0.75, 5, false), Kit.flat(Color("#a08c64")), Transform3D(Basis(), Vector3(0.3, 1.68, 0)))
	_mi(bag.commit(), null, Transform3D(Basis(), p)).material_override = null

func _clue_board() -> void:
	var c: Dictionary = sem["clue_board"]
	var p := Vector3(c["x"], 0, c["y"])
	var bag := Kit.Bag.new()
	var wood := Kit.photo("wood", Color("#8a6c50"), Vector2.ONE, 1.4)
	bag.box(Vector3(1.3, 0.85, 0.07), Kit.photo("plank", Color("#a88868")), Vector3(0, 1.35, 0), Vector2(1.2, 0.8))
	bag.box(Vector3(1.12, 0.68, 0.01), Kit.photo("lime", Color("#a89064")), Vector3(0, 1.35, -0.04), Vector2(1, 0.6))
	for sx in [-0.55, 0.55]:
		bag.box(Vector3(0.08, 1.8, 0.08), wood, Vector3(sx, 0.9, 0.05))
	_mi(bag.commit(), null, Transform3D(Basis(), p)).material_override = null
	var y := 1.56
	for line in ["虎食塚", "石 甑 鐵箸", "梅 米"]:
		var lbl := Label3D.new()
		lbl.text = line
		lbl.font_size = 64
		lbl.modulate = Color(0.1, 0.065, 0.04)
		lbl.outline_size = 0
		lbl.position = p + Vector3(0, y, -0.05)
		lbl.rotation.y = PI
		lbl.pixel_size = 0.0021
		lbl.shaded = true
		lbl.visibility_range_end = 30.0
		root.add_child(lbl)
		y -= 0.21

func _caves() -> void:
	for c in sem["caves"]:
		var rk: float = c["rock"]
		var id := int(c["id"])
		var fz: float = c["y"] + rk + 0.15
		var k := rk / 6.2
		var rock := Kit.rock(Color("#9a9488"), 0.3)
		_mi(Kit.mesh("cave%d" % (id % 3)), rock, Transform3D(Basis.from_scale(Vector3(k, k, k)), Vector3(c["x"], 0, c["y"])))
		# 굴 아가리
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for i in 24:
			for q in [0.0, float(i + 1), float(i)]:
				var an: float = PI * q / 24.0
				st.add_vertex(Vector3.ZERO if q == 0.0 and i > 0 else Vector3(cos(an) * 2.0, sin(an) * 2.0, 0))
		var hm := StandardMaterial3D.new()
		hm.albedo_color = Color.BLACK
		hm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_mi(st.commit(), hm, Transform3D(Basis(), Vector3(c["x"], 0.02, fz)), false)
		# 아가리 둘레 바위와 이빨 같은 돌, 굴 둘레 큰 바위
		var big := []
		var put := func(at: Vector3, s: Vector3, rot: Vector3) -> void:
			big.append([Transform3D(Basis.from_euler(rot) * Basis.from_scale(s), at), Color.WHITE])
		for i in 14:
			var a := PI * i / 13.0
			var d := rng.randf_range(2.12, 2.32)
			var s := rng.randf_range(0.5, 0.85)
			put.call(Vector3(c["x"] + cos(a) * d, sin(a) * d + 0.05, fz + 0.02), Vector3(s, s * 0.8, s * 0.65), Vector3(0, rng.randf() * TAU, a))
		for i in 5:
			put.call(Vector3(c["x"] - 1.05 + i * 0.52, 1.72 - absi(i - 2) * 0.2, fz + 0.1), Vector3(0.12, rng.randf_range(0.3, 0.55), 0.13), Vector3(0, rng.randf() * TAU, PI))
		for i in 16:
			var a := PI * 0.15 + rng.randf() * PI * 1.7 - PI
			var d := rk + 0.7 + rng.randf() * 2.0
			var s := rng.randf_range(0.45, 1.45)
			put.call(Vector3(c["x"] + cos(a) * d, s * 0.25, c["y"] + sin(a) * d), Vector3(s, s * 0.72, s * 0.9), Vector3(0, rng.randf() * TAU, 0))
		_chunk(Kit.mesh("rock%d" % (id % 6)), rock, big, 400.0)
		# 구출 범위 점선: 흩어진 뼈
		var bones := []
		for i in 60:
			var a := i / 60.0 * TAU
			bones.append([Transform3D(Basis(Vector3.UP, -a + PI / 2 + (fmod(i * 0.618, 1.0) - 0.5) * 0.7) * Basis.from_scale(Vector3(0.8 + fmod(i * 0.37, 1.0) * 0.5, 1, 1)), Vector3(c["x"] + cos(a) * c["zone"], 0.04, c["y"] + sin(a) * c["zone"])), Color.WHITE])
		_chunk(Kit.mesh("bone"), Mat.simple("bone", Color("#d8d0ba"), 0.8, 0.0, Color("#4a4636"), 0.6), bones, 400.0, false, 0.0, 70.0)
		# 굴 앞 혼불 빛
		var l := OmniLight3D.new()
		l.light_color = Color("#6fa8ff")
		l.light_energy = 1.2
		l.omni_range = 7
		l.position = Vector3(c["x"], 1.2, c["y"] + rk + 1.2)
		l.light_volumetric_fog_energy = 3.0
		l.distance_fade_enabled = true
		l.distance_fade_begin = 45.0
		root.add_child(l)

func _lamps() -> void:
	var wood := Kit.photo("wood", Color("#8a6c52"), Vector2(1, 2), 1.4)
	var glow := Kit.paper_glow()
	var i := 0
	for lp in sem["lamps"]:
		var xf := Transform3D(Basis(Vector3.UP, i * 1.3), Vector3(lp["x"], 0, lp["y"]))
		var post := _mi(Kit.mesh("lamp"), null, xf)
		post.material_override = null
		post.set_surface_override_material(0, wood)
		if post.mesh.get_surface_count() > 1:
			post.set_surface_override_material(1, Kit.flat(Color("#1c130c")))
		var lm := _mi(Kit.mesh("lamp_paper"), glow, xf, false)
		var l := OmniLight3D.new()
		l.light_color = Color("#ffa24a")
		l.light_energy = 3.0
		l.omni_range = lp["light_radius"] * 1.3
		l.omni_attenuation = 1.2
		l.shadow_blur = 1.5
		l.light_volumetric_fog_energy = 2.0
		l.position = xf * Vector3(0.42, lp["lantern_height"] + 0.12, 0)
		l.set_meta("lantern", lm)
		root.add_child(l)
		lamp_lights.append(l)
		# 등갓과 기둥은 자기 등불에 그림자를 드리우지 않는다
		post.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		i += 1

func _grass() -> void:
	# 풀포기: 엇갈린 판 셋. 그림 네 가지는 셰이더가 고른다
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	for k in 3:
		var b := Basis(Vector3.UP, k * PI / 3 + 0.2)
		var o := v.size()
		for q in [[0, 0], [1, 0], [1, 1], [0, 1]]:
			v.append(b * Vector3(q[0] - 0.5, q[1], 0))
			uv.append(Vector2(q[0], 1 - q[1]))
		idx.append_array([o, o + 2, o + 1, o, o + 3, o + 2])
	var blade := Kit.from_arrays(v, uv, idx)
	var mat := Kit.shader("grass", "grass", {"tex": Kit.tex("grass.webp")})
	var col := MapCol.new(sem)
	var stm: Array = sem["stream"]["points"]
	var st0: float = stm[0][1]
	var yd: Dictionary = sem["yard"]
	var sh := Vector2(sem["shrine"]["x"], sem["shrine"]["y"])
	var wl := Vector2(sem["well"]["x"], sem["well"]["y"])
	# 큰 맵은 넓이만큼 늘리되 상한(조금 성기게). 24m 칸마다 따로 묶어서 먼 칸은 아예 그리지 않는다
	var count := roundi(8500 * minf(SC * SC, 3.2))
	var items := []
	var tries := 0
	while items.size() < count and tries < count:
		tries += 1
		var cx := rng.randf_range(-6, L + 6)
		var cy := rng.randf_range(-6, L + 6)
		var tall := rng.randf()
		var dry := rng.randf()
		var n := 2 + rng.randi() % 6
		if absf(cx - col.stream_x_at(clampf(cy, st0, L))) < 3.2 and cy > st0 - 3.0:
			continue
		if _on_path(cx, cy, 1.6):
			continue
		if cx > yd["x0"] + 1.5 and cx < yd["x1"] - 1.5 and cy > yd["y0"] + 1.5 and cy < yd["y1"] - 1.5 and rng.randf() < 0.93:
			continue
		var c := Vector2(cx, cy)
		if c.distance_to(sh) < 6.4 or c.distance_to(wl) < 2.6:
			continue
		var bad := false
		for cv in sem["caves"]:
			bad = bad or c.distance_to(Vector2(cv["x"], cv["y"])) < cv["rock"] + 3.4
		for b in sem["buildings"]:
			var f: Dictionary = b["footprint"]
			bad = bad or (cx > f["x0"] - 1.1 and cx < f["x1"] + 1.1 and cy > f["y0"] - 1.1 and cy < f["y1"] + 3.3)
		if bad:
			continue
		for i in n:
			var s := 0.32 + tall * 0.38 + rng.randf() * 0.3
			var r := rng.randf()
			var k := 0.5 + r * 0.45
			items.append([Transform3D(Basis(Vector3.RIGHT, (r - 0.5) * 0.2) * Basis(Vector3.UP, r * 40.0) * Basis.from_scale(Vector3(s * 0.9, s * (0.75 + r * 0.6), s * 0.9)), Vector3(cx + rng.randf_range(-0.75, 0.75), -0.03, cy + rng.randf_range(-0.75, 0.75))), Color(k * (0.92 + dry * 0.4), k, k * (0.85 - dry * 0.2))])
	# 풀 칸들을 한 노드 밑에 둔다(main.gd가 grass_node로 켜고 끄고 보이는 거리를 바꾼다)
	grass_node = GrassGroup.new()
	root.add_child(grass_node)
	grass_node.tiles = _chunk(blade, mat, items, 24.0, false, 0.0, 57.0, grass_node)


func _add(n: Node3D, parent: Node3D = null) -> Node3D:
	(parent if parent else root).add_child(n)
	return n

func _mi(mesh: Mesh, mat: Material, xf := Transform3D.IDENTITY, shadow := true) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mat
	m.transform = xf
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(m)
	return m

func _multi(mesh: Mesh, mat: Material, xfs: Array, colors: Array = [], shadow := true, vis_end := 0.0) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = colors.size() > 0
	mm.mesh = mesh
	mm.instance_count = xfs.size()
	for i in xfs.size():
		mm.set_instance_transform(i, xfs[i])
		if mm.use_colors:
			mm.set_instance_color(i, colors[i])
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	if vis_end > 0.0:
		mi.visibility_range_end = vis_end
		mi.visibility_range_end_margin = 10.0
		mi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
	root.add_child(mi)
	return mi

func _inst_xfs(key: String) -> Array:
	var out := []
	if not inst.has(key):
		return out
	for i in inst[key]:
		out.append(Transform3D(Geo.b_basis(i["r"], i["s"]), Geo.b2g(i["p"])))
	return out

func _jangseung() -> void:
	for j in sem["jangseung"]:
		root.add_child(Jangseung.build(j))

## 길 둘레(길 폭/2 + extra/2 안쪽)를 1m에 4칸 격자로 미리 칠해 둔다.
## 예전에는 풀 한 포기마다 모든 길 선분과 거리를 재서 시작이 2초 넘게 걸렸다.
const _PM_RES := 4
var _path_mask := PackedByteArray()
var _path_mask_extra := -1.0
func _on_path(x: float, z: float, extra: float) -> bool:
	if _path_mask_extra != extra:
		_build_path_mask(extra)
	var px := int(x * _PM_RES)
	var pz := int(z * _PM_RES)
	var n := int(L) * _PM_RES
	if px < 0 or pz < 0 or px >= n or pz >= n:
		return false
	return _path_mask[pz * n + px] == 1

func _build_path_mask(extra: float) -> void:
	_path_mask_extra = extra
	var n := int(L) * _PM_RES
	_path_mask = PackedByteArray()
	_path_mask.resize(n * n)
	_path_mask.fill(0)
	for p in sem["paths"]:
		var pts: Array = p["points"]
		var r: float = p["width"] * 0.5 + extra * 0.5
		for k in pts.size() - 1:
			var a := Vector2(pts[k][0], pts[k][1])
			var b := Vector2(pts[k + 1][0], pts[k + 1][1])
			var x0 := int(maxf(0, (minf(a.x, b.x) - r - 1) * _PM_RES))
			var x1 := int(minf(n - 1, (maxf(a.x, b.x) + r + 1) * _PM_RES))
			var y0 := int(maxf(0, (minf(a.y, b.y) - r - 1) * _PM_RES))
			var y1 := int(minf(n - 1, (maxf(a.y, b.y) + r + 1) * _PM_RES))
			for py in range(y0, y1 + 1):
				for px in range(x0, x1 + 1):
					if _path_mask[py * n + px] == 0 and Geo.seg_dist(Vector2((px + 0.5) / _PM_RES, (py + 0.5) / _PM_RES), a, b) < r:
						_path_mask[py * n + px] = 1

func _wisps() -> void:
	# 혼불: 굴과 호식총 둘레를 떠도는 푸른 불
	var places := []
	for c in sem["caves"]:
		places.append(Vector3(c["x"], 0, c["y"] + 4))
	places.append(Vector3(sem["shrine"]["x"], 0, sem["shrine"]["y"]))
	var quad := QuadMesh.new()
	quad.size = Vector2(0.5, 0.5)
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/wisp.gdshader")
	for pl in places:
		for k in 3:
			var n := Node3D.new()
			n.position = pl + Vector3(rng.randf_range(-4, 4), 1.5, rng.randf_range(-4, 4))
			n.set_meta("home", n.position)
			n.set_meta("phase", rng.randf() * 10.0)
			var q := MeshInstance3D.new()
			q.mesh = quad
			q.material_override = mat
			q.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			n.add_child(q)
			var l := OmniLight3D.new()
			l.light_color = Color("#7fb2ff")
			l.light_energy = 0.6
			l.omni_range = 4
			l.light_volumetric_fog_energy = 4.0
			n.add_child(l)
			root.add_child(n)
			wisps.append(n)

func update_wisps(t: float) -> void:
	for w in wisps:
		var h: Vector3 = w.get_meta("home")
		var ph: float = w.get_meta("phase")
		w.position = h + Vector3(sin(t * 0.3 + ph) * 2.0, sin(t * 0.8 + ph * 2.0) * 0.4, cos(t * 0.25 + ph) * 2.0)

## 레이캐스트용 정적 충돌체(시야, 카메라 끼임 방지)
func _ruler_colliders() -> void:
	var body := StaticBody3D.new()
	body.name = "Colliders"
	root.add_child(body)
	var c: Dictionary = sem["colliders"]
	for q in c["rects"]:
		var sh := CollisionShape3D.new()
		var b := BoxShape3D.new()
		b.size = Vector3(q["x1"] - q["x0"], q["top"], q["y1"] - q["y0"])
		sh.shape = b
		sh.position = Vector3((q["x0"] + q["x1"]) * 0.5, q["top"] * 0.5, (q["y0"] + q["y1"]) * 0.5)
		body.add_child(sh)
	for s in c["segs"]:
		var a := Vector3(s["ax"], 0, s["ay"])
		var e := Vector3(s["bx"], 0, s["by"])
		var sh := CollisionShape3D.new()
		var b := BoxShape3D.new()
		b.size = Vector3(a.distance_to(e) + s["h"] * 2, s["top"], s["h"] * 2)
		sh.shape = b
		sh.transform = Transform3D(Basis(Vector3.UP, atan2(-(e.z - a.z), e.x - a.x)), (a + e) * 0.5 + Vector3(0, s["top"] * 0.5, 0))
		body.add_child(sh)
	for ci in c["circles"]:
		var sh := CollisionShape3D.new()
		var cy := CylinderShape3D.new()
		cy.radius = ci["r"]
		cy.height = ci["top"]
		sh.shape = cy
		sh.position = Vector3(ci["x"], ci["top"] * 0.5, ci["y"])
		body.add_child(sh)
	var gnd := CollisionShape3D.new()
	gnd.shape = WorldBoundaryShape3D.new()
	body.add_child(gnd)


## 풀 칸 묶음: 칸마다 MultiMeshInstance3D. visible과 visibility_range_end를 모든 칸에 똑같이 준다.
class GrassGroup extends Node3D:
	var tiles: Array = []
	var visibility_range_end: float:
		set(v):
			for t in tiles:
				t.visibility_range_end = v + 17.0   # 칸 가운데 기준이라 칸 반 대각선만큼 더
		get:
			return tiles[0].visibility_range_end - 17.0 if tiles.size() else 0.0
