class_name MapCol
## 원작 server/map.js의 resolveMove를 그대로 옮긴 2D 충돌.
## 서버(호스트)와 화면이 같은 계산을 쓰도록 물리 엔진 대신 이것으로 움직인다.

var MAP_SIZE := 120.0   # 이 맵의 한 변(m)
var N := 120           # 1m 격자 칸 수(한 변)

var circles: Array = []
var rects: Array = []
var segs: Array = []
var stream_pts: Array = []
var stream_w := 5.2
var _base_circles: Array = []

func set_forest(trees: Array) -> void:
	circles = _base_circles.duplicate()
	for t in trees:
		circles.append({"x": t["x"], "y": t["y"], "r": 0.5, "ghost": true, "top": 9})
	_cells_h = PackedByteArray()
	_cells_g = PackedByteArray()

func _init(sem: Dictionary) -> void:
	MAP_SIZE = Geo.map_size(sem)
	N = ceili(MAP_SIZE)
	var c: Dictionary = sem["colliders"]
	# 북쪽 숲 나무(시드마다 다름)는 빼 두고 set_forest로 넣는다
	var base_trees := Forest.generate(sem, 1)
	circles = []
	for ci in c["circles"]:
		var is_forest := false
		for t in base_trees:
			if absf(t["x"] - ci["x"]) < 0.001 and absf(t["y"] - ci["y"]) < 0.001:
				is_forest = true
		if not is_forest:
			circles.append(ci)
	_base_circles = circles.duplicate()
	set_forest(base_trees)
	rects = c["rects"]
	segs = c["segs"]
	stream_pts = sem["stream"]["points"]
	stream_w = sem["stream"]["width"]

func stream_x_at(y: float) -> float:
	var p := stream_pts
	if y <= p[0][1]:
		return p[0][0]
	for i in p.size() - 1:
		var x0: float = p[i][0]
		var y0: float = p[i][1]
		var x1: float = p[i + 1][0]
		var y1: float = p[i + 1][1]
		if y >= y0 and y <= y1:
			return x0 + (x1 - x0) * (y - y0) / (y1 - y0)
	return p[p.size() - 1][0]

static func dist_to_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> Array:
	var dx := bx - ax
	var dy := by - ay
	var l2 := dx * dx + dy * dy
	var t := 0.0
	if l2 > 0.0:
		t = clampf(((px - ax) * dx + (py - ay) * dy) / l2, 0.0, 1.0)
	var cx := ax + dx * t
	var cy := ay + dy * t
	return [sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy)), cx, cy]

## ghost: 창귀면 담장(ghost=false인 것)을 통과한다
func resolve(pos: Vector2, r: float, ghost: bool) -> Vector2:
	var x := pos.x
	var y := pos.y
	for _iter in 3:
		for c in circles:
			if ghost and not c["ghost"]:
				continue
			var dx: float = x - c["x"]
			var dy: float = y - c["y"]
			var mn: float = c["r"] + r
			var d2 := dx * dx + dy * dy
			if d2 < mn * mn:
				var d := sqrt(d2)
				if d < 0.0001:
					d = 0.0001
				x = c["x"] + dx / d * mn
				y = c["y"] + dy / d * mn
		for q in rects:
			if ghost and not q["ghost"]:
				continue
			var cx := clampf(x, q["x0"], q["x1"])
			var cy := clampf(y, q["y0"], q["y1"])
			var dx := x - cx
			var dy := y - cy
			var d2 := dx * dx + dy * dy
			if d2 == 0.0:
				var opts := [[x - q["x0"], -1, 0], [q["x1"] - x, 1, 0], [y - q["y0"], 0, -1], [q["y1"] - y, 0, 1]]
				opts.sort_custom(func(a, b): return a[0] < b[0])
				var o: Array = opts[0]
				x += o[1] * (o[0] + r)
				y += o[2] * (o[0] + r)
			elif d2 < r * r:
				var d := sqrt(d2)
				x = cx + dx / d * r
				y = cy + dy / d * r
		for s in segs:
			if ghost and not s["ghost"]:
				continue
			var res := dist_to_seg(x, y, s["ax"], s["ay"], s["bx"], s["by"])
			var mn: float = s["h"] + r
			if res[0] < mn:
				var d: float = res[0]
				var nx: float
				var ny: float
				if d < 0.00001:
					nx = -(s["by"] - s["ay"])
					ny = s["bx"] - s["ax"]
					var L := sqrt(nx * nx + ny * ny)
					nx /= L
					ny /= L
				else:
					nx = (x - res[1]) / d
					ny = (y - res[2]) / d
				x = res[1] + nx * mn
				y = res[2] + ny * mn
		var sx := stream_x_at(maxf(y, stream_pts[0][1])) - stream_w / 2.0 - r
		if x > sx:
			x = sx
		x = clampf(x, r, MAP_SIZE - r)
		y = clampf(y, r, MAP_SIZE - r)
	return Vector2(x, y)

## 한 점이 막혀 있는지(길찾기 격자용)
func blocked(x: float, y: float, r: float, ghost: bool) -> bool:
	var p := resolve(Vector2(x, y), r, ghost)
	return p.distance_to(Vector2(x, y)) > 0.05

## 두 점 사이 시야가 막혔는지(집, 담, 나무 줄기). 높이는 따지지 않는다.
func los_blocked(a: Vector2, b: Vector2, include_walls := true) -> bool:
	for q in rects:
		if q["top"] < 1.0:
			continue
		if _seg_rect(a, b, q):
			return true
	if include_walls:
		for s in segs:
			if s["top"] < 1.5:
				continue
			if Geometry2D.segment_intersects_segment(a, b, Vector2(s["ax"], s["ay"]), Vector2(s["bx"], s["by"])) != null:
				return true
	return false

func _seg_rect(a: Vector2, b: Vector2, q: Dictionary) -> bool:
	var r := Rect2(q["x0"], q["y0"], q["x1"] - q["x0"], q["y1"] - q["y0"])
	if r.has_point(a) or r.has_point(b):
		return true
	var c := [Vector2(r.position.x, r.position.y), Vector2(r.end.x, r.position.y), Vector2(r.end.x, r.end.y), Vector2(r.position.x, r.end.y)]
	for i in 4:
		if Geometry2D.segment_intersects_segment(a, b, c[i], c[(i + 1) % 4]) != null:
			return true
	return false

## 1m 격자 막힘 캐시(사람 기준, 길찾기와 풀 심기에 쓴다)
static var _cells_h := PackedByteArray()
static var _cells_g := PackedByteArray()

func cells(ghost: bool) -> PackedByteArray:
	var c := _cells_g if ghost else _cells_h
	if c.is_empty():
		c = _raster_cells(0.45, ghost)
		if ghost:
			_cells_g = c
		else:
			_cells_h = c
	return c

## blocked()를 칸마다 부르면(1만 4천 번 × 충돌체 전부) 시작이 1초 넘게 걸려서,
## 충돌체마다 둘레 칸만 칠한다. 판정은 blocked()와 같다(0.05m 넘게 밀려나면 막힘).
func _raster_cells(r: float, ghost: bool) -> PackedByteArray:
	const EPS := 0.05
	var c := PackedByteArray()
	var n := N
	c.resize(n * n)
	c.fill(0)
	var mark := func(x0: float, y0: float, x1: float, y1: float, test: Callable) -> void:
		for yi in range(maxi(0, floori(y0 - 0.5)), mini(n - 1, ceili(y1 - 0.5)) + 1):
			for xi in range(maxi(0, floori(x0 - 0.5)), mini(n - 1, ceili(x1 - 0.5)) + 1):
				if c[yi * n + xi] == 0 and test.call(xi + 0.5, yi + 0.5):
					c[yi * n + xi] = 1
	for ci in circles:
		if ghost and not ci["ghost"]:
			continue
		var cx: float = ci["x"]
		var cy: float = ci["y"]
		var mn: float = ci["r"] + r - EPS
		if mn <= 0.0:
			continue
		mark.call(cx - mn, cy - mn, cx + mn, cy + mn, func(x, y): return (x - cx) * (x - cx) + (y - cy) * (y - cy) < mn * mn)
	for q in rects:
		if ghost and not q["ghost"]:
			continue
		var qx0: float = q["x0"]
		var qy0: float = q["y0"]
		var qx1: float = q["x1"]
		var qy1: float = q["y1"]
		var m := r - EPS
		mark.call(qx0 - m, qy0 - m, qx1 + m, qy1 + m, func(x, y):
			var dx: float = x - clampf(x, qx0, qx1)
			var dy: float = y - clampf(y, qy0, qy1)
			return dx * dx + dy * dy < m * m or (dx == 0.0 and dy == 0.0))
	for sg in segs:
		if ghost and not sg["ghost"]:
			continue
		var ax: float = sg["ax"]
		var ay: float = sg["ay"]
		var bx: float = sg["bx"]
		var by: float = sg["by"]
		var mn: float = sg["h"] + r - EPS
		mark.call(minf(ax, bx) - mn, minf(ay, by) - mn, maxf(ax, bx) + mn, maxf(ay, by) + mn, func(x, y): return dist_to_seg(x, y, ax, ay, bx, by)[0] < mn)
	# 개울과 지도 가장자리
	for yi in n:
		var sx := stream_x_at(maxf(yi + 0.5, stream_pts[0][1])) - stream_w / 2.0 - r
		for xi in n:
			var x := xi + 0.5
			var y := yi + 0.5
			if x > sx + EPS or x < r - EPS or y < r - EPS or x > MAP_SIZE - r + EPS or y > MAP_SIZE - r + EPS:
				c[yi * n + xi] = 1
	return c

func solid_cell(x: float, y: float) -> bool:
	var xi := int(x)
	var yi := int(y)
	if xi < 0 or yi < 0 or xi >= N or yi >= N:
		return true
	return cells(false)[yi * N + xi] == 1
