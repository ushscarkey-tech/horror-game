shader_type spatial;
#include "res://shaders/noise.gdshaderinc"
uniform vec3 base_color : source_color = vec3(0.42, 0.41, 0.39);
uniform vec3 dark_color : source_color = vec3(0.2, 0.2, 0.2);
uniform vec3 moss_color : source_color = vec3(0.22, 0.28, 0.15);
uniform float displace = 0.18;
uniform float moss = 0.5;
varying vec3 wpos;
varying vec3 wn;
void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float n = fbm3(VERTEX * 1.6 + float(INSTANCE_ID) * 1.13);
	VERTEX += NORMAL * (n - 0.5) * displace * 2.0;
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}
void fragment() {
	float n = fbm3(wpos * 1.3);
	float c = vnoise3(wpos * 9.0);
	vec3 col = mix(dark_color, base_color, n * 1.2) * (0.85 + 0.3 * c);
	float top = smoothstep(0.3, 0.9, wn.y);
	col = mix(col, moss_color * (0.7 + 0.6 * c), top * moss * smoothstep(0.4, 0.6, fbm3(wpos * 0.7)));
	vec3 nt = normalize(vec3(vnoise3(wpos * 5.0) - 0.5, vnoise3(wpos * 5.0 + 7.0) - 0.5, 0.45));
	NORMAL_MAP = nt * 0.5 + 0.5;
	ALBEDO = col;
	ROUGHNESS = 0.92;
}
