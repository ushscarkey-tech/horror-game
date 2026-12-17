extends Control
## 처음 화면 전에 잠깐 도는 곳.
## 1) 전에 받아 둔 새 버전(PCK)이 있으면 먼저 얹는다.
## 2) 서버 /api/godot 에서 규칙 값, 맵, 최신 버전 정보를 받는다(7초 안에 안 오면 지난번 것으로 시작).
## 3) 새 버전이 있으면 바뀐 게임 데이터(PCK, 수 MB)만 받아서 얹는다. 실행 파일(엔진)은 그대로 쓴다.
## 이 파일은 다른 게임 스크립트를 미리 불러오지 않는다(PCK를 얹기 전에 옛 스크립트가 캐시되지 않게).

const DEFAULT_URL := "wss://geumeumgol.onrender.com/ws"
const MAIN_SCENE := "res://scenes/main.tscn"
const UPD_DIR := "user://update/"
const API_TIMEOUT_S := 7.0
const PCK_TIMEOUT_S := 180.0
const BG_TIMEOUT_S := 60.0

var label: Label
var sub: Label
var bar: ProgressBar
var lang := "ko"
var builtin_build := 0
var active_build := 0
var http: HTTPRequest
var skip := false
var downloading := false
var dl_size := 0
var note := ""
var background := false   # 게임이 이미 시작됐고 뒤에서 확인 중

func _ready() -> void:
	var cf := ConfigFile.new()
	var url := DEFAULT_URL
	if cf.load("user://settings.cfg") == OK:
		lang = cf.get_value("g", "lang", "ko")
		url = cf.get_value("g", "url", DEFAULT_URL)
	if OS.get_environment("GMG_SERVER") != "":
		url = OS.get_environment("GMG_SERVER")
	_make_ui()
	builtin_build = int(ProjectSettings.get_setting("geumeumgol/build", 0))
	active_build = builtin_build
	var offline := OS.get_cmdline_user_args().has("--offline") or OS.get_environment("GMG_OFFLINE") == "1"
	var can_patch := not OS.has_feature("editor") and OS.get_environment("GMG_NO_UPDATE") != "1"
	if can_patch:
		_load_cached_pack()
	if offline:
		_finish_offline()
		return
	# 지난번에 받아 둔 데이터가 있으면 기다리지 않고 바로 시작하고, 서버 확인은 뒤에서 한다.
	# (무료 서버가 잠들어 있으면 매번 7초씩 기다려서 시작이 느렸다.) 새 데이터와 새 버전은 다음 실행부터 쓴다.
	var cache: Dictionary = load("res://scripts/remote_data.gd").load_cache()
	if not cache.is_empty() and OS.get_environment("GMG_WAIT_SERVER") != "1":
		_apply(cache, "cache")
		_go_keep_alive()
		background = true
		set_process_input(false)
		var r2 := await _get_json(_http_base(url) + "/api/godot?build=%d" % active_build, BG_TIMEOUT_S)
		if r2.is_empty():
			queue_free()
			return
		load("res://scripts/remote_data.gd").save_cache(JSON.stringify(r2))
		var u2 = r2.get("update")
		if can_patch and typeof(u2) == TYPE_DICTIONARY:
			await _maybe_update(u2, _http_base(url))
		queue_free()
		return
	_set_text(_t("서버에서 최신 정보를 받는 중…", "サーバーから最新情報を受信中…"), _t("Esc: 건너뛰기", "Esc: スキップ"))
	var resp := await _get_json(_http_base(url) + "/api/godot?build=%d" % active_build)
	if resp.is_empty() or skip:
		_finish_offline()
		return
	var upd = resp.get("update")
	if can_patch and typeof(upd) == TYPE_DICTIONARY:
		await _maybe_update(upd, _http_base(url))
	_apply(resp, "server")
	load("res://scripts/remote_data.gd").save_cache(JSON.stringify(resp))
	_go()

## 게임 화면을 띄우되 이 노드는 남겨 두고(숨김) 뒤에서 서버 확인을 마저 한다.
func _go_keep_alive() -> void:
	visible = false
	var main: Node = (load(MAIN_SCENE) as PackedScene).instantiate()
	get_tree().root.add_child.call_deferred(main)
	(func(): get_tree().current_scene = main).call_deferred()

func _input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and e.keycode == KEY_ESCAPE and not downloading:
		skip = true
		if http:
			http.cancel_request()
			http.request_completed.emit(HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray())

func _process(_dt: float) -> void:
	if downloading and http and dl_size > 0:
		bar.value = 100.0 * http.get_downloaded_bytes() / dl_size

# ------------------------------------------------------------------ 흐름
func _finish_offline() -> void:
	var cache: Dictionary = load("res://scripts/remote_data.gd").load_cache()
	if not cache.is_empty():
		_apply(cache, "cache")
	_go()

func _apply(resp: Dictionary, from: String) -> void:
	# 여기서 처음 게임 스크립트를 불러온다(PCK를 다 얹은 뒤).
	var rd = load("res://scripts/remote_data.gd")
	rd.apply(resp, from)
	rd.active_build = active_build
	if note != "":
		rd.update_note = note

func _go() -> void:
	var rd = load("res://scripts/remote_data.gd")
	rd.active_build = active_build
	if note != "":
		rd.update_note = note
	get_tree().change_scene_to_file.call_deferred(MAIN_SCENE)

# ------------------------------------------------------------------ 버전
func _engine_ok(m: Dictionary) -> bool:
	var v := Engine.get_version_info()
	return str(m.get("engine", "")) == "%d.%d" % [v["major"], v["minor"]]

func _load_cached_pack() -> void:
	var mp := UPD_DIR + "manifest.json"
	if not FileAccess.file_exists(mp):
		return
	var m = JSON.parse_string(FileAccess.get_file_as_string(mp))
	if typeof(m) != TYPE_DICTIONARY:
		return
	var b := int(m.get("build", 0))
	var path := UPD_DIR + str(m.get("file", ""))
	if b <= builtin_build or not _engine_ok(m) or not FileAccess.file_exists(path):
		return
	if FileAccess.get_sha256(path) != str(m.get("sha256", "")):
		return
	_remove_old_packs(str(m.get("file", "")))
	if ProjectSettings.load_resource_pack(path, true):
		active_build = b
		print("[update] cached build %d loaded" % b)

func _remove_old_packs(keep: String) -> void:
	var dir := DirAccess.open(UPD_DIR)
	if dir == null:
		return
	for f in dir.get_files():
		if f.begins_with("game-") and f.ends_with(".pck") and f != keep:
			dir.remove(f)

func _maybe_update(upd: Dictionary, base: String) -> void:
	var b := int(upd.get("build", 0))
	if b < active_build and active_build > builtin_build:
		# 서버가 예전 버전으로 되돌렸다: 받아 둔 PCK를 지워 다음 실행부터 서버 버전에 맞춘다
		DirAccess.remove_absolute(UPD_DIR + "manifest.json")
		note = _t("서버가 이전 버전으로 돌아갔어요. 다시 실행하면 맞춰집니다.", "サーバーが以前のバージョンに戻りました。再起動で合わせます。")
		return
	if b <= active_build:
		return
	if not _engine_ok(upd):
		note = _t("새 실행 파일이 나왔어요. 다시 내려받아 주세요.", "新しい実行ファイルがあります。ダウンロードし直してください。")
		return
	var file := "game-%d.pck" % b
	var url := str(upd.get("pck", ""))
	if url == "":
		return
	if url.begins_with("/"):
		url = base + url
	dl_size = int(upd.get("size", 0))
	_set_text(_t("새 버전 받는 중… (%.1f MB)", "新バージョンを受信中… (%.1f MB)") % (dl_size / 1048576.0), "")
	bar.visible = not background
	DirAccess.make_dir_recursive_absolute(UPD_DIR)
	var part := UPD_DIR + file + ".part"
	http = HTTPRequest.new()
	http.timeout = PCK_TIMEOUT_S
	http.use_threads = true
	http.download_file = part
	add_child(http)
	downloading = true
	var err := http.request(url)
	var res: Array = [HTTPRequest.RESULT_CANT_CONNECT, 0]
	if err == OK:
		res = await http.request_completed
	downloading = false
	http.queue_free()
	http = null
	bar.visible = false
	if res[0] != HTTPRequest.RESULT_SUCCESS or res[1] != 200:
		DirAccess.remove_absolute(part)
		return
	if FileAccess.get_sha256(part) != str(upd.get("sha256", "")):
		push_warning("[update] sha256 mismatch")
		DirAccess.remove_absolute(part)
		return
	var dir := DirAccess.open(UPD_DIR)
	if dir.file_exists(file):
		dir.remove(file)
	dir.rename(file + ".part", file)
	# 예전 PCK 정리(게임이 이미 돌고 있으면 지금 얹혀 있는 PCK는 못 지우니 다음 실행 때 지운다)
	if not background:
		_remove_old_packs(file)
	var man := {"build": b, "engine": upd["engine"], "file": file, "sha256": upd["sha256"]}
	var fw := FileAccess.open(UPD_DIR + "manifest.json", FileAccess.WRITE)
	fw.store_string(JSON.stringify(man))
	fw.close()
	if background:
		print("[update] build %d downloaded, used from next launch" % b)
		return
	if ProjectSettings.load_resource_pack(UPD_DIR + file, true):
		active_build = b
		var notes = upd.get("notes", {})
		var nt := str(notes.get(lang, notes.get("ko", ""))) if typeof(notes) == TYPE_DICTIONARY else ""
		note = _t("새 버전 %d 적용됨", "新バージョン %d 適用") % b + ("" if nt == "" else ": " + nt)
		print("[update] build %d downloaded and loaded" % b)

# ------------------------------------------------------------------ 통신
func _http_base(ws_url: String) -> String:
	var u := ws_url.strip_edges()
	if u == "":
		u = DEFAULT_URL
	if u.begins_with("wss://"):
		u = "https://" + u.substr(6)
	elif u.begins_with("ws://"):
		u = "http://" + u.substr(5)
	elif not u.begins_with("http"):
		u = "http://" + u
		if u.count(":") < 2:
			u += ":3000"
	if u.ends_with("/ws"):
		u = u.substr(0, u.length() - 3)
	return u.rstrip("/")

func _get_json(url: String, timeout := API_TIMEOUT_S) -> Dictionary:
	http = HTTPRequest.new()
	http.timeout = timeout
	add_child(http)
	var res: Array = [HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray()]
	if http.request(url) == OK:
		res = await http.request_completed
	http.queue_free()
	http = null
	if res[0] != HTTPRequest.RESULT_SUCCESS or res[1] != 200:
		print("[remote] %s failed (%s, %s)" % [url, res[0], res[1]])
		return {}
	var d = JSON.parse_string((res[3] as PackedByteArray).get_string_from_utf8())
	return d if typeof(d) == TYPE_DICTIONARY else {}

# ------------------------------------------------------------------ 화면
func _t(ko: String, ja: String) -> String:
	return ja if lang == "ja" else ko

func _make_ui() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.color = Color(0.02, 0.02, 0.03)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	var box := VBoxContainer.new()
	box.set_anchors_preset(Control.PRESET_CENTER)
	box.custom_minimum_size = Vector2(640, 0)
	box.position = Vector2(-320, -40)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	add_child(box)
	label = Label.new()
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", 26)
	label.add_theme_color_override("font_color", Color(0.85, 0.8, 0.7))
	box.add_child(label)
	bar = ProgressBar.new()
	bar.custom_minimum_size = Vector2(640, 14)
	bar.visible = false
	box.add_child(bar)
	sub = Label.new()
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.add_theme_font_size_override("font_size", 16)
	sub.add_theme_color_override("font_color", Color(0.5, 0.48, 0.44))
	box.add_child(sub)
	_set_text("그믐골 晦谷", "")

func _set_text(a: String, b: String) -> void:
	label.text = a
	sub.text = b
