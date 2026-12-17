shader_type spatial;
render_mode cull_disabled;
#include "res://shaders/noise.gdshaderinc"
uniform vec3 root_color : source_color = vec3(0.09, 0.11, 0.06);
uniform vec3 tip_color : source_color = vec3(0.36, 0.40, 0.22);
varying float h;
void vertex() {
	h = UV.y;
	vec3 wp = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float gust = vnoise2(wp.xz * 0.05 + vec2(TIME * 0.15, TIME * 0.07));
	float sw = (sin(TIME * 2.0 + wp.x * 0.7 + wp.z * 0.5) * 0.25 + gust * 0.9) * h * h * 0.35;
	VERTEX.x += sw;
	VERTEX.z += sw * 0.5;
}
void fragment() {
	vec3 col = mix(root_color, tip_color * COLOR.rgb, h);
	ALBEDO = col;
	ROUGHNESS = 0.8;
	BACKLIGHT = col * 0.5;
	AO = mix(0.3, 1.0, h);
}
