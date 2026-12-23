class_name Geo
## 좌표 변환과 모양 만들기.
## 게임 좌표: x 동쪽, y 남쪽, h 위. Godot: X = x, Y = h, Z = y (북쪽이 -Z).

static func g(x: float, y: float, h := 0.0) -> Vector3:
	return Vector3(x, h, y)

## 블렌더 좌표 [X, Y, Z] -> Godot
static func b2g(p: Array) -> Vector3:
	return Vector3(p[0], p[2], -p[1])

static func b_basis(r: Array, s: Array) -> Basis:
	# 블렌더 XYZ 오일러 -> Godot 축(X=X, Y=Z, Z=-Y)
	var bx := Basis(Vector3.RIGHT, r[0])
	var by := Basis(Vector3(0, 0, -1), r[1])
	var bz := Basis(Vector3.UP, r[2])
	var rot := bz * by * bx
	return rot * Basis.from_scale(Vector3(s[0], s[2], s[1]))

static func box(size: Vector3) -> BoxMesh:
	var m := BoxMesh.new()
	m.size = size
	return m

## 땅 위 띠(길 등)
static func ribbon(points: Array, width: float, y: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in points.size() - 1:
		var a := Vector3(points[k][0], y, points[k][1])
		var b := Vector3(points[k + 1][0], y, points[k + 1][1])
		var dir := (b - a).normalized()
		var side := Vector3(-dir.z, 0, dir.x) * width * 0.5
		for v in [a - side, b - side, a + side, a + side, b - side, b + side]:
			st.set_normal(Vector3.UP)
			st.set_uv(Vector2(v.x, v.z))
			st.add_vertex(v)
	return st.commit()

## 다각형 안 판정
static func in_poly(p: Vector2, poly: Array) -> bool:
	var inside := false
	var j := poly.size() - 1
	for i in poly.size():
		var a := Vector2(poly[i][0], poly[i][1])
		var b := Vector2(poly[j][0], poly[j][1])
		if ((a.y > p.y) != (b.y > p.y)) and (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x):
			inside = not inside
		j = i
	return inside

static func seg_dist(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var t := clampf((p - a).dot(ab) / maxf(ab.length_squared(), 0.0001), 0.0, 1.0)
	return p.distance_to(a + ab * t)

# ------------------------------------------------------------------ 맵 크기
## 이 맵의 한 변(m). 예전 맵 자료에는 없으면 120.
static func map_size(sem: Dictionary) -> float:
	return float(sem.get("map_size", 120.0))

## 원래 마을(120m) 좌표를 이 맵 크기로 옮긴다(웹판 map.js mapPoint와 같은 계산).
## 담 마당·민가 같은 묶음 안의 점은 묶음째 옮기고, 그 밖은 배율만큼 벌린다.
static func map_point(sem: Dictionary, x: float, y: float) -> Vector2:
	var tf = sem.get("map_transform")
	if typeof(tf) != TYPE_DICTIONARY:
		return Vector2(x, y)
	for g in tf["groups"]:
		if x >= g["x0"] and x <= g["x1"] and y >= g["y0"] and y <= g["y1"]:
			return Vector2(snappedf(x + g["dx"], 0.1), snappedf(y + g["dy"], 0.1))
	var s: float = tf["scale"]
	return Vector2(snappedf(x * s, 0.1), snappedf(y * s, 0.1))

static func map_scale(sem: Dictionary) -> float:
	return map_size(sem) / 120.0
