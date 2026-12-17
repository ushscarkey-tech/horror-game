class_name Mat
## 재질 모음. 한 번 만든 재질은 다시 쓴다.

static var _cache := {}

static func shader(path: String) -> Shader:
	return load(path)

static func surface(key: String, base: Color, dark: Color, scale := 1.0, bump := 0.4, rough := 0.9, stretch := Vector3.ONE, streak := 0.0) -> ShaderMaterial:
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = shader("res://shaders/surface.gdshader")
	m.set_shader_parameter("base_color", base)
	m.set_shader_parameter("dark_color", dark)
	m.set_shader_parameter("noise_scale", scale)
	m.set_shader_parameter("bump", bump)
	m.set_shader_parameter("roughness", rough)
	m.set_shader_parameter("stretch", stretch)
	m.set_shader_parameter("streak", streak)
	_cache[key] = m
	return m

static func plaster() -> ShaderMaterial:
	return surface("plaster", Color("#ddd5c4"), Color("#a69b88"), 1.4, 0.25, 0.95, Vector3.ONE, 0.8)

static func clay() -> ShaderMaterial:
	return surface("clay", Color("#a88a66"), Color("#6b5640"), 1.2, 0.7, 0.97, Vector3.ONE, 0.6)

static func wood() -> ShaderMaterial:
	return surface("wood", Color("#5a4632"), Color("#2c2117"), 2.0, 0.8, 0.8, Vector3(1.0, 0.12, 1.0))

static func wood_h() -> ShaderMaterial:
	return surface("wood_h", Color("#5a4632"), Color("#2c2117"), 2.0, 0.8, 0.8, Vector3(0.12, 1.0, 0.12))

static func pale_wood() -> ShaderMaterial:
	return surface("pale_wood", Color("#8a7458"), Color("#4a3c2c"), 2.0, 0.6, 0.85, Vector3(1.0, 0.15, 1.0))

static func stone() -> ShaderMaterial:
	return surface("stone", Color("#8b857a"), Color("#46423c"), 1.8, 1.4, 0.95)

static func dark_stone() -> ShaderMaterial:
	return surface("dark_stone", Color("#5c5850"), Color("#2b2925"), 1.5, 1.6, 0.95)

static func earth() -> ShaderMaterial:
	return surface("earth", Color("#5e5140"), Color("#2f281f"), 0.9, 1.0, 0.98)

static func paper(lit: bool) -> ShaderMaterial:
	var key := "paper_lit" if lit else "paper"
	if _cache.has(key):
		return _cache[key]
	var m := surface(key, Color("#e8e0c8"), Color("#bfb497"), 3.0, 0.1, 0.9)
	if lit:
		m.set_shader_parameter("emission_color", Color("#ffb060"))
		m.set_shader_parameter("emission_energy", 2.2)
	return m

static func roof(straw: bool) -> ShaderMaterial:
	var key := "roof_straw" if straw else "roof_giwa"
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = shader("res://shaders/roof.gdshader")
	m.set_shader_parameter("straw", straw)
	if straw:
		m.set_shader_parameter("base_color", Color("#9c8453"))
		m.set_shader_parameter("dark_color", Color("#4e3f26"))
	_cache[key] = m
	return m

static func foliage(key: String, base: Color, tip: Color, lump := 0.35, wind := 0.06) -> ShaderMaterial:
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = shader("res://shaders/foliage.gdshader")
	m.set_shader_parameter("base_color", base)
	m.set_shader_parameter("tip_color", tip)
	m.set_shader_parameter("lumpiness", lump)
	m.set_shader_parameter("wind", wind)
	_cache[key] = m
	return m

static func rock(key := "rock", base := Color("#6b675f"), moss := 0.5, disp := 0.18) -> ShaderMaterial:
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = shader("res://shaders/rock.gdshader")
	m.set_shader_parameter("base_color", base)
	m.set_shader_parameter("moss", moss)
	m.set_shader_parameter("displace", disp)
	_cache[key] = m
	return m

static func simple(key: String, c: Color, rough := 0.8, metal := 0.0, emit := Color.BLACK, energy := 0.0) -> StandardMaterial3D:
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	if energy > 0.0:
		m.emission_enabled = true
		m.emission = emit
		m.emission_energy_multiplier = energy
	_cache[key] = m
	return m

static func glaze() -> StandardMaterial3D:
	if _cache.has("glaze"):
		return _cache["glaze"]
	var m := StandardMaterial3D.new()
	m.albedo_color = Color("#3a2618")
	m.roughness = 0.22
	m.clearcoat_enabled = true
	m.clearcoat = 0.6
	_cache["glaze"] = m
	return m
