extends SceneTree
## 혼자 모드 사보타지·돌·인트로 시험. 실행: godot --headless --path . -s res://tests/sab_test.gd

const C := preload("res://scripts/config.gd")
var main
var fails := 0

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	run.call_deferred()

func check(ok: bool, msg: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + msg)
	if not ok:
		fails += 1

func wait(sec: float) -> void:
	await create_timer(sec).timeout

func run() -> void:
	await process_frame
	# 인트로
	main.start_solo()
	check(main.mode == "intro" and main.intro.active, "혼자 하기를 누르면 인트로부터")
	check(main.intro.cards.size() == 7, "인트로 7장(역할, 전설 5, 규칙)")
	main.intro._next()
	main.intro._next()
	check(main.intro.idx == 2, "Space로 다음 장")
	main.intro.finish()
	check(main.mode == "play", "Esc로 건너뛰면 판 시작")
	await process_frame
	var s: SoloRules = main.solo
	# 도구 둘을 호식총에 놓은 상태로
	for i in 2:
		main.tools[i]["state"] = 2
		main.placed += 1
	# 금줄: 붙잡으면 풀림
	s.start_sab("geumjul")
	check(s.gj_active(), "금줄 끊기 시작")
	main.player.pos2 = C.GEUMJUL[1]
	Input.action_press("interact")
	await wait(3.4)
	Input.action_release("interact")
	await process_frame
	check(not s.gj_active() and main.placed == 2, "금줄: 장승에서 3초 붙잡으면 풀림(물건 그대로)")
	# 금줄: 시간이 지나면 실패
	s.start_sab("geumjul")
	main.player.pos2 = Vector2(80, 95)
	s.gj_until = s.now + 0.2
	await wait(0.4)
	check(main.placed == 1, "금줄 실패: 놓은 물건 하나가 흩어짐")
	check(main.ghost.reveal_until > main.ghost.t, "금줄 실패: 창귀가 위치를 앎")
	# 안개
	s.start_sab("fog")
	await wait(3.0)
	check(main.fog_amt > 0.9 and main.env.fog_density > 0.05, "안개: 안개가 짙어짐 (%.3f)" % main.env.fog_density)
	check(main.player.lantern_light.omni_range < 7.0, "안개: 등불이 줄어듦")
	s.fog_until = s.now
	await wait(3.0)
	check(main.fog_amt < 0.1, "안개가 걷힘")
	# 도깨비불
	s.start_sab("wisp")
	check(s.wisps.size() == C.WISP_COUNT, "도깨비불 3개")
	var wp: Vector2 = s.wisps[0]["pos"]
	main.player.pos2 = wp + Vector2(0.6, 0)
	main.ghost.reveal_until = -1.0
	await process_frame
	check(main._hold_target().begins_with("wisp"), "도깨비불 앞에서 '줍기'가 뜸")
	Input.action_press("interact")
	await wait(1.8)
	Input.action_release("interact")
	await process_frame
	check(s.wisps[0]["gone"] and main.carrying == -1, "도깨비불을 주우면 터지고 물건은 안 생김")
	check(main.ghost.reveal_until > main.ghost.t, "도깨비불: 창귀가 위치를 앎")
	# 돌: 9m 앞 창귀에 맞힘
	main.elapsed = 40.0
	main.ghost.wake()
	main.player.pos2 = Vector2(60, 92)
	main.player.yaw = 0.0
	main.player.pitch = 0.05
	main.ghost.pos2 = Vector2(60.3, 83)
	main.ghost.path = PackedVector2Array()
	main.ghost.state = "shot"
	await process_frame
	Input.action_press("throw")
	await wait(0.2)
	check(main.sab_fx.aim_mm.visible, "T를 누르는 동안 궤도 점이 보임")
	main.ghost.state = "patrol"
	Input.action_release("throw")
	await wait(1.2)
	check(s.stones == 2, "돌 하나 씀")
	check(main.ghost.slow_until > main.ghost.t, "돌이 창귀에 맞아 느려짐")
	print("실패 %d" % fails if fails else "ALL OK")
	quit(1 if fails else 0)
