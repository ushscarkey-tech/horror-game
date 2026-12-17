
extends Node
## 게임 중에 새 버전(PCK)을 다시 확인해서 받아 둔다(다음 실행부터 적용).
## 시작 화면(boot.gd)은 서버를 60초만 기다리는데, 무료 서버가 잠들어 있으면 깨는 데 그보다 오래 걸려
## 새 버전을 계속 못 받는 일이 있었다. 이 노드는 PCK에 들어 있어서 실행 파일을 바꾸지 않아도 고쳐진다.
## 받은 파일과 manifest.json 형식은 boot.gd와 같아서, 다음 실행 때 boot.gd가 그대로 얹는다.

const UPD_DIR := "user://update/"
const DEFAULT_URL := "wss://geumeumgol.onrender.com/ws"
const FIRST_WAIT_S := 25.0     # boot.gd의 뒤 확인과 겹치지 않게 조금 기다린다
const RETRY_S := 30.0
const TRIES := 12
const API_TIMEOUT_S := 90.0
const PCK_TIMEOUT_S := 300.0

var main: Node
var http: HTTPRequest

func _ready() -> void:
	if (OS.has_feature("editor") and OS.get_environment("GMG_TEST_LATE") != "1") or OS.get_environment("GMG_NO_UPDATE") == "1" or OS.get_environment("GMG_OFFLINE") == "1" \
			or OS.get_cmdline_user_args().has("--offline"):
		return
	_run()

func _run() -> void:
	await get_tree().create_timer(1.0 if OS.get_environment("GMG_TEST_LATE") == "1" else FIRST_WAIT_S).timeout
	for i in TRIES:
		var resp := await _get_json(_base() + "/api/godot?build=%d&late=1" % _have_build())
		if not resp.is_empty():
			RemoteData.save_cache(JSON.stringify(resp))
			var upd = resp.get("update")
			if typeof(upd) == TYPE_DICTIONARY:
				await _maybe_download(upd)
			return
		await get_tree().create_timer(RETRY_S).timeout

## 지금 돌아가는 빌드와 이미 받아 둔 빌드 중 큰 것
func _have_build() -> int:
	var b: int = RemoteData.active_build if RemoteData.active_build > 0 else int(ProjectSettings.get_setting("geumeumgol/build", 0))
	var mp := UPD_DIR + "manifest.json"
	if FileAccess.file_exists(mp):
		var m = JSON.parse_string(FileAccess.get_file_as_string(mp))
		if typeof(m) == TYPE_DICTIONARY and FileAccess.file_exists(UPD_DIR + str(m.get("file", ""))):
			b = maxi(b, int(m.get("build", 0)))
	return b

func _maybe_download(upd: Dictionary) -> void:
	var b := int(upd.get("build", 0))
	if b <= _have_build():
		return
	var v := Engine.get_version_info()
	if str(upd.get("engine", "")) != "%d.%d" % [v["major"], v["minor"]]:
		return
	var url := str(upd.get("pck", ""))
	if url == "":
		return
	if url.begins_with("/"):
		url = _base() + url
	var file := "game-%d.pck" % b
	var part := UPD_DIR + file + ".late"
	DirAccess.make_dir_recursive_absolute(UPD_DIR)
	http = HTTPRequest.new()
	http.timeout = PCK_TIMEOUT_S
	http.use_threads = true
	http.download_file = part
	add_child(http)
	var res: Array = [HTTPRequest.RESULT_CANT_CONNECT, 0]
	if http.request(url) == OK:
		res = await http.request_completed
	http.queue_free()
	http = null
	if res[0] != HTTPRequest.RESULT_SUCCESS or res[1] != 200 or FileAccess.get_sha256(part) != str(upd.get("sha256", "")):
		DirAccess.remove_absolute(part)
		return
	# 그사이 시작 화면 쪽이 같은 빌드를 받아 두었으면 그것을 쓴다
	if b <= _have_build():
		DirAccess.remove_absolute(part)
		return
	var dir := DirAccess.open(UPD_DIR)
	if dir.file_exists(file):
		dir.remove(file)
	dir.rename(file + ".late", file)
	var fw := FileAccess.open(UPD_DIR + "manifest.json", FileAccess.WRITE)
	fw.store_string(JSON.stringify({"build": b, "engine": upd["engine"], "file": file, "sha256": upd["sha256"]}))
	fw.close()
	print("[update] build %d downloaded in game, used from next launch" % b)
	var msg := I18n.t("update_ready") % b
	RemoteData.update_note = msg
	if main and main.get("hud"):
		main.hud.show_msg(msg, 8.0)
		var ver: Label = main.hud.title_ui.get_node_or_null("Version")
		if ver:
			ver.text = msg + "\n" + ver.text

func _base() -> String:
	var url := DEFAULT_URL
	var cf := ConfigFile.new()
	if cf.load("user://settings.cfg") == OK:
		url = str(cf.get_value("g", "url", DEFAULT_URL))
	if OS.get_environment("GMG_SERVER") != "":
		url = OS.get_environment("GMG_SERVER")
	var u := url.strip_edges()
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

func _get_json(url: String) -> Dictionary:
	http = HTTPRequest.new()
	http.timeout = API_TIMEOUT_S
	add_child(http)
	var res: Array = [HTTPRequest.RESULT_CANT_CONNECT, 0, PackedStringArray(), PackedByteArray()]
	if http.request(url) == OK:
		res = await http.request_completed
	http.queue_free()
	http = null
	if res[0] != HTTPRequest.RESULT_SUCCESS or res[1] != 200:
		return {}
	var d = JSON.parse_string((res[3] as PackedByteArray).get_string_from_utf8())
	return d if typeof(d) == TYPE_DICTIONARY else {}
