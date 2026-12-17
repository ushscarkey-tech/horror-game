class_name ToolModels
## 의식 도구 다섯 가지 모양: 시루, 쇠가락, 돌, 매실, 쌀알

static func make(key: String) -> Node3D:
	var n := Node3D.new()
	n.name = "tool_" + key
	match key:
		"siru":
			# 구멍 뚫린 질그릇 시루
			var m := MeshInstance3D.new()
			m.mesh = Geo.lathe([[0.0, 0.02], [0.16, 0.0], [0.2, 0.05], [0.28, 0.32], [0.3, 0.36], [0.27, 0.37], [0.25, 0.33], [0.0, 0.33]], 20)
			m.material_override = Mat.surface("onggi_raw", Color("#8a5a3a"), Color("#4a2e1c"), 4.0, 0.6, 0.85)
			n.add_child(m)
			for s in [-1, 1]:
				var h := MeshInstance3D.new()
				h.mesh = Geo.box(Vector3(0.08, 0.04, 0.05))
				h.material_override = m.material_override
				h.position = Vector3(s * 0.3, 0.26, 0)
				n.add_child(h)
		"soegarak":
			# 쇠 젓가락 한 벌을 베 위에
			var cloth := MeshInstance3D.new()
			cloth.mesh = Geo.box(Vector3(0.35, 0.01, 0.2))
			cloth.material_override = Mat.simple("hemp", Color("#c8bc9c"), 0.95)
			n.add_child(cloth)
			for s in [-1, 1]:
				var c := MeshInstance3D.new()
				var cy := CylinderMesh.new()
				cy.top_radius = 0.006
				cy.bottom_radius = 0.01
				cy.height = 0.26
				c.mesh = cy
				c.material_override = Mat.simple("iron", Color("#8c8a86"), 0.35, 0.9)
				c.rotation.z = PI * 0.5
				c.position = Vector3(0, 0.02, s * 0.02)
				n.add_child(c)
		"dol":
			var m := MeshInstance3D.new()
			var sp := SphereMesh.new()
			sp.radius = 0.16
			sp.height = 0.24
			m.mesh = sp
			m.material_override = Mat.rock("tool_stone", Color("#8a857c"), 0.0, 0.05)
			m.position.y = 0.1
			n.add_child(m)
			# 붉은 끈을 맨 돌
			var tr := MeshInstance3D.new()
			var t := TorusMesh.new()
			t.inner_radius = 0.15
			t.outer_radius = 0.17
			tr.mesh = t
			tr.material_override = Mat.simple("red_cord", Color("#9a1f18"), 0.8)
			tr.position.y = 0.1
			tr.rotation.x = PI * 0.5
			n.add_child(tr)
		"maesil":
			var bowl := MeshInstance3D.new()
			bowl.mesh = Geo.lathe([[0.0, 0.0], [0.08, 0.0], [0.15, 0.06], [0.16, 0.09], [0.14, 0.09], [0.0, 0.03]], 16)
			bowl.material_override = Mat.pale_wood()
			n.add_child(bowl)
			var rng := RandomNumberGenerator.new()
			rng.seed = 3
			for i in 7:
				var f := MeshInstance3D.new()
				var s := SphereMesh.new()
				s.radius = 0.035
				s.height = 0.07
				f.mesh = s
				f.material_override = Mat.simple("plum", Color("#7a9a3a"), 0.45)
				f.position = Vector3(rng.randf_range(-0.07, 0.07), 0.08 + rng.randf() * 0.03, rng.randf_range(-0.07, 0.07))
				n.add_child(f)
		"ssal":
			# 쌀이 담긴 작은 자루
			var m := MeshInstance3D.new()
			m.mesh = Geo.lathe([[0.0, 0.0], [0.14, 0.0], [0.17, 0.1], [0.14, 0.22], [0.06, 0.28], [0.08, 0.33], [0.0, 0.34]], 16)
			m.material_override = Mat.simple("sack", Color("#d8ccaa"), 0.95)
			n.add_child(m)
			var rope := MeshInstance3D.new()
			var t := TorusMesh.new()
			t.inner_radius = 0.055
			t.outer_radius = 0.075
			rope.mesh = t
			rope.material_override = Mat.simple("rope", Color("#3d3020"))
			rope.position.y = 0.27
			n.add_child(rope)
	# 가까이 가면 은은하게 빛난다(원작 TOOL_GLOW_DIST)
	var l := OmniLight3D.new()
	l.name = "Glow"
	l.light_color = Color("#ffd890")
	l.light_energy = 0.0
	l.omni_range = 2.5
	l.position.y = 0.6
	n.add_child(l)
	n.scale = Vector3.ONE * 1.6
	return n

static func set_glow(n: Node3D, on: bool, t: float) -> void:
	var l: OmniLight3D = n.get_node_or_null("Glow")
	if l:
		l.light_energy = (0.8 + 0.3 * sin(t * 3.0)) if on else 0.0
