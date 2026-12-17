class_name Forest
## 원작 map.js의 mulberry32와 generateForestTrees를 그대로 옮겼다.
## 판마다 시드가 달라 북쪽 숲 나무 자리가 바뀌므로, 웹과 같은 자리에 나무를 세우려면 같은 계산이 필요하다.
## 맵이 크면(배율 s) 나무 수는 s², 숲 띠와 창귀 출발 빈터는 s배(웹판 map.js와 같다).

const M32 := 0xFFFFFFFF
const EDGE_TREES := [[3, 30], [4, 54], [3, 66], [2, 92], [5, 108], [3, 116], [118, 52], [118, 96],
	[100, 116], [74, 116], [40, 118], [14, 112], [104, 28], [6, 26], [118, 70]]

static func imul(a: int, b: int) -> int:
	a &= M32
	b &= M32
	var lo := (a * (b & 0xFFFF)) & M32
	var hi := ((a * (b >> 16)) & 0xFFFF) << 16
	return (lo + hi) & M32

class Rnd:
	var a := 0
	func _init(seed: int) -> void:
		a = seed & 0xFFFFFFFF
	func next() -> float:
		a = (a + 0x6D2B79F5) & 0xFFFFFFFF
		var t := a
		t = Forest.imul(t ^ (t >> 15), t | 1)
		t = (t ^ ((t + Forest.imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
		return float((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

static func is_edge(x: float, y: float) -> bool:
	for e in EDGE_TREES:
		if absf(e[0] - x) < 0.01 and absf(e[1] - y) < 0.01:
			return true
	return false

static func generate(sem: Dictionary, seed: int) -> Array:
	var rnd := Rnd.new((seed ^ 0x51ed270b) & M32)
	var poly: Array = sem["ground"]["forest_north"]["polygon"]
	var blockers := []
	for b in sem["bushes"]:
		blockers.append([b["x"], b["y"], b["spread"] + 1.0])
	for h in sem["haystacks"]:
		blockers.append([h["x"], h["y"], 2.2])
	var fpaths := []
	for p in sem["paths"]:
		if p["forest_path"]:
			fpaths.append(p["points"])
	var L := Geo.map_size(sem)
	var s := L / 120.0
	var want := int(sem.get("forest_tree_count", 30))
	var max_tries := roundi(8000.0 * s * s)
	var trees := []
	var tries := 0
	while tries < max_tries and trees.size() < want:
		tries += 1
		var x := 1.0 + rnd.next() * (L - 2.0)
		var y := 0.5 + rnd.next() * 21.5 * s
		if not Geo.in_poly(Vector2(x, y), poly):
			continue
		var bad := false
		for c in sem["caves"]:
			if Vector2(x, y).distance_to(Vector2(c["x"], c["y"])) < 9.0:
				bad = true
		if bad:
			continue
		if x >= 54.0 * s and x <= 78.0 * s and y >= 8.0 * s and y <= 17.0 * s:
			continue
		for pts in fpaths:
			for k in pts.size() - 1:
				if Geo.seg_dist(Vector2(x, y), Vector2(pts[k][0], pts[k][1]), Vector2(pts[k + 1][0], pts[k + 1][1])) < 2.0 + 1.2:
					bad = true
		if bad:
			continue
		for t in trees:
			if Vector2(t["x"], t["y"]).distance_to(Vector2(x, y)) < 5.0:
				bad = true
		if bad:
			continue
		for b in blockers:
			if Vector2(b[0], b[1]).distance_to(Vector2(x, y)) < b[2]:
				bad = true
		if bad:
			continue
		var ts := 0.8 + rnd.next() * 0.5
		var r := rnd.next()
		trees.append({"x": x, "y": y, "s": ts, "r": r})
	return trees
