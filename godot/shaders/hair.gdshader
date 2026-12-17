shader_type spatial;
render_mode cull_disabled;
// 젖은 긴 머리카락 가닥: UV.x 가로, UV.y 뿌리에서 끝으로
#include "res://shaders/noise.gdshaderinc"
uniform float sway = 1.0;
varying float vy;
void vertex() {
	vy = UV.y;
	float s = sin(TIME * 0.9 + VERTEX.x * 9.0 + VERTEX.z * 7.0) * 0.012 * UV.y * UV.y * sway;
	VERTEX.x += s;
	VERTEX.z += s * 0.7;
}
void fragment() {
	float strands = vnoise2(vec2(UV.x * 14.0, UV.y * 1.5)) ;
	float edge = 1.0 - abs(UV.x - 0.5) * 2.0;
	float a = smoothstep(0.0, 0.35, edge) * (0.55 + 0.6 * strands);
	a *= 1.0 - smoothstep(0.85, 1.0, UV.y) * (0.5 + 0.5 * strands);
	ALPHA = a;
	ALPHA_SCISSOR_THRESHOLD = 0.45;
	ALBEDO = vec3(0.012, 0.011, 0.011) * (0.7 + 0.6 * strands);
	ROUGHNESS = 0.3;
	SPECULAR = 0.35;
}
