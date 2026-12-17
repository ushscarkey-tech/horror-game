extends SceneTree
## 같이 하기에서 방의 맵 크기(290m)를 받아 마을을 다시 세우는지: 로컬 서버(3100) + 웹 흉내 참가자(webpeers.mjs)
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
	FileAccess.open("/tmp/room_code", FileAccess.WRITE).store_string(on.net.code)
	for i in 100:
		await create_timer(0.1).timeout
		if on.room.get("players", []).size() >= 3: break
	main.hud.lobby.map_opt.select(4)   # 290m
	main.hud.lobby.max_opt.select(8)   # 30명
	main.hud.lobby._emit_settings()
	await create_timer(0.5).timeout
	var st: Dictionary = on.room["settings"]
	print("[godot] room settings mapSize=", st.get("mapSize"), " maxPlayers=", st.get("maxPlayers"))
	assert(int(st.get("mapSize", 0)) == 290 and int(st.get("maxPlayers", 0)) == 30)
	on.net.send({"t": "start"})
	for i in 80:
		await create_timer(0.1).timeout
		if on.in_match: break
	print("[godot] in match, role ", on.role, " map ", main.map_size, " col.N ", main.col.N, " me ", main.player.pos2)
	assert(main.map_size == 290 and main.col.N == 290)
	assert(main.player.pos2.y > 200.0, "시작 자리가 290m 마을 어귀")
	await create_timer(2.0).timeout
	var seen := 0
	for a in on.avatars.values():
		if a.has_pos:
			seen += 1
			print("[godot] avatar ", a.name_str if "name_str" in a else "", " at ", a.target)
	assert(seen >= 1)
	on.leave()
	main.go_title()
	await create_timer(0.3).timeout
	main.practice_size = 120
	main.start_solo()
	main.intro.finish()
	await process_frame
	print("[godot] 혼자 연습으로 돌아오면 맵 ", main.map_size)
	assert(main.map_size == 120)
	print("ALL OK")
	quit()
