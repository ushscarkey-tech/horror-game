extends Node
## 자동 시험용: boot 뒤 main이 뜨면 규칙 값과 맵 출처를 찍고 끝낸다.
## GMG_SERVER=ws://localhost:PORT/ws godot --headless --path . (boot.tscn) 와 함께 GMG_CHECK=1
func _ready() -> void:
	await get_tree().create_timer(1.0).timeout
	var C = load("res://scripts/config.gd")
	print("[check] SPEED_WALK=%s ROUND_SECONDS_SOLO=%s GEUMJUL=%s SAB_COOLDOWN_S=%s src=%s build=%d probe=%s" % [C.SPEED_WALK, C.ROUND_SECONDS_SOLO, C.GEUMJUL, C.SAB_COOLDOWN_S, RemoteData.source, RemoteData.active_build, ResourceLoader.exists("res://update_probe.txt") or FileAccess.file_exists("res://update_probe.txt")])
	get_tree().quit()
