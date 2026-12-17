extends SceneTree
## 개발용: 장승 두 개를 밝은 곳에서 찍는다. godot --path . -s res://tests/jangseung_view.gd -- --out=/tmp/js
func _init() -> void:
	_run.call_deferred()

func _run() -> void:
	var out := "/tmp/js"
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="): out = a.substr(6)
	var root := Node3D.new()
	get_root().add_child(root)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.12, 0.13, 0.16)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.35, 0.36, 0.42)
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(-0.5, 0.6, 0)
	sun.light_energy = 1.3
	sun.shadow_enabled = true
	root.add_child(sun)
	var l := OmniLight3D.new()
	l.light_color = Color("#ffa24a")
	l.light_energy = 2.0
	l.omni_range = 6
	l.position = Vector3(-1.2, 2.2, 2.0)
	root.add_child(l)
	root.add_child(Jangseung.build({"x": -0.8, "y": 0.0, "text": "天下大將軍", "height": 3.2, "radius": 0.32}))
	root.add_child(Jangseung.build({"x": 0.8, "y": 0.0, "text": "地下女將軍", "height": 3.2, "radius": 0.32}))
	var cam := Camera3D.new()
	cam.fov = 35
	root.add_child(cam)
	cam.current = true
	var views := [[Vector3(0, 2.0, 6.5), Vector3(0, 1.8, 0)], [Vector3(-0.8, 2.75, 1.5), Vector3(-0.8, 2.65, 0)], [Vector3(0.8, 2.75, 1.5), Vector3(0.8, 2.65, 0)], [Vector3(-2.0, 2.8, 1.6), Vector3(-0.8, 2.6, 0)]]
	var k := 0
	for vw in views:
		cam.position = vw[0]
		cam.look_at(vw[1])
		for i in 8:
			await process_frame
		get_root().get_texture().get_image().save_png("%s_%d.png" % [out, k])
		k += 1
	quit()
