extends SceneTree
## 새 격자 계산(_raster_cells)이 예전 blocked() 방식과 같은지 본다
func _init() -> void:
	var sem: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/map.json"))["semantic"]
	var col := MapCol.new(sem)
	for ghost in [false, true]:
		var t0 := Time.get_ticks_msec()
		var fast: PackedByteArray = col._raster_cells(0.45, ghost)
		var t1 := Time.get_ticks_msec()
		var diff := 0
		var tot := 0
		for y in 120:
			for x in 120:
				var b := 1 if col.blocked(x + 0.5, y + 0.5, 0.45, ghost) else 0
				tot += b
				if b != fast[y * 120 + x]:
					diff += 1
					if diff < 6: print("diff at ", x, ",", y, " old=", b)
		print("ghost=%s fast %d ms, blocked cells %d, diff %d (old took %d ms)" % [ghost, t1 - t0, tot, diff, Time.get_ticks_msec() - t1])
	quit()
