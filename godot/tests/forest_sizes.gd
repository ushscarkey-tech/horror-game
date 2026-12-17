extends SceneTree
## 크기마다 Forest.generate(시드 1)가 웹판 내보내기(콜라이더 원)와 같은지
func _init() -> void:
	for f in ["res://data/map.json", "res://data/map_170.json", "res://data/map_240.json", "res://data/map_290.json"]:
		var data = JSON.parse_string(FileAccess.get_file_as_string(f))
		var sem: Dictionary = data["semantic"]
		var t0 := Time.get_ticks_msec()
		var t := Forest.generate(sem, 1)
		var c: Array = sem["colliders"]["circles"]
		var ok := 0
		for i in t.size():
			if i < c.size() and absf(t[i]["x"] - c[i]["x"]) < 0.001 and absf(t[i]["y"] - c[i]["y"]) < 0.001:
				ok += 1
		var t1 := Time.get_ticks_msec()
		var col := MapCol.new(sem)
		var t2 := Time.get_ticks_msec()
		print(f, " forest match ", ok, "/", t.size(), " (", sem.get("forest_tree_count"), ") gen ", t1 - t0, "ms col ", t2 - t1, "ms N=", col.N)
	quit()
