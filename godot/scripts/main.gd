extends Node3D
## 그믐골 Godot 버전 시작점: 마을을 세우고, 처음 화면과 혼자 연습 판을 돌린다.

const C := preload("res://scripts/config.gd")

var data: Dictionary
var sem: Dictionary
var col: MapCol
var world: WorldBuilder
var env: Environment
var wenv: WorldEnvironment
var moon: DirectionalLight3D
var sky_mat: ShaderMaterial
var player: Player
var ghost: Ghost
var hud: Hud
var sfx: Sfx
var online: Online
var orbit_cam: Camera3D
var sab_fx: SabFx
var fog_fx: FogFx
var solo: SoloRules
var piles: StonePiles
var intro: Intro
var fog_target := 0.0   # 그믐 안개(0~1)
var fog_amt := 0.0
var fog_base := 0.031  # 안개 짙기 = 1.87 / 가시거리(그 거리에서 3%만 보인다. 웹 v2와 같은 값)
var fog_d := 0.0085    # 지금 짙기(천천히 따라간다)
var haze := -1.0
var quality := 1
var fps_low_t := 0.0
var fps_lbl: Label   # F3로 켜고 끄는 FPS 표시

# 판 상태
var mode := "title"   # title, play, caught, end
var time_left := 0.0
var elapsed := 0.0
var tools: Array = []        # {key, pos: Vector3, node, state: 0 바닥 1 들림 2 놓음}
var carrying := -1
var placed := 0
var hold_t := 0.0
var hold_kind := ""
var ritual := 0.0
var hide_spots: Array = []   # Vector3
var hide_spot_now: Variant = null
var caught_t := 0.0
var lives := 0              # 혼자하기: 남은 목숨(잡혀도 처음 자리에서 다시 시작)
var ghost_rest_until := 0.0 # 다시 시작한 뒤 창귀가 쉬는 동안
var end_win := false
var clock := 0.0
var map_size := 0   # 지금 세워진 마을의 한 변(m): 120, 170, 240, 290
var fog_vol: FogVolume
var mm_t := 0.0

func _ready() -> void:
	if OS.get_environment("GMG_CHECK") == "1":
		add_child(load("res://tests/remote_check.gd").new())
	_add_keys()
	_load_settings()
	var lu: Node = preload("res://scripts/late_update.gd").new()
	lu.set("main", self)
	add_child(lu)
	_load_map(practice_map_size())   # 서버에서 받은 맵(없으면 내장 data/map_*.json)
	_make_env()
	world = WorldBuilder.new(self, data, quality)
	world.build()
	haze = -1.0
	_place_fog_volume()
	player = Player.new()
	add_child(player)
	player.setup(col, human_start())
	player.footstep.connect(_on_footstep)
	player.third = view3
	player.view_changed.connect(_on_view_changed)
	ghost = Ghost.new()
	add_child(ghost)
	ghost.setup(col, sem, ghost_home())
	sab_fx = SabFx.new()
	add_child(sab_fx)
	sab_fx.setup(col, world.dangsan_rope, sem)
	fog_fx = FogFx.new()
	add_child(fog_fx)
	fog_fx.setup(self, col)
	piles = StonePiles.new()
	add_child(piles)
	solo = SoloRules.new()
	add_child(solo)
	solo.setup(self)
	orbit_cam = Camera3D.new()
	orbit_cam.fov = 60
	orbit_cam.far = 900
	add_child(orbit_cam)
	hud = Hud.new()
	hud.quality = quality
	hud.practice_map = practice_size
	hud.practice_view = practice_view
	add_child(hud)
	hud.practice_map_changed.connect(func(sz):
		practice_size = sz
		_save_settings())
	hud.practice_view_changed.connect(func(v):
		practice_view = v
		_save_settings())
	hud.solo_pressed.connect(start_solo)
	hud.again_pressed.connect(func():
		if mode.begins_with("net"):
			online.net.send({"t": "restart"})
		else:
			start_solo())
	hud.menu_pressed.connect(func():
		if mode.begins_with("net"):
			online.leave()
		go_title())
	hud.quality_changed.connect(func(q):
		quality = q
		_apply_quality()
		_save_settings())
	hud.lang_changed.connect(_save_settings)
	fps_lbl = Label.new()
	fps_lbl.position = Vector2(8, 4)
	fps_lbl.add_theme_font_size_override("font_size", 16)
	fps_lbl.add_theme_color_override("font_outline_color", Color.BLACK)
	fps_lbl.add_theme_constant_override("outline_size", 4)
	fps_lbl.visible = false
	hud.add_child(fps_lbl)
	hud.map_draw.draw.connect(_draw_map)
	hud.minimap.draw.connect(_draw_minimap)
	sfx = Sfx.new()
	add_child(sfx)
	ghost.add_child(sfx.breath)
	sfx.start_ambient()
	sfx.set_output(snd_out == "speakers")
	var su: SetupUI = hud.setup_ui
	su.main = self
	su.master = vol_master
	su.amb = vol_amb
	su.out = snd_out
	su.audio_changed.connect(func():
		vol_master = su.master
		vol_amb = su.amb
		snd_out = su.out
		Sfx.set_volumes(vol_master, vol_amb)
		sfx.set_output(snd_out == "speakers")
		_save_settings())
	su.done.connect(func():
		setup_done = true
		_save_settings())
	online = Online.new()
	add_child(online)
	online.setup(self, hud.lobby)
	hud.multi_pressed.connect(func():
		hud.title_ui.visible = false
		online.open_ui())
	intro = Intro.new()
	add_child(intro)
	intro.setup(self)
	_apply_quality()
	go_title()
	# 처음 켰을 때는 언어부터 고르게 한다(웹판 첫 화면 설정과 같음)
	var shooting := false
	for a in OS.get_cmdline_user_args():
		shooting = shooting or a.begins_with("--shot")
	if not setup_done and not shooting and DisplayServer.get_name() != "headless":
		su.open(0)
	# 자동 스크린샷(개발용): --shot=파일경로 --shotpos=x,y,yaw,pitch
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="):
			_auto_shot(a.substr(7))

func _make_env() -> void:
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/sky.gdshader")
	var sky := Sky.new()
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_32
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 1.27
	env.ambient_light_sky_contribution = 1.0
	env.ambient_light_color = Color("#3a4a6a")
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.5
	env.glow_enabled = true
	env.glow_intensity = 0.7
	env.glow_bloom = 0.08
	env.glow_hdr_threshold = 0.9
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	env.ssao_enabled = true
	env.ssao_radius = 1.2
	env.ssao_intensity = 2.5
	env.ssil_enabled = false
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_depth_begin = 0.0
	env.fog_depth_curve = 1.1
	env.fog_light_color = Color("#1c2840")
	env.fog_density = 0.97
	env.fog_sky_affect = 0.0   # 하늘은 sky.gdshader가 안개빛을 섞는다
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.018
	env.volumetric_fog_albedo = Color("#8a96aa")
	env.volumetric_fog_emission = Color("#05070c")
	env.volumetric_fog_emission_energy = 1.0
	env.volumetric_fog_length = 80
	env.volumetric_fog_detail_spread = 2.0
	env.volumetric_fog_ambient_inject = 0.12
	env.volumetric_fog_temporal_reprojection_enabled = true
	env.adjustment_enabled = true
	env.adjustment_saturation = 0.85
	env.adjustment_contrast = 1.08
	wenv = WorldEnvironment.new()
	wenv.environment = env
	add_child(wenv)
	# 땅에 낮게 깔린 안개 덩어리
	var fv := FogVolume.new()
	fv.shape = RenderingServer.FOG_VOLUME_SHAPE_BOX
	var fm := FogMaterial.new()
	fm.density = 0.06
	fm.albedo = Color("#9aa4b8")
	fm.height_falloff = 1.2
	fm.edge_fade = 0.6
	var dn := FastNoiseLite.new()
	dn.frequency = 0.03
	var nt := NoiseTexture3D.new()
	nt.noise = dn
	nt.width = 64
	nt.height = 16
	nt.depth = 64
	nt.seamless = true
	fm.density_texture = nt
	fv.material = fm
	add_child(fv)
	fog_vol = fv
	# 옅은 달빛(그믐이라 아주 약한 하늘빛)
	moon = DirectionalLight3D.new()
	moon.light_color = Color("#b8c8ff")
	moon.light_energy = 0.76
	moon.rotation = Vector3(deg_to_rad(-38), deg_to_rad(-140), 0)
	moon.shadow_enabled = true
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	moon.directional_shadow_max_distance = 120
	moon.shadow_blur = 2.0
	moon.light_volumetric_fog_energy = 0.4
	add_child(moon)

## 화질을 바꾼 바로 다음 한 장은 하늘이 하얗게 번쩍인다(엔진이 하늘을 새로 굽는 동안). 세 장만 검게 덮는다
func _cover_frames() -> void:
	var cl := CanvasLayer.new()
	cl.layer = 50
	var r := ColorRect.new()
	r.color = Color("#05070c")
	r.set_anchors_preset(Control.PRESET_FULL_RECT)
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cl.add_child(r)
	add_child(cl)
	for i in 3:
		await get_tree().process_frame
	cl.queue_free()

func _apply_quality() -> void:
	# 0 낮음, 1 중간(기본), 2 높음
	if is_inside_tree():
		_cover_frames()
	var vp := get_viewport()
	env.ssao_enabled = quality >= 1
	env.ssil_enabled = false
	env.volumetric_fog_enabled = quality >= 1
	env.glow_enabled = true
	RenderingServer.environment_set_volumetric_fog_volume_size(64 if quality < 2 else 96, 64 if quality < 2 else 96)
	moon.shadow_enabled = quality >= 1
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if quality >= 2 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	moon.directional_shadow_max_distance = 120 if quality >= 2 else 60
	# 멀리 있는 불빛은 끈다(빛 계산과 그림자 비용 줄이기). 화질이 낮을수록 가까이에서 끈다
	var fade_at := 60.0 if quality >= 2 else (40.0 if quality == 1 else 28.0)
	for l in world.lamp_lights:
		l.shadow_enabled = quality >= 2
		_light_fade(l, fade_at)
	for l in world.house_lights:
		l.shadow_enabled = false
		_light_fade(l, fade_at * 0.8)
	if player:
		player.lantern_light.shadow_enabled = quality >= 1
	if world.grass_node:
		world.grass_node.visible = quality >= 1
		world.grass_node.visibility_range_end = 40.0 if quality >= 2 else 24.0
	# 땅·벽 사진을 비스듬히 볼 때의 선명함. 픽셀 비용이 커서 화질에 따라 줄인다
	vp.anisotropic_filtering_level = [Viewport.ANISOTROPY_DISABLED, Viewport.ANISOTROPY_2X, Viewport.ANISOTROPY_4X][quality]
	vp.msaa_3d = Viewport.MSAA_2X if quality >= 2 else Viewport.MSAA_DISABLED
	vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if quality < 2 else Viewport.SCREEN_SPACE_AA_DISABLED
	# 화면이 아주 크면(맥 레티나, 4K) 3D 해상도를 약 1080p로 낮추고 FSR로 키운다
	var px := float(vp.get_visible_rect().size.x * vp.get_visible_rect().size.y) * pow(DisplayServer.screen_get_scale(), 2.0)
	var target := 1920.0 * 1080.0 * (1.0 if quality >= 2 else (0.7 if quality == 1 else 0.45))
	var sc := clampf(sqrt(target / maxf(px, 1.0)), 0.5, 1.0)
	vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if sc < 0.99 else Viewport.SCALING_3D_MODE_BILINEAR
	vp.scaling_3d_scale = sc

func _light_fade(l: Light3D, at: float) -> void:
	l.distance_fade_enabled = true
	l.distance_fade_begin = at
	l.distance_fade_length = 8.0
	l.distance_fade_shadow = at * 0.6

var vol_master := 0.8
var vol_amb := 0.7
var snd_out := "phones"
var setup_done := false
var view3 := false   # 3인칭 시점(F5·마우스 휠)

func _load_settings() -> void:
	var cf := ConfigFile.new()
	if cf.load("user://settings.cfg") == OK:
		quality = cf.get_value("g", "quality2", 1)
		I18n.lang = cf.get_value("g", "lang", "ko")
		practice_size = int(cf.get_value("g", "practice_map", 120))
		practice_view = int(cf.get_value("g", "practice_view", 60))
		vol_master = float(cf.get_value("g", "vol_master", 0.8))
		vol_amb = float(cf.get_value("g", "vol_amb", 0.7))
		snd_out = str(cf.get_value("g", "out", "phones"))
		setup_done = bool(cf.get_value("g", "setup_done", false))
		view3 = bool(cf.get_value("g", "view3", false))
	Sfx.set_volumes(vol_master, vol_amb)

func _save_settings() -> void:
	var cf := ConfigFile.new()
	cf.set_value("g", "quality2", quality)
	cf.set_value("g", "lang", I18n.lang)
	cf.set_value("g", "practice_map", practice_size)
	cf.set_value("g", "practice_view", practice_view)
	cf.set_value("g", "vol_master", vol_master)
	cf.set_value("g", "vol_amb", vol_amb)
	cf.set_value("g", "out", snd_out)
	cf.set_value("g", "setup_done", setup_done)
	cf.set_value("g", "view3", view3)
	cf.save("user://settings.cfg")

# ------------------------------------------------------------------ 흐름

## 가장 가까운 (보이는) 창귀까지 거리
func _nearest_ghost_d() -> float:
	if mode == "play":
		return player.pos2.distance_to(ghost.pos2) if not solo.disguised() else 99.0
	var d := 99.0
	if online.in_match:
		for a in online.avatars.values():
			if a.role == "ghost" and a.has_pos:
				d = minf(d, Vector2(a.position.x, a.position.z).distance_to(player.pos2))
	return d

func go_title() -> void:
	fog_fx.reset()
	mode = "title"
	ghost.visible = true
	hud.lobby.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	hud.show_title(true)
	orbit_cam.current = true
	player.frozen = true
	ghost.state = "sleep"
	hud.set_danger(0.0)
	hud.fade.color.a = 0.0
	if sfx:
		sfx.set_danger(0.0)
		sfx.breath.stop()

func start_solo() -> void:
	# 처음에는 전설 이야기와 이 밤의 규칙을 보여 준다(건너뛸 수 있다)
	mode = "intro"
	hud.show_title(false)
	hud.game_ui.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	use_map(practice_size)
	set_view_m(practice_view)
	trees_default()
	intro.play("human", _begin_solo)

## 혼자 연습판은 늘 같은 숲(시드 1). 같이 하기를 하고 오면 숲이 바뀌어 있으니 되돌린다
func trees_default() -> void:
	var trees := Forest.generate(sem, 1)
	world.set_forest(trees)
	col.set_forest(trees)

func _begin_solo() -> void:
	mode = "play"
	hud.game_ui.visible = true
	hud.fade.color.a = 1.0
	# 큰 맵은 물건이 멀리 흩어지니 시간을 늘린다(120m 5분, 170m 9분, 240m 이상 10분)
	time_left = C.ROUND_SECONDS_SOLO * {120: 1.0, 170: 1.8}.get(map_size, 2.0)
	elapsed = 0.0
	carrying = -1
	placed = 0
	ritual = 0.0
	hold_t = 0.0
	caught_t = 0.0
	lives = int(C.SOLO_LIVES)
	ghost_rest_until = 0.0
	player.setup(col, human_start())
	player.frozen = false
	player.cam.current = true
	player.cam.fov = 72
	# 지난 판에 잡힌 장면의 붉은 화면·심장 소리·숨소리가 새 판 시작에 남지 않게 지운다
	hud.set_danger(0.0)
	sfx.set_danger(0.0)
	sfx.breath.stop()
	ghost.setup(col, sem, ghost_home())
	_spawn_tools()
	solo.start()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	hud.show_msg(I18n.t("goal"), 6.0)

func _spawn_tools() -> void:
	for t in tools:
		if is_instance_valid(t["node"]):
			t["node"].queue_free()
	tools.clear()
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	var idx := _pick_tool_spots(rng)
	for i in sem["tools"].size():
		var tl: Dictionary = sem["tools"][i]
		var sp: Dictionary = tl["spots"][idx[i]]
		var n := ToolModels.make(tl["key"])
		n.position = Vector3(sp["x"], 0, sp["y"])
		add_child(n)
		tools.append({"key": tl["key"], "pos": n.position, "node": n, "state": 0})
		hud.set_tool_state(tl["key"], 0)

# 서버 pickToolSpots와 같은 방식: 거리 조건(도구끼리 25m, 사람 시작 20m, 창귀 시작 20m)에 맞는
# 조합을 모두 구하고, 도구 순서를 섞어 하나씩 고르게 뽑는다. 맞는 조합이 없으면 조건을 줄인다.
func _pick_tool_spots(rng: RandomNumberGenerator) -> Array:
	var tl_spots: Array = []
	for tl in sem["tools"]:
		var arr: Array = []
		for sp in tl["spots"]:
			arr.append(Vector2(sp["x"], sp["y"]))
		tl_spots.append(arr)
	var humans: Array = []
	for k in mini(10, sem["human_starts"].size()):
		humans.append(Vector2(sem["human_starts"][k]["x"], sem["human_starts"][k]["y"]))
	var ghosts: Array = []
	for k in mini(3, sem["ghost_starts"].size()):
		ghosts.append(Vector2(sem["ghost_starts"][k]["x"], sem["ghost_starts"][k]["y"]))
	# 거리 조건은 120m 맵 기준이라 큰 맵에서는 배율만큼 늘린다(서버와 같음)
	var sc := Geo.map_scale(sem)
	for lv0 in [[25.0, 20.0, 20.0], [20.0, 20.0, 20.0], [15.0, 15.0, 15.0]]:
		var lv := [lv0[0] * sc, lv0[1] * sc, lv0[2] * sc]
		var pool: Array = []
		_tool_combos(tl_spots, humans, ghosts, lv, 0, [], pool)
		if pool.is_empty():
			continue
		var order := range(tl_spots.size())
		order.shuffle()
		for t in order:
			var ks: Array = []
			for c in pool:
				if not ks.has(c[t]):
					ks.append(c[t])
			var k: int = ks[rng.randi() % ks.size()]
			pool = pool.filter(func(c): return c[t] == k)
		return pool[0]
	var zeros: Array = []
	zeros.resize(tl_spots.size())
	zeros.fill(0)
	return zeros

func _tool_combos(tl_spots: Array, humans: Array, ghosts: Array, lv: Array, i: int, cur: Array, out: Array) -> void:
	if i == tl_spots.size():
		out.append(cur.duplicate())
		return
	for k in tl_spots[i].size():
		var p: Vector2 = tl_spots[i][k]
		var ok := true
		for h in humans:
			if p.distance_to(h) < lv[1]:
				ok = false
				break
		for g in ghosts:
			if ok and p.distance_to(g) < lv[2]:
				ok = false
		for j in i:
			if ok and p.distance_to(tl_spots[j][cur[j]]) < lv[0]:
				ok = false
		if not ok:
			continue
		cur.append(k)
		_tool_combos(tl_spots, humans, ghosts, lv, i + 1, cur, out)
		cur.pop_back()

func _unhandled_input(e: InputEvent) -> void:
	if mode == "title" or mode == "lobby":
		return
	if e.is_action_pressed("ui_cancel"):
		if (mode == "play" or mode == "net") and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			hud.pause_ui.visible = true
		return
	if e is InputEventMouseButton and e.pressed and (mode == "play" or mode == "net") and not hud.pause_ui.visible and not hud.end_ui.visible:
		# 창귀: 이미 마우스가 잡혀 있을 때 왼쪽 클릭이면 낚아채기(처음 클릭은 마우스 잡기만)
		if (e as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and mode == "net" and online.in_match:
			online.grab()
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	if e.is_action_pressed("map") and (mode == "play" or mode == "net"):
		hud.map_ui.visible = not hud.map_ui.visible
		hud.map_draw.queue_redraw()
	if e.is_action_pressed("interact") and mode == "play" and not online.in_match:
		# 짧게 누르는 일: 숨기, 나오기
		if player.is_hidden():
			player.unhide()
			hide_spot_now = null
		else:
			var hs: Variant = _near_hide()
			if hs != null and _hold_target() == "":
				player.hide_in(hs)
				hide_spot_now = hs

func _process(dt: float) -> void:
	clock += dt
	# 프레임이 계속 35 아래면 그래픽을 한 단계 낮춘다(원작과 같은 방식).
	# 예전에는 혼자 하기에서만 했고 같이 하기(온라인)에서는 안 해서, 온라인에서 렉이 계속됐다.
	if (mode == "play" or mode == "net") and quality > 0:
		if Engine.get_frames_per_second() < 35:
			fps_low_t += dt
		else:
			fps_low_t = maxf(0.0, fps_low_t - dt * 2.0)
		if fps_low_t > 3.0:
			fps_low_t = 0.0
			quality -= 1
			hud.quality = quality
			_apply_quality()
			hud.refresh_text()
			hud.show_msg(I18n.t("auto_quality") % I18n.t("g%d" % quality), 3.0)
	world.update_wisps(clock)
	if (mode == "play" or mode == "net") and hud.game_ui.visible:
		mm_t -= dt
		if mm_t <= 0.0:
			mm_t = 0.08
			hud.minimap.queue_redraw()
	_update_fog(dt)
	if fps_lbl.visible:
		fps_lbl.text = "%d FPS · %s" % [Engine.get_frames_per_second(), I18n.t("g%d" % quality)]
	if mode == "play" or mode == "net":
		sab_fx.update(dt, player.pos2, not player.ghost_mode)
	# 그믐 안개 속 헛것·붉은 눈·속삭임(사람 화면만)
	var fog_on := fog_amt > 0.5 and (mode == "play" or mode == "net") and not player.ghost_mode and not player.is_hidden() \
		and not hud.pause_ui.visible and not hud.end_ui.visible and not (online.in_match and (online.jailed or online.caught_t >= 0.0))
	fog_fx.update(dt, player.pos2, player.yaw, fog_on, _nearest_ghost_d())
	match mode:
		"title", "lobby":
			var a := clock * 0.04
			var mc := map_size * 0.5
			var r := 70.0 + (map_size - 120) * 0.35
			orbit_cam.position = Vector3(mc + cos(a) * r, 28 + (map_size - 120) * 0.08, mc + sin(a) * r)
			orbit_cam.look_at(Vector3(mc, 2, mc + 2))
		"play":
			_play(dt)
		"caught":
			_caught(dt)
		"net":
			online.process(dt)
		"intro":
			intro.process(dt)
	if hud.fade.color.a > 0.0 and mode == "play":
		hud.fade.color.a = maxf(0.0, hud.fade.color.a - dt * 0.6)

func _play(dt: float) -> void:
	var paused := hud.pause_ui.visible
	if paused:
		return
	elapsed += dt
	time_left -= dt
	player.step(dt)
	solo.process(dt)
	# 창귀 출발
	var wake_in := C.SOLO_GHOST_DELAY_S - elapsed
	if wake_in > 0:
		hud.countdown_lbl.text = I18n.t("ghost_wakes", int(ceil(wake_in)))
	elif ghost.state == "sleep" and elapsed >= ghost_rest_until:
		ghost.wake()
		hud.countdown_lbl.text = ""
		hud.show_msg(I18n.t("ghost_awake"), 3.0)
		sfx.gong.play()
		sfx.breath.play()
	var caught := ghost.step(dt, player.pos2, player.is_hidden(), player.running, player.crouching, hide_spot_now, elapsed)
	if player.is_hidden() and hide_spot_now != null:
		ghost.maybe_search(hide_spot_now)
	if caught:
		_start_caught()
		return
	# 창귀가 가까우면 화면 가장자리가 붉어진다
	var gd := ghost.pos2.distance_to(player.pos2)
	var danger := clampf(1.0 - (gd - 3.0) / 17.0, 0.0, 1.0) if ghost.state != "sleep" else 0.0
	var dsm: float = lerpf(hud.vignette.material.get_shader_parameter("danger"), danger, 0.05)
	hud.set_danger(dsm)
	sfx.set_danger(dsm)
	# 창귀는 가까울 때만 어슴푸레 보인다
	ghost.cloth_mat.set_shader_parameter("alpha_mul", clampf(1.4 - gd / 30.0, 0.25, 1.0))
	# 들고 있는 물건이 손에 따라온다
	for i in tools.size():
		var t: Dictionary = tools[i]
		if t["state"] == 1:
			t["node"].global_transform = player.carry_node.global_transform.scaled_local(Vector3.ONE * 0.6)
			player.holding_t = 0.15
		elif t["state"] == 0:
			var near: bool = player.pos2.distance_to(Vector2(t["pos"].x, t["pos"].z)) < C.TOOL_GLOW_DIST
			ToolModels.set_glow(t["node"], near, clock)
	_interact(dt)
	# 시계
	var tl := maxf(time_left, 0.0)
	hud.time_lbl.text = I18n.t("time_left", [int(tl) / 60, int(tl) % 60])
	if lives > 0:
		hud.time_lbl.text += "   " + I18n.t("lives") % ("♥".repeat(lives))
	hud.stamina.value = player.stamina
	hud.stamina.modulate.a = 0.0 if player.stamina >= 0.999 else 1.0
	# 새벽이 밝아온다
	# (하늘 값을 바꾸면 주변광을 다시 구우므로 조금씩 끊어서 바꾼다)
	var dawn := snappedf(clampf(1.0 - time_left / 60.0, 0.0, 1.0), 0.02)
	if sky_mat.get_shader_parameter("dawn_amount") != dawn:
		sky_mat.set_shader_parameter("dawn_amount", dawn)
	if time_left <= 0.0:
		_end(false, I18n.t("lose_dawn"))

## 그믐 안개: 안개가 짙어지고 등불이 줄어든다(몇 초에 걸쳐)
## 가시거리(m): 안개 짙기만 바뀐다. 규칙은 그대로
func set_view_m(v: float) -> void:
	fog_base = 1.87 / clampf(v, 20.0, 300.0)

func _update_fog(dt: float) -> void:
	fog_amt = move_toward(fog_amt, fog_target, dt / 2.5)
	# 이야기, 제목 화면은 맑게. 그믐 안개는 방에서 고른 안개보다 늘 더 짙다
	var clear := mode != "play" and mode != "net" and mode != "caught"
	var want := 0.0085 if clear else lerpf(fog_base, maxf(0.05, fog_base + 0.022), fog_amt)
	fog_d = lerpf(fog_d, want, 1.0 - exp(-dt * 2.0)) if absf(want - fog_d) > 0.0002 else want
	env.fog_depth_end = 1.87 / fog_d * 1.08
	env.volumetric_fog_density = clampf(fog_d * 0.4, 0.004, 0.03)
	var hz := pow(clampf((fog_d - 0.0085) / 0.036, 0.0, 1.0), 0.7)
	var horizon := Color("#1c2840").lerp(Color("#35404f"), hz * 0.6)
	env.fog_light_color = horizon.lerp(Color("#30353d"), fog_amt)
	if absf(hz - haze) > 0.02 or (hz != haze and fog_d == want):
		haze = hz
		sky_mat.set_shader_parameter("horizon", horizon)
		sky_mat.set_shader_parameter("zenith", Color("#020309").lerp(horizon, hz * 0.55))
		sky_mat.set_shader_parameter("haze", hz)
		sky_mat.set_shader_parameter("star_amount", 1.0 - hz * 0.85)
		world.set_haze(hz, horizon, 0.0 if clear else 1.87 / fog_d)
	player.lantern_light.omni_range = lerpf(C.LANTERN_RADIUS, C.FOG_LANTERN_RADIUS + 1.5, fog_amt)
	if fog_amt > 0.5 and hud.map_ui.visible and not player.ghost_mode:
		hud.map_draw.queue_redraw()

## 금줄을 못 걸었을 때: 호식총에 놓인 물건 하나가 원래 자리로 흩어진다
func scatter_placed_tool() -> void:
	var cand: Array = []
	for i in tools.size():
		if tools[i]["state"] == 2:
			cand.append(i)
	if cand.is_empty():
		return
	var i: int = cand[randi() % cand.size()]
	var t: Dictionary = tools[i]
	t["state"] = 0
	t["node"].global_transform = Transform3D(Basis.from_scale(Vector3.ONE * 1.6), t["pos"])
	placed -= 1
	ritual = 0.0
	hud.set_tool_state(t["key"], 0)

func _near_hide() -> Variant:
	var best: Variant = null
	var bd := C.HIDE_RADIUS
	for s in hide_spots:
		var d := Vector2(s.x, s.z).distance_to(player.pos2)
		if d < bd:
			bd = d
			best = s
	return best

## 길게 누를 대상: pickup:i, place, ritual 또는 ""
func _hold_target() -> String:
	var shrine := Vector2(sem["shrine"]["x"], sem["shrine"]["y"])
	if carrying >= 0 and player.pos2.distance_to(shrine) < C.PLACE_RADIUS:
		return "place"
	if placed >= 5 and player.pos2.distance_to(shrine) < C.RITUAL_RADIUS:
		return "ritual"
	var gj := solo.near_geumjul(player.pos2)
	if gj >= 0:
		return "geumjul:%d" % gj
	# 돌무더기: 돌이 다 차 있지 않고 무더기에 돌이 있을 때
	var pi := piles.nearest(player.pos2)
	if pi >= 0 and solo.stones < C.STONE_USES and piles.left[pi] <= 0.0:
		var tool_near := false
		for t in tools:
			if t["state"] == 0 and player.pos2.distance_to(Vector2(t["pos"].x, t["pos"].z)) < C.PICKUP_RADIUS:
				tool_near = true
		if not tool_near or carrying >= 0:
			return "stones:%d" % pi
	if carrying < 0:
		var bd := C.PICKUP_RADIUS
		var best := ""
		for i in tools.size():
			var d := player.pos2.distance_to(Vector2(tools[i]["pos"].x, tools[i]["pos"].z))
			if tools[i]["state"] == 0 and d < bd:
				bd = d
				best = "pickup:%d" % i
		# 도깨비불도 진짜처럼 '줍기'로 보인다
		var w := solo.near_wisp(player.pos2, bd)
		if w >= 0:
			best = "wisp:%d" % w
		return best
	return ""

func _interact(dt: float) -> void:
	var prompt := ""
	var tgt := "" if player.is_hidden() else _hold_target()
	if player.is_hidden():
		prompt = I18n.t("unhide")
	elif tgt.begins_with("pickup"):
		prompt = I18n.t("pickup", I18n.tool_name(tools[int(tgt.split(":")[1])]["key"]))
	elif tgt.begins_with("wisp"):
		prompt = I18n.t("pickup", I18n.tool_name(sab_fx.wisp_key(int(tgt.split(":")[1]))))
	elif tgt.begins_with("geumjul"):
		prompt = I18n.t("do_geumjul")
	elif tgt.begins_with("stones"):
		prompt = I18n.t("do_stones")
	elif tgt == "place":
		prompt = I18n.t("place", I18n.tool_name(tools[carrying]["key"]))
	elif tgt == "ritual":
		prompt = I18n.t("ritual")
	elif _near_hide() != null:
		prompt = I18n.t("hide")
	elif _empty_pile_left() > 0.0:
		prompt = I18n.t("pile_empty") % int(ceil(_empty_pile_left()))
	elif carrying >= 0:
		prompt = I18n.t("carrying", I18n.tool_name(tools[carrying]["key"]))
	hud.prompt_lbl.text = prompt
	var need := 0.0
	if tgt.begins_with("pickup") or tgt.begins_with("wisp"):
		need = C.PICKUP_HOLD_S
	elif tgt.begins_with("stones"):
		need = C.STONE_PILE_HOLD_S
	elif tgt == "place":
		need = C.PLACE_HOLD_S
	elif tgt == "ritual":
		need = C.RITUAL_HOLD_S
	if tgt != hold_kind:
		hold_t = 0.0
		hold_kind = tgt
	if tgt.begins_with("geumjul"):
		var pr := solo.hold_geumjul(dt, Input.is_action_pressed("interact"))
		hud.progress.visible = pr > 0.0
		hud.progress.value = pr
		if pr > 0.0 and Input.is_action_pressed("interact"):
			player.act_t = 0.12
		return
	if tgt == "ritual":
		# 의식은 손을 떼면 천천히 줄어든다(원작 RITUAL_DECAY_PER_S)
		if Input.is_action_pressed("interact"):
			ritual += dt
		else:
			ritual = maxf(0.0, ritual - C.RITUAL_DECAY_PER_S * dt)
		hud.progress.visible = ritual > 0.0
		hud.progress.value = ritual / C.RITUAL_HOLD_S
		if ritual > 0.0 and Input.is_action_pressed("interact"):
			player.act_t = 0.12
		if ritual >= C.RITUAL_HOLD_S:
			_end(true, I18n.t("win"))
		return
	if need > 0.0 and Input.is_action_pressed("interact"):
		hold_t += dt
		hud.progress.visible = true
		hud.progress.value = hold_t / need
		player.act_t = 0.12
		if hold_t >= need:
			hold_t = 0.0
			_complete(tgt)
	else:
		hold_t = 0.0
		hud.progress.visible = false

## 곁의 빈 돌무더기가 다시 쌓이기까지 남은 초(돌이 다 차 있거나 곁에 없으면 0)
func _empty_pile_left() -> float:
	if solo.stones >= C.STONE_USES:
		return 0.0
	var pi := piles.nearest(player.pos2)
	return piles.left[pi] if pi >= 0 else 0.0

func _complete(tgt: String) -> void:
	if tgt.begins_with("stones"):
		var pi := int(tgt.split(":")[1])
		solo.stones = C.STONE_USES
		piles.set_left(pi, C.STONE_PILE_REGROW_S)
		sfx.play_at("stoneLand", Vector3(piles.pos[pi].x, 0.3, piles.pos[pi].y), 0.5)
		hud.show_msg(I18n.t("ev_stones_got") % solo.stones, 2.0)
		return
	if tgt.begins_with("wisp"):
		solo.burst_wisp(int(tgt.split(":")[1]))
		return
	if tgt.begins_with("pickup"):
		var i := int(tgt.split(":")[1])
		tools[i]["state"] = 1
		carrying = i
		ToolModels.set_glow(tools[i]["node"], false, 0)
		hud.set_tool_state(tools[i]["key"], 1)
	elif tgt == "place":
		var t: Dictionary = tools[carrying]
		t["state"] = 2
		placed += 1
		var a := TAU * placed / 5.0
		var sp := Vector3(sem["shrine"]["x"] + cos(a) * 1.6, 1.2, sem["shrine"]["y"] + sin(a) * 1.6)
		t["node"].global_transform = Transform3D(Basis(), sp)
		hud.set_tool_state(t["key"], 2)
		hud.show_msg(I18n.t("placed", [I18n.tool_name(t["key"]), placed]))
		carrying = -1
		if placed >= 5:
			hud.show_msg(I18n.t("all_placed"), 5.0)

func _start_caught() -> void:
	mode = "caught"
	caught_t = 0.0
	player.frozen = true
	# 잡힌 뒤에는 심장 소리를 멈추고 징 한 번(웹판의 죽음 소리 자리)
	sfx.set_danger(0.0)
	sfx.gong.play()
	hud.prompt_lbl.text = ""
	hud.progress.visible = false
	if player.is_hidden():
		player.unhide()

func _caught(dt: float) -> void:
	# 시점이 창귀 쪽으로 천천히 돌아가고, 창귀가 다가와 몸을 숙인 뒤 화면이 어두워진다
	caught_t += dt
	var gp := ghost.global_position + Vector3(0, 2.0, 0)
	var to := gp - player.eye_pos()
	var want_yaw := atan2(-to.x, -to.z)
	player.yaw = lerp_angle(player.yaw, want_yaw, 0.04)
	player.pitch = lerpf(player.pitch, atan2(to.y, Vector2(to.x, to.z).length()), 0.04)
	var dir := (player.pos2 - ghost.pos2)
	if dir.length() > 0.7:
		ghost.pos2 += dir.normalized() * dt * 0.6
	ghost.facing = atan2(-dir.x, -dir.y)
	ghost._animate(dt)
	player.cam.fov = lerpf(player.cam.fov, 45.0, 0.01)
	player._apply()
	hud.set_danger(1.0)
	if lives > 1:
		# 목숨이 남았으면 짧게 어두워졌다가 처음 자리에서 다시 시작
		hud.fade.color.a = clampf((caught_t - 1.2) / 1.0, 0.0, 1.0)
		if caught_t > 2.4:
			_respawn()
		return
	hud.fade.color.a = clampf((caught_t - 3.5) / 2.5, 0.0, 1.0)
	if caught_t > 3.5 and hud.msg_lbl.text != I18n.t("caught"):
		hud.show_msg(I18n.t("caught"), 3.0)
	if caught_t > 6.5:
		player.cam.fov = 72
		_end(false, I18n.t("lose_caught"))

## 혼자하기: 잡혔지만 목숨이 남았다. 들고 있던 도구는 제자리로, 사람은 처음 자리로, 창귀는 집으로 돌아가 잠깐 쉰다
func _respawn() -> void:
	lives -= 1
	mode = "play"
	if carrying >= 0:
		var t: Dictionary = tools[carrying]
		t["state"] = 0
		t["node"].global_transform = Transform3D(Basis(), t["pos"])
		hud.set_tool_state(t["key"], 0)
		carrying = -1
	hold_t = 0.0
	ritual = 0.0
	player.setup(col, human_start())
	player.frozen = false
	player.cam.fov = 72
	player.pitch = 0.0
	ghost.unmask("time")
	ghost.pos2 = ghost_home()
	ghost.path = PackedVector2Array()
	ghost.windup_t = -1.0
	ghost.state = "sleep"
	ghost.position = Vector3(ghost.pos2.x, 0, ghost.pos2.y)
	ghost_rest_until = elapsed + C.SOLO_REST_S
	hud.set_danger(0.0)
	sfx.set_danger(0.0)
	sfx.breath.stop()
	hud.fade.color.a = 0.0
	hud.show_msg(I18n.t("respawn") % [lives, int(C.SOLO_REST_S)], 5.0)

func _end(win: bool, text: String) -> void:
	mode = "end"
	end_win = win
	player.frozen = true
	ghost.state = "sleep"
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	hud.fade.color.a = 0.0
	sfx.set_danger(0.0)
	sfx.breath.stop()
	hud.set_danger(0.0)
	hud.show_end(win, text)
	orbit_cam.current = true

# ------------------------------------------------------------------ 같이 하기

func net_begin(role: String) -> void:
	mode = "net"
	hud.show_title(false)
	hud.lobby.visible = false
	hud.fade.color.a = 0.0
	ghost.visible = false
	ghost.state = "sleep"
	for t in tools:
		if is_instance_valid(t["node"]):
			t["node"].queue_free()
	tools.clear()
	player.cam.current = true
	player.cam.fov = 72
	sfx.breath.stop()
	sfx.set_danger(0.0)
	hud.set_danger(0.0)
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func net_end(human_won: bool, my_win: bool, text: String, is_host: bool) -> void:
	mode = "net_end"
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	sfx.set_danger(0.0)
	hud.set_danger(0.0)
	hud.fade.color.a = 0.0
	hud.show_end(human_won, text, is_host, my_win)

func net_to_lobby() -> void:
	mode = "lobby"
	hud.end_ui.visible = false
	hud.game_ui.visible = false
	orbit_cam.current = true
	player.frozen = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

# ------------------------------------------------------------------ 맵 크기

## 혼자 연습판 맵 크기(처음 화면에서 고른 값, 설정 파일에 저장)
var practice_size := 120
var practice_view := 60   # 혼자 연습 가시거리(m)
func practice_map_size() -> int:
	return practice_size

func _load_map(size: int) -> void:
	data = RemoteData.get_map(size)
	sem = data["semantic"]
	map_size = int(Geo.map_size(sem))
	col = MapCol.new(sem)
	C.GEUMJUL = _geumjul_spots()
	hide_spots.clear()
	for h in sem["hiding_spots"]:
		hide_spots.append(Vector3(h["x"], 0, h["y"]))

## 금줄 자리: 당산나무 앞, 마을 어귀 장승 사이(예전 맵 자료에는 없으니 계산)
func _geumjul_spots() -> Array:
	var out: Array = []
	if sem.has("geumjul_spots"):
		for g in sem["geumjul_spots"]:
			out.append(Vector2(g["x"], g["y"]))
		if out.size() == 2:
			return out
	out.clear()
	var dt: Dictionary = sem["dangsan_tree"]
	out.append(Vector2(dt["x"], dt["y"] + 2.6))
	var js: Array = sem["jangseung"]
	out.append(Vector2((js[0]["x"] + js[1]["x"]) * 0.5, js[0]["y"] - 1.2))
	return out

func human_start() -> Vector2:
	var hs: Array = sem["human_starts"]
	return Vector2(hs[1]["x"], hs[1]["y"]) if hs.size() > 1 else Vector2(55.6, 116)

func ghost_home() -> Vector2:
	var gs: Array = sem["ghost_starts"]
	return Vector2(gs[0]["x"], gs[0]["y"]) if gs.size() > 0 else Vector2(62, 12)

func _place_fog_volume() -> void:
	if fog_vol:
		fog_vol.size = Vector3(map_size + 40, 2.5, map_size + 40)
		fog_vol.position = Vector3(map_size * 0.5, 0.6, map_size * 0.5)

## 다른 크기의 마을로 바꾼다. 장면을 다시 읽지 않고(온라인 연결 유지) 마을만 새로 세운다
func use_map(size: int) -> void:
	if not RemoteData.SIZES.has(size):
		size = 120
	if size == map_size:
		return
	for t in tools:
		if is_instance_valid(t["node"]):
			t["node"].queue_free()
	tools.clear()
	var old := world.root
	world.root.get_parent().remove_child(old)
	old.queue_free()
	_load_map(size)
	world = WorldBuilder.new(self, data, quality)
	world.build()
	_place_fog_volume()
	player.setup(col, human_start())
	ghost.setup(col, sem, ghost_home())
	sab_fx.rebuild(col, world.dangsan_rope, sem)
	fog_fx.col = col
	online.sem = sem
	_apply_quality()
	hud.map_draw.queue_redraw()

func _add_keys() -> void:
	for pair in [["throw", KEY_T], ["ability", KEY_Q], ["sab_geumjul", KEY_F], ["sab_fog", KEY_G], ["sab_wisp", KEY_V], ["signal", KEY_R]]:
		if not InputMap.has_action(pair[0]):
			InputMap.add_action(pair[0])
			var ev := InputEventKey.new()
			ev.physical_keycode = pair[1]
			InputMap.action_add_event(pair[0], ev)

func _on_footstep(loud: float) -> void:
	sfx.footstep(loud)

func _draw_map() -> void:
	var d := hud.map_draw
	var s := d.size.x / float(map_size)
	if fog_amt > 0.5 and not player.ghost_mode:
		d.draw_rect(Rect2(Vector2.ZERO, d.size), Color("#8a9098"))
		d.draw_string(ThemeDB.fallback_font, Vector2(0, d.size.y * 0.5), I18n.t("map_fog"), HORIZONTAL_ALIGNMENT_CENTER, d.size.x, 26, Color("#2a2d33"))
		return
	d.draw_rect(Rect2(Vector2.ZERO, d.size), Color("#2a2620"))
	var poly: Array = sem["ground"]["forest_north"]["polygon"]
	var pp := PackedVector2Array()
	for p in poly:
		pp.append(Vector2(p[0], p[1]) * s)
	d.draw_colored_polygon(pp, Color("#1d241a"))
	for p in sem["paths"]:
		var pts: Array = p["points"]
		for k in pts.size() - 1:
			d.draw_line(Vector2(pts[k][0], pts[k][1]) * s, Vector2(pts[k + 1][0], pts[k + 1][1]) * s, Color("#6a5e4c"), 2.4 * s)
	var sp: Array = sem["stream"]["points"]
	for k in sp.size() - 1:
		d.draw_line(Vector2(sp[k][0], sp[k][1]) * s, Vector2(sp[k + 1][0], sp[k + 1][1]) * s, Color("#233344"), 5.2 * s)
	for b in sem["buildings"]:
		var f: Dictionary = b["footprint"]
		d.draw_rect(Rect2(Vector2(f["x0"], f["y0"]) * s, Vector2(f["w"], f["d"]) * s), Color("#8a7a62"))
		if str(b.get(I18n.lang, "")) != "":
			d.draw_string(ThemeDB.fallback_font, Vector2(f["x0"], f["y0"] - 0.6) * s, b[I18n.lang], HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("#e9dfc8"))
	for w in sem["walls"]:
		var pts: Array = w["points"]
		for k in pts.size() - 1:
			d.draw_line(Vector2(pts[k][0], pts[k][1]) * s, Vector2(pts[k + 1][0], pts[k + 1][1]) * s, Color("#b0a080"), 2.0)
	var dot := clampf(3.0 * 120.0 / map_size * 1.4, 1.6, 3.0)
	for h in hide_spots:
		d.draw_circle(Vector2(h.x, h.z) * s, dot, Color("#5f9a5a"))
	if not player.ghost_mode:
		for i in piles.pos.size():
			d.draw_circle(piles.pos[i] * s, dot + 0.6, Color("#c9c3b5") if piles.left[i] <= 0.0 else Color("#6e6c64"))
	var sh := Vector2(sem["shrine"]["x"], sem["shrine"]["y"]) * s
	d.draw_arc(sh, 5 * s, 0, TAU, 32, Color("#c43a2c"), 2)
	d.draw_string(ThemeDB.fallback_font, sh + Vector2(-20, -5.5 * s), "虎食塚 %d/5" % placed, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color("#e86040"))
	for c in sem["caves"]:
		d.draw_circle(Vector2(c["x"], c["y"]) * s, c["rock"] * s, Color("#45423e"))
	if sab_fx.gj_active:
		for gp in C.GEUMJUL:
			d.draw_circle(gp * s, 7, Color("#ff6a4a"))
			d.draw_string(ThemeDB.fallback_font, gp * s + Vector2(9, 5), I18n.t("gj_mark"), HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color("#ffb09a"))
	var pp2 := player.pos2 * s
	var fw := player.forward2()
	var rt := Vector2(-fw.y, fw.x)
	d.draw_colored_polygon(PackedVector2Array([pp2 + fw * 12, pp2 - fw * 6 + rt * 7, pp2 - fw * 6 - rt * 7]), Color("#ffd27a"))

## 작은 지도(오른쪽 위): 내 주변 150m를 북쪽이 위로 보여 준다. 같은 편만 점으로(창귀에게 사람은 안 보임)
func _draw_minimap() -> void:
	var d := hud.minimap
	var W := d.size.x
	if fog_amt > 0.5 and not player.ghost_mode:
		d.draw_rect(Rect2(Vector2.ZERO, d.size), Color("#8a9098"))
		d.draw_string(ThemeDB.fallback_font, Vector2(0, W * 0.5 + 6), I18n.t("map_fog"), HORIZONTAL_ALIGNMENT_CENTER, W, 14, Color("#2a2d33"))
		return
	var V := minf(150.0, float(map_size))
	var k := W / V
	var c := player.pos2
	var o := Vector2(clampf(c.x - V * 0.5, 0.0, map_size - V), clampf(c.y - V * 0.5, 0.0, map_size - V))
	var P := func(x: float, y: float) -> Vector2: return (Vector2(x, y) - o) * k
	var vis := func(x0: float, y0: float, x1: float, y1: float) -> bool:
		return x1 >= o.x - 2 and x0 <= o.x + V + 2 and y1 >= o.y - 2 and y0 <= o.y + V + 2
	d.draw_rect(Rect2(Vector2.ZERO, d.size), Color("#2a2620"))
	var pp := PackedVector2Array()
	for p in sem["ground"]["forest_north"]["polygon"]:
		pp.append(P.call(p[0], p[1]))
	d.draw_colored_polygon(pp, Color("#1d241a"))
	var sp: Array = sem["stream"]["points"]
	for i in sp.size() - 1:
		d.draw_line(P.call(sp[i][0], sp[i][1]), P.call(sp[i + 1][0], sp[i + 1][1]), Color("#2c4560"), 5.2 * k)
	for p in sem["paths"]:
		var pts: Array = p["points"]
		for i in pts.size() - 1:
			if vis.call(minf(pts[i][0], pts[i + 1][0]), minf(pts[i][1], pts[i + 1][1]), maxf(pts[i][0], pts[i + 1][0]), maxf(pts[i][1], pts[i + 1][1])):
				d.draw_line(P.call(pts[i][0], pts[i][1]), P.call(pts[i + 1][0], pts[i + 1][1]), Color("#6a5e4c"), 2.4 * k)
	for b in sem["buildings"]:
		var f: Dictionary = b["footprint"]
		if vis.call(f["x0"], f["y0"], f["x1"], f["y1"]):
			d.draw_rect(Rect2(P.call(f["x0"], f["y0"]), Vector2(f["w"], f["d"]) * k), Color("#8a7a62"))
	for w in sem["walls"]:
		var pts: Array = w["points"]
		for i in pts.size() - 1:
			if vis.call(minf(pts[i][0], pts[i + 1][0]), minf(pts[i][1], pts[i + 1][1]), maxf(pts[i][0], pts[i + 1][0]), maxf(pts[i][1], pts[i + 1][1])):
				d.draw_line(P.call(pts[i][0], pts[i][1]), P.call(pts[i + 1][0], pts[i + 1][1]), Color("#b0a080"), 1.5)
	for h in hide_spots:
		if vis.call(h.x, h.z, h.x, h.z):
			d.draw_circle(P.call(h.x, h.z), 1.8, Color("#5f9a5a"))
	# 돌무더기(사람만): 빈 것은 흐리게
	if not player.ghost_mode:
		for i in piles.pos.size():
			var q: Vector2 = piles.pos[i]
			if vis.call(q.x, q.y, q.x, q.y):
				d.draw_circle(P.call(q.x, q.y), 2.6, Color("#c9c3b5") if piles.left[i] <= 0.0 else Color("#6e6c64"))
	for cv in sem["caves"]:
		if vis.call(cv["x"] - 8, cv["y"] - 8, cv["x"] + 8, cv["y"] + 8):
			d.draw_circle(P.call(cv["x"], cv["y"]), maxf(3.0, cv["rock"] * k), Color("#55514c"))
	var sh: Vector2 = P.call(sem["shrine"]["x"], sem["shrine"]["y"])
	d.draw_arc(sh, maxf(5.0, 5.0 * k), 0, TAU, 24, Color("#e05040"), 2)
	if sab_fx.gj_active:
		for gp in C.GEUMJUL:
			d.draw_circle(P.call(gp.x, gp.y), 4, Color("#ff6a4a"))
	# 같은 편(같이 하기): 사람은 사람만, 창귀는 창귀만
	if online.in_match:
		var my_role := "ghost" if player.ghost_mode else "human"
		for a in online.avatars.values():
			if a.role == my_role and a.has_pos and not a.hidden_now and not a.away:
				d.draw_circle(P.call(a.position.x, a.position.z), 3.2, Color("#777777") if a.jailed else (Color("#f0c27a") if my_role == "human" else Color("#9fb6e0")))
	# 나: 바라보는 쪽 삼각형
	var me: Vector2 = P.call(c.x, c.y)
	var fw := player.forward2()
	var rt := Vector2(-fw.y, fw.x)
	d.draw_colored_polygon(PackedVector2Array([me + fw * 9, me - fw * 5 + rt * 5.5, me - fw * 5 - rt * 5.5]), Color("#ffd27a"))

func _auto_shot(prefix: String) -> void:
	# 개발용: --shotlist="x,y,yaw,pitch[,창귀x,창귀y];..." 위치마다 화면을 저장하고 끝낸다. title 이면 처음 화면
	var lst := "title"
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shotlist="):
			lst = a.substr(11)
		elif a.begins_with("--map="):
			practice_size = int(a.substr(6))
			hud.practice_map = practice_size
			hud.refresh_text()
			use_map(practice_size)
	var k := 0
	for item in lst.split(";"):
		if item == "title":
			hud.setup_ui.visible = false
			go_title()
		elif item.begins_with("setup"):
			# setup0..2 = 언어·안내·소리 단계, setupja2처럼 ja를 붙이면 일본어
			var st := item.substr(5)
			if st.begins_with("ja"):
				I18n.lang = "ja"
				hud.refresh_text()
				st = st.substr(2)
			hud.setup_ui.open(int(st))
		elif item == "lobby":
			go_title()
			hud.title_ui.visible = false
			online.open_ui()
			online.ui.name_edit.text = "민수"
		elif item == "lobby2":
			online.ui.show_lobby()
			online.ui.update_room({"code": "K7QP", "host": "a", "players": [{"id": "a", "name": "민수", "connected": true}, {"id": "b", "name": "さくら", "connected": true}, {"id": "c", "name": "지훈", "connected": true}], "settings": {"duration": 600, "ghosts": "auto", "ghostDelay": 30, "bots": false, "maxPlayers": 13}}, "a")
		elif item == "map":
			hud.map_ui.visible = true
			hud.map_draw.queue_redraw()
		elif item.begins_with("intro"):
			start_solo()
			intro._go(int(item.substr(5)))
			intro.t = 4.5
			intro.process(0.0)
		else:
			var kind := ""
			if item == "wisp":
				kind = "wisp"
				item = "0,0,0,0"
			elif ":" in item:
				kind = item.split(":")[0]
				item = item.split(":")[1]
			if mode != "play":
				start_solo()
				intro.finish()
			if kind == "gj" or kind == "fog" or kind == "wisp":
				solo.start_sab({"gj": "geumjul", "fog": "fog", "wisp": "wisp"}[kind])
			if kind == "fog":
				fog_target = 1.0
				fog_amt = 1.0
			if kind == "wisp":
				var wp: Vector2 = solo.wisps[0]["pos"]
				item = "%f,%f,0,-12" % [wp.x, wp.y + 2.2]
			hud.fade.color.a = 0.0
			hud.countdown_lbl.text = ""
			var v := item.split(",")
			player.pos2 = Vector2(float(v[0]), float(v[1]))
			player.yaw = deg_to_rad(float(v[2]))
			player.pitch = deg_to_rad(float(v[3]))
			player.frozen = true
			player._apply()
			hud.msg_t = 0.0
			hud.msg_lbl.text = ""
			if v.size() > 5:
				ghost.pos2 = Vector2(float(v[4]), float(v[5]))
				ghost.facing = atan2(-(player.pos2.x - ghost.pos2.x), -(player.pos2.y - ghost.pos2.y))
				ghost.state = "shot"
			if kind == "aim":
				player.pitch = deg_to_rad(12)
				sab_fx.show_aim(StoneArc.launch(player.pos2.x, player.pos2.y, C.EYE_HEIGHT, player.yaw, player.pitch))
		for i in 24:
			await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png("%s_%d.png" % [prefix, k])
		k += 1
	get_tree().quit()

func _unhandled_key_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_F3:
		fps_lbl.visible = not fps_lbl.visible
	if e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_F5 and (mode == "play" or mode == "net"):
		player.toggle_view()

func _on_view_changed(on: bool) -> void:
	view3 = on
	_save_settings()
	hud.show_msg(I18n.t("view_third") if on else I18n.t("view_first"), 1.6)
