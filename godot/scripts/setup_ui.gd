class_name SetupUI
extends ColorRect
## 처음 켤 때(그리고 처음 화면의 "언어 · 소리 설정"에서) 여는 설정. 웹판 첫 화면 설정과 같은 세 단계:
##  1) 언어  2) 시작하기 전에(무서운 장면 안내)  3) 소리: 이어폰/스피커, 전체·배경 소리 크기, 방향 시험(앞·왼쪽·오른쪽·뒤)
## 값은 user://settings.cfg 에 저장한다(main.gd가 읽고 적용).

signal done
signal lang_changed
signal audio_changed

const PAPER := Color("#e9dfc8")
var font: Font
var make_btn: Callable
var step := 0
var pages: Array[Control] = []
var dots: Label
var back_btn: Button
var next_btn: Button
var out_btns := {}
var test_btns := {}
var vol_master: HSlider
var vol_amb: HSlider
var texts: Array = []   # [Label, key]
var main: Node

# 설정 값
var out := "phones"
var master := 0.8
var amb := 0.7

func build(f: Font, btn: Callable, m: Node) -> void:
	font = f
	make_btn = btn
	main = m
	color = Color(0, 0, 0, 0.88)
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	var box := VBoxContainer.new()
	box.anchor_left = 0.5
	box.anchor_right = 0.5
	box.anchor_top = 0.5
	box.anchor_bottom = 0.5
	box.offset_left = -320
	box.offset_right = 320
	box.offset_top = -270
	box.offset_bottom = 270
	box.add_theme_constant_override("separation", 16)
	add_child(box)
	dots = _l(18, Color(PAPER, 0.6))
	dots.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(dots)
	# 1) 언어
	var p1 := VBoxContainer.new()
	p1.add_theme_constant_override("separation", 14)
	var h1 := _l(34, PAPER)
	h1.text = "언어 · 言語"
	p1.add_child(h1)
	var lh := HBoxContainer.new()
	lh.add_theme_constant_override("separation", 12)
	for pair in [["ko", "한국어"], ["ja", "日本語"]]:
		var b: Button = make_btn.call("setup_lang_" + pair[0], func():
			I18n.lang = pair[0]
			lang_changed.emit()
			refresh()
			_go(1))
		b.text = pair[1]
		b.custom_minimum_size = Vector2(300, 90)
		b.add_theme_font_size_override("font_size", 30)
		lh.add_child(b)
	p1.add_child(lh)
	pages.append(p1)
	# 2) 시작하기 전에
	var p2 := VBoxContainer.new()
	p2.add_theme_constant_override("separation", 14)
	p2.add_child(_t(34, PAPER, "safety_title"))
	var sb := _t(22, Color(PAPER, 0.85), "safety")
	sb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sb.custom_minimum_size = Vector2(620, 0)
	p2.add_child(sb)
	pages.append(p2)
	# 3) 소리
	var p3 := VBoxContainer.new()
	p3.add_theme_constant_override("separation", 10)
	p3.add_child(_t(34, PAPER, "snd_title"))
	var si := _t(18, Color(PAPER, 0.75), "snd_intro")
	si.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	si.custom_minimum_size = Vector2(620, 0)
	p3.add_child(si)
	var oh := HBoxContainer.new()
	oh.add_theme_constant_override("separation", 12)
	for k in ["phones", "speakers"]:
		var b: Button = make_btn.call("setup_out_" + k, func():
			out = k
			_mark_out()
			audio_changed.emit())
		b.custom_minimum_size = Vector2(300, 48)
		b.add_theme_font_size_override("font_size", 18)
		out_btns[k] = b
		oh.add_child(b)
	p3.add_child(oh)
	vol_master = _slider(p3, "snd_master", master)
	vol_amb = _slider(p3, "snd_amb", amb)
	p3.add_child(_t(18, Color(PAPER, 0.75), "snd_test"))
	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 8)
	for d in ["front", "left", "right", "back"]:
		var b: Button = make_btn.call("setup_test_" + d, func(): _test(d))
		b.custom_minimum_size = Vector2(146, 44)
		b.add_theme_font_size_override("font_size", 18)
		test_btns[d] = b
		th.add_child(b)
	p3.add_child(th)
	pages.append(p3)
	for p in pages:
		p.visible = false
		box.add_child(p)
	var sp := Control.new()
	sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	box.add_child(sp)
	var nav := HBoxContainer.new()
	nav.add_theme_constant_override("separation", 12)
	back_btn = make_btn.call("setup_back", func(): _go(step - 1))
	next_btn = make_btn.call("setup_next", func():
		if step >= pages.size() - 1:
			close()
		else:
			_go(step + 1))
	nav.add_child(back_btn)
	nav.add_child(next_btn)
	box.add_child(nav)

func _l(size: int, c: Color) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_font_override("font", font)
	l.add_theme_color_override("font_color", c)
	return l

func _t(size: int, c: Color, key: String) -> Label:
	var l := _l(size, c)
	texts.append([l, key])
	return l

func _slider(parent: Control, key: String, v: float) -> HSlider:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 12)
	var l := _t(20, PAPER, key)
	l.custom_minimum_size = Vector2(200, 0)
	h.add_child(l)
	var s := HSlider.new()
	s.min_value = 0.0
	s.max_value = 1.0
	s.step = 0.01
	s.value = v
	s.custom_minimum_size = Vector2(400, 32)
	s.value_changed.connect(func(_x):
		master = vol_master.value if vol_master else master
		amb = vol_amb.value if vol_amb else amb
		audio_changed.emit())
	h.add_child(s)
	parent.add_child(h)
	return s

func open(from_step := 0) -> void:
	vol_master.set_value_no_signal(master)
	vol_amb.set_value_no_signal(amb)
	_mark_out()
	refresh()
	visible = true
	_go(from_step)

func close() -> void:
	visible = false
	done.emit()

func _go(i: int) -> void:
	step = clampi(i, 0, pages.size() - 1)
	for k in pages.size():
		pages[k].visible = k == step
	var d := ""
	for k in pages.size():
		d += "● " if k == step else "○ "
	dots.text = d
	back_btn.visible = step > 0
	next_btn.visible = step > 0
	next_btn.text = I18n.t("setup_done") if step == pages.size() - 1 else I18n.t("setup_next")

func _mark_out() -> void:
	for k in out_btns:
		out_btns[k].modulate = Color(1, 1, 1, 1.0 if k == out else 0.45)

func refresh() -> void:
	for t in texts:
		t[0].text = I18n.t(t[1])
	back_btn.text = I18n.t("setup_back")
	next_btn.text = I18n.t("setup_done") if step == pages.size() - 1 else I18n.t("setup_next")
	out_btns["phones"].text = I18n.t("snd_phones")
	out_btns["speakers"].text = I18n.t("snd_speakers")
	for d in test_btns:
		test_btns[d].text = I18n.t("snd_" + d)

## 방향 시험: 지금 보는 카메라 기준 앞·왼쪽·오른쪽·뒤 5m에서 발소리 세 번
func _test(d: String) -> void:
	var cam := get_viewport().get_camera_3d()
	if cam == null or main == null:
		return
	var b := cam.global_transform.basis
	var dir: Vector3 = {"front": -b.z, "back": b.z, "left": -b.x, "right": b.x}[d]
	dir.y = 0
	var p := cam.global_position + dir.normalized() * 5.0
	for i in 3:
		main.sfx.play_at("ghostStep", p, 1.0)
		await get_tree().create_timer(0.38).timeout
