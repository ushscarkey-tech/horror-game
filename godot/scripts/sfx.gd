class_name Sfx
extends Node
## 소리 파일 없이 시작할 때 소리를 합성한다(원작의 Web Audio 합성음을 따라 함).

const RATE := 22050

var ambient: AudioStreamPlayer
var bgm: AudioStreamPlayer
var heart: AudioStreamPlayer
var step_player: AudioStreamPlayer
var breath: AudioStreamPlayer3D
var gong: AudioStreamPlayer
var step_streams: Array[AudioStreamWAV] = []
var rng := RandomNumberGenerator.new()

static func _wav(samples: PackedFloat32Array, loop := false) -> AudioStreamWAV:
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.stereo = false
	var b := PackedByteArray()
	b.resize(samples.size() * 2)
	for i in samples.size():
		b.encode_s16(i * 2, int(clampf(samples[i], -1.0, 1.0) * 32000.0))
	w.data = b
	if loop:
		w.loop_mode = AudioStreamWAV.LOOP_FORWARD
		w.loop_begin = 0
		w.loop_end = samples.size()
	return w

## 배경 소리(바람·음악)는 "Amb" 버스로 보내 따로 크기를 조절한다
var pan := 1.0   # 3D 소리 좌우 갈림(스피커면 조금 줄인다)

func set_output(speakers: bool) -> void:
	pan = 0.6 if speakers else 1.0
	breath.panning_strength = pan
	for p in _pool:
		p.panning_strength = pan

static func set_volumes(master_v: float, amb_v: float) -> void:
	if AudioServer.get_bus_index("Amb") < 0:
		AudioServer.add_bus()
		var i := AudioServer.bus_count - 1
		AudioServer.set_bus_name(i, "Amb")
		AudioServer.set_bus_send(i, "Master")
	AudioServer.set_bus_volume_db(0, linear_to_db(maxf(master_v, 0.0001)))
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("Amb"), linear_to_db(maxf(amb_v, 0.0001)))

func _ready() -> void:
	rng.seed = 5
	if AudioServer.get_bus_index("Amb") < 0:
		set_volumes(db_to_linear(AudioServer.get_bus_volume_db(0)), 1.0)
	ambient = _player(_cached("ambient", _make_ambient), -10.0)
	bgm = _player(_cached("bgm", _make_bgm), -16.0)
	ambient.bus = "Amb"
	bgm.bus = "Amb"
	heart = _player(_cached("heart", _make_heart), -80.0)
	gong = _player(_cached("gong", _make_gong), -6.0)
	step_player = AudioStreamPlayer.new()
	step_player.volume_db = -12.0
	add_child(step_player)
	for i in 4:
		step_streams.append(_cached("step%d" % i, _make_step))
	breath = AudioStreamPlayer3D.new()
	breath.stream = _cached("breath", _make_breath)
	breath.unit_size = 4.0
	breath.max_distance = 30.0
	breath.volume_db = 2.0

## 합성에 1초 가까이 걸려서, 처음 한 번 만든 소리는 user://sfx/ 에 저장해 두고 다음부터 읽는다.
## 소리를 바꾸면 SFX_VER를 올린다.
const SFX_VER := 1
func _cached(key: String, maker: Callable) -> AudioStreamWAV:
	var path := "user://sfx/%s_v%d_%d.res" % [key, SFX_VER, RATE]
	if ResourceLoader.exists(path):
		var r = ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_IGNORE)
		if r is AudioStreamWAV:
			return r
	var w: AudioStreamWAV = maker.call()
	DirAccess.make_dir_recursive_absolute("user://sfx")
	ResourceSaver.save(w, path)
	return w

func _player(s: AudioStream, db: float) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.stream = s
	p.volume_db = db
	add_child(p)
	return p

func start_ambient() -> void:
	if not ambient.playing:
		ambient.play()
	if not bgm.playing:
		bgm.play()

func set_danger(v: float) -> void:
	# 창귀가 가까울수록 심장 소리가 커지고 빨라진다
	if v > 0.02:
		if not heart.playing:
			heart.play()
		heart.volume_db = linear_to_db(clampf(v, 0.001, 1.0)) - 2.0
		heart.pitch_scale = 1.0 + v * 0.8
	elif heart.playing:
		heart.stop()

var _pool: Array[AudioStreamPlayer3D] = []
var _pool_i := 0
var _click: AudioStreamWAV
var _rustle: AudioStreamWAV

## 서버가 알려 준 소리(웹과 같은 이름)를 그 자리에서 낸다
func play_at(name: String, pos: Vector3, gain := 1.0, global := false) -> void:
	if _pool.is_empty():
		_click = _make_step()
		_rustle = _make_rustle()
		for i in 8:
			var p := AudioStreamPlayer3D.new()
			p.unit_size = 6.0
			p.max_distance = 60.0
			p.panning_strength = pan
			add_child(p)
			_pool.append(p)
	var stream: AudioStream = _click
	var pitch := 1.0
	match name:
		"grab":
			if _grab == null:
				_grab = _cached("grab", _make_grab)
			stream = _grab
		"unmask":
			if _unmask == null:
				_unmask = _cached("unmask", _make_unmask)
			stream = _unmask
		"whisperF":
			if _whisper == null:
				_whisper = _cached("whisper", _make_whisper)
			stream = _whisper
			pitch = rng.randf_range(0.85, 1.15)
		"bell", "finalBell", "caught", "wake":
			stream = gong.stream
			pitch = 2.0 if name == "bell" else 1.0
		"roar":
			stream = gong.stream
			pitch = 0.45
		"rustle", "door", "cough", "whisper", "phase":
			stream = _rustle
			pitch = 0.7 if name == "cough" else 1.0
		"lampsOut":
			stream = breath.stream
			pitch = 0.6
		_:
			stream = _click
	if global:
		var g := AudioStreamPlayer.new()
		g.stream = stream
		g.pitch_scale = pitch
		g.volume_db = linear_to_db(clampf(gain, 0.05, 1.5)) - 4.0
		add_child(g)
		g.play()
		g.finished.connect(g.queue_free)
		return
	var pl: AudioStreamPlayer3D = _pool[_pool_i % _pool.size()]
	_pool_i += 1
	pl.global_position = pos
	pl.stream = stream
	pl.pitch_scale = pitch
	pl.volume_db = linear_to_db(clampf(gain, 0.05, 1.5)) + 2.0
	pl.play()

var _grab: AudioStreamWAV
var _unmask: AudioStreamWAV
var _whisper: AudioStreamWAV

## 낚아채기: 천이 확 찢어지듯 지나가는 바람과 낮은 툭
func _make_grab() -> AudioStreamWAV:
	var n := int(RATE * 0.45)
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	var lp2 := 0.0
	for i in n:
		var t := float(i) / RATE
		var k := clampf(0.06 + 0.5 * sin(PI * clampf(t / 0.32, 0.0, 1.0)), 0.05, 0.6)
		lp += (rng.randf_range(-1, 1) - lp) * k
		lp2 += (lp - lp2) * 0.5
		var env := sin(PI * clampf(t / 0.32, 0.0, 1.0))
		var thud := sin(TAU * (90.0 - 80.0 * t) * t) * exp(-maxf(0.0, t - 0.1) * 12.0) * (1.0 if t > 0.1 else 0.0)
		s[i] = (lp - lp2) * env * 1.6 + thud * 0.5
	return _wav(s)

## 둔갑이 풀림: 사람 목소리 같던 떨림이 낮고 쉰 소리로 꺾인다
func _make_unmask() -> AudioStreamWAV:
	var n := int(RATE * 1.1)
	var s := PackedFloat32Array()
	s.resize(n)
	var ph := 0.0
	var lp := 0.0
	for i in n:
		var t := float(i) / RATE
		var f := 320.0 * pow(70.0 / 320.0, clampf(t / 0.9, 0.0, 1.0))
		ph += f / RATE
		var saw: float = 2.0 * (ph - floorf(ph)) - 1.0
		lp += (saw - lp) * clampf(0.5 - t * 0.4, 0.05, 0.5)
		var env := minf(1.0, t / 0.02) * exp(-t * 2.2)
		s[i] = (lp * 0.7 + rng.randf_range(-1, 1) * 0.2 * exp(-t * 4.0)) * env * 0.8
	return _wav(s)

## 안개 속 속삭임: 대역 잡음이 들쭉날쭉 끊긴다
func _make_whisper() -> AudioStreamWAV:
	var n := int(RATE * 1.4)
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	var lp2 := 0.0
	var gate := 0.0
	var next := 0.0
	var on := 0.0
	for i in n:
		var t := float(i) / RATE
		if t >= next:
			on = rng.randf_range(0.2, 0.7) if on <= 0.05 else 0.02
			next = t + rng.randf_range(0.06, 0.18)
		gate += (on - gate) * 0.004
		lp += (rng.randf_range(-1, 1) - lp) * 0.6
		lp2 += (lp - lp2) * 0.25
		s[i] = (lp - lp2) * gate * sin(PI * t / 1.4) * 1.4
	return _wav(s)

func _make_rustle() -> AudioStreamWAV:
	var n := int(RATE * 0.5)
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	for i in n:
		var t := float(i) / RATE
		lp += (rng.randf_range(-1, 1) - lp) * 0.4
		s[i] = (rng.randf_range(-1, 1) - lp) * sin(PI * t / 0.5) * 0.5 * (0.6 + 0.4 * sin(t * 60.0))
	return _wav(s)

func footstep(loud: float) -> void:
	step_player.stream = step_streams[rng.randi() % step_streams.size()]
	step_player.pitch_scale = rng.randf_range(0.85, 1.15)
	step_player.volume_db = -14.0 + loud * 8.0
	step_player.play()

# ---------------------------------------------------------------- 합성

func _make_ambient() -> AudioStreamWAV:
	# 바람(낮게 걸러낸 잡음) + 풀벌레(높은 떨림), 8초 반복
	var n := RATE * 8
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	var lp2 := 0.0
	for i in n:
		var t := float(i) / RATE
		var white := rng.randf_range(-1.0, 1.0)
		lp += (white - lp) * 0.02
		lp2 += (lp - lp2) * 0.05
		var gust := 0.6 + 0.4 * sin(TAU * t / 8.0) * sin(TAU * t * 3.0 / 8.0)
		var wind := lp2 * 6.0 * gust
		# 풀벌레: 4.4kHz 떨림이 짧게 끊겨 울린다
		var chirp_env := maxf(0.0, sin(TAU * t * 7.0)) * (1.0 if fmod(t, 1.3) < 0.55 else 0.0)
		var cr := sin(TAU * 4400.0 * t) * chirp_env * 0.05
		var chirp2 := maxf(0.0, sin(TAU * t * 5.0 + 1.0)) * (1.0 if fmod(t + 0.4, 2.0) < 0.6 else 0.0)
		cr += sin(TAU * 3900.0 * t) * chirp2 * 0.035
		s[i] = wind + cr
	# 이음새를 부드럽게
	var fade := 2000
	for i in fade:
		var a := float(i) / fade
		s[i] = s[i] * a + s[n - fade + i] * (1.0 - a)
	return _wav(s.slice(0, n - fade), true)

func _note(name: String) -> float:
	var names := {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
	var oct := int(name.right(1))
	var semi: int = names[name.left(name.length() - 1)]
	return 440.0 * pow(2.0, (semi + (oct - 4) * 12 - 9) / 12.0)

func _make_bgm() -> AudioStreamWAV:
	# 원작과 같은 오르골 네 음(D#4, A#3, C#4, F#3), 음 하나 약 2.1초, 아래에 낮은 드론
	var notes := ["D#4", "A#3", "C#4", "F#3"]
	var per := 2.1
	var n := int(RATE * per * notes.size() * 2)
	var s := PackedFloat32Array()
	s.resize(n)
	var drone_f := _note("D#4") / 4.0
	for i in n:
		var t := float(i) / RATE
		var k := int(t / per)
		var tt := fmod(t, per)
		var f := _note(notes[k % 4]) * (1.0 - 0.004 * (k / 4))  # 되풀이하면 아주 조금 처진다
		if k == 6:
			f *= 0.5
		var env := exp(-tt * 2.2)
		var v := (sin(TAU * f * tt) + 0.3 * sin(TAU * f * 2.0 * tt) * exp(-tt * 5.0) + 0.12 * sin(TAU * f * 5.03 * tt) * exp(-tt * 9.0)) * env * 0.35
		v += (sin(TAU * drone_f * t) + sin(TAU * (drone_f + 0.5) * t)) * 0.06
		s[i] = v
	return _wav(s, true)

func _make_heart() -> AudioStreamWAV:
	var n := int(RATE * 1.0)
	var s := PackedFloat32Array()
	s.resize(n)
	for i in n:
		var t := float(i) / RATE
		var v := 0.0
		for st in [0.0, 0.28]:
			var d: float = t - st
			if d >= 0.0:
				v += sin(TAU * 52.0 * d) * exp(-d * 18.0) * (1.0 if st == 0.0 else 0.7)
		s[i] = v * 0.9
	return _wav(s, true)

func _make_step() -> AudioStreamWAV:
	var n := int(RATE * 0.18)
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	for i in n:
		var t := float(i) / RATE
		lp += (rng.randf_range(-1, 1) - lp) * 0.25
		s[i] = lp * exp(-t * 30.0) * 1.6 + sin(TAU * 90.0 * t) * exp(-t * 40.0) * 0.3
	return _wav(s)

func _make_breath() -> AudioStreamWAV:
	# 창귀의 낮은 숨: 걸러낸 잡음이 천천히 부풀었다 꺼진다
	var n := int(RATE * 3.2)
	var s := PackedFloat32Array()
	s.resize(n)
	var lp := 0.0
	var bp := 0.0
	for i in n:
		var t := float(i) / RATE
		lp += (rng.randf_range(-1, 1) - lp) * 0.08
		bp += (lp - bp) * 0.3
		var env := pow(sin(PI * clampf(t / 1.4, 0.0, 1.0)), 2.0) * 1.0 + pow(sin(PI * clampf((t - 1.6) / 1.2, 0.0, 1.0)), 2.0) * 0.7
		s[i] = (lp - bp) * env * 2.2
	return _wav(s, true)

func _make_gong() -> AudioStreamWAV:
	var n := int(RATE * 4.0)
	var s := PackedFloat32Array()
	s.resize(n)
	for i in n:
		var t := float(i) / RATE
		var f := 98.0 * (1.0 - 0.02 * exp(-t * 3.0))
		s[i] = (sin(TAU * f * t) + 0.5 * sin(TAU * f * 2.76 * t) * exp(-t * 1.5) + 0.25 * sin(TAU * f * 5.4 * t) * exp(-t * 3.0)) * exp(-t * 0.9) * 0.45
	return _wav(s)
