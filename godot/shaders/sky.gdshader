shader_type sky;
// 웹 v2와 같은 하늘: 별, 은하수, 엷은 구름, 새벽에 뜨는 그믐달.
// 주변광(반사 그림)에는 하늘 대신 위아래 두 색만 준다. TIME을 쓰지 않아 매 프레임 다시 굽지 않는다.
uniform vec3 zenith : source_color = vec3(0.008, 0.012, 0.035);
uniform vec3 horizon : source_color = vec3(0.11, 0.157, 0.251);
uniform vec3 dawn : source_color = vec3(0.416, 0.29, 0.322);
uniform float dawn_amount = 0.0;
uniform float star_amount = 1.0;
uniform float haze = 0.0;   // 안개가 짙을수록 하늘도 안개빛에 묻힌다
uniform vec3 amb_top : source_color = vec3(0.627, 0.682, 0.816);
uniform vec3 amb_bottom : source_color = vec3(0.431, 0.369, 0.282);

float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fb(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 3.0) * 0.27 + n2(p * 4.3 + 7.0) * 0.15 + n2(p * 8.7) * 0.08; }

void sky() {
	vec3 d = EYEDIR;
	if (AT_CUBEMAP_PASS) {
		COLOR = mix(amb_bottom, amb_top, d.y * 0.5 + 0.5);
	} else {
		float h = d.y;
		vec3 c = mix(horizon, zenith, smoothstep(-0.02 + haze * 0.2, 0.55 + haze * 0.25, h));
		float east = max(0.0, d.x) * 0.7 + 0.3;
		c += dawn * dawn_amount * pow(1.0 - clamp(abs(h), 0.0, 1.0), 7.0) * east;
		if (h > 0.0) {
			vec3 ax = normalize(vec3(0.55, 0.42, -0.72));
			float band = dot(d, ax);
			vec2 sp = vec2(atan(d.z, d.x) * 3.0, h * 5.0);
			float mw = exp(-band * band * 26.0) * smoothstep(0.02, 0.4, h);
			c += vec3(0.055, 0.062, 0.095) * mw * (0.25 + 1.3 * pow(fb(sp * 2.0 + 11.0), 1.6)) * (1.0 - dawn_amount * 0.8);
			vec3 s = d * 260.0;
			float r = h3(floor(s));
			float st = step(0.9955, r) * smoothstep(0.32, 0.05, length(fract(s) - 0.5));
			c += vec3(0.8 + fract(r * 971.0) * 0.25, 0.9, 1.15 - fract(r * 971.0) * 0.3) * st * (0.2 + pow(fract(r * 7919.0), 5.0) * 1.8) * star_amount * smoothstep(0.02, 0.15, h);
		}
		vec2 cp = d.xz / max(h + 0.12, 0.05) * 0.9;
		float cl = smoothstep(0.48, 0.82, fb(cp)) * smoothstep(0.03, 0.3, h);
		c = mix(c, horizon * 0.62 + dawn * dawn_amount * 0.12, cl * 0.6);
		float up = dawn_amount;
		vec3 md = normalize(vec3(0.93, 0.05 + up * 0.2, 0.36));
		vec3 mr = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
		vec3 mu = cross(mr, md);
		if (dot(d, md) > 0.0) {
			vec2 m = vec2(dot(d, mr), dot(d, mu));
			float disc = smoothstep(0.0265, 0.0245, length(m));
			float bite = smoothstep(0.0265, 0.0285, length(m - vec2(0.0085, 0.0045)));
			c += (vec3(1.0, 0.9, 0.72) * disc * bite * 1.5 + vec3(0.1, 0.09, 0.08) * disc * 0.25 + vec3(0.16, 0.14, 0.12) * exp(-length(m) * 16.0)) * smoothstep(0.0, 0.25, up) * (1.0 - cl * 0.7);
		}
		COLOR = c;
	}
}
