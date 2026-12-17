extends SceneTree
func _init() -> void:
	var data = JSON.parse_string(FileAccess.open("res://data/map.json", FileAccess.READ).get_as_text())
	var sem: Dictionary = data["semantic"]
	var t := Forest.generate(sem, 1)
	var c: Array = sem["colliders"]["circles"]
	var ok := 0
	for i in t.size():
		if absf(t[i]["x"] - c[i]["x"]) < 0.001 and absf(t[i]["y"] - c[i]["y"]) < 0.001:
			ok += 1
	print("forest match ", ok, "/", t.size())
	quit()
