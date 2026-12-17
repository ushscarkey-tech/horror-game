shader_type spatial;
#include "res://shaders/noise.gdshaderinc"

uniform sampler2D mask : filter_linear, repeat_disable; // R 길, G 숲 바닥, B 마당, A 개울가
uniform vec2 map_origin = vec2(0.0);
uniform float map_size = 120.0;
uniform vec3 dirt_color : source_color = vec3(0.42, 0.36, 0.29);
uniform vec3 path_color : source_color = vec3(0.55, 0.49, 0.40);
uniform vec3 forest_color : source_color = vec3(0.16, 0.19, 0.12);
uniform vec3 moss_color : source_color = vec3(0.20, 0.26, 0.14);
uniform vec3 yard_color : source_color = vec3(0.50, 0.44, 0.36);

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float height_at(vec2 p, float path_w) {
	float h = vnoise2(p * 1.7) * 0.6 + vnoise2(p * 7.0) * 0.25 + vnoise2(p * 23.0) * 0.15;
	// 길은 다져져서 평평하고 바퀴 자국이 있다
	return mix(h, h * 0.4 + 0.15 * vnoise2(p * 5.0), path_w);
}

void fragment() {
	vec2 p = wpos.xz;
	vec2 uv = (p - map_origin) / map_size;
	vec4 m = vec4(0.0, 1.0, 0.0, 0.0);
	if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
		m = texture(mask, uv);
	}
	float n = fbm2(p * 0.35);
	float n2 = vnoise2(p * 3.1);
	// 경계를 노이즈로 흐트린다
	float path_w = smoothstep(0.35, 0.65, m.r + (n2 - 0.5) * 0.35);
	float forest_w = smoothstep(0.3, 0.7, m.g + (n - 0.5) * 0.5);
	float yard_w = smoothstep(0.3, 0.7, m.b + (n2 - 0.5) * 0.3);
	float wet_w = m.a;

	vec3 col = dirt_color * (0.75 + 0.5 * n);
	col = mix(col, moss_color * (0.7 + 0.6 * n2), smoothstep(0.55, 0.8, fbm2(p * 0.12 + 7.0)) * 0.6 * (1.0 - path_w));
	col = mix(col, yard_color * (0.85 + 0.3 * n2), yard_w);
	col = mix(col, forest_color * (0.6 + 0.8 * fbm2(p * 0.8)), forest_w);
	col = mix(col, path_color * (0.82 + 0.36 * n), path_w);
	// 작은 자갈
	float peb = step(0.86, vnoise2(p * 11.0)) * (1.0 - forest_w);
	col = mix(col, col * 1.35, peb * 0.6);
	col = mix(col, col * 0.45, wet_w);

	// 높이(한 번만 계산)를 화면 미분으로 법선에
	float h0 = height_at(p, path_w);
	vec3 dpdx = dFdx(wpos);
	vec3 dpdy = dFdy(wpos);
	vec3 up = vec3(0.0, 1.0, 0.0);
	vec3 r1 = cross(dpdy, up);
	vec3 r2 = cross(up, dpdx);
	float det = dot(dpdx, r1);
	vec3 grad = sign(det) * (dFdx(h0) * r1 + dFdy(h0) * r2);
	vec3 nw = normalize(abs(det) * up - grad * 0.08);
	NORMAL = normalize((VIEW_MATRIX * vec4(nw, 0.0)).xyz);
	ALBEDO = col;
	ROUGHNESS = mix(0.95, 0.35, wet_w);
	SPECULAR = 0.3;
	AO = 0.6 + 0.4 * h0;
	AO_LIGHT_AFFECT = 0.5;
}
