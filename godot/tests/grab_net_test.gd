extends SceneTree
## 낚아채기·둔갑·창귀 정하기 크로스플레이 시험(로컬 서버 3100, GMG_GHOST_DELAY_S 작게).
## 웹 쪽은 node tests/webpeers.mjs (WebA 사람, WebB 창귀: 방장이 고름).
const C := preload("res://scripts/config.gd")
var main
var fails := 0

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
	var wb := ""
	for p in on.room["players"]:
		if p["name"] == "WebB":
			wb = p["id"]
	# 로비: 방장이 고르기 → WebB 버튼 누르기
	var ui: LobbyUI = on.ui
	ui.pick_opt.select(1)
	ui._emit_settings()
	await wait(0.4)
	check(ui.pick_box.visible and ui.pick_box.get_child_count() == 3, "방장이 고르기: 이름 버튼 3개")
	for b in ui.pick_box.get_children():
		if not b.is_queued_for_deletion() and "WebB" in b.text:
			b.pressed.emit()
	await wait(0.4)
	check(str(on.room["settings"].get("ghostPick")) == "host" and on.room["settings"].get("ghostIds", []) == [wb], "서버에 WebB가 창귀로 저장됨")
	on.net.send({"t": "start"})
	for i in 50:
		await wait(0.1)
		if on.in_match: break
	check(on.role == "human", "Godot은 사람(%s)" % on.role)
	check(on.players[wb]["role"] == "ghost", "고른 WebB가 창귀")
	await wait(0.5)
	main.intro.finish()
	for i in 100:
		await wait(0.1)
		if float(on.last_snap.get("wake", 1)) <= 0.0 and float(on.last_snap.get("intro", 1)) <= 0.0: break
	# 둔갑: WebB가 Q → Godot 화면에 동료 이름의 사람(dg_) 모습
	peer({"who": "B", "msg": {"t": "ability", "kind": "lure", "x": 0, "y": 0}})
	await wait(0.8)
	var fake: Avatar = on.avatars.get("dg_" + wb)
	check(fake != null and fake.role == "human" and (fake.pname == "Godot" or fake.pname == "WebA"), "둔갑한 창귀가 동료 모습으로 보임(%s)" % (fake.pname if fake else "없음"))
	check(not on.avatars[wb].has_pos, "그동안 창귀 모습은 사라짐")
	# 낚아채기: WebB가 Godot 앞 2.2m에 와서 Godot 쪽으로 팔을 뻗음
	var gp: Vector2 = main.player.pos2
	main.player.frozen = true
	peer({"who": "B", "goto": [gp.x, gp.y - 2.2]})
	for i in 400:
		await wait(0.1)
		var f2: Avatar = on.avatars.get(wb)
		if f2 and f2.has_pos and Vector2(f2.target.x, f2.target.z).distance_to(Vector2(gp.x, gp.y - 2.2)) < 0.6: break
	peer({"who": "B", "stop": true})
	await wait(0.3)
	check(peer_log().contains("\"kind\":\"unmask\"") and on.avatars.get("dg_" + wb) == null, "둔갑은 시간이 지나면 풀리고 가짜 동료는 사라짐")
	# yaw 0은 북(-y)을 본다. Godot은 남쪽(+y)에 있으니 등 돌린 셈
	peer({"who": "B", "msg": {"t": "grab", "yaw": 0.0}})
	await wait(0.3)
	check(not on.jailed, "등 돌리고 뻗으면 헛손질(안 잡힘)")
	await wait(1.6)
	peer({"who": "B", "msg": {"t": "grab", "yaw": PI}})
	for i in 30:
		await wait(0.1)
		if on.jailed: break
	check(on.jailed, "2.2m 앞에서 낚아채면 잡힘")
	print("결과: ", "통과" if fails == 0 else "실패 %d" % fails)
	quit(1 if fails else 0)
