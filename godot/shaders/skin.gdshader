shader_type spatial;
// 창귀 피부: 핏기 없는 잿빛, 푸른 핏줄, 꺼진 눈두덩, 젖은 윤기
#include "res://shaders/noise.gdshaderinc"
uniform vec3 skin : source_color = vec3(0.47, 0.49, 0.47);
uniform vec3 eye_l = vec3(0.0);
uniform vec3 eye_r = vec3(0.0);
varying vec3 lp;
void vertex() { lp = VERTEX; }
void fragment() {
	float mott = fbm3(lp * 18.0);
	vec3 col = skin * (0.8 + 0.3 * mott);
	// 핏줄
	float v = abs(fbm3(lp * vec3(30.0, 12.0, 30.0)) - 0.5);
	col = mix(col, vec3(0.32, 0.38, 0.46), smoothstep(0.035, 0.0, v) * 0.55);
	// 눈두덩: 검푸르게 꺼짐
	float de = min(distance(lp, eye_l), distance(lp, eye_r));
	float sock = smoothstep(0.055, 0.015, de);
	col = mix(col, vec3(0.08, 0.07, 0.09), sock * 0.85);
	// 얼룩진 흙
	col *= mix(1.0, 0.6, smoothstep(0.65, 0.8, fbm3(lp * 6.0 + 3.0)));
	ALBEDO = col;
	ROUGHNESS = mix(0.35, 0.6, mott);
	SPECULAR = 0.6;
	SSS_STRENGTH = 0.25;
	RIM = 0.35;
	RIM_TINT = 0.2;
}
