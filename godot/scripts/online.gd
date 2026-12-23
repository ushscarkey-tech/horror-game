class_name Online
extends Node
## 같이 하기: 웹 서버(server.js)의 방에 들어가 웹 브라우저 참가자와 같은 판을 한다.
## 규칙 판정은 모두 서버가 하고, 여기서는 내 위치와 요청을 보내고 받은 상태를 그린다.

const C := preload("res://scripts/config.gd")
const SEND_HZ := 20.0

var main: Node3D
var net: Net
var ui: LobbyUI
var sem: Dictionary
var my_id := ""
var role := "human"
var ability := ""
var in_match := false
var ended := false
var players := {}       # id -> {name, role, bot}
var avatars := {}       # id -> Avatar
var tool_nodes: Array = []
var tool_state: Array = []   # 서버 스냅샷의 tools
var aiming := false
var last_snap: Dictionary = {}
var tp := 0
var send_t := 0.0
var hold_kind := ""
var hold_id := -1
var jailed := false
var room: Dictionary = {}
var caught_t := -1.0
var env_saved := {}
var reveal_marks: Array = []
var _e_was := false
var markers: Array = []      # [Label3D, 남은 초] 핑·신호 표시(웹판과 같은 3D 글씨)
var spect_id := ""           # 갇힌 동안 Tab으로 보는 동료/창귀
var spect_cam: Camera3D
var _ping_was := [false, false, false, false, false]
var _tab_was := false
# 낚아채기(창귀 왼쪽 클릭)
var clock := 0.0
var grab_ready := 0.0
var lunge_t := 99.0
var claw: Control
var dg_left := 0.0    # 내가 둔갑 중인 남은 초
const PING_KINDS := ["here", "ghost", "tool", "run", "behind"]
const PING_ICON := {"here": "◎", "ghost": "⚠", "tool": "◆", "run": "»", "behind": "↺"}
const PING_KEYS := [KEY_1, KEY_2, KEY_3, KEY_4, KEY_5]

func setup(m: Node3D, lobby: LobbyUI) -> void:
	main = m
	ui = lobby
	sem = main.sem
	net = Net.new()
	add_child(net)
	net.message.connect(_on_msg)
	net.closed.connect(func():
		if not in_match:
			ui.set_status(I18n.t("net_closed"))
		else:
			# 판 도중 끊김: 알아서 다시 잇는다(같은 토큰으로 이어 하기). 그동안 멈춘 것처럼 보이지 않게 알린다
			main.hud.show_msg(I18n.t("net_closed"), 4.0))
	# 낚아채기 때 화면을 긋는 손톱 자국
	var cl := CanvasLayer.new()
	cl.layer = 2
	add_child(cl)
	claw = Control.new()
	claw.set_anchors_preset(Control.PRESET_FULL_RECT)
	claw.mouse_filter = Control.MOUSE_FILTER_IGNORE
	claw.visible = false
	cl.add_child(claw)
	for i in 3:
		var r := ColorRect.new()
		r.color = Color(0.6, 0.06, 0.06, 0.85)
		r.size = Vector2(4, 300)
		r.rotation = deg_to_rad(-28.0)
		r.set_meta("i", i)
		claw.add_child(r)
	spect_cam = Camera3D.new()
	spect_cam.fov = 72
	spect_cam.far = 700
	m.add_child(spect_cam)
	ui.create_pressed.connect(func(url, nm):
		if not _check_name(nm): return
		_ensure(url)
		net.send({"t": "create", "name": nm}.merged(RemoteData.join_info())))
	ui.join_pressed.connect(func(url, nm, code):
		if not _check_name(nm): return
		if code.length() != 4:
			ui.set_status(I18n.t("err_no_room"))
			return
		_ensure(url)
		net.send({"t": "join", "name": nm, "code": code}.merged(RemoteData.join_info())))
	ui.back_pressed.connect(func():
		leave()
		main.go_title())
	ui.start_pressed.connect(func(): net.send({"t": "start"}))
	ui.leave_pressed.connect(func():
		net.send({"t": "leave"})
		ui.show_connect())
	ui.settings_changed.connect(func(s): net.send({"t": "settings", "settings": s}))

func _check_name(nm: String) -> bool:
	if nm == "":
		ui.set_status(I18n.t("err_bad_name"))
		return false
	var cf := ConfigFile.new()
	cf.load("user://settings.cfg")
	cf.set_value("g", "name", nm)
	cf.set_value("g", "url", ui.url_edit.text)
	cf.save("user://settings.cfg")
	return true

func _ensure(url: String) -> void:
	if net.url != url or not net.is_open():
		net.close()
		net.token = ""
		net.connect_to(url)
		ui.set_status(I18n.t("net_connecting"))

func open_ui() -> void:
	var cf := ConfigFile.new()
	if cf.load("user://settings.cfg") == OK:
		ui.name_edit.text = cf.get_value("g", "name", "")
		ui.url_edit.text = cf.get_value("g", "url", LobbyUI.DEFAULT_URL)
	ui.visible = true
	if net.code != "" and net.is_open():
		ui.show_lobby()
	else:
		ui.show_connect()

func leave() -> void:
	if net.is_open() and net.code != "":
		net.send({"t": "leave"})
	_clear_match()
	ui.visible = false

# ------------------------------------------------------------------ 받기

func _on_msg(m: Dictionary) -> void:
	match m["t"]:
		"joined":
			my_id = m["id"]
			ui.set_status("")
			ui.show_lobby()
		"room":
			room = m
			if ui.visible:
				ui.update_room(m, my_id)
			# 결말 화면에서 방장이 나가면 다음 방장에게 '다시 하기'가 보이게
			if in_match and ended and main.hud.end_ui.visible:
				main.hud.btns["again"].visible = str(m.get("host", "")) == my_id
			if m["state"] == "lobby" and in_match and ended:
				_clear_match()
				main.net_to_lobby()
				ui.visible = true
				ui.show_lobby()
				ui.update_room(m, my_id)
		"left":
			_clear_match()
			ui.show_connect()
		"error":
			var c: String = str(m.get("code", ""))
			if c == "resume_failed":
				# 방이 사라져 이어 하기 실패. 예전에는 멈춘 게임 화면에 그대로 갇혔다
				if in_match or net.code != "":
					net.code = ""
					_clear_match()
					main.net_to_lobby()
					ui.visible = true
					ui.show_connect()
					ui.set_status(I18n.t("net_resume_failed"))
				return
			ui.set_status(I18n.t("err_" + c))
		"start":
			_begin(m)
		"snap":
			if in_match:
				_snap(m)
		"event":
			if in_match:
				_event(m)
		"end":
			if in_match:
				_end(m)

func _begin(m: Dictionary) -> void:
	_clear_match()
	in_match = true
	ended = false
	ui.visible = false
	my_id = m["you"]
	role = m["role"]
	ability = str(m.get("ability", ""))
	# 방에서 고른 맵 크기로 마을을 다시 세운다(같으면 그대로)
	main.use_map(int(m.get("mapSize", 120)))
	main.set_view_m(float(m.get("view", 60)))
	sem = main.sem
	var trees := Forest.generate(sem, int(m["seed"]))
	main.world.set_forest(trees)
	main.col.set_forest(trees)
	players.clear()
	for p in m["players"]:
		players[p["id"]] = p
		if p["id"] == my_id:
			main.player.set_look(str(p["name"]))
			continue
		var a := Avatar.new()
		main.add_child(a)
		# 사람끼리만 이름이 보인다(창귀는 동료 창귀 이름만)
		a.setup(p["id"], p["name"], p["role"], p["role"] == role)
		avatars[p["id"]] = a
	for i in m["tools"].size():
		var tl: Dictionary = m["tools"][i]
		var n := ToolModels.make(sem["tools"][i]["key"])
		n.position = Vector3(tl["x"], 0, tl["y"])
		main.add_child(n)
		tool_nodes.append(n)
		main.hud.set_tool_state(sem["tools"][i]["key"], 0)
	# 돌무더기: 서버가 알려 준 자리(옛 서버는 없음)
	main.piles.build(m.get("piles", []) if m.get("piles") is Array else [])
	var me: Dictionary = m["me"] if m.get("me") != null else {"x": main.human_start().x, "y": main.human_start().y - 6.0, "yaw": 0, "tp": 0}
	tp = int(me["tp"])
	main.player.setup(main.col, Vector2(me["x"], me["y"]))
	main.player.yaw = float(me["yaw"])
	main.player.ghost_mode = role == "ghost"
	main.player.frozen = true
	main.net_begin(role)
	_apply_role_env()
	var rn := I18n.t("role_ghost") if role == "ghost" else I18n.t("role_human")
	main.hud.role_lbl.text = rn
	# 시작 전 이야기(웹판과 같은 시간 동안). 다 보거나 건너뛰면 서버에 준비됨을 알린다
	if float(m.get("intro", 0)) > 3.0:
		main.mode = "intro"
		main.hud.game_ui.visible = false
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		var gs: Array = []
		for p in m["players"]:
			if p["role"] == "ghost":
				gs.append({"name": p["name"], "me": p["id"] == my_id})
		main.intro.play(role, _intro_done, gs)
	else:
		_intro_done()

func _intro_done() -> void:
	if not in_match:
		return
	net.send({"t": "ready"})
	main.mode = "net"
	main.hud.game_ui.visible = true
	main.player.cam.current = true
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	var rn := I18n.t("role_ghost") if role == "ghost" else I18n.t("role_human")
	main.hud.show_msg(I18n.t("you_are") % rn, 5.0)

func _clear_match() -> void:
	in_match = false
	if main.intro.active:
		main.intro.on_done = Callable()
		main.intro.finish()
	for a in avatars.values():
		a.queue_free()
	avatars.clear()
	for n in tool_nodes:
		n.queue_free()
	tool_nodes.clear()
	main.sab_fx.reset()
	main.fog_target = 0.0
	aiming = false
	for n in reveal_marks:
		n.queue_free()
	reveal_marks.clear()
	hold_kind = ""
	jailed = false
	for mk in markers:
		if is_instance_valid(mk[0]):
			mk[0].queue_free()
	markers.clear()
	_set_spect("")
	main.player.jail_clamp = Callable()
	caught_t = -1.0
	_restore_env()

func _snap(s: Dictionary) -> void:
	last_snap = s
	# 서버의 이야기 시간이 끝났으면(다른 사람이 모두 준비) 이야기를 닫는다
	if main.mode == "intro" and main.intro.active and float(s.get("intro", 0)) <= 0.0:
		main.intro.finish()
	var seen_dg := {}
	for e in s["players"]:
		if e["id"] == my_id:
			jailed = e.has("j")
			continue
		var a: Avatar = avatars.get(e["id"])
		# 둔갑한 창귀('dg_' 아이디): 빌린 동료 이름의 사람 모습으로 처음 보이면 만든다
		if a == null and e.has("as"):
			a = Avatar.new()
			main.add_child(a)
			a.setup(str(e["id"]), str(players.get(e["as"], {}).get("name", "?")), "human", role == "human")
			avatars[e["id"]] = a
		if a:
			a.apply(e)
			a.carrying = false
			seen_dg[e["id"]] = true
	# 둔갑이 끝난 가짜 동료는 치운다
	for id in avatars.keys():
		if str(id).begins_with("dg_") and not seen_dg.has(id):
			avatars[id].queue_free()
			avatars.erase(id)
	var me0: Dictionary = s.get("me", {})
	dg_left = float(me0.get("dg", 0.0))
	if role == "ghost" and me0.has("grab") and lunge_t > 0.4:
		grab_ready = clock + float(me0["grab"])
	if s.get("pe") is Array:
		main.piles.apply_empty(s["pe"])
	tool_state = s["tools"]
	for i in tool_state.size():
		var tl: Dictionary = tool_state[i]
		var key: String = sem["tools"][i]["key"]
		var n: Node3D = tool_nodes[i]
		match int(tl["s"]):
			0:
				if n.get_parent() != main:
					n.reparent(main)
					n.scale = Vector3.ONE * 1.6
				n.global_transform = Transform3D(Basis.from_scale(Vector3.ONE * 1.6), Vector3(tl["x"], 0, tl["y"]))
				main.hud.set_tool_state(key, 0)
			1:
				if tl["by"] == my_id:
					n.global_transform = main.player.carry_node.global_transform.scaled_local(Vector3.ONE * 0.6)
					main.player.holding_t = 0.15
				elif avatars.has(tl["by"]):
					var a: Avatar = avatars[tl["by"]]
					if a.rig:
						a.carrying = true
						n.global_transform = (a.global_transform * a.rig.carry).scaled_local(Vector3.ONE * 0.6)
					else:
						n.global_transform = Transform3D(Basis.from_scale(Vector3.ONE * 0.6), a.global_position + Vector3(-0.3, 1.0, 0))
				main.hud.set_tool_state(key, 1)
			2:
				var ang := TAU * i / 5.0
				n.global_transform = Transform3D(Basis.from_scale(Vector3.ONE * 1.6), Vector3(sem["shrine"]["x"] + cos(ang) * 1.6, 1.2, sem["shrine"]["y"] + sin(ang) * 1.6))
				main.hud.set_tool_state(key, 2)
	# 사보타지: 금줄, 안개, 도깨비불
	var sab: Dictionary = s.get("sab", {})
	var gj = sab.get("gj")
	if gj is Array:
		main.sab_fx.set_geumjul(true, [int(gj[2]) == 1, int(gj[3]) == 1])
	else:
		main.sab_fx.set_geumjul(false, [false, false])
	main.fog_target = 1.0 if sab.has("fog") and role == "human" else 0.0
	var ws: Array = []
	for w in sab.get("wisp", []):
		ws.append([w[0], w[1], w[3]])
	main.sab_fx.set_wisps(ws)
	# 창귀: 호랑이 울음으로 드러난 사람
	for n in reveal_marks:
		n.queue_free()
	reveal_marks.clear()
	var me: Dictionary = s.get("me", {})
	if me.has("reveal"):
		for r in me["reveal"]:
			var mk := Label3D.new()
			mk.text = "◆"
			mk.modulate = Color(1, 0.3, 0.2)
			mk.font_size = 64
			mk.no_depth_test = true
			mk.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			mk.position = Vector3(r[0], 1.8, r[1])
			main.add_child(mk)
			reveal_marks.append(mk)

func _event(e: Dictionary) -> void:
	var k: String = e["kind"]
	var who := func(id) -> String:
		return str(players.get(id, {}).get("name", "?"))
	match k:
		"teleport":
			tp = int(e["tp"])
			main.player.hidden_at = null
			main.player.pos2 = Vector2(e["x"], e["y"])
			main.player.h = 0.0
		"hidden":
			var hs: Dictionary = sem["hiding_spots"][int(e["spot"])]
			main.player.pos2 = Vector2(hs["x"], hs["y"])
			main.player.hide_in(Vector3(hs["x"], 0, hs["y"]))
		"caught":
			if e["id"] == my_id:
				caught_t = 0.0
				jailed = true
				main.hud.show_msg(I18n.t("caught"), 3.0)
				main.sfx.set_danger(0.0)
				main.sfx.gong.play()
			else:
				main.hud.show_msg(I18n.t("ev_caught") % who.call(e["id"]), 3.0)
		"grab":
			if e["by"] == my_id:
				if e.get("hit") == null:
					main.hud.show_msg(I18n.t("grab_miss"), 1.0)
					grab_ready = clock + C.GRAB_MISS_CD_S
			else:
				var ga2: Avatar = avatars.get(e["by"])
				if ga2:
					ga2.lunge_t = 0.0
				if e.get("hit") != my_id:
					main.sfx.play_at("grab", Vector3(e["x"], 1.6, e["y"]), 0.9)
		"disguise":
			if e["id"] == my_id:
				main.hud.show_msg(I18n.t("disguise_me") % [who.call(e["as"]), int(e.get("dur", C.DISGUISE_S))], 3.0)
			else:
				main.hud.show_msg(I18n.t("disguise_other") % [who.call(e["id"]), who.call(e["as"])], 2.5)
		"unmask":
			var fk: Avatar = avatars.get("dg_" + str(e["id"]))
			if fk:
				fk.queue_free()
				avatars.erase("dg_" + str(e["id"]))
			var ua: Avatar = avatars.get(e["id"])
			if ua:
				ua.unmask_t = 0.0
			var why := str(e.get("why", ""))
			if e["id"] == my_id:
				if why != "grab" and why != "catch":
					main.hud.show_msg(I18n.t("unmask_me"), 2.0)
			elif role == "human" and why != "time":
				main.hud.show_msg(I18n.t("unmasked") % who.call(e["as"]), 3.5)
				main.hud.fade.color.a = 0.3
			elif role == "human":
				main.hud.show_msg(I18n.t("unmasked_quiet") % who.call(e["as"]), 3.0)
		"rescued":
			main.hud.show_msg(I18n.t("ev_rescued") % who.call(e["id"]), 3.0)
			if e["id"] == my_id:
				_set_spect("")
		"pickup":
			if role == "human":
				main.hud.show_msg(I18n.t("ev_picked") % [who.call(e["by"]), _tool_label(e["tool"])], 2.5)
		"trapDone":
			main.hud.show_msg(I18n.t("ev_trap") % _tool_label(e["tool"]), 2.5)
		"guardWarn":
			main.hud.show_msg(I18n.t("ev_guard") % [_tool_label(e["tool"]), int(e.get("left", 5))], 3.5)
		"toolFled":
			main.hud.show_msg(I18n.t("ev_fled_ghost" if role == "ghost" else "ev_fled_human") % _tool_label(e["tool"]), 3.5)
		"ping":
			var pk := str(e.get("ping", "here"))
			var warn := pk == "ghost" or pk == "behind" or pk == "run"
			_marker(float(e["x"]), float(e["y"]), "%s %s  ·  %s" % [PING_ICON.get(pk, "◎"), I18n.t("ping_" + pk), who.call(e["by"])],
				Color("#e6a08e") if warn else Color("#e9e2d0"), C.PING_SHOW_S, 1.2)
			main.sfx.play_at("ui", Vector3.ZERO, 0.4, true)
		"stoneOk":
			main.hud.show_msg(I18n.t("ev_stone_ok") % int(e.get("left", 0)), 2.0)
		"stonesGot":
			main.hud.show_msg(I18n.t("ev_stones_got") % int(e.get("left", C.STONE_USES)), 2.0)
		"pileTaken":
			main.piles.set_left(int(e.get("pile", -1)), float(e.get("dur", C.STONE_PILE_REGROW_S)))
		"ritualOpen":
			main.hud.show_msg(I18n.t("all_placed"), 5.0)
		"placed":
			main.hud.show_msg(I18n.t("ev_placed") % [who.call(e["by"]), I18n.tool_name(sem["tools"][int(e["tool"])]["key"])], 3.0)
		"ghostsWake":
			main.sfx.gong.play()
			main.hud.show_msg(I18n.t("ghost_awake"), 3.0)
		"sabotage":
			var sk := str(e["sab"])
			if sk == "geumjul":
				main.hud.show_msg(I18n.t("ev_sab_geumjul") % int(e.get("dur", C.GEUMJUL_S)), 5.0)
			else:
				main.hud.show_msg(I18n.t("ev_sab_" + sk), 5.0)
		"sabResolved":
			main.hud.show_msg(I18n.t("ev_sabok_" + str(e["sab"])), 3.0)
		"sabFailed":
			main.hud.show_msg(I18n.t("ev_sabfail_" + str(e["sab"])), 4.5)
		"wispBurst":
			main.sfx.play_at("wispBurst", Vector3(e["x"], 0.5, e["y"]), 1.0)
			if e["id"] == my_id:
				main.hud.show_msg(I18n.t("ev_wisp_me"), 3.0)
				main.hud.fade.color.a = 0.35
			else:
				main.hud.show_msg(I18n.t("ev_wisp_other") % who.call(e["id"]), 3.0)
		"stone":
			if e["by"] != my_id:
				main.sab_fx.throw_stone(e["L"])
		"stoneHit":
			if e.has("immune"):
				if e.get("by") == my_id:
					main.hud.show_msg(I18n.t("ev_stone_immune"), 2.5)
				return
			if e["gid"] == my_id:
				main.hud.show_msg(I18n.t("ev_stone_hit_me"), 2.5)
			elif e.get("by") == my_id:
				main.hud.show_msg(I18n.t("ev_stone_hit_by_me"), 2.5)
			elif role == "human":
				main.hud.show_msg(I18n.t("ev_stone_hit"), 2.5)
			var ga: Avatar = avatars.get(e["gid"])
			if ga:
				ga.hit_t = 0.0
		"signal":
			if e["by"] != my_id:
				main.hud.show_msg(I18n.t("ev_signal") % who.call(e["by"]), 3.0)
			# 어느 굴에서 신호가 왔는지 굴 입구 위에 종 표시(웹판과 같다)
			var cv: Dictionary = sem["caves"][clampi(int(e.get("cave", 0)), 0, sem["caves"].size() - 1)]
			_marker(float(cv["exit"]["x"]), float(cv["exit"]["y"]) - 1.5, "🔔", Color("#e9e2d0"), C.SIGNAL_SHOW_S, 2.4)
		"reveal":
			main.hud.show_msg(I18n.t("ev_reveal"), 3.0)
		"sound":
			if e.has("x"):
				main.sfx.play_at(str(e["name"]), Vector3(e["x"], 1.0, e["y"]), float(e.get("gain", 1.0)))
			else:
				main.sfx.play_at(str(e["name"]), Vector3.ZERO, float(e.get("gain", 1.0)), true)
			if str(e["name"]) == "roar":
				main.hud.show_msg(I18n.t("ev_roar"), 3.0)
		"actionDone", "actionFail":
			if hold_kind == str(e.get("what", "")):
				hold_kind = ""
		"abilityFail":
			main.hud.show_msg(I18n.t("fail_" + str(e.get("why", ""))), 2.0)
		"stoneFail":
			main.hud.show_msg(I18n.t("fail_stone_none" if str(e.get("why", "")) == "none" else "fail_cooldown"), 2.0)
		"abilityUsed":
			main.hud.show_msg(I18n.t("ab_" + str(e["what"])), 2.0)
		"searchEmpty":
			main.hud.show_msg(I18n.t("ev_empty"), 2.0)
		"clue":
			main.hud.show_msg(I18n.t("ev_clue"), 5.0)

func _end(m: Dictionary) -> void:
	ended = true
	_set_spect("")
	main.player.frozen = true
	# 제목(누가 이겼나)은 서버가 정한 winner 그대로 모두에게 같게 보인다(웹판과 같다).
	# 예전에는 '내 편이 이겼나'를 '사람이 이겼나' 자리에 넣어서, 창귀가 이기면 창귀 화면에 "사람 승리"가 떴다.
	var winner := str(m["winner"])
	var reason := str(m["reason"])
	var my_win := winner == role
	var st: Dictionary = m.get("stats", {})
	var ek := "ending_%s_%s" % [winner, reason]
	if I18n.t(ek) == ek:
		ek = "ending_" + winner
	var txt := I18n.t("my_team_won" if my_win else "my_team_lost") + "\n\n" + I18n.t("reason_" + reason) + "\n" + I18n.t(ek)
	txt += "\n\n" + I18n.t("stats") % [int(st.get("placed", 0)), int(st.get("catches", 0)), int(st.get("rescues", 0)), int(st.get("survivors", 0)), int(st.get("humans", 0))]
	main.net_end(winner == "human", my_win, txt, room.get("host", "") == my_id)

# ------------------------------------------------------------------ 매 프레임

func process(dt: float) -> void:
	if not in_match or last_snap.is_empty():
		return
	var s := last_snap
	var me: Dictionary = s.get("me", {})
	var intro: float = float(s.get("intro", 0))
	var wake: float = float(s.get("wake", 0))
	var p: Player = main.player
	clock += dt
	_update_lunge(dt)
	# 기다리는 시간
	if intro > 0.0:
		p.frozen = true
		var rd = s.get("ready", [0, 0])
		main.hud.countdown_lbl.text = I18n.t("waiting") % [int(ceil(intro)), int(rd[0]), int(rd[1])]
	elif role == "ghost" and wake > 0.0:
		p.frozen = false
		p.move_locked = true
		main.hud.countdown_lbl.text = I18n.t("ghost_sleep") % int(ceil(wake))
	else:
		p.frozen = ended or caught_t >= 0.0 and caught_t < 2.5
		p.move_locked = false
		main.hud.countdown_lbl.text = I18n.t("ghost_wakes", int(ceil(wake))) if wake > 0.0 else ""
	# 돌에 맞은 창귀는 느려진다
	p.speed_mul = 1.0
	if role == "ghost" and me.has("slow"):
		p.speed_mul = 0.0 if float(me.get("stun", 0)) > 0.0 else C.STONE_SLOW_MUL
	if role == "human" and me.has("st") and float(me["st"]) < p.stamina - 0.25:
		p.stamina = float(me["st"])
	p.jail_clamp = _clamp_jail if jailed else Callable()
	p.step(dt)
	_update_markers(dt)
	_update_spect()
	if caught_t >= 0.0:
		caught_t += dt
		main.hud.fade.color.a = clampf(1.0 - absf(caught_t - 1.5) / 1.5, 0.0, 1.0)
		if caught_t > 3.0:
			caught_t = -1.0
			main.hud.fade.color.a = 0.0
	# 위치 보내기(20Hz)
	send_t -= dt
	if send_t <= 0.0:
		send_t = 1.0 / SEND_HZ
		net.send({"t": "pos", "x": snappedf(p.pos2.x, 0.001), "y": snappedf(p.pos2.y, 0.001),
			"yaw": snappedf(wrapf(p.yaw, -PI, PI), 0.001), "pitch": snappedf(p.pitch, 0.001),
			"run": p.running, "cr": 1 if p.crouching else 0, "hidden": p.is_hidden(), "tp": tp, "z": snappedf(p.h, 0.01)})
	_interact(me)
	_hud(s, me)
	# 창귀는 가까울 때만 보인다(사람 시점)
	for a in avatars.values():
		if a.role == "ghost" and role == "human" and a.visible:
			var d := Vector2(a.position.x, a.position.z).distance_to(p.pos2)
			a.visible = d < 26.0
			if a.cloth_mat:
				a.cloth_mat.set_shader_parameter("alpha_mul", 1.0 if a.unmask_t < 2.0 else clampf(1.4 - d / 26.0, 0.3, 1.0))
	# 가까운 창귀 위험 표시와 심장 소리
	if role == "human" and (jailed or caught_t >= 0.0 or ended):
		# 잡혀서 호랑이 굴에 갇힌 동안은 심장 소리와 붉은 화면을 끈다(웹판과 같다).
		# 예전에는 굴 근처를 지키는 창귀 때문에 갇혀 있는 내내, 그리고 구출된 직후에도 심장 소리가 크게 났다.
		main.hud.set_danger(0.0)
		main.sfx.set_danger(0.0)
	elif role == "human":
		var dmin := 99.0
		for a in avatars.values():
			if a.role == "ghost" and a.has_pos:
				dmin = minf(dmin, Vector2(a.position.x, a.position.z).distance_to(p.pos2))
		var danger := clampf(1.0 - (dmin - 3.0) / 17.0, 0.0, 1.0) if wake <= 0.0 else 0.0
		var cur: float = main.hud.vignette.material.get_shader_parameter("danger")
		var v := lerpf(cur, danger, 0.05)
		main.hud.set_danger(v)
		main.sfx.set_danger(v)

func _clamp_jail(p2: Vector2) -> Vector2:
	var best: Dictionary = sem["caves"][0]
	for c in sem["caves"]:
		if p2.distance_to(Vector2(c["x"], c["y"])) < p2.distance_to(Vector2(best["x"], best["y"])):
			best = c
	var cc := Vector2(best["x"], best["y"])
	var d := p2 - cc
	var mx: float = best["jail"] - C.PLAYER_RADIUS
	if d.length() > mx:
		return cc + d.normalized() * mx
	return p2

## 지금 E로 할 수 있는 일: [종류, id, 길게?]
func _candidate() -> Array:
	var p: Player = main.player
	var pos := p.pos2
	var snap := last_snap
	if p.is_hidden():
		return ["unhide", -1, false]
	if role == "ghost":
		var best := -1
		var bd := C.SEARCH_RADIUS
		for h in sem["hiding_spots"]:
			var d := pos.distance_to(Vector2(h["x"], h["y"]))
			if d < bd:
				bd = d
				best = int(h["id"])
		if best >= 0:
			return ["search", best, true]
		return []
	if jailed:
		return []
	var shrine := Vector2(sem["shrine"]["x"], sem["shrine"]["y"])
	var carrying := false
	for tl in tool_state:
		if int(tl["s"]) == 1 and tl["by"] == my_id:
			carrying = true
	if carrying and pos.distance_to(shrine) <= C.PLACE_RADIUS:
		return ["place", -1, true]
	if float(snap.get("ritual", -1)) >= 0.0 and pos.distance_to(shrine) <= C.RITUAL_RADIUS:
		return ["ritual", -1, true]
	var sab: Dictionary = snap.get("sab", {})
	if sab.has("gj"):
		for i in C.GEUMJUL.size():
			if pos.distance_to(C.GEUMJUL[i]) <= C.GEUMJUL_RADIUS:
				return ["geumjul", i, true]
	var best: Array = []
	var bd := C.PICKUP_RADIUS
	for i in tool_state.size():
		var tl: Dictionary = tool_state[i]
		var d := pos.distance_to(Vector2(tl["x"], tl["y"]))
		if int(tl["s"]) == 0 and d <= bd:
			bd = d
			best = ["pickup", i, true]
	# 도깨비불(가짜 도구)도 진짜처럼 '줍기'로 보인다
	for w in sab.get("wisp", []):
		var d := pos.distance_to(Vector2(w[0], w[1]))
		if d <= bd:
			bd = d
			best = ["pickup", 100 + int(w[3]), true]
	if not best.is_empty():
		return best
	# 돌무더기: 돌이 다 차 있지 않고 무더기에 돌이 있을 때
	var pk: int = main.piles.nearest(pos)
	if pk >= 0 and int(snap.get("me", {}).get("stones", C.STONE_USES)) < C.STONE_USES and main.piles.left[pk] <= 0.0:
		return ["stones", pk, true]
	for c in sem["caves"]:
		if pos.distance_to(Vector2(c["rescue"]["x"], c["rescue"]["y"])) <= c["rescue"]["r"]:
			for e in snap["players"]:
				if e.has("j") and e.has("x") and Vector2(e["x"], e["y"]).distance_to(Vector2(c["x"], c["y"])) < 5.0:
					return ["rescue", -1, true]
	for h in sem["hiding_spots"]:
		if pos.distance_to(Vector2(h["x"], h["y"])) <= C.HIDE_RADIUS:
			return ["hide", int(h["id"]), false]
	var cb := Vector2(sem["clue_board"]["x"], sem["clue_board"]["y"])
	if pos.distance_to(cb) <= 2.0:
		return ["clue", -1, false]
	return []

func _interact(me: Dictionary) -> void:
	var p: Player = main.player
	if p.frozen and caught_t < 0.0 and not ended and float(last_snap.get("intro", 0)) > 0.0:
		return
	var c := _candidate()
	var prompt := ""
	if not c.is_empty():
		prompt = I18n.t("do_" + c[0])
		if c[0] == "pickup":
			var key: String = main.sab_fx.wisp_key(c[1] - 100) if c[1] >= 100 else sem["tools"][c[1]]["key"]
			prompt = I18n.t("pickup", I18n.tool_name(key))
	if c.is_empty() and role == "human" and not jailed and not p.is_hidden() and int(me.get("stones", C.STONE_USES)) < C.STONE_USES:
		var pk: int = main.piles.nearest(p.pos2)
		if pk >= 0 and main.piles.left[pk] > 0.0:
			prompt = I18n.t("pile_empty") % int(ceil(main.piles.left[pk]))
	if role == "human" and jailed:
		prompt = I18n.t("jailed_help")
		var sa: Avatar = avatars.get(spect_id)
		if sa:
			prompt = (I18n.t("spectating_ghost") if sa.role == "ghost" else I18n.t("spectating")) % sa.pname
	main.hud.prompt_lbl.text = prompt
	var pressed := Input.is_action_pressed("interact")
	var edge := pressed and not _e_was
	_e_was = pressed
	if edge and not c.is_empty():
		if c[2]:
			hold_kind = c[0]
			hold_id = c[1]
			var msg := {"t": "interact", "kind": c[0], "phase": "start"}
			if c[1] >= 0:
				msg["id"] = c[1]
			net.send(msg)
		else:
			var msg2 := {"t": "interact", "kind": c[0], "phase": "start"}
			if c[1] >= 0:
				msg2["id"] = c[1]
			net.send(msg2)
	if hold_kind != "":
		var still: bool = not c.is_empty() and c[0] == hold_kind and c[1] == hold_id
		if not pressed or not still:
			net.send({"t": "interact", "kind": hold_kind, "phase": "stop"})
			hold_kind = ""
	# 진행 막대: 서버가 알려 준 값
	if me.has("act"):
		main.hud.progress.visible = true
		main.hud.progress.value = float(me["act"]["p"])
		main.player.act_t = 0.12
	else:
		main.hud.progress.visible = false
	# 그 밖의 키
	if Input.is_action_just_pressed("signal") and role == "human" and jailed:
		net.send({"t": "interact", "kind": "signal", "phase": "start"})
	# 돌: T를 누르는 동안 궤도가 보이고, 떼면 던진다
	var can_throw := role == "human" and not jailed and not p.is_hidden() and int(me.get("stones", 0)) > 0
	var eye: float = (C.EYE_HEIGHT_CROUCH if p.crouching else C.EYE_HEIGHT) + p.h
	if Input.is_action_pressed("throw") and can_throw:
		aiming = true
		p.aim_t = 0.12
		main.sab_fx.show_aim(StoneArc.launch(p.pos2.x, p.pos2.y, eye, p.yaw, p.pitch))
	elif aiming:
		aiming = false
		main.sab_fx.hide_aim()
		if can_throw and float(me.get("stoneCd", 0)) <= 0.0:
			var yw := wrapf(p.yaw, -PI, PI)
			net.send({"t": "throw", "x": snappedf(p.pos2.x, 0.001), "y": snappedf(p.pos2.y, 0.001), "yaw": yw, "pitch": p.pitch, "eye": eye})
			p.throw_now()
			main.sab_fx.throw_stone(StoneArc.launch(snappedf(p.pos2.x, 0.001), snappedf(p.pos2.y, 0.001), eye, yw, p.pitch))
		elif can_throw:
			main.hud.show_msg(I18n.t("fail_cooldown"), 1.5)
		# 조준 중에 잡히거나 숨었으면 아무 말 없이 취소(예전에는 '아직 쓸 수 없다'가 떴다)
	elif Input.is_action_just_pressed("throw") and role == "human" and int(me.get("stones", 0)) <= 0:
		main.hud.show_msg(I18n.t("fail_stone_none"), 1.5)
	# 1~5: 동료에게 핑(웹판과 같다. 예전 Godot판은 보내지도 받지도 못했다)
	for i in 5:
		var down: bool = Input.is_physical_key_pressed(PING_KEYS[i]) and not main.hud.pause_ui.visible
		if down and not _ping_was[i] and role == "human" and not jailed and not p.is_hidden():
			var at := _aim_point(30.0)
			net.send({"t": "ping", "kind": PING_KINDS[i], "x": snappedf(at.x, 0.01), "y": snappedf(at.y, 0.01)})
		_ping_was[i] = down
	# Tab: 갇힌 동안 동료(→창귀→내) 시점
	var tab: bool = Input.is_physical_key_pressed(KEY_TAB)
	if tab and not _tab_was and role == "human" and jailed and not ended:
		_cycle_spect()
	_tab_was = tab
	if role == "ghost":
		if Input.is_action_just_pressed("ability"):
			var f := p.forward2()
			var tgt := p.pos2 + f * 15.0
			net.send({"t": "ability", "kind": ability, "x": tgt.x, "y": tgt.y})
		if Input.is_action_just_pressed("sab_geumjul"):
			net.send({"t": "ability", "kind": "sabGeumjul"})
		if Input.is_action_just_pressed("sab_fog"):
			net.send({"t": "ability", "kind": "sabFog"})
		if Input.is_action_just_pressed("sab_wisp"):
			net.send({"t": "ability", "kind": "sabWisp"})

## 창귀 낚아채기: 서버가 판정한다. 화면은 바로 팔 뻗는 느낌(시야가 앞으로 쏠림)과 손톱 자국, 소리를 낸다
func grab() -> void:
	if role != "ghost" or ended or not in_match or last_snap.is_empty():
		return
	if float(last_snap.get("wake", 0)) > 0.0 or float(last_snap.get("intro", 0)) > 0.0:
		return
	if clock < grab_ready or main.player.speed_mul <= 0.0:
		return
	grab_ready = clock + C.GRAB_CD_S
	lunge_t = 0.0
	if main.player.body:
		main.player.body.lunge_t = 0.0
	net.send({"t": "grab", "yaw": snappedf(wrapf(main.player.yaw, -PI, PI), 0.001)})
	main.sfx.play_at("grab", Vector3.ZERO, 0.8, true)

func _update_lunge(dt: float) -> void:
	lunge_t += dt
	var cam: Camera3D = main.player.cam
	if lunge_t < 0.45:
		var k := lunge_t / 0.135 if lunge_t < 0.135 else 1.0 - (lunge_t - 0.135) / 0.315
		cam.fov = 72.0 - 8.0 * k
		main.player.lunge_k = k
	elif lunge_t < 0.6:
		main.player.lunge_k = 0.0
		cam.fov = 72.0
	# 손톱 자국: 0.22초 동안 그어지고 0.55초에 사라진다
	claw.visible = lunge_t < 0.55
	if claw.visible:
		var vs := claw.get_viewport_rect().size
		var g := clampf(lunge_t / 0.22, 0.0, 1.0)
		for r in claw.get_children():
			var i: int = r.get_meta("i")
			r.size = Vector2(4, vs.y * 0.42 * g)
			r.position = Vector2(vs.x * (0.44 + 0.05 * i), vs.y * (0.29 - (0.03 if i == 1 else 0.0)))
		claw.modulate.a = 1.0 if lunge_t < 0.33 else 1.0 - (lunge_t - 0.33) / 0.22

func _hud(s: Dictionary, me: Dictionary) -> void:
	var rem: float = float(s.get("rem", 0))
	var txt := I18n.t("time_left", [int(rem) / 60, int(rem) % 60])
	if float(s.get("ritual", -1)) >= 0.0:
		txt += "   " + I18n.t("ritual_need") % [int(s.get("need", 1)), int(float(s["ritual"]) * 100)]
	var sb2: Dictionary = s.get("sab", {})
	if sb2.has("gj"):
		var g: Array = sb2["gj"]
		txt += "\n" + I18n.t("gj_status") % [int(ceil(float(g[0]))), "●" if int(g[2]) == 1 else "○", "●" if int(g[3]) == 1 else "○"]
	if sb2.has("fog"):
		txt += "\n" + I18n.t("fog_status") % int(ceil(float(sb2["fog"])))
	main.hud.time_lbl.text = txt
	var p: Player = main.player
	if role == "human":
		main.hud.stamina.value = p.stamina
		main.hud.stamina.modulate.a = 0.0 if p.stamina >= 0.999 else 1.0
		main.hud.extra_lbl.text = I18n.t("stones_left") % int(me.get("stones", 0))
	else:
		main.hud.stamina.modulate.a = 0.0
		var t := ""
		if me.has("ab"):
			var ab: Dictionary = me["ab"]
			var cd := float(ab["cd"])
			t += "Q " + I18n.t("ab_" + str(ab["k"])) + ("  %ds" % int(ceil(cd)) if cd > 0 else "  ●")
			if int(ab["u"]) >= 0:
				t += " (%d)" % int(ab["u"])
		if me.has("sab"):
			var sb: Dictionary = me["sab"]
			var scd := float(sb["cd"])
			t += "     F " + I18n.t("sab_geumjul") + " (%d)" % int(sb.get("geumjul", 0)) + "   G " + I18n.t("sab_fog") + " (%d)" % int(sb.get("fog", 0)) + "   V " + I18n.t("sab_wisp") + " (%d)" % int(sb.get("wisp", 0))
			if scd > 0:
				t += "  %ds" % int(ceil(scd))
		var gcd := maxf(0.0, grab_ready - clock)
		t = I18n.t("grab_hud") + ("  %.1fs" % gcd if gcd > 0.05 else "  ●") + "     " + t
		if dg_left > 0.0:
			t += "     " + I18n.t("disguise_left") % int(ceil(dg_left))
		t += "     " + I18n.t("humans_left") % int(me.get("left", 0))
		main.hud.extra_lbl.text = t

# ------------------------------------------------------------------ 표시, 핑, 관전

func _tool_label(i) -> String:
	var k := int(i)
	if k < 0 or k >= sem["tools"].size():
		return "?"
	return I18n.tool_name(sem["tools"][k]["key"])

func _marker(x: float, y: float, text: String, col: Color, dur: float, h: float) -> void:
	var mk := Label3D.new()
	mk.text = text
	mk.modulate = col
	mk.font_size = 48
	mk.pixel_size = 0.008
	mk.outline_size = 8
	mk.no_depth_test = true
	mk.fixed_size = false
	mk.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	mk.position = Vector3(x, h + 0.8, y)
	main.add_child(mk)
	markers.append([mk, dur])

func _update_markers(dt: float) -> void:
	for i in range(markers.size() - 1, -1, -1):
		var mk: Array = markers[i]
		mk[1] -= dt
		if is_instance_valid(mk[0]):
			mk[0].modulate.a = clampf(mk[1], 0.0, 1.0)
		if mk[1] <= 0.0:
			if is_instance_valid(mk[0]):
				mk[0].queue_free()
			markers.remove_at(i)

## 시선이 닿는 땅 위의 점(최대 거리). 땅을 안 보면 앞으로 15m
func _aim_point(max_d: float) -> Vector2:
	var p: Player = main.player
	var cam: Camera3D = p.cam
	# 3인칭이어도 머리에서 보는 방향으로 잰다
	var o := p.head_pos()
	var dir := Vector3(-sin(p.yaw) * cos(p.pitch), sin(p.pitch), -cos(p.yaw) * cos(p.pitch))
	if dir.y < -0.02:
		var k := -o.y / dir.y
		var hit := Vector2(o.x + dir.x * k, o.z + dir.z * k)
		if hit.distance_to(p.pos2) <= max_d:
			return hit
	return p.pos2 + p.forward2() * minf(max_d, 15.0)

func _spect_list() -> Array:
	var humans: Array = []
	var ghosts: Array = []
	for a in avatars.values():
		if not a.has_pos or a.away:
			continue
		if a.role == "ghost":
			ghosts.append(a.id)
		elif not a.jailed and not a.hidden_now:
			humans.append(a.id)
	return humans + ghosts

func _cycle_spect() -> void:
	var lst := _spect_list()
	if lst.is_empty():
		_set_spect("")
		return
	var i := lst.find(spect_id)
	_set_spect("" if i == lst.size() - 1 else lst[i + 1])

func _set_spect(id: String) -> void:
	if spect_id != "" and avatars.has(spect_id):
		avatars[spect_id].spectated = false
	spect_id = id
	if id != "" and avatars.has(id):
		avatars[id].spectated = true
		avatars[id].visible = false
	if spect_cam:
		if id != "":
			spect_cam.current = true
		elif spect_cam.current and main.player and main.player.cam:
			main.player.cam.current = true

func _update_spect() -> void:
	if spect_id == "":
		return
	var a: Avatar = avatars.get(spect_id)
	# 보던 사람이 숨거나 잡히거나 나가면, 또는 내가 풀려나면 내 시점으로
	if a == null or not jailed or ended or a.away or (a.role == "human" and (a.jailed or a.hidden_now)) or not a.has_pos:
		_set_spect("")
		return
	var eye := 2.05 if a.role == "ghost" else C.EYE_HEIGHT
	spect_cam.global_position = a.position + Vector3(0, eye, 0)
	spect_cam.rotation = Vector3(a.pitch, a.rotation.y, 0)

# ------------------------------------------------------------------ 창귀 시야

func _apply_role_env() -> void:
	var env: Environment = main.env
	env_saved = {"amb": env.ambient_light_energy, "sat": env.adjustment_saturation, "col": env.ambient_light_color, "exp": env.tonemap_exposure}
	if role == "ghost":
		# 창귀는 등불이 없어도 길을 찾을 수 있게 더 밝고 푸르게 본다
		env.ambient_light_energy *= 1.6
		env.adjustment_saturation = 0.45
		env.tonemap_exposure *= 1.15
		main.player.lantern.visible = false

func _restore_env() -> void:
	if env_saved.is_empty():
		return
	var env: Environment = main.env
	env.ambient_light_energy = env_saved["amb"]
	env.adjustment_saturation = env_saved["sat"]
	env.ambient_light_color = env_saved["col"]
	env.tonemap_exposure = env_saved["exp"]
	env_saved = {}
