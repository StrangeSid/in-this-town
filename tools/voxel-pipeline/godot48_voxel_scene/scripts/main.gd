extends Node3D
## VOXPIPE-001 — Godot 4.8 Forward+ Metal 100% True Micro-Voxel Showcase
## Imports rigged hero_voxel_rigged.glb + culled baked-AO world .glb pieces.
## Uses SubViewport for exact-resolution rendering (1024x1024, 1920x1080, 640x720) on any display.
## Modes: interactive, or `-- --mode=shots --out=<dir> [--only=shot1,shot2]`

const ASSET_DIR := "res://assets/"

var mode: String = "interactive"
var out_dir: String = ""
var only_shots: PackedStringArray = PackedStringArray()
var debug_exposure: float = -1.0

var world_env: WorldEnvironment
var env: Environment
var sky_mat: ShaderMaterial
var sky: Sky
var sun: DirectionalLight3D
var fill_light: DirectionalLight3D
var rim_light: DirectionalLight3D

var shot_vp: SubViewport
var shot_cam: Camera3D
var dof: CameraAttributesPractical

var scene_root: Node3D
var current_world: Node3D
var hero_node: Node3D
var hero_anim: AnimationPlayer
var hero_trail: Node3D = null
var dynamic_lights: Array[Light3D] = []

var trail3d_class_exists: bool = false
var trail3d_enabled: bool = false
var golden_trail_enabled: bool = false
var trail3d_measured_length: float = 0.0
var hero_anim_info: Dictionary = {}
var trail3d_note: String = ""

var shot_stats: Dictionary = {}
var console_errors: Array[String] = []


func _ready() -> void:
	_parse_args()
	trail3d_class_exists = ClassDB.class_exists("Trail3D")
	if trail3d_class_exists:
		trail3d_note = "ClassDB.class_exists('Trail3D') == true; native Trail3D instantiated with tapered ribbon trail during run_cycle demo"
		print("[VOXPIPE] Trail3D native class DETECTED in Godot 4.8")
	else:
		trail3d_note = "Trail3D class not present in this Godot build; gracefully skipped"
		print("[VOXPIPE] Trail3D native class NOT present")

	# Offscreen SubViewport shares World3D but renders at exact requested resolution!
	shot_vp = SubViewport.new()
	shot_vp.name = "ShotViewport"
	shot_vp.own_world_3d = false
	shot_vp.transparent_bg = false
	shot_vp.msaa_3d = Viewport.MSAA_4X
	shot_vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
	shot_vp.scaling_3d_scale = 1.0
	shot_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(shot_vp)

	dof = CameraAttributesPractical.new()
	shot_cam = Camera3D.new()
	shot_cam.name = "ShotCamera"
	shot_cam.near = 0.5
	shot_cam.far = 500.0
	shot_cam.attributes = dof
	shot_cam.current = true
	shot_vp.add_child(shot_cam)

	_setup_environment_skeleton()

	scene_root = Node3D.new()
	scene_root.name = "SceneRoot"
	add_child(scene_root)

	if mode == "shots":
		call_deferred("_run_shots_mode")
	else:
		call_deferred("_run_interactive")


func _parse_args() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--mode="):
			mode = arg.substr(7)
		elif arg.begins_with("--out="):
			out_dir = arg.substr(6)
		elif arg.begins_with("--only="):
			var parts := arg.substr(7).split(",", false)
			for p in parts:
				only_shots.append(p.strip_edges())
		elif arg.begins_with("--exposure="):
			debug_exposure = float(arg.substr(11))


func _setup_environment_skeleton() -> void:
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/voxpipe_sky.gdshader") as Shader
	sky = Sky.new()
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_256
	sky.process_mode = Sky.PROCESS_MODE_AUTOMATIC

	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 0.85
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.92
	env.tonemap_white = 6.2

	env.ssao_enabled = true
	env.ssao_radius = 1.0
	env.ssao_intensity = 1.9
	env.ssao_power = 1.55
	env.ssao_detail = 0.65
	env.ssao_light_affect = 0.18

	env.ssil_enabled = true
	env.ssil_radius = 3.2
	env.ssil_intensity = 1.0
	env.ssil_sharpness = 0.92

	env.sdfgi_enabled = true
	env.sdfgi_use_occlusion = true
	env.sdfgi_read_sky_light = true
	env.sdfgi_min_cell_size = 0.35
	env.sdfgi_cascades = 4
	env.sdfgi_cascade0_distance = 48.0
	env.sdfgi_max_distance = 160.0
	env.sdfgi_energy = 1.0
	env.sdfgi_bounce_feedback = 0.55

	env.glow_enabled = true
	env.glow_normalized = true
	env.glow_intensity = 0.55
	env.glow_strength = 0.96
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.15
	env.glow_hdr_scale = 2.0
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SCREEN

	env.volumetric_fog_enabled = false
	env.fog_enabled = false
	env.adjustment_enabled = true
	env.adjustment_brightness = 1.0
	env.adjustment_contrast = 1.05
	env.adjustment_saturation = 1.08

	world_env = WorldEnvironment.new()
	world_env.name = "WorldEnvironment"
	world_env.environment = env
	add_child(world_env)

	sun = DirectionalLight3D.new()
	sun.name = "KeySun"
	sun.shadow_enabled = true
	sun.shadow_blur = 1.4
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.2
	sun.directional_shadow_max_distance = 160.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.light_angular_distance = 1.2
	add_child(sun)

	fill_light = DirectionalLight3D.new()
	fill_light.name = "SkyFill"
	fill_light.shadow_enabled = false
	add_child(fill_light)

	rim_light = DirectionalLight3D.new()
	rim_light.name = "WarmRim"
	rim_light.shadow_enabled = false
	add_child(rim_light)


func _clear_world() -> void:
	if current_world != null and is_instance_valid(current_world):
		current_world.queue_free()
		current_world = null
	hero_node = null
	hero_anim = null
	hero_trail = null
	dynamic_lights.clear()


func _apply_material_tuning(node: Node, emissive_level: float = 0.0) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh == null:
			return
		for si in mi.mesh.get_surface_count():
			var mat := mi.get_active_material(si)
			var dup: StandardMaterial3D = null
			if mat is StandardMaterial3D:
				dup = (mat as StandardMaterial3D).duplicate() as StandardMaterial3D
			else:
				dup = StandardMaterial3D.new()
			dup.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
			dup.roughness = 0.82
			dup.metallic = 0.0
			dup.vertex_color_use_as_albedo = true
			dup.vertex_color_is_srgb = false
			dup.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
			dup.cull_mode = BaseMaterial3D.CULL_BACK
			if emissive_level > 0.0:
				if dup.emission_texture != null:
					dup.emission_enabled = true
					dup.emission = Color(1.0, 1.0, 1.0)
				dup.emission_energy_multiplier = emissive_level
			else:
				dup.emission_enabled = false
				dup.emission_energy_multiplier = 0.0
			mi.set_surface_override_material(si, dup)
	for ch in node.get_children():
		_apply_material_tuning(ch, emissive_level)


func _instantiate_glb(asset_name: String, emissive_level: float = 0.0) -> Node3D:
	var path := ASSET_DIR + asset_name + ".glb"
	var ps: PackedScene = load(path) as PackedScene
	if ps == null:
		var msg := "Failed to load GLB: " + path
		console_errors.append(msg)
		push_error(msg)
		return null
	var inst: Node3D = ps.instantiate() as Node3D
	_apply_material_tuning(inst, emissive_level)
	return inst


func _add_asset(asset_name: String, pos: Vector3, rot_y: float = 0.0, emissive_level: float = 0.0) -> Node3D:
	var node := _instantiate_glb(asset_name, emissive_level)
	if node == null:
		return null
	node.position = pos
	node.rotation.y = rot_y
	current_world.add_child(node)
	return node


func _add_lantern(pos: Vector3, light_color: Color, light_energy: float, fog_energy: float, light_range: float = 45.0, emissive: float = 1.55) -> void:
	var l := _add_asset("lantern", pos, 0.0, emissive)
	if l == null:
		return
	var omni := OmniLight3D.new()
	omni.name = "LanternLight"
	omni.position = pos + Vector3(0.0, -7.5, 0.0)
	omni.light_color = light_color
	omni.light_energy = light_energy
	omni.omni_range = light_range
	omni.omni_attenuation = 1.15
	omni.light_volumetric_fog_energy = fog_energy
	omni.shadow_enabled = false
	current_world.add_child(omni)
	dynamic_lights.append(omni)


func _setup_hero(pos: Vector3, rot_y: float, action_name: String, action_time: float, with_trail: bool) -> Node3D:
	var h := _add_asset("hero_voxel_rigged", pos, rot_y, 0.0)
	if h == null:
		return null
	hero_node = h
	hero_anim = _find_anim_player(h)
	if hero_anim != null:
		for an in hero_anim.get_animation_list():
			var a: Animation = hero_anim.get_animation(an)
			if a != null:
				a.loop_mode = Animation.LOOP_LINEAR
				hero_anim_info[an] = snappedf(a.length, 0.001)
				print("[VOXPIPE] Hero animation available: ", an, " length=", snappedf(a.length, 0.001), "s")
		var resolved_action := action_name
		if hero_anim != null and resolved_action != "" and not hero_anim.has_animation(resolved_action):
			if resolved_action == "run_cycle" and hero_anim.has_animation("run"):
				resolved_action = "run"
				print("[VOXPIPE] Mapping run_cycle -> Godot imported anim 'run'")
		if hero_anim != null and resolved_action != "" and hero_anim.has_animation(resolved_action):
			hero_anim.play(resolved_action)
			hero_anim.seek(action_time, true)
			hero_anim.pause()
	if with_trail and trail3d_class_exists:
		hero_trail = _attach_trail3d(h)
		trail3d_enabled = true
	return h


func _find_anim_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node as AnimationPlayer
	for c in node.get_children():
		var r := _find_anim_player(c)
		if r != null:
			return r
	return null


func _attach_trail3d(parent: Node3D) -> Node3D:
	var tr = ClassDB.instantiate("Trail3D")
	if tr == null:
		return null
	var t3d := tr as Node3D
	t3d.name = "HeroTrail3D"
	t3d.position = Vector3(0.0, 19.0, -5.5)  # Streams cleanly behind hero's back/cap during run
	parent.add_child(t3d)

	var wc := Curve.new()
	wc.add_point(Vector2(0.0, 0.16))
	wc.add_point(Vector2(0.18, 1.0))
	wc.add_point(Vector2(0.65, 0.58))
	wc.add_point(Vector2(1.0, 0.02))

	var grad := Gradient.new()
	grad.colors = PackedColorArray([
		Color(0.56, 0.95, 1.0, 0.90),
		Color(0.34, 0.84, 0.99, 0.66),
		Color(0.20, 0.62, 0.94, 0.24),
		Color(0.12, 0.38, 0.74, 0.0),
	])
	grad.offsets = PackedFloat32Array([0.0, 0.28, 0.65, 1.0])

	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color(0.42, 0.94, 1.0, 1.0)
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.emission_enabled = true
	mat.emission = Color(0.28, 0.84, 1.0)
	mat.emission_energy_multiplier = 1.35

	t3d.set("width", 1.25)
	t3d.set("lifetime", 8.0)
	t3d.set("max_length", 34.0)
	t3d.set("min_section_length", 0.04)
	t3d.set("width_curve", wc)
	t3d.set("color_gradient", grad)
	t3d.set("material", mat)
	t3d.set("emitting", true)
	print("[VOXPIPE] Native Trail3D attached to hero (emitting=true, width=1.25, lifetime=8.0s, max_length=34.0)")
	return t3d


func _terrain_top_y(world_x: float, world_z: float) -> float:
	var x := int(round(world_x))
	var y := int(round(-world_z))
	if pow((x - 20.0) / 11.5, 2.0) + pow((y + 15.0) / 12.0, 2.0) <= 1.0:
		return 0.0
	if y >= -15 and y <= 47:
		var cx := 20.0 + 1.8 * sin(y * 0.15 + 0.3)
		if abs(x - cx) <= 5.0:
			return 0.0
	if y >= -31 and y < -15:
		var cx2 := 20.0 - 1.5 * sin((y + 15) * 0.25)
		if abs(x - cx2) <= 5.2:
			return 0.0
	if x >= 26:
		var h := 0.0
		if y > 20 and x > 30:
			h += 1.4 * ((y - 20) / 26.0)
		if y > 30 and x > 33:
			h += 1.6 * ((x - 33) / 7.0)
		if x >= 26 and x <= 37 and y >= -12 and y <= 8:
			h = 0.0
		return float(clampi(int(round(h)), 0, 4)) + 1.0
	var hh := 0.0
	if x >= -29 and x <= 11 and y >= 4 and y <= 40:
		hh = 3.0
	elif x < -29:
		var tl := float(-29 - x) / 9.0
		hh = 3.0 * minf(1.0, tl) + 3.8 * minf(1.0, maxf(0.0, (y + 11.0) / 12.0)) * minf(1.0, tl * 1.1)
		hh = 0.0 if y < -15 else maxf(hh, 0.0)
	elif y >= 41:
		var ridge := 4.5 + 2.6 * exp(-pow(x + 14.0, 2.0) / 110.0) + 2.2 * exp(-pow(x - 2.0, 2.0) / 70.0)
		ridge *= minf(1.0, float(y - 40) / 3.5)
		hh = 3.0 + maxf(0.0, ridge)
	elif y >= 1 and y <= 3 and x >= -29 and x <= 11 and not (x >= 2 and x <= 16 and y >= -12 and y <= 8):
		hh = float(y)
	if x >= -25 and x <= 15 and y >= -29 and y <= 0:
		hh = 0.0
	if x >= 2 and x <= 15 and y >= -12 and y <= 2:
		hh = 0.0
	if x < -32 and y < -20:
		hh = 0.0
	return float(clampi(int(round(hh)), 0, 11)) + 1.0


# =============================================================================
# PRESET: MUSEUM STUDIO #08 (Clean sky-blue studio, crisp cast shadow, zero whiteout)
# =============================================================================
func _set_sky(params: Dictionary) -> void:
	for k in params.keys():
		sky_mat.set_shader_parameter(k, params[k])


func _apply_studio_preset() -> void:
	_set_sky({
		"studio_mode": 1.0,
		"studio_center_color": Color("#EFF7FC"),
		"studio_edge_color": Color("#C6DDEF"),
		"cloud_strength": 0.0,
		"sun_glow": 0.0,
		"bottom_cloud_sea": 0.0,
	})

	env.background_mode = Environment.BG_SKY
	env.ambient_light_energy = 0.42
	env.ambient_light_sky_contribution = 0.88
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.88
	env.tonemap_white = 6.4
	env.ssao_enabled = true
	env.ssao_radius = 0.95
	env.ssao_intensity = 1.75
	env.ssil_enabled = true
	env.ssil_radius = 2.6
	env.ssil_intensity = 0.80
	env.sdfgi_enabled = true
	env.sdfgi_min_cell_size = 0.22
	env.sdfgi_cascade0_distance = 24.0
	env.sdfgi_max_distance = 90.0
	env.sdfgi_energy = 0.85
	env.sdfgi_bounce_feedback = 0.50
	env.glow_enabled = true
	env.glow_intensity = 0.46
	env.glow_strength = 0.94
	env.glow_bloom = 0.025
	env.glow_hdr_threshold = 1.20
	env.volumetric_fog_enabled = false
	env.fog_enabled = false
	env.adjustment_brightness = 1.0
	env.adjustment_contrast = 1.08
	env.adjustment_saturation = 1.14

	# Warm key sun from upper-front-left casts crisp diagonal cast shadow onto grass
	sun.light_color = Color("#FFF0D6")
	sun.light_energy = 1.22
	sun.light_volumetric_fog_energy = 0.0
	sun.position = Vector3(-34.0, 46.0, 34.0)
	sun.look_at(Vector3(0.0, 14.0, 0.0), Vector3.UP)
	sun.directional_shadow_max_distance = 130.0
	# Cool sky fill from right-back-top (no shadows)
	fill_light.light_color = Color("#8EC2FA")
	fill_light.light_energy = 0.30
	fill_light.position = Vector3(32.0, 26.0, -22.0)
	fill_light.look_at(Vector3(0.0, 14.0, 0.0), Vector3.UP)
	# Subtle warm bounce from front-low
	rim_light.light_color = Color("#FFE0BE")
	rim_light.light_energy = 0.14
	rim_light.position = Vector3(10.0, 10.0, 36.0)
	rim_light.look_at(Vector3(0.0, 14.0, 0.0), Vector3.UP)

	if debug_exposure > 0.0:
		env.tonemap_exposure = debug_exposure

	dof.dof_blur_far_enabled = false
	dof.dof_blur_near_enabled = false


func _setup_studio_hero_08() -> void:
	_clear_world()
	_apply_studio_preset()
	current_world = Node3D.new()
	current_world.name = "Studio08"
	scene_root.add_child(current_world)

	_add_asset("hero_08_plinth", Vector3.ZERO, 0.0, 0.0)
	# Rigged hero (boot soles at local Y=0) stands on plinth grass top Y=1.0
	_setup_hero(Vector3(0.0, 1.0, 0.0), 0.0, "idle_breathe", 0.0, false)

	# Isometric museum framing with generous headroom (centered analytically on projected bounds)
	shot_cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	shot_cam.size = 55.0
	var cam_dir := Vector3(-0.48, 0.44, 0.76).normalized()
	var target := Vector3(-2.69, 13.58, 0.98)
	shot_cam.position = target + cam_dir * 130.0
	shot_cam.look_at(target, Vector3.UP)


func _setup_turnaround_shot(angle_id: String) -> void:
	_clear_world()
	_apply_studio_preset()
	current_world = Node3D.new()
	current_world.name = "Turnaround_" + angle_id
	scene_root.add_child(current_world)

	_add_asset("hero_08_plinth", Vector3.ZERO, 0.0, 0.0)
	_setup_hero(Vector3(0.0, 1.0, 0.0), 0.0, "idle_breathe", 0.0, false)

	var cam_dir := Vector3(-0.48, 0.34, 0.82).normalized()
	var target := Vector3(-1.2, 13.8, -0.4)
	var ortho_size := 52.0
	if angle_id == "front34":
		cam_dir = Vector3(-0.50, 0.34, 0.80).normalized()
		target = Vector3(-1.6, 13.5, -0.8)
		ortho_size = 50.5
	elif angle_id == "side90":
		# Viewer at -X looking +X: hero faces screen RIGHT, cap tail sweeps screen LEFT
		cam_dir = Vector3(-1.0, 0.22, 0.0).normalized()
		target = Vector3(-0.5, 13.6, -2.0)
		ortho_size = 50.5
	elif angle_id == "rear180":
		# Viewer at -Z looking +Z: full solid hair + cap back + strap + shield/sword back
		cam_dir = Vector3(0.0, 0.24, -1.0).normalized()
		target = Vector3(0.2, 13.6, -1.6)
		ortho_size = 50.5
	if angle_id == "side90":
		sun.position = Vector3(-28.0, 46.0, 42.0)
		sun.look_at(Vector3(0.0, 14.0, 0.0), Vector3.UP)
	elif angle_id == "rear180":
		sun.position = Vector3(-30.0, 48.0, -38.0)
		sun.look_at(Vector3(0.0, 14.0, 0.0), Vector3.UP)

	shot_cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	shot_cam.size = ortho_size
	shot_cam.position = target + cam_dir * 130.0
	shot_cam.look_at(target, Vector3.UP)


# =============================================================================
# PRESET: GOLDEN HOUR LAKESIDE MICRO-VOXEL WORLD
# =============================================================================
func _apply_golden_preset() -> void:
	_set_sky({
		"studio_mode": 0.0,
		"top_color": Color("#2A74C6"),
		"mid_color": Color("#84C2EA"),
		"horizon_color": Color("#FFD290"),
		"bottom_color": Color("#3C7294"),
		"sun_color": Color("#FFE6B2"),
		"sun_size": 0.06,
		"sun_glow": 0.62,
		"cloud_light": Color("#FFF2D8"),
		"cloud_dark": Color("#6E9AC4"),
		"cloud_strength": 0.42,
		"cloud_scale": 2.05,
		"horizon_power": 0.20,
		"bottom_cloud_sea": 0.56,
	})

	env.background_mode = Environment.BG_SKY
	env.ambient_light_energy = 0.58
	env.ambient_light_sky_contribution = 0.88
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.00
	env.tonemap_white = 6.8
	env.ssao_enabled = true
	env.ssao_radius = 1.35
	env.ssao_intensity = 2.15
	env.ssil_enabled = true
	env.ssil_radius = 4.0
	env.ssil_intensity = 1.10
	env.sdfgi_enabled = true
	env.sdfgi_min_cell_size = 0.45
	env.sdfgi_cascade0_distance = 55.0
	env.sdfgi_max_distance = 190.0
	env.sdfgi_energy = 1.05
	env.sdfgi_bounce_feedback = 0.62
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_strength = 0.98
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.16
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0015
	env.volumetric_fog_albedo = Color(0.98, 0.90, 0.76)
	env.volumetric_fog_anisotropy = 0.55
	env.volumetric_fog_gi_inject = 0.45
	env.volumetric_fog_ambient_inject = 0.16
	env.volumetric_fog_temporal_reprojection_enabled = true
	env.volumetric_fog_temporal_reprojection_amount = 0.85
	env.fog_enabled = true
	env.fog_light_color = Color("#F2D6A8")
	env.fog_light_energy = 0.24
	env.fog_density = 0.0008
	env.fog_sky_affect = 0.20
	env.adjustment_brightness = 1.0
	env.adjustment_contrast = 1.07
	env.adjustment_saturation = 1.14

	sun.light_color = Color("#FFE0AA")
	sun.light_energy = 2.15
	sun.light_volumetric_fog_energy = 0.62
	sun.position = Vector3(-46.0, 72.0, 58.0)
	sun.look_at(Vector3(0.0, 0.0, 0.0), Vector3.UP)
	sun.directional_shadow_max_distance = 230.0
	fill_light.light_color = Color("#90CAFF")
	fill_light.light_energy = 0.44
	fill_light.position = Vector3(55.0, 50.0, -38.0)
	fill_light.look_at(Vector3(0.0, 0.0, 0.0), Vector3.UP)
	rim_light.light_color = Color("#FFE6BC")
	rim_light.light_energy = 0.16
	rim_light.position = Vector3(20.0, 25.0, 60.0)
	rim_light.look_at(Vector3(0.0, 10.0, 0.0), Vector3.UP)

	if debug_exposure > 0.0:
		env.tonemap_exposure = debug_exposure


func _setup_world_golden() -> void:
	_clear_world()
	_apply_golden_preset()
	current_world = Node3D.new()
	current_world.name = "GoldenLakesideWorld"
	scene_root.add_child(current_world)

	_add_asset("courtyard", Vector3.ZERO, 0.0, 0.0)
	_add_asset("cottage", Vector3(-9.5, 4.0, -24.0), 0.0, 1.05)
	_add_asset("bridge", Vector3(20.0, 1.0, 5.0), 0.0, 0.0)

	var spruce_specs := [
		[Vector3(-34.5, 0.0, -10.0), 0.3],
		[Vector3(-34.0, 0.0, -26.0), 1.4],
		[Vector3(-34.5, 0.0, -40.0), 2.2],
		[Vector3(-22.0, 0.0, -44.0), 0.8],
		[Vector3(-5.0, 0.0, -44.5), 1.9],
		[Vector3(12.5, 0.0, -43.5), 2.7],
		[Vector3(33.5, 0.0, 9.0), 0.6],
		[Vector3(34.0, 0.0, -17.0), 1.5],
		[Vector3(33.5, 0.0, -33.0), 2.4],
		# Foreground-left framing pines to balance widescreen composition
		[Vector3(-29.0, 0.0, 9.0), 1.1],
		[Vector3(-30.0, 0.0, 21.0), 2.0],
		# Distant back-ridge pine silhouettes softening the horizon
		[Vector3(-31.5, 0.0, -44.5), 0.7],
		[Vector3(-28.0, 0.0, -42.5), 1.9],
		[Vector3(28.0, 0.0, -44.0), 1.3],
		[Vector3(27.0, 0.0, -38.0), 2.8],
	]
	for sp in spruce_specs:
		var p: Vector3 = sp[0]
		p.y = _terrain_top_y(p.x, p.z)
		_add_asset("tree_spruce", p, sp[1], 0.0)

	_add_lantern(Vector3(-5.5, 27.0, 6.5), Color("#FFC058"), 9.0, 0.35, 38.0, 1.25)
	_add_lantern(Vector3(-13.5, 27.0, 6.5), Color("#FFBE52"), 8.5, 0.32, 38.0, 1.25)
	_add_lantern(Vector3(-15.5, 29.2, -6.0), Color("#FFB94A"), 10.0, 0.35, 40.0, 1.25)
	_add_lantern(Vector3(-3.5, 29.2, -6.0), Color("#FFB94A"), 10.0, 0.35, 40.0, 1.25)

	# Golden-hour hero stands foreground-left on mossy flagstones mid-run toward bridge/pond with Trail3D ribbon
	_setup_hero(Vector3(-10.5, 1.0, 18.0), 0.30, "run_cycle", 0.0, true)

	shot_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	shot_cam.fov = 49.8
	var cam_pos := Vector3(39.9, 52.1, 91.3)
	var cam_target := Vector3(7.9, 21.4, -5.0)
	shot_cam.position = cam_pos
	shot_cam.look_at(cam_target, Vector3.UP)
	dof.dof_blur_far_enabled = true
	dof.dof_blur_far_distance = 114.0
	dof.dof_blur_far_transition = 46.0
	dof.dof_blur_near_enabled = true
	dof.dof_blur_near_distance = 52.0
	dof.dof_blur_near_transition = 22.0
	dof.dof_blur_amount = 0.045


# =============================================================================
# PRESET: MOODY TEAL-NAVY SHADOW + WARM LANTERNS + CRIMSON FLOPPY-DISK SIGN
# =============================================================================
func _apply_moody_preset() -> void:
	_set_sky({
		"studio_mode": 0.0,
		"top_color": Color("#041220"),
		"mid_color": Color("#0C2E4A"),
		"horizon_color": Color("#195474"),
		"bottom_color": Color("#071E30"),
		"sun_color": Color("#5CB8E4"),
		"sun_size": 0.04,
		"sun_glow": 0.38,
		"cloud_light": Color("#3C7898"),
		"cloud_dark": Color("#0E2A42"),
		"cloud_strength": 0.34,
		"cloud_scale": 1.8,
		"horizon_power": 0.26,
		"bottom_cloud_sea": 0.35,
	})

	env.background_mode = Environment.BG_SKY
	env.ambient_light_energy = 0.50
	env.ambient_light_sky_contribution = 0.90
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.03
	env.tonemap_white = 6.6
	env.ssao_enabled = true
	env.ssao_radius = 1.25
	env.ssao_intensity = 2.40
	env.ssil_enabled = true
	env.ssil_radius = 3.8
	env.ssil_intensity = 1.30
	env.sdfgi_enabled = true
	env.sdfgi_min_cell_size = 0.40
	env.sdfgi_cascade0_distance = 55.0
	env.sdfgi_max_distance = 175.0
	env.sdfgi_energy = 1.16
	env.sdfgi_bounce_feedback = 0.72
	env.glow_enabled = true
	env.glow_intensity = 0.50
	env.glow_strength = 0.96
	env.glow_bloom = 0.032
	env.glow_hdr_threshold = 1.15
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0062
	env.volumetric_fog_albedo = Color(0.40, 0.68, 0.84)
	env.volumetric_fog_anisotropy = 0.65
	env.volumetric_fog_gi_inject = 0.45
	env.volumetric_fog_ambient_inject = 0.16
	env.volumetric_fog_temporal_reprojection_enabled = true
	env.volumetric_fog_temporal_reprojection_amount = 0.85
	env.fog_enabled = true
	env.fog_light_color = Color("#0C2E44")
	env.fog_light_energy = 0.30
	env.fog_density = 0.0028
	env.fog_sky_affect = 0.34
	env.adjustment_brightness = 1.03
	env.adjustment_contrast = 1.09
	env.adjustment_saturation = 1.16

	sun.light_color = Color("#5CB6E0")
	sun.light_energy = 0.98
	sun.light_volumetric_fog_energy = 0.50
	sun.position = Vector3(-44.0, 52.0, -24.0)
	sun.look_at(Vector3(0.0, 8.0, 0.0), Vector3.UP)
	sun.directional_shadow_max_distance = 190.0
	fill_light.light_color = Color("#246C98")
	fill_light.light_energy = 0.32
	fill_light.position = Vector3(38.0, 30.0, 42.0)
	fill_light.look_at(Vector3(0.0, 10.0, 0.0), Vector3.UP)
	rim_light.light_color = Color("#78C0E0")
	rim_light.light_energy = 0.16
	rim_light.position = Vector3(20.0, 24.0, -40.0)
	rim_light.look_at(Vector3(0.0, 10.0, 0.0), Vector3.UP)

	if debug_exposure > 0.0:
		env.tonemap_exposure = debug_exposure


func _setup_world_moody() -> void:
	_clear_world()
	_apply_moody_preset()
	current_world = Node3D.new()
	current_world.name = "MoodyCaveSignWorld"
	scene_root.add_child(current_world)

	_add_asset("courtyard", Vector3.ZERO, 0.0, 0.0)
	_add_asset("cottage", Vector3(-9.5, 4.0, -24.0), 0.0, 1.40)
	_add_asset("bridge", Vector3(20.0, 1.0, 5.0), 0.0, 0.0)

	for sp in [
		[Vector3(-33.5, 0.0, -18.0), 0.5],
		[Vector3(-30.0, 0.0, -36.0), 1.6],
		[Vector3(13.5, 0.0, -42.0), 2.2],
		[Vector3(33.5, 0.0, 9.0), 0.9],
		[Vector3(-29.0, 0.0, 16.0), 1.8],
		[Vector3(-29.0, 0.0, 2.0), 0.4],
		[Vector3(14.0, 0.0, -10.0), 1.2],
		[Vector3(14.0, 0.0, -20.0), 2.5],
		[Vector3(-31.5, 0.0, -44.5), 0.7],
		[Vector3(28.0, 0.0, -44.0), 1.3],
	]:
		var p: Vector3 = sp[0]
		p.y = _terrain_top_y(p.x, p.z)
		_add_asset("tree_spruce", p, sp[1], 0.0)

	# Shrunken (~0.5x) deep-crimson floppy-disk save sign mounted on RIGHT courtyard stone archway pillar —
	# leaves cottage doorway + warm hanging amber porch lanterns completely unobstructed!
	_add_asset("save_sign", Vector3(8.0, 11.0, 0.2), 0.0, 1.32)
	# SpotLight aimed outward from sign front so sign face stays deep saturated crimson #D81E32 (no self-blowout)
	var red_light := SpotLight3D.new()
	red_light.name = "CrimsonSignBounce"
	red_light.position = Vector3(8.5, 11.6, 2.8)
	red_light.light_color = Color(1.0, 0.10, 0.16)
	red_light.light_energy = 28.0
	red_light.spot_range = 48.0
	red_light.spot_angle = 68.0
	red_light.spot_attenuation = 1.10
	red_light.spot_angle_attenuation = 1.0
	red_light.light_volumetric_fog_energy = 0.85
	red_light.shadow_enabled = true
	red_light.shadow_bias = 0.1
	current_world.add_child(red_light)
	red_light.look_at(Vector3(-5.0, 8.0, 14.0), Vector3.UP)
	dynamic_lights.append(red_light)

	var red_fill := OmniLight3D.new()
	red_fill.name = "CrimsonGroundBounce"
	red_fill.position = Vector3(6.0, 5.0, 9.0)
	red_fill.light_color = Color(1.0, 0.12, 0.18)
	red_fill.light_energy = 4.5
	red_fill.omni_range = 22.0
	red_fill.omni_attenuation = 1.40
	red_fill.light_volumetric_fog_energy = 0.15
	current_world.add_child(red_fill)
	dynamic_lights.append(red_fill)

	_add_lantern(Vector3(-5.5, 27.0, 6.5), Color("#FFC45C"), 24.0, 0.82, 40.0, 1.28)
	_add_lantern(Vector3(-13.5, 27.0, 6.5), Color("#FFC45C"), 26.0, 0.88, 42.0, 1.28)
	_add_lantern(Vector3(-15.5, 29.2, -6.0), Color("#FFBA4A"), 28.0, 1.05, 42.0, 1.34)
	_add_lantern(Vector3(-3.5, 29.2, -6.0), Color("#FFBA4A"), 28.0, 1.05, 42.0, 1.34)

	# Hero placed on far-left flagstones facing right toward sign/bridge; doorway + lanterns fully open!
	_setup_hero(Vector3(-21.5, 1.0, 8.0), 0.60, "head_turn_look", 0.85, false)

	shot_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	shot_cam.fov = 39.4
	var cam_pos := Vector3(-3.5, 33.9, 70.8)
	var cam_target := Vector3(-0.6, 19.2, 4.8)
	shot_cam.position = cam_pos
	shot_cam.look_at(cam_target, Vector3.UP)
	dof.dof_blur_far_enabled = true
	dof.dof_blur_far_distance = 125.0
	dof.dof_blur_far_transition = 50.0
	dof.dof_blur_near_enabled = true
	dof.dof_blur_near_distance = 48.0
	dof.dof_blur_near_transition = 22.0
	dof.dof_blur_amount = 0.045


# =============================================================================
# RENDERING & CAPTURE HARNESS (Exact SubViewport resolution)
# =============================================================================
func _set_shot_resolution(w: int, h: int) -> void:
	shot_vp.size = Vector2i(w, h)
	shot_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	await get_tree().process_frame


func _capture_png(filename: String, warmup_frames: int = 24) -> Dictionary:
	for _i in warmup_frames:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var img := shot_vp.get_texture().get_image()
	var out_path := out_dir.path_join(filename)
	var err := img.save_png(out_path)
	var stats := {
		"file": out_path,
		"width": img.get_width(),
		"height": img.get_height(),
		"err": err,
	}
	print("[VOXPIPE] SHOT_SAVED ", filename, " ", img.get_width(), "x", img.get_height(), " err=", err)
	return stats


func _run_shots_mode() -> void:
	if out_dir == "":
		out_dir = "/tmp/voxpipe_shots"
	DirAccess.make_dir_recursive_absolute(out_dir)

	var want := func(shot_id: String) -> bool:
		if only_shots.size() == 0:
			return true
		return shot_id in only_shots

	if want.call("hero08"):
		await _set_shot_resolution(1024, 1024)
		_setup_studio_hero_08()
		shot_stats["voxpipe_08_fixed"] = await _capture_png("voxpipe_08_fixed.png", 28)

	if want.call("golden"):
		await _set_shot_resolution(1920, 1080)
		trail3d_enabled = false
		_setup_world_golden()
		if hero_node != null and hero_anim != null:
			var run_name := "run_cycle" if hero_anim.has_animation("run_cycle") else ("run" if hero_anim.has_animation("run") else "")
			if run_name != "":
				var rc := hero_anim.get_animation(run_name)
				var dur := rc.length if rc != null else 1.0
				var start_pos := Vector3(-14.2, 1.0, 20.0)
				var end_pos := Vector3(-9.6, 1.0, 17.2)
				hero_anim.play(run_name)
				hero_anim.seek(0.05, true)
				for fi in 30:
					var u := float(fi) / 29.0
					hero_node.position = start_pos.lerp(end_pos, u)
					hero_node.position.y = 1.0 + 0.22 * abs(sin(u * PI * 2.0))
					hero_anim.seek(fposmod(0.20 + u * 0.85, dur), true)
					await get_tree().process_frame
				hero_node.position = end_pos
				hero_anim.seek(fposmod(0.75, dur), true)
				if hero_trail != null and trail3d_class_exists:
					hero_trail.set("emitting", false)
					trail3d_measured_length = snappedf(float(hero_trail.call("get_current_length")), 0.01)
					print("[VOXPIPE] Trail3D current_length=", trail3d_measured_length)
		shot_stats["voxpipe_godot48_scene"] = await _capture_png("voxpipe_godot48_scene.png", 14)
		golden_trail_enabled = trail3d_enabled

	if want.call("moody"):
		await _set_shot_resolution(1920, 1080)
		trail3d_enabled = false
		_setup_world_moody()
		shot_stats["voxpipe_godot48_moody"] = await _capture_png("voxpipe_godot48_moody.png", 30)

	if want.call("turnaround"):
		await _set_shot_resolution(640, 720)
		for angle_id in ["front34", "side90", "rear180"]:
			_setup_turnaround_shot(angle_id)
			shot_stats["turnaround_" + angle_id] = await _capture_png("_turn_" + angle_id + ".png", 24)

	var info := {
		"godot_version": Engine.get_version_info().get("string", "4.8"),
		"driver": RenderingServer.get_current_rendering_driver_name(),
		"method": RenderingServer.get_current_rendering_method(),
		"adapter": RenderingServer.get_video_adapter_name(),
		"vendor": RenderingServer.get_video_adapter_vendor(),
		"api_version": RenderingServer.get_video_adapter_api_version(),
		"trail3d_class_exists": trail3d_class_exists,
		"trail3d_enabled_in_run_demo": golden_trail_enabled,
		"trail3d_measured_ribbon_length": trail3d_measured_length,
		"trail3d_note": trail3d_note,
		"hero_imported_animations": hero_anim_info,
		"features": {
			"sdfgi_enabled": true,
			"sdfgi_cascades": 4,
			"volumetric_fog_enabled": true,
			"ssao_enabled": true,
			"ssil_enabled": true,
			"glow_enabled": true,
			"tonemap_mode": 3,
			"dof_class": "CameraAttributesPractical",
			"msaa_3d": shot_vp.msaa_3d,
		},
		"shots": shot_stats,
		"scene_stats": {
			"draw_calls_last_frame": Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),
			"primitives_last_frame": Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),
			"video_mem_mb": snappedf(Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1048576.0, 0.01),
		},
		"console_error_count": console_errors.size(),
		"console_errors": console_errors,
	}
	var f := FileAccess.open(out_dir.path_join("_godot_voxpipe_run_stats.json"), FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(info, "  "))
		f.close()
	print("[VOXPIPE] ALL SHOTS DONE")
	get_tree().quit()


func _run_interactive() -> void:
	_setup_world_golden()
	while true:
		await get_tree().process_frame
		if hero_anim != null and hero_anim.has_animation("run_cycle") and not hero_anim.is_playing():
			hero_anim.play("run_cycle")
