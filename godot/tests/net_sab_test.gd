extends SceneTree
## 같이 하기 사보타지 시험: 로컬 서버(3100)에서 Godot 사람 + 웹 창귀(node). 창귀가 금줄·안개·도깨비불을 쓴다.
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

func cmd(k: String) -> void:
	n_cmd += 1
	FileAccess.open("/tmp/sab_cmd", FileAccess.WRITE).store_string("%d:%s" % [n_cmd, k])

func walk_to(dst: Vector2) -> void:
	for i in 400:
		var to: Vector2 = dst - main.player.pos2
		if to.length() < 0.2:
			return
		main.player.pos2 += to.normalized() * minf(to.length(), 0.25)
		await wait(0.05)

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
	for i in 100:
		await wait(0.1)
		if on.room.get("players", []).size() >= 2: break
	on.net.send({"t": "settings", "settings": {"duration": 600, "ghosts": 1, "ghostDelay": 10, "bots": false, "seed": 1}})
	await wait(0.3)
	on.net.send({"t": "start"})
	for i in 50:
		await wait(0.1)
		if on.in_match: break
	check(on.role == "human", "Godot은 사람(%s)" % on.role)
	check(main.mode == "intro" and main.intro.active, "같이 하기도 시작 전 이야기가 나옴")
	await wait(1.0)
	main.intro.finish()
	await wait(5.0)
	check(main.mode == "net" and float(on.last_snap.get("intro", 1)) <= 0.0, "이야기를 건너뛰면 서버에 준비 → 판 시작")
	await wait(2.0)
	# 금줄
	cmd("sabGeumjul")
	await wait(1.0)
	check(main.sab_fx.gj_active and main.sab_fx.rope_down[0].visible, "금줄이 끊긴 모습이 보임")
	await walk_to(C.GEUMJUL[1])
	await wait(0.3)
	print("    gj me ", main.player.pos2, " cand ", on._candidate(), " sab ", on.last_snap.get("sab"))
	check(not on._candidate().is_empty() and on._candidate()[0] == "geumjul", "장승 앞에서 '금줄 다시 걸기'")
	Input.action_press("interact")
	await wait(3.6)
	Input.action_release("interact")
	await wait(0.5)
	check(not main.sab_fx.gj_active, "혼자 남은 사람은 한 곳만 붙잡아도 풀림")
	# 안개
	cmd("sabFog")
	await wait(3.0)
	check(main.fog_target == 1.0 and main.fog_amt > 0.9, "안개가 Godot 화면에도 낌")
	await wait(1.0)
	# 도깨비불(안개가 걸려 있는 동안은 못 쓰므로 안개가 끝나길 기다림)
	for i in 400:
		await wait(0.1)
		if not on.last_snap.get("sab", {}).has("fog"): break
	await wait(1.5)
	cmd("sabWisp")
	await wait(1.0)
	var ws: Array = on.last_snap.get("sab", {}).get("wisp", [])
	check(ws.size() == C.WISP_COUNT, "도깨비불 %d개" % ws.size())
	if ws.size() > 0:
		var w: Array = ws[0]
		await walk_to(Vector2(w[0] + 0.6, w[1]))
		await wait(0.3)
		var c: Array = on._candidate()
		print("    wisp ", w, " me ", main.player.pos2, " cand ", c, " jailed ", on.jailed)
		check(not c.is_empty() and c[0] == "pickup" and c[1] >= 100, "도깨비불 앞에서 '줍기'")
		Input.action_press("interact")
		await wait(2.0)
		Input.action_release("interact")
		await wait(0.5)
		check(on.last_snap.get("sab", {}).get("wisp", []).size() == C.WISP_COUNT - 1, "터진 도깨비불은 사라짐")
	# 돌
	await walk_to(Vector2(60, 100))
	main.player.pitch = 0.3
	Input.action_press("throw")
	await wait(0.3)
	check(main.sab_fx.aim_mm.visible, "T 누르는 동안 궤도")
	Input.action_release("throw")
	await wait(0.5)
	check(int(on.last_snap.get("me", {}).get("stones", 3)) == 2, "돌을 던지면 서버에서 하나 줄어듦")
	print("실패 %d" % fails if fails else "ALL OK")
	quit(1 if fails else 0)
