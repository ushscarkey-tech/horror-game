class_name RemoteData
extends RefCounted
## 서버(/api/godot)에서 받은 규칙과 맵을 들고 있는 곳. boot.gd가 채우고 main.gd가 읽는다.
## 서버에 못 붙으면 지난번에 받아 둔 것(user://remote/), 그것도 없으면 내장 data/map.json을 쓴다.

const CACHE_DIR := "user://remote/"
const BUILTIN_MAP := "res://data/map.json"

static var map_data: Dictionary = {}
static var maps_data: Dictionary = {}   # 다른 맵 크기 {170: 맵, 240: 맵, 290: 맵}
static var source := "builtin"   # server, cache, builtin
static var rules_changed := 0
static var update_note := ""     # 타이틀에 보여 줄 말(새 버전 적용 등)
static var active_build := 0     # 지금 돌아가는 게임 데이터 빌드(0이면 내장)
static var server_ver := ""      # 켤 때 받은 서버 버전(방에 들어갈 때 보내 서버가 바뀌었는지 확인)

## 받은 응답(또는 캐시)을 적용한다.
static func apply(resp: Dictionary, from: String) -> void:
	var C = load("res://scripts/config.gd")
	var n := 0
	if typeof(resp.get("rules")) == TYPE_DICTIONARY:
		n += C.apply_rules(resp["rules"])
	if typeof(resp.get("godot")) == TYPE_DICTIONARY:
		n += C.apply_rules(resp["godot"])
	rules_changed = n
	server_ver = str(resp.get("ver", ""))
	var m = resp.get("map")
	if typeof(m) == TYPE_DICTIONARY and _map_ok(m):
		map_data = m
		source = from
	else:
		source = "builtin" if map_data.is_empty() else source
	var ms = resp.get("maps")
	if typeof(ms) == TYPE_DICTIONARY:
		for k in ms:
			if typeof(ms[k]) == TYPE_DICTIONARY and _map_ok(ms[k]):
				maps_data[int(k)] = ms[k]
	print("[remote] from=%s rules_changed=%d map=%s" % [from, n, source])

## 내장 맵과 같은 모양인지 본다(필요한 키가 다 있어야 쓴다).
static func _map_ok(m: Dictionary) -> bool:
	if typeof(m.get("semantic")) != TYPE_DICTIONARY or typeof(m.get("instanced")) != TYPE_DICTIONARY:
		return false
	var base := _builtin()
	for k in base["semantic"]:
		if not m["semantic"].has(k):
			return false
	for k in base["instanced"]:
		if not m["instanced"].has(k):
			return false
	return true

static func _builtin() -> Dictionary:
	var f := FileAccess.open(BUILTIN_MAP, FileAccess.READ)
	return JSON.parse_string(f.get_as_text())

## main.gd가 쓰는 맵. size는 한 변(m): 120(원래 마을), 170, 240, 290.
## 서버에서 받은 것이 없으면 내장 data/map_<크기>.json, 그것도 없으면 120m.
static func get_map(size := 120) -> Dictionary:
	if size != 120:
		if maps_data.has(size):
			return maps_data[size]
		var f := "res://data/map_%d.json" % size
		if FileAccess.file_exists(f):
			var d = JSON.parse_string(FileAccess.get_file_as_string(f))
			if typeof(d) == TYPE_DICTIONARY:
				maps_data[size] = d
				return d
	if map_data.is_empty():
		return _builtin()
	return map_data

## 고를 수 있는 맵 크기
const SIZES := [120, 170, 240, 290]

static func save_cache(text: String) -> void:
	DirAccess.make_dir_recursive_absolute(CACHE_DIR)
	var f := FileAccess.open(CACHE_DIR + "data.json", FileAccess.WRITE)
	if f:
		f.store_string(text)

static func load_cache() -> Dictionary:
	if not FileAccess.file_exists(CACHE_DIR + "data.json"):
		return {}
	var d = JSON.parse_string(FileAccess.get_file_as_string(CACHE_DIR + "data.json"))
	return d if typeof(d) == TYPE_DICTIONARY else {}

## 방 만들기·들어가기에 붙여 보낼 버전 정보(서버가 낡은 PC판이면 알려 준다)
static func join_info() -> Dictionary:
	var b: int = active_build if active_build > 0 else int(ProjectSettings.get_setting("geumeumgol/build", 0))
	var d := {"gb": b}
	if server_ver != "":
		d["sv"] = server_ver
	return d
