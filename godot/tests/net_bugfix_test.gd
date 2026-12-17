extends SceneTree
## 같이 하기 크로스플레이 시험(로컬 서버 3100, seed 4: Godot 사람, WebA 사람, WebB 창귀).
## 웹 쪽은 node tests/webpeers.mjs 가 흉내 낸다.
## 핑 주고받기, 굴 신호 표시, 갇힌 뒤 Tab 관전, 잡혀 간 사람 모습이 미끄러지지 않고 바로 옮겨짐, 방이 사라졌을 때 처음 화면으로.
const C := preload("res://scripts/config.gd")
var main
var fails := 0
var n_cmd := 0

func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func check(ok: bool, msg: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + msg)
	if not ok:
		fails += 1

func peer(d: Dictionary) -> void:
	var f := FileAccess.open("/tmp/peer_cmd", FileAccess.READ_WRITE if FileAccess.file_exists("/tmp/peer_cmd") else FileAccess.WRITE)
	f.seek_end()
	f.store_line(JSON.stringify(d))
	f.close()

func peer_log() -> String:
	return FileAccess.get_file_as_string("/tmp/peer_log")

func wait(s: float) -> void:
	await create_timer(s).timeout

func key(k: Key, down: bool) -> void:
	var ev := InputEventKey.new()
	ev.physical_keycode = k
	ev.keycode = k
	ev.pressed = down
	Input.parse_input_event(ev)

func tap(k: Key) -> void:
	key(k, true)
	await wait(0.15)
	key(k, false)
	await wait(0.15)

func _run() -> void:
	await process_frame
	var on: Online = main.online
	on.open_ui()
	on._ensure("ws://127.0.0.1:3100/ws")
	on.net.send({"t": "create", "name": "Godot"})
	for i in 50:
		await wait(0.1)
		if on.net.code != "": break
	FileAccess.open("/tmp/room_code", FileAccess.WRITE).store_string(on.net.code)
	for i in 150:
		await wait(0.1)
		if on.room.get("players", []).size() >= 3: break
	check(on.room.get("players", []).size() == 3, "웹 참가자 둘이 들어옴")
	on.net.send({"t": "settings", "settings": {"duration": 600, "ghosts": 1, "ghostDelay": 10, "bots": false, "seed": 4}})
	await wait(0.3)
	on.net.send({"t": "start"})
	for i in 50:
		await wait(0.1)
		if on.in_match: break
	check(on.role == "human", "Godot은 사람(%s)" % on.role)
	await wait(0.5)
	main.intro.finish()
	for i in 100:
		await wait(0.1)
		if float(on.last_snap.get("intro", 1)) <= 0.0: break
	var ids := {}
	for id in on.players:
		ids[on.players[id]["name"]] = id
	# 1) 웹 사람이 보낸 핑이 Godot 화면에 3D 표시로 보임
	peer({"who": "A", "msg": {"t": "ping", "kind": "ghost", "x": 60, "y": 100}})
	await wait(0.6)
	var got := false
	for mk in on.markers:
		if "WebA" in mk[0].text:
			got = true
	check(got, "웹에서 보낸 핑이 Godot에 보임")
	# 2) Godot에서 1번 키로 보낸 핑이 웹에 감
	await tap(KEY_1)
	await wait(0.6)
	check(peer_log().contains("WebA ev {\"t\":\"event\",\"kind\":\"ping\",\"ping\":\"here\"") and peer_log().contains("\"by\":\"%s\"" % on.my_id), "Godot 1번 키 핑이 웹에 감")
	# 3) 창귀가 깨어나면 Godot을 잡으러 옴
	peer({"who": "B", "goto": "godot"})
	for i in 300:
		await wait(0.1)
		if on.jailed: break
	check(on.jailed, "Godot 사람이 잡혀 굴에 갇힘")
	await wait(3.5)
	# 4) 갇힌 뒤 Tab: WebA 시점
	peer({"who": "B", "goto": [40, 110]})
	await tap(KEY_TAB)
	await wait(0.3)
	check(on.spect_id == ids.get("WebA", "?") and on.spect_cam.current, "Tab으로 동료(WebA) 시점")
	check(not on.avatars[ids["WebA"]].visible, "보고 있는 동료 몸은 숨김")
	check("WebA" in main.hud.prompt_lbl.text, "누구 시점인지 표시(%s)" % main.hud.prompt_lbl.text)
	await tap(KEY_TAB)
	check(on.spect_id == ids.get("WebB", "?"), "Tab 한 번 더: 창귀 시점")
	await tap(KEY_TAB)
	check(on.spect_id == "" and main.player.cam.current, "Tab 한 번 더: 내 시점")
	# 5) 굴 신호 표시
	on.net.send({"t": "interact", "kind": "signal", "phase": "start"})
	await wait(0.5)
	var bell := false
	for mk in on.markers:
		if "🔔" in mk[0].text:
			bell = true
	check(bell, "굴 신호가 굴 입구 위에 표시됨")
	# 6) WebA가 와서 구해 줌 → Godot 풀려남
	peer({"who": "A", "goto": "godot"})
	for i in 400:
		await wait(0.1)
		var ea = null
		for e in on.last_snap.get("players", []):
			if e["id"] == ids["WebA"]:
				ea = e
		if ea != null and ea.has("x") and Vector2(ea["x"], ea["y"]).distance_to(main.player.pos2) < 4.0:
			break
	peer({"who": "A", "stop": true})
	peer({"who": "A", "msg": {"t": "interact", "kind": "rescue", "phase": "start"}})
	for i in 80:
		await wait(0.1)
		if not on.jailed: break
	check(not on.jailed, "웹 동료가 구해 줘서 풀려남")
	# 7) WebA를 잡으면 그 모습이 굴로 바로 옮겨짐(미끄러지지 않음)
	peer({"who": "A", "goto": [58, 60]})
	peer({"who": "B", "goto": "A"})
	var a: Avatar = on.avatars[ids["WebA"]]
	var snapped := false
	for i in 1500:
		await process_frame
		if a.jailed:
			var near := false
			for c in main.sem["caves"]:
				if Vector2(a.position.x, a.position.z).distance_to(Vector2(c["x"], c["y"])) < 6.0:
					near = true
			snapped = near
			break
		await wait(0.02)
	check(snapped, "잡혀 간 WebA 모습이 바로 굴 안에 있음(jailed %s, %s)" % [a.jailed, a.position])
	peer({"who": "B", "goto": "godot"})
	for i in 600:
		await wait(0.1)
		if on.ended: break
	check(on.ended, "모두 잡혀 판이 끝남")
	# 8) 방이 사라진 뒤 다시 잇기 실패 → 처음(접속) 화면
	on.net.token = "nope"
	on.net.ws.close()
	for i in 80:
		await wait(0.1)
		if not on.in_match: break
	check(not on.in_match and main.hud.lobby.visible, "이어 하기 실패하면 접속 화면으로 돌아감")
	print("ALL OK" if fails == 0 else "FAILS %d" % fails)
	quit()
