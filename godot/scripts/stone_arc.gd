class_name StoneArc
extends RefCounted
## 돌 궤적: 원작 server/map.js의 stoneLaunch / stoneArc를 그대로 옮겼다.
## 서버와 같은 식이라 온라인에서 내 화면의 예상 궤도와 서버 판정이 같다.

const SPEED := 15.5
const G := 16.0
const LIFT := 0.18
const DT := 1.0 / 60.0
const MAX_T := 3.5
const GHOST_R := 0.8
const GHOST_H := 2.6

static func launch(x: float, y: float, eye: float, yaw: float, pitch: float) -> Dictionary:
	var a := clampf(pitch + LIFT, -0.7, 1.15)
	var fx := -sin(yaw)
	var fy := -cos(yaw)
	var c := cos(a)
	var rx := cos(yaw)
	var ry := -sin(yaw)
	return {"x": x + fx * 0.35 + rx * 0.3, "y": y + fy * 0.35 + ry * 0.3, "h": maxf(0.6, eye - 0.25),
		"vx": fx * c * SPEED, "vy": fy * c * SPEED, "vh": sin(a) * SPEED}

static func _blocked(x: float, y: float, h: float, col: MapCol) -> bool:
	if x < 0.5 or y < 0.5 or x > 119.5 or y > 119.5:
		return true
	for c in col.circles:
		if h < float(c.get("top", 9.0)) and (x - c["x"]) * (x - c["x"]) + (y - c["y"]) * (y - c["y"]) < c["r"] * c["r"]:
			return true
	for q in col.rects:
		if h < float(q.get("top", 5.0)) and x > q["x0"] and x < q["x1"] and y > q["y0"] and y < q["y1"]:
			return true
	for s in col.segs:
		if h >= float(s.get("top", 2.5)):
			continue
		var r := MapCol.dist_to_seg(x, y, s["ax"], s["ay"], s["bx"], s["by"])
		if r[0] < s["h"] + 0.08:
			return true
	return false

## 점 목록 [x, y, h, t]와 끝점 {x, y, t, wall}
static func arc(L: Dictionary, col: MapCol) -> Dictionary:
	var x: float = L["x"]
	var y: float = L["y"]
	var h: float = L["h"]
	var vx: float = L["vx"]
	var vy: float = L["vy"]
	var vh: float = L["vh"]
	var pts: Array = [[x, y, h, 0.0]]
	var t := 0.0
	var wall := false
	while t < MAX_T:
		var nx := x + vx * DT
		var ny := y + vy * DT
		vh -= G * DT
		var nh := h + vh * DT
		t += DT
		if nh <= 0.0:
			var k := h / maxf(1e-6, h - nh)
			x += (nx - x) * k
			y += (ny - y) * k
			h = 0.0
			t -= DT * (1.0 - k)
			pts.append([x, y, 0.0, t])
			break
		if _blocked(nx, ny, nh, col):
			wall = true
			var fall := sqrt(2.0 * h / G)
			var steps := maxi(1, int(ceil(fall / DT)))
			for i in range(1, steps + 1):
				var tt := fall * i / steps
				pts.append([x, y, maxf(0.0, h - 0.5 * G * tt * tt), t + tt])
			t += fall
			h = 0.0
			break
		x = nx
		y = ny
		h = nh
		pts.append([x, y, h, t])
	return {"pts": pts, "end": {"x": x, "y": y, "t": t, "wall": wall}}
