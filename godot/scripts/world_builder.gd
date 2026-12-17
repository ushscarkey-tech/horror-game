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
	_rocks()
	_grass()
	_wisps()
	_ruler_colliders()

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

# ------------------------------------------------------------------ 땅

func _ground() -> void:
	var res := 4 if L <= 130.0 else (3 if L <= 180.0 else 2)  # 1m에 몇 픽셀(큰 맵은 줄여서 시작이 늦지 않게)
	var n := int(L) * res
	var img := Image.create(n, n, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var data := PackedByteArray()
	data.resize(n * n * 4)
	data.fill(0)
	# 북쪽 숲(G)
	var poly: Array = sem["ground"]["forest_north"]["polygon"]
	var col := MapCol.new(sem)
	var st0: float = sem["stream"]["points"][0][1]
	var forest_y := 0.0
	for q in poly:
		forest_y = maxf(forest_y, q[1])
	for py in n:
		var y := (py + 0.5) / res
		var stx := col.stream_x_at(maxf(y, st0))
		var sx := stx + 2.6
		for px in n:
			var x := (px + 0.5) / res
			var idx := (py * n + px) * 4
			if y < forest_y + 1.0 and Geo.in_poly(Vector2(x, y), poly):
				data[idx + 1] = 255
			if x > sx:
				data[idx + 1] = 255
			var sd := absf(x - stx)
			if sd < 4.2 and y > st0 - 2.0:
				data[idx + 3] = int(clampf((4.2 - sd) / 1.6, 0.0, 1.0) * 255)
	# 마당(B)
	var yd: Dictionary = sem["yard"]
	for py in range(int(yd["y0"] * res), int(yd["y1"] * res)):
		for px in range(int(yd["x0"] * res), int(yd["x1"] * res)):
			data[(py * n + px) * 4 + 2] = 255
	# 길(R): 선분마다 둘레만 칠한다
	for p in sem["paths"]:
		var pts: Array = p["points"]
		var hw: float = p["width"] * 0.5 + 0.3
		for k in pts.size() - 1:
			var a := Vector2(pts[k][0], pts[k][1])
			var b := Vector2(pts[k + 1][0], pts[k + 1][1])
			var x0 := int(maxf(0, (minf(a.x, b.x) - hw - 1) * res))
			var x1 := int(minf(n - 1, (maxf(a.x, b.x) + hw + 1) * res))
			var y0 := int(maxf(0, (minf(a.y, b.y) - hw - 1) * res))
			var y1 := int(minf(n - 1, (maxf(a.y, b.y) + hw + 1) * res))
			for py in range(y0, y1 + 1):
				for px in range(x0, x1 + 1):
					var q := Vector2((px + 0.5) / res, (py + 0.5) / res)
					var d := Geo.seg_dist(q, a, b)
					if d < hw:
						var v := int(clampf((hw - d) / 0.8, 0.0, 1.0) * 255)
						var idx := (py * n + px) * 4
						if v > data[idx]:
							data[idx] = v
							if p["forest_path"]:
								data[idx + 1] = mini(data[idx + 1], 255 - v)
	img.set_data(n, n, false, Image.FORMAT_RGBA8, data)
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/ground.gdshader")
	mat.set_shader_parameter("mask", tex)
	mat.set_shader_parameter("map_size", L)
	var plane := PlaneMesh.new()
	plane.size = Vector2(700, 700) + Vector2.ONE * (L - 120.0) * 2.0
	plane.subdivide_width = 8
	plane.subdivide_depth = 8
	var g := _mi(plane, mat, Transform3D(Basis(), Vector3(L * 0.5, 0, L * 0.5)), false)
	g.name = "Ground"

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
	for p in pts:
		_mi(disc, mat, Transform3D(Basis(), Vector3(p[0], 0.028, p[1])), false)

func _rocks() -> void:
	var sph := SphereMesh.new()
	sph.radial_segments = 16
	sph.rings = 10
	for key in ["stream_bank_stone", "cave_boulder", "shrine_ring_stone", "shrine_pile_stone"]:
		var xfs := _inst_xfs(key)
		var m := Mat.rock("rock_" + key, Color("#6e6a62") if key != "cave_boulder" else Color("#55524c"), 0.6 if key != "shrine_pile_stone" else 0.2)
		_multi(sph, m, xfs)

func _mountains() -> void:
	# 멀리 두 겹 산 능선(실루엣)
	var mat := Mat.simple("mountain", Color("#0d1110"), 1.0)
	var mat2 := Mat.simple("mountain2", Color("#151a1c"), 1.0)
	for layer in 2:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var R := 330.0 + layer * 120.0 + (L - 120.0) * 0.75
		var segs := 160
		var prev_top := Vector3.ZERO
		var prev_bot := Vector3.ZERO
		for i in segs + 1:
			var a := TAU * i / segs
			var hgt := 30.0 + layer * 35.0
			hgt += sin(a * 3.0 + layer) * 18.0 + sin(a * 7.0 + 1.3 * layer) * 10.0 + sin(a * 17.0) * 4.0 + sin(a * 31.0 + layer) * 2.0
			var c := Vector3(L * 0.5 + cos(a) * R, 0, L * 0.5 + sin(a) * R)
			var top := c + Vector3(0, hgt, 0)
			var bot := c + Vector3(0, -5, 0)
			if i > 0:
				for v in [prev_bot, prev_top, bot, bot, prev_top, top]:
					st.add_vertex(v)
			prev_top = top
			prev_bot = bot
		st.generate_normals()
		var mi := _mi(st.commit(), mat if layer == 0 else mat2, Transform3D.IDENTITY, false)
		mi.material_override.cull_mode = BaseMaterial3D.CULL_DISABLED

# ------------------------------------------------------------------ 건물

func _building(b: Dictionary) -> void:
	var fp: Dictionary = b["footprint"]
	var h: Dictionary = b["heights"]
	var straw: bool = String(b["roof"]).begins_with("choga")
	var cx: float = (fp["x0"] + fp["x1"]) * 0.5
	var cz: float = (fp["y0"] + fp["y1"]) * 0.5
	var w: float = fp["w"]
	var d: float = fp["d"]
	var base_h: float = h["base_stone"]
	var wall_h: float = h["wall"]
	var inset: float = b["wall_inset"]
	var node := Node3D.new()
	node.name = b["key"]
	node.position = Vector3(cx, 0, cz)
	root.add_child(node)

	# 기단(돌)
	var base := MeshInstance3D.new()
	base.mesh = Geo.box(Vector3(w, base_h, d))
	base.material_override = Mat.stone()
	base.position.y = base_h * 0.5
	node.add_child(base)
	# 벽
	var ww := w - inset * 2
	var wd := d - inset * 2
	var wall := MeshInstance3D.new()
	wall.mesh = Geo.box(Vector3(ww, wall_h, wd))
	wall.material_override = Mat.clay() if straw else Mat.plaster()
	wall.position.y = base_h + wall_h * 0.5
	node.add_child(wall)
	# 기둥과 인방
	var post := Geo.box(Vector3(0.26, wall_h + 0.1, 0.26))
	var bays := maxi(2, int(round(ww / 2.4)))
	var bay_w := ww / bays
	for i in bays + 1:
		for zs in [-1, 1]:
			var p := MeshInstance3D.new()
			p.mesh = post
			p.material_override = Mat.wood()
			p.position = Vector3(-ww * 0.5 + i * bay_w, base_h + wall_h * 0.5, zs * (wd * 0.5 + 0.03))
			node.add_child(p)
	var side_bays := maxi(1, int(round(wd / 2.4)))
	for i in range(1, side_bays):
		for xs in [-1, 1]:
			var p := MeshInstance3D.new()
			p.mesh = post
			p.material_override = Mat.wood()
			p.position = Vector3(xs * (ww * 0.5 + 0.03), base_h + wall_h * 0.5, -wd * 0.5 + i * wd / side_bays)
			node.add_child(p)
	for y in [base_h + 0.15, base_h + wall_h - 0.2]:
		for zs in [-1, 1]:
			var beam := MeshInstance3D.new()
			beam.mesh = Geo.box(Vector3(ww + 0.2, 0.22, 0.2))
			beam.material_override = Mat.wood_h()
			beam.position = Vector3(0, y, zs * (wd * 0.5 + 0.06))
			node.add_child(beam)
		for xs in [-1, 1]:
			var beam := MeshInstance3D.new()
			beam.mesh = Geo.box(Vector3(0.2, 0.22, wd + 0.2))
			beam.material_override = Mat.wood_h()
			beam.position = Vector3(xs * (ww * 0.5 + 0.06), y, 0)
			node.add_child(beam)
	# 남쪽(+Z) 창호문: 칸마다
	var lit: bool = b["lit_inside"]
	var door_mesh := Geo.box(Vector3(bay_w * 0.62, 2.0, 0.05))
	var lattice_v := Geo.box(Vector3(0.03, 2.0, 0.07))
	var lattice_h := Geo.box(Vector3(bay_w * 0.62, 0.03, 0.07))
	for i in bays:
		var x := -ww * 0.5 + (i + 0.5) * bay_w
		var door := MeshInstance3D.new()
		door.mesh = door_mesh
		door.material_override = Mat.paper(lit)
		door.position = Vector3(x, base_h + 0.2 + 1.0, wd * 0.5 + 0.04)
		node.add_child(door)
		for k in 5:
			var lv := MeshInstance3D.new()
			lv.mesh = lattice_v
			lv.material_override = Mat.wood()
			lv.position = door.position + Vector3(-bay_w * 0.31 + k * bay_w * 0.155, 0, 0.02)
			node.add_child(lv)
		for k in 7:
			var lh := MeshInstance3D.new()
			lh.mesh = lattice_h
			lh.material_override = Mat.wood()
			lh.position = door.position + Vector3(0, -1.0 + k * 0.333, 0.02)
			node.add_child(lh)
	if lit:
		var l := OmniLight3D.new()
		l.light_color = Color("#ffa04a")
		l.light_energy = 2.2
		l.omni_range = 9.0
		l.omni_attenuation = 1.4
		l.shadow_enabled = quality >= 2
		l.position = Vector3(0, base_h + 1.4, wd * 0.5 + 1.2)
		l.light_volumetric_fog_energy = 1.5
		node.add_child(l)
		house_lights.append(l)
	# 마루
	if b.get("maru") != null:
		var mr: Dictionary = b["maru"]
		var maru := MeshInstance3D.new()
		maru.mesh = Geo.box(Vector3(mr["width"], 0.12, mr["depth"]))
		maru.material_override = Mat.pale_wood()
		maru.position = Vector3(mr["center_x"] - cx, mr["height"] - 0.06, (mr["y0"] + mr["y1"]) * 0.5 - cz)
		node.add_child(maru)
		var leg := Geo.box(Vector3(0.14, mr["height"], 0.14))
		var n := int(mr["width"] / 2.0) + 1
		for i in n:
			var lg := MeshInstance3D.new()
			lg.mesh = leg
			lg.material_override = Mat.wood()
			lg.position = Vector3(mr["center_x"] - cx - mr["width"] * 0.5 + 0.1 + i * (mr["width"] - 0.2) / (n - 1), mr["height"] * 0.5, mr["y1"] - cz - 0.1)
			node.add_child(lg)
		# 마루 밑 그늘
		var shade := MeshInstance3D.new()
		shade.mesh = Geo.box(Vector3(mr["width"] - 0.2, 0.02, mr["depth"] - 0.1))
		shade.material_override = Mat.simple("under_maru", Color(0.02, 0.02, 0.02))
		shade.position = Vector3(mr["center_x"] - cx, 0.011, (mr["y0"] + mr["y1"]) * 0.5 - cz)
		node.add_child(shade)
	# 지붕
	var ov: Dictionary = b["roof_overhang"]
	var rw: float = w + ov["along_ridge"] * 2
	var rd: float = d + ov["across"] * 2
	var roof := MeshInstance3D.new()
	roof.mesh = Geo.roof_mesh(rw, rd, h["roof_height"] + (0.2 if not straw else 0.4), straw)
	roof.material_override = Mat.roof(straw)
	roof.position.y = h["eave_at"] - (0.05 if not straw else 0.1)
	node.add_child(roof)
	# 서까래 끝(처마 밑)
	if not straw:
		var raft := Geo.box(Vector3(0.12, 0.12, ov["across"] + 0.4))
		var nr := int(rw / 0.5)
		var xfs := []
		for i in nr:
			var x := -rw * 0.5 + 0.25 + i * 0.5
			for zs in [-1, 1]:
				xfs.append(Transform3D(Basis(), Vector3(cx + x, h["eave_at"] - 0.12, cz + zs * (d * 0.5 + ov["across"] * 0.4))))
		_multi(raft, Mat.wood(), xfs, [], false)
		# 용마루
		var ridge := MeshInstance3D.new()
		ridge.mesh = Geo.box(Vector3(rw - rd + 0.6, 0.38, 0.5))
		ridge.material_override = Mat.simple("ridge", Color("#232427"), 0.6)
		ridge.position.y = h["eave_at"] + h["roof_height"] + 0.25
		node.add_child(ridge)
	else:
		# 초가 용마루 짚
		var rid := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.28
		cyl.bottom_radius = 0.28
		cyl.height = rw - rd + 1.2
		rid.mesh = cyl
		rid.material_override = Mat.roof(true)
		rid.rotation.z = PI * 0.5
		rid.position.y = h["eave_at"] + h["roof_height"] + 0.15
		node.add_child(rid)
	if straw and b["key"] == "smithy":
		# 대장간 화덕 불빛
		var fire := OmniLight3D.new()
		fire.light_color = Color("#ff6a2a")
		fire.light_energy = 1.4
		fire.omni_range = 6
		fire.position = Vector3(0, 1.2, wd * 0.5 + 0.8)
		node.add_child(fire)
		house_lights.append(fire)
	for c in node.get_children():
		if c is GeometryInstance3D:
			c.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON

# ------------------------------------------------------------------ 담장

func _wall(w: Dictionary) -> void:
	var stone: bool = w["kind"] == "stone"
	var th: float = w["thickness"]
	var hh: float = w["height"]
	for s in w["segments"]:
		var a := Vector3(s["from"][0], 0, s["from"][1])
		var b := Vector3(s["to"][0], 0, s["to"][1])
		var mid := (a + b) * 0.5
		var L := a.distance_to(b)
		var yaw := atan2(-(b.z - a.z), b.x - a.x)
		var basis := Basis(Vector3.UP, yaw)
		if stone:
			# 돌을 하나씩 쌓는다
			var sph := SphereMesh.new()
			sph.radial_segments = 10
			sph.rings = 6
			var xfs := []
			var rows := 4
			for r in rows:
				var nstone := int(L / 0.55) + 1
				for k in nstone:
					var t := (k + (0.5 if r % 2 else 0.0)) / nstone
					if t > 1.0:
						continue
					var p := a.lerp(b, t)
					var sz := Vector3(rng.randf_range(0.3, 0.42), rng.randf_range(0.18, 0.24), th * 0.5 * rng.randf_range(0.8, 1.05))
					var xf := Transform3D(basis * Basis(Vector3.UP, rng.randf_range(-0.3, 0.3)) * Basis.from_scale(sz), p + Vector3(0, 0.16 + r * (hh - 0.2) / rows, 0))
					xfs.append(xf)
			_multi(sph, Mat.rock("wallstone", Color("#77736a"), 0.35, 0.12), xfs)
			var core := _mi(Geo.box(Vector3(L, hh * 0.9, th * 0.6)), Mat.dark_stone(), Transform3D(basis, mid + Vector3(0, hh * 0.45, 0)))
		else:
			_mi(Geo.box(Vector3(L, hh, th)), Mat.clay(), Transform3D(basis, mid + Vector3(0, hh * 0.5, 0)))
			# 기와 얹음: 삼각 단면
			var cap: Dictionary = w["cap"]
			var pm := PrismMesh.new()
			pm.size = Vector3(cap["width"], cap["height"], L + 0.3)
			_mi(pm, Mat.roof(false), Transform3D(basis * Basis(Vector3.UP, PI * 0.5), mid + Vector3(0, hh + cap["height"] * 0.5, 0)))
			var cap_base := _mi(Geo.box(Vector3(L + 0.2, 0.08, cap["width"] * 0.95)), Mat.simple("ridge", Color("#232427"), 0.6), Transform3D(basis, mid + Vector3(0, hh + 0.02, 0)))

func _fence() -> void:
	var f: Dictionary = sem["fence"]
	var xfs := _inst_xfs("fence_post")
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.03
	cyl.bottom_radius = 0.035
	cyl.height = 1.0
	cyl.radial_segments = 5
	_multi(cyl, Mat.pale_wood(), xfs)
	var pts: Array = f["points"]
	for k in pts.size() - 1:
		var a := Vector3(pts[k][0], 0, pts[k][1])
		var b := Vector3(pts[k + 1][0], 0, pts[k + 1][1])
		var yaw := atan2(-(b.z - a.z), b.x - a.x)
		for rh in f["rails_at"]:
			_mi(Geo.box(Vector3(a.distance_to(b), 0.04, 0.04)), Mat.pale_wood(), Transform3D(Basis(Vector3.UP, yaw), (a + b) * 0.5 + Vector3(0, rh, 0)))

# ------------------------------------------------------------------ 나무와 풀

func _pine_meshes() -> Array:
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.14
	trunk.bottom_radius = 0.32
	trunk.height = 1.0
	trunk.radial_segments = 9
	var tm := ArrayMesh.new()
	tm.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, trunk.get_mesh_arrays())
	# 중심을 바닥으로
	var st := SurfaceTool.new()
	st.create_from(tm, 0)
	var arr := st.commit_to_arrays()
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	for i in verts.size():
		verts[i].y += 0.5
	arr[Mesh.ARRAY_VERTEX] = verts
	var t2 := ArrayMesh.new()
	t2.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	var canopy := SphereMesh.new()
	canopy.radial_segments = 18
	canopy.rings = 10
	return [t2, canopy]

func _trees() -> void:
	# 시드 1의 북쪽 숲 나무는 빼고(판마다 set_forest로 다시 세운다) 나머지만 세운다
	var pm := _pine_meshes()
	var bark := Mat.surface("bark", Color("#5b4636"), Color("#231a14"), 3.0, 2.0, 0.95, Vector3(1.0, 0.25, 1.0))
	var seed1 := Forest.generate(sem, 1)
	var skip := []
	var trunks := []
	for x in _inst_xfs("pine_trunk"):
		var o: Vector3 = x.origin
		var f := false
		for t in seed1:
			if absf(t["x"] - o.x) < 0.05 and absf(t["y"] - o.z) < 0.05:
				f = true
		if f:
			skip.append(Vector2(o.x, o.z))
		else:
			trunks.append(x)
	_multi(pm[0], bark, trunks)
	var xfs := []
	var cols := []
	var all := _inst_xfs("pine_canopy_clump")
	for i in all.size():
		var o: Vector3 = all[i].origin
		var f := false
		for sp in skip:
			if Vector2(o.x, o.z).distance_to(sp) < 3.2:
				f = true
		if not f:
			xfs.append(all[i])
			cols.append(Color(inst["pine_canopy_clump"][i].get("c", "#536e5a")).lightened(0.15))
	_multi(pm[1], Mat.foliage("pine", Color("#1f3324"), Color("#3f5a3b"), 0.32, 0.05), xfs, cols)
	set_forest(seed1)

var _forest_nodes: Array = []

## 북쪽 숲 나무 30그루를 이 판의 시드대로 세운다(웹과 같은 자리)
func set_forest(trees: Array) -> void:
	for n in _forest_nodes:
		n.queue_free()
	_forest_nodes.clear()
	var pm := _pine_meshes()
	var bark := Mat.surface("bark", Color("#5b4636"), Color("#231a14"), 3.0, 2.0, 0.95, Vector3(1.0, 0.25, 1.0))
	var r := RandomNumberGenerator.new()
	var trunks := []
	var clumps := []
	var cols := []
	for t in trees:
		r.seed = int(t["r"] * 100000)
		var s: float = t["s"]
		var th: float = (4.2 + t["r"] * 1.6) * s
		trunks.append(Transform3D(Basis.from_scale(Vector3(s, th, s)), Vector3(t["x"], 0, t["y"])))
		for k in 4:
			var a: float = TAU * k / 4.0 + t["r"] * 3.0
			var y: float = th * (0.72 + 0.1 * k)
			var sc: Vector3 = Vector3(2.2, 1.05, 2.0) * s * (1.1 - 0.15 * k)
			clumps.append(Transform3D(Basis(Vector3.UP, a) * Basis.from_scale(sc), Vector3(t["x"] + cos(a) * 0.5 * s, y, t["y"] + sin(a) * 0.5 * s)))
			cols.append(Color("#536e5a").lightened(0.15) * r.randf_range(0.85, 1.1))
	_forest_nodes.append(_multi(pm[0], bark, trunks))
	_forest_nodes.append(_multi(pm[1], Mat.foliage("pine", Color("#1f3324"), Color("#3f5a3b"), 0.32, 0.05), clumps, cols))
	# 당산나무 근처 등 원작에서 일부러 넣은 가지 그림자 효과는 생략

func _outer_forest() -> void:
	# 마을 밖 숲(장식, 충돌 없음): 원작보다 빽빽하게 깊이감을 준다
	var pm := _pine_meshes()
	var trunks := []
	var clumps := []
	var cols := []
	var count := roundi(420 * SC)
	var col := MapCol.new(sem)
	var tries := 0
	while trunks.size() < count and tries < count * 10:
		tries += 1
		var x := rng.randf_range(-90, L + 90)
		var z := rng.randf_range(-90, L + 90)
		var inside := x > -2 and x < L + 2 and z > -2 and z < L + 2
		if inside:
			continue
		# 동쪽 개울 건너는 마을 안이라도 숲
		_add_pine(x, z, trunks, clumps, cols)
	# 개울 건너편 숲
	var st0: float = sem["stream"]["points"][0][1]
	for i in roundi(90 * SC):
		var z := rng.randf_range(st0 - 2.0, L)
		var x := col.stream_x_at(maxf(z, st0)) + rng.randf_range(4.0, 12.0)
		if x < L + 2:
			_add_pine(x, z, trunks, clumps, cols)
	var bark := Mat.surface("bark", Color("#5b4636"), Color("#231a14"), 3.0, 2.0, 0.95, Vector3(1.0, 0.25, 1.0))
	_multi(pm[0], bark, trunks, [], false, 220.0)
	_multi(pm[1], Mat.foliage("pine", Color("#1f3324"), Color("#3f5a3b"), 0.32, 0.05), clumps, cols, false, 230.0)

func _add_pine(x: float, z: float, trunks: Array, clumps: Array, cols: Array) -> void:
	var s := rng.randf_range(0.85, 1.35)
	var th := rng.randf_range(5.0, 8.5) * s
	trunks.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU) * Basis.from_scale(Vector3(s, th, s)), Vector3(x, 0, z)))
	var n := 4 + rng.randi() % 3
	for k in n:
		var a := rng.randf() * TAU
		var r := rng.randf_range(0.2, 1.4) * s
		var y := th * rng.randf_range(0.62, 1.05)
		var sc := Vector3(rng.randf_range(1.6, 2.6), rng.randf_range(0.8, 1.3), rng.randf_range(1.6, 2.6)) * s * (1.15 - (y / th) * 0.35)
		clumps.append(Transform3D(Basis(Vector3.UP, a) * Basis.from_scale(sc), Vector3(x + cos(a) * r, y, z + sin(a) * r)))
		cols.append(Color(0.9, 1.0, 0.9) * rng.randf_range(0.75, 1.15))

func _bushes() -> void:
	var sph := SphereMesh.new()
	sph.radial_segments = 16
	sph.rings = 10
	var xfs := _inst_xfs("bush_lump")
	var cols := []
	for i in inst["bush_lump"]:
		cols.append(Color(i.get("c", "#658661")).darkened(0.1))
	_multi(sph, Mat.foliage("bush", Color("#24331f"), Color("#4c6338"), 0.28, 0.03), xfs, cols)

func _haystacks() -> void:
	var prof := [[1.17, 0.0], [1.2, 0.4], [1.15, 1.0], [0.95, 1.45], [0.6, 1.8], [0.2, 2.0], [0.0, 2.05]]
	var mesh := Geo.lathe(prof, 18)
	var straw := Mat.roof(true)
	for h in sem["haystacks"]:
		_mi(mesh, straw, Transform3D(Basis(Vector3.UP, rng.randf() * TAU), Vector3(h["x"], 0, h["y"])))
		var tor := TorusMesh.new()
		tor.inner_radius = 0.72
		tor.outer_radius = 0.8
		var rope_r := 0.98
		_mi(tor, Mat.simple("rope", Color("#3d3020")), Transform3D(Basis.from_scale(Vector3(1.32, 1, 1.32)), Vector3(h["x"], h["rope_height"], h["y"])))

func _jangdok() -> void:
	var jar := Geo.lathe([[0.0, 0.0], [0.24, 0.0], [0.36, 0.2], [0.43, 0.5], [0.42, 0.7], [0.33, 0.86], [0.25, 0.9], [0.26, 0.96], [0.0, 0.96]], 22)
	var lid := CylinderMesh.new()
	lid.top_radius = 0.2
	lid.bottom_radius = 0.3
	lid.height = 0.08
	for j in sem["jangdok"]:
		var base: Dictionary = j["base"]
		_mi(Geo.box(Vector3(base["w"], base["h"], base["d"])), Mat.stone(), Transform3D(Basis(), Vector3(j["x"], base["h"] * 0.5, j["y"])))
	var xfs := _inst_xfs("onggi_jar")
	_multi(jar, Mat.glaze(), xfs)
	var lids := []
	for x in xfs:
		var t: Transform3D = x
		lids.append(Transform3D(Basis.from_scale(Vector3(t.basis.x.length(), 1, t.basis.x.length())), t.origin + Vector3(0, 0.96 * t.basis.y.length() + 0.04, 0)))
	_multi(lid, Mat.glaze(), lids)

# ------------------------------------------------------------------ 장소들

func _dangsan() -> void:
	var t: Dictionary = sem["dangsan_tree"]
	var p := Vector3(t["x"], 0, t["y"])
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.45
	trunk.bottom_radius = 0.9
	trunk.height = 5.5
	trunk.radial_segments = 14
	var bark := Mat.surface("oldbark", Color("#4a3c30"), Color("#1a1410"), 2.0, 2.5, 0.95, Vector3(1.0, 0.3, 1.0))
	_mi(trunk, bark, Transform3D(Basis(), p + Vector3(0, 2.75, 0)))
	# 큰 가지
	for k in 5:
		var a := TAU * k / 5.0 + 0.4
		var br := CylinderMesh.new()
		br.top_radius = 0.12
		br.bottom_radius = 0.3
		br.height = 3.5
		var bas := Basis(Vector3.UP, a) * Basis(Vector3(0, 0, 1), 0.9)
		_mi(br, bark, Transform3D(bas, p + Vector3(0, 4.6, 0) + bas.y * 1.6))
	var sph := SphereMesh.new()
	sph.radial_segments = 20
	sph.rings = 12
	var xfs := []
	var cols := []
	for k in 14:
		var a := rng.randf() * TAU
		var r := rng.randf_range(0.5, 4.2)
		xfs.append(Transform3D(Basis.from_scale(Vector3(2.6, 1.6, 2.6) * rng.randf_range(0.8, 1.3)), p + Vector3(cos(a) * r, rng.randf_range(6.0, 9.0), sin(a) * r)))
		cols.append(Color(1, 1, 1) * rng.randf_range(0.8, 1.1))
	_multi(sph, Mat.foliage("dangsan", Color("#263a22"), Color("#56703f"), 0.4, 0.04), xfs, cols)
	# 금줄과 오색천
	var tor := TorusMesh.new()
	tor.inner_radius = 0.78
	tor.outer_radius = 0.86
	# 금줄 사보타지 때 통째로 숨기려고 한 묶음으로 둔다
	dangsan_rope = Node3D.new()
	root.add_child(dangsan_rope)
	var rope := _mi(tor, Mat.simple("straw_rope", Color("#b49a62")), Transform3D(Basis(), p + Vector3(0, 1.6, 0)))
	rope.reparent(dangsan_rope)
	var cloth_cols := [Color("#a52a2a"), Color("#d8c040"), Color("#2a5aa5"), Color("#e8e8e0"), Color("#2a7a3a")]
	for k in 10:
		var a := TAU * k / 10.0
		var c: Color = cloth_cols[k % 5]
		var strip := _mi(Geo.box(Vector3(0.12, 0.7, 0.01)), Mat.simple("cloth%d" % (k % 5), c, 0.9), Transform3D(Basis(Vector3.UP, -a + PI * 0.5), p + Vector3(cos(a) * 0.86, 1.25, sin(a) * 0.86)))
		strip.reparent(dangsan_rope)

func _shrine() -> void:
	var s: Dictionary = sem["shrine"]
	var p := Vector3(s["x"], 0, s["y"])
	var mound := SphereMesh.new()
	mound.radius = s["mound"]
	mound.height = s["mound"] * 0.9
	mound.is_hemisphere = true
	_mi(mound, Mat.earth(), Transform3D(Basis(), p))
	# 의식 원(희미하게)
	var ring := TorusMesh.new()
	ring.inner_radius = s["radius"] - 0.08
	ring.outer_radius = s["radius"]
	ring.rings = 64
	_mi(ring, Mat.simple("ritual_ring", Color(0.3, 0.1, 0.1), 0.9, 0.0, Color(0.6, 0.15, 0.1), 0.6), Transform3D(Basis.from_scale(Vector3(1, 0.2, 1)), p + Vector3(0, 0.02, 0)), false)

func _well() -> void:
	var w: Dictionary = sem["well"]
	var p := Vector3(w["x"], 0, w["y"])
	var outer := Geo.lathe([[w["r"] - 0.25, 0.0], [w["r"], 0.0], [w["r"], w["height"]], [w["r"] - 0.25, w["height"]], [w["r"] - 0.25, 0.0]], 24)
	_mi(outer, Mat.stone(), Transform3D(Basis(), p))
	var inner := CylinderMesh.new()
	inner.top_radius = w["r"] - 0.25
	inner.bottom_radius = w["r"] - 0.25
	inner.height = 0.02
	_mi(inner, Mat.simple("well_dark", Color(0.01, 0.012, 0.015), 0.1), Transform3D(Basis(), p + Vector3(0, 0.5, 0)), false)
	for xs in [-1, 1]:
		_mi(Geo.box(Vector3(0.14, 2.2, 0.14)), Mat.wood(), Transform3D(Basis(), p + Vector3(xs * (w["r"] + 0.1), 1.1, 0)))
	_mi(Geo.box(Vector3(w["r"] * 2 + 0.6, 0.12, 0.12)), Mat.wood_h(), Transform3D(Basis(), p + Vector3(0, 2.05, 0)))
	var bucket := CylinderMesh.new()
	bucket.top_radius = 0.18
	bucket.bottom_radius = 0.14
	bucket.height = 0.3
	_mi(bucket, Mat.wood(), Transform3D(Basis(), p + Vector3(0.3, 1.1, 0)))
	_mi(Geo.box(Vector3(0.015, 0.8, 0.015)), Mat.simple("rope", Color("#3d3020")), Transform3D(Basis(), p + Vector3(0.3, 1.65, 0)))

func _clue_board() -> void:
	var c: Dictionary = sem["clue_board"]
	var p := Vector3(c["x"], 0, c["y"])
	for xs in [-1, 1]:
		_mi(Geo.box(Vector3(0.12, 1.8, 0.12)), Mat.wood(), Transform3D(Basis(), p + Vector3(xs * 0.7, 0.9, 0)))
	_mi(Geo.box(Vector3(1.6, 0.9, 0.06)), Mat.pale_wood(), Transform3D(Basis(), p + Vector3(0, 1.35, 0)))
	var lbl := Label3D.new()
	lbl.text = "榜"
	lbl.font_size = 96
	lbl.modulate = Color(0.08, 0.06, 0.05)
	lbl.outline_size = 0
	lbl.position = p + Vector3(0, 1.35, -0.04)
	lbl.rotation.y = PI
	lbl.pixel_size = 0.004
	lbl.shaded = true
	root.add_child(lbl)

func _jangseung() -> void:
	for j in sem["jangseung"]:
		var p := Vector3(j["x"], 0, j["y"])
		var cyl := CylinderMesh.new()
		cyl.top_radius = j["radius"]
		cyl.bottom_radius = j["radius"] * 1.1
		cyl.height = j["height"]
		cyl.radial_segments = 12
		_mi(cyl, Mat.surface("jangseung", Color("#6b5a48"), Color("#2e251c"), 2.5, 1.8, 0.9, Vector3(1, 0.2, 1)), Transform3D(Basis(), p + Vector3(0, j["height"] * 0.5, 0)))
		# 관모
		var hat := CylinderMesh.new()
		hat.top_radius = j["radius"] * 0.8
		hat.bottom_radius = j["radius"] * 1.2
		hat.height = 0.4
		_mi(hat, Mat.simple("jang_hat", Color("#151515")), Transform3D(Basis(), p + Vector3(0, j["height"] + 0.2, 0)))
		# 얼굴: 큰 눈과 이빨(남쪽, 마을 밖을 본다)
		for xs in [-1, 1]:
			var eye := SphereMesh.new()
			eye.radius = 0.07
			eye.height = 0.14
			_mi(eye, Mat.simple("jang_eye", Color("#e8e0d0")), Transform3D(Basis(), p + Vector3(xs * 0.11, j["height"] - 0.45, j["radius"] - 0.02)))
		_mi(Geo.box(Vector3(0.26, 0.06, 0.05)), Mat.simple("jang_eye", Color("#e8e0d0")), Transform3D(Basis(), p + Vector3(0, j["height"] - 0.78, j["radius"] - 0.01)))
		var lbl := Label3D.new()
		var txt := ""
		for ch in String(j["text"]):
			txt += ch + "\n"
		lbl.text = txt.strip_edges()
		lbl.font_size = 64
		lbl.pixel_size = 0.0045
		lbl.line_spacing = -16
		lbl.modulate = Color(0.85, 0.15, 0.1)
		lbl.outline_size = 0
		lbl.shaded = true
		lbl.position = p + Vector3(0, j["height"] * 0.42, j["radius"] + 0.01)
		root.add_child(lbl)

func _caves() -> void:
	for c in sem["caves"]:
		var p := Vector3(c["x"], -0.6, c["y"])
		var dome := SphereMesh.new()
		dome.radius = c["rock"]
		dome.height = c["rock"] * 0.9
		dome.radial_segments = 40
		dome.rings = 20
		dome.is_hemisphere = true
		var m := _mi(dome, Mat.rock("cave_dome", Color("#4e4b46"), 0.5, 0.9), Transform3D(Basis.from_scale(Vector3(1, 1.2, 1)), p))
		# 입구 구멍(남쪽)
		var hole := SphereMesh.new()
		hole.radius = 2.0
		hole.height = 3.2
		hole.is_hemisphere = true
		_mi(hole, Mat.simple("cave_hole", Color(0.0, 0.0, 0.0), 1.0), Transform3D(Basis.from_scale(Vector3(1, 1, 0.25)), Vector3(c["x"], 0.0, c["y"] + c["rock"] - 0.55)), false)
		# 구출 범위 점선(흰 돌)
		var dash := Geo.box(Vector3(0.6, 0.05, 0.14))
		var xfs := []
		var n := 44
		for k in n:
			var a := TAU * k / n
			xfs.append(Transform3D(Basis(Vector3.UP, -a + PI * 0.5), Vector3(c["x"] + cos(a) * c["zone"], 0.03, c["y"] + sin(a) * c["zone"])))
		_multi(dash, Mat.simple("dash", Color("#c8c4b8"), 0.9, 0.0, Color("#556677"), 0.3), xfs, [], false)
		# 굴 안 혼불 빛
		var l := OmniLight3D.new()
		l.light_color = Color("#6fa8ff")
		l.light_energy = 1.2
		l.omni_range = 7
		l.position = Vector3(c["x"], 1.2, c["y"] + c["rock"] + 0.5)
		l.light_volumetric_fog_energy = 3.0
		root.add_child(l)

func _lamps() -> void:
	for lp in sem["lamps"]:
		var p := Vector3(lp["x"], 0, lp["y"])
		_mi(Geo.box(Vector3(0.14, lp["pole_height"], 0.14)), Mat.wood(), Transform3D(Basis(), p + Vector3(0, lp["pole_height"] * 0.5, 0)))
		_mi(Geo.box(Vector3(0.5, 0.08, 0.08)), Mat.wood_h(), Transform3D(Basis(), p + Vector3(0.2, lp["pole_height"] - 0.1, 0)))
		var lantern := Geo.lathe([[0.0, 0.0], [0.14, 0.0], [0.2, 0.1], [0.2, 0.32], [0.14, 0.42], [0.0, 0.42]], 12)
		var lm := _mi(lantern, Mat.simple("lamp_paper", Color("#f0d8b0"), 0.9, 0.0, Color("#ffa040"), 4.0), Transform3D(Basis(), p + Vector3(0.38, lp["lantern_height"] - 0.1, 0)), false)
		var l := OmniLight3D.new()
		l.light_color = Color("#ffa24a")
		l.light_energy = 3.0
		l.omni_range = lp["light_radius"] * 1.3
		l.omni_attenuation = 1.2
		l.shadow_enabled = quality >= 1
		l.shadow_blur = 1.5
		l.light_volumetric_fog_energy = 2.0
		l.position = p + Vector3(0.38, lp["lantern_height"] + 0.1, 0)
		l.set_meta("lantern", lm)
		root.add_child(l)
		lamp_lights.append(l)

func _grass() -> void:
	var blade := ArrayMesh.new()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	# 가는 잎 7장이 모인 풀포기
	var grng := RandomNumberGenerator.new()
	grng.seed = 11
	for k in 7:
		var a := grng.randf() * TAU
		var off := Vector3(grng.randf_range(-0.08, 0.08), 0, grng.randf_range(-0.08, 0.08))
		var dx := Vector3(cos(a), 0, sin(a)) * 0.014
		var hh := grng.randf_range(0.28, 0.5)
		var lean := Vector3(cos(a + 1.57), 0, sin(a + 1.57)) * grng.randf_range(0.05, 0.16)
		var v := [off - dx, off + dx, off + lean + Vector3(0, hh, 0)]
		st.set_uv(Vector2(0, 0)); st.add_vertex(v[0])
		st.set_uv(Vector2(1, 0)); st.add_vertex(v[1])
		st.set_uv(Vector2(0.5, 1)); st.add_vertex(v[2])
	st.generate_normals()
	blade = st.commit()
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/grass.gdshader")
	var col := MapCol.new(sem)
	# 큰 맵은 넓이만큼 늘리되 상한(조금 성기게). 24m 칸마다 따로 묶어서 먼 칸은 아예 그리지 않는다
	var count := roundi(22000 * minf(SC * SC, 3.0))
	const TILE := 24.0
	var tiles := {}   # Vector2i -> [xfs, cols]
	var placed := 0
	var poly: Array = sem["ground"]["forest_north"]["polygon"]
	var tries := 0
	while placed < count and tries < count * 4:
		tries += 1
		var x := rng.randf_range(0, L)
		var z := rng.randf_range(0, L)
		if _on_path(x, z, 1.6):
			continue
		if col.solid_cell(x, z):
			continue
		var yd: Dictionary = sem["yard"]
		if x > yd["x0"] and x < yd["x1"] and z > yd["y0"] and z < yd["y1"] and rng.randf() < 0.85:
			continue
		var s := rng.randf_range(0.6, 1.4)
		var tk := Vector2i(int(x / TILE), int(z / TILE))
		if not tiles.has(tk):
			tiles[tk] = [[], []]
		tiles[tk][0].append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU) * Basis.from_scale(Vector3(s, s * rng.randf_range(0.7, 1.4), s)), Vector3(x, 0, z)))
		tiles[tk][1].append(Color(1, 1, 1) * rng.randf_range(0.7, 1.2))
		placed += 1
	# 풀 칸들을 한 노드 밑에 둔다(main.gd가 grass_node로 켜고 끄고 보이는 거리를 바꾼다)
	grass_node = GrassGroup.new()
	root.add_child(grass_node)
	for tk in tiles:
		var mi := _multi(blade, mat, tiles[tk][0], tiles[tk][1], false, 40.0 + TILE * 0.7)
		mi.reparent(grass_node)
		grass_node.tiles.append(mi)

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
