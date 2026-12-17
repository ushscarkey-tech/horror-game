extends SceneTree
## 처음 설정(언어·안내·소리) 시험: 버튼을 눌러 언어가 바뀌고, 소리 값이 버스와 settings.cfg에 들어가는지
func _init() -> void:
	var main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	await process_frame
	var su: SetupUI = main.hud.setup_ui
	var ok := true
	main.hud.btns["settings"].pressed.emit()
	ok = ok and su.visible and su.step == 0
	main.hud.btns["setup_lang_ja"].pressed.emit()
	ok = ok and I18n.lang == "ja" and su.step == 1
	ok = ok and main.hud.btns["solo"].text == I18n.t("solo") and su.next_btn.text == "次へ"
	su.next_btn.pressed.emit()
	ok = ok and su.step == 2 and su.next_btn.text == "はじめる"
	su.out_btns["speakers"].pressed.emit()
	su.vol_master.value = 0.5
	su.vol_amb.value = 0.25
	var amb_i := AudioServer.get_bus_index("Amb")
	ok = ok and amb_i > 0 and is_equal_approx(db_to_linear(AudioServer.get_bus_volume_db(amb_i)), 0.25)
	ok = ok and is_equal_approx(db_to_linear(AudioServer.get_bus_volume_db(0)), 0.5)
	ok = ok and main.sfx.ambient.bus == "Amb" and main.sfx.breath.panning_strength < 0.7
	su.test_btns["left"].pressed.emit()
	su.next_btn.pressed.emit()
	ok = ok and not su.visible and main.setup_done
	var cf := ConfigFile.new()
	cf.load("user://settings.cfg")
	ok = ok and cf.get_value("g", "lang") == "ja" and cf.get_value("g", "out") == "speakers" and is_equal_approx(cf.get_value("g", "vol_amb"), 0.25) and cf.get_value("g", "setup_done") == true
	print("SETUP_TEST ", "OK" if ok else "FAIL", " lang=", I18n.lang, " step=", su.step, " cfg=", cf.encode_to_text().replace("\n", " "))
	# 원래대로
	su.out_btns["phones"].pressed.emit()
	su.vol_master.value = 0.8
	su.vol_amb.value = 0.7
	I18n.lang = "ko"
	main._save_settings()
	quit()
