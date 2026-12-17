shader_type spatial;
render_mode cull_disabled;
// 기와(골이 진 줄) 또는 초가(짚 결) 지붕. UV.x = 용마루 방향 거리(m), UV.y = 처마에서 용마루까지 거리(m)
#include "res://shaders/noise.gdshaderinc"

uniform bool straw = false;
uniform vec3 base_color : source_color = vec3(0.22, 0.23, 0.25);
uniform vec3 dark_color : source_color = vec3(0.10, 0.10, 0.11);
uniform float tile_width = 0.32;
uniform float tile_course = 0.36;

varying vec3 wpos;
void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 uv = UV;
	vec3 col;
	vec3 nrm_t = vec3(0.0, 0.0, 1.0);
	if (!straw) {
		// 암키와, 수키와 골
		float x = uv.x / tile_width;
		float ridge = cos(fract(x) * 6.2831);
		float course = fract(uv.y / tile_course);
		float lip = smoothstep(0.85, 1.0, course);
		float var = hash12(vec2(floor(x), floor(uv.y / tile_course)));
		col = mix(dark_color, base_color, 0.55 + 0.45 * ridge) * (0.8 + 0.35 * var);
		col *= 1.0 - lip * 0.5;
		col = mix(col, col * vec3(0.8, 0.9, 0.75), smoothstep(0.6, 0.9, fbm2(wpos.xz * 0.6)) * 0.6); // 이끼
		nrm_t = normalize(vec3(-sin(fract(x) * 6.2831) * 0.6, lip * 0.8, 1.0));
		ROUGHNESS = 0.55 + 0.3 * var;
		SPECULAR = 0.45;
	} else {
		float fib = vnoise2(vec2(uv.x * 40.0, uv.y * 3.0)) * 0.6 + vnoise2(vec2(uv.x * 120.0, uv.y * 8.0)) * 0.4;
		float rows = smoothstep(0.7, 1.0, fract(uv.y / 0.55 + vnoise2(uv * 4.0) * 0.3));
		float age = fbm2(wpos.xz * 0.4);
		col = mix(dark_color, base_color, fib) * (1.0 - rows * 0.35);
		col = mix(col, col * vec3(0.6, 0.62, 0.55), age * 0.7);
		nrm_t = normalize(vec3((fib - 0.5) * 1.2, rows * 0.6, 1.0));
		ROUGHNESS = 0.97;
		SPECULAR = 0.2;
	}
	NORMAL_MAP = nrm_t * 0.5 + 0.5;
	NORMAL_MAP_DEPTH = 1.0;
	ALBEDO = col;
	if (!FRONT_FACING) { ALBEDO = col * 0.35; }
}
