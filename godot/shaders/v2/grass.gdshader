shader_type spatial;
render_mode cull_disabled;
// 풀: 그림 네 가지 가운데 하나를 자리마다 고른다. 땅과 같은 쪽으로 빛을 받는다.
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_disable;
uniform float bright = 1.0;
varying flat vec3 icol;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	float up = 1.0 - UV.y;
	UV.x = (UV.x + floor(fract(o.x * 7.13 + o.z * 3.7) * 4.0)) * 0.25;
	float ph = o.x * 0.37 + o.z * 0.23;
	float gust = 0.6 + 0.4 * sin(TIME * 0.31 + ph * 0.4);
	VERTEX.x += sin(TIME * 1.3 + ph) * 0.09 * up * up * gust;
	VERTEX.z += cos(TIME * 0.9 + ph * 1.7) * 0.06 * up * up * gust;
	NORMAL = vec3(0.0, 1.0, 0.0);
	icol = COLOR.rgb;
}
void fragment() {
	vec4 t = texture(tex, UV);
	ALPHA = t.a;
	ALPHA_SCISSOR_THRESHOLD = 0.34;
	if (!FRONT_FACING) { NORMAL = -NORMAL; }
	ALBEDO = t.rgb * icol * bright * mix(0.35, 1.0, smoothstep(0.0, 0.55, 1.0 - UV.y));
	ROUGHNESS = 0.95;
	SPECULAR = 0.1;
}
