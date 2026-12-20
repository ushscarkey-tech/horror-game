extends SceneTree
## 같이 하기 돌무더기 시험: 서버(포트 3100, GMG_TEST_TP=1 GMG_INTRO_S=0)와 봇 창귀.
## 돌 하나를 던진 뒤 가장 가까운 돌무더기로 순간이동해 E를 길게 눌러 3개로 채우고, 무더기가 비는지 본다.
## 실행: GMG_TEST_TP=1 GMG_INTRO_S=0 GMG_GHOST_DELAY_S=600 PORT=3100 node server.js & godot --headless --path . -s res://tests/net_pile_test.gd
var main
var got := false
var taken := false

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func _run() -> void:
	await process_frame
	var on: Online = main.online
	on.net.message.connect(func(m):
		if m["t"] == "event" and m["kind"] == "stonesGot": got = true
		if m["t"] == "event" and m["kind"] == "pileTaken": taken = true)
	on.open_ui()
	on._ensure("ws://127.0.0.1:3100/ws")
	on.net.send({"t": "create", "name": "Godot"})
	for i in 50:
		await create_timer(0.1).timeout
		if on.net.code != "": break
	on.net.send({"t": "settings", "settings": {"duration": 120, "ghosts": 1, "ghostDelay": 60, "bots": true}})
	await create_timer(0.3).timeout
	on.net.send({"t": "start"})
	for i in 50:
		await create_timer(0.1).timeout
		if on.in_match and not on.last_snap.is_empty(): break
	print("[godot] role ", on.role, " piles ", main.piles.pos.size())
	assert(main.piles.pos.size() >= 6, "서버가 돌무더기를 안 알려 줌")
	await create_timer(0.5).timeout
	on.net.send({"t": "throw", "x": main.player.pos2.x, "y": main.player.pos2.y, "yaw": 0.0, "pitch": 0.3, "eye": 1.6})
	await create_timer(0.5).timeout
	print("[godot] stones after throw ", on.last_snap.get("me", {}).get("stones"))
	var k: int = 0
	for i in main.piles.pos.size():
		if main.player.pos2.distance_to(main.piles.pos[i]) < main.player.pos2.distance_to(main.piles.pos[k]):
			k = i
	var at: Vector2 = main.piles.pos[k] + Vector2(0.9, 0)
	on.net.send({"t": "tp", "x": at.x, "y": at.y})
	await create_timer(0.6).timeout
	print("[godot] at ", main.player.pos2, " pile ", main.piles.pos[k], " candidate ", on._candidate(), " prompt ", main.hud.prompt_lbl.text)
	Input.action_press("interact")
	await create_timer(1.8).timeout
	Input.action_release("interact")
	await create_timer(0.5).timeout
	var st = on.last_snap.get("me", {}).get("stones")
	print("[godot] stones after pile ", st, " got ", got, " taken ", taken, " left ", main.piles.left[k], " pe ", on.last_snap.get("pe"))
	assert(int(st) == 3 and got and taken and main.piles.left[k] > 0.0, "돌무더기 채우기 실패")
	print("같이 하기 돌무더기 시험 통과")
	quit(0)
