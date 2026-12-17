shader_type spatial;
render_mode blend_mix, cull_disabled, depth_draw_always;
#include "res://shaders/noise.gdshaderinc"
// 창귀 소복: 아래로 갈수록 해지고 투명해지며 천천히 나부낀다
uniform vec3 cloth_color : source_color = vec3(0.78, 0.77, 0.72);
uniform float alpha_mul = 1.0;
varying float yy;
varying vec3 lp;
void vertex() {
	yy = VERTEX.y;
	float flap = (1.0 - smoothstep(0.0, 1.6, VERTEX.y));
	VERTEX.x += sin(TIME * 1.7 + VERTEX.y * 3.0 + VERTEX.z * 4.0) * 0.08 * flap;
	VERTEX.z += cos(TIME * 1.3 + VERTEX.y * 2.5 + VERTEX.x * 3.0) * 0.08 * flap;
	lp = VERTEX;
}
void fragment() {
	float tatter = fbm3(lp * vec3(8.0, 1.5, 8.0));
	float edge = smoothstep(0.0, 0.7, yy + tatter * 0.6 - 0.15);
	if (edge < 0.05) discard;
	float dirt = fbm3(lp * 3.0);
	float stain = smoothstep(0.55, 0.75, fbm3(lp * 5.0 + 11.0));
	ALBEDO = cloth_color * (0.65 + 0.35 * dirt) * mix(0.45, 1.0, smoothstep(0.0, 1.2, yy)) * mix(1.0, 0.55, stain);
	ALPHA = edge * alpha_mul;
	ROUGHNESS = 0.9;
	BACKLIGHT = vec3(0.3);
}
