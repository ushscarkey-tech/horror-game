extends SceneTree
## 갇힌 자리에서 가만히 있을 때 발소리가 나는지 본다
var main
func _init() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	_run.call_deferred()

func _run() -> void:
	await process_frame
	var on: Online = main.online
	var steps := [0]
	var bad := 0
	main.player.footstep.connect(func(_l): steps[0] += 1)
	for c in main.sem["caves"]:
		for k in 12:
			var a := TAU * k / 12.0
			var rr := 1.5 * (k % 3) / 2.0
			main.player.setup(main.col, Vector2(c["x"] + cos(a) * rr, c["y"] + sin(a) * rr))
			main.player.frozen = false
			on.jailed = true
			steps[0] = 0
			var start: Vector2 = main.player.pos2
			main.player.jail_clamp = on._clamp_jail
			for i in 120:
				main.player.step(1.0 / 60.0)
			if steps[0] > 0 or start.distance_to(main.player.pos2) > 0.01: bad += 1
			print("cave (%d,%d) start %s -> %s steps %d speed %.2f" % [c["x"], c["y"], start, main.player.pos2, steps[0], main.player.speed_now])
	print("ALL OK" if bad == 0 else "FAILED %d" % bad)
	quit()
