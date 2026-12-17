shader_type spatial;
// 탁한 눈: 흐린 흰자, 잿빛 홍채, 작은 동공
uniform vec3 center_l = vec3(0.0);
uniform vec3 center_r = vec3(0.0);
uniform vec3 look = vec3(0.0, 0.0, -1.0);
varying vec3 lp;
void vertex() { lp = VERTEX; }
void fragment() {
	vec3 c = distance(lp, center_l) < distance(lp, center_r) ? center_l : center_r;
	float d = dot(normalize(lp - c), normalize(look));
	vec3 col = vec3(0.42, 0.41, 0.36);
	col = mix(col, vec3(0.35, 0.36, 0.34), smoothstep(0.86, 0.9, d));
	col = mix(col, vec3(0.02), smoothstep(0.975, 0.985, d));
	ALBEDO = col;
	ROUGHNESS = 0.05;
	SPECULAR = 0.9;
}
