class_name Jangseung
## 마을 어귀 장승: 통나무를 깎아 만든 얼굴(부릅뜬 눈, 주먹코, 이빨 드러낸 입, 수염)과 관모.
## 얼굴 요철은 기둥 겉면을 밀고 당겨서 만들고, 칠(흰 눈, 검은 눈썹, 붉은 입술)은 정점 색으로 넣는다.
## 天下大將軍(남): 관모, 치켜 올라간 굵은 눈썹, 송곳니, 수염. 地下女將軍(여): 족두리, 둥근 눈, 볼연지.
## 얼굴은 +Z(남쪽, 마을 밖)를 본다.

const SEG := 128          # 둘레 칸
const HEAD := 1.25        # 꼭대기에서 얼굴이 차지하는 길이(m)
const HEAD_STEP := 0.008  # 얼굴 부분 세로 칸
const BODY_STEP := 0.12


static var _mat: ShaderMaterial

static func material() -> ShaderMaterial:
	if _mat == null:
		_mat = ShaderMaterial.new()
		_mat.shader = load("res://shaders/jangseung.gdshader")
	return _mat

## j: 맵 자료의 장승 하나 {x, y, text, height, radius}. 자리에 놓인 Node3D를 돌려준다.
static func build(j: Dictionary, shadow := true) -> Node3D:
	var root := Node3D.new()
	root.position = Vector3(j["x"], 0, j["y"])
	var text := String(j["text"])
	var female := text.find("女") >= 0
	var h: float = j["height"]
	var r: float = j["radius"]
	var post := MeshInstance3D.new()
	post.mesh = post_mesh(r, h, female)
	post.material_override = material()
	post.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(post)
	var hat := MeshInstance3D.new()
	hat.mesh = hat_mesh(r, female)
	hat.material_override = Mat.surface("jang_hat2", Color("#1d1a17"), Color("#0a0908"), 3.0, 0.5, 0.75)
	hat.position = Vector3(0, h - 0.06, 0)
	root.add_child(hat)
	# 몸통에 세로로 쓴 글씨(붉은 칠)
	var lbl := Label3D.new()
	var txt := ""
	for ch in text:
		txt += ch + "\n"
	lbl.text = txt.strip_edges()
	lbl.font_size = 64
	lbl.pixel_size = 0.0042
	lbl.line_spacing = -18
	lbl.modulate = Color(0.36, 0.06, 0.04)
	lbl.outline_size = 0
	lbl.shaded = true
	var top_txt := h - HEAD - 0.12
	lbl.position = Vector3(0, top_txt * 0.5 + 0.35, body_radius(r) + 0.012)
	root.add_child(lbl)
	return root

static func body_radius(r: float) -> float:
	return r * 1.06

## 높이 y에서 기둥의 기본 반지름(머리는 조금 굵고 꼭대기는 둥글게)
static func _base_r(r: float, h: float, y: float) -> float:
	var d := h - y
	var rr := body_radius(r)
	rr += r * 0.08 * smoothstep(HEAD + 0.1, HEAD - 0.1, d)          # 머리가 약간 굵다
	rr -= r * 0.04 * smoothstep(HEAD + 0.05, HEAD + 0.12, d) * smoothstep(HEAD + 0.25, HEAD + 0.12, d)  # 턱 아래 목 홈
	if d < 0.08:
		rr *= sqrt(max(0.0, 1.0 - pow((0.08 - d) / 0.08, 2.0) * 0.75))  # 정수리
	return rr

static func _angles() -> Array:
	# 얼굴 쪽(앞 ±1.25rad)은 촘촘하게, 뒤쪽은 성기게
	var out: Array = []
	var front := 1.25
	var back_n := 28
	for i in back_n / 2:
		out.append(-PI + (PI - front) * i / (back_n / 2))
	var fn := 220
	for i in fn:
		out.append(-front + 2.0 * front * i / fn)
	for i in back_n / 2 + 1:
		out.append(front + (PI - front) * i / (back_n / 2))
	return out

static func post_mesh(r: float, h: float, female: bool) -> ArrayMesh:
	var s := r / 0.32   # 얼굴 크기 배율
	var ys: Array = []
	var y := 0.0
	while y < h - HEAD - 0.3:
		ys.append(y)
		y += BODY_STEP
	y = h - HEAD - 0.3
	while y < h:
		ys.append(y)
		y += HEAD_STEP
	ys.append(h)
	var ths := _angles()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cols := ths.size()
	for k in ys.size():
		var yy: float = ys[k]
		var br := _base_r(r, h, yy)
		for i in cols:
			var th: float = ths[i]
			var u := th * br    # 정면에서 둘레를 따라 잰 거리
			var d := (h - yy) / s
			var dp: float = _face(u / s, d, female) * s
			var rad: float = br + dp
			# r: 여장군 표시, g: 파인 정도(오목한 곳 그늘)
			st.set_color(Color(1.0 if female else 0.0, clamp(0.5 + dp * 12.0, 0.0, 1.0), 0.0, 1.0))
			st.set_uv(Vector2(u / s, d))
			st.add_vertex(Vector3(sin(th) * rad, yy, cos(th) * rad))
	for k in ys.size() - 1:
		for i in cols - 1:
			var a := k * cols + i
			var b := a + 1
			var c := a + cols
			var e := c + 1
			st.add_index(a); st.add_index(c); st.add_index(b)
			st.add_index(b); st.add_index(c); st.add_index(e)
	# 정수리 뚜껑
	var top := ys.size() * cols
	st.set_color(Color(1.0 if female else 0.0, 0.5, 0, 1))
	st.set_uv(Vector2(5.0, 0.0))
	st.add_vertex(Vector3(0, h + 0.01, 0))
	var last := (ys.size() - 1) * cols
	for i in cols - 1:
		st.add_index(last + i); st.add_index(top); st.add_index(last + i + 1)
	st.generate_normals()
	return st.commit()

static func _g(du: float, dv: float, su: float, sv: float) -> float:
	return exp(-(du * du) / (su * su) - (dv * dv) / (sv * sv))

static func _band(x: float, c: float, w: float) -> float:
	return exp(-pow((x - c) / w, 2.0))

## 얼굴 요철. u: 정면에서 둘레 거리(m, 반지름 0.32m 기준), d: 꼭대기에서 아래로 거리(m).
## 칠은 shaders/jangseung.gdshader의 face_paint()가 같은 자리(UV)에 그린다. 자리를 바꾸면 둘 다 고칠 것.
static func _face(u: float, d: float, female: bool) -> float:
	var au: float = abs(u)
	var disp := 0.0
	if au > 0.4 or d > HEAD + 0.05:
		return 0.0
	var m := 0.0 if female else 1.0

	# 이마 주름(남)
	if not female:
		for k in 3:
			var dc := 0.13 + k * 0.032 + 0.3 * au * au
			disp -= 0.006 * _band(d, dc, 0.006) * smoothstep(0.15, 0.07, au)
	# 이마와 눈두덩: 눈썹 뼈가 튀어나오고 눈 밑은 깊게
	disp += 0.012 * _g(au - 0.1, d - 0.27, 0.09, 0.05)

	# 눈썹
	var bc := 0.27 - 5.0 * (au - 0.03) * (0.18 - au) if female else 0.25 + (0.18 - au) * 0.45
	var bt := 0.012 if female else 0.022
	var bw := smoothstep(0.02, 0.045, au) * (1.0 - smoothstep(0.16, 0.19, au))
	disp += _band(d, bc, bt) * bw * (0.014 if female else 0.03)

	# 눈: 깊은 눈구멍 안에 툭 튀어나온 눈알
	var ey := 0.37 if female else 0.365
	var er := 0.042 if female else 0.052
	var dx := au - 0.095
	var dy := (d - ey) * (1.45 if female else 1.12)
	var rr := sqrt(dx * dx + dy * dy)
	disp -= 0.028 * smoothstep(er * 1.9, er * 1.05, rr)
	if rr < er * 1.05:
		var e: float = min(rr, er)
		disp += sqrt(max(0.0, er * er - e * e)) * 1.05 + 0.01
	disp += 0.004 * _band(rr, er * 1.1, 0.005)   # 눈꺼풀 테

	# 코: 미간에서 내려와 아래가 넓은 주먹코
	var n0 := 0.33
	var n1 := 0.53 if female else 0.57
	if d > n0 - 0.03 and d < n1 + 0.06:
		var t: float = clamp((d - n0) / (n1 - n0), 0.0, 1.0)
		var w := (0.018 + 0.032 * pow(t, 1.6)) if female else (0.024 + 0.052 * pow(t, 1.6))
		var pj := (0.012 + 0.04 * t * t) if female else (0.016 + 0.066 * t * t)
		var shape := sqrt(max(0.0, 1.0 - pow(au / w, 2.0)))
		var fall := smoothstep(n0 - 0.03, n0 + 0.02, d) * (1.0 if d < n1 else _band(d, n1, 0.02))
		disp += pj * shape * fall
		disp += (0.016 if female else 0.03) * _g(au - w * 0.9, d - n1 + 0.012, 0.024, 0.022) * smoothstep(n0, n1, d)
	disp -= 0.03 * _g(au - (0.022 if female else 0.032), d - n1 - 0.004, 0.012, 0.008)   # 콧구멍

	# 광대
	disp += 0.022 * _g(au - 0.15, d - 0.5, 0.06, 0.08)
	# 팔자 주름
	var nl := _band(au, 0.075 + (d - 0.5) * (0.4 if female else 0.65), 0.008) * smoothstep(0.5, 0.57, d) * smoothstep(0.7, 0.62, d)
	disp -= nl * 0.012

	# 입: 이빨을 드러낸 입(입꼬리가 올라간다)
	var dm := 0.63 if female else 0.68
	var mw := 0.075 if female else 0.14
	var oh0 := 0.016 if female else 0.04
	var dmc := dm - (0.012 if female else 0.03) * pow(au / mw, 2.0)
	if au < mw * 1.15:
		var q: float = min(au / mw, 1.0)
		var oh := oh0 * sqrt(max(0.0, 1.0 - q * q))
		var md: float = abs(d - dmc)
		if md < oh and au < mw:
			disp -= 0.012
			var gap := fmod(au + 0.013, 0.026)
			disp += 0.006 * smoothstep(0.0, 0.004, gap) * smoothstep(0.026, 0.022, gap)
		disp += _band(md, oh + 0.007, 0.009) * (0.01 if female else 0.016) * smoothstep(mw * 1.15, mw * 0.9, au)
	# 아래턱
	disp += 0.012 * _g(au, d - (dm + 0.1), 0.1, 0.05) * (1.0 - m * 0.5)

	if not female:
		# 송곳니: 아래턱 양쪽에서 위로 솟는다
		var fb := dm + 0.045
		var ft := dm - 0.075
		if d > ft and d < fb:
			var t2 := (fb - d) / (fb - ft)
			var fw := 0.02 * (1.0 - t2) + 0.003
			var fd: float = abs(au - 0.095 - t2 * 0.01)
			disp += 0.018 * smoothstep(fw, fw - 0.004, fd)
		# 콧수염
		var mc := 0.57 + 0.035 + au * 0.22 + au * au * 1.2
		disp += 0.012 * _band(d, mc, 0.014) * smoothstep(0.015, 0.035, au) * (1.0 - smoothstep(0.17, 0.2, au))
		# 턱수염: 세로 결
		var b0 := dm + 0.065
		var bwid := 0.16 - (d - b0) * 0.12
		if d > b0 - 0.03 and d < 1.12:
			var strand := 0.5 + 0.5 * sin(u * 230.0 + sin(d * 30.0) * 2.0)
			var edge := smoothstep(bwid + 0.01, bwid - 0.01, au) * smoothstep(b0 - 0.02, b0 + 0.02, d) * smoothstep(1.12, 1.02, d)
			disp += edge * (0.008 + 0.006 * strand)

	# 귀
	disp += 0.04 * _g(au - 0.31, d - 0.43, 0.025, 0.075)
	disp -= 0.015 * _g(au - 0.31, d - 0.43, 0.01, 0.04)
	# 얼굴과 몸통 경계에 새긴 선
	disp -= 0.01 * _band(d, HEAD - 0.02, 0.008)
	return disp

## 관모(남) / 족두리 같은 검은 모자(여). 모서리가 서도록 면마다 따로 만든다.
static func hat_mesh(r: float, female: bool) -> ArrayMesh:
	var p: Array
	if female:
		p = [[0.0, 0.0], [r * 1.02, 0.0], [r * 1.07, 0.03], [r * 1.03, 0.08], [r * 0.8, 0.11], [r * 0.8, 0.16], [r * 0.9, 0.2], [r * 0.72, 0.27], [r * 0.4, 0.3], [r * 0.15, 0.36], [0.0, 0.37]]
	else:
		p = [[0.0, 0.0], [r * 1.16, 0.0], [r * 1.16, 0.045], [r * 0.97, 0.05], [r * 0.93, 0.4], [r * 0.9, 0.44], [r * 0.6, 0.46], [0.0, 0.465]]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var seg := 48
	for k in p.size() - 1:
		var r0: float = p[k][0]
		var y0: float = p[k][1]
		var r1: float = p[k + 1][0]
		var y1: float = p[k + 1][1]
		var sm := st
		sm.set_smooth_group(k)
		for i in seg:
			var a0 := TAU * i / seg
			var a1 := TAU * (i + 1) / seg
			var p00 := Vector3(sin(a0) * r0, y0, cos(a0) * r0)
			var p01 := Vector3(sin(a1) * r0, y0, cos(a1) * r0)
			var p10 := Vector3(sin(a0) * r1, y1, cos(a0) * r1)
			var p11 := Vector3(sin(a1) * r1, y1, cos(a1) * r1)
			for v in [p00, p01, p10, p01, p11, p10]:
				st.add_vertex(v)
	st.generate_normals()
	return st.commit()
