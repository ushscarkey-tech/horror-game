extends SceneTree
## 같이 하기 결말 시험: 서버 'end' 메시지를 넣고, 역할과 상관없이 제목이 서버 winner와 같은지 본다.
## 그리고 갇힌 동안 심장 소리가 꺼지는지 본다.
## 실행: godot --headless --path . -s res://tests/end_test.gd
var main
var fails := 0
func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func _ok(c: bool, what: String) -> void:
	print("  %s %s" % ["ok  " if c else "FAIL", what])
	if not c: fails += 1

func _run() -> void:
	await process_frame
	var on: Online = main.online
	for role in ["human", "ghost"]:
		for winner in ["human", "ghost"]:
			on.in_match = true
			on.role = role
			on._end({"t": "end", "winner": winner, "reason": "ritual" if winner == "human" else "allCaught", "stats": {}})
			var want := I18n.t("result_win" if winner == "human" else "result_lose")
			_ok(main.hud.end_title.text == want, "%s 화면, %s 승리 -> 제목 '%s'" % [role, winner, main.hud.end_title.text])
			_ok(main.hud.end_text.text.begins_with(I18n.t("my_team_won" if role == winner else "my_team_lost")), "  내 편 결과 줄")
	# 갇힘: 심장 소리 끔
	on.in_match = true
	on.ended = false
	on.role = "human"
	on.last_snap = {"players": [], "tools": [], "intro": 0, "wake": 0, "me": {}}
	var a := Avatar.new()
	main.add_child(a)
	a.setup("g1", "G", "ghost", false)
	a.has_pos = true
	a.position = main.player.position + Vector3(2, 0, 0)
	on.avatars["g1"] = a
	main.mode = "net"
	on.jailed = false
	for i in 30:
		on.process(1.0 / 30.0)
	_ok(main.sfx.heart.playing, "창귀가 가까우면 심장 소리")
	on.jailed = true
	on.process(1.0 / 30.0)
	_ok(not main.sfx.heart.playing, "갇히면 심장 소리 꺼짐")
	print("ALL OK" if fails == 0 else "FAILED %d" % fails)
	quit()
