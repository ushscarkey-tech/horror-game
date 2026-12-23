extends SceneTree
## 2단계: export.mjs가 뽑은 /tmp/v2x/meshes.json을 고돗 메시(LOD 포함)로 바꿔 models/v2/에 저장한다.
## 쓰는 법: godot --headless --path godot -s res://tools/v2export/build_assets.gd -- /tmp/v2x

func f32(s: String) -> PackedFloat32Array:
	return Marshalls.base64_to_raw(s).to_float32_array()

func i32(s: String) -> PackedInt32Array:
	return Marshalls.base64_to_raw(s).to_int32_array()

func arrays(d: Dictionary, smooth: bool) -> Array:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	var p := f32(d["pos"])
	var q := f32(d["nrm"])
	var n := int(d["n"])
	var V := PackedVector3Array()
	var N := PackedVector3Array()
	V.resize(n)
	N.resize(n)
	for i in n:
		V[i] = Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
		N[i] = Vector3(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]).normalized()
	var idx := i32(d["idx"])
	# three는 반시계, 고돗은 시계 방향이 앞면
	for t in range(0, idx.size(), 3):
		var tmp := idx[t + 1]
		idx[t + 1] = idx[t + 2]
		idx[t + 2] = tmp
	if smooth:
		# 같은 자리의 점을 합치고 법선을 부드럽게
		var seen := {}
		var remap := PackedInt32Array()
		var V2 := PackedVector3Array()
		for i in n:
			var k := (V[i] * 2000.0).round()
			if not seen.has(k):
				seen[k] = V2.size()
				V2.append(V[i])
			remap.append(seen[k])
		var N2 := PackedVector3Array()
		N2.resize(V2.size())
		var I2 := PackedInt32Array()
		for t in range(0, idx.size(), 3):
			var i0 := remap[idx[t]]
			var i1 := remap[idx[t + 1]]
			var i2 := remap[idx[t + 2]]
			if i0 == i1 or i1 == i2 or i0 == i2:
				continue
			var fn := (V2[i2] - V2[i0]).cross(V2[i1] - V2[i0])
			N2[i0] += fn
			N2[i1] += fn
			N2[i2] += fn
			I2.append_array([i0, i1, i2])
		for i in N2.size():
			N2[i] = N2[i].normalized()
		a[Mesh.ARRAY_VERTEX] = V2
		a[Mesh.ARRAY_NORMAL] = N2
		a[Mesh.ARRAY_INDEX] = I2
		return a
	a[Mesh.ARRAY_VERTEX] = V
	a[Mesh.ARRAY_NORMAL] = N
	a[Mesh.ARRAY_INDEX] = idx
	if d.has("uv"):
		var u := f32(d["uv"])
		var U := PackedVector2Array()
		U.resize(n)
		for i in n:
			U[i] = Vector2(u[i * 2], u[i * 2 + 1])
		a[Mesh.ARRAY_TEX_UV] = U
	if d.has("uv2"):
		var u := f32(d["uv2"])
		var U := PackedVector2Array()
		U.resize(n)
		for i in n:
			U[i] = Vector2(u[i * 2], u[i * 2 + 1])
		a[Mesh.ARRAY_TEX_UV2] = U
	if d.has("col"):
		var c := f32(d["col"])
		var C := PackedColorArray()
		C.resize(n)
		for i in n:
			# 8비트로 담기니 어두운 색이 뭉개지지 않게 제곱근으로(셰이더에서 제곱)
			C[i] = Color(sqrt(clampf(c[i * 3], 0, 1)), sqrt(clampf(c[i * 3 + 1], 0, 1)), sqrt(clampf(c[i * 3 + 2], 0, 1)))
		a[Mesh.ARRAY_COLOR] = C
	if d.has("bone"):
		var b := i32(d["bone"])
		var B := PackedInt32Array()
		var W := PackedFloat32Array()
		B.resize(n * 4)
		W.resize(n * 4)
		for i in n:
			B[i * 4] = b[i]
			W[i * 4] = 1.0
		a[Mesh.ARRAY_BONES] = B
		a[Mesh.ARRAY_WEIGHTS] = W
	return a

const TANGENT := ["moss", "pine", "zelk", "thatch", "wall", "wood"]

func make(name: String, parts: Array, merge_same := true) -> ArrayMesh:
	var im := ImporterMesh.new()
	# 같은 재질은 한 면으로 묶는다
	var groups := {}
	var order := []
	for d in parts:
		var k: String = d["mat"] if merge_same else d["mat"] + str(order.size())
		if not groups.has(k):
			groups[k] = []
			order.append(k)
		groups[k].append(d)
	for k in order:
		var st := SurfaceTool.new()
		if groups[k].size() == 1:
			st.create_from_arrays(arrays(groups[k][0], k == "rock"), Mesh.PRIMITIVE_TRIANGLES)
		else:
			st.begin(Mesh.PRIMITIVE_TRIANGLES)
			for d in groups[k]:
				var am := ArrayMesh.new()
				am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays(d, false))
				st.append_from(am, 0, Transform3D.IDENTITY)
		st.index()
		if groups[k][0]["mat"] in TANGENT:
			st.generate_tangents()
		var mat: Material = null
		if groups[k][0].has("color"):
			var c: Array = groups[k][0]["color"]
			var sm := StandardMaterial3D.new()
			sm.albedo_color = Color(c[0], c[1], c[2]).linear_to_srgb()
			sm.roughness = groups[k][0]["rough"]
			mat = sm
		im.add_surface(Mesh.PRIMITIVE_TRIANGLES, st.commit_to_arrays(), [], {}, mat, k)
	im.generate_lods(60.0, 25.0, [])
	var m := im.get_mesh()
	var tris := 0
	for s in m.get_surface_count():
		tris += m.surface_get_array_index_len(s) / 3
	print("%s: %d tris, %d surfaces" % [name, tris, m.get_surface_count()])
	return m

func _init() -> void:
	var dir: String = OS.get_cmdline_user_args()[0]
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(dir + "/meshes.json"))
	DirAccess.make_dir_recursive_absolute("res://models/v2")
	for name in data["meshes"]:
		var m := make(name, data["meshes"][name], not name.begins_with("tool_"))
		if name.begins_with("human"):
			_human(name, m, data["bones"][name])
		else:
			ResourceSaver.save(m, "res://models/v2/%s.res" % name, ResourceSaver.FLAG_COMPRESS)
	quit()

func _human(name: String, m: ArrayMesh, bones: Array) -> void:
	var sk := Skeleton3D.new()
	sk.name = "Skel"
	var glob := []
	for b in bones:
		var r: Array = b["rest"]
		glob.append(Transform3D(Basis(Vector3(r[0], r[1], r[2]), Vector3(r[4], r[5], r[6]), Vector3(r[8], r[9], r[10])), Vector3(r[12], r[13], r[14])))
	var skin := Skin.new()
	for i in bones.size():
		sk.add_bone(bones[i]["name"])
	for i in bones.size():
		var p := int(bones[i]["parent"])
		if p >= 0:
			sk.set_bone_parent(i, p)
		var local: Transform3D = glob[i] if p < 0 else (glob[p] as Transform3D).affine_inverse() * glob[i]
		sk.set_bone_rest(i, local)
		sk.set_bone_pose(i, local)
		skin.add_bind(i, (glob[i] as Transform3D).affine_inverse())
	var mi := MeshInstance3D.new()
	mi.name = "Mesh"
	mi.mesh = m
	mi.skin = skin
	sk.add_child(mi)
	mi.owner = sk
	mi.skeleton = NodePath("..")
	mi.custom_aabb = AABB(Vector3(-0.8, -0.1, -0.9), Vector3(1.6, 2.2, 1.8))
	var ps := PackedScene.new()
	ps.pack(sk)
	ResourceSaver.save(ps, "res://models/v2/%s.scn" % name, ResourceSaver.FLAG_COMPRESS)
