shader_type spatial;
// 소나무 잎 덩어리, 덤불: 구를 노이즈로 울퉁불퉁하게 하고 바람에 흔든다
#include "res://shaders/noise.gdshaderinc"

uniform vec3 base_color : source_color = vec3(0.17, 0.24, 0.17);
uniform vec3 tip_color : source_color = vec3(0.28, 0.36, 0.22);
uniform float lumpiness = 0.35;
uniform float wind = 0.08;
uniform float leaf_scale = 3.0;

varying vec3 lpos;
varying vec3 wpos;
varying float shade;
void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float n = fbm3(wp * 0.9 + float(INSTANCE_ID) * 0.37);
	VERTEX += NORMAL * (n - 0.5) * lumpiness * 2.0;
	float sw = sin(TIME * 1.3 + wp.x * 0.2 + wp.z * 0.15) * wind * max(VERTEX.y + 1.0, 0.0);
	VERTEX.x += sw;
	VERTEX.z += sw * 0.6;
	lpos = VERTEX;
	shade = clamp(VERTEX.y * 0.5 + 0.5, 0.0, 1.0);
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	float n = vnoise3(wpos * leaf_scale * 2.0);
	float n2 = vnoise3(wpos * leaf_scale * 7.0);
	vec3 col = mix(base_color * 0.55, tip_color, clamp(shade * 0.7 + n * 0.5 + n2 * 0.25 - 0.2, 0.0, 1.0));
	col *= COLOR.rgb;
	ALBEDO = col;
	ROUGHNESS = 0.85;
	SPECULAR = 0.25;
	vec3 nt = normalize(vec3(n2 - 0.5, n - 0.5, 0.6));
	NORMAL_MAP = nt * 0.5 + 0.5;
	AO = 0.45 + 0.55 * shade;
	BACKLIGHT = col * 0.6;
}
