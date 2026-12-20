class_name Intro
extends Node
## 시작 전 이야기: 역할 → 전설 다섯 장 → 이 밤의 규칙.
## 장마다 카메라가 마을 곳곳을 천천히 움직이며 보여 준다(원작 cinema.js의 장면을 옮김).
## Space·E·클릭: 다음 장, Esc: 건너뛰기. 장마다 9초가 지나면 저절로 넘어간다.

const DUR := 9.0

# 장면: from/to = 카메라 [x, y, 높이], look_from/look_to = 바라보는 곳. 게임 좌표(x 동쪽, y 남쪽)
const SHOTS := [
	{"fit": "scale", "from": [60, 150, 22], "to": [60, 128, 13], "lf": [60, 70, 0], "lt": [58, 84, 0]},
	{"from": [93, 33, 3.2], "to": [92, 23, 2.0], "lf": [92, 11, 2.2], "lt": [92, 12, 1.3]},
	{"from": [43, 80, 1.7], "to": [46, 77, 1.6], "lf": [50, 70, 2.0], "lt": [52, 72.4, 1.5], "phantom": [52, 72.4]},
	{"orbit": [80, 78, 9.0, 3.2, 1.9, 0.9], "shrine": true},
	{"fit": "each", "from": [78, 92, 3], "to": [70, 104, 24], "lf": [80, 78, 1], "lt": [80, 30, 0]},
	{"jang": true, "from": [55.8, 115.2, 2.65], "to": [58, 116, 2.4], "lf": [54.1, 111.8, 2.45], "lt": [58, 97.8, 1.4]},   # 장승 얼굴에서 마을 쪽으로(장승 자리에 맞춤)
]

const ROLE := {
	"human": {"ko": ["당신은 사람", "그믐골에 사는 사람. 날이 밝기 전에 다섯 물건을 모아 호식총을 다시 쌓아야 한다."],
		"ja": ["あなたは村人", "クムムゴルに住む村人。夜が明ける前に五つの品を集め、虎食塚を積み直さなければならない。"]},
	"ghost": {"ko": ["당신은 창귀", "호랑이의 종이 된 혼. 날이 밝을 때까지 사람들을 모두 호랑이 굴로 끌고 가라."],
		"ja": ["あなたは倀鬼", "虎のしもべとなった魂。夜が明けるまでに村人を皆、虎の洞穴へ連れていけ。"]},
}

const LEGEND := {
	"ko": [
		["그믐골", "산이 깊어 해가 늦게 들고 일찍 지는 마을이 있었다. 사람들은 그곳을 그믐골이라 불렀다. 달이 없는 그믐밤이면 아무도 문밖에 나서지 않았다."],
		["호랑이", "고개 너머 바위굴에는 늙은 호랑이가 살았다. 호랑이에게 잡아먹힌 사람의 혼은 저승으로 가지 못하고 호랑이의 종이 된다고 했다."],
		["창귀", "그 혼을 창귀라 한다. 창귀는 아는 사람의 목소리를 흉내 내어 이름을 부르고, 사람을 호랑이 굴로 이끈다. 다음 사람을 데려가야 자기가 풀려난다고 믿기 때문이다."],
		["호식총", "사람들은 호랑이에게 화를 입은 자리에 돌을 쌓고, 그 위에 시루를 엎고 쇠가락을 꽂아 창귀를 가두었다. 이것을 호식총이라 한다. 창귀는 신 매실과 쌀알에 정신이 팔려 길을 잃는다고도 전한다."],
		["오늘 밤", "오늘은 그믐밤. 호식총이 무너졌다. 날이 밝기 전에 다섯 가지 물건을 모아 다시 쌓지 못하면 그믐골은 호랑이의 마을이 된다."],
	],
	"ja": [
		["晦の谷", "山が深く、日が遅く昇り、早く沈む村があった。人々はそこをクムムゴル（晦の谷）と呼んだ。月のない晦日の夜には、誰も戸の外へ出なかった。"],
		["虎", "峠の向こうの岩穴には、年老いた虎が棲んでいた。虎に食われた者の魂はあの世へ行けず、虎のしもべになると言われていた。"],
		["倀鬼", "その魂を倀鬼（チャングィ）という。倀鬼は知った人の声をまねて名を呼び、人を虎の洞穴へ導く。次の誰かを連れていけば、自分が解き放たれると信じているからだ。"],
		["虎食塚", "人々は虎に襲われた場所に石を積み、その上に甑を伏せ、鉄の箸を挿して倀鬼を閉じこめた。これを虎食塚という。倀鬼は酸っぱい梅の実と米粒に気を取られ、道に迷うとも伝わる。"],
		["今夜", "今夜は晦日の夜。虎食塚が崩れてしまった。夜が明けるまでに五つの品を集めて積み直さなければ、クムムゴルは虎の村になる。"],
	],
}

const RULES := {
	"human": {
		"ko": ["이 밤의 규칙", "• 다섯 물건을 찾아 호식총에 놓고, 다 모이면 E를 길게 눌러 의식을 끝내면 이긴다.\n• Shift 달리기, C 웅크리기(발소리 없음), E 숨기. 창귀가 뒤지면 들킨다.\n• T를 누르고 있으면 돌 궤도가 보이고, 떼면 던진다(최대 3개, 길가 돌무더기에서 E 길게 눌러 다시 채움). 맞히면 창귀가 휘청이고 느려진다(느려진 동안 또 맞혀도 소용없다). 떨어진 소리로 꾈 수도 있다.\n• 창귀의 방해: 금줄이 끊기면 당산나무와 장승 금줄을 시간 안에 다시 걸어라. 그믐 안개 속에서는 웅크려라. 푸르게 흔들리는 물건은 도깨비불이다.\n• 1~5: 동료에게 신호(여기·창귀·도구·도망·뒤). 굴에 갇히면 R 신호, Tab 동료 시점."],
		"ja": ["この夜のおきて", "• 五つの品を探して虎食塚に置き、そろったら E 長押しで儀式を終えれば勝ち。\n• Shift 走る、C かがむ（足音なし）、E 隠れる。倀鬼に探されると見つかる。\n• T を押している間は石の軌道が見え、離すと投げる（最大3個、道ばたの石の山で E 長押しして補充）。当てると倀鬼がよろめき遅くなる（遅い間はまた当てても効かない）。落ちた音でおびき寄せることもできる。\n• 倀鬼の妨害：しめ縄が切られたら堂山の木と長丞のしめ縄を時間内にかけ直せ。晦日の霧の中ではかがめ。青く揺れる品は鬼火だ。\n• 1〜5：仲間に合図（ここ・倀鬼・道具・逃げて・後ろ）。洞窟に囚われたら R で合図、Tab で仲間の視点。"],
	},
	"ghost": {
		"ko": ["이 밤의 규칙", "• 왼쪽 클릭으로 팔을 뻗어 앞쪽 2.6m 안의 사람을 낚아챈다(헛손질하면 잠깐 못 뻗는다. 몸이 닿아도 잡힌다). 숨을 곳 앞에서 E를 길게 누르면 뒤진다. 담장은 지나갈 수 있다.\n• Q: 내 능력(둔갑이면 15초 동안 사람들 눈에 등불 든 동료로 보인다). F: 금줄 끊기(사람들이 두 곳으로 갈라져야 한다. 금줄 앞에서 기다려라). G: 그믐 안개(웅크리지 않은 사람의 등불이 멀리서 보인다). V: 도깨비불(가짜 물건).\n• 사람이 던진 돌에 맞으면 잠깐 휘청이고 느려진다.\n• 바닥의 물건 곁에서 너무 오래 버티면 물건이 창귀의 기운을 꺼려 다른 곳으로 옮겨 간다."],
		"ja": ["この夜のおきて", "• 左クリックで腕を伸ばし、前方2.6m以内の村人を捕まえる（外すと少し待つ。体が触れても捕まる）。隠れ場所の前で E 長押しで探す。塀は通り抜けられる。\n• Q：自分の能力（化けなら15秒間、村人たちの目に灯りを持った仲間に見える）。F：しめ縄切り（村人は二か所に分かれるしかない。しめ縄の前で待て）。G：晦日の霧（かがんでいない村人の灯りが遠くから見える）。V：鬼火（にせの品）。\n• 村人の石に当たると一瞬よろめき、遅くなる。\n• 地面の品のそばに長く居座ると、品は倀鬼の気配を嫌って別の場所へ移る。"],
	},
}

var main: Node3D
var cam: Camera3D
var layer: CanvasLayer
var panel: Control
var tag_lbl: Label
var title_lbl: Label
var body_lbl: Label
var ghosts_lbl: Label
var hint_lbl: Label
var dots_lbl: Label
var cards: Array = []
var idx := -1
var t := 0.0
var fade := 0.0
var on_done: Callable
var active := false
var role := "human"

func setup(m: Node3D) -> void:
	main = m
	cam = Camera3D.new()
	cam.fov = 55
	cam.far = 900
	main.add_child(cam)
	layer = CanvasLayer.new()
	layer.layer = 5
	add_child(layer)
	panel = Control.new()
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(panel)
	# 위아래 검은 띠(영화 화면)
	for top in [true, false]:
		var bar := ColorRect.new()
		bar.color = Color(0, 0, 0, 0.92)
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		if top:
			bar.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
			bar.offset_bottom = 70
		else:
			bar.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
			bar.offset_top = -250
		panel.add_child(bar)
	var box := VBoxContainer.new()
	box.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	box.offset_top = -240
	box.offset_left = 160
	box.offset_right = -160
	box.offset_bottom = -20
	box.add_theme_constant_override("separation", 8)
	panel.add_child(box)
	tag_lbl = _lbl(18, Color("#c43a2c"))
	title_lbl = _lbl(44, Color("#efe6d2"))
	body_lbl = _lbl(21, Color(0.93, 0.9, 0.82, 0.9))
	body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(tag_lbl)
	box.add_child(title_lbl)
	box.add_child(body_lbl)
	# 첫 장(역할 공개)에만: 이번 판의 창귀 이름
	ghosts_lbl = _lbl(24, Color("#ffb4a0"))
	ghosts_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(ghosts_lbl)
	hint_lbl = _lbl(16, Color(0.9, 0.86, 0.78, 0.55))
	hint_lbl.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	hint_lbl.offset_left = -520
	hint_lbl.offset_right = -30
	hint_lbl.offset_top = 22
	hint_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	panel.add_child(hint_lbl)
	dots_lbl = _lbl(16, Color(0.9, 0.86, 0.78, 0.6))
	dots_lbl.set_anchors_and_offsets_preset(Control.PRESET_TOP_LEFT)
	dots_lbl.offset_left = 30
	dots_lbl.offset_top = 22
	panel.add_child(dots_lbl)
	layer.visible = false

func _lbl(size: int, c: Color) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	if main.hud.font_title and size >= 30:
		l.add_theme_font_override("font", main.hud.font_title)
	return l

## ghosts: 이번 판의 창귀 [{"name", "me"}]. 사람·창귀 모두 첫 장에서 본다(혼자하기는 빈 배열).
func play(r: String, done: Callable, ghosts: Array = []) -> void:
	role = r
	on_done = done
	var L := I18n.lang
	var gl := ""
	if not ghosts.is_empty():
		var names: Array = []
		for g in ghosts:
			names.append(str(g["name"]) + (" (" + I18n.t("ghosts_me") + ")" if g.get("me", false) else ""))
		gl = I18n.t("ghosts_tonight") + "   " + "  ·  ".join(names)
	cards = [{"tag": "", "title": ROLE[r][L][0], "body": ROLE[r][L][1], "shot": SHOTS[0], "ghosts": gl}]
	var leg: Array = LEGEND[L]
	for i in leg.size():
		cards.append({"tag": "傳說" if L == "ko" else "伝説", "title": leg[i][0], "body": leg[i][1], "shot": SHOTS[i]})
	cards.append({"tag": "", "title": RULES[r][L][0], "body": RULES[r][L][1], "shot": SHOTS[5], "dur": 30.0})
	active = true
	layer.visible = true
	cam.current = true
	hint_lbl.text = I18n.t("skip")
	idx = -1
	_go(0)

func _go(i: int) -> void:
	idx = i
	t = 0.0
	var c: Dictionary = cards[i]
	tag_lbl.text = c["tag"]
	tag_lbl.visible = c["tag"] != ""
	title_lbl.text = c["title"]
	body_lbl.text = c["body"]
	ghosts_lbl.text = c.get("ghosts", "")
	ghosts_lbl.visible = ghosts_lbl.text != ""
	var d := ""
	for k in cards.size():
		d += "● " if k == i else "○ "
	dots_lbl.text = d
	# 창귀가 당산나무 아래 서 있는 장면
	var sh: Dictionary = _place(c["shot"])
	c["placed"] = sh
	if sh.has("phantom"):
		main.ghost.visible = true
		main.ghost.state = "shot"
		main.ghost.pos2 = Vector2(sh["phantom"][0], sh["phantom"][1])
		var f: Array = sh["from"]
		main.ghost.facing = atan2(-(f[0] - sh["phantom"][0]), -(f[1] - sh["phantom"][1]))
		main.ghost._animate(0.0)
	elif main.ghost.state == "shot":
		main.ghost.state = "sleep"
		main.ghost.pos2 = main.ghost_home()
		main.ghost._animate(0.0)
		main.ghost.visible = not main.online.in_match

## 장면 좌표는 120m 마을 기준이라 큰 맵에서는 옮긴다(웹판 cinema.js placeShot과 같은 방식)
##  scale: 높이까지 배율만큼, each: 점마다 따로, 그 밖: 바라보는 곳(lf) 기준으로 통째로 옮김
func _place(sh: Dictionary) -> Dictionary:
	var sem: Dictionary = main.sem
	if sh.get("jang", false) and sem.has("jangseung") and sem["jangseung"].size() >= 2:
		var j0: Dictionary = sem["jangseung"][0]
		var j1: Dictionary = sem["jangseung"][1]
		var mx: float = (j0["x"] + j1["x"]) * 0.5
		var my: float = (j0["y"] + j1["y"]) * 0.5
		var o := sh.duplicate(true)
		o["from"] = [j0["x"] + 1.8, j0["y"] + 3.4, 2.65]
		o["lf"] = [j0["x"] + 0.1, j0["y"], 2.45]
		o["to"] = [mx, my + 4.2, 2.4]
		o["lt"] = [mx, my - 14.0, 1.4]
		return o
	var s := Geo.map_scale(sem)
	if s == 1.0:
		return sh
	var out := sh.duplicate(true)
	if sh.has("orbit"):
		var o: Array = out["orbit"]
		if sh.get("shrine", false):
			o[0] = sem["shrine"]["x"]
			o[1] = sem["shrine"]["y"]
		else:
			var q := Geo.map_point(sem, o[0], o[1])
			o[0] = q.x
			o[1] = q.y
		return out
	var fit: String = sh.get("fit", "")
	var lf: Array = sh["lf"]
	var b := Geo.map_point(sem, lf[0], lf[1])
	var f := func(p: Array) -> Array:
		if fit == "scale":
			return [p[0] * s, p[1] * s, p[2] * s]
		if fit == "each":
			var q := Geo.map_point(sem, p[0], p[1])
			return [q.x, q.y, p[2]]
		return [p[0] + b.x - lf[0], p[1] + b.y - lf[1], p[2]]
	for k in ["from", "to", "lf", "lt"]:
		out[k] = f.call(sh[k])
	if sh.has("phantom"):
		var ph: Array = f.call([sh["phantom"][0], sh["phantom"][1], 0.0])
		out["phantom"] = [ph[0], ph[1]]
	return out

func finish() -> void:
	if not active:
		return
	active = false
	layer.visible = false
	if main.ghost.state == "shot":
		main.ghost.state = "sleep"
		main.ghost.pos2 = main.ghost_home()
	if main.online.in_match:
		main.ghost.visible = false
	main.hud.fade.color.a = 0.0
	if on_done.is_valid():
		on_done.call()

func _unhandled_input(e: InputEvent) -> void:
	if not active:
		return
	if e.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		finish()
	elif e.is_action_pressed("jump") or e.is_action_pressed("interact") or e.is_action_pressed("ui_accept") or (e is InputEventMouseButton and e.pressed):
		get_viewport().set_input_as_handled()
		_next()

func _next() -> void:
	if idx >= cards.size() - 1:
		finish()
	else:
		_go(idx + 1)

func process(dt: float) -> void:
	if not active:
		return
	t += dt
	var c: Dictionary = cards[idx]
	var dur: float = c.get("dur", DUR)
	var k := clampf(t / dur, 0.0, 1.0)
	var e := k * k * (3.0 - 2.0 * k)
	var sh: Dictionary = c.get("placed", c["shot"])
	if sh.has("orbit"):
		var o: Array = sh["orbit"]
		var a := lerpf(o[4], o[5], e)
		cam.position = Vector3(o[0] + cos(a) * o[2], o[3], o[1] + sin(a) * o[2])
		cam.look_at(Vector3(o[0], 1.0, o[1]))
	else:
		var f: Array = sh["from"]
		var to: Array = sh["to"]
		var lf: Array = sh["lf"]
		var lt: Array = sh["lt"]
		cam.position = Vector3(lerpf(f[0], to[0], e), lerpf(f[2], to[2], e), lerpf(f[1], to[1], e))
		cam.look_at(Vector3(lerpf(lf[0], lt[0], e), lerpf(lf[2], lt[2], e), lerpf(lf[1], lt[1], e)))
	if sh.has("phantom"):
		main.ghost.t += dt
		main.ghost._animate(dt)
	# 장이 바뀔 때 살짝 어두워졌다 밝아진다
	main.hud.fade.color.a = clampf(1.0 - t / 0.8, 0.0, 1.0) * 0.8
	if t >= dur:
		_next()
