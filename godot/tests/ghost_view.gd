extends SceneTree
## 개발용: 창귀 모델만 밝은 곳에서 여러 각도로 찍는다.
## godot --path . -s res://tests/ghost_view.gd -- --out=/tmp/x [--nohair]
func _init() -> void:
	_run.call_deferred()

func _run() -> void:
	var out := "/tmp/ghost"
	var nohair := false
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="): out = a.substr(6)
		if a == "--nohair": nohair = true
	var root := Node3D.new()
	get_root().add_child(root)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.25, 0.27, 0.3)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.5, 0.5, 0.55)
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(-0.6, 0.5, 0)
	sun.light_energy = 1.2
	root.add_child(sun)
	var holder := Node3D.new()
	root.add_child(holder)
	var gm := GhostModel.build(holder)
	if nohair:
		for c in gm["root"].get_children():
			if c is MeshInstance3D and c.material_override and (c.material_override as ShaderMaterial).shader.resource_path.ends_with("hair.gdshader"):
				c.visible = false
	var cam := Camera3D.new()
	cam.fov = 40
	root.add_child(cam)
	cam.current = true
	var views := [[Vector3(0, 1.5, -4.0), Vector3(0, 1.25, 0)], [Vector3(2.6, 1.6, -2.6), Vector3(0, 1.3, 0)], [Vector3(3.8, 1.3, 0), Vector3(0, 1.2, 0)], [Vector3(0, 1.85, -1.3), Vector3(0, 1.95, -0.3)]]
	var k := 0
	for vw in views:
		cam.position = vw[0]
		cam.look_at(vw[1])
		for i in 8:
			await process_frame
		get_root().get_texture().get_image().save_png("%s_%d.png" % [out, k])
		k += 1
	quit()
