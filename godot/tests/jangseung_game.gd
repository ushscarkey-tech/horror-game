extends SceneTree
## 개발용: 실제 게임 장면(밤)에서 마을 어귀 장승을 찍는다(인트로 마지막 장 자리와 가까이).
## godot --path . -s res://tests/jangseung_game.gd -- --out=/tmp/jg
func _init() -> void:
	_run.call_deferred()

func _run() -> void:
	var out := "/tmp/jg"
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="): out = a.substr(6)
	var main: Node = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 30:
		await process_frame
	for c in main.get_children():
		if c is CanvasLayer:
			c.visible = false
		for cc in c.get_children():
			if cc is CanvasLayer:
				cc.visible = false
	var js: Array = main.sem["jangseung"]
	var a := Vector3(js[0]["x"], 0, js[0]["y"])
	var b := Vector3(js[1]["x"], 0, js[1]["y"])
	var mid := (a + b) * 0.5
	var cam := Camera3D.new()
	cam.fov = 55
	main.add_child(cam)
	cam.current = true
	var sh: Dictionary = main.intro._place(Intro.SHOTS[5]) if main.get("intro") else {}
	var views := [[mid + Vector3(0, 2.4, 4.2), mid + Vector3(0, 1.4, -11.8)], [mid + Vector3(0, 2.2, 4.0), mid + Vector3(0, 2.2, 0)], [a + Vector3(0.3, 2.6, 1.8), a + Vector3(0, 2.55, 0)], [b + Vector3(-0.3, 2.6, 1.8), b + Vector3(0, 2.55, 0)]]
	if sh.size() > 0:
		views.append([Vector3(sh["from"][0], sh["from"][2], sh["from"][1]), Vector3(sh["lf"][0], sh["lf"][2], sh["lf"][1])])
	var k := 0
	for vw in views:
		cam.position = vw[0]
		cam.look_at(vw[1])
		for i in 12:
			await process_frame
		get_root().get_texture().get_image().save_png("%s_%d.png" % [out, k])
		k += 1
	quit()
