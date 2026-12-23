shader_type spatial;
// 굴 바위, 돌 제단: 세 방향에서 사진을 비춰 이음매가 없다
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_enable;
uniform vec3 tint : source_color = vec3(0.6);
uniform float scale = 0.3;
varying vec3 wp;
varying vec3 wn;
void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = normalize(mat3(MODEL_MATRIX) * NORMAL);
}
void fragment() {
	vec3 b = pow(abs(normalize(wn)), vec3(4.0));
	b /= b.x + b.y + b.z;
	vec3 q = wp * scale;
	vec3 c = texture(tex, q.zy).rgb * b.x + texture(tex, q.xz).rgb * b.y + texture(tex, q.xy).rgb * b.z;
	vec3 d = texture(tex, q.zy * 3.3).rgb * b.x + texture(tex, q.xz * 3.3).rgb * b.y + texture(tex, q.xy * 3.3).rgb * b.z;
	float h = c.g * 0.7 + d.g * 0.45;
	ALBEDO = tint * c * (0.45 + d.g * 0.75) * 1.5 * mix(0.45, 1.0, smoothstep(-0.1, 0.9, wp.y));
	vec3 sx = dFdx(VERTEX), sy = dFdy(VERTEX);
	vec3 r1 = cross(sy, NORMAL), r2 = cross(NORMAL, sx);
	float dt = dot(sx, r1);
	vec2 dh = vec2(dFdx(h), dFdy(h)) * 0.16 * smoothstep(30.0, 6.0, length(VERTEX));
	NORMAL = normalize(abs(dt) * NORMAL - sign(dt) * (dh.x * r1 + dh.y * r2));
	ROUGHNESS = 0.92;
	SPECULAR = 0.25;
}
