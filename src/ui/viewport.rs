//! Interactive 3D studio viewport for ModelStrike (orbit/pan/zoom camera,
//! perspective reference grid, depth-sorted 3-point PBR shading, XYZ gizmo,
//! bounding-box overlay, Source 2 Hammer-unit calibrated scale datum bar,
//! and vertex/face picking).

use crate::editor::Document;
use crate::ui::theme;
use crate::viewport_math::{
    CameraPreset, OrbitCamera, ProjectionMode, ShadingMode, point_in_triangle_2d,
    triangle_normal_and_centroid,
};
use effectcraft_model::prim::PrimitiveKind;
use eframe::egui;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ElementMode {
    Vertex,
    Face,
}

impl ElementMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Vertex => "Vertices (V)",
            Self::Face => "Faces (T)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ViewportMode {
    Interactive(ElementMode),
    ReadOnlyObjPreview,
}

impl ViewportMode {
    fn hud_label(self) -> &'static str {
        match self {
            Self::Interactive(mode) => mode.label(),
            Self::ReadOnlyObjPreview => "OBJ Preview",
        }
    }

    fn interactive_mode(self) -> Option<ElementMode> {
        match self {
            Self::Interactive(mode) => Some(mode),
            Self::ReadOnlyObjPreview => None,
        }
    }
}

pub enum ViewportEvent {
    PickVertex(u64),
    PickFace(u64),
    CreateQuickPrimitive(PrimitiveKind, [f64; 3]),
    OpenFileDialog,
    ImportFileDialog,
    OpenObjDialog,
    OpenTransformProjectDialog,
}

struct DrawTri {
    id: u64,
    pts: [egui::Pos2; 3],
    raw_xy: [[f32; 2]; 3],
    depth: f64,
    fill: egui::Color32,
    wire: egui::Color32,
    normal: [f64; 3],
    centroid: [f64; 3],
}

/// Shared keyboard navigation & view shortcuts for both 3D Mesh Studio and OBJ Batch Utility.
pub fn handle_viewport_camera_hotkeys(
    ctx: &egui::Context,
    camera: &mut OrbitCamera,
    bounds: Option<([f64; 3], [f64; 3])>,
) {
    if ctx.wants_keyboard_input() {
        return;
    }
    ctx.input(|i| {
        if i.modifiers.command || i.modifiers.alt {
            return;
        }
        if i.key_pressed(egui::Key::Z) {
            camera.shading = camera.shading.next();
        }
        if i.key_pressed(egui::Key::G) {
            camera.show_grid = !camera.show_grid;
        }
        if i.key_pressed(egui::Key::F) {
            if let Some((min, max)) = bounds {
                camera.frame_bounds(min, max);
            }
        }
        if i.key_pressed(egui::Key::Num1) {
            camera.apply_preset(CameraPreset::Front);
        }
        if i.key_pressed(egui::Key::Num3) {
            camera.apply_preset(CameraPreset::Right);
        }
        if i.key_pressed(egui::Key::Num7) {
            camera.apply_preset(CameraPreset::Top);
        }
        if i.key_pressed(egui::Key::Num0) {
            camera.apply_preset(CameraPreset::StudioThreeQuarter);
        }
        if i.key_pressed(egui::Key::Num5) {
            camera.projection = camera.projection.toggle();
        }
        // Keyboard orbit / pan / zoom for keyboard-first workflows
        let step_px = if i.modifiers.shift { 28.0 } else { 22.0 };
        if i.key_pressed(egui::Key::ArrowLeft) {
            if i.modifiers.shift {
                camera.pan(-step_px, 0.0, 720.0);
            } else {
                camera.orbit(-step_px, 0.0);
            }
        }
        if i.key_pressed(egui::Key::ArrowRight) {
            if i.modifiers.shift {
                camera.pan(step_px, 0.0, 720.0);
            } else {
                camera.orbit(step_px, 0.0);
            }
        }
        if i.key_pressed(egui::Key::ArrowUp) {
            if i.modifiers.shift {
                camera.pan(0.0, -step_px, 720.0);
            } else {
                camera.orbit(0.0, -step_px);
            }
        }
        if i.key_pressed(egui::Key::ArrowDown) {
            if i.modifiers.shift {
                camera.pan(0.0, step_px, 720.0);
            } else {
                camera.orbit(0.0, step_px);
            }
        }
        if i.key_pressed(egui::Key::Plus) || i.key_pressed(egui::Key::Equals) {
            camera.zoom(0.86);
        }
        if i.key_pressed(egui::Key::Minus) {
            camera.zoom(1.16);
        }
    });
}

pub fn show_studio_viewport(
    ui: &mut egui::Ui,
    camera: &mut OrbitCamera,
    document: Option<&Document>,
    mode: ViewportMode,
    selected_vertex: Option<u64>,
    selected_face: Option<u64>,
) -> Option<ViewportEvent> {
    let available = ui.available_size();
    let (rect, response) = ui.allocate_exact_size(available, egui::Sense::click_and_drag());
    let painter = ui.painter_at(rect);

    // 1. Deep optical cobalt-slate studio background (`theme::BG_VIEWPORT`)
    painter.rect(
        rect,
        egui::Rounding::same(6.0),
        theme::BG_VIEWPORT,
        egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE),
    );

    let mut event = None;

    // 2. Interactive camera navigation (Orbit, Pan, Scroll Zoom)
    let gizmo_center = egui::pos2(rect.right() - 48.0, rect.top() + 52.0);
    let gizmo_radius = 32.0_f32;

    if response.dragged() {
        let delta = response.drag_delta();
        let modifiers = ui.input(|i| i.modifiers);
        let right_or_pan = response.dragged_by(egui::PointerButton::Secondary)
            || response.dragged_by(egui::PointerButton::Middle) && modifiers.shift
            || modifiers.shift;
        if right_or_pan {
            camera.pan(
                f64::from(delta.x),
                f64::from(delta.y),
                f64::from(rect.height()),
            );
        } else {
            camera.orbit(f64::from(delta.x), f64::from(delta.y));
        }
    }

    if response.hovered() {
        let scroll_y = ui.input(|i| i.smooth_scroll_delta.y);
        if scroll_y.abs() > 0.1 {
            let factor = (1.0 - f64::from(scroll_y) * 0.0016).clamp(0.78, 1.28);
            camera.zoom(factor);
        }
    }

    let to_screen = |xy: [f32; 2]| egui::pos2(rect.left() + xy[0], rect.top() + xy[1]);
    let vw = f64::from(rect.width());
    let vh = f64::from(rect.height());

    // 3. 3D Reference Ground Grid (`y = 0`) and World Origin Axes
    if camera.show_grid {
        draw_ground_grid(&painter, camera, vw, vh, &to_screen);
    }
    if camera.show_axes {
        draw_origin_axes(&painter, camera, vw, vh, &to_screen);
    }

    // 4. Empty state vs Active 3D Mesh Scene
    if let Some(doc) = document {
        let click_pos = response
            .interact_pointer_pos()
            .filter(|p| response.clicked() && p.distance(gizmo_center) > gizmo_radius + 6.0);

        if camera.show_bounds {
            if let Some((min, max)) = doc.bounds() {
                draw_bounds_cage(&painter, camera, min, max, vw, vh, &to_screen);
            }
        }

        let material_map: HashMap<u64, ([f32; 4], f32, f32)> = doc
            .materials
            .iter()
            .map(|m| (m.id, (m.base_color, m.metallic, m.roughness)))
            .collect();

        let mut draw_list = Vec::new();
        let mut rendered_tris = 0usize;

        let eye = camera.eye_position();
        for object in &doc.objects {
            let cull_backfaces =
                object.triangles.len() >= 4 && !matches!(camera.shading, ShadingMode::Wireframe);
            let vertex_lookup: HashMap<u64, [f64; 3]> =
                object.vertices.iter().map(|v| (v.id, v.position)).collect();

            for tri in &object.triangles {
                if rendered_tris >= 35_000 {
                    break;
                }
                let Some(p0) = vertex_lookup.get(&tri.vertices[0]).copied() else {
                    continue;
                };
                let Some(p1) = vertex_lookup.get(&tri.vertices[1]).copied() else {
                    continue;
                };
                let Some(p2) = vertex_lookup.get(&tri.vertices[2]).copied() else {
                    continue;
                };
                let (normal, centroid) = triangle_normal_and_centroid([p0, p1, p2]);
                if cull_backfaces {
                    let to_eye = [
                        eye[0] - centroid[0],
                        eye[1] - centroid[1],
                        eye[2] - centroid[2],
                    ];
                    if crate::viewport_math::dot3(normal, to_eye) <= 0.0 {
                        continue;
                    }
                }
                let (Some(q0), Some(q1), Some(q2)) = (
                    camera.project_point(p0, vw, vh),
                    camera.project_point(p1, vw, vh),
                    camera.project_point(p2, vw, vh),
                ) else {
                    continue;
                };
                let (base_color, metallic, roughness) = tri
                    .material
                    .and_then(|id| material_map.get(&id).copied())
                    .unwrap_or(([0.72, 0.76, 0.84, 1.0], 0.14, 0.50));

                let rgba = camera.shade_triangle(normal, centroid, base_color, metallic, roughness);
                let fill =
                    egui::Color32::from_rgba_unmultiplied(rgba[0], rgba[1], rgba[2], rgba[3]);
                let wire = match camera.shading {
                    ShadingMode::Wireframe => egui::Color32::from_rgb(
                        (base_color[0] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                        (base_color[1] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                        (base_color[2] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                    ),
                    _ => theme::VP_WIRE_DARK,
                };

                let depth = (q0.depth + q1.depth + q2.depth) / 3.0;
                draw_list.push(DrawTri {
                    id: tri.id,
                    pts: [to_screen(q0.xy), to_screen(q1.xy), to_screen(q2.xy)],
                    raw_xy: [q0.xy, q1.xy, q2.xy],
                    depth,
                    fill,
                    wire,
                    normal,
                    centroid,
                });
                rendered_tris += 1;
            }
        }

        draw_list.sort_by(|a, b| b.depth.total_cmp(&a.depth));

        let mut selected_tri_normal: Option<([f64; 3], [f64; 3])> = None;

        for tri in &draw_list {
            let is_selected = selected_face == Some(tri.id);
            if camera.shading.draws_fill() {
                painter.add(egui::Shape::convex_polygon(
                    tri.pts.to_vec(),
                    tri.fill,
                    egui::Stroke::NONE,
                ));
            }
            if camera.shading.draws_wire() {
                for (a, b) in [(0, 1), (1, 2), (2, 0)] {
                    painter.line_segment(
                        [tri.pts[a], tri.pts[b]],
                        egui::Stroke::new(1.0_f32, tri.wire),
                    );
                }
            }
            if is_selected {
                painter.add(egui::Shape::convex_polygon(
                    tri.pts.to_vec(),
                    theme::VP_FACE_SEL_FILL,
                    egui::Stroke::new(2.0_f32, theme::ACCENT_HOVER),
                ));
                selected_tri_normal = Some((tri.centroid, tri.normal));
            }
        }

        // Outward face-normal extrusion indicator on selected triangle
        if let Some((centroid, normal)) = selected_tri_normal {
            let arrow_len = (camera.distance * 0.10).clamp(0.06, 200.0);
            let tip_world = [
                centroid[0] + normal[0] * arrow_len,
                centroid[1] + normal[1] * arrow_len,
                centroid[2] + normal[2] * arrow_len,
            ];
            if let (Some(c_proj), Some(t_proj)) = (
                camera.project_point(centroid, vw, vh),
                camera.project_point(tip_world, vw, vh),
            ) {
                let c_pos = to_screen(c_proj.xy);
                let t_pos = to_screen(t_proj.xy);
                painter.line_segment(
                    [c_pos, t_pos],
                    egui::Stroke::new(2.2_f32, theme::ACCENT_STRIKE),
                );
                painter.circle_filled(c_pos, 3.0, theme::ACCENT_HOVER);
                let dir = (t_pos - c_pos).normalized();
                if dir.length_sq() > 0.2 {
                    let perp = egui::vec2(-dir.y, dir.x);
                    let wing1 = t_pos - dir * 8.0 + perp * 4.5;
                    let wing2 = t_pos - dir * 8.0 - perp * 4.5;
                    painter.add(egui::Shape::convex_polygon(
                        vec![t_pos, wing1, wing2],
                        theme::ACCENT_STRIKE,
                        egui::Stroke::NONE,
                    ));
                }
                painter.text(
                    t_pos + egui::vec2(7.0, -4.0),
                    egui::Align2::LEFT_BOTTOM,
                    "+N",
                    egui::FontId::monospace(11.0),
                    theme::ACCENT_TEXT,
                );
            }
        }

        let interactive_mode = mode.interactive_mode();

        // Vertex handles & picking (interactive Mesh Studio only)
        if interactive_mode == Some(ElementMode::Vertex)
            || (interactive_mode.is_some() && selected_vertex.is_some())
        {
            let mut nearest_dist_sq = 18.0_f32 * 18.0_f32;
            let mut picked_v = None;

            for object in &doc.objects {
                for vertex in object.vertices.iter().take(60_000) {
                    let Some(proj) = camera.project_point(vertex.position, vw, vh) else {
                        continue;
                    };
                    let screen_pt = to_screen(proj.xy);
                    if !rect.contains(screen_pt) {
                        continue;
                    }
                    let is_sel = selected_vertex == Some(vertex.id);
                    if is_sel {
                        painter.circle_filled(screen_pt, 8.0, theme::VP_VERTEX_HALO);
                        painter.circle_filled(screen_pt, 4.8, theme::ACCENT_STRIKE);
                        painter.circle_stroke(
                            screen_pt,
                            4.8,
                            egui::Stroke::new(1.2_f32, theme::TEXT_PRIMARY),
                        );
                    } else if interactive_mode == Some(ElementMode::Vertex) {
                        painter.circle_filled(screen_pt, 2.6, theme::VP_VERTEX_IDLE);
                    }

                    if interactive_mode == Some(ElementMode::Vertex) {
                        if let Some(mouse) = click_pos {
                            let d2 = screen_pt.distance_sq(mouse);
                            if d2 < nearest_dist_sq {
                                nearest_dist_sq = d2;
                                picked_v = Some(vertex.id);
                            }
                        }
                    }
                }
            }
            if let Some(id) = picked_v {
                event = Some(ViewportEvent::PickVertex(id));
            }
        }

        // Front-to-back face picking (interactive Mesh Studio only)
        if interactive_mode == Some(ElementMode::Face) && event.is_none() {
            if let Some(mouse) = click_pos {
                let local_pt = [mouse.x - rect.left(), mouse.y - rect.top()];
                if let Some(hit) = draw_list
                    .iter()
                    .rev()
                    .find(|tri| point_in_triangle_2d(local_pt, tri.raw_xy))
                {
                    event = Some(ViewportEvent::PickFace(hit.id));
                }
            }
        }

        // 5. Top-Right Interactive 3D XYZ Orientation Gizmo
        if let Some(preset) =
            draw_orientation_gizmo(&painter, camera, gizmo_center, gizmo_radius, &response)
        {
            camera.apply_preset(preset);
        }

        // 6. Floating Viewport Controls, Signature Hammer-Unit Scale Datum Bar & Telemetry HUD
        draw_viewport_hud(ui, rect, camera, doc, mode);
    } else {
        if let Some(preset) =
            draw_orientation_gizmo(&painter, camera, gizmo_center, gizmo_radius, &response)
        {
            camera.apply_preset(preset);
        }
        event = match mode {
            ViewportMode::Interactive(_) => draw_empty_state_overlay(ui, rect),
            ViewportMode::ReadOnlyObjPreview => draw_obj_empty_state_overlay(ui, rect),
        };
    }

    event
}

fn draw_ground_grid(
    painter: &egui::Painter,
    camera: &OrbitCamera,
    vw: f64,
    vh: f64,
    to_screen: &impl Fn([f32; 2]) -> egui::Pos2,
) {
    let major_step = if camera.distance > 40.0 {
        5.0
    } else if camera.distance > 12.0 {
        1.0
    } else {
        0.5
    };
    let half_lines = 10_i32;
    let extent = f64::from(half_lines) * major_step;

    for i in -half_lines..=half_lines {
        let offset = f64::from(i) * major_step;
        let is_center = i == 0;
        let is_major = i % 2 == 0;

        if !is_center {
            let stroke = if is_major {
                egui::Stroke::new(1.0_f32, theme::VP_GRID_MAJOR)
            } else {
                egui::Stroke::new(0.8_f32, theme::VP_GRID_MINOR)
            };
            draw_clipped_3d_line(
                painter,
                camera,
                [-extent, 0.0, offset],
                [extent, 0.0, offset],
                stroke,
                vw,
                vh,
                to_screen,
            );
            draw_clipped_3d_line(
                painter,
                camera,
                [offset, 0.0, -extent],
                [offset, 0.0, extent],
                stroke,
                vw,
                vh,
                to_screen,
            );
        }
    }
}

fn draw_origin_axes(
    painter: &egui::Painter,
    camera: &OrbitCamera,
    vw: f64,
    vh: f64,
    to_screen: &impl Fn([f32; 2]) -> egui::Pos2,
) {
    let span = (camera.distance * 1.4).clamp(1.5, 250.0);
    draw_clipped_3d_line(
        painter,
        camera,
        [-span, 0.0, 0.0],
        [span, 0.0, 0.0],
        egui::Stroke::new(1.3_f32, theme::AXIS_X.gamma_multiply(0.68)),
        vw,
        vh,
        to_screen,
    );
    draw_clipped_3d_line(
        painter,
        camera,
        [0.0, 0.0, -span],
        [0.0, 0.0, span],
        egui::Stroke::new(1.3_f32, theme::AXIS_Z.gamma_multiply(0.68)),
        vw,
        vh,
        to_screen,
    );
    draw_clipped_3d_line(
        painter,
        camera,
        [0.0, 0.0, 0.0],
        [0.0, span * 0.45, 0.0],
        egui::Stroke::new(1.2_f32, theme::AXIS_Y.gamma_multiply(0.50)),
        vw,
        vh,
        to_screen,
    );
}

fn draw_bounds_cage(
    painter: &egui::Painter,
    camera: &OrbitCamera,
    min: [f64; 3],
    max: [f64; 3],
    vw: f64,
    vh: f64,
    to_screen: &impl Fn([f32; 2]) -> egui::Pos2,
) {
    let corners = [
        [min[0], min[1], min[2]],
        [max[0], min[1], min[2]],
        [max[0], max[1], min[2]],
        [min[0], max[1], min[2]],
        [min[0], min[1], max[2]],
        [max[0], min[1], max[2]],
        [max[0], max[1], max[2]],
        [min[0], max[1], max[2]],
    ];
    let edges = [
        (0, 1),
        (1, 2),
        (2, 3),
        (3, 0),
        (4, 5),
        (5, 6),
        (6, 7),
        (7, 4),
        (0, 4),
        (1, 5),
        (2, 6),
        (3, 7),
    ];
    let stroke = egui::Stroke::new(0.95_f32, theme::VP_BOUNDS_STROKE);
    for (a, b) in edges {
        draw_clipped_3d_line(
            painter, camera, corners[a], corners[b], stroke, vw, vh, to_screen,
        );
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_clipped_3d_line(
    painter: &egui::Painter,
    camera: &OrbitCamera,
    start: [f64; 3],
    end: [f64; 3],
    stroke: egui::Stroke,
    vw: f64,
    vh: f64,
    to_screen: &impl Fn([f32; 2]) -> egui::Pos2,
) {
    let segments = 6;
    let mut prev: Option<egui::Pos2> = None;
    for step in 0..=segments {
        let t = f64::from(step) / f64::from(segments);
        let pt = [
            start[0] + (end[0] - start[0]) * t,
            start[1] + (end[1] - start[1]) * t,
            start[2] + (end[2] - start[2]) * t,
        ];
        if let Some(proj) = camera.project_point(pt, vw, vh) {
            let cur = to_screen(proj.xy);
            if let Some(p) = prev {
                painter.line_segment([p, cur], stroke);
            }
            prev = Some(cur);
        } else {
            prev = None;
        }
    }
}

fn draw_orientation_gizmo(
    painter: &egui::Painter,
    camera: &OrbitCamera,
    center: egui::Pos2,
    radius: f32,
    response: &egui::Response,
) -> Option<CameraPreset> {
    painter.circle_filled(center, radius + 4.0, theme::VP_HUD_BG);
    painter.circle_stroke(
        center,
        radius + 4.0,
        egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE),
    );

    let (right, up, forward) = camera.basis();
    let axes = [
        ("X", [1.0, 0.0, 0.0], theme::AXIS_X, CameraPreset::Right),
        ("Y", [0.0, 1.0, 0.0], theme::AXIS_Y, CameraPreset::Top),
        ("Z", [0.0, 0.0, 1.0], theme::AXIS_Z, CameraPreset::Front),
    ];

    let mut arms: Vec<(&str, egui::Pos2, f64, egui::Color32, CameraPreset)> = axes
        .into_iter()
        .map(|(label, dir, color, preset)| {
            let sx = dir[0] * right[0] + dir[1] * right[1] + dir[2] * right[2];
            let sy = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
            let sz = dir[0] * forward[0] + dir[1] * forward[1] + dir[2] * forward[2];
            let tip = egui::pos2(
                center.x + (sx as f32) * (radius - 7.0),
                center.y - (sy as f32) * (radius - 7.0),
            );
            (label, tip, sz, color, preset)
        })
        .collect();

    arms.sort_by(|a, b| b.2.total_cmp(&a.2));

    let click = response
        .interact_pointer_pos()
        .filter(|_| response.clicked());
    let mut chosen = None;

    for (label, tip, _, color, preset) in arms {
        painter.line_segment([center, tip], egui::Stroke::new(2.0_f32, color));
        painter.circle_filled(tip, 8.0, color);
        painter.text(
            tip,
            egui::Align2::CENTER_CENTER,
            label,
            egui::FontId::proportional(10.5),
            theme::BG_VIEWPORT,
        );
        if let Some(pos) = click {
            if pos.distance(tip) <= 10.5 {
                chosen = Some(preset);
            }
        }
    }
    chosen
}

fn draw_viewport_hud(
    ui: &mut egui::Ui,
    rect: egui::Rect,
    camera: &mut OrbitCamera,
    document: &Document,
    mode: ViewportMode,
) {
    // Top-left floating viewport toolbar — fits on 1 crisp row at 1280px and 2 tidy rows at 980px
    // with zero dangling trailing separators and strictly 108px clear of the top-right XYZ gizmo.
    let max_toolbar_w = (rect.width() - 108.0).max(160.0);
    let single_row = max_toolbar_w >= 540.0;
    let toolbar_rect = egui::Rect::from_min_size(
        rect.left_top() + egui::vec2(10.0, 10.0),
        egui::vec2(max_toolbar_w, 96.0),
    );
    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(toolbar_rect), |ui| {
        egui::Frame::none()
            .fill(theme::VP_HUD_BG)
            .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE))
            .rounding(egui::Rounding::same(7.0))
            .inner_margin(egui::Margin::symmetric(7.0, 4.0))
            .show(ui, |ui| {
                ui.set_max_width((max_toolbar_w - 16.0).max(140.0));
                ui.spacing_mut().button_padding = egui::vec2(5.5, 3.0);
                ui.spacing_mut().item_spacing = egui::vec2(3.0, 4.0);
                ui.spacing_mut().interact_size = egui::vec2(24.0, 22.0);

                let draw_cam_group = |ui: &mut egui::Ui, camera: &mut OrbitCamera| {
                    for preset in [
                        CameraPreset::StudioThreeQuarter,
                        CameraPreset::Front,
                        CameraPreset::Right,
                        CameraPreset::Top,
                    ] {
                        let short = match preset {
                            CameraPreset::StudioThreeQuarter => "3/4",
                            CameraPreset::Front => "Front",
                            CameraPreset::Right => "Right",
                            CameraPreset::Top => "Top",
                            CameraPreset::Isometric => "Iso",
                        };
                        let active = camera.active_preset == Some(preset);
                        let label = egui::RichText::new(short).size(11.0).color(if active {
                            theme::TEXT_PRIMARY
                        } else {
                            theme::TEXT_SECONDARY
                        });
                        if ui
                            .selectable_label(active, label)
                            .on_hover_text(format!("Snap camera to {}", preset.label()))
                            .clicked()
                        {
                            camera.apply_preset(preset);
                        }
                    }
                    let proj_btn = egui::RichText::new(camera.projection.label())
                        .size(11.0)
                        .color(theme::TEXT_PRIMARY);
                    if ui
                        .selectable_label(
                            matches!(camera.projection, ProjectionMode::Orthographic),
                            proj_btn,
                        )
                        .on_hover_text("Toggle Perspective / Orthographic projection (5)")
                        .clicked()
                    {
                        camera.projection = camera.projection.toggle();
                    }
                };

                let draw_shade_group = |ui: &mut egui::Ui, camera: &mut OrbitCamera| {
                    for shade in ShadingMode::ALL {
                        let short = match shade {
                            ShadingMode::StudioLitWire => "Lit+Wire",
                            ShadingMode::StudioLit => "Lit",
                            ShadingMode::ClayStudio => "Clay",
                            ShadingMode::Wireframe => "Wire",
                        };
                        let active = camera.shading == shade;
                        let text = egui::RichText::new(short).size(11.0).color(if active {
                            theme::TEXT_PRIMARY
                        } else {
                            theme::TEXT_SECONDARY
                        });
                        if ui
                            .selectable_label(active, text)
                            .on_hover_text(shade.label())
                            .clicked()
                        {
                            camera.shading = shade;
                        }
                    }
                };

                let draw_overlay_group =
                    |ui: &mut egui::Ui, camera: &mut OrbitCamera, document: &Document| {
                        ui.toggle_value(
                            &mut camera.show_grid,
                            egui::RichText::new("Grid").size(11.0),
                        );
                        ui.toggle_value(
                            &mut camera.show_bounds,
                            egui::RichText::new("Bounds").size(11.0),
                        );
                        if ui
                            .button(egui::RichText::new("Frame").size(11.0))
                            .on_hover_text("Center and frame active mesh bounds (F)")
                            .clicked()
                        {
                            if let Some((min, max)) = document.bounds() {
                                camera.frame_bounds(min, max);
                            }
                        }
                    };

                if single_row {
                    ui.horizontal(|ui| {
                        draw_cam_group(ui, camera);
                        ui.separator();
                        draw_shade_group(ui, camera);
                        ui.separator();
                        draw_overlay_group(ui, camera, document);
                    });
                } else {
                    // Clean 2-row compact layout for narrow viewports (e.g. 980x640) — zero trailing pipes!
                    ui.vertical(|ui| {
                        ui.horizontal(|ui| {
                            draw_cam_group(ui, camera);
                        });
                        ui.horizontal(|ui| {
                            draw_shade_group(ui, camera);
                            ui.add_space(4.0);
                            draw_overlay_group(ui, camera, document);
                        });
                    });
                }
            });
    });

    // Bottom telemetry & signature Hammer-unit calibrated scale datum bar
    let painter = ui.painter_at(rect);
    let vertex_total: usize = document.objects.iter().map(|o| o.vertices.len()).sum();
    let tri_total = document.triangle_count();
    let bounds = document.bounds();

    draw_hammer_scale_datum_bar(&painter, rect, camera, bounds);

    let compact = rect.width() < 620.0;
    let left_info = if compact {
        format!(
            "{} · {}v · {}t · {:.0}°/{:.0}°",
            mode.hud_label(),
            vertex_total,
            tri_total,
            camera.yaw_deg,
            camera.pitch_deg
        )
    } else {
        format!(
            "{}  ·  {} obj  ·  {} vtx  ·  {} tris  ·  Yaw {:.0}° Pitch {:.0}°",
            mode.hud_label(),
            document.objects.len(),
            vertex_total,
            tri_total,
            camera.yaw_deg,
            camera.pitch_deg
        )
    };
    let left_rect = draw_hud_pill(
        &painter,
        rect.left_bottom() + egui::vec2(10.0, -10.0),
        egui::Align2::LEFT_BOTTOM,
        &left_info,
    );

    if let Some((min, max)) = bounds {
        let size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        let hu = size.map(|m| m * theme::HAMMER_UNITS_PER_METRE);
        let right_info = if compact {
            format!("{:.2}×{:.2}×{:.2}m ({:.0} hu)", size[0], size[1], size[2], hu[1])
        } else {
            format!(
                "{:.2} × {:.2} × {:.2} m  ({:.1} × {:.1} × {:.1} hu)",
                size[0], size[1], size[2], hu[0], hu[1], hu[2]
            )
        };
        let estimated_right_w = (right_info.len() as f32) * 6.8 + 20.0;
        let y_offset = if left_rect.right() + 12.0 + estimated_right_w > rect.right() - 10.0 {
            -38.0
        } else {
            -10.0
        };
        draw_hud_pill(
            &painter,
            rect.right_bottom() + egui::vec2(-10.0, y_offset),
            egui::Align2::RIGHT_BOTTOM,
            &right_info,
        );
    }
}

/// Operate Mode Signature Move: live world-calibrated architectural scale ruler showing
/// metres + Source 2 Hammer units (`1 m ≈ 39.37 hu`) and live `Y = 0` grounding datum.
fn draw_hammer_scale_datum_bar(
    painter: &egui::Painter,
    rect: egui::Rect,
    camera: &OrbitCamera,
    bounds: Option<([f64; 3], [f64; 3])>,
) {
    let vw = f64::from(rect.width());
    let vh = f64::from(rect.height());
    let (right, _, _) = camera.basis();
    let p0 = camera.project_point(camera.target, vw, vh);
    let p1 = camera.project_point(
        [
            camera.target[0] + right[0],
            camera.target[1] + right[1],
            camera.target[2] + right[2],
        ],
        vw,
        vh,
    );
    let px_per_metre = match (p0, p1) {
        (Some(a), Some(b)) => {
            let dx = f64::from(b.xy[0] - a.xy[0]);
            let dy = f64::from(b.xy[1] - a.xy[1]);
            (dx * dx + dy * dy).sqrt().max(0.01)
        }
        _ => return,
    };

    let candidates = [0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 25.0, 50.0, 100.0];
    let mut chosen_m = 1.0_f64;
    for &step in &candidates {
        let px = step * px_per_metre;
        chosen_m = step;
        if (56.0..=136.0).contains(&px) {
            break;
        }
    }
    let bar_px = (chosen_m * px_per_metre).clamp(48.0, 140.0) as f32;
    let hu = chosen_m * theme::HAMMER_UNITS_PER_METRE;
    let scale_label = if chosen_m >= 1.0 {
        format!("{chosen_m:.1} m · {hu:.1} hu")
    } else {
        format!("{chosen_m:.2} m · {hu:.1} hu")
    };

    let (datum_label, datum_col) = match bounds {
        Some((min, _)) if min[1].abs() <= 0.002 => ("Y=0 Grounded".to_owned(), theme::STATUS_OK),
        Some((min, _)) => (format!("ΔY {:+.2}m", min[1]), theme::STATUS_WARN),
        None => ("Y=0 Datum".to_owned(), theme::TEXT_MUTED),
    };

    let label_galley = painter.layout_no_wrap(
        scale_label,
        egui::FontId::monospace(10.5),
        theme::TEXT_PRIMARY,
    );
    let datum_galley = painter.layout_no_wrap(datum_label, egui::FontId::monospace(10.5), datum_col);

    let pad = egui::vec2(9.0, 5.0);
    let bar_w = bar_px.max(label_galley.size().x);
    let total_w = pad.x * 2.0 + bar_w + 14.0 + datum_galley.size().x;
    let total_h = 34.0_f32;
    let box_rect = egui::Align2::LEFT_BOTTOM.anchor_size(
        rect.left_bottom() + egui::vec2(10.0, -40.0),
        egui::vec2(total_w, total_h),
    );
    if box_rect.right() > rect.right() - 10.0 {
        return;
    }

    painter.rect(
        box_rect,
        egui::Rounding::same(6.0),
        theme::VP_HUD_BG,
        egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE),
    );

    let x0 = box_rect.left() + pad.x;
    let y_ruler = box_rect.bottom() - 8.5;
    let x1 = x0 + bar_px;
    let tick_stroke = egui::Stroke::new(1.3_f32, theme::ACCENT_COBALT);
    painter.line_segment([egui::pos2(x0, y_ruler), egui::pos2(x1, y_ruler)], tick_stroke);
    painter.line_segment(
        [egui::pos2(x0, y_ruler - 5.0), egui::pos2(x0, y_ruler + 1.0)],
        tick_stroke,
    );
    painter.line_segment(
        [egui::pos2(x1, y_ruler - 5.0), egui::pos2(x1, y_ruler + 1.0)],
        tick_stroke,
    );
    let mid = (x0 + x1) * 0.5;
    painter.line_segment(
        [egui::pos2(mid, y_ruler - 3.5), egui::pos2(mid, y_ruler)],
        egui::Stroke::new(1.0_f32, theme::TEXT_MUTED),
    );
    painter.galley(
        egui::pos2(x0, box_rect.top() + 4.0),
        label_galley,
        theme::TEXT_PRIMARY,
    );

    let sep_x = x0 + bar_w + 7.0;
    painter.line_segment(
        [
            egui::pos2(sep_x, box_rect.top() + 6.0),
            egui::pos2(sep_x, box_rect.bottom() - 6.0),
        ],
        egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE),
    );
    painter.galley(
        egui::pos2(sep_x + 7.0, box_rect.center().y - datum_galley.size().y * 0.5),
        datum_galley,
        datum_col,
    );
}

fn draw_hud_pill(
    painter: &egui::Painter,
    anchor: egui::Pos2,
    align: egui::Align2,
    text: &str,
) -> egui::Rect {
    let galley = painter.layout_no_wrap(
        text.to_owned(),
        egui::FontId::monospace(11.0),
        theme::TEXT_SECONDARY,
    );
    let pad = egui::vec2(9.0, 4.5);
    let size = galley.size() + pad * 2.0;
    let box_rect = align.anchor_size(anchor, size);
    painter.rect(
        box_rect,
        egui::Rounding::same(6.0),
        theme::VP_HUD_BG,
        egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE),
    );
    painter.galley(box_rect.min + pad, galley, theme::TEXT_SECONDARY);
    box_rect
}

fn draw_empty_state_overlay(ui: &mut egui::Ui, rect: egui::Rect) -> Option<ViewportEvent> {
    let mut action = None;
    let card_size = egui::vec2(470.0_f32.min(rect.width() - 28.0), 220.0);
    let card_rect = egui::Rect::from_center_size(rect.center(), card_size);

    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(card_rect), |ui| {
        egui::Frame::none()
            .fill(theme::VP_EMPTY_CARD_BG)
            .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_STRONG))
            .rounding(egui::Rounding::same(10.0))
            .inner_margin(egui::Margin::same(22.0))
            .shadow(egui::epaint::Shadow {
                offset: egui::vec2(0.0, 14.0),
                blur: 36.0,
                spread: 0.0,
                color: egui::Color32::from_rgba_unmultiplied(4, 7, 14, 185),
            })
            .show(ui, |ui| {
                ui.vertical_centered(|ui| {
                    ui.label(
                        egui::RichText::new("Start a 3D prop mesh or import geometry")
                            .strong()
                            .size(16.5)
                            .color(theme::TEXT_PRIMARY),
                    );
                    ui.add_space(4.0);
                    ui.label(
                        egui::RichText::new(
                            "Author metre-scale static props (+Y up) with hashed .mstrike revisions and float32-verified GLB 2.0 / OBJ export.",
                        )
                        .size(12.5)
                        .color(theme::TEXT_SECONDARY),
                    );
                    ui.add_space(14.0);
                    ui.horizontal_wrapped(|ui| {
                        if theme::primary_button(ui, "Create Tactical Crate", true).clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Cube,
                                [1.2, 0.9, 0.8],
                            ));
                        }
                        if ui.button("Barrel (Cylinder)").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Cylinder,
                                [0.6, 1.1, 0.6],
                            ));
                        }
                        if ui.button("Prop Sphere").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Sphere,
                                [1.0, 1.0, 1.0],
                            ));
                        }
                        if ui.button("Ring (Torus)").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Torus,
                                [1.2, 0.35, 1.2],
                            ));
                        }
                    });
                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        if ui.button("Open .mstrike Archive…").clicked() {
                            action = Some(ViewportEvent::OpenFileDialog);
                        }
                        if ui.button("Import OBJ / glTF / GLB…").clicked() {
                            action = Some(ViewportEvent::ImportFileDialog);
                        }
                    });
                    ui.add_space(12.0);
                    ui.label(
                        egui::RichText::new(
                            "Drag-and-drop .mstrike / .obj / .glb  ·  Left-Drag Orbit  ·  Right/Shift-Drag Pan  ·  F Frame",
                        )
                        .monospace()
                        .size(11.0)
                        .color(theme::TEXT_MUTED),
                    );
                });
            });
    });

    action
}

fn draw_obj_empty_state_overlay(ui: &mut egui::Ui, rect: egui::Rect) -> Option<ViewportEvent> {
    let mut action = None;
    let card_size = egui::vec2(450.0_f32.min(rect.width() - 28.0), 186.0);
    let card_rect = egui::Rect::from_center_size(rect.center(), card_size);

    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(card_rect), |ui| {
        egui::Frame::none()
            .fill(theme::VP_EMPTY_CARD_BG)
            .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_STRONG))
            .rounding(egui::Rounding::same(10.0))
            .inner_margin(egui::Margin::same(22.0))
            .shadow(egui::epaint::Shadow {
                offset: egui::vec2(0.0, 14.0),
                blur: 36.0,
                spread: 0.0,
                color: egui::Color32::from_rgba_unmultiplied(4, 7, 14, 185),
            })
            .show(ui, |ui| {
                ui.vertical_centered(|ui| {
                    ui.label(
                        egui::RichText::new("Open a Wavefront OBJ or generate a reference cube")
                            .strong()
                            .size(15.5)
                            .color(theme::TEXT_PRIMARY),
                    );
                    ui.add_space(4.0);
                    ui.label(
                        egui::RichText::new(
                            "Inspect planar convex polygons, compute SHA-256 source fingerprints, and preview live translation/scale before exporting.",
                        )
                        .size(12.0)
                        .color(theme::TEXT_SECONDARY),
                    );
                    ui.add_space(14.0);
                    ui.horizontal(|ui| {
                        if theme::primary_button(ui, "Open Source OBJ…", true).clicked() {
                            action = Some(ViewportEvent::OpenObjDialog);
                        }
                        if ui.button("Open Transform Project…").clicked() {
                            action = Some(ViewportEvent::OpenTransformProjectDialog);
                        }
                    });
                    ui.add_space(10.0);
                    ui.label(
                        egui::RichText::new(
                            "Drop .obj or .json transform project here  ·  Source file bytes remain untouched",
                        )
                        .monospace()
                        .size(11.0)
                        .color(theme::TEXT_MUTED),
                    );
                });
            });
    });

    action
}
