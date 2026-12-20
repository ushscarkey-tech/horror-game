class_name StonePiles
extends Node3D
## 돌무더기: 사람이 돌을 다시 채우는 곳(웹판 world.js와 같은 생김새).
## 혼자하기는 맵 자료(semantic.stone_piles), 같이 하기는 서버가 판 시작 때 알려 준 자리(start.piles)를 쓴다.
## 빈 무더기는 쌓인 돌이 사라지고 바닥 돌만 남는다.

const C := preload("res://scripts/config.gd")

var pos: Array = []         # Vector2
var left: Array = []        # 다시 쌓이기까지 남은 초(0이면 돌이 있다)
var _full: Array = []       # 무더기마다 쌓인 돌(MultiMeshInstance3D)

## list: [{x, y}] 또는 [[x, y]]
func build(list: Array) -> void:
	for ch in get_children():
		ch.queue_free()
	pos.clear()
	left.clear()
	_full.clear()
	if list.is_empty():
		return
	var sph := SphereMesh.new()
	sph.radius = 0.5
	sph.height = 1.0
	# 각진 돌: 면을 적게 나누고 표면을 조금 울퉁불퉁하게
	sph.radial_segments = 7
	sph.rings = 4
	var mat_full := Mat.rock("pile_stone", Color("#a8a296"), 0.0, 0.09)
	var mat_base := Mat.rock("pile_base", Color("#9a958a"), 0.0, 0.08)
	for i in list.size():
		var q = list[i]
		var p := Vector2(float(q["x"]), float(q["y"])) if q is Dictionary else Vector2(float(q[0]), float(q[1]))
		pos.append(p)
		left.append(0.0)
		var r := RandomNumberGenerator.new()
		r.seed = 9000 + i * 31
		# 무더기마다 따로 둔다(맵 전체를 덮는 하나로 묶으면 등불 빛이 안 닿는다)
		var base_xf: Array = []
		for k in 5:
			var a := k / 5.0 * TAU + r.randf()
			var d := 0.55 + r.randf() * 0.2
			var s := 0.4 + r.randf() * 0.16
			base_xf.append(_xf(r, Vector3(cos(a) * d, 0.05, sin(a) * d), s, 0.5))
		_multi(sph, mat_base, base_xf).position = Vector3(p.x, 0, p.y)
		var xfs: Array = []
		for k in 8:
			var a := k / 8.0 * TAU + r.randf()
			var d := 0.3 + r.randf() * 0.15
			xfs.append(_xf(r, Vector3(cos(a) * d, 0.12, sin(a) * d), 0.34 + r.randf() * 0.12, 0.75))
		for k in 4:
			var a := k / 4.0 * TAU + r.randf()
			var d := 0.12 + r.randf() * 0.08
			xfs.append(_xf(r, Vector3(cos(a) * d, 0.3, sin(a) * d), 0.3 + r.randf() * 0.08, 0.75))
		xfs.append(_xf(r, Vector3(0, 0.45, 0), 0.28, 0.8))
		var mi := _multi(sph, mat_full, xfs)
		mi.position = Vector3(p.x, 0, p.y)
		_full.append(mi)

func _xf(r: RandomNumberGenerator, at: Vector3, s: float, sy: float) -> Transform3D:
	var b := Basis(Vector3.UP, r.randf() * TAU).scaled(Vector3(s, s * sy, s * (0.8 + r.randf() * 0.4)))
	return Transform3D(b, at)

func _multi(mesh: Mesh, mat: Material, xfs: Array) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = xfs.size()
	for k in xfs.size():
		mm.set_instance_transform(k, xfs[k])
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = mat
	mi.visibility_range_end = 90.0
	add_child(mi)
	return mi

## 무더기 i가 secs초 동안 빈다(0이면 다시 쌓임)
func set_left(i: int, secs: float) -> void:
	if i < 0 or i >= left.size():
		return
	left[i] = maxf(0.0, secs)
	_full[i].visible = left[i] <= 0.0

## 서버가 보낸 빈 무더기 목록 [[번호, 남은 초]]로 맞춘다
func apply_empty(pe: Array) -> void:
	var m := {}
	for e in pe:
		m[int(e[0])] = float(e[1])
	for i in left.size():
		set_left(i, m.get(i, 0.0))

## 혼자하기: 시간이 흐르면 다시 쌓인다
func tick(dt: float) -> void:
	for i in left.size():
		if left[i] > 0.0:
			set_left(i, left[i] - dt)

## 가장 가까운 무더기(반경 안). 없으면 -1
func nearest(p: Vector2, radius := C.STONE_PILE_RADIUS) -> int:
	var best := -1
	var bd := radius
	for i in pos.size():
		var d: float = p.distance_to(pos[i])
		if d <= bd:
			bd = d
			best = i
	return best
