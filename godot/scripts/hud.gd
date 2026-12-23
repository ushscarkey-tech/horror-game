class_name Hud
extends CanvasLayer
## 화면 글자, 진행 막대, 기력, 시계, 지도, 처음 화면, 결말 화면.

signal solo_pressed
signal again_pressed
signal menu_pressed
signal quality_changed(q: int)
signal lang_changed
signal practice_map_changed(size: int)
signal practice_view_changed(view: int)

var font_title: Font
var root: Control
var game_ui: Control
var role_lbl: Label
var time_lbl: Label
var tools_box: HBoxContainer
var tool_lbls := {}
var prompt_lbl: Label
var progress: ProgressBar
var stamina: ProgressBar
var msg_lbl: Label
var msg_t := 0.0
var countdown_lbl: Label
var extra_lbl: Label
var lobby: LobbyUI
signal multi_pressed
var vignette: ColorRect
var fade: ColorRect
var title_ui: Control
var end_ui: Control
var end_title: Label
var end_text: Label
var pause_ui: Control
var map_ui: Control
var map_draw: Control
var minimap: Control   # 오른쪽 위 작은 지도(내 주변). main.gd가 그린다
var crosshair: Control
var btns := {}
var setup_ui: SetupUI   # 언어·안내·소리 설정(처음 켤 때 자동으로 열림)
var quality := 1
var practice_map := 120
var practice_view := 60

const PAPER := Color("#e9dfc8")
const BLOOD := Color("#8c1c13")

func _ready() -> void:
	layer = 10
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	font_title = SystemFont.new()
	(font_title as SystemFont).font_names = PackedStringArray(["Batang", "Gungsuh", "Noto Serif CJK KR", "Yu Mincho", "MS Mincho", "serif"])
	_vignette()
	_game_ui()
	_map_ui()
	_title_ui()
	_end_ui()
	_pause_ui()
	lobby = LobbyUI.new()
	lobby.visible = false
	root.add_child(lobby)
	lobby.build(font_title, func(k, cb): return _btn(k, cb))
	setup_ui = SetupUI.new()
	root.add_child(setup_ui)
	setup_ui.build(font_title, func(k, cb): return _btn(k, cb), null)
	setup_ui.lang_changed.connect(func():
		refresh_text()
		lang_changed.emit())
	fade = ColorRect.new()
	fade.color = Color(0, 0, 0, 0)
	fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(fade)
	refresh_text()

func _lbl(size: int, color := PAPER, title := false) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.85))
	l.add_theme_constant_override("shadow_offset_x", 2)
	l.add_theme_constant_override("shadow_offset_y", 2)
	if title:
		l.add_theme_font_override("font", font_title)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

func _bar(fg: Color) -> ProgressBar:
	var b := ProgressBar.new()
	b.show_percentage = false
	b.max_value = 1.0
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0, 0, 0, 0.55)
	bg.border_color = Color(PAPER, 0.4)
	bg.set_border_width_all(1)
	var fs := StyleBoxFlat.new()
	fs.bg_color = fg
	b.add_theme_stylebox_override("background", bg)
	b.add_theme_stylebox_override("fill", fs)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b

func _btn(key: String, cb: Callable) -> Button:
	var b := Button.new()
	b.custom_minimum_size = Vector2(320, 54)
	b.add_theme_font_size_override("font_size", 24)
	b.add_theme_font_override("font", font_title)
	var n := StyleBoxFlat.new()
	n.bg_color = Color(0.05, 0.04, 0.04, 0.75)
	n.border_color = Color(PAPER, 0.35)
	n.set_border_width_all(1)
	n.set_content_margin_all(8)
	var hv := n.duplicate()
	hv.bg_color = Color(0.35, 0.06, 0.05, 0.85)
	hv.border_color = Color(PAPER, 0.8)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", hv)
	b.add_theme_stylebox_override("pressed", hv)
	b.add_theme_stylebox_override("focus", n)
	b.add_theme_color_override("font_color", PAPER)
	b.pressed.connect(cb)
	btns[key] = b
	return b

func _vignette() -> void:
	vignette = ColorRect.new()
	vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Shader.new()
	sh.code = """
shader_type canvas_item;
uniform float danger = 0.0;
uniform float base = 0.35;
void fragment() {
	vec2 uv = UV - 0.5;
	float d = length(uv * vec2(1.25, 1.0));
	float v = smoothstep(0.35, 0.85, d);
	vec3 col = mix(vec3(0.0), vec3(0.35, 0.02, 0.01), danger);
	float a = v * (base + danger * 0.55);
	// 필름 그레인
	float g = fract(sin(dot(UV * 800.0 + TIME, vec2(12.9898, 78.233))) * 43758.5453);
	COLOR = vec4(col + (g - 0.5) * 0.04, a + (g - 0.5) * 0.03);
}
"""
	var m := ShaderMaterial.new()
	m.shader = sh
	vignette.material = m
	root.add_child(vignette)

func set_danger(v: float) -> void:
	(vignette.material as ShaderMaterial).set_shader_parameter("danger", v)

func _game_ui() -> void:
	game_ui = Control.new()
	game_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	game_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(game_ui)
	role_lbl = _lbl(26, PAPER, true)
	role_lbl.position = Vector2(28, 22)
	game_ui.add_child(role_lbl)
	time_lbl = _lbl(24, PAPER, true)
	time_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP)
	time_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	time_lbl.position = Vector2(-200, 20)
	time_lbl.size = Vector2(400, 40)
	game_ui.add_child(time_lbl)
	tools_box = HBoxContainer.new()
	tools_box.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	tools_box.position = Vector2(-330, 22)
	tools_box.add_theme_constant_override("separation", 10)
	game_ui.add_child(tools_box)
	for k in [["siru", "甑"], ["soegarak", "箸"], ["dol", "石"], ["maesil", "梅"], ["ssal", "米"]]:
		var l := _lbl(34, Color(PAPER, 0.25), true)
		l.text = k[1]
		tools_box.add_child(l)
		tool_lbls[k[0]] = l
	# 작은 지도: 도구 글자 밑, 오른쪽 위
	var mm_frame := Panel.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.02, 0.02, 0.03, 0.55)
	sb.border_color = Color(PAPER, 0.35)
	sb.set_border_width_all(1)
	mm_frame.add_theme_stylebox_override("panel", sb)
	mm_frame.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	mm_frame.position = Vector2(-292, 78)
	mm_frame.size = Vector2(264, 264)
	mm_frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mm_frame.clip_contents = true
	game_ui.add_child(mm_frame)
	minimap = Control.new()
	minimap.position = Vector2(2, 2)
	minimap.size = Vector2(260, 260)
	minimap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	minimap.clip_contents = true
	mm_frame.add_child(minimap)
	crosshair = ColorRect.new()
	(crosshair as ColorRect).color = Color(PAPER, 0.6)
	crosshair.size = Vector2(4, 4)
	crosshair.set_anchors_preset(Control.PRESET_CENTER)
	crosshair.position = Vector2(-2, -2)
	crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	game_ui.add_child(crosshair)
	prompt_lbl = _lbl(24)
	prompt_lbl.set_anchors_preset(Control.PRESET_CENTER)
	prompt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	prompt_lbl.position = Vector2(-400, 60)
	prompt_lbl.size = Vector2(800, 36)
	game_ui.add_child(prompt_lbl)
	progress = _bar(Color("#d8b46a"))
	progress.set_anchors_preset(Control.PRESET_CENTER)
	progress.position = Vector2(-150, 102)
	progress.size = Vector2(300, 10)
	progress.visible = false
	game_ui.add_child(progress)
	stamina = _bar(Color("#c9c3b0"))
	stamina.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	stamina.position = Vector2(-120, -40)
	stamina.size = Vector2(240, 6)
	game_ui.add_child(stamina)
	msg_lbl = _lbl(30, PAPER, true)
	msg_lbl.set_anchors_preset(Control.PRESET_CENTER)
	msg_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	msg_lbl.position = Vector2(-600, -170)
	msg_lbl.size = Vector2(1200, 50)
	game_ui.add_child(msg_lbl)
	countdown_lbl = _lbl(22, Color("#d9a090"), true)
	countdown_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP)
	countdown_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	countdown_lbl.position = Vector2(-300, 58)
	countdown_lbl.size = Vector2(600, 30)
	game_ui.add_child(countdown_lbl)
	extra_lbl = _lbl(18, Color(PAPER, 0.85))
	extra_lbl.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	extra_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	extra_lbl.position = Vector2(-500, -80)
	extra_lbl.size = Vector2(1000, 30)
	game_ui.add_child(extra_lbl)
	game_ui.visible = false

func _map_ui() -> void:
	map_ui = ColorRect.new()
	(map_ui as ColorRect).color = Color(0, 0, 0, 0.7)
	map_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	map_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	map_ui.visible = false
	root.add_child(map_ui)
	map_draw = Control.new()
	map_draw.set_anchors_preset(Control.PRESET_CENTER)
	map_draw.size = Vector2(720, 720)
	map_draw.position = Vector2(-360, -360)
	map_draw.mouse_filter = Control.MOUSE_FILTER_IGNORE
	map_ui.add_child(map_draw)

func _title_ui() -> void:
	title_ui = Control.new()
	title_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(title_ui)
	# 화면 왼쪽 위아래로 꽉 찬 세로 줄에 가운데 정렬(버튼이 늘어도 아래 안내와 겹치지 않게)
	var v := VBoxContainer.new()
	v.anchor_left = 0.0
	v.anchor_right = 0.0
	v.anchor_top = 0.0
	v.anchor_bottom = 1.0
	v.offset_left = 110
	v.offset_right = 110 + 460
	v.offset_top = 24
	v.offset_bottom = -24
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 10)
	title_ui.add_child(v)
	var seal := _lbl(28, BLOOD, true)
	seal.text = "晦谷"
	v.add_child(seal)
	var t := _lbl(110, PAPER, true)
	t.name = "Title"
	v.add_child(t)
	var st := _lbl(24, Color(PAPER, 0.75), true)
	st.name = "Sub"
	v.add_child(st)
	var sp := Control.new()
	sp.custom_minimum_size = Vector2(0, 30)
	v.add_child(sp)
	v.add_child(_btn("solo", func(): solo_pressed.emit()))
	v.add_child(_btn("pmap", func():
		var sizes := [120, 170, 240, 290]
		practice_map = sizes[(sizes.find(practice_map) + 1) % sizes.size()]
		practice_map_changed.emit(practice_map)
		refresh_text()))
	v.add_child(_btn("pview", func():
		var views := LobbyUI.VIEW_CHOICES
		practice_view = views[(views.find(practice_view) + 1) % views.size()]
		practice_view_changed.emit(practice_view)
		refresh_text()))
	v.add_child(_btn("multi", func(): multi_pressed.emit()))
	v.add_child(_btn("graphics", func():
		quality = (quality + 2) % 3
		quality_changed.emit(quality)
		refresh_text()))
	v.add_child(_btn("settings", func(): setup_ui.open(0)))
	v.add_child(_btn("quit", func(): get_tree().quit()))
	# 버전과 데이터 출처(서버에서 받았는지), 자동 업데이트 소식
	var ver := _lbl(14, Color(PAPER, 0.45))
	ver.name = "Version"
	# 오른쪽 아래 구석에 붙이고, 글이 길면 줄을 바꿔 위로 늘어난다(화면 밖으로 잘리지 않게)
	ver.anchor_left = 1.0
	ver.anchor_right = 1.0
	ver.anchor_top = 1.0
	ver.anchor_bottom = 1.0
	ver.offset_left = -640
	ver.offset_right = -24
	ver.offset_top = -20
	ver.offset_bottom = -20
	ver.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	ver.grow_vertical = Control.GROW_DIRECTION_BEGIN
	ver.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ver.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ver.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	var src := {"server": "서버 데이터", "cache": "저장된 데이터", "builtin": "내장 데이터"}
	if I18n.lang == "ja":
		src = {"server": "サーバーデータ", "cache": "保存データ", "builtin": "内蔵データ"}
	ver.text = "v%s · build %d · %s" % [ProjectSettings.get_setting("application/config/version", ""), int(ProjectSettings.get_setting("geumeumgol/build", 0)) if RemoteData.active_build == 0 else RemoteData.active_build, src[RemoteData.source]]
	if RemoteData.update_note != "":
		ver.text = RemoteData.update_note + "\n" + ver.text
	title_ui.add_child(ver)
	# 조작 안내는 버튼 줄 맨 아래에 둔다(예전에는 화면 아래에 따로 있어 끝내기 버튼과 겹쳤다)
	var help := _lbl(16, Color(PAPER, 0.6))
	help.name = "Help"
	help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var gap := Control.new()
	gap.custom_minimum_size = Vector2(0, 6)
	v.add_child(gap)
	v.add_child(help)

func _end_ui() -> void:
	end_ui = ColorRect.new()
	(end_ui as ColorRect).color = Color(0, 0, 0, 0.6)
	end_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	end_ui.visible = false
	root.add_child(end_ui)
	var v := VBoxContainer.new()
	v.set_anchors_preset(Control.PRESET_CENTER)
	v.position = Vector2(-400, -180)
	v.size = Vector2(800, 360)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 18)
	end_ui.add_child(v)
	end_title = _lbl(72, PAPER, true)
	end_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(end_title)
	end_text = _lbl(24, Color(PAPER, 0.85), true)
	end_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	end_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(end_text)
	var h := HBoxContainer.new()
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_theme_constant_override("separation", 20)
	h.add_child(_btn("again", func(): again_pressed.emit()))
	h.add_child(_btn("menu", func(): menu_pressed.emit()))
	v.add_child(h)

func _pause_ui() -> void:
	pause_ui = ColorRect.new()
	(pause_ui as ColorRect).color = Color(0, 0, 0, 0.55)
	pause_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	pause_ui.visible = false
	root.add_child(pause_ui)
	var v := VBoxContainer.new()
	v.set_anchors_preset(Control.PRESET_CENTER)
	v.position = Vector2(-160, -120)
	v.add_theme_constant_override("separation", 14)
	pause_ui.add_child(v)
	v.add_child(_btn("resume", func():
		pause_ui.visible = false
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED))
	var c := _lbl(16, Color(PAPER, 0.7))
	c.name = "Controls"
	c.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	c.custom_minimum_size = Vector2(320, 0)
	v.add_child(c)
	v.add_child(_btn("menu2", func(): menu_pressed.emit()))

func refresh_text() -> void:
	var title_lbl: Label = title_ui.find_child("Title", true, false)
	title_lbl.text = I18n.t("title")
	(title_ui.find_child("Sub", true, false) as Label).text = I18n.t("subtitle")
	(title_ui.find_child("Help", true, false) as Label).text = I18n.t("controls")
	(pause_ui.find_child("Controls", true, false) as Label).text = I18n.t("controls")
	btns["solo"].text = I18n.t("solo")
	btns["multi"].text = I18n.t("multi")
	btns["pview"].text = "%s: %s" % [I18n.t("practice_view"), I18n.t("view_%d" % practice_view)]
	btns["pmap"].text = "%s: %s" % [I18n.t("practice_map"), I18n.t("map_%d" % practice_map)]
	btns["graphics"].text = "%s: %s" % [I18n.t("graphics"), I18n.t("g%d" % quality)]
	btns["settings"].text = I18n.t("settings")
	btns["quit"].text = I18n.t("quit")
	btns["again"].text = I18n.t("again")
	btns["menu"].text = I18n.t("menu")
	btns["menu2"].text = I18n.t("menu")
	btns["resume"].text = I18n.t("resume")
	role_lbl.text = I18n.t("role_human")
	if lobby:
		lobby.refresh_text()

func show_title(on: bool) -> void:
	title_ui.visible = on
	extra_lbl.text = ""
	game_ui.visible = not on
	end_ui.visible = false
	pause_ui.visible = false
	map_ui.visible = false

func show_msg(s: String, dur := 3.5) -> void:
	msg_lbl.text = s
	msg_t = dur
	msg_lbl.modulate.a = 1.0

## human_won: 이긴 편이 사람인가(제목은 모두에게 같게, 웹판과 같다). my_win: 내 편이 이겼나(글자 색)
func show_end(human_won: bool, text: String, can_again := true, my_win = null) -> void:
	btns["again"].visible = can_again
	end_title.text = I18n.t("result_win" if human_won else "result_lose")
	var good: bool = human_won if my_win == null else my_win
	end_title.add_theme_color_override("font_color", PAPER if good else Color("#c43a2c"))
	end_text.text = text
	end_ui.visible = true
	game_ui.visible = false

func set_tool_state(key: String, state: int) -> void:
	# 0 못 찾음, 1 들고 있음, 2 놓음
	var l: Label = tool_lbls[key]
	match state:
		0: l.add_theme_color_override("font_color", Color(PAPER, 0.25))
		1: l.add_theme_color_override("font_color", Color("#e0b060"))
		2: l.add_theme_color_override("font_color", Color("#e86040"))

func _process(dt: float) -> void:
	if msg_t > 0.0:
		msg_t -= dt
		msg_lbl.modulate.a = clampf(msg_t, 0.0, 1.0)
