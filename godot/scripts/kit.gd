class_name Kit
## v2 그래픽: 사진 질감 재질과 한옥·지붕·돌 모양. 웹 v2(assets.js, world.js)와 같은 모양을 고돗에서 만든다.

static var _c := {}

static func tex(n: String) -> Texture2D:
	return load("res://textures/v2/" + n)

static func mesh(n: String) -> Mesh:
	return load("res://models/v2/%s.res" % n)

## 사진 재질. tint는 화면색(sRGB), rep는 반복 횟수
static func photo(name: String, tint := Color.WHITE, rep := Vector2.ONE, depth := 1.0, two_sided := false, vcol := false) -> StandardMaterial3D:
	var key := "%s|%s|%s|%s|%s|%s" % [name, tint.to_html(), rep, depth, two_sided, vcol]
	if _c.has(key):
		return _c[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex(name + ".jpg")
	m.albedo_color = tint
	m.normal_enabled = true
	m.normal_texture = tex(name + "_n.jpg")
	m.normal_scale = depth
	m.uv1_scale = Vector3(rep.x, rep.y, 1)
	m.roughness = 0.93
	m.metallic_specular = 0.25
	m.vertex_color_use_as_albedo = vcol
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	if two_sided:
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	_c[key] = m
	return m

static func flat(c: Color, rough := 0.95) -> StandardMaterial3D:
	return Mat.simple("k_" + c.to_html() + str(rough), c, rough)

static func paper(lit: bool) -> StandardMaterial3D:
	var key := "paper%s" % lit
	if _c.has(key):
		return _c[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex("hanji_lit.jpg" if lit else "hanji.jpg")
	m.roughness = 0.9
	if lit:
		m.albedo_color = Color(0.5, 0.5, 0.5)
		m.emission_enabled = true
		m.emission_texture = m.albedo_texture
		m.emission = Color.BLACK
		m.emission_energy_multiplier = 1.5
	_c[key] = m
	return m

static func shader(key: String, path: String, params: Dictionary) -> ShaderMaterial:
	if _c.has(key):
		return _c[key]
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/v2/%s.gdshader" % path)
	for k in params:
		m.set_shader_parameter(k, params[k])
	_c[key] = m
	return m

static func rock(tint: Color, scale: float) -> ShaderMaterial:
	return shader("rock%s%s" % [tint.to_html(), scale], "rock", {"tex": tex("rock.jpg"), "tint": tint, "scale": scale})

static func card(pine: bool) -> ShaderMaterial:
	return shader("card%s" % pine, "card", {"tex": tex("pinecard.webp" if pine else "leafcard.webp")})

static func lump() -> ShaderMaterial:
	return shader("lump", "lump", {})

## 켜진 등갓
static func paper_glow() -> StandardMaterial3D:
	if _c.has("glow"):
		return _c["glow"]
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.3, 0.25, 0.2)
	m.emission_enabled = true
	m.emission_texture = tex("hanji_lit.jpg")
	m.emission = Color("#6a3c14")
	m.emission_energy_multiplier = 2.6
	_c["glow"] = m
	return m

static func glaze() -> StandardMaterial3D:
	if _c.has("glaze"):
		return _c["glaze"]
	var m := StandardMaterial3D.new()
	m.albedo_color = Color("#4a2f1f")
	m.roughness = 0.32
	m.metallic_specular = 0.6
	_c["glaze"] = m
	return m

# ------------------------------------------------------------------ 모으기: 재질마다 한 면으로 합친 메시

class Bag:
	var sts := {}      # Material -> SurfaceTool
	func add(mesh: Mesh, mat: Material, xf := Transform3D.IDENTITY) -> void:
		if not sts.has(mat):
			var st := SurfaceTool.new()
			st.begin(Mesh.PRIMITIVE_TRIANGLES)
			sts[mat] = st
		for s in mesh.get_surface_count():
			sts[mat].append_from(mesh, s, xf)
	func box(size: Vector3, mat: Material, at: Vector3, uv := Vector2.ZERO, basis := Basis()) -> void:
		add(Kit.ubox(size, uv), mat, Transform3D(basis, at))
	func commit() -> ArrayMesh:
		var am := ArrayMesh.new()
		for m in sts:
			var st: SurfaceTool = sts[m]
			st.generate_tangents()
			st.commit(am)
			am.surface_set_material(am.get_surface_count() - 1, m)
		return am

static func from_arrays(v: PackedVector3Array, uv: PackedVector2Array, idx: PackedInt32Array, col := PackedColorArray()) -> ArrayMesh:
	## 앞면은 시계 방향. 법선은 여기서 계산한다.
	var n := PackedVector3Array()
	n.resize(v.size())
	for t in range(0, idx.size(), 3):
		var a := idx[t]
		var b := idx[t + 1]
		var c := idx[t + 2]
		var f := (v[c] - v[a]).cross(v[b] - v[a])
		n[a] += f
		n[b] += f
		n[c] += f
	for i in n.size():
		n[i] = n[i].normalized()
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_NORMAL] = n
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	if col.size():
		arr[Mesh.ARRAY_COLOR] = col
	var am := ArrayMesh.new()
	am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return am

## 상자. uv는 옆면 전체의 반복 횟수(가로, 세로). 0이면 1m에 0.45번
static func ubox(s: Vector3, uv := Vector2.ZERO) -> ArrayMesh:
	var v := PackedVector3Array()
	var t := PackedVector2Array()
	var idx := PackedInt32Array()
	var h := s * 0.5
	for f in [[Vector3.RIGHT, Vector3.BACK, Vector3.UP], [Vector3.LEFT, Vector3.FORWARD, Vector3.UP], [Vector3.BACK, Vector3.LEFT, Vector3.UP], [Vector3.FORWARD, Vector3.RIGHT, Vector3.UP], [Vector3.UP, Vector3.LEFT, Vector3.FORWARD], [Vector3.DOWN, Vector3.LEFT, Vector3.BACK]]:
		var o := v.size()
		var fn: Vector3 = f[0]
		var su: Vector3 = f[1]
		var sv: Vector3 = f[2]
		var lu := absf((s * su.abs()).dot(Vector3.ONE))
		var lv := absf((s * sv.abs()).dot(Vector3.ONE))
		var ru := lu * 0.45 if uv == Vector2.ZERO else (uv.x if absf(fn.y) < 0.5 and absf(fn.x) < 0.5 else maxf(1.0, uv.x * lu / maxf(s.x, 0.01)))
		var rv := lv * 0.45 if uv == Vector2.ZERO else uv.y
		for q in [[-1, -1], [1, -1], [1, 1], [-1, 1]]:
			v.append(fn * h + su * h * float(q[0]) + sv * h * float(q[1]))
			t.append(Vector2((q[0] * 0.5 + 0.5) * ru, (0.5 - q[1] * 0.5) * rv))
		idx.append_array([o, o + 1, o + 2, o, o + 2, o + 3])
	var m := from_arrays(v, t, idx)
	return m

static func cyl(r0: float, r1: float, h: float, seg := 10, caps := true) -> ArrayMesh:
	var c := CylinderMesh.new()
	c.top_radius = r0
	c.bottom_radius = r1
	c.height = h
	c.radial_segments = seg
	c.rings = 1
	c.cap_top = caps
	c.cap_bottom = caps
	var am := ArrayMesh.new()
	am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, c.get_mesh_arrays())
	return am

# ------------------------------------------------------------------ 지붕

## 기와지붕(맞배): 기왓장이 한 단씩 겹치고 양 끝 처마가 들린다
static func giwa_roof(L: float, D: float, H: float, upturn: float, high: bool) -> ArrayMesh:
	var ribs := roundi(L / 0.34)
	var per := 6 if high else 3
	var nu := ribs * per
	var rows := roundi(D / 2 / 0.42)
	var nv := rows * 2 if high else 6
	var v := PackedVector3Array()
	var t := PackedVector2Array()
	var idx := PackedInt32Array()
	for s in [-1, 1]:
		var base := v.size()
		for j in nv + 1:
			var k := minf(1.0, (floorf(j / 2.0) + (0.96 if j % 2 else 0.0)) / rows) if high else float(j) / nv
			var lift := 0.045 if (j % 2 and high) else 0.0
			var hy := H * pow(1.0 - k, 1.55) + lift
			for i in nu + 1:
				var u := float(i) / nu
				var x := (u - 0.5) * L
				var ends := pow(absf(2.0 * u - 1.0), 4.0)
				var ph := float(i % per) / per
				var rib := maxf(0.0, sin((ph - 0.05) * TAU)) * 0.1 - (0.02 if ph > 0.55 else 0.0)
				v.append(Vector3(x, hy + upturn * ends * k * k + rib, s * k * D / 2 * (1.0 + 0.04 * ends)))
				t.append(Vector2(x / 2.6, k * D / 2 / 2.6))
		for j in nv:
			for i in nu:
				var a := base + j * (nu + 1) + i
				var b := a + 1
				var c := a + nu + 1
				var d := c + 1
				if s > 0:
					idx.append_array([a, b, c, b, d, c])
				else:
					idx.append_array([a, c, b, b, c, d])
	return from_arrays(v, t, idx)

static func _sp(x: float, e: float) -> float:
	return signf(x) * pow(absf(x), e)

## 초가지붕: 두툼한 짚이 네 겹. ropes면 눌러 맨 새끼줄까지 [지붕, 새끼줄]
static func thatch_roof(L: float, D: float, H: float, high: bool) -> Array:
	var nu := 72 if high else 28
	var nv := 20 if high else 8
	var rng := RandomNumberGenerator.new()
	rng.seed = roundi(L * 31 + D * 7)
	var wob := [rng.randf() * 6, rng.randf() * 6, rng.randf() * 6]
	var rag := PackedFloat32Array()
	for i in nu + 1:
		rag.append(rng.randf())
	rag[nu] = rag[0]
	var v := PackedVector3Array()
	var t := PackedVector2Array()
	var idx := PackedInt32Array()
	for j in nv + 3:
		var k := minf(1.0, float(j) / nv)
		var layer := k * 4.0
		var step := 0.07 * (layer - floorf(layer)) if k < 1.0 else 0.0
		for i in nu + 1:
			var a := float(i) / nu * TAU
			var x := _sp(cos(a), 0.62)
			var z := _sp(sin(a), 0.72)
			var rx := L / 2 - D * 0.28 * (1.0 - k)
			var bump: float = sin(a * 5 + wob[0]) * 0.05 + sin(a * 11 + wob[1]) * 0.025 + (rag[i] - 0.5) * 0.035
			var y: float = H * (1.0 - pow(k, 1.9)) + step + bump * k + sin(x * 2.2 + wob[2]) * 0.05 * (1.0 - k)
			var X := x * maxf(0.0, rx) * pow(k, 0.55)
			var Z := z * D / 2 * k
			if j == nv + 1:
				y -= 0.3 + rag[i] * 0.1
				X *= 0.995
				Z *= 0.99
			elif j == nv + 2:
				y = -0.28
				X *= 0.86
				Z *= 0.84
			v.append(Vector3(X, y, Z))
			t.append(Vector2(float(i) / nu * (L + D) / 1.5, k * D / 2 / 1.5 + ((j - nv) * 0.18 if j > nv else 0.0)))
	for j in nv + 2:
		for i in nu:
			var a := j * (nu + 1) + i
			idx.append_array([a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2])
	var roof := from_arrays(v, t, idx)
	if not high:
		return [roof]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var at := func(j: int, i: int) -> Vector3:
		return v[j * (nu + 1) + (i % nu)] * 1.004 + Vector3(0, 0.03, 0)
	for i in range(0, nu, 3):
		var pts := []
		for j in range(2, nv + 1, 2):
			pts.append(at.call(j, i))
		tube(st, pts, 0.022)
	for j in [8, 13, 17, 19]:
		var pts := []
		for i in range(0, nu + 1, 2):
			pts.append(at.call(j, i))
		tube(st, pts, 0.022)
	st.generate_normals()
	return [roof, st.commit()]

## 점을 따라가는 세모 단면 줄
static func tube(st: SurfaceTool, pts: Array, r: float) -> void:
	var prev := []
	for i in pts.size():
		var d: Vector3 = ((pts[mini(i + 1, pts.size() - 1)] as Vector3) - (pts[maxi(i - 1, 0)] as Vector3)).normalized()
		var s := d.cross(Vector3.UP)
		s = Vector3.RIGHT if s.length() < 0.01 else s.normalized()
		var u := s.cross(d)
		var ring := []
		for k in 3:
			var a := TAU * k / 3.0 + PI / 2
			ring.append(pts[i] + (s * cos(a) + u * sin(a)) * r)
		if i:
			for k in 3:
				var k2 := (k + 1) % 3
				for q in [prev[k], prev[k2], ring[k], prev[k2], ring[k2], ring[k]]:
					st.set_uv(Vector2(q.x + q.z, q.y) * 2.0)
					st.add_vertex(q)
		prev = ring

## 박공(지붕 밑 세모 벽). x-y 평면, 양면 재질로 쓴다
static func gable(D: float, H: float, wall_d: float) -> ArrayMesh:
	var v := PackedVector3Array()
	var t := PackedVector2Array()
	var idx := PackedInt32Array()
	for i in 25:
		var z := (float(i) / 24.0 - 0.5) * wall_d
		var y := H * pow(1.0 - absf(z) / (D / 2), 1.55)
		v.append_array([Vector3(0, 0, z), Vector3(0, y, z)])
		t.append_array([Vector2(z * 0.5, 0), Vector2(z * 0.5, -y * 0.5)])
		if i:
			var b := i * 2
			idx.append_array([b - 2, b - 1, b, b - 1, b + 1, b])
	return from_arrays(v, t, idx)

# ------------------------------------------------------------------ 집

## 집 한 채. 원점은 집 가운데 땅. 크기가 같은 집은 메시를 같이 쓴다. high=false는 멀리서 보는 모양
static func house(b: Dictionary, high: bool) -> ArrayMesh:
	var fp: Dictionary = b["footprint"]
	var hs: Dictionary = b["heights"]
	var giwa := not String(b["roof"]).begins_with("choga")
	var w: float = fp["w"]
	var d: float = fp["d"]
	var bs: float = hs["base_stone"]
	var wh: float = hs["wall"]
	var lit: bool = b["lit_inside"]
	var mr = b.get("maru")
	var cx: float = (fp["x0"] + fp["x1"]) * 0.5
	var mkey := ""
	if mr != null:
		mkey = "%.2f,%.2f,%.2f" % [mr["center_x"] - cx, mr["width"], mr["depth"]]
	var key := "house|%s|%s|%s|%s|%s|%s|%s|%s" % [w, d, bs, wh, giwa, lit, mkey, high]
	if _c.has(key):
		return _c[key]
	var g := Bag.new()
	var wood := photo("wood", Color("#9c7c60"), Vector2.ONE, 1.4)
	g.box(Vector3(w, bs, d), photo("wall", Color("#e6e0d4"), Vector2.ONE, 1.6), Vector3(0, bs / 2, 0), Vector2(roundf(w / 1.8), 0.34))
	var ins: float = b["wall_inset"]
	var ww := w - ins * 2
	var wd := d - ins * 2
	var wm := photo("lime", Color("#f0ebe0")) if giwa else photo("mud", Color("#e2d2ba"), Vector2.ONE, 1.4)
	g.box(Vector3(ww, wh, wd), wm, Vector3(0, bs + wh / 2, 0), Vector2(w / 3, 1))
	var nx := maxi(2, roundi(ww / 2.6))
	var nz := maxi(1, roundi(wd / 2.6))
	if high:
		var post := cyl(0.135, 0.155, wh + 0.1, 8, false)
		for i in nx + 1:
			for s in [-1, 1]:
				g.add(post, wood, Transform3D(Basis(), Vector3(-ww / 2 + ww * i / nx, bs + wh / 2, s * wd / 2)))
		for j in range(1, nz):
			for s in [-1, 1]:
				g.add(post, wood, Transform3D(Basis(), Vector3(s * ww / 2, bs + wh / 2, -wd / 2 + wd * j / nz)))
	for y in [0.25, wh - 0.2]:
		for s in [-1, 1]:
			g.box(Vector3(ww + 0.1, 0.16, 0.12), wood, Vector3(0, bs + y, s * (wd / 2 + 0.05)))
			g.box(Vector3(0.12, 0.16, wd + 0.1), wood, Vector3(s * (ww / 2 + 0.05), bs + y, 0))
	var door := QuadMesh.new()
	door.size = Vector2(ww / nx * 0.62, 2.2)
	for i in nx:
		g.add(door, paper(lit), Transform3D(Basis(), Vector3(-ww / 2 + ww * (i + 0.5) / nx, bs + 1.3, wd / 2 + 0.02)))
		if high:   # 문틀
			var fx := -ww / 2 + ww * (i + 0.5) / nx
			var fw := door.size.x
			for s in [-1, 1]:
				g.box(Vector3(0.07, 2.34, 0.09), wood, Vector3(fx + s * (fw / 2 + 0.03), bs + 1.3, wd / 2 + 0.03))
			for s in [-1, 1]:
				g.box(Vector3(fw + 0.12, 0.07, 0.09), wood, Vector3(fx, bs + 1.3 + s * 1.13, wd / 2 + 0.03))
	# 지붕: 긴 쪽이 용마루
	var along := w >= d
	var Lr := (w if along else d) + 1.6
	var Dr := (d if along else w) + 2.2
	var ry := bs + wh
	var RH: float = hs["roof_height"]
	var turn := Basis() if along else Basis(Vector3.UP, PI / 2)
	if giwa:
		var tile := photo("rock", Color("#6a7078"), Vector2.ONE, 1.0, true)
		var H := RH * 1.5
		g.add(giwa_roof(Lr, Dr, H, 0.45, high), tile, Transform3D(turn, Vector3(0, ry - 0.25, 0)))
		var top := ry - 0.25 + H + 0.1
		g.box(Vector3(Lr - 0.6, 0.32, 0.42), tile, Vector3(0, top, 0), Vector2(3, 0.3), turn)
		for s in [-1, 1]:
			g.box(Vector3(0.5, 0.55, 0.5), tile, turn * Vector3(s * (Lr / 2 - 0.4), top + 0.15, 0), Vector2(0.4, 0.4), turn * Basis(Vector3.BACK, s * 0.3))
			g.add(gable(Dr, H, wd if along else ww), photo("lime", Color("#e4ddcf"), Vector2.ONE, 1.0, true), Transform3D(turn, turn * Vector3(s * (ww if along else wd) / 2, ry - 0.25, 0)))
		if high:
			var n := roundi(Lr / 0.42)
			var half := (wd if along else ww) / 2
			for i in n + 1:
				for s in [-1, 1]:
					var x := (float(i) / n - 0.5) * (Lr - 0.5)
					var y1 := pow(absf(2.0 * i / n - 1.0), 4.0) * 0.42
					var y0 := H * pow(1.0 - half / (Dr / 2) + 0.12, 1.55)
					var z0 := half - 0.35
					var z1 := Dr / 2 - 0.12
					var ln := Vector2(z1 - z0, y1 - y0).length()
					var bas := Basis(Vector3.RIGHT, PI / 2 + s * atan2(y0 - y1, z1 - z0))
					g.add(cyl(0.062, 0.062, ln, 6), wood, Transform3D(turn * bas, turn * Vector3(x, ry - 0.36 + (y0 + y1) / 2, s * (z0 + z1) / 2)))
	else:
		var parts := thatch_roof(Lr + 0.5, Dr + 0.1, RH * 1.6, high)
		var xf := Transform3D(turn, Vector3(0, ry - 0.08, 0))
		g.add(parts[0], photo("thatch", Color("#f4deb0"), Vector2.ONE, 1.5, true), xf)
		if parts.size() > 1:
			g.add(parts[1], flat(Color("#8a764c")), xf)
			var n := roundi(Lr / 0.62)
			for i in n + 1:
				if absf(float(i) / n - 0.5) > 0.36:
					continue   # 둥근 모서리 밖으로 삐져나온다
				for s in [-1, 1]:
					g.add(cyl(0.05, 0.055, 1.5, 6), wood, xf * Transform3D(Basis(Vector3.RIGHT, PI / 2 + s * 0.2), Vector3((float(i) / n - 0.5) * (Lr - 0.9), -0.24, s * (Dr / 2 - 0.85))))
	if mr != null:
		var mw: float = mr["width"]
		var mh: float = mr["height"]
		var md: float = mr["depth"]
		var mx: float = mr["center_x"] - cx
		g.box(Vector3(mw, 0.12, md), photo("plank", Color("#d8b088")), Vector3(mx, mh + 0.06, d / 2 + md / 2), Vector2(mw / 2, 0.7))
		g.box(Vector3(mw - 0.1, mh, md - 0.1), flat(Color("#050403")), Vector3(mx, mh / 2, d / 2 + md / 2))
		var legs := maxi(2, roundi(mw / 2.5))
		for i in legs + 1:
			g.box(Vector3(0.16, mh, 0.16), wood, Vector3(mx - mw / 2 + 0.1 + (mw - 0.2) * i / legs, mh / 2, d / 2 + md - 0.1))
	var m := g.commit()
	_c[key] = m
	return m
