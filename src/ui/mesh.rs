use crate::editor::{Document, EditSession};
use crate::ui::theme;
use crate::ui::viewport::{ElementMode, ViewportEvent, show_studio_viewport};
use crate::viewport_math::{CameraPreset, OrbitCamera, ProjectionMode};
use effectcraft_model::prim::PrimitiveKind;
use eframe::egui;
use std::path::{Path, PathBuf};

const PAGE_SIZE: usize = 24;

struct PbrPreset {
    name: &'static str,
    color: [f32; 4],
    metallic: f32,
    roughness: f32,
}

const PBR_PRESETS: [PbrPreset; 5] = [
    PbrPreset {
        name: "Strike",
        color: [0.976, 0.451, 0.086, 1.0],
        metallic: 0.35,
        roughness: 0.32,
    },
    PbrPreset {
        name: "Titanium",
        color: [0.74, 0.77, 0.82, 1.0],
        metallic: 0.88,
        roughness: 0.24,
    },
    PbrPreset {
        name: "Polymer",
        color: [0.20, 0.23, 0.28, 1.0],
        metallic: 0.06,
        roughness: 0.68,
    },
    PbrPreset {
        name: "Concrete",
        color: [0.56, 0.57, 0.55, 1.0],
        metallic: 0.02,
        roughness: 0.88,
    },
    PbrPreset {
        name: "Brass",
        color: [0.86, 0.66, 0.28, 1.0],
        metallic: 0.90,
        roughness: 0.28,
    },
];

enum PendingAction {
    New(PrimitiveKind, [f64; 3]),
    Open(PathBuf),
    Import(PathBuf, f64),
}

pub(super) struct MeshPanel {
    session: Option<EditSession>,
    saved: Option<Document>,
    path: Option<PathBuf>,
    archive_hash: Option<String>,
    selected_object: Option<u64>,
    selected_vertex: Option<u64>,
    selected_face: Option<u64>,
    selection_mode: ElementMode,
    camera: OrbitCamera,
    outliner_query: String,
    outliner_page: usize,
    edit_position: [f64; 3],
    inset_fraction: f64,
    raise_metres: f64,
    translate_delta: [f64; 3],
    uniform_scale: f64,
    import_unit_scale: f64,
    material_color: [f32; 4],
    material_metallic: f32,
    material_roughness: f32,
    kind: PrimitiveKind,
    dimensions: [f64; 3],
    status: String,
    error: Option<String>,
    pending: Option<PendingAction>,
}

impl Default for MeshPanel {
    fn default() -> Self {
        Self {
            session: None,
            saved: None,
            path: None,
            archive_hash: None,
            selected_object: None,
            selected_vertex: None,
            selected_face: None,
            selection_mode: ElementMode::Vertex,
            camera: OrbitCamera::default(),
            outliner_query: String::new(),
            outliner_page: 0,
            edit_position: [0.0; 3],
            inset_fraction: 0.22,
            raise_metres: 0.12,
            translate_delta: [0.0, 0.0, 0.0],
            uniform_scale: 1.0,
            import_unit_scale: 1.0,
            material_color: [0.75, 0.75, 0.75, 1.0],
            material_metallic: 0.0,
            material_roughness: 0.8,
            kind: PrimitiveKind::Cube,
            dimensions: [1.0, 1.0, 1.0],
            status: "Ready — create a primitive or import OBJ / glTF / GLB geometry.".into(),
            error: None,
            pending: None,
        }
    }
}

impl MeshPanel {
    pub(super) fn dirty(&self) -> bool {
        self.session
            .as_ref()
            .is_some_and(|session| Some(session.document()) != self.saved.as_ref())
    }

    pub(super) fn active_title(&self) -> String {
        self.path
            .as_ref()
            .and_then(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| {
                if self.session.is_some() {
                    "untitled.mstrike".into()
                } else {
                    "No active mesh".into()
                }
            })
    }

    pub(super) fn can_undo(&self) -> bool {
        self.session.as_ref().is_some_and(EditSession::can_undo)
    }

    pub(super) fn can_redo(&self) -> bool {
        self.session.as_ref().is_some_and(EditSession::can_redo)
    }

    pub(super) fn trigger_undo(&mut self) {
        if let Err(err) = self.undo() {
            self.error = Some(err);
        }
    }

    pub(super) fn trigger_redo(&mut self) {
        if let Err(err) = self.redo() {
            self.error = Some(err);
        }
    }

    fn install(&mut self, document: Document, path: Option<PathBuf>) -> Result<(), String> {
        let hash = path.as_deref().map(Document::archive_sha256).transpose()?;
        let saved = path.as_ref().map(|_| document.clone());
        let first_obj = document.objects.first().map(|o| o.id);
        if let Some((min, max)) = document.bounds() {
            self.camera.frame_bounds(min, max);
        }
        self.session = Some(EditSession::new(document)?);
        self.saved = saved;
        self.path = path;
        self.archive_hash = hash;
        self.selected_object = first_obj;
        self.selected_vertex = None;
        self.selected_face = None;
        self.outliner_page = 0;
        self.sync_material_color();
        self.error = None;
        Ok(())
    }

    fn new_primitive(&mut self, kind: PrimitiveKind, dimensions: [f64; 3]) -> Result<(), String> {
        let normalized = normalize_primitive_dimensions(kind, dimensions);
        let document = Document::new_primitive(kind, normalized)?;
        self.install(document, None)?;
        self.status = format!(
            "Created {} ({:.2} × {:.2} × {:.2} m)",
            kind.label(),
            normalized[0],
            normalized[1],
            normalized[2]
        );
        Ok(())
    }

    pub(super) fn open_document(&mut self, path: &Path) -> Result<(), String> {
        let document = Document::load(path)?;
        self.install(document, Some(path.to_path_buf()))?;
        self.status = format!("Opened {}", path.display());
        Ok(())
    }

    fn import_model(&mut self, path: &Path, scale: f64) -> Result<(), String> {
        let (document, warnings) = Document::import_model(path, scale)?;
        self.install(document, None)?;
        self.status = if warnings.is_empty() {
            format!("Imported {}", path.display())
        } else {
            format!("Imported {} ({})", path.display(), warnings.join("; "))
        };
        Ok(())
    }

    pub(super) fn select_vertex(&mut self, id: u64) -> Result<(), String> {
        let document = self.session.as_ref().ok_or("no mesh document")?.document();
        let (obj_id, position) = document
            .objects
            .iter()
            .find_map(|object| {
                object
                    .vertices
                    .iter()
                    .find(|v| v.id == id)
                    .map(|v| (object.id, v.position))
            })
            .ok_or("vertex ID not found")?;
        self.selected_object = Some(obj_id);
        self.selected_vertex = Some(id);
        self.selected_face = None;
        self.selection_mode = ElementMode::Vertex;
        self.edit_position = position;
        self.sync_material_color();
        Ok(())
    }

    pub(super) fn select_face(&mut self, id: u64) -> Result<(), String> {
        let document = self.session.as_ref().ok_or("no mesh document")?.document();
        let obj_id = document
            .objects
            .iter()
            .find(|object| object.triangles.iter().any(|triangle| triangle.id == id))
            .map(|o| o.id)
            .ok_or_else(|| "triangle face ID not found".to_string())?;
        self.selected_object = Some(obj_id);
        self.selected_face = Some(id);
        self.selected_vertex = None;
        self.selection_mode = ElementMode::Face;
        self.sync_material_color();
        Ok(())
    }

    fn selected_object_id(&self) -> Option<u64> {
        let document = self.session.as_ref()?.document();
        self.selected_object
            .filter(|id| document.objects.iter().any(|o| o.id == *id))
            .or_else(|| {
                self.selected_vertex.and_then(|id| {
                    document
                        .objects
                        .iter()
                        .find(|o| o.vertices.iter().any(|v| v.id == id))
                        .map(|o| o.id)
                })
            })
            .or_else(|| {
                self.selected_face.and_then(|id| {
                    document
                        .objects
                        .iter()
                        .find(|o| o.triangles.iter().any(|t| t.id == id))
                        .map(|o| o.id)
                })
            })
            .or_else(|| document.objects.first().map(|o| o.id))
    }

    fn sync_material_color(&mut self) {
        self.material_color = [0.75, 0.75, 0.75, 1.0];
        self.material_metallic = 0.0;
        self.material_roughness = 0.8;
        let Some(document) = self.session.as_ref().map(EditSession::document) else {
            return;
        };
        let Some(object_id) = self.selected_object_id() else {
            return;
        };
        let Some(material_id) = document
            .objects
            .iter()
            .find(|o| o.id == object_id)
            .and_then(|o| o.triangles.first())
            .and_then(|t| t.material)
        else {
            return;
        };
        if let Some(material) = document.materials.iter().find(|m| m.id == material_id) {
            self.material_color = material.base_color;
            self.material_metallic = material.metallic;
            self.material_roughness = material.roughness;
        }
    }

    #[allow(dead_code)]
    fn apply_material_color(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .set_object_color(object_id, self.material_color)?;
        self.status = format!("Applied base color to object #{object_id}");
        Ok(())
    }

    fn apply_pbr_material(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .set_object_pbr_material(
                object_id,
                self.material_color,
                self.material_metallic,
                self.material_roughness,
            )?;
        self.status = format!(
            "Updated PBR surface on object #{object_id} (M {:.2}, R {:.2})",
            self.material_metallic, self.material_roughness
        );
        Ok(())
    }

    fn apply_vertex_position(&mut self) -> Result<(), String> {
        let id = self.selected_vertex.ok_or("select a vertex first")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .move_vertex(id, self.edit_position)?;
        self.status = format!(
            "Moved vertex #{id} to ({:.3}, {:.3}, {:.3}) m",
            self.edit_position[0], self.edit_position[1], self.edit_position[2]
        );
        Ok(())
    }

    fn apply_face_edit(&mut self) -> Result<(), String> {
        let id = self.selected_face.ok_or("select a face first")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .inset_raise_triangle(id, self.inset_fraction, self.raise_metres)?;
        self.status = format!(
            "Extruded face #{id} (inset {:.0}%, raise {:.3} m)",
            self.inset_fraction * 100.0,
            self.raise_metres
        );
        Ok(())
    }

    fn apply_snap_floor(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .snap_object_to_floor(object_id)?;
        self.sync_selected();
        self.status = format!("Aligned object #{object_id} base to ground floor (Y = 0 m)");
        Ok(())
    }

    fn apply_center_origin(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .center_object_origin(object_id)?;
        self.sync_selected();
        if let Some((min, max)) = self.session.as_ref().and_then(|s| s.document().bounds()) {
            self.camera.frame_bounds(min, max);
        }
        self.status = format!("Centered object #{object_id} on world origin (0, 0, 0)");
        Ok(())
    }

    fn apply_translate_object(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .translate_object(object_id, self.translate_delta)?;
        self.sync_selected();
        self.status = format!(
            "Translated object #{object_id} by ({:+.3}, {:+.3}, {:+.3}) m",
            self.translate_delta[0], self.translate_delta[1], self.translate_delta[2]
        );
        Ok(())
    }

    fn apply_scale_object(&mut self) -> Result<(), String> {
        let object_id = self.selected_object_id().ok_or("no mesh object")?;
        let s = self.uniform_scale;
        self.session
            .as_mut()
            .ok_or("no mesh document")?
            .scale_object(object_id, [s, s, s])?;
        self.sync_selected();
        self.status = format!("Scaled object #{object_id} uniformly by {s:.3}×");
        Ok(())
    }

    fn sync_selected(&mut self) {
        if let Some(id) = self.selected_vertex {
            if self.select_vertex(id).is_err() {
                self.selected_vertex = None;
            }
        }
        if let Some(id) = self.selected_face {
            if self.select_face(id).is_err() {
                self.selected_face = None;
            }
        }
    }

    fn undo(&mut self) -> Result<(), String> {
        self.session.as_mut().ok_or("no mesh document")?.undo()?;
        self.sync_selected();
        self.sync_material_color();
        self.status = "Undid last mesh operation".into();
        Ok(())
    }

    fn redo(&mut self) -> Result<(), String> {
        self.session.as_mut().ok_or("no mesh document")?.redo()?;
        self.sync_selected();
        self.sync_material_color();
        self.status = "Redid mesh operation".into();
        Ok(())
    }

    fn save(&mut self, path: &Path) -> Result<(), String> {
        let document = self
            .session
            .as_ref()
            .ok_or("create or import a mesh first")?
            .document();
        if self.path.as_deref() == Some(path) {
            document.save_replace(
                path,
                self.archive_hash
                    .as_deref()
                    .ok_or("saved file hash is missing")?,
            )?;
        } else {
            document.save_new(path)?;
        }
        self.archive_hash = Some(Document::archive_sha256(path)?);
        self.saved = Some(document.clone());
        self.path = Some(path.to_path_buf());
        self.status = format!("Saved {}", path.display());
        self.error = None;
        Ok(())
    }

    fn export_glb(&mut self, path: &Path) -> Result<(), String> {
        let report = self
            .session
            .as_ref()
            .ok_or("create or import a mesh first")?
            .document()
            .export_glb_new(path)?;
        self.status = format!(
            "Exported GLB 2.0 to {} ({})",
            path.display(),
            report.join("; ")
        );
        self.error = None;
        Ok(())
    }

    fn export_obj(&mut self, path: &Path) -> Result<(), String> {
        self.session
            .as_ref()
            .ok_or("create or import a mesh first")?
            .document()
            .export_obj_new(path)?;
        self.status = format!("Exported triangulated Wavefront OBJ to {}", path.display());
        self.error = None;
        Ok(())
    }

    fn request(&mut self, action: PendingAction) -> Result<(), String> {
        if self.dirty() {
            self.pending = Some(action);
            self.status =
                "Unsaved mesh edits — save, discard, or cancel before replacing scene.".into();
            Ok(())
        } else {
            self.perform(action)
        }
    }

    fn perform(&mut self, action: PendingAction) -> Result<(), String> {
        match action {
            PendingAction::New(kind, dimensions) => self.new_primitive(kind, dimensions),
            PendingAction::Open(path) => self.open_document(&path),
            PendingAction::Import(path, scale) => self.import_model(&path, scale),
        }
    }

    fn choose_save_path(&self) -> Option<PathBuf> {
        rfd::FileDialog::new()
            .add_filter("ModelStrike editable mesh", &["mstrike"])
            .set_file_name("untitled.mstrike")
            .save_file()
    }

    fn open_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("Editable mesh", &["mstrike"])
            .pick_file()
        {
            self.error = self.request(PendingAction::Open(path)).err();
        }
    }

    fn import_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("3D model", &["obj", "gltf", "glb"])
            .pick_file()
        {
            let scale = self.import_unit_scale;
            self.error = self.request(PendingAction::Import(path, scale)).err();
        }
    }

    fn save_current(&mut self) -> Result<(), String> {
        let path = match &self.path {
            Some(path) => path.clone(),
            None => self.choose_save_path().ok_or("save canceled")?,
        };
        self.save(&path)
    }

    pub(super) fn show(&mut self, ctx: &egui::Context) {
        self.handle_keyboard_shortcuts(ctx);

        // 1. Top Command Ribbon
        egui::TopBottomPanel::top("mesh_command_ribbon")
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(14.0, 7.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal_wrapped(|ui| {
                    ui.menu_button(
                        egui::RichText::new("+ Add Primitive")
                            .strong()
                            .color(theme::ACCENT_HOVER),
                        |ui| {
                            ui.set_min_width(240.0);
                            ui.label(
                                egui::RichText::new("Parametric Primitive (metres)")
                                    .strong()
                                    .color(theme::TEXT_PRIMARY),
                            );
                            ui.add_space(4.0);
                            ui.horizontal_wrapped(|ui| {
                                for kind in PrimitiveKind::ALL {
                                    if ui
                                        .selectable_label(self.kind == kind, kind.label())
                                        .clicked()
                                    {
                                        self.kind = kind;
                                        self.dimensions =
                                            normalize_primitive_dimensions(kind, self.dimensions);
                                    }
                                }
                            });
                            ui.separator();
                            let labels = match self.kind {
                                PrimitiveKind::Sphere => {
                                    ["Diameter m", "Height (locked)", "Depth (locked)"]
                                }
                                PrimitiveKind::Torus => ["Outer Ø m", "Tube Ø m", "Depth (locked)"],
                                PrimitiveKind::Cylinder | PrimitiveKind::Cone => {
                                    ["Diameter m", "Height m", "Depth (locked)"]
                                }
                                PrimitiveKind::Plane => ["Width m", "Height m", "Depth (0 m)"],
                                PrimitiveKind::Cube => ["Width m", "Height m", "Depth m"],
                            };
                            for axis in 0..3 {
                                let editable = match self.kind {
                                    PrimitiveKind::Cube => true,
                                    PrimitiveKind::Plane
                                    | PrimitiveKind::Cylinder
                                    | PrimitiveKind::Cone
                                    | PrimitiveKind::Torus => axis < 2,
                                    PrimitiveKind::Sphere => axis == 0,
                                };
                                ui.horizontal(|ui| {
                                    ui.label(labels[axis]);
                                    if ui
                                        .add_enabled(
                                            editable,
                                            egui::DragValue::new(&mut self.dimensions[axis])
                                                .speed(0.05)
                                                .range(0.01..=1000.0),
                                        )
                                        .changed()
                                    {
                                        self.dimensions = normalize_primitive_dimensions(
                                            self.kind,
                                            self.dimensions,
                                        );
                                    }
                                });
                            }
                            ui.add_space(4.0);
                            if theme::primary_button(ui, "Create Mesh Document", true).clicked() {
                                let res =
                                    self.request(PendingAction::New(self.kind, self.dimensions));
                                self.error = res.err();
                                ui.close_menu();
                            }
                        },
                    );

                    if ui.button("Open .mstrike").clicked() {
                        self.open_dialog();
                    }
                    if ui.button("Import OBJ / GLB").clicked() {
                        self.import_dialog();
                    }
                    ui.menu_button("Import Scale", |ui| {
                        ui.label("OBJ metres per unit");
                        ui.add(
                            egui::DragValue::new(&mut self.import_unit_scale)
                                .speed(0.01)
                                .range(0.0001..=1000.0)
                                .suffix(" m"),
                        );
                        ui.horizontal(|ui| {
                            if ui.small_button("1.0 (m)").clicked() {
                                self.import_unit_scale = 1.0;
                            }
                            if ui.small_button("0.0254 (in / hu)").clicked() {
                                self.import_unit_scale = 0.0254;
                            }
                            if ui.small_button("0.01 (cm)").clicked() {
                                self.import_unit_scale = 0.01;
                            }
                        });
                    });

                    ui.separator();
                    let has_doc = self.session.is_some();
                    if ui
                        .add_enabled(has_doc, egui::Button::new("Save  Ctrl+S"))
                        .clicked()
                    {
                        self.error = self.save_current().err();
                    }
                    if ui
                        .add_enabled(has_doc, egui::Button::new("Save As…"))
                        .clicked()
                    {
                        if let Some(path) = self.choose_save_path() {
                            self.error = self.save(&path).err();
                        }
                    }

                    ui.separator();
                    if theme::primary_button(ui, "Export GLB 2.0", has_doc).clicked() {
                        if let Some(path) = rfd::FileDialog::new()
                            .add_filter("glTF 2.0 binary", &["glb"])
                            .set_file_name("prop.glb")
                            .save_file()
                        {
                            self.error = self.export_glb(&path).err();
                        }
                    }
                    if ui
                        .add_enabled(has_doc, egui::Button::new("Export OBJ"))
                        .clicked()
                    {
                        if let Some(path) = rfd::FileDialog::new()
                            .add_filter("Wavefront OBJ", &["obj"])
                            .set_file_name("prop.obj")
                            .save_file()
                        {
                            self.error = self.export_obj(&path).err();
                        }
                    }
                });
            });

        // 2. Bottom Telemetry Status Bar (reserved BEFORE CentralPanel so viewport never overlaps!)
        egui::TopBottomPanel::bottom("mesh_status")
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(14.0, 5.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if let Some(err) = self.error.clone() {
                        theme::pill_badge(
                            ui,
                            "ERROR",
                            theme::STATUS_ERR,
                            theme::STATUS_ERR.gamma_multiply(0.16),
                        );
                        ui.colored_label(theme::STATUS_ERR, &err);
                        if ui.small_button("Dismiss").clicked() {
                            self.error = None;
                        }
                    } else {
                        let dot_color = if self.dirty() {
                            theme::STATUS_WARN
                        } else {
                            theme::STATUS_OK
                        };
                        ui.colored_label(dot_color, "●");
                        ui.label(
                            egui::RichText::new(&self.status)
                                .size(12.0)
                                .color(theme::TEXT_SECONDARY),
                        );
                    }

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(
                            egui::RichText::new(
                                "+Y Up  ·  Metres (1 m = 39.37 hu)  ·  glTF 2.0 PBR",
                            )
                            .monospace()
                            .size(11.0)
                            .color(theme::TEXT_MUTED),
                        );
                    });
                });
            });

        // 3. Resizable Left Scene Outliner
        egui::SidePanel::left("mesh_hierarchy")
            .default_width(250.0)
            .width_range(195.0..=420.0)
            .resizable(true)
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_PANEL)
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::same(10.0)),
            )
            .show(ctx, |ui| {
                self.show_outliner(ui);
            });

        // 4. Resizable Right Studio Inspector
        egui::SidePanel::right("mesh_inspector")
            .default_width(305.0)
            .width_range(245.0..=460.0)
            .resizable(true)
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_PANEL)
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::same(10.0)),
            )
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    self.show_inspector(ui);
                });
            });

        // 5. Center 3D Studio Viewport
        egui::CentralPanel::default()
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .inner_margin(egui::Margin::same(6.0)),
            )
            .show(ctx, |ui| {
                let doc_ref = self.session.as_ref().map(EditSession::document);
                let vp_event = show_studio_viewport(
                    ui,
                    &mut self.camera,
                    doc_ref,
                    self.selection_mode,
                    self.selected_vertex,
                    self.selected_face,
                );
                if let Some(ev) = vp_event {
                    match ev {
                        ViewportEvent::PickVertex(id) => {
                            self.error = self.select_vertex(id).err();
                        }
                        ViewportEvent::PickFace(id) => {
                            self.error = self.select_face(id).err();
                        }
                        ViewportEvent::CreateQuickPrimitive(kind, dims) => {
                            self.kind = kind;
                            self.dimensions = dims;
                            self.error = self.request(PendingAction::New(kind, dims)).err();
                        }
                        ViewportEvent::OpenFileDialog => self.open_dialog(),
                        ViewportEvent::ImportFileDialog => self.import_dialog(),
                    }
                }
            });

        // 6. Unsaved Changes Confirmation Modal
        self.show_unsaved_modal(ctx);
    }

    fn show_outliner(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.label(
                egui::RichText::new("Scene Outliner")
                    .strong()
                    .size(14.0)
                    .color(theme::TEXT_PRIMARY),
            );
            if let Some(session) = &self.session {
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    theme::pill_badge(
                        ui,
                        &format!("{} tris", session.document().triangle_count()),
                        theme::TEXT_SECONDARY,
                        theme::BG_ELEVATED,
                    );
                });
            }
        });
        ui.add_space(6.0);

        let Some(session) = &self.session else {
            theme::studio_card(ui, "Empty Scene", |ui| {
                ui.label(
                    egui::RichText::new(
                        "No mesh document is loaded. Use + Add Primitive or click a template in the viewport.",
                    )
                    .size(12.0)
                    .color(theme::TEXT_SECONDARY),
                );
            });
            return;
        };

        let document = session.document();
        let active_obj_id = self.selected_object_id();
        let mut clicked_obj = None;

        theme::studio_card(ui, "Objects", |ui| {
            for obj in &document.objects {
                let is_active = active_obj_id == Some(obj.id);
                let swatch = obj
                    .triangles
                    .first()
                    .and_then(|t| t.material)
                    .and_then(|id| document.materials.iter().find(|m| m.id == id))
                    .map(|m| {
                        egui::Color32::from_rgb(
                            (m.base_color[0] * 255.0) as u8,
                            (m.base_color[1] * 255.0) as u8,
                            (m.base_color[2] * 255.0) as u8,
                        )
                    })
                    .unwrap_or(egui::Color32::from_rgb(180, 188, 202));

                ui.horizontal(|ui| {
                    let (sw_rect, _) =
                        ui.allocate_exact_size(egui::vec2(10.0, 10.0), egui::Sense::hover());
                    ui.painter()
                        .rect_filled(sw_rect, egui::Rounding::same(2.5), swatch);
                    let label = format!(
                        "{}  ({}v · {}t)",
                        obj.name,
                        obj.vertices.len(),
                        obj.triangles.len()
                    );
                    if ui.selectable_label(is_active, label).clicked() {
                        clicked_obj = Some(obj.id);
                    }
                });
            }
        });

        if let Some(obj_id) = clicked_obj {
            self.selected_object = Some(obj_id);
            self.outliner_page = 0;
            self.sync_material_color();
        }

        ui.add_space(6.0);
        ui.horizontal(|ui| {
            if ui
                .selectable_value(
                    &mut self.selection_mode,
                    ElementMode::Vertex,
                    "Vertices (V)",
                )
                .clicked()
            {
                self.outliner_page = 0;
            }
            if ui
                .selectable_value(&mut self.selection_mode, ElementMode::Face, "Faces (T)")
                .clicked()
            {
                self.outliner_page = 0;
            }
        });

        ui.add_space(4.0);
        let filter_resp = ui.add(
            egui::TextEdit::singleline(&mut self.outliner_query)
                .hint_text("Filter by ID or coord…"),
        );
        if filter_resp.changed() {
            self.outliner_page = 0;
        }

        let Some(session) = &self.session else {
            return;
        };
        let document = session.document();
        let active_obj_id = self.selected_object_id();
        let query = self.outliner_query.trim().to_ascii_lowercase();
        let target_obj = active_obj_id
            .and_then(|id| document.objects.iter().find(|o| o.id == id))
            .or_else(|| document.objects.first());

        let mut picked_vertex = None;
        let mut picked_face = None;

        if let Some(object) = target_obj {
            ui.add_space(4.0);
            match self.selection_mode {
                ElementMode::Vertex => {
                    let filtered: Vec<_> = object
                        .vertices
                        .iter()
                        .filter(|v| {
                            query.is_empty()
                                || v.id.to_string().contains(&query)
                                || format!(
                                    "{:.2} {:.2} {:.2}",
                                    v.position[0], v.position[1], v.position[2]
                                )
                                .contains(&query)
                        })
                        .collect();
                    let total_pages = filtered.len().div_ceil(PAGE_SIZE).max(1);
                    self.outliner_page = self.outliner_page.min(total_pages - 1);
                    let slice = &filtered[(self.outliner_page * PAGE_SIZE)
                        ..((self.outliner_page + 1) * PAGE_SIZE).min(filtered.len())];

                    ui.horizontal(|ui| {
                        ui.small(format!("{} vertices", filtered.len()));
                        if total_pages > 1 {
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if ui
                                        .add_enabled(
                                            self.outliner_page + 1 < total_pages,
                                            egui::Button::new("▶").small(),
                                        )
                                        .clicked()
                                    {
                                        self.outliner_page += 1;
                                    }
                                    ui.small(format!("{}/{}", self.outliner_page + 1, total_pages));
                                    if ui
                                        .add_enabled(
                                            self.outliner_page > 0,
                                            egui::Button::new("◀").small(),
                                        )
                                        .clicked()
                                    {
                                        self.outliner_page -= 1;
                                    }
                                },
                            );
                        }
                    });

                    egui::ScrollArea::vertical().show(ui, |ui| {
                        for v in slice {
                            let active = self.selected_vertex == Some(v.id);
                            let row = format!(
                                "V{:<4} {:+6.2}, {:+6.2}, {:+6.2}",
                                v.id, v.position[0], v.position[1], v.position[2]
                            );
                            if ui
                                .selectable_label(
                                    active,
                                    egui::RichText::new(row).monospace().size(11.5),
                                )
                                .clicked()
                            {
                                picked_vertex = Some(v.id);
                            }
                        }
                    });
                }
                ElementMode::Face => {
                    let filtered: Vec<_> = object
                        .triangles
                        .iter()
                        .filter(|f| {
                            query.is_empty()
                                || f.id.to_string().contains(&query)
                                || format!("{} {} {}", f.vertices[0], f.vertices[1], f.vertices[2])
                                    .contains(&query)
                        })
                        .collect();
                    let total_pages = filtered.len().div_ceil(PAGE_SIZE).max(1);
                    self.outliner_page = self.outliner_page.min(total_pages - 1);
                    let slice = &filtered[(self.outliner_page * PAGE_SIZE)
                        ..((self.outliner_page + 1) * PAGE_SIZE).min(filtered.len())];

                    ui.horizontal(|ui| {
                        ui.small(format!("{} triangle faces", filtered.len()));
                        if total_pages > 1 {
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if ui
                                        .add_enabled(
                                            self.outliner_page + 1 < total_pages,
                                            egui::Button::new("▶").small(),
                                        )
                                        .clicked()
                                    {
                                        self.outliner_page += 1;
                                    }
                                    ui.small(format!("{}/{}", self.outliner_page + 1, total_pages));
                                    if ui
                                        .add_enabled(
                                            self.outliner_page > 0,
                                            egui::Button::new("◀").small(),
                                        )
                                        .clicked()
                                    {
                                        self.outliner_page -= 1;
                                    }
                                },
                            );
                        }
                    });

                    egui::ScrollArea::vertical().show(ui, |ui| {
                        for f in slice {
                            let active = self.selected_face == Some(f.id);
                            let row = format!(
                                "F{:<4} [v{}, v{}, v{}]",
                                f.id, f.vertices[0], f.vertices[1], f.vertices[2]
                            );
                            if ui
                                .selectable_label(
                                    active,
                                    egui::RichText::new(row).monospace().size(11.5),
                                )
                                .clicked()
                            {
                                picked_face = Some(f.id);
                            }
                        }
                    });
                }
            }
        }

        if let Some(id) = picked_vertex {
            self.error = self.select_vertex(id).err();
        }
        if let Some(id) = picked_face {
            self.error = self.select_face(id).err();
        }
    }

    fn show_inspector(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.label(
                egui::RichText::new("Studio Inspector")
                    .strong()
                    .size(14.0)
                    .color(theme::TEXT_PRIMARY),
            );
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if self.dirty() {
                    theme::pill_badge(
                        ui,
                        "Unsaved",
                        theme::STATUS_WARN,
                        theme::STATUS_WARN.gamma_multiply(0.16),
                    );
                } else if self.session.is_some() {
                    theme::pill_badge(
                        ui,
                        "Saved",
                        theme::STATUS_OK,
                        theme::STATUS_OK.gamma_multiply(0.16),
                    );
                }
            });
        });
        ui.add_space(6.0);

        if self.session.is_none() {
            theme::studio_card(ui, "Quick Primitive Setup", |ui| {
                ui.horizontal_wrapped(|ui| {
                    for kind in PrimitiveKind::ALL {
                        if ui
                            .selectable_label(self.kind == kind, kind.label())
                            .clicked()
                        {
                            self.kind = kind;
                            self.dimensions = normalize_primitive_dimensions(kind, self.dimensions);
                        }
                    }
                });
                ui.add_space(4.0);
                for axis in 0..3 {
                    if theme::axis_input(ui, axis, &mut self.dimensions[axis], 0.05, " m") {
                        self.dimensions =
                            normalize_primitive_dimensions(self.kind, self.dimensions);
                    }
                }
                ui.add_space(6.0);
                if theme::primary_button(ui, "Create Editable Mesh", true).clicked() {
                    self.error = self
                        .request(PendingAction::New(self.kind, self.dimensions))
                        .err();
                }
            });
            return;
        }

        // Card 1: Active Element Sculpting
        theme::studio_card(ui, "Topology & Element Sculpt", |ui| {
            if self.selection_mode == ElementMode::Vertex {
                if let Some(id) = self.selected_vertex {
                    ui.label(
                        egui::RichText::new(format!("Selected Vertex #{id}"))
                            .strong()
                            .color(theme::ACCENT_HOVER),
                    );
                    for axis in 0..3 {
                        theme::axis_input(ui, axis, &mut self.edit_position[axis], 0.01, " m");
                    }
                    ui.add_space(4.0);
                    if theme::primary_button(ui, "Apply Vertex Position", true).clicked() {
                        self.error = self.apply_vertex_position().err();
                    }
                } else {
                    ui.small("Click any vertex in the 3D viewport or Scene Outliner to edit its exact metre coordinates.");
                }
            } else if let Some(id) = self.selected_face {
                ui.label(
                    egui::RichText::new(format!("Selected Triangle Face #{id}"))
                        .strong()
                        .color(theme::ACCENT_HOVER),
                );
                ui.small("Insets triangle edges and extrudes cap along outward normal (+N).");
                ui.horizontal(|ui| {
                    ui.label("Inset ratio");
                    ui.add(
                        egui::Slider::new(&mut self.inset_fraction, 0.02..=0.45).max_decimals(2),
                    );
                });
                ui.horizontal(|ui| {
                    ui.label("Extrude");
                    ui.add(
                        egui::DragValue::new(&mut self.raise_metres)
                            .speed(0.01)
                            .range(0.001..=1000.0)
                            .suffix(" m"),
                    );
                });
                ui.add_space(4.0);
                if theme::primary_button(ui, "Inset & Extrude Face", true).clicked() {
                    self.error = self.apply_face_edit().err();
                }
            } else {
                ui.small("Click any face in the 3D viewport (T mode) to preview its +N normal and inset/extrude.");
            }
        });

        ui.add_space(8.0);

        // Card 2: Object Transform & Prop Grounding
        let mut do_floor = false;
        let mut do_center = false;
        let mut do_translate = false;
        let mut do_scale = false;
        theme::studio_card(ui, "Prop Alignment & Transform", |ui| {
            ui.horizontal(|ui| {
                if ui
                    .button("Snap Floor (Y=0)")
                    .on_hover_text("Rest object bottom cleanly on the Y = 0 ground grid")
                    .clicked()
                {
                    do_floor = true;
                }
                if ui
                    .button("Center Origin")
                    .on_hover_text("Center object bounding box on world (0, 0, 0)")
                    .clicked()
                {
                    do_center = true;
                }
            });
            ui.separator();
            ui.small("Offset object (metres)");
            ui.horizontal(|ui| {
                for axis in 0..3 {
                    ui.add(
                        egui::DragValue::new(&mut self.translate_delta[axis])
                            .speed(0.02)
                            .prefix(["X ", "Y ", "Z "][axis]),
                    );
                }
                if ui.small_button("Move").clicked() {
                    do_translate = true;
                }
            });
            ui.horizontal(|ui| {
                ui.label("Uniform scale");
                ui.add(
                    egui::DragValue::new(&mut self.uniform_scale)
                        .speed(0.02)
                        .range(0.01..=100.0)
                        .suffix("×"),
                );
                if ui.small_button("Scale").clicked() {
                    do_scale = true;
                }
            });
        });
        if do_floor {
            self.error = self.apply_snap_floor().err();
        }
        if do_center {
            self.error = self.apply_center_origin().err();
        }
        if do_translate {
            self.error = self.apply_translate_object().err();
        }
        if do_scale {
            self.error = self.apply_scale_object().err();
        }

        ui.add_space(8.0);

        // Card 3: PBR Metallic-Roughness Material
        let mut apply_pbr = false;
        theme::studio_card(ui, "PBR Surface Material", |ui| {
            ui.small("Presets");
            ui.horizontal_wrapped(|ui| {
                for preset in PBR_PRESETS {
                    let sw = egui::Color32::from_rgb(
                        (preset.color[0] * 255.0) as u8,
                        (preset.color[1] * 255.0) as u8,
                        (preset.color[2] * 255.0) as u8,
                    );
                    if ui
                        .add(
                            egui::Button::new(
                                egui::RichText::new(preset.name)
                                    .size(11.0)
                                    .color(theme::TEXT_PRIMARY),
                            )
                            .stroke(egui::Stroke::new(1.2, sw)),
                        )
                        .clicked()
                    {
                        self.material_color = preset.color;
                        self.material_metallic = preset.metallic;
                        self.material_roughness = preset.roughness;
                        apply_pbr = true;
                    }
                }
            });
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.label("Base RGBA");
                ui.color_edit_button_rgba_unmultiplied(&mut self.material_color);
                ui.monospace(format!(
                    "#{:02X}{:02X}{:02X}",
                    (self.material_color[0].clamp(0.0, 1.0) * 255.0) as u8,
                    (self.material_color[1].clamp(0.0, 1.0) * 255.0) as u8,
                    (self.material_color[2].clamp(0.0, 1.0) * 255.0) as u8,
                ));
            });
            ui.horizontal(|ui| {
                ui.label("Metallic ");
                ui.add(egui::Slider::new(&mut self.material_metallic, 0.0..=1.0).max_decimals(2));
            });
            ui.horizontal(|ui| {
                ui.label("Roughness");
                ui.add(egui::Slider::new(&mut self.material_roughness, 0.04..=1.0).max_decimals(2));
            });
            ui.add_space(4.0);
            if theme::primary_button(ui, "Apply PBR Material", true).clicked() {
                apply_pbr = true;
            }
        });
        if apply_pbr {
            self.error = self.apply_pbr_material().err();
        }

        ui.add_space(8.0);

        // Card 4: Dimensions & Valve Source 2 Prop Diagnostics
        let bounds = self.session.as_ref().and_then(|s| s.document().bounds());
        let can_undo = self.can_undo();
        let can_redo = self.can_redo();
        let mut do_undo = false;
        let mut do_redo = false;

        theme::studio_card(ui, "Prop Dimensions & History", |ui| {
            if let Some((min, max)) = bounds {
                let span = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
                for axis in 0..3 {
                    let name = ["X", "Y", "Z"][axis];
                    let color = [theme::AXIS_X, theme::AXIS_Y, theme::AXIS_Z][axis];
                    ui.horizontal(|ui| {
                        ui.colored_label(color, egui::RichText::new(name).monospace().strong());
                        ui.monospace(format!(
                            "{:+.3} … {:+.3} m  ({:.1} hu)",
                            min[axis],
                            max[axis],
                            span[axis] * theme::HAMMER_UNITS_PER_METRE
                        ));
                    });
                }
            }
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(can_undo, egui::Button::new("↶ Undo  Ctrl+Z"))
                    .clicked()
                {
                    do_undo = true;
                }
                if ui
                    .add_enabled(can_redo, egui::Button::new("↷ Redo  Ctrl+Y"))
                    .clicked()
                {
                    do_redo = true;
                }
            });
        });

        if do_undo {
            self.trigger_undo();
        }
        if do_redo {
            self.trigger_redo();
        }
    }

    fn handle_keyboard_shortcuts(&mut self, ctx: &egui::Context) {
        if ctx.wants_keyboard_input() {
            return;
        }
        let (cmd_z, cmd_y, cmd_shift_z, cmd_s, cmd_n, cmd_o, cmd_i) = ctx.input(|i| {
            (
                i.modifiers.command && !i.modifiers.shift && i.key_pressed(egui::Key::Z),
                i.modifiers.command && i.key_pressed(egui::Key::Y),
                i.modifiers.command && i.modifiers.shift && i.key_pressed(egui::Key::Z),
                i.modifiers.command && !i.modifiers.shift && i.key_pressed(egui::Key::S),
                i.modifiers.command && i.key_pressed(egui::Key::N),
                i.modifiers.command && i.key_pressed(egui::Key::O),
                i.modifiers.command && i.key_pressed(egui::Key::I),
            )
        });

        if cmd_z {
            self.trigger_undo();
        } else if cmd_y || cmd_shift_z {
            self.trigger_redo();
        } else if cmd_s && self.session.is_some() {
            self.error = self.save_current().err();
        } else if cmd_n {
            self.error = self
                .request(PendingAction::New(PrimitiveKind::Cube, [1.0, 1.0, 1.0]))
                .err();
        } else if cmd_o {
            self.open_dialog();
        } else if cmd_i {
            self.import_dialog();
        }

        ctx.input(|i| {
            if !i.modifiers.command && !i.modifiers.alt {
                if i.key_pressed(egui::Key::V) {
                    self.selection_mode = ElementMode::Vertex;
                }
                if i.key_pressed(egui::Key::T) {
                    self.selection_mode = ElementMode::Face;
                }
                if i.key_pressed(egui::Key::Z) {
                    self.camera.shading = self.camera.shading.next();
                }
                if i.key_pressed(egui::Key::G) {
                    self.camera.show_grid = !self.camera.show_grid;
                }
                if i.key_pressed(egui::Key::F) {
                    if let Some((min, max)) =
                        self.session.as_ref().and_then(|s| s.document().bounds())
                    {
                        self.camera.frame_bounds(min, max);
                    }
                }
                if i.key_pressed(egui::Key::Num1) {
                    self.camera.apply_preset(CameraPreset::Front);
                }
                if i.key_pressed(egui::Key::Num3) {
                    self.camera.apply_preset(CameraPreset::Right);
                }
                if i.key_pressed(egui::Key::Num7) {
                    self.camera.apply_preset(CameraPreset::Top);
                }
                if i.key_pressed(egui::Key::Num0) {
                    self.camera.apply_preset(CameraPreset::StudioThreeQuarter);
                }
                if i.key_pressed(egui::Key::Num5) {
                    self.camera.projection = match self.camera.projection {
                        ProjectionMode::Perspective => ProjectionMode::Orthographic,
                        ProjectionMode::Orthographic => ProjectionMode::Perspective,
                    };
                }
            }
        });
    }

    fn show_unsaved_modal(&mut self, ctx: &egui::Context) {
        if self.pending.is_none() {
            return;
        }
        let mut save = false;
        let mut discard = false;
        let mut cancel = false;
        egui::Window::new("Unsaved mesh edits")
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
            .show(ctx, |ui| {
                ui.label("Save changes to your current .mstrike mesh before replacing the scene?");
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    save = theme::primary_button(ui, "Save and continue", true).clicked();
                    discard = ui.button("Discard edits").clicked();
                    cancel = ui.button("Cancel").clicked();
                });
            });
        if cancel {
            self.pending = None;
        }
        if save {
            match self.save_current() {
                Ok(()) => {
                    if let Some(action) = self.pending.take() {
                        self.error = self.perform(action).err();
                    }
                }
                Err(error) => self.error = Some(error),
            }
        }
        if discard {
            if let Some(action) = self.pending.take() {
                self.error = self.perform(action).err();
            }
        }
    }
}

fn normalize_primitive_dimensions(kind: PrimitiveKind, mut dims: [f64; 3]) -> [f64; 3] {
    dims[0] = dims[0].max(0.01);
    dims[1] = dims[1].max(0.01);
    match kind {
        PrimitiveKind::Plane => {
            dims[2] = 0.0;
        }
        PrimitiveKind::Cylinder | PrimitiveKind::Cone | PrimitiveKind::Torus => {
            dims[2] = dims[0];
        }
        PrimitiveKind::Sphere => {
            dims[1] = dims[0];
            dims[2] = dims[0];
        }
        PrimitiveKind::Cube => {
            dims[2] = dims[2].max(0.01);
        }
    }
    dims
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_preview_reserves_space_for_status_bar() {
        let mut panel = MeshPanel::default();
        panel
            .new_primitive(PrimitiveKind::Cube, [1.0, 0.8, 0.6])
            .unwrap();
        let ctx = egui::Context::default();
        let output = ctx.run(
            egui::RawInput {
                screen_rect: Some(egui::Rect::from_min_size(
                    egui::Pos2::ZERO,
                    egui::vec2(1280.0, 820.0),
                )),
                ..Default::default()
            },
            |ctx| panel.show(ctx),
        );
        let preview_bottom = output
            .shapes
            .iter()
            .find_map(|shape| match &shape.shape {
                egui::Shape::Rect(rect) if rect.fill == theme::BG_VIEWPORT => {
                    Some(rect.rect.bottom())
                }
                _ => None,
            })
            .expect("mesh preview background should be rendered");
        assert!(
            preview_bottom <= 790.0,
            "mesh preview bottom {preview_bottom} overlaps the status bar"
        );
    }

    #[test]
    fn native_panel_applies_and_undoes_object_base_color() {
        let mut panel = MeshPanel::default();
        panel
            .new_primitive(PrimitiveKind::Cube, [1.0, 0.8, 0.6])
            .unwrap();
        panel.material_color = [0.85, 0.28, 0.08, 1.0];
        panel.apply_material_color().unwrap();
        assert_eq!(
            panel.session.as_ref().unwrap().document().materials[0].base_color,
            [0.85, 0.28, 0.08, 1.0]
        );
        panel.undo().unwrap();
        assert!(
            panel
                .session
                .as_ref()
                .unwrap()
                .document()
                .materials
                .is_empty()
        );
    }

    #[test]
    fn native_panel_supports_pbr_floor_snap_and_radial_primitives() {
        let mut panel = MeshPanel::default();
        panel
            .new_primitive(PrimitiveKind::Sphere, [1.2, 1.2, 1.2])
            .unwrap();
        panel.apply_snap_floor().unwrap();
        let (min, _) = panel.session.as_ref().unwrap().document().bounds().unwrap();
        assert!(min[1].abs() < 1e-5);
        panel.material_color = [0.976, 0.451, 0.086, 1.0];
        panel.material_metallic = 0.35;
        panel.material_roughness = 0.32;
        panel.apply_pbr_material().unwrap();
        let mat = &panel.session.as_ref().unwrap().document().materials[0];
        assert_eq!(mat.metallic, 0.35);
        assert_eq!(mat.roughness, 0.32);
    }

    #[test]
    fn native_mesh_panel_creates_edits_undoes_saves_reopens_and_exports() {
        let dir = tempfile::tempdir().unwrap();
        let document = dir.path().join("prop.mstrike");
        let glb = dir.path().join("prop.glb");
        let mut panel = MeshPanel::default();
        panel
            .new_primitive(PrimitiveKind::Cube, [1.0, 0.8, 0.6])
            .unwrap();
        assert!(panel.dirty());
        panel.save(&document).unwrap();
        assert!(!panel.dirty());
        let id = panel.session.as_ref().unwrap().document().objects[0].vertices[0].id;
        panel.select_vertex(id).unwrap();
        panel.edit_position[0] += 0.01;
        panel.apply_vertex_position().unwrap();
        assert!(panel.dirty());
        panel.undo().unwrap();
        assert!(!panel.dirty());
        panel.redo().unwrap();
        assert!(panel.dirty());
        panel.save(&document).unwrap();
        panel.open_document(&document).unwrap();
        assert!(!panel.dirty());
        panel.export_glb(&glb).unwrap();
        assert!(glb.is_file());
    }

    #[test]
    fn native_face_panel_selects_edits_undoes_saves_reopens_and_exports() {
        let dir = tempfile::tempdir().unwrap();
        let native = dir.path().join("face.mstrike");
        let glb = dir.path().join("face.glb");
        let mut panel = MeshPanel::default();
        panel
            .new_primitive(PrimitiveKind::Cube, [1.0, 0.8, 0.6])
            .unwrap();
        panel.save(&native).unwrap();
        let face = panel.session.as_ref().unwrap().document().objects[0].triangles[0].id;
        panel.select_face(face).unwrap();
        assert_eq!(panel.selection_mode, ElementMode::Face);
        panel.inset_fraction = 0.2;
        panel.raise_metres = 0.15;
        panel.apply_face_edit().unwrap();
        assert_eq!(
            panel.session.as_ref().unwrap().document().triangle_count(),
            24
        );
        assert!(panel.dirty());
        panel.undo().unwrap();
        assert_eq!(
            panel.session.as_ref().unwrap().document().triangle_count(),
            12
        );
        assert!(!panel.dirty());
        panel.redo().unwrap();
        panel.save(&native).unwrap();
        panel.open_document(&native).unwrap();
        assert_eq!(
            panel.session.as_ref().unwrap().document().triangle_count(),
            24
        );
        panel.export_glb(&glb).unwrap();
        let bytes = std::fs::read(glb).unwrap();
        gltf::Gltf::from_slice(&bytes).unwrap();
    }
}
