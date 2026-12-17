class_name GhostModel
## 창귀 모습: 실제 사람 몸(MakeHuman 기본 몸, CC0)을 구부정하게 꺾고 팔을 길게 늘어뜨렸다.
## 낡은 소복, 해진 치마 자락, 얼굴을 가린 젖은 긴 머리카락, 검은 안개.

static func build(parent: Node3D) -> Dictionary:
	var root := Node3D.new()
	root.name = "GhostModel"
	parent.add_child(root)
	var lm: Dictionary = JSON.parse_string(FileAccess.open("res://models/ghost_body.json", FileAccess.READ).get_as_text())
	var v := func(k: String) -> Vector3:
		var a: Array = lm[k]
		return Vector3(a[0], a[1], a[2])
	var eye_l: Vector3 = v.call("eye_l")
	var eye_r: Vector3 = v.call("eye_r")
	var crown: Vector3 = v.call("top")

	var mesh: Mesh = load("res://models/ghost_body.obj")
	var body := MeshInstance3D.new()
	body.mesh = mesh
	root.add_child(body)
	var skin := ShaderMaterial.new()
	skin.shader = load("res://shaders/skin.gdshader")
	skin.set_shader_parameter("eye_l", eye_l)
	skin.set_shader_parameter("eye_r", eye_r)
	var eye := ShaderMaterial.new()
	eye.shader = load("res://shaders/eye.gdshader")
	# 눈알 중심은 눈 표면 점보다 조금 뒤
	var mid := (eye_l + eye_r) * 0.5
	var up_head := (crown - mid).normalized()
	var face_dir := Vector3(0, 0, -1).slide(up_head).normalized()
	eye.set_shader_parameter("center_l", eye_l - face_dir * 0.012)
	eye.set_shader_parameter("center_r", eye_r - face_dir * 0.012)
	eye.set_shader_parameter("look", (face_dir + Vector3(0, 0.55, 0)).normalized())
	var cloth := ShaderMaterial.new()
	cloth.shader = load("res://shaders/ghost.gdshader")
	cloth.set_shader_parameter("cloth_color", Color("#8f8b80"))
	body.set_surface_override_material(0, skin)
	body.set_surface_override_material(1, eye)
	body.set_surface_override_material(2, cloth)

	# 치마: 가슴 아래에서 땅까지 퍼지는 해진 치마
	var skirt := MeshInstance3D.new()
	skirt.mesh = Geo.lathe([[0.17, 1.62], [0.21, 1.45], [0.25, 1.15], [0.31, 0.75], [0.38, 0.35], [0.44, 0.0]], 28)
	skirt.material_override = cloth
	skirt.position = Vector3(0, 0, 0.0)
	skirt.scale = Vector3(1.0, 1.0, 0.85)
	root.add_child(skirt)
	# 늘어진 천 자락
	var rng := RandomNumberGenerator.new()
	rng.seed = 21
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in 22:
		var a := rng.randf() * TAU
		var r0 := 0.3 + rng.randf() * 0.05
		var top := rng.randf_range(0.6, 1.2)
		var bottom := rng.randf_range(-0.15, 0.25)
		var w := rng.randf_range(0.06, 0.14)
		var dirv := Vector3(cos(a), 0, sin(a) * 0.85)
		var side := Vector3(-dirv.z, 0, dirv.x) * w * 0.5
		var segs := 8
		for sgi in segs:
			var t0 := float(sgi) / segs
			var t1 := float(sgi + 1) / segs
			var y0 := lerpf(top, bottom, t0)
			var y1 := lerpf(top, bottom, t1)
			var rr0 := lerpf(r0 * 0.8, r0 * 1.45, t0)
			var rr1 := lerpf(r0 * 0.8, r0 * 1.45, t1)
			var p00 := dirv * rr0 + Vector3(0, y0, 0) - side
			var p01 := dirv * rr0 + Vector3(0, y0, 0) + side
			var p10 := dirv * rr1 + Vector3(0, y1, 0) - side * (1.0 - t1 * 0.5)
			var p11 := dirv * rr1 + Vector3(0, y1, 0) + side * (1.0 - t1 * 0.5)
			for q in [[p00, Vector2(0, t0)], [p10, Vector2(0, t1)], [p01, Vector2(1, t0)], [p01, Vector2(1, t0)], [p10, Vector2(0, t1)], [p11, Vector2(1, t1)]]:
				st.set_uv(q[1])
				st.add_vertex(q[0])
	st.generate_normals()
	var strips := MeshInstance3D.new()
	strips.mesh = st.commit()
	strips.material_override = cloth
	root.add_child(strips)

	# 머리카락: 정수리 둘레에서 나와 아래로 늘어져 얼굴을 가린다
	var hair := MeshInstance3D.new()
	hair.mesh = _hair_mesh(mesh, crown, mid, up_head, face_dir, rng)
	var hm := ShaderMaterial.new()
	hm.shader = load("res://shaders/hair.gdshader")
	hair.material_override = hm
	root.add_child(hair)
	return {"root": root, "cloth": cloth, "head_pos": mid}

static func _hair_mesh(body: Mesh, crown: Vector3, eye_mid: Vector3, up: Vector3, face: Vector3, rng: RandomNumberGenerator) -> ArrayMesh:
	var center := crown - up * 0.105
	var R := 0.105
	# 두피 점: 몸 표면에서 머리 위쪽(이마선 위, 얼굴 쪽은 제외)
	var arr := body.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var roots: Array[Vector3] = []
	for p in verts:
		var d := p - center
		if d.length() > 0.16:
			continue
		var n := d.normalized()
		var upness := n.dot(up)
		var faceness := n.dot(face)
		if upness > -0.25 and not (faceness > 0.3 and upness < 0.62):
			roots.append(p)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var count := 260
	var gap_dir := (face + Vector3(-0.6, 0, 0)).normalized()  # 한쪽 눈만 틈으로 보이게
	for k in count:
		if roots.is_empty():
			break
		var r0: Vector3 = roots[rng.randi() % roots.size()]
		var n0 := (r0 - center).normalized()
		var length := rng.randf_range(0.75, 1.15)
		var segs := 12
		var pts: Array[Vector3] = []
		var p := r0 + n0 * 0.006
		# 두피를 따라 아래로 흘러내린다
		var dirv := (Vector3.DOWN - n0 * n0.dot(Vector3.DOWN)).normalized() * 0.85 + n0 * 0.15
		if dirv.length() < 0.1:
			dirv = face
		dirv = dirv.normalized()
		var step := length / segs
		pts.append(p)
		for s in segs:
			# 무게로 점점 아래로 늘어진다
			dirv = (dirv + Vector3(0, -0.6, 0)).normalized()
			p += dirv * step
			# 머리 속으로 파고들지 않게
			var d := p - center
			if d.length() < R + 0.012:
				p = center + d.normalized() * (R + 0.012)
			# 얼굴 앞 틈
			var fd := (p - center)
			if fd.normalized().dot(gap_dir) > 0.93 and fd.length() < 0.2:
				p += gap_dir.cross(Vector3.UP).normalized() * 0.02
			pts.append(p)
		var w0 := rng.randf_range(0.018, 0.032)
		for s in segs:
			var a := pts[s]
			var b := pts[s + 1]
			var tdir := (b - a).normalized()
			var radial := ((a + b) * 0.5 - center)
			radial.y = 0
			var side := tdir.cross(radial.normalized() if radial.length() > 0.001 else Vector3.FORWARD).normalized()
			var wa := w0 * (1.0 - 0.6 * float(s) / segs)
			var wb := w0 * (1.0 - 0.6 * float(s + 1) / segs)
			var ta := float(s) / segs
			var tb := float(s + 1) / segs
			var q := [[a - side * wa, Vector2(0, ta)], [b - side * wb, Vector2(0, tb)], [a + side * wa, Vector2(1, ta)],
				[a + side * wa, Vector2(1, ta)], [b - side * wb, Vector2(0, tb)], [b + side * wb, Vector2(1, tb)]]
			for e in q:
				st.set_uv(e[1])
				st.add_vertex(e[0])
	st.generate_normals()
	return st.commit()
