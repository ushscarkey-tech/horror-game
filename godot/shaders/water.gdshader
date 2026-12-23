shader_type spatial;
render_mode ambient_light_disabled;
#include "res://shaders/noise.gdshaderinc"
// 비치는 하늘색(반사 그림 대신 간단히)
uniform vec3 sky_color : source_color = vec3(0.13, 0.17, 0.25);
uniform vec3 deep_color : source_color = vec3(0.02, 0.04, 0.05);
varying vec3 wpos;
void vertex() { wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 p = wpos.xz;
	float t = TIME;
	float e = 0.05;
	float h0 = vnoise2(p * 1.5 + vec2(0.0, t * 0.6)) + vnoise2(p * 4.0 - vec2(t * 0.3, t * 0.9)) * 0.4;
	float hx = vnoise2((p + vec2(e, 0)) * 1.5 + vec2(0.0, t * 0.6)) + vnoise2((p + vec2(e, 0)) * 4.0 - vec2(t * 0.3, t * 0.9)) * 0.4;
	float hz = vnoise2((p + vec2(0, e)) * 1.5 + vec2(0.0, t * 0.6)) + vnoise2((p + vec2(0, e)) * 4.0 - vec2(t * 0.3, t * 0.9)) * 0.4;
	vec3 nw = normalize(vec3((h0 - hx) / e * 0.04, 1.0, (h0 - hz) / e * 0.04));
	NORMAL = normalize((VIEW_MATRIX * vec4(nw, 0.0)).xyz);
	ALBEDO = deep_color;
	METALLIC = 0.0;
	float fres = pow(1.0 - max(dot(NORMAL, VIEW), 0.0), 3.0);
	EMISSION = sky_color * (0.1 + fres * 0.75);
	ROUGHNESS = 0.12;
	SPECULAR = 0.5;
}
