class_name GhostModel
## 창귀 모습(웹 v2와 같은 모델): 너덜너덜한 소복, 무릎까지 늘어진 팔, 얼굴을 반쯤 가린 긴 머리.
## 키 약 2.4m, 발 없이 떠 있다.

static func _mat(tex_name: String, tint: Color, emis: float, rim: float, flags: Array = []) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/v2/ghost.gdshader")
	if tex_name != "":
		m.set_shader_parameter("tex", Kit.tex(tex_name))
	m.set_shader_parameter("tint", tint)
	m.set_shader_parameter("emis", emis)
	m.set_shader_parameter("rim", rim)
	for f in flags:
		m.set_shader_parameter(f, true)
	return m

static func _mi(parent: Node3D, n: String, mats: Array, at := Vector3.ZERO) -> MeshInstance3D:
	var o := MeshInstance3D.new()
	o.mesh = Kit.mesh(n)
	for i in mats.size():
		o.set_surface_override_material(i, mats[i])
	o.position = at
	parent.add_child(o)
	return o

## cloth의 alpha_mul(0~1)을 바꾸면 온몸이 같이 흐려진다. 돌려주는 값: root, cloth, head_pos
static func build(parent: Node3D) -> Dictionary:
	var root := GhostAnim.new()
	root.name = "GhostModel"
	parent.add_child(root)
	var body := Node3D.new()
	body.position.y = 0.12
	body.rotation.x = -0.1
	body.scale = Vector3.ONE * 0.92
	root.add_child(body)
	var cloth := _mat("sobok.jpg", Color("#838b98"), 0.03, 0.5, ["flutter"])
	var sleeve := _mat("sobok.jpg", Color("#838b98"), 0.03, 0.5)
	var skin := _mat("", Color("#7d868f"), 0.05, 0.2)
	var hskin := _mat("", Color("#6a717c"), 0.08, 0.15)
	var face := _mat("gface.webp", Color("#b8bcc4"), 0.3, 0.0, ["cut"])
	var cap := _mat("", Color("#030304"), 0.0, 0.06)
	var hair := _mat("hair.webp", Color.WHITE, 0.25, 0.0, ["cut"])
	var locks := _mat("hair.webp", Color.WHITE, 0.25, 0.0, ["cut", "hang_on"])
	_mi(body, "ghost_robe", [cloth]).extra_cull_margin = 0.4
	var head := Node3D.new()
	head.position = Vector3(0, 1.87, 0)
	body.add_child(head)
	_mi(head, "ghost_head", [hskin, face, cap, hair])
	_mi(head, "ghost_strands", [locks]).extra_cull_margin = 0.8
	for i in 2:
		var s := 1.0 if i else -1.0
		var a := _mi(body, "ghost_arm_r" if i else "ghost_arm_l", [sleeve, skin], Vector3(s * 0.205, 1.76, -0.02))
		a.rotation.z = s * 0.06
		root.arms.append(a)
	root.head = head
	root.locks = locks
	root.cloth = cloth
	root.others = [sleeve, skin, hskin, face, cap, hair, locks]
	return {"root": root, "cloth": cloth, "head_pos": Vector3(0, 0.12 + 2.19 * 0.92, -0.25)}
