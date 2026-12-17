extends SceneTree
## 같이 하기 시험 2: 봇 창귀와 둘이서. 가장 가까운 도구까지 걸어가 E를 길게 눌러 줍고, 호식총에 놓는다.
var main
func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func _walk_to(target: Vector2) -> void:
	for i in 400:
		await create_timer(0.05).timeout
		var to: Vector2 = target - main.player.pos2
		if to.length() < 0.8: return
		main.player.pos2 = main.col.resolve(main.player.pos2 + to.normalized() * minf(to.length(), 0.2), 0.35, false)

func _run() -> void:
	await process_frame
	var on: Online = main.online
	on.net.message.connect(func(m):
		if m["t"] == "event" and m["kind"] != "sound": print("[ev] ", m)
		if m["t"] == "snap" and m.get("me", {}).has("act"): print("[act] ", m["me"]["act"]))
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
	print("[godot] role ", on.role, " players ", on.players.size())
	# 가장 가까운 도구
	var best := 0
	for i in on.tool_state.size():
		var t: Dictionary = on.tool_state[i]
		if main.player.pos2.distance_to(Vector2(t["x"], t["y"])) < main.player.pos2.distance_to(Vector2(on.tool_state[best]["x"], on.tool_state[best]["y"])):
			best = i
	var tp: Vector2 = Vector2(on.tool_state[best]["x"], on.tool_state[best]["y"])
	print("[godot] walking to tool ", best, " at ", tp)
	await _walk_to(tp)
	print("[godot] candidate ", on._candidate())
	Input.action_press("interact")
	await create_timer(2.2).timeout
	Input.action_release("interact")
	await create_timer(0.3).timeout
	print("[godot] tool state after hold: ", on.tool_state[best])
	await _walk_to(Vector2(80, 84))
	print("[godot] candidate at shrine ", on._candidate())
	Input.action_press("interact")
	await create_timer(2.7).timeout
	Input.action_release("interact")
	await create_timer(0.3).timeout
	print("[godot] tool state after place: ", on.tool_state[best])
	quit()
