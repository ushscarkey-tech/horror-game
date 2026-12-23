class_name LobbyUI
extends Control
## 같이 하기 화면: 서버 주소, 이름, 방 만들기/코드로 들어가기, 로비(참가자, 방장 설정, 시작)

signal create_pressed(url: String, name: String)
signal join_pressed(url: String, name: String, code: String)
signal back_pressed
signal start_pressed
signal leave_pressed
signal settings_changed(s: Dictionary)

const DEFAULT_URL := "wss://geumeumgol.onrender.com/ws"
const PAPER := Color("#e9dfc8")

var connect_box: VBoxContainer
var lobby_box: VBoxContainer
var url_edit: LineEdit
var name_edit: LineEdit
var code_edit: LineEdit
var status_lbl: Label
var code_lbl: Label
var players_lbl: Label
var start_btn: Button
var dur_opt: OptionButton
var ghost_opt: OptionButton
var delay_opt: OptionButton
var bots_chk: CheckBox
var pick_opt: OptionButton
var map_opt: OptionButton
var view_opt: OptionButton
## 가시거리(m): 서버 VIEW_CHOICES와 같다. 안개 짙기만 바뀐다
const VIEW_CHOICES := [30, 45, 60, 100, 200]
var max_opt: OptionButton
const MAP_CHOICES := ["auto", 120, 170, 240, 290]
const MAX_CHOICES := [4, 6, 8, 10, 13, 16, 20, 24, 30]
var _n_players := 1
var pick_box: HFlowContainer
var pick_hint: Label
var ghost_ids: Array = []   # 방장이 고른 창귀(서버가 알려 준 값)
var host_box: Control
var font: Font
var _btn_factory: Callable
var _suppress := false

func build(f: Font, btn_factory: Callable) -> void:
	font = f
	_btn_factory = btn_factory
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.color = Color(0, 0, 0, 0.55)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	# 접속
	connect_box = VBoxContainer.new()
	connect_box.set_anchors_preset(Control.PRESET_CENTER)
	connect_box.position = Vector2(-260, -250)
	connect_box.custom_minimum_size = Vector2(520, 0)
	connect_box.add_theme_constant_override("separation", 10)
	add_child(connect_box)
	connect_box.add_child(_lbl("t_server", 18))
	url_edit = _edit(DEFAULT_URL)
	connect_box.add_child(url_edit)
	connect_box.add_child(_lbl("t_name", 18))
	name_edit = _edit("")
	name_edit.max_length = 12
	connect_box.add_child(name_edit)
	connect_box.add_child(_btn("create", func(): create_pressed.emit(_url(), name_edit.text.strip_edges())))
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	code_edit = _edit("")
	code_edit.placeholder_text = "ABCD"
	code_edit.max_length = 4
	code_edit.custom_minimum_size = Vector2(180, 54)
	code_edit.add_theme_font_size_override("font_size", 28)
	h.add_child(code_edit)
	h.add_child(_btn("join", func(): join_pressed.emit(_url(), name_edit.text.strip_edges(), code_edit.text.strip_edges().to_upper())))
	connect_box.add_child(h)
	connect_box.add_child(_btn("back", func(): back_pressed.emit()))
	var tip := _lbl("t_lan_tip", 14)
	tip.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tip.custom_minimum_size = Vector2(520, 0)
	tip.modulate.a = 0.75
	connect_box.add_child(tip)
	# 로비
	lobby_box = VBoxContainer.new()
	lobby_box.set_anchors_preset(Control.PRESET_CENTER)
	lobby_box.position = Vector2(-300, -300)
	lobby_box.custom_minimum_size = Vector2(600, 0)
	lobby_box.add_theme_constant_override("separation", 10)
	add_child(lobby_box)
	code_lbl = Label.new()
	code_lbl.add_theme_font_size_override("font_size", 64)
	code_lbl.add_theme_font_override("font", font)
	code_lbl.add_theme_color_override("font_color", PAPER)
	code_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lobby_box.add_child(code_lbl)
	players_lbl = Label.new()
	players_lbl.add_theme_font_size_override("font_size", 20)
	players_lbl.add_theme_color_override("font_color", PAPER)
	players_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	players_lbl.custom_minimum_size = Vector2(600, 120)
	lobby_box.add_child(players_lbl)
	host_box = GridContainer.new()
	(host_box as GridContainer).columns = 2
	host_box.add_theme_constant_override("h_separation", 12)
	host_box.add_theme_constant_override("v_separation", 8)
	lobby_box.add_child(host_box)
	host_box.add_child(_lbl("t_duration", 18))
	dur_opt = _opt(["5", "10", "20"])
	host_box.add_child(dur_opt)
	host_box.add_child(_lbl("t_pick", 18))
	pick_opt = _opt([I18n.t("pick_random"), I18n.t("pick_host")])
	host_box.add_child(pick_opt)
	host_box.add_child(_lbl("t_ghosts", 18))
	ghost_opt = _opt(["auto", "1", "2", "3", "4", "5", "6", "7"])
	host_box.add_child(ghost_opt)
	host_box.add_child(_lbl("t_map", 18))
	map_opt = _opt(_map_items())
	host_box.add_child(map_opt)
	host_box.add_child(_lbl("t_view", 18))
	view_opt = _opt(_view_items())
	host_box.add_child(view_opt)
	host_box.add_child(_lbl("t_max", 18))
	var mx: Array = []
	for n in MAX_CHOICES:
		mx.append(str(n))
	max_opt = _opt(mx)
	host_box.add_child(max_opt)
	host_box.add_child(_lbl("t_delay", 18))
	delay_opt = _opt(["10", "30", "60"])
	host_box.add_child(delay_opt)
	host_box.add_child(_lbl("t_bots", 18))
	bots_chk = CheckBox.new()
	bots_chk.toggled.connect(func(_v): _emit_settings())
	host_box.add_child(bots_chk)
	# 방장이 고르기: 이름 버튼을 눌러 창귀로 표시/해제
	pick_hint = Label.new()
	pick_hint.add_theme_font_size_override("font_size", 16)
	pick_hint.add_theme_color_override("font_color", Color("#e0a080"))
	lobby_box.add_child(pick_hint)
	pick_box = HFlowContainer.new()
	pick_box.add_theme_constant_override("h_separation", 8)
	pick_box.add_theme_constant_override("v_separation", 6)
	lobby_box.add_child(pick_box)
	start_btn = _btn("start", func(): start_pressed.emit())
	lobby_box.add_child(start_btn)
	lobby_box.add_child(_btn("leave", func(): leave_pressed.emit()))
	status_lbl = Label.new()
	status_lbl.add_theme_font_size_override("font_size", 18)
	status_lbl.add_theme_color_override("font_color", Color("#e0a080"))
	status_lbl.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	status_lbl.position = Vector2(-400, -90)
	status_lbl.size = Vector2(800, 40)
	status_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(status_lbl)
	show_connect()

func _url() -> String:
	var u := url_edit.text.strip_edges()
	if u == "":
		u = DEFAULT_URL
	# "192.168.0.5" 나 "192.168.0.5:3000" 처럼만 적어도 된다
	if not u.begins_with("ws://") and not u.begins_with("wss://"):
		if u.begins_with("http://"):
			u = "ws://" + u.substr(7)
		elif u.begins_with("https://"):
			u = "wss://" + u.substr(8)
		else:
			if not ":" in u:
				u += ":3000"
			u = "ws://" + u
	if not u.ends_with("/ws"):
		u = u.trim_suffix("/") + "/ws"
	return u

func _lbl(key: String, size: int) -> Label:
	var l := Label.new()
	l.set_meta("key", key)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", PAPER)
	return l

func _edit(txt: String) -> LineEdit:
	var e := LineEdit.new()
	e.text = txt
	e.custom_minimum_size = Vector2(0, 44)
	e.add_theme_font_size_override("font_size", 20)
	return e

func _opt(items: Array) -> OptionButton:
	var o := OptionButton.new()
	for it in items:
		o.add_item(it)
	o.custom_minimum_size = Vector2(160, 40)
	o.item_selected.connect(func(_i): _emit_settings())
	return o

func _btn(key: String, cb: Callable) -> Button:
	var b: Button = _btn_factory.call("lobby_" + key, cb)
	b.set_meta("key", key)
	return b

func refresh_text() -> void:
	for n in find_children("*", "", true, false):
		if n.has_meta("key"):
			var k: String = n.get_meta("key")
			n.text = I18n.t(k if k.begins_with("t_") else "lb_" + k)
	if pick_opt:
		pick_opt.set_item_text(0, I18n.t("pick_random"))
		pick_opt.set_item_text(1, I18n.t("pick_host"))
	if map_opt:
		var it := _map_items()
		for i in it.size():
			map_opt.set_item_text(i, it[i])
	if view_opt:
		var vi := _view_items()
		for i in vi.size():
			view_opt.set_item_text(i, vi[i])

func show_connect() -> void:
	connect_box.visible = true
	lobby_box.visible = false
	status_lbl.text = ""

func show_lobby() -> void:
	connect_box.visible = false
	lobby_box.visible = true

func set_status(s: String) -> void:
	status_lbl.text = s

func update_room(m: Dictionary, my_id: String) -> void:
	code_lbl.text = I18n.t("lb_code") % m["code"]
	var lines := []
	for p in m["players"]:
		var s: String = p["name"]
		if p["id"] == m["host"]:
			s += " ★"
		if p["id"] == my_id:
			s += " (" + I18n.t("lb_me") + ")"
		if not p["connected"]:
			s += " …"
		lines.append(s)
	players_lbl.text = I18n.t("lb_players") % [lines.size(), m["settings"]["maxPlayers"]] + "\n" + "   ".join(lines)
	var is_host: bool = m["host"] == my_id
	host_box.visible = true
	for c in host_box.get_children():
		if c is OptionButton or c is CheckBox:
			c.disabled = not is_host
	start_btn.visible = is_host
	var st: Dictionary = m["settings"]
	# 창귀 정하기
	ghost_ids = (st.get("ghostIds", []) as Array).duplicate()
	var pick_mode: bool = str(st.get("ghostPick", "random")) == "host" and not bool(st["bots"])
	for c in pick_box.get_children():
		c.queue_free()
	pick_box.visible = pick_mode
	pick_hint.visible = pick_mode
	pick_hint.text = I18n.t("pick_hint")
	if pick_mode:
		for p in m["players"]:
			var b := Button.new()
			var pid: String = p["id"]
			var on: bool = ghost_ids.has(pid)
			b.text = ("👹 " if on else "") + str(p["name"])
			b.toggle_mode = true
			b.button_pressed = on
			b.disabled = not is_host
			b.custom_minimum_size = Vector2(110, 36)
			b.add_theme_font_size_override("font_size", 18)
			if on:
				b.add_theme_color_override("font_color", Color("#ff7a5a"))
				b.add_theme_color_override("font_pressed_color", Color("#ff7a5a"))
			b.pressed.connect(func():
				if ghost_ids.has(pid):
					ghost_ids.erase(pid)
				elif ghost_ids.size() < mini(7, m["players"].size() - 1):
					ghost_ids.append(pid)
				_emit_settings())
			pick_box.add_child(b)
	_suppress = true
	dur_opt.select([300, 600, 1200].find(int(st["duration"])))
	ghost_opt.select(0 if str(st["ghosts"]) == "auto" else int(st["ghosts"]))
	pick_opt.select(1 if str(st.get("ghostPick", "random")) == "host" else 0)
	ghost_opt.disabled = not is_host or pick_mode
	delay_opt.select(maxi(0, [10, 30, 60].find(int(st["ghostDelay"]))))
	_n_players = m["players"].size()
	var ms = st.get("mapSize", "auto")
	map_opt.select(maxi(0, MAP_CHOICES.find("auto" if str(ms) == "auto" else int(ms))))
	map_opt.set_item_text(0, _map_items()[0])
	max_opt.select(maxi(0, MAX_CHOICES.find(int(st.get("maxPlayers", 13)))))
	map_opt.disabled = not is_host
	max_opt.disabled = not is_host
	view_opt.select(maxi(0, VIEW_CHOICES.find(int(st.get("view", 60)))))
	bots_chk.button_pressed = bool(st["bots"])
	_suppress = false

func _emit_settings() -> void:
	if _suppress:
		return
	var g = "auto" if ghost_opt.selected <= 0 else ghost_opt.selected
	settings_changed.emit({
		"duration": [300, 600, 1200][maxi(0, dur_opt.selected)],
		"ghosts": g,
		"ghostDelay": [10, 30, 60][maxi(0, delay_opt.selected)],
		"bots": bots_chk.button_pressed,
		"ghostPick": "host" if pick_opt.selected == 1 else "random",
		"ghostIds": ghost_ids,
		"mapSize": MAP_CHOICES[maxi(0, map_opt.selected)],
		"view": VIEW_CHOICES[maxi(0, view_opt.selected)],
		"maxPlayers": MAX_CHOICES[maxi(0, max_opt.selected)],
	})

## 맵 크기 고르기 항목. 자동은 지금 인원에 맞는 크기를 같이 보여 준다(서버 autoMapSize와 같은 계산)
func _map_items() -> Array:
	var out: Array = [I18n.t("map_auto") % auto_map_size(_n_players)]
	for L in [120, 170, 240, 290]:
		out.append(I18n.t("map_%d" % L))
	return out

func _view_items() -> Array:
	var out := []
	for v in VIEW_CHOICES:
		out.append(I18n.t("view_%d" % v))
	return out

static func auto_map_size(n: int) -> int:
	var want := sqrt(maxi(1, n) * 2880.0)
	var best := 120
	for L in [120, 170, 240, 290]:
		if absf(L - want) < absf(best - want):
			best = L
	return best
