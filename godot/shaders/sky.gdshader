shader_type sky;
#include "res://shaders/noise.gdshaderinc"
uniform vec3 zenith : source_color = vec3(0.012, 0.016, 0.035);
uniform vec3 horizon : source_color = vec3(0.05, 0.06, 0.09);
uniform vec3 dawn : source_color = vec3(0.35, 0.18, 0.12);
uniform float dawn_amount = 0.0;
uniform float star_amount = 1.0;

void sky() {
	vec3 d = EYEDIR;
	float up = clamp(d.y, -0.2, 1.0);
	vec3 col = mix(horizon, zenith, pow(clamp(up, 0.0, 1.0), 0.45));
	// 동쪽(+X) 새벽빛
	float east = clamp(dot(normalize(vec3(d.x, 0.0, d.z)), vec3(1, 0, 0)) * 0.5 + 0.5, 0.0, 1.0);
	col += dawn * dawn_amount * pow(east, 3.0) * exp(-max(up, 0.0) * 6.0);
	if (AT_CUBEMAP_PASS == false && d.y > 0.0) {
		// 별
		vec3 sp = d * 380.0;
		vec3 cell = floor(sp);
		float r = hash13(cell);
		vec3 fp = fract(sp) - 0.5;
		float star = step(0.9965, r) * smoothstep(0.18, 0.0, length(fp));
		float tw = 0.6 + 0.4 * sin(TIME * (1.0 + r * 3.0) + r * 50.0);
		// 은하수 띠
		float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.2, 1.0))) * 4.0, 2.0));
		float milk = fbm3(d * 12.0) * band;
		col += vec3(0.8, 0.85, 1.0) * star * tw * 1.8 * star_amount * smoothstep(0.0, 0.15, d.y);
		col += vec3(0.05, 0.055, 0.08) * milk * star_amount;
	}
	if (d.y < 0.0) { col = horizon * 0.6; }
	COLOR = col;
}
