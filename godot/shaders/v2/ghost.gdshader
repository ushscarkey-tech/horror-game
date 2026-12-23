shader_type spatial;
render_mode cull_disabled;
// 창귀: 소복 자락이 나부끼고, 머리 다발은 고개가 꺾여도 아래로 늘어진다. 멀어지면 점점이 흩어져 흐려진다
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_enable, hint_default_white;
uniform vec3 tint : source_color = vec3(1.0);
uniform float emis = 0.05;
uniform float rim = 0.25;
uniform bool flutter = false;
uniform bool hang_on = false;
uniform bool cut = false;
uniform float alpha_mul = 1.0;
uniform mat3 hang = mat3(1.0);
void vertex() {
	if (flutter && VERTEX.y < 0.9) {
		float a = atan(VERTEX.z, VERTEX.x);
		float k = (0.9 - VERTEX.y) / 0.9;
		float r = 1.0 + 0.14 * k * sin(TIME * 1.9 + a * 3.0) + 0.07 * k * sin(TIME * 1.1 - a * 6.0);
		VERTEX = vec3(VERTEX.x * r, VERTEX.y + 0.05 * k * sin(TIME * 1.4 + a * 4.0), VERTEX.z * r);
	}
	if (hang_on) {
		vec3 root = COLOR.rgb * COLOR.rgb - vec3(0.5, 0.0, 0.5);
		float w = 0.03 + sin(TIME * 1.3 + UV2.x * 6.283) * 0.06;
		vec3 q = VERTEX - root;
		q.yz = vec2(q.y * cos(w) - q.z * sin(w), q.y * sin(w) + q.z * cos(w));
		VERTEX = root + hang * q;
		NORMAL = hang * NORMAL;
	}
}
void fragment() {
	vec4 t = texture(tex, UV);
	if (cut) { ALPHA = t.a; ALPHA_SCISSOR_THRESHOLD = 0.35; }
	vec2 p = FRAGCOORD.xy;
	if (alpha_mul < 0.995 && fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) > alpha_mul) { discard; }
	if (!FRONT_FACING) { NORMAL = -NORMAL; }
	vec3 c = t.rgb * tint;
	ALBEDO = c;
	float f = pow(1.0 - abs(dot(normalize(NORMAL), normalize(VIEW))), 2.5);
	EMISSION = c * emis + vec3(0.10, 0.14, 0.22) * f * rim;
	ROUGHNESS = 0.9;
	SPECULAR = 0.2;
}
