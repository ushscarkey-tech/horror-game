shader_type spatial;
render_mode cull_disabled;
// 사람 옷과 살: 자리마다 정한 색(UV2.x: 1 두루마기, 2 조끼, 3 바지, 4 살, 5 소매 끝)을 사람마다 바꾼다
uniform sampler2D tex : source_color, filter_linear_mipmap, repeat_enable, hint_default_white;
uniform vec3 base : source_color = vec3(0.53, 0.51, 0.49);
uniform vec2 rep = vec2(2.0);
instance uniform vec3 coat : source_color = vec3(0.88, 0.86, 0.8);
instance uniform vec3 vest : source_color = vec3(0.24, 0.29, 0.4);
instance uniform vec3 pants : source_color = vec3(0.84, 0.81, 0.75);
instance uniform vec3 skin : source_color = vec3(0.8, 0.63, 0.49);
instance uniform vec3 cuff : source_color = vec3(0.92, 0.9, 0.85);
varying vec3 col;
void vertex() {
	int s = int(UV2.x + 0.5);
	vec3 c = COLOR.rgb * COLOR.rgb;
	if (s == 1) c *= coat; else if (s == 2) c *= vest; else if (s == 3) c *= pants; else if (s == 4) c *= skin; else if (s == 5) c *= cuff;
	col = c;
}
void fragment() {
	ALBEDO = col * base * texture(tex, UV * rep).rgb * 1.6;
	if (!FRONT_FACING) { NORMAL = -NORMAL; }
	ROUGHNESS = 0.95;
	SPECULAR = 0.15;
}
