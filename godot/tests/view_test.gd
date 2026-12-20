extends SceneTree
## 1인칭 손·3인칭 시점 확인: 화면을 찍어 /tmp/view_*.png 로 저장한다.
## 실행: xvfb-run godot --path . -s res://tests/view_test.gd

var main

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	run.call_deferred()

func _shot(name: String) -> void:
	for i in 20:
		await process_frame
	await RenderingServer.frame_post_draw
	get_root().get_texture().get_image().save_png("/tmp/view_%s.png" % name)
	print("shot ", name, " third=", main.player.third, " dist=", main.player.cam_dist)

func run() -> void:
	await process_frame
	main.start_solo()
	main.intro.finish()
	await process_frame
	var p: Player = main.player
	p.third = false
	var t: Dictionary = main.tools[0]
	p.pos2 = Vector2(t["pos"].x + 3.0, t["pos"].z)
	p.yaw = PI / 2
	p.pitch = -0.15
	await _shot("first")
	p.holding_t = 5.0
	await _shot("first_hold")
	p.set_third(true)
	for i in 60:
		await process_frame
	await _shot("third")
	# 벽 가까이: 카메라가 벽에 막히는지
	p.yaw = -PI / 2
	await _shot("third_back")
	p.set_third(false)
	p.ghost_mode = true
	await _shot("ghost_first")
	p.lunge_k = 1.0
	await _shot("ghost_lunge")
	p.lunge_k = 0.0
	p.set_third(true)
	for i in 60:
		await process_frame
	await _shot("ghost_third")
	quit()
