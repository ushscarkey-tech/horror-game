extends SceneTree
## 혼자 연습 판 자동 시험: 도구 다섯 개를 줍고 놓고 의식까지 하면 사람이 이긴다.
## 실행: godot --headless --path . -s res://tests/solo_test.gd

var main
var frames := 0

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	run.call_deferred()

func _hold(sec: float) -> void:
	Input.action_press("interact")
	await create_timer(sec + 0.15).timeout
	Input.action_release("interact")
	await process_frame

func _process(_dt: float) -> bool:
	return false

func run() -> void:
	await process_frame
	main.start_solo()
	main.intro.finish()
	await process_frame
	var shrine := Vector2(main.sem["shrine"]["x"], main.sem["shrine"]["y"])
	for i in main.tools.size():
		var t: Dictionary = main.tools[i]
		main.player.pos2 = Vector2(t["pos"].x + 0.5, t["pos"].z)
		await _hold(1.6)
		assert(main.carrying == i, "도구 %d 줍기 실패" % i)
		main.player.pos2 = shrine + Vector2(3.5, 0)
		await _hold(2.1)
		assert(main.placed == i + 1, "도구 %d 놓기 실패" % i)
	print("놓은 도구: ", main.placed)
	await _hold(8.3)
	print("결과 모드: ", main.mode, " 승리 문구: ", main.hud.end_text.text)
	assert(main.mode == "end")
	# 두 번째 판: 창귀에게 잡히기
	main.start_solo()
	main.intro.finish()
	main.elapsed = 31.0
	await process_frame
	main.player.pos2 = Vector2(40, 64)
	main.ghost.pos2 = Vector2(44, 64)
	main.ghost.wake()
	for i in 50:
		await create_timer(0.1).timeout
		if main.mode != "play":
			break
	print("잡힌 뒤 모드: ", main.mode)
	assert(main.mode == "caught" or main.mode == "end")
	# 충돌: 집 안으로 못 들어간다
	var p: Vector2 = main.col.resolve(Vector2(49.2, 37.6), 0.35, false)
	print("서당 한가운데 -> ", p)
	assert(p.distance_to(Vector2(49.2, 37.6)) > 3.0)
	print("ALL OK")
	quit()
