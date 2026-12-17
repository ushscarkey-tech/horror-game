extends SceneTree
## 같이 하기 시험: 로컬 서버(포트 3100)에 방을 만들고, 웹 흉내 클라이언트와 같이 한 판을 한다.
var main
func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func _run() -> void:
	await process_frame
	var on: Online = main.online
	on.open_ui()
	on._ensure("ws://127.0.0.1:3100/ws")
	on.net.send({"t": "create", "name": "Godot"})
	for i in 50:
		await create_timer(0.1).timeout
		if on.net.code != "": break
	print("[godot] room ", on.net.code)
	FileAccess.open("/tmp/room_code", FileAccess.WRITE).store_string(on.net.code)
	for i in 100:
		await create_timer(0.1).timeout
		if on.room.get("players", []).size() >= 2: break
	print("[godot] players in room ", on.room.get("players", []).size())
	on.net.send({"t": "settings", "settings": {"duration": 20, "ghosts": 1, "ghostDelay": 10, "bots": false}})
	await create_timer(0.3).timeout
	on.net.send({"t": "start"})
	for i in 50:
		await create_timer(0.1).timeout
		if on.in_match: break
	print("[godot] in match, role ", on.role, " avatars ", on.avatars.size())
	var web_id: String = on.avatars.keys()[0]
	var a: Avatar = on.avatars[web_id]
	await create_timer(3.0).timeout
	var p0 := a.target
	# 창귀면 웹 사람에게 다가간다(키 입력 대신 직접 위치를 옮긴다)
	for i in 160:
		await create_timer(0.1).timeout
		if on.role == "ghost" and a.has_pos and not on.ended:
			var to: Vector2 = Vector2(a.target.x, a.target.z) - main.player.pos2
			if to.length() > 0.05:
				main.player.pos2 += to.normalized() * minf(to.length(), 0.5)
		elif on.role == "human":
			Input.action_press("move_back")
		if on.ended: break
	Input.action_release("move_back")
	print("[godot] web avatar moved from ", p0, " to ", a.target, " visible ", a.visible)
	print("[godot] ended ", on.ended, " jailed ", on.jailed, " mode ", main.mode)
	await create_timer(1.0).timeout
	print("[godot] end text: ", main.hud.end_text.text.replace("\n", " / "))
	quit()
