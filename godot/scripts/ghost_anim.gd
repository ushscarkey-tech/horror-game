class_name GhostAnim
extends Node3D
## 창귀 몸짓: 고개가 가끔 툭 꺾이고, 머리카락은 아래로 늘어지고, 팔이 흔들린다. reach(0~1)면 두 팔을 앞으로 뻗는다.

var head: Node3D
var arms: Array = []
var cloth: ShaderMaterial
var locks: ShaderMaterial
var others: Array = []
var reach := 0.0
var t := randf() * 20.0
var tilt := 0.35
var tilt_to := 0.35
var next_twitch := 0.0
var last_a := 1.0

func _process(dt: float) -> void:
	var a = cloth.get_shader_parameter("alpha_mul")
	if a != null and absf(a - last_a) > 0.004:
		last_a = a
		for m in others:
			m.set_shader_parameter("alpha_mul", a)
	if not is_visible_in_tree():
		return
	t += dt
	if t > next_twitch:
		tilt_to = (-1.0 if randf() < 0.5 else 1.0) * randf_range(0.25, 0.7)
		next_twitch = t + randf_range(1.5, 3.5)
	tilt += (tilt_to - tilt) * (1.0 - exp(-dt * 17.0))
	head.basis = Basis.from_euler(Vector3(0.42 + sin(t * 0.7) * 0.05, sin(t * 0.3) * 0.2, tilt), EULER_ORDER_XYZ)
	var q := head.basis.get_rotation_quaternion().inverse().slerp(Quaternion.IDENTITY, 0.22)
	locks.set_shader_parameter("hang", Basis(q))
	for i in arms.size():
		arms[i].rotation.x = sin(t * 0.8 + i * 2.0) * 0.08 + 1.45 * reach
