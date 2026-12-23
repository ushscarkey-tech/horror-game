shader_type spatial;
// 잎 속의 어두운 덩어리
varying flat vec3 icol;
void vertex() { icol = COLOR.rgb; NORMAL = normalize(mix(NORMAL, normalize(VERTEX), 0.75)); }
void fragment() { ALBEDO = icol; ROUGHNESS = 1.0; SPECULAR = 0.0; }
