extends SceneTree
func _init() -> void:
	var main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	await process_frame
	main.online.open_ui()
	await process_frame
	await process_frame
	var l: LobbyUI = main.hud.lobby
	print("lobby ", l.get_global_rect(), " root ", main.hud.root.get_global_rect(), " box ", l.connect_box.get_global_rect(), " title ", main.hud.title_ui.get_global_rect())
	quit()
