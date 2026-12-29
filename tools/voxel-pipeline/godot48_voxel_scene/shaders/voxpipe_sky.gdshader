shader_type sky;

// VOXPIPE-001 — Stylized painterly golden-hour / moody-teal / studio sky shader
uniform vec3 top_color : source_color = vec3(0.16, 0.45, 0.80);
uniform vec3 mid_color : source_color = vec3(0.42, 0.70, 0.92);
uniform vec3 horizon_color : source_color = vec3(1.0, 0.82, 0.56);
uniform vec3 bottom_color : source_color = vec3(0.16, 0.34, 0.46);
uniform vec3 sun_color : source_color = vec3(1.0, 0.88, 0.58);
uniform float sun_size = 0.08;
uniform float sun_glow = 0.65;
uniform vec3 cloud_light : source_color = vec3(1.0, 0.93, 0.82);
uniform vec3 cloud_dark : source_color = vec3(0.60, 0.69, 0.82);
uniform float cloud_strength = 0.55;
uniform float cloud_scale = 2.2;
uniform float horizon_power = 0.42;
uniform float bottom_cloud_sea = 0.0;
uniform float studio_mode = 0.0;
uniform vec3 studio_center_color : source_color = vec3(0.94, 0.98, 1.0);
uniform vec3 studio_edge_color : source_color = vec3(0.80, 0.89, 0.95);

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float noise2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float amp = 0.5;
	for (int i = 0; i < 4; i++) {
		v += amp * noise2(p);
		p = p * 2.03 + vec2(17.1, 31.7);
		amp *= 0.5;
	}
	return v;
}

void sky() {
	vec3 dir = normalize(EYEDIR);

	if (studio_mode > 0.5) {
		// Clean radial studio backdrop centered softly behind hero (-Z, slightly down)
		vec3 center_dir = normalize(vec3(0.0, -0.32, -0.95));
		float d = clamp(distance(dir, center_dir) / 0.85, 0.0, 1.0);
		float rad = smoothstep(0.0, 1.0, d);
		COLOR = mix(studio_center_color, studio_edge_color, rad);
	} else {
		float y = dir.y;
		vec3 col;
		if (y >= 0.0) {
			float t_h = pow(clamp(y / max(horizon_power, 0.01), 0.0, 1.0), 0.78);
			float t_m = smoothstep(horizon_power * 0.75, 0.70, y);
			col = mix(horizon_color, mid_color, clamp(t_h, 0.0, 1.0));
			col = mix(col, top_color, t_m);
		} else {
			float t_b = clamp(-y / 0.55, 0.0, 1.0);
			col = mix(horizon_color * 0.82, bottom_color, smoothstep(0.0, 1.0, t_b));
		}

		vec3 ldir = normalize(LIGHT0_DIRECTION);
		float sd = max(dot(dir, ldir), 0.0);
		col += sun_color * pow(sd, 10.0) * sun_glow * 0.48;
		col += sun_color * pow(sd, 130.0) * sun_glow * 0.75;
		col += sun_color * smoothstep(1.0 - sun_size, 1.0 - sun_size * 0.5, sd) * 1.1;

		if (cloud_strength > 0.005) {
			vec2 uv_sky = dir.xz / (abs(dir.y) + 0.38);
			float c1 = fbm(uv_sky * cloud_scale + vec2(1.7, 3.1));
			float c2 = fbm(uv_sky * cloud_scale * 1.9 + vec2(8.2, 2.4));
			float cloud_mask = smoothstep(0.45, 0.74, c1 * 0.72 + c2 * 0.28);
			float cloud_lit = clamp(0.30 + 0.70 * dot(normalize(vec3(dir.x, 0.35, dir.z)), ldir), 0.0, 1.0);
			vec3 cloud_col = mix(cloud_dark, cloud_light, cloud_lit);
			float sky_fade = smoothstep(-0.05, 0.20, y) * (1.0 - smoothstep(0.70, 0.98, y) * 0.45);
			col = mix(col, cloud_col, cloud_mask * cloud_strength * sky_fade);
		}

		if (y < 0.0 && bottom_cloud_sea > 0.005) {
			vec2 uv_low = dir.xz / (-dir.y * 0.55 + 0.32);
			float cl = fbm(uv_low * 1.35 + vec2(4.2, 9.5));
			float sea_mask = smoothstep(0.28, 0.76, cl) * bottom_cloud_sea * smoothstep(0.02, 0.45, -y);
			vec3 sea_col = mix(cloud_dark, cloud_light, 0.72 + 0.28 * cl);
			col = mix(col, sea_col, sea_mask);
		}
		COLOR = col;
	}
}
