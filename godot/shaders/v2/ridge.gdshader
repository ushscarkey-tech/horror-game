shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, shadows_disabled, depth_draw_always, blend_mix;
// 산 능선: 아래로 갈수록 하늘에 묻힌다. 하늘 위에 어두운 막을 덮는 식이라 안개가 짙든 옅든 하늘빛과 이어진다
uniform vec3 sky_horizon : source_color = vec3(0.11, 0.157, 0.251);
uniform float depth = 0.4;
varying float h;
void vertex() { h = (MODEL_MATRIX * vec4(VERTEX, 1.0)).y; }
void fragment() {
	ALBEDO = sky_horizon * 0.12;
	ALPHA = 1.0 - mix(max(0.97, depth), depth, smoothstep(0.0, 44.0, h));
}
