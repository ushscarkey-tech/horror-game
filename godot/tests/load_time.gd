extends SceneTree
## 시작 시간 재기: godot --headless --path . -s res://tests/load_time.gd
func _init() -> void:
	run.call_deferred()

func run() -> void:
	var t0 := Time.get_ticks_msec()
	var ps: PackedScene = load("res://scenes/main.tscn")
	var t1 := Time.get_ticks_msec()
	var main = ps.instantiate()
	get_root().add_child(main)
	var t2 := Time.get_ticks_msec()
	print("load %d ms, ready %d ms" % [t1 - t0, t2 - t1])
	var n := 0
	var t3 := Time.get_ticks_usec()
	for i in 60:
		await process_frame
	print("60 frames title: %.2f ms/frame" % ((Time.get_ticks_usec() - t3) / 60000.0))
	main.start_solo()
	main.intro.finish()
	t3 = Time.get_ticks_usec()
	for i in 120:
		await process_frame
	print("120 frames play: %.2f ms/frame" % ((Time.get_ticks_usec() - t3) / 120000.0))
	quit()
