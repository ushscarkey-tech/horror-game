shader_type spatial;
// 장승: 비바람에 바랜 통나무(세로 결, 갈라진 틈, 아래쪽 이끼)와 벗겨진 칠.
// 칠 자리는 UV(x = 정면에서 둘레 거리, y = 꼭대기에서 아래로 거리, 반지름 0.32m 기준)로 그린다.
// 요철은 scripts/jangseung.gd의 _face()에 있다. 자리를 바꾸면 둘 다 고칠 것.
// COLOR.r = 1 여장군, COLOR.g = 파인 정도(0.5 평평, 작을수록 오목)
#include "res://shaders/noise.gdshaderinc"

uniform vec3 wood_light : source_color = vec3(0.42, 0.38, 0.33);
uniform vec3 wood_dark : source_color = vec3(0.15, 0.13, 0.11);
uniform vec3 weather : source_color = vec3(0.5, 0.49, 0.46);

const vec3 P_WHITE = vec3(0.74, 0.71, 0.62);
const vec3 P_BLACK = vec3(0.035, 0.03, 0.028);
const vec3 P_RED = vec3(0.42, 0.07, 0.045);

varying vec3 lpos;

void vertex() {
	lpos = VERTEX;
}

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

float band(float x, float c, float w) { return exp(-pow((x - c) / w, 2.0)); }

// 칠 위에 칠을 덮는다
void lay(inout vec4 p, vec3 c, float a) {
	a = clamp(a, 0.0, 1.0);
	p.rgb = mix(p.rgb, c, a);
	p.a = max(p.a, a);
}

vec4 face_paint(float u, float d, bool fem) {
	float au = abs(u);
	vec4 p = vec4(0.0);
	if (au > 0.4 || d > 1.3) return p;
	float aa = max(fwidth(d), 0.0015);   // 경계 부드럽게(화면 픽셀 크기)

	// 눈썹
	float bc = fem ? 0.27 - 5.0 * (au - 0.03) * (0.18 - au) : 0.25 + (0.18 - au) * 0.45;
	float bt = fem ? 0.007 : 0.016;
	float bw = smoothstep(0.02, 0.045, au) * (1.0 - smoothstep(0.16, 0.19, au));
	float browd = abs(d - bc) - bt;
	float brow = (1.0 - smoothstep(-aa, aa, browd)) * bw;
	if (!fem) {
		// 붓으로 그린 털 결
		float hair = 0.65 + 0.35 * sin(au * 300.0 - d * 140.0);
		brow *= hair;
	}
	lay(p, P_BLACK, brow);

	// 눈
	float ey = fem ? 0.37 : 0.365;
	float er = fem ? 0.042 : 0.052;
	float dx = au - 0.095;
	float dy = (d - ey) * (fem ? 1.45 : 1.12);
	float rr = length(vec2(dx, dy));
	lay(p, P_WHITE, 1.0 - smoothstep(er - aa, er + aa, rr));
	float pr = er * (fem ? 0.36 : 0.3);
	// 남: 눈동자가 가운데로 몰려 노려본다
	float px = dx + (fem ? 0.0 : 0.008);
	float prr = length(vec2(px, dy - (fem ? 0.0 : 0.004)));
	lay(p, P_BLACK, 1.0 - smoothstep(pr - aa, pr + aa, prr));
	// 붉은 눈테(남) / 검은 눈테(여)
	float ring = 1.0 - smoothstep(0.0, aa * 1.5, abs(rr - er - 0.003) - (fem ? 0.0025 : 0.0035));
	lay(p, fem ? P_BLACK : P_RED, ring);

	// 콧구멍
	float n1 = fem ? 0.53 : 0.57;
	float nos = length(vec2((au - (fem ? 0.022 : 0.032)) / 0.012, (d - n1 - 0.004) / 0.007));
	lay(p, P_BLACK * 0.5, 1.0 - smoothstep(0.8, 1.0, nos));

	// 입
	float dm = fem ? 0.63 : 0.68;
	float mw = fem ? 0.075 : 0.14;
	float oh0 = fem ? 0.016 : 0.04;
	float dmc = dm - (fem ? 0.012 : 0.03) * pow(au / mw, 2.0);
	if (au < mw * 1.15) {
		float q = min(au / mw, 1.0);
		float oh = oh0 * sqrt(max(0.0, 1.0 - q * q));
		float md = abs(d - dmc);
		float inside = (1.0 - smoothstep(oh - aa, oh + aa, md)) * step(au, mw);
		lay(p, P_BLACK * 0.4, inside);
		float gap = mod(au + 0.013, 0.026);
		float tooth = smoothstep(0.0, 0.004, gap) * smoothstep(0.026, 0.022, gap);
		float row = smoothstep(0.002, 0.005, md) * (1.0 - smoothstep(oh - 0.006, oh - 0.002, md));
		lay(p, mix(P_WHITE, P_WHITE * 0.75, md / max(oh, 0.001)), inside * tooth * row);
		// 입술
		float lip = (1.0 - smoothstep(0.0, aa * 1.5, abs(md - oh - 0.007) - (fem ? 0.006 : 0.008))) * smoothstep(mw * 1.12, mw * 0.98, au);
		lay(p, P_RED, lip * (1.0 - inside));
	}

	if (fem) {
		// 연지·곤지
		float rouge = length(vec2(au - 0.15, d - 0.49));
		lay(p, P_RED, 0.85 * (1.0 - smoothstep(0.022 - aa, 0.022 + aa, rouge)));
		float gonji = length(vec2(au, d - 0.21));
		lay(p, P_RED, 0.85 * (1.0 - smoothstep(0.012 - aa, 0.012 + aa, gonji)));
	} else {
		// 송곳니
		float fb = dm + 0.045;
		float ft = dm - 0.075;
		if (d > ft && d < fb) {
			float t2 = (fb - d) / (fb - ft);
			float fw = 0.02 * (1.0 - t2) + 0.003;
			float fd = abs(au - 0.095 - t2 * 0.01);
			lay(p, P_WHITE, 1.0 - smoothstep(fw - aa, fw + aa, fd));
		}
		// 콧수염
		float mc = n1 + 0.035 + au * 0.22 + au * au * 1.2;
		float mus = (1.0 - smoothstep(-aa, aa, abs(d - mc) - 0.011 * (1.0 - au * 4.0))) * smoothstep(0.015, 0.035, au) * (1.0 - smoothstep(0.17, 0.2, au));
		lay(p, P_BLACK, mus * (0.7 + 0.3 * sin(au * 400.0 + d * 200.0)));
		// 턱수염
		float b0 = dm + 0.065;
		float bwid = 0.16 - (d - b0) * 0.12;
		float edge = smoothstep(bwid + 0.004, bwid - 0.004, au) * smoothstep(b0 - 0.01, b0 + 0.01, d) * smoothstep(1.12, 1.06, d);
		float strand = 0.5 + 0.5 * sin(u * 230.0 + sin(d * 30.0) * 2.0);
		lay(p, P_BLACK, edge * (0.45 + 0.5 * strand));
	}
	return p;
}

void fragment() {
	float ang = atan(lpos.x, lpos.z);
	float arc = ang * 0.34;
	float grain = fbm3(vec3(arc * 18.0, lpos.y * 1.6, 1.7));
	float fine = vnoise3(vec3(arc * 140.0, lpos.y * 9.0, 3.1));
	float rings = 0.5 + 0.5 * sin(arc * 90.0 + grain * 7.0);
	// 갈라진 틈: 길고 넓게, 몇 개만
	float cn = vnoise2(vec2(arc * 9.0, lpos.y * 0.35));
	float crack = smoothstep(0.03, 0.0, abs(cn - 0.5)) * smoothstep(0.45, 0.75, vnoise2(vec2(arc * 4.0 + 5.0, lpos.y * 0.7)));
	vec3 wood = mix(wood_dark, wood_light, clamp(grain * 1.25 - 0.15 + rings * 0.12 + fine * 0.12, 0.0, 1.0));
	float bleach = smoothstep(0.4, 0.7, fbm3(vec3(arc * 4.0, lpos.y * 0.6, 9.0)));
	wood = mix(wood, weather * (0.75 + fine * 0.3), 0.2 + bleach * 0.5);
	// 아래쪽: 흙물, 이끼
	float low = smoothstep(0.8, 0.0, lpos.y);
	wood = mix(wood, vec3(0.13, 0.15, 0.08), low * 0.7 * vnoise2(vec2(arc * 15.0, lpos.y * 5.0)));
	// 깎인 오목한 곳은 그늘지고 손때가 탔다
	float cav = smoothstep(0.5, 0.2, COLOR.g);
	wood *= 1.0 - cav * 0.55;
	wood *= 1.0 - crack * 0.7;
	// 칠: 군데군데 벗겨지고 결이 비친다
	vec4 pt = face_paint(UV.x, UV.y, COLOR.r > 0.5);
	float flake = smoothstep(0.3, 0.5, fbm3(lpos * 26.0) * 0.75 + fine * 0.35);
	float pa = pt.a * mix(0.3, 0.95, flake);
	vec3 paint = pt.rgb * (0.85 + grain * 0.25);
	vec3 col = mix(wood, paint, pa);
	float h = grain * 0.5 + fine * 0.5 - crack * 1.2;
	NORMAL = bump_normal(normalize(NORMAL), VERTEX, h, mix(0.006, 0.002, pa));
	ALBEDO = col;
	ROUGHNESS = mix(0.93, 0.72, pa);
	SPECULAR = 0.3;
}
