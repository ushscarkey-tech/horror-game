shader_type spatial;
render_mode cull_disabled;
// 잎 뭉치, 솔가지 그림 판. 뒷면도 바깥 법선을 써서 잎덩이가 둥글게 빛을 받는다. 바람에 흔들린다.
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_disable;
uniform float wind = 0.09;
uniform float bright = 1.0;
varying flat vec3 icol;
void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float ph = w.x * 0.21 + w.z * 0.17;
	float amp = clamp(w.y * 0.025, 0.0, wind);
	VERTEX.x += sin(TIME * 0.9 + ph) * amp * 0.6;
	VERTEX.z += cos(TIME * 0.7 + ph * 1.3) * amp * 0.45;
	icol = COLOR.rgb;
}
void fragment() {
	vec4 t = texture(tex, UV);
	ALBEDO = t.rgb * icol * bright;
	ALPHA = t.a;
	ALPHA_SCISSOR_THRESHOLD = 0.4;
	if (!FRONT_FACING) { NORMAL = -NORMAL; }
	ROUGHNESS = 0.95;
	SPECULAR = 0.1;
	BACKLIGHT = t.rgb * icol * 0.25;
}
