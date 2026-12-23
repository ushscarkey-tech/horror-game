shader_type spatial;
// 땅: 이끼 낀 흙, 다져진 길, 낙엽 사진을 mask로 섞는다. mask R 길·마당, G 낙엽, B 그늘(집·담·나무 밑), A 젖은 흙
uniform sampler2D mask : filter_linear_mipmap, repeat_disable;
uniform sampler2D soil : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D soil_n : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D yard : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D litter : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float map_size = 120.0;
uniform float bright = 1.0;
varying vec2 wp;
void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
	TANGENT = vec3(1.0, 0.0, 0.0);
	BINORMAL = vec3(0.0, 0.0, -1.0);
}
void fragment() {
	vec2 uv = wp / map_size;
	vec3 gs = texture(soil, wp * 0.22).rgb;
	vec3 far1 = texture(soil, wp * 0.0301 + 0.31).rgb;
	vec4 gm = texture(mask, clamp(uv, 0.0, 1.0));
	vec2 e = abs(uv - 0.5) * 2.0;
	float outside = smoothstep(0.98, 1.1, max(e.x, e.y));
	gm.rba *= 1.0 - smoothstep(1.0, 1.04, max(e.x, e.y));
	float n = gs.g * 1.3 + far1.r * 0.9 - 0.42;
	vec3 pa = texture(yard, wp * 0.31).rgb;
	vec3 pb = texture(yard, wp * 0.083 + 0.4).rgb;
	vec3 li = texture(litter, wp * 0.42).rgb;
	float kp = smoothstep(0.30, 0.72, gm.r + n * 0.55) * (1.0 - outside);
	float kl = smoothstep(0.25, 0.8, max(gm.g, outside) + n * 0.6);
	vec3 c = gs * vec3(0.80, 0.88, 0.62) * (0.55 + far1.g * 1.35);
	c = mix(c, li * vec3(1.45, 1.3, 1.12), kl * 0.9);
	c = mix(c, pa * vec3(0.50, 0.465, 0.40) * (0.35 + pb.r * 1.2), kp);
	c *= 1.0 - 0.72 * smoothstep(0.0, 1.0, gm.b);
	c *= 1.0 - 0.5 * gm.a;
	ALBEDO = c * 1.25 * bright;
	NORMAL_MAP = texture(soil_n, wp * 0.22).rgb;
	NORMAL_MAP_DEPTH = 1.1;
	ROUGHNESS = mix(0.95, 0.45, gm.a);
	SPECULAR = 0.25;
}
