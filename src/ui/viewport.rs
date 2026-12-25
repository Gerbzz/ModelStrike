//! Interactive 3D studio viewport for ModelStrike (orbit/pan/zoom camera,
//! perspective reference grid, depth-sorted 3-point PBR shading, XYZ gizmo,
//! bounding-box overlay, and vertex/face picking).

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

pub enum ViewportEvent {
    PickVertex(u64),
    PickFace(u64),
    CreateQuickPrimitive(PrimitiveKind, [f64; 3]),
    OpenFileDialog,
    ImportFileDialog,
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

pub fn show_studio_viewport(
    ui: &mut egui::Ui,
    camera: &mut OrbitCamera,
    document: Option<&Document>,
    mode: ElementMode,
    selected_vertex: Option<u64>,
    selected_face: Option<u64>,
) -> Option<ViewportEvent> {
    let available = ui.available_size();
    let (rect, response) = ui.allocate_exact_size(available, egui::Sense::click_and_drag());
    let painter = ui.painter_at(rect);

    // 1. Deep optical studio background (`theme::BG_VIEWPORT`)
    painter.rect(
        rect,
        egui::Rounding::same(6.0),
        theme::BG_VIEWPORT,
        egui::Stroke::new(1.0, theme::BORDER_SUBTLE),
    );

    let mut event = None;

    // 2. Interactive camera navigation (Orbit, Pan, Scroll Zoom)
    let gizmo_center = egui::pos2(rect.right() - 48.0, rect.top() + 58.0);
    let gizmo_radius = 34.0_f32;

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

    // Helper mapping viewport-local projected xy to screen `Pos2`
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
                    .unwrap_or(([0.72, 0.75, 0.80, 1.0], 0.12, 0.52));

                let rgba = camera.shade_triangle(normal, centroid, base_color, metallic, roughness);
                let fill =
                    egui::Color32::from_rgba_unmultiplied(rgba[0], rgba[1], rgba[2], rgba[3]);
                let wire = match camera.shading {
                    ShadingMode::Wireframe => egui::Color32::from_rgb(
                        (base_color[0] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                        (base_color[1] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                        (base_color[2] * 215.0 + 35.0).clamp(0.0, 255.0) as u8,
                    ),
                    _ => egui::Color32::from_rgba_unmultiplied(15, 18, 25, 135),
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

        // Back-to-front painter's sort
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
                    painter
                        .line_segment([tri.pts[a], tri.pts[b]], egui::Stroke::new(1.0, tri.wire));
                }
            }
            if is_selected {
                painter.add(egui::Shape::convex_polygon(
                    tri.pts.to_vec(),
                    egui::Color32::from_rgba_unmultiplied(249, 115, 22, 86),
                    egui::Stroke::new(2.0, theme::ACCENT_HOVER),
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
                painter.line_segment([c_pos, t_pos], egui::Stroke::new(2.2, theme::ACCENT_STRIKE));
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
                    theme::ACCENT_HOVER,
                );
            }
        }

        // Vertex handles & picking
        if mode == ElementMode::Vertex || selected_vertex.is_some() {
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
                        painter.circle_filled(
                            screen_pt,
                            8.0,
                            egui::Color32::from_rgba_unmultiplied(249, 115, 22, 70),
                        );
                        painter.circle_filled(screen_pt, 4.8, theme::ACCENT_STRIKE);
                        painter.circle_stroke(
                            screen_pt,
                            4.8,
                            egui::Stroke::new(1.2, egui::Color32::WHITE),
                        );
                    } else if mode == ElementMode::Vertex {
                        painter.circle_filled(
                            screen_pt,
                            2.6,
                            egui::Color32::from_rgba_unmultiplied(226, 232, 240, 175),
                        );
                    }

                    if mode == ElementMode::Vertex {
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

        // Front-to-back face picking
        if mode == ElementMode::Face && event.is_none() {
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

        // 6. Floating Viewport Controls & Telemetry HUD
        draw_viewport_hud(ui, rect, camera, doc, mode);
    } else {
        // Studio Empty State Invitation
        if let Some(preset) =
            draw_orientation_gizmo(&painter, camera, gizmo_center, gizmo_radius, &response)
        {
            camera.apply_preset(preset);
        }
        event = draw_empty_state_overlay(ui, rect);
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
                egui::Stroke::new(1.0, egui::Color32::from_rgba_unmultiplied(64, 74, 96, 115))
            } else {
                egui::Stroke::new(0.8, egui::Color32::from_rgba_unmultiplied(38, 44, 58, 85))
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
    // World X axis (Red)
    draw_clipped_3d_line(
        painter,
        camera,
        [-span, 0.0, 0.0],
        [span, 0.0, 0.0],
        egui::Stroke::new(1.3, theme::AXIS_X.gamma_multiply(0.65)),
        vw,
        vh,
        to_screen,
    );
    // World Z axis (Blue)
    draw_clipped_3d_line(
        painter,
        camera,
        [0.0, 0.0, -span],
        [0.0, 0.0, span],
        egui::Stroke::new(1.3, theme::AXIS_Z.gamma_multiply(0.65)),
        vw,
        vh,
        to_screen,
    );
    // Positive Y vertical origin mast (Green)
    draw_clipped_3d_line(
        painter,
        camera,
        [0.0, 0.0, 0.0],
        [0.0, span * 0.45, 0.0],
        egui::Stroke::new(1.2, theme::AXIS_Y.gamma_multiply(0.45)),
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
    let stroke = egui::Stroke::new(0.9, egui::Color32::from_rgba_unmultiplied(249, 115, 22, 72));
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
    painter.circle_filled(
        center,
        radius + 4.0,
        egui::Color32::from_rgba_unmultiplied(17, 19, 24, 210),
    );
    painter.circle_stroke(
        center,
        radius + 4.0,
        egui::Stroke::new(1.0, theme::BORDER_SUBTLE),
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

    // Sort arms back-to-front (`sz` larger = deeper into screen)
    arms.sort_by(|a, b| b.2.total_cmp(&a.2));

    let click = response
        .interact_pointer_pos()
        .filter(|_| response.clicked());
    let mut chosen = None;

    for (label, tip, _, color, preset) in arms {
        painter.line_segment([center, tip], egui::Stroke::new(2.0, color));
        painter.circle_filled(tip, 8.0, color);
        painter.text(
            tip,
            egui::Align2::CENTER_CENTER,
            label,
            egui::FontId::proportional(10.5),
            egui::Color32::from_rgb(12, 14, 19),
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
    mode: ElementMode,
) {
    // Top-left floating viewport toolbar
    let toolbar_rect = egui::Rect::from_min_size(
        rect.left_top() + egui::vec2(10.0, 10.0),
        egui::vec2((rect.width() - 110.0).max(160.0), 32.0),
    );
    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(toolbar_rect), |ui| {
        ui.horizontal(|ui| {
            egui::Frame::none()
                .fill(egui::Color32::from_rgba_unmultiplied(17, 19, 24, 228))
                .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                .rounding(egui::Rounding::same(7.0))
                .inner_margin(egui::Margin::symmetric(8.0, 4.0))
                .show(ui, |ui| {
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
                        if ui
                            .small_button(short)
                            .on_hover_text(format!("Snap camera to {}", preset.label()))
                            .clicked()
                        {
                            camera.apply_preset(preset);
                        }
                    }
                    ui.separator();
                    if ui
                        .small_button(camera.projection.label())
                        .on_hover_text("Toggle Perspective / Orthographic projection (5)")
                        .clicked()
                    {
                        camera.projection = camera.projection.toggle();
                    }
                    ui.separator();
                    for shade in ShadingMode::ALL {
                        let active = camera.shading == shade;
                        let text = egui::RichText::new(shade.label())
                            .size(11.5)
                            .color(if active {
                                egui::Color32::WHITE
                            } else {
                                theme::TEXT_SECONDARY
                            });
                        if ui.selectable_label(active, text).clicked() {
                            camera.shading = shade;
                        }
                    }
                    ui.separator();
                    ui.toggle_value(&mut camera.show_grid, "Grid");
                    ui.toggle_value(&mut camera.show_bounds, "Bounds");
                    if ui
                        .small_button("Frame (F)")
                        .on_hover_text("Center and frame active mesh bounds")
                        .clicked()
                    {
                        if let Some((min, max)) = document.bounds() {
                            camera.frame_bounds(min, max);
                        }
                    }
                });
        });
    });

    // Bottom telemetry overlay pills inside viewport
    let painter = ui.painter_at(rect);
    let vertex_total: usize = document.objects.iter().map(|o| o.vertices.len()).sum();
    let tri_total = document.triangle_count();

    let left_info = format!(
        "{}  ·  {} obj  ·  {} vtx  ·  {} tris  ·  Yaw {:.0}° Pitch {:.0}°",
        mode.label(),
        document.objects.len(),
        vertex_total,
        tri_total,
        camera.yaw_deg,
        camera.pitch_deg
    );
    draw_hud_pill(
        &painter,
        rect.left_bottom() + egui::vec2(10.0, -10.0),
        egui::Align2::LEFT_BOTTOM,
        &left_info,
    );

    if let Some((min, max)) = document.bounds() {
        let size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        let hu = size.map(|m| m * theme::HAMMER_UNITS_PER_METRE);
        let right_info = format!(
            "{:.2} × {:.2} × {:.2} m   ({:.1} × {:.1} × {:.1} hu)",
            size[0], size[1], size[2], hu[0], hu[1], hu[2]
        );
        draw_hud_pill(
            &painter,
            rect.right_bottom() + egui::vec2(-10.0, -10.0),
            egui::Align2::RIGHT_BOTTOM,
            &right_info,
        );
    }
}

fn draw_hud_pill(painter: &egui::Painter, anchor: egui::Pos2, align: egui::Align2, text: &str) {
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
        egui::Color32::from_rgba_unmultiplied(17, 19, 24, 220),
        egui::Stroke::new(1.0, theme::BORDER_SUBTLE),
    );
    painter.galley(box_rect.min + pad, galley, theme::TEXT_SECONDARY);
}

fn draw_empty_state_overlay(ui: &mut egui::Ui, rect: egui::Rect) -> Option<ViewportEvent> {
    let mut action = None;
    let card_size = egui::vec2(470.0_f32.min(rect.width() - 28.0), 250.0);
    let card_rect = egui::Rect::from_center_size(rect.center(), card_size);

    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(card_rect), |ui| {
        egui::Frame::none()
            .fill(egui::Color32::from_rgba_unmultiplied(24, 27, 34, 242))
            .stroke(egui::Stroke::new(1.0, theme::BORDER_STRONG))
            .rounding(egui::Rounding::same(10.0))
            .inner_margin(egui::Margin::same(20.0))
            .show(ui, |ui| {
                ui.vertical_centered(|ui| {
                    theme::pill_badge(
                        ui,
                        "3D PROP AUTHORING STUDIO",
                        theme::ACCENT_HOVER,
                        theme::ACCENT_SOFT_BG,
                    );
                    ui.add_space(6.0);
                    ui.label(
                        egui::RichText::new("Start a 3D prop mesh or import existing geometry")
                            .strong()
                            .size(16.0)
                            .color(theme::TEXT_PRIMARY),
                    );
                    ui.label(
                        egui::RichText::new(
                            "Author metre-scale static props (+Y up) with non-destructive .mstrike revisions and validated GLB 2.0 / OBJ export.",
                        )
                        .size(12.5)
                        .color(theme::TEXT_SECONDARY),
                    );
                    ui.add_space(12.0);
                    ui.horizontal_wrapped(|ui| {
                        if theme::primary_button(ui, "+ Tactical Crate (Cube)", true).clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Cube,
                                [1.2, 0.9, 0.8],
                            ));
                        }
                        if ui.button("+ Barrel (Cylinder)").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Cylinder,
                                [0.6, 1.1, 0.6],
                            ));
                        }
                        if ui.button("+ Prop Sphere").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Sphere,
                                [1.0, 1.0, 1.0],
                            ));
                        }
                        if ui.button("+ Ring (Torus)").clicked() {
                            action = Some(ViewportEvent::CreateQuickPrimitive(
                                PrimitiveKind::Torus,
                                [1.2, 0.35, 1.2],
                            ));
                        }
                    });
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        if ui.button("Open .mstrike Archive…").clicked() {
                            action = Some(ViewportEvent::OpenFileDialog);
                        }
                        if ui.button("Import OBJ / glTF / GLB…").clicked() {
                            action = Some(ViewportEvent::ImportFileDialog);
                        }
                    });
                    ui.add_space(10.0);
                    ui.label(
                        egui::RichText::new(
                            "Viewport: Left-Drag Orbit  ·  Right/Shift-Drag Pan  ·  Wheel Zoom  ·  F Frame",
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
