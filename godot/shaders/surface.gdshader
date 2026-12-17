shader_type spatial;
// 회벽, 흙벽, 나무, 돌 등 일반 표면: 월드 좌표 3방향 노이즈로 얼룩과 요철
#include "res://shaders/noise.gdshaderinc"

uniform vec3 base_color : source_color = vec3(0.8);
uniform vec3 dark_color : source_color = vec3(0.5);
uniform float noise_scale = 1.0;
uniform vec3 stretch = vec3(1.0); // 나뭇결처럼 한 방향으로 늘이기
uniform float bump = 0.4;
uniform float roughness = 0.9;
uniform float streak = 0.0;  // 아래로 흘러내린 얼룩
uniform vec3 emission_color : source_color = vec3(0.0);
uniform float emission_energy = 0.0;

varying vec3 wpos;
varying vec3 wnrm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

float pat(vec3 p) {
	vec3 q = p * noise_scale * stretch;
	return fbm3(q) * 0.75 + vnoise3(q * 6.0) * 0.25;
}

// 화면 미분으로 요철(픽셀마다 노이즈를 한 번만 계산해서 가볍다)
vec3 bump_normal(vec3 nrm, vec3 pos, float h, float k) {
	vec3 dpdx = dFdx(pos);
	vec3 dpdy = dFdy(pos);
	float dhx = dFdx(h);
	float dhy = dFdy(h);
	vec3 r1 = cross(dpdy, nrm);
	vec3 r2 = cross(nrm, dpdx);
	float det = dot(dpdx, r1);
	vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
	return normalize(abs(det) * nrm - grad * k);
}

void fragment() {
	float n = pat(wpos);
	float s = 0.0;
	if (streak > 0.0) {
		s = smoothstep(0.55, 0.9, vnoise2(vec2(wpos.x * 3.0 + wpos.z * 3.0, wpos.y * 0.25))) * streak;
		s *= smoothstep(2.5, 0.0, wpos.y - 0.6);
	}
	vec3 col = mix(dark_color, base_color, clamp(n * 1.3 - 0.1, 0.0, 1.0));
	col *= 1.0 - s * 0.45;
	vec3 nw = bump_normal(normalize(wnrm), wpos, n, bump * 0.05);
	NORMAL = normalize((VIEW_MATRIX * vec4(nw, 0.0)).xyz);
	ALBEDO = col;
	ROUGHNESS = roughness;
	EMISSION = emission_color * emission_energy;
}
