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
