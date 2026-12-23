shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, shadows_disabled;
// 1인칭 손: 옆에 든 등불과 달빛만으로 밝힌다(장면의 등불은 손에 너무 가까워 하얗게 탄다)
uniform vec3 coat : source_color = vec3(0.88, 0.86, 0.8);
uniform vec3 skin : source_color = vec3(0.8, 0.63, 0.49);
uniform vec3 cuff : source_color = vec3(0.92, 0.9, 0.85);
uniform vec3 lamp_view = vec3(0.1, -0.1, -0.3);
uniform float power = 1.0;
uniform bool ghost = false;
uniform float gain = 1.5;
varying vec3 col;
void vertex() {
	int s = int(UV2.x + 0.5);
	vec3 c = COLOR.rgb * COLOR.rgb;
	if (s == 1) c *= coat; else if (s == 4) c *= skin; else if (s == 5) c *= cuff;
	col = c;
}
void fragment() {
	vec3 n = normalize(NORMAL);
	if (dot(n, VERTEX) > 0.0) n = -n;
	vec3 c;
	if (ghost) {
		float r = 1.0 - abs(dot(n, normalize(VERTEX)));
		c = col * (0.10 + 0.22 * max(0.0, n.y * 0.6 + 0.4)) + vec3(0.10, 0.14, 0.22) * pow(r, 2.5);
	} else {
		vec3 l = (lamp_view - VERTEX) / 0.42;
		float d = length(l);
		l /= d;
		float wrap = max(0.0, dot(n, l) * 0.75 + 0.25);
		c = col * (vec3(0.034, 0.038, 0.052) * (0.7 + 0.5 * n.y) + vec3(0.06, 0.032, 0.016) * power + vec3(1.0, 0.6, 0.33) * power * wrap * 0.17 / (0.05 + d * d));
	}
	ALBEDO = c * gain;
}
