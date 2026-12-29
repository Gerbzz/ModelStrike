//! Pure-Rust 3D studio orbit camera, perspective/orthographic projection,
//! and three-point PBR-inspired surface shading for the ModelStrike viewport.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShadingMode {
    StudioLitWire,
    StudioLit,
    ClayStudio,
    Wireframe,
}

impl ShadingMode {
    pub const ALL: [Self; 4] = [
        Self::StudioLitWire,
        Self::StudioLit,
        Self::ClayStudio,
        Self::Wireframe,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::StudioLitWire => "Lit + Wire",
            Self::StudioLit => "Studio Lit",
            Self::ClayStudio => "Clay",
            Self::Wireframe => "Wireframe",
        }
    }

    pub fn next(self) -> Self {
        match self {
            Self::StudioLitWire => Self::StudioLit,
            Self::StudioLit => Self::ClayStudio,
            Self::ClayStudio => Self::Wireframe,
            Self::Wireframe => Self::StudioLitWire,
        }
    }

    pub fn draws_fill(self) -> bool {
        !matches!(self, Self::Wireframe)
    }

    pub fn draws_wire(self) -> bool {
        matches!(self, Self::StudioLitWire | Self::Wireframe)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectionMode {
    Perspective,
    Orthographic,
}

impl ProjectionMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Perspective => "Persp",
            Self::Orthographic => "Ortho",
        }
    }

    pub fn toggle(self) -> Self {
        match self {
            Self::Perspective => Self::Orthographic,
            Self::Orthographic => Self::Perspective,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CameraPreset {
    StudioThreeQuarter,
    Front,
    Right,
    Top,
    Isometric,
}

impl CameraPreset {
    pub fn label(self) -> &'static str {
        match self {
            Self::StudioThreeQuarter => "Studio 3/4",
            Self::Front => "Front (+Z)",
            Self::Right => "Right (+X)",
            Self::Top => "Top (+Y)",
            Self::Isometric => "Isometric",
        }
    }
}

#[derive(Debug, Clone)]
pub struct OrbitCamera {
    pub yaw_deg: f64,
    pub pitch_deg: f64,
    pub distance: f64,
    pub target: [f64; 3],
    pub fov_deg: f64,
    pub projection: ProjectionMode,
    pub shading: ShadingMode,
    pub show_grid: bool,
    pub show_axes: bool,
    pub show_bounds: bool,
    pub active_preset: Option<CameraPreset>,
}

impl Default for OrbitCamera {
    fn default() -> Self {
        Self {
            yaw_deg: 38.0,
            pitch_deg: 24.0,
            distance: 2.6,
            target: [0.0, 0.0, 0.0],
            fov_deg: 42.0,
            projection: ProjectionMode::Perspective,
            shading: ShadingMode::StudioLitWire,
            show_grid: true,
            show_axes: true,
            show_bounds: true,
            active_preset: Some(CameraPreset::StudioThreeQuarter),
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct ProjectedPoint {
    /// Viewport-local pixel coordinates `(0..width, 0..height)`.
    pub xy: [f32; 2],
    /// Camera-space depth along the forward view ray (larger = farther).
    pub depth: f64,
}

impl OrbitCamera {
    pub fn apply_preset(&mut self, preset: CameraPreset) {
        self.active_preset = Some(preset);
        match preset {
            CameraPreset::StudioThreeQuarter => {
                self.yaw_deg = 38.0;
                self.pitch_deg = 24.0;
                self.projection = ProjectionMode::Perspective;
            }
            CameraPreset::Front => {
                self.yaw_deg = 0.0;
                self.pitch_deg = 0.0;
                self.projection = ProjectionMode::Orthographic;
            }
            CameraPreset::Right => {
                self.yaw_deg = 90.0;
                self.pitch_deg = 0.0;
                self.projection = ProjectionMode::Orthographic;
            }
            CameraPreset::Top => {
                self.yaw_deg = 0.0;
                self.pitch_deg = 89.0;
                self.projection = ProjectionMode::Orthographic;
            }
            CameraPreset::Isometric => {
                self.yaw_deg = 45.0;
                self.pitch_deg = 35.264;
                self.projection = ProjectionMode::Orthographic;
            }
        }
    }

    pub fn frame_bounds(&mut self, min: [f64; 3], max: [f64; 3]) {
        self.target = [
            (min[0] + max[0]) * 0.5,
            (min[1] + max[1]) * 0.5,
            (min[2] + max[2]) * 0.5,
        ];
        let dx = (max[0] - min[0]).abs();
        let dy = (max[1] - min[1]).abs();
        let dz = (max[2] - min[2]).abs();
        let radius = ((dx * dx + dy * dy + dz * dz).sqrt() * 0.5).max(0.15);
        let half_fov = (self.fov_deg.to_radians() * 0.5).max(0.15);
        self.distance = ((radius / half_fov.tan()) * 1.42).clamp(0.25, 250_000.0);
    }

    pub fn orbit(&mut self, delta_px_x: f64, delta_px_y: f64) {
        self.yaw_deg = (self.yaw_deg - delta_px_x * 0.42).rem_euclid(360.0);
        self.pitch_deg = (self.pitch_deg + delta_px_y * 0.36).clamp(-89.0, 89.0);
        self.active_preset = None;
    }

    pub fn pan(&mut self, delta_px_x: f64, delta_px_y: f64, viewport_height: f64) {
        self.active_preset = None;
        let (right, up, _) = self.basis();
        let world_per_pixel = (2.0 * self.distance * (self.fov_deg.to_radians() * 0.5).tan())
            / viewport_height.max(64.0);
        for axis in 0..3 {
            self.target[axis] -= right[axis] * delta_px_x * world_per_pixel;
            self.target[axis] += up[axis] * delta_px_y * world_per_pixel;
        }
    }

    pub fn zoom(&mut self, wheel_factor: f64) {
        let clamped = wheel_factor.clamp(0.5, 2.0);
        self.distance = (self.distance * clamped).clamp(0.15, 500_000.0);
    }

    pub fn eye_position(&self) -> [f64; 3] {
        let yaw = self.yaw_deg.to_radians();
        let pitch = self.pitch_deg.to_radians();
        let cos_p = pitch.cos();
        let offset = [
            self.distance * cos_p * yaw.sin(),
            self.distance * pitch.sin(),
            self.distance * cos_p * yaw.cos(),
        ];
        [
            self.target[0] + offset[0],
            self.target[1] + offset[1],
            self.target[2] + offset[2],
        ]
    }

    /// Returns orthonormal `(right, up, forward)` vectors in world space (+Y up).
    pub fn basis(&self) -> ([f64; 3], [f64; 3], [f64; 3]) {
        let eye = self.eye_position();
        let forward = normalize3([
            self.target[0] - eye[0],
            self.target[1] - eye[1],
            self.target[2] - eye[2],
        ])
        .unwrap_or([0.0, 0.0, -1.0]);
        let world_up = [0.0, 1.0, 0.0];
        let right = normalize3(cross3(forward, world_up)).unwrap_or([1.0, 0.0, 0.0]);
        let up = normalize3(cross3(right, forward)).unwrap_or([0.0, 1.0, 0.0]);
        (right, up, forward)
    }

    pub fn project_point(
        &self,
        point: [f64; 3],
        width: f64,
        height: f64,
    ) -> Option<ProjectedPoint> {
        if width <= 4.0 || height <= 4.0 {
            return None;
        }
        let eye = self.eye_position();
        let (right, up, forward) = self.basis();
        let rel = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
        let cam_x = dot3(rel, right);
        let cam_y = dot3(rel, up);
        let cam_z = dot3(rel, forward);

        let min_dim = width.min(height);
        let half_fov = (self.fov_deg.to_radians() * 0.5).max(0.1);
        let focal = (min_dim * 0.5) / half_fov.tan();

        match self.projection {
            ProjectionMode::Perspective => {
                let near = (self.distance * 0.015).max(0.005);
                if cam_z <= near {
                    return None;
                }
                let sx = (width * 0.5) + (cam_x / cam_z) * focal;
                let sy = (height * 0.5) - (cam_y / cam_z) * focal;
                if !sx.is_finite() || !sy.is_finite() {
                    return None;
                }
                Some(ProjectedPoint {
                    xy: [sx as f32, sy as f32],
                    depth: cam_z,
                })
            }
            ProjectionMode::Orthographic => {
                let ortho_scale = focal / self.distance.max(0.05);
                let sx = (width * 0.5) + cam_x * ortho_scale;
                let sy = (height * 0.5) - cam_y * ortho_scale;
                if !sx.is_finite() || !sy.is_finite() {
                    return None;
                }
                Some(ProjectedPoint {
                    xy: [sx as f32, sy as f32],
                    depth: cam_z,
                })
            }
        }
    }

    /// Evaluates studio three-point PBR-inspired lighting for a triangle face.
    pub fn shade_triangle(
        &self,
        face_normal: [f64; 3],
        centroid: [f64; 3],
        base_color: [f32; 4],
        metallic: f32,
        roughness: f32,
    ) -> [u8; 4] {
        let eye = self.eye_position();
        let view_dir = normalize3([
            eye[0] - centroid[0],
            eye[1] - centroid[1],
            eye[2] - centroid[2],
        ])
        .unwrap_or([0.0, 0.0, 1.0]);

        let mut n = normalize3(face_normal).unwrap_or([0.0, 1.0, 0.0]);
        if dot3(n, view_dir) < 0.0 {
            n = [-n[0], -n[1], -n[2]];
        }

        let albedo = if matches!(self.shading, ShadingMode::ClayStudio) {
            [0.72_f64, 0.74, 0.78]
        } else {
            [
                f64::from(base_color[0].clamp(0.0, 1.0)),
                f64::from(base_color[1].clamp(0.0, 1.0)),
                f64::from(base_color[2].clamp(0.0, 1.0)),
            ]
        };
        let metal = if matches!(self.shading, ShadingMode::ClayStudio) {
            0.05
        } else {
            f64::from(metallic.clamp(0.0, 1.0))
        };
        let rough = if matches!(self.shading, ShadingMode::ClayStudio) {
            0.62
        } else {
            f64::from(roughness.clamp(0.04, 1.0))
        };

        // Studio 3-point light rig in world space (+Y up)
        let key_dir = normalize3([0.56, 0.74, 0.37]).unwrap_or([0.0, 1.0, 0.0]);
        let fill_dir = normalize3([-0.68, 0.32, -0.42]).unwrap_or([-1.0, 0.0, 0.0]);
        let rim_dir = normalize3([-0.18, 0.45, -0.87]).unwrap_or([0.0, 0.0, -1.0]);

        let n_dot_key = dot3(n, key_dir).max(0.0);
        let n_dot_fill = dot3(n, fill_dir).max(0.0);
        let n_dot_rim = dot3(n, rim_dir).max(0.0);
        let n_dot_v = dot3(n, view_dir).clamp(0.0, 1.0);

        // Hemisphere ambient (cool ground bounce -> neutral studio zenith)
        let hemi = (n[1] * 0.5 + 0.5).clamp(0.0, 1.0);
        let amb = [0.13 + 0.11 * hemi, 0.14 + 0.11 * hemi, 0.17 + 0.12 * hemi];

        // Specular Blinn-Phong lobe shaped by roughness & metallic F0
        let half_vec = normalize3([
            key_dir[0] + view_dir[0],
            key_dir[1] + view_dir[1],
            key_dir[2] + view_dir[2],
        ])
        .unwrap_or(n);
        let shininess = (2.0 / (rough * rough * rough * rough).max(0.001) - 2.0).clamp(4.0, 256.0);
        let spec_lobe = dot3(n, half_vec).max(0.0).powf(shininess);
        let spec_norm = ((shininess + 8.0) / 32.0).min(3.2) * (1.0 - rough * 0.65);
        let fresnel = (1.0 - n_dot_v).powi(4);

        let diffuse_weight = (1.0 - metal * 0.82).clamp(0.12, 1.0);
        let mut out = [0u8; 4];
        let key_tint = [1.02, 0.99, 0.95];
        let fill_tint = [0.78, 0.86, 1.0];
        let rim_tint = [1.0, 0.84, 0.68];

        for ch in 0..3 {
            let f0 = 0.04 * (1.0 - metal) + albedo[ch] * metal;
            let f_term = f0 + (1.0 - f0) * fresnel * (1.0 - rough * 0.5);
            let diffuse = albedo[ch]
                * diffuse_weight
                * (amb[ch]
                    + 0.78 * n_dot_key * key_tint[ch]
                    + 0.28 * n_dot_fill * fill_tint[ch]
                    + 0.16 * n_dot_rim * rim_tint[ch]);
            let specular = f_term * spec_lobe * spec_norm * 0.62 * key_tint[ch]
                + f0 * 0.22 * fresnel * rim_tint[ch];
            // Soft tone-map so bright metallic highlights never clip harshly
            let linear = (diffuse + specular).max(0.0);
            let mapped = linear / (1.0 + linear * 0.22);
            let gamma = mapped.powf(0.88).clamp(0.0, 1.0);
            out[ch] = (gamma * 255.0).round() as u8;
        }
        let alpha = if matches!(self.shading, ShadingMode::ClayStudio) {
            255
        } else {
            (base_color[3].clamp(0.15, 1.0) * 255.0).round() as u8
        };
        out[3] = alpha;
        out
    }
}

pub fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn cross3(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

pub fn normalize3(v: [f64; 3]) -> Option<[f64; 3]> {
    let len = dot3(v, v).sqrt();
    if len > 1e-12 && len.is_finite() {
        Some([v[0] / len, v[1] / len, v[2] / len])
    } else {
        None
    }
}

pub fn triangle_normal_and_centroid(p: [[f64; 3]; 3]) -> ([f64; 3], [f64; 3]) {
    let a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    let b = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    let normal = normalize3(cross3(a, b)).unwrap_or([0.0, 1.0, 0.0]);
    let centroid = [
        (p[0][0] + p[1][0] + p[2][0]) / 3.0,
        (p[0][1] + p[1][1] + p[2][1]) / 3.0,
        (p[0][2] + p[1][2] + p[2][2]) / 3.0,
    ];
    (normal, centroid)
}

pub fn point_in_triangle_2d(point: [f32; 2], corners: [[f32; 2]; 3]) -> bool {
    let edge = |a: [f32; 2], b: [f32; 2]| {
        (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0])
    };
    let a = edge(corners[0], corners[1]);
    let b = edge(corners[1], corners[2]);
    let c = edge(corners[2], corners[0]);
    let area = (corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1])
        - (corners[1][1] - corners[0][1]) * (corners[2][0] - corners[0][0]);
    area.abs() > 1.0 && ((a >= 0.0 && b >= 0.0 && c >= 0.0) || (a <= 0.0 && b <= 0.0 && c <= 0.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orbit_camera_projects_target_to_viewport_center() {
        let mut cam = OrbitCamera::default();
        cam.frame_bounds([-0.5, -0.4, -0.3], [0.5, 0.4, 0.3]);
        let projected = cam.project_point([0.0, 0.0, 0.0], 800.0, 600.0).unwrap();
        assert!((projected.xy[0] - 400.0).abs() < 0.5);
        assert!((projected.xy[1] - 300.0).abs() < 0.5);
        assert!(projected.depth > 1.0);
    }

    #[test]
    fn studio_shader_differentiates_lit_and_shadow_faces() {
        let cam = OrbitCamera::default();
        let top = cam.shade_triangle(
            [0.0, 1.0, 0.0],
            [0.0, 0.5, 0.0],
            [0.85, 0.35, 0.1, 1.0],
            0.1,
            0.4,
        );
        let side = cam.shade_triangle(
            [-1.0, 0.0, 0.0],
            [-0.5, 0.0, 0.0],
            [0.85, 0.35, 0.1, 1.0],
            0.1,
            0.4,
        );
        assert!(top[0] > side[0]);
        assert_eq!(top[3], 255);
    }
}
