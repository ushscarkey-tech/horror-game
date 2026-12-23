shader_type spatial;
// 당산나무 줄기: 위로 갈수록(잎 속) 그늘져 어둡다
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D nrm : hint_normal, filter_linear_mipmap, repeat_enable;
uniform vec3 tint : source_color = vec3(0.72, 0.66, 0.59);
varying float wy;
void vertex() { wy = (MODEL_MATRIX * vec4(VERTEX, 1.0)).y; }
void fragment() {
	ALBEDO = texture(tex, UV * vec2(3.0, 2.0)).rgb * tint * mix(1.0, 0.1, smoothstep(3.2, 5.9, wy));
	NORMAL_MAP = texture(nrm, UV * vec2(3.0, 2.0)).rgb;
	NORMAL_MAP_DEPTH = 1.5;
	ROUGHNESS = 0.95;
	SPECULAR = 0.2;
}
