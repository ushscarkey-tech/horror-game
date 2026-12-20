extends SceneTree
## 돌무더기 시험(혼자하기): 돌을 다 쓰면 무더기에서 E 길게로 3개까지 채우고, 쓴 무더기는 비었다가 다시 쌓인다.
## 실행: godot --headless --path . -s res://tests/stone_pile_test.gd

const C := preload("res://scripts/config.gd")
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
	main.start_solo()
	main.intro.finish()
	await process_frame
	var n: int = main.piles.pos.size()
	print("돌무더기: ", n, "곳 ", main.piles.pos.slice(0, 3))
	assert(n == main.sem["stone_piles"].size() and n >= 6, "돌무더기 수")
	main.solo.stones = 0
	main.player.pos2 = main.piles.pos[0] + Vector2(1.0, 0)
	await process_frame
	print("안내: ", main.hud.prompt_lbl.text)
	await _hold(C.STONE_PILE_HOLD_S + 0.2)
	print("채운 뒤 돌: ", main.solo.stones, " 무더기 남은 초: ", main.piles.left[0])
	assert(main.solo.stones == C.STONE_USES, "돌 채우기 실패")
	assert(main.piles.left[0] > 30.0, "무더기가 비지 않음")
	main.solo.stones = 1
	await process_frame
	await process_frame
	print("빈 무더기 안내: ", main.hud.prompt_lbl.text)
	assert(main.hud.prompt_lbl.text.find("4") >= 0 or main.hud.prompt_lbl.text != "", "빈 무더기 안내 없음")
	await _hold(C.STONE_PILE_HOLD_S + 0.2)
	assert(main.solo.stones == 1, "빈 무더기에서 채워짐")
	main.piles.tick(C.STONE_PILE_REGROW_S)
	await _hold(C.STONE_PILE_HOLD_S + 0.2)
	assert(main.solo.stones == C.STONE_USES, "다시 쌓인 무더기에서 못 채움")
	main.ghost.wake()
	main.ghost.hit_by_stone()
	assert(main.ghost.is_slowed(), "맞으면 느려짐")
	print("돌무더기 시험 통과")
	quit(0)
