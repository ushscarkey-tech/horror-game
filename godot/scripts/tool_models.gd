class_name ToolModels
## 의식 도구 다섯 가지 모양: 시루, 쇠가락, 돌, 매실, 쌀알

# 웹 v2 모형을 고돗판에서 쓰던 크기로 맞춘다
const SCALE := {"siru": 0.86, "soegarak": 0.75, "dol": 0.52, "maesil": 0.85, "ssal": 0.95}

static func make(key: String) -> Node3D:
	var n := Node3D.new()
	n.name = "tool_" + key
	var m := MeshInstance3D.new()
	m.mesh = Kit.mesh("tool_" + key)
	m.scale = Vector3.ONE * SCALE.get(key, 1.0)
	n.add_child(m)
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
