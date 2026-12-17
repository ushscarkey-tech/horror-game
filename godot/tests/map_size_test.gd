extends SceneTree
## 맵 크기마다 혼자 연습 판: 다시 세우기, 도구 다섯 개 줍고 놓고 의식, 금줄 자리, 시작 자리가 막히지 않았는지.
## 실행: godot --headless --path . -s res://tests/map_size_test.gd

var main

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	run.call_deferred()

func _hold(sec: float) -> void:
	Input.action_press("interact")
	await create_timer(sec + 0.15).timeout
	Input.action_release("interact")
	await process_frame

func run() -> void:
	await process_frame
	for L in [290, 170, 240, 120, 290]:
		main.practice_size = L
		var t0 := Time.get_ticks_msec()
		main.start_solo()
		var t1 := Time.get_ticks_msec()
		main.intro.finish()
		await process_frame
		assert(main.map_size == L, "맵 크기 %d" % L)
		assert(main.col.N == L)
		var worlds := 0
		for c in main.get_children():
			if c.name.begins_with("World"):
				worlds += 1
		var hs: Vector2 = main.human_start()
		assert(main.col.resolve(hs, 0.35, false).distance_to(hs) < 0.01, "사람 시작 자리 막힘")
		var gs: Vector2 = main.ghost_home()
		assert(main.col.resolve(gs, 0.35, true).distance_to(gs) < 0.01, "창귀 시작 자리 막힘")
		for g in C_GEUMJUL():
			assert(g.x > 0 and g.x < L and g.y > 0 and g.y < L)
		assert(main.sab_fx.marks.size() == 2)
		var shrine := Vector2(main.sem["shrine"]["x"], main.sem["shrine"]["y"])
		var far := 0.0
		for i in main.tools.size():
			var t: Dictionary = main.tools[i]
			var tp := Vector2(t["pos"].x, t["pos"].z)
			far = maxf(far, tp.distance_to(shrine))
			main.player.pos2 = Vector2(t["pos"].x + 0.5, t["pos"].z)
			await _hold(1.6)
			assert(main.carrying == i, "도구 %d 줍기 실패" % i)
			main.player.pos2 = shrine + Vector2(3.5, 0)
			await _hold(2.1)
			assert(main.placed == i + 1, "도구 %d 놓기 실패" % i)
		await _hold(8.3)
		assert(main.mode == "end", "의식 끝")
		print("맵 %dm: 다시 세우기 %dms, World 노드 %d, 숨을 곳 %d, 시간 %ds, 호식총에서 가장 먼 도구 %.0fm, 금줄 %s, 자식 노드 %d" % [L, t1 - t0, worlds, main.hide_spots.size(), int(main.time_left + 15), far, str(C_GEUMJUL()), main.get_child_count()])
		await create_timer(0.3).timeout
	print("ALL OK")
	quit()

func C_GEUMJUL() -> Array:
	return load("res://scripts/config.gd").GEUMJUL
