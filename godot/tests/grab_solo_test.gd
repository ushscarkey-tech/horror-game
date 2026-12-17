extends SceneTree
## 혼자 모드: 창귀 봇 낚아채기(1.8m에서 팔 들고 0.45초 뒤), 둔갑과 돌에 맞으면 풀림, 그믐 안개 헛것.
## 실행: godot --headless --path . -s res://tests/grab_solo_test.gd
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
	main.start_solo()
	main.intro.finish()
	main.elapsed = C.SOLO_GHOST_DELAY_S + 1.0
	await wait(0.3)
	var g: Ghost = main.ghost
	# 둔갑
	g.disguise(C.DISGUISE_S)
	check(g.disguised() and g.disguise_node.visible and not g.model.visible, "둔갑하면 등불 든 사람 모습")
	check(main._nearest_ghost_d() > 50.0, "둔갑 중엔 안개 헛것 거리 계산에서 빠짐")
	g.hit_by_stone()
	check(not g.disguised() and g.model.visible and not g.disguise_node.visible, "돌에 맞으면 정체가 드러남")
	# 낚아채기: 1.7m에서 팔을 들고, 0.45초 뒤 아직 가까우면 잡힘
	main.player.pos2 = Vector2(40, 64)
	g.pos2 = Vector2(41.7, 64)
	g.stun_until = -1.0
	g.state = "chase"
	var caught: bool = g.step(0.016, main.player.pos2, false, false, false, null, main.elapsed)
	check(not caught and g.windup_t >= 0.0, "1.7m: 곧바로 잡지 않고 팔을 듦")
	for i in 40:
		caught = g.step(0.016, main.player.pos2, false, false, false, null, main.elapsed)
		if caught:
			break
	check(caught, "가만히 있으면 0.45초 뒤 잡힘")
	# 팔을 든 사이 달려서 멀어지면 헛손질하고 멈칫
	g.lunge_t = 99.0
	g.state = "chase"
	main.player.pos2 = Vector2(40, 64)
	g.pos2 = Vector2(41.7, 64)
	caught = false
	var pp: Vector2 = main.player.pos2
	for i in 40:
		pp.x -= C.SPEED_RUN * 0.016
		caught = g.step(0.016, pp, false, true, false, null, main.elapsed)
		if caught:
			break
	check(not caught and g.t < g.stun_until, "달려서 피하면 헛손질하고 멈칫")
	check(C.SOLO_SPEED_GHOST < C.SPEED_RUN and C.SOLO_SPEED_GHOST > C.SPEED_WALK, "혼자하기 봇은 걷기보다 빠르고 달리기보다 느림")
	g.pos2 = Vector2(43.5, 64)
	g.lunge_t = 99.0
	g.stun_until = -1.0
	main.player.pos2 = Vector2(40, 64)
	caught = g.step(0.016, main.player.pos2, false, false, false, null, main.elapsed)
	check(not caught and g.windup_t < 0.0, "3.5m는 팔도 안 듦")
	# 그믐 안개 헛것
	main.player.pos2 = Vector2(58, 100)
	g.pos2 = Vector2(10, 10)
	g.state = "sleep"
	main.solo.start_sab("fog")
	main.fog_amt = 1.0
	for ph in main.fog_fx.ph:
		ph["next"] = 0.0
	await wait(1.5)
	var shown := 0
	for ph in main.fog_fx.ph:
		if ph["n"].visible:
			shown += 1
			var d := Vector2(ph["n"].position.x, ph["n"].position.z).distance_to(main.player.pos2)
			check(d > 7.0 and d < 14.0, "헛것은 안개 끝(%.1fm)에" % d)
	check(shown > 0, "안개 속 헛것이 나타남(%d)" % shown)
	check(main.fog_fx.vig.visible, "화면 가장자리 잿빛")
	print("결과: ", "통과" if fails == 0 else "실패 %d" % fails)
	quit(1 if fails else 0)
