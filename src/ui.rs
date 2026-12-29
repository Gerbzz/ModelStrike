use crate::editor::Document;
use crate::mesh::{create_cube, transform_obj};
use crate::project::{TransformProject, load_project_recoverable, new_project, save_project};
use crate::ui::theme::StudioIcon;
use crate::viewport_math::OrbitCamera;
use crate::{PropReport, inspect_obj, write_new_report};
use eframe::egui;
use std::path::{Path, PathBuf};

mod mesh;
pub mod theme;
pub mod viewport;

pub struct ModelStrikeApp {
    mesh_panel: mesh::MeshPanel,
    mesh_mode: bool,
    theme_applied: bool,
    high_contrast: bool,
    brand_icon: Option<egui::TextureHandle>,
    show_shortcuts: bool,
    obj_source_doc: Option<Document>,
    obj_preview_doc: Option<Document>,
    preview_transform_key: ([f64; 3], f64),
    obj_camera: OrbitCamera,
    pub source: Option<PathBuf>,
    pub report: Option<PropReport>,
    pub cube_edge: f64,
    pub cube_path: String,
    pub transform_path: String,
    pub report_path: String,
    pub project_path: String,
    pub translation: [f64; 3],
    pub scale: f64,
    pub status: Option<String>,
    pub error: Option<String>,
    pub source_warning: Option<String>,
    expected_source_sha256: Option<String>,
    loaded_project: Option<TransformProject>,
    loaded_project_path: Option<PathBuf>,
    saved_controls: ([f64; 3], f64),
    pending_open: Option<PendingOpen>,
}

enum PendingOpen {
    Obj(PathBuf),
    Project(PathBuf),
    Cube,
}

impl Default for ModelStrikeApp {
    fn default() -> Self {
        Self {
            mesh_panel: mesh::MeshPanel::default(),
            mesh_mode: true,
            theme_applied: false,
            high_contrast: false,
            brand_icon: None,
            show_shortcuts: false,
            obj_source_doc: None,
            obj_preview_doc: None,
            preview_transform_key: ([0.0; 3], 1.0),
            obj_camera: OrbitCamera::default(),
            source: None,
            report: None,
            cube_edge: 64.0,
            cube_path: String::new(),
            transform_path: String::new(),
            report_path: String::new(),
            project_path: String::new(),
            translation: [0.0; 3],
            scale: 1.0,
            status: None,
            error: None,
            source_warning: None,
            expected_source_sha256: None,
            loaded_project: None,
            loaded_project_path: None,
            saved_controls: ([0.0; 3], 1.0),
            pending_open: None,
        }
    }
}

fn clean_path_str(path: &Path) -> String {
    path.display().to_string().replace('\\', "/")
}

fn path_picker_section(
    ui: &mut egui::Ui,
    id_salt: &str,
    label: &str,
    path: &mut String,
    dialog_title: &str,
    ext: &str,
    default_name: &str,
) {
    let row_w = ui.available_width().max(180.0);
    ui.horizontal(|ui| {
        ui.label(
            egui::RichText::new(label)
                .size(11.5)
                .color(theme::TEXT_SECONDARY),
        );
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.small_button("Browse…").clicked() {
                if let Some(p) = rfd::FileDialog::new()
                    .add_filter(dialog_title, &[ext])
                    .set_file_name(default_name)
                    .save_file()
                {
                    *path = clean_path_str(&p);
                }
            }
        });
    });
    egui::ScrollArea::horizontal()
        .id_salt(id_salt)
        .max_width(row_w)
        .auto_shrink([false, true])
        .scroll_bar_visibility(egui::scroll_area::ScrollBarVisibility::AlwaysHidden)
        .show(ui, |ui| {
            ui.add(
                egui::TextEdit::singleline(path)
                    .desired_width(row_w)
                    .clip_text(true),
            );
        });
}

impl ModelStrikeApp {
    pub fn open_mesh_document(&mut self, path: &Path) -> Result<(), String> {
        self.mesh_panel.open_document(path)
    }

    pub fn load_showcase(&mut self) -> Result<(), String> {
        self.mesh_mode = true;
        self.mesh_panel.load_showcase()
    }

    pub fn set_mesh_mode(&mut self, mesh_mode: bool) {
        self.mesh_mode = mesh_mode;
    }

    pub fn set_show_shortcuts(&mut self, show: bool) {
        self.show_shortcuts = show;
    }

    pub fn select_mesh_vertex(&mut self, id: u64) -> Result<(), String> {
        self.mesh_panel.select_vertex(id)
    }

    pub fn select_mesh_face(&mut self, id: u64) -> Result<(), String> {
        self.mesh_panel.select_face(id)
    }

    pub fn preview_bounds(&self) -> Option<([f64; 3], [f64; 3])> {
        self.obj_preview_doc.as_ref().and_then(Document::bounds)
    }

    fn has_unsaved_controls(&self) -> bool {
        self.source.is_some() && (self.translation, self.scale) != self.saved_controls
    }

    pub fn sync_obj_preview(&mut self, reframe: bool) {
        let Some(source_doc) = &self.obj_source_doc else {
            self.obj_preview_doc = None;
            return;
        };
        let transformed = source_doc.transformed_preview(self.translation, self.scale);
        if reframe {
            if let Some((min, max)) = transformed.bounds() {
                self.obj_camera.frame_bounds(min, max);
            }
        }
        self.obj_preview_doc = Some(transformed);
        self.preview_transform_key = (self.translation, self.scale);
    }

    fn refresh_obj_preview(&mut self, path: &Path) {
        self.obj_source_doc = Document::import_model(path, 1.0).ok().map(|(doc, _)| doc);
        self.sync_obj_preview(true);
    }

    pub fn open_obj(&mut self, path: &Path) -> Result<(), String> {
        if self.has_unsaved_controls() {
            self.pending_open = Some(PendingOpen::Obj(path.to_path_buf()));
            return Ok(());
        }
        self.open_obj_unchecked(path)
    }

    fn open_obj_unchecked(&mut self, path: &Path) -> Result<(), String> {
        match inspect_obj(path) {
            Ok(report) => {
                self.expected_source_sha256 = Some(report.source_sha256.clone());
                self.loaded_project = None;
                self.loaded_project_path = None;
                self.source = Some(path.to_path_buf());
                self.transform_path = clean_path_str(&path.with_file_name(format!(
                    "{}-transformed.obj",
                    path.file_stem().unwrap_or_default().to_string_lossy()
                )));
                self.report_path = clean_path_str(&path.with_extension("modelstrike.json"));
                self.project_path = clean_path_str(&path.with_extension("modelstrike-project.json"));
                self.report = Some(report);
                self.translation = [0.0; 3];
                self.scale = 1.0;
                self.saved_controls = (self.translation, self.scale);
                self.source_warning = None;
                self.status = Some("OBJ geometry validated and loaded.".into());
                self.error = None;
                self.refresh_obj_preview(path);
                Ok(())
            }
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    pub fn create_primitive(&mut self) -> Result<(), String> {
        if self.has_unsaved_controls() {
            self.pending_open = Some(PendingOpen::Cube);
            return Ok(());
        }
        self.create_primitive_unchecked()
    }

    fn create_primitive_unchecked(&mut self) -> Result<(), String> {
        match create_cube(self.cube_edge, Path::new(&self.cube_path)) {
            Ok(()) => self.open_obj_unchecked(&Path::new(&self.cube_path).to_path_buf()),
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    pub fn open_transform_project(&mut self, path: &Path) -> Result<(), String> {
        if self.has_unsaved_controls() {
            self.pending_open = Some(PendingOpen::Project(path.to_path_buf()));
            return Ok(());
        }
        self.open_transform_project_unchecked(path)
    }

    fn open_transform_project_unchecked(&mut self, path: &Path) -> Result<(), String> {
        match load_project_recoverable(path) {
            Ok((project, source, warning)) => {
                self.translation = project.translation;
                self.scale = project.scale;
                self.saved_controls = (self.translation, self.scale);
                self.report = inspect_obj(&source).ok();
                if self.report.is_some() {
                    self.refresh_obj_preview(&source);
                } else {
                    self.obj_source_doc = None;
                    self.obj_preview_doc = None;
                }
                self.source = Some(source.clone());
                self.expected_source_sha256 = Some(project.source_sha256.clone());
                self.loaded_project = Some(project.clone());
                self.loaded_project_path = Some(path.to_path_buf());
                self.source_warning = warning;
                self.project_path = clean_path_str(path);
                self.transform_path = clean_path_str(&source.with_file_name(format!(
                    "{}-transformed.obj",
                    source.file_stem().unwrap_or_default().to_string_lossy()
                )));
                self.report_path = clean_path_str(&source.with_extension("modelstrike.json"));
                self.status = Some(if self.source_warning.is_some() {
                    "Transform controls recovered; repair source before exporting.".into()
                } else {
                    "Transform project reopened.".into()
                });
                self.error = None;
                Ok(())
            }
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    fn discard_pending_open(&mut self) -> Result<(), String> {
        match self.pending_open.take() {
            Some(PendingOpen::Obj(path)) => self.open_obj_unchecked(&path),
            Some(PendingOpen::Project(path)) => self.open_transform_project_unchecked(&path),
            Some(PendingOpen::Cube) => self.create_primitive_unchecked(),
            None => Ok(()),
        }
    }

    fn check_expected_source(&self) -> Result<(), String> {
        let source = self
            .source
            .as_ref()
            .ok_or_else(|| "create or open an OBJ first".to_string())?;
        let actual = inspect_obj(source)?.source_sha256;
        if self.expected_source_sha256.as_ref() != Some(&actual) {
            return Err(
                "source OBJ changed; saved transform controls are preserved but export is blocked"
                    .into(),
            );
        }
        Ok(())
    }

    pub fn save_transform_project(&mut self) -> Result<(), String> {
        let path = PathBuf::from(&self.project_path);
        let result = (|| {
            let project = if self.loaded_project_path.as_deref() == Some(path.as_path()) {
                let mut project = self
                    .loaded_project
                    .clone()
                    .ok_or("transform project is unavailable")?;
                project.translation = self.translation;
                project.scale = self.scale;
                project
            } else {
                self.check_expected_source()?;
                let source = self.source.as_ref().ok_or("create or open an OBJ first")?;
                new_project(source, &path, self.translation, self.scale)?
            };
            save_project(&project, &path, path.exists())?;
            Ok::<TransformProject, String>(project)
        })();
        match result {
            Ok(project) => {
                self.loaded_project = Some(project);
                self.loaded_project_path = Some(path);
                self.status = Some(format!("Transform project saved: {}", self.project_path));
                self.saved_controls = (self.translation, self.scale);
                self.error = None;
                Ok(())
            }
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    pub fn transform(&mut self) -> Result<(), String> {
        if let Err(error) = self.check_expected_source() {
            self.error = Some(error.clone());
            return Err(error);
        }
        let source = self
            .source
            .as_ref()
            .ok_or_else(|| "create or open an OBJ first".to_string())?;
        match transform_obj(
            source,
            Path::new(&self.transform_path),
            self.translation,
            self.scale,
        ) {
            Ok(()) => {
                self.status = Some(format!("Transformed OBJ saved: {}", self.transform_path));
                self.error = None;
                Ok(())
            }
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    pub fn save_inspection(&mut self) -> Result<(), String> {
        let report = self
            .report
            .as_ref()
            .ok_or_else(|| "create or open an OBJ first".to_string())?;
        match write_new_report(report, Path::new(&self.report_path)) {
            Ok(()) => {
                self.status = Some(format!("Inspection report saved: {}", self.report_path));
                self.error = None;
                Ok(())
            }
            Err(error) => {
                self.error = Some(error.clone());
                Err(error)
            }
        }
    }

    fn show_top_studio_bar(&mut self, ctx: &egui::Context) {
        let icon = self
            .brand_icon
            .get_or_insert_with(|| theme::load_brand_icon_texture(ctx))
            .clone();

        if !ctx.wants_keyboard_input()
            && ctx.input(|i| i.key_pressed(egui::Key::F1) || i.key_pressed(egui::Key::Questionmark))
        {
            self.show_shortcuts = !self.show_shortcuts;
        }

        egui::TopBottomPanel::top("modelstrike_navigation")
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(14.0, 7.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.add(
                        egui::Image::from_texture((icon.id(), egui::vec2(24.0, 24.0)))
                            .rounding(egui::Rounding::same(5.0)),
                    );
                    ui.label(
                        egui::RichText::new("ModelStrike")
                            .strong()
                            .size(15.5)
                            .color(theme::TEXT_PRIMARY),
                    );
                    ui.label(
                        egui::RichText::new(concat!("v", env!("CARGO_PKG_VERSION")))
                            .monospace()
                            .size(11.0)
                            .color(theme::TEXT_MUTED),
                    );
                    ui.add_space(6.0);
                    ui.separator();
                    ui.add_space(4.0);

                    ui.selectable_value(&mut self.mesh_mode, true, "3D Mesh Studio");
                    ui.selectable_value(&mut self.mesh_mode, false, "OBJ Batch Utility");

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if theme::icon_button(
                            ui,
                            StudioIcon::Keyboard,
                            Some("Shortcuts"),
                            true,
                            "View studio keyboard & mouse controls (F1 / ?)",
                        )
                        .clicked()
                        {
                            self.show_shortcuts = !self.show_shortcuts;
                        }

                        if ui
                            .selectable_label(
                                self.high_contrast,
                                egui::RichText::new("HC").monospace().size(11.0),
                            )
                            .on_hover_text("Toggle high-contrast studio borders and text")
                            .clicked()
                        {
                            self.high_contrast = !self.high_contrast;
                            theme::apply_studio_theme(ctx, self.high_contrast);
                        }

                        if self.mesh_mode {
                            if theme::icon_button(
                                ui,
                                StudioIcon::Redo,
                                None,
                                self.mesh_panel.can_redo(),
                                "Redo (Ctrl+Y / Ctrl+Shift+Z)",
                            )
                            .clicked()
                            {
                                self.mesh_panel.trigger_redo();
                            }
                            if theme::icon_button(
                                ui,
                                StudioIcon::Undo,
                                None,
                                self.mesh_panel.can_undo(),
                                "Undo (Ctrl+Z)",
                            )
                            .clicked()
                            {
                                self.mesh_panel.trigger_undo();
                            }
                            ui.separator();
                            let doc_name = self.mesh_panel.active_title();
                            let is_dirty = self.mesh_panel.dirty();
                            let has_doc = self.mesh_panel.has_document();
                            egui::Frame::none()
                                .fill(theme::BG_PANEL)
                                .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE))
                                .rounding(egui::Rounding::same(99.0))
                                .inner_margin(egui::Margin::symmetric(9.0, 3.0))
                                .show(ui, |ui| {
                                    ui.with_layout(
                                        egui::Layout::left_to_right(egui::Align::Center),
                                        |ui| {
                                            let dot_col = if !has_doc {
                                                theme::TEXT_MUTED
                                            } else if is_dirty {
                                                theme::STATUS_WARN
                                            } else {
                                                theme::STATUS_OK
                                            };
                                            theme::status_dot(ui, dot_col);
                                            ui.label(
                                                egui::RichText::new(doc_name)
                                                    .monospace()
                                                    .size(11.5)
                                                    .color(theme::TEXT_PRIMARY),
                                            );
                                            if has_doc {
                                                ui.label(
                                                    egui::RichText::new(if is_dirty {
                                                        "Unsaved"
                                                    } else {
                                                        "Saved"
                                                    })
                                                    .size(11.0)
                                                    .color(if is_dirty {
                                                        theme::STATUS_WARN
                                                    } else {
                                                        theme::STATUS_OK
                                                    }),
                                                );
                                            }
                                        },
                                    );
                                });
                        }
                    });
                });
            });
    }

    fn show_obj_utility(&mut self, ctx: &egui::Context) {
        // Drag-and-drop support in OBJ Batch Utility
        let dropped: Vec<PathBuf> = ctx.input(|i| {
            i.raw
                .dropped_files
                .iter()
                .filter_map(|f| f.path.clone())
                .collect()
        });
        if let Some(first) = dropped.first() {
            let ext = first
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if ext == "obj" {
                let _ = self.open_obj(first);
            } else if ext == "json" {
                let _ = self.open_transform_project(first);
            } else {
                self.error = Some(format!(
                    "Drop an .obj prop source or .json transform project (got {}).",
                    first.display()
                ));
            }
        }

        // Camera hotkeys work in OBJ Batch Utility viewport too!
        let preview_bounds = self.preview_bounds();
        viewport::handle_viewport_camera_hotkeys(ctx, &mut self.obj_camera, preview_bounds);

        // Bottom Telemetry Status Bar (consistent with 3D Mesh Studio; reserved before CentralPanel!)
        egui::TopBottomPanel::bottom("obj_status_bar")
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(14.0, 5.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    let (dot_col, msg) = if let Some(err) = &self.error {
                        (theme::STATUS_ERR, format!("Error: {err}"))
                    } else if let Some(warn) = &self.source_warning {
                        (theme::STATUS_WARN, format!("Warning: {warn}"))
                    } else if let Some(st) = &self.status {
                        (theme::STATUS_OK, st.clone())
                    } else {
                        (
                            theme::TEXT_MUTED,
                            "Open a Wavefront OBJ or generate a reference cube to inspect and transform."
                                .into(),
                        )
                    };
                    theme::status_dot(ui, dot_col);
                    ui.label(
                        egui::RichText::new(msg)
                            .size(12.0)
                            .color(theme::TEXT_SECONDARY),
                    );
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(
                            egui::RichText::new("SHA-256 Bound  ·  Non-Destructive OBJ Transform")
                                .monospace()
                                .size(11.0)
                                .color(theme::TEXT_MUTED),
                        );
                    });
                });
            });

        egui::SidePanel::left("obj_utility_controls")
            .default_width(396.0)
            .width_range(330.0..=480.0)
            .resizable(true)
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_PANEL)
                    .stroke(egui::Stroke::new(1.0_f32, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(11.0, 9.0)),
            )
            .show(ctx, |ui| {
                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .scroll_bar_visibility(
                        egui::scroll_area::ScrollBarVisibility::VisibleWhenNeeded,
                    )
                    .show(ui, |ui| {
                        ui.set_max_width(ui.available_width());
                        ui.spacing_mut().item_spacing.y = 4.5;
                        ui.label(
                            egui::RichText::new("Non-Destructive OBJ Inspector & Transform")
                                .strong()
                                .size(14.5)
                                .color(theme::TEXT_PRIMARY),
                        );
                        ui.label(
                            egui::RichText::new(
                                "Validates OBJ geometry with SHA-256 source binding without altering source bytes.",
                            )
                            .size(11.5)
                            .color(theme::TEXT_SECONDARY),
                        );
                        ui.add_space(6.0);

                        theme::studio_card(ui, "Source OBJ & Reference Cube", |ui| {
                            ui.horizontal_wrapped(|ui| {
                                if theme::action_button(ui, "Open Source OBJ…", true).clicked() {
                                    if let Some(path) = rfd::FileDialog::new()
                                        .add_filter("Wavefront OBJ", &["obj"])
                                        .pick_file()
                                    {
                                        let _ = self.open_obj(&path);
                                    }
                                }
                                if ui.button("Open Transform Project…").clicked() {
                                    if let Some(path) = rfd::FileDialog::new()
                                        .add_filter("Transform project", &["json"])
                                        .pick_file()
                                    {
                                        let _ = self.open_transform_project(&path);
                                    }
                                }
                            });
                            ui.separator();
                            ui.horizontal(|ui| {
                                ui.label(
                                    egui::RichText::new("Ref cube edge")
                                        .size(11.5)
                                        .color(theme::TEXT_SECONDARY),
                                );
                                ui.add(
                                    egui::DragValue::new(&mut self.cube_edge)
                                        .speed(1.0)
                                        .range(0.01..=100_000.0),
                                );
                                if ui.button("Browse…").clicked() {
                                    if let Some(p) = rfd::FileDialog::new()
                                        .add_filter("Wavefront OBJ", &["obj"])
                                        .set_file_name("reference-cube.obj")
                                        .save_file()
                                    {
                                        self.cube_path = clean_path_str(&p);
                                    }
                                }
                                if ui.button("Generate").clicked() {
                                    let _ = self.create_primitive();
                                }
                            });
                            let cube_w = ui.available_width().max(120.0);
                            egui::ScrollArea::horizontal()
                                .id_salt("obj_cube_path_scroll")
                                .max_width(cube_w)
                                .auto_shrink([false, true])
                                .scroll_bar_visibility(
                                    egui::scroll_area::ScrollBarVisibility::AlwaysHidden,
                                )
                                .show(ui, |ui| {
                                    ui.add(
                                        egui::TextEdit::singleline(&mut self.cube_path)
                                            .desired_width(cube_w)
                                            .clip_text(true)
                                            .hint_text("Output path for new reference cube .obj…"),
                                    );
                                });
                        });

                        if let Some(error) = &self.error {
                            ui.add_space(5.0);
                            ui.colored_label(theme::STATUS_ERR, format!("Error: {error}"));
                        }
                        if let Some(warning) = &self.source_warning {
                            ui.add_space(5.0);
                            ui.colored_label(theme::STATUS_WARN, format!("Warning: {warning}"));
                        }

                        if let Some(report) = &self.report {
                            ui.add_space(6.0);
                            theme::studio_card(ui, "Geometry & Fingerprint Audit", |ui| {
                                if let Some(source) = &self.source {
                                    ui.add(
                                        egui::Label::new(
                                            egui::RichText::new(clean_path_str(source))
                                                .monospace()
                                                .size(11.5)
                                                .color(theme::TEXT_SECONDARY),
                                        )
                                        .wrap(),
                                    );
                                }
                                ui.horizontal_wrapped(|ui| {
                                    theme::pill_badge(
                                        ui,
                                        &format!("{} vertices", report.vertices),
                                        theme::TEXT_PRIMARY,
                                        theme::BG_PANEL,
                                    );
                                    theme::pill_badge(
                                        ui,
                                        &format!("{} faces", report.faces),
                                        theme::TEXT_PRIMARY,
                                        theme::BG_PANEL,
                                    );
                                    theme::pill_badge(
                                        ui,
                                        &format!("{} tris", report.triangles_after_fan),
                                        theme::ACCENT_COBALT,
                                        theme::SELECTION_BG,
                                    );
                                });
                                let sha_short =
                                    &report.source_sha256[..16.min(report.source_sha256.len())];
                                ui.label(
                                    egui::RichText::new(format!("SHA-256: {sha_short}…"))
                                        .monospace()
                                        .size(11.0)
                                        .color(theme::TEXT_SECONDARY),
                                )
                                .on_hover_text(&report.source_sha256);
                                ui.add(
                                    egui::Label::new(
                                        egui::RichText::new(format!(
                                            "Bounds: X [{:.2}..{:.2}]  Y [{:.2}..{:.2}]  Z [{:.2}..{:.2}]",
                                            report.bounds_min[0],
                                            report.bounds_max[0],
                                            report.bounds_min[1],
                                            report.bounds_max[1],
                                            report.bounds_min[2],
                                            report.bounds_max[2],
                                        ))
                                        .monospace()
                                        .size(11.0)
                                        .color(theme::TEXT_MUTED),
                                    )
                                    .wrap(),
                                );
                                for warning in &report.warnings {
                                    ui.colored_label(
                                        theme::STATUS_WARN,
                                        format!("Warning: {warning}"),
                                    );
                                }
                            });
                        }

                        if self.source.is_some() {
                            ui.add_space(6.0);
                            let mut run_transform = false;
                            let mut run_save_proj = false;
                            let mut run_save_rep = false;
                            let mut transform_changed = false;
                            let can_save_report = self.report.is_some();
                            let live_preview_bounds = self.preview_bounds();

                            theme::studio_card(ui, "Transform & Non-Clobber Outputs", |ui| {
                                if self.report.is_none() {
                                    ui.colored_label(
                                        theme::STATUS_WARN,
                                        "Saved controls remain editable while source OBJ is unavailable.",
                                    );
                                }
                                ui.horizontal(|ui| {
                                    ui.label(
                                        egui::RichText::new("Translate")
                                            .size(11.5)
                                            .color(theme::TEXT_SECONDARY),
                                    );
                                    for axis in 0..3 {
                                        if ui
                                            .add(
                                                egui::DragValue::new(&mut self.translation[axis])
                                                    .speed(0.25)
                                                    .prefix(["X ", "Y ", "Z "][axis]),
                                            )
                                            .changed()
                                        {
                                            transform_changed = true;
                                        }
                                    }
                                });
                                ui.horizontal(|ui| {
                                    ui.label(
                                        egui::RichText::new("Uniform scale")
                                            .size(11.5)
                                            .color(theme::TEXT_SECONDARY),
                                    );
                                    if ui
                                        .add(
                                            egui::DragValue::new(&mut self.scale)
                                                .speed(0.05)
                                                .range(0.001..=10_000.0)
                                                .suffix("×"),
                                        )
                                        .changed()
                                    {
                                        transform_changed = true;
                                    }
                                });
                                if let Some((pmin, pmax)) = live_preview_bounds {
                                    ui.add(
                                        egui::Label::new(
                                            egui::RichText::new(format!(
                                                "Live preview: X [{:.2}..{:.2}] Y [{:.2}..{:.2}] Z [{:.2}..{:.2}]",
                                                pmin[0], pmax[0], pmin[1], pmax[1], pmin[2], pmax[2]
                                            ))
                                            .monospace()
                                            .size(11.0)
                                            .color(theme::TEXT_MUTED),
                                        )
                                        .wrap(),
                                    );
                                }
                                ui.separator();

                                path_picker_section(
                                    ui,
                                    "obj_transform_path_scroll",
                                    "Transformed OBJ destination",
                                    &mut self.transform_path,
                                    "Wavefront OBJ",
                                    "obj",
                                    "transformed.obj",
                                );
                                if theme::primary_button(
                                    ui,
                                    "Write Transformed OBJ",
                                    self.source_warning.is_none(),
                                )
                                .clicked()
                                {
                                    run_transform = true;
                                }

                                ui.add_space(4.0);
                                path_picker_section(
                                    ui,
                                    "obj_project_path_scroll",
                                    "Transform project (.json)",
                                    &mut self.project_path,
                                    "Transform project",
                                    "json",
                                    "prop.modelstrike-project.json",
                                );
                                if theme::action_button(ui, "Save Transform Project", true)
                                    .clicked()
                                {
                                    run_save_proj = true;
                                }

                                ui.add_space(4.0);
                                path_picker_section(
                                    ui,
                                    "obj_report_path_scroll",
                                    "Inspection report (.json)",
                                    &mut self.report_path,
                                    "Inspection report",
                                    "json",
                                    "prop.modelstrike.json",
                                );
                                let rep_btn = ui.add_enabled(
                                    can_save_report,
                                    egui::Button::new("Save Inspection Report"),
                                );
                                if rep_btn
                                    .on_disabled_hover_text(
                                        "Unavailable until the source OBJ passes geometry inspection.",
                                    )
                                    .clicked()
                                {
                                    run_save_rep = true;
                                }
                            });

                            if transform_changed
                                || self.preview_transform_key != (self.translation, self.scale)
                            {
                                self.sync_obj_preview(false);
                            }
                            if run_transform {
                                let _ = self.transform();
                            }
                            if run_save_proj {
                                let _ = self.save_transform_project();
                            }
                            if run_save_rep {
                                let _ = self.save_inspection();
                            }
                        }
                    });
            });

        egui::CentralPanel::default()
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_CHROME)
                    .inner_margin(egui::Margin::same(6.0)),
            )
            .show(ctx, |ui| {
                if let Some(ev) = viewport::show_studio_viewport(
                    ui,
                    &mut self.obj_camera,
                    self.obj_preview_doc.as_ref(),
                    viewport::ViewportMode::ReadOnlyObjPreview,
                    None,
                    None,
                ) {
                    match ev {
                        viewport::ViewportEvent::OpenObjDialog => {
                            if let Some(path) = rfd::FileDialog::new()
                                .add_filter("Wavefront OBJ", &["obj"])
                                .pick_file()
                            {
                                let _ = self.open_obj(&path);
                            }
                        }
                        viewport::ViewportEvent::OpenTransformProjectDialog => {
                            if let Some(path) = rfd::FileDialog::new()
                                .add_filter("Transform project", &["json"])
                                .pick_file()
                            {
                                let _ = self.open_transform_project(&path);
                            }
                        }
                        _ => {}
                    }
                }
            });

        if self.pending_open.is_some() {
            let clicked_scrim = theme::modal_backdrop(ctx, "unsaved_transform_scrim");
            let esc_pressed = ctx.input(|i| i.key_pressed(egui::Key::Escape));
            let mut discard = false;
            let mut cancel = clicked_scrim || esc_pressed;
            egui::Window::new("Unsaved transform controls")
                .collapsible(false)
                .resizable(false)
                .order(egui::Order::Foreground)
                .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
                .show(ctx, |ui| {
                    ui.label(
                        "Save the current transform project or discard control changes before opening another file.",
                    );
                    ui.add_space(10.0);
                    ui.horizontal(|ui| {
                        discard = theme::primary_button(ui, "Discard & continue", true).clicked();
                        cancel |= ui.button("Cancel").clicked();
                    });
                });
            if cancel {
                self.pending_open = None;
            }
            if discard {
                if let Err(error) = self.discard_pending_open() {
                    self.error = Some(error);
                }
            }
        }
    }

    fn show_shortcuts_window(&mut self, ctx: &egui::Context) {
        if !self.show_shortcuts {
            return;
        }
        let clicked_scrim = theme::modal_backdrop(ctx, "shortcuts_modal_scrim");
        let esc_pressed = ctx.input(|i| i.key_pressed(egui::Key::Escape));
        if clicked_scrim || esc_pressed {
            self.show_shortcuts = false;
            return;
        }
        let mut open = self.show_shortcuts;
        egui::Window::new("ModelStrike Studio Shortcuts")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .order(egui::Order::Foreground)
            .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
            .show(ctx, |ui| {
                egui::Grid::new("shortcuts_grid")
                    .striped(true)
                    .spacing([18.0, 6.0])
                    .show(ui, |ui| {
                        for (key, desc) in [
                            ("Left-Drag / Arrows", "Orbit 3D studio camera (both tabs)"),
                            ("Right / Shift-Drag / Shift+Arrows", "Pan camera target"),
                            ("Scroll Wheel / + / -", "Zoom camera in / out"),
                            ("F", "Frame active prop bounds"),
                            ("V / T", "Switch Vertex / Triangle Face mode"),
                            ("Z", "Cycle shading (Lit+Wire / Lit / Clay / Wire)"),
                            ("G", "Toggle 3D ground grid"),
                            ("1 / 3 / 7 / 0", "Front / Right / Top / Studio 3/4 views"),
                            ("5", "Toggle Perspective / Orthographic"),
                            (
                                "Ctrl+N / O / I",
                                "New cube / Open .mstrike / Import OBJ·GLB",
                            ),
                            ("Ctrl+S", "Save active .mstrike archive"),
                            (
                                "Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z",
                                "Undo / Redo (100-step history)",
                            ),
                            ("F1 / ?", "Toggle Shortcuts reference"),
                            ("Esc", "Dismiss active modal dialog"),
                        ] {
                            ui.monospace(egui::RichText::new(key).color(theme::ACCENT_TEXT));
                            ui.label(desc);
                            ui.end_row();
                        }
                    });
            });
        self.show_shortcuts = open;
    }
    pub fn render_ui(&mut self, ctx: &egui::Context) {
        if !self.theme_applied {
            theme::apply_studio_theme(ctx, self.high_contrast);
            self.theme_applied = true;
        }
        self.show_top_studio_bar(ctx);
        self.show_shortcuts_window(ctx);

        if self.mesh_mode {
            self.mesh_panel.show(ctx);
        } else {
            self.show_obj_utility(ctx);
        }
    }

    pub fn is_shortcuts_open(&self) -> bool {
        self.show_shortcuts
    }
}

impl eframe::App for ModelStrikeApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.render_ui(ctx);
    }
}

#[cfg(test)]
mod tests {
    use super::ModelStrikeApp;
    use crate::inspect_obj;
    use std::path::Path;

    #[test]
    fn view_model_creates_transforms_and_reopens_obj() {
        let dir = tempfile::TempDir::new().unwrap();
        let mut app = ModelStrikeApp::default();
        app.cube_path = dir.path().join("cube.obj").display().to_string();
        app.cube_edge = 2.0;
        app.create_primitive().unwrap();
        assert_eq!(app.report.as_ref().unwrap().faces, 12);
        app.translation = [10.0, 0.0, 0.0];
        app.scale = 1.25;
        app.sync_obj_preview(false);
        let (pmin, pmax) = app.preview_bounds().unwrap();
        assert!((pmin[0] - 8.75).abs() < 1e-6);
        assert!((pmax[0] - 11.25).abs() < 1e-6);
        app.save_transform_project().unwrap();
        let project_path = app.project_path.clone();
        app.translation = [0.0; 3];
        app.scale = 1.0;
        app.open_transform_project(Path::new(&project_path))
            .unwrap();
        assert_eq!(app.translation, [0.0; 3]);
        app.discard_pending_open().unwrap();
        assert_eq!(app.translation, [10.0, 0.0, 0.0]);
        assert_eq!(app.scale, 1.25);
        app.transform().unwrap();
        let changed = inspect_obj(Path::new(&app.transform_path)).unwrap();
        assert_eq!(changed.bounds_min[0], 8.75);
        app.open_obj(&Path::new(&app.transform_path).to_path_buf())
            .unwrap();
        assert_eq!(app.report.as_ref().unwrap().bounds_min[0], 8.75);
    }

    #[test]
    fn changed_source_recovers_saved_controls_and_blocks_export() {
        let dir = tempfile::TempDir::new().unwrap();
        let source = dir.path().join("source.obj");
        let replacement = dir.path().join("replacement.obj");
        crate::mesh::create_cube(2.0, &source).unwrap();
        crate::mesh::create_cube(3.0, &replacement).unwrap();
        let mut app = ModelStrikeApp::default();
        app.open_obj(&source).unwrap();
        app.translation = [7.0, 2.0, -1.0];
        app.scale = 1.5;
        app.save_transform_project().unwrap();
        let project_path = app.project_path.clone();
        std::fs::copy(&replacement, &source).unwrap();
        let mut reopened = ModelStrikeApp::default();
        reopened
            .open_transform_project(Path::new(&project_path))
            .unwrap();
        assert_eq!(reopened.translation, [7.0, 2.0, -1.0]);
        assert_eq!(reopened.scale, 1.5);
        assert!(
            reopened
                .source_warning
                .as_ref()
                .unwrap()
                .contains("changed")
        );
        assert!(reopened.transform().unwrap_err().contains("changed"));
        reopened.scale = 2.0;
        reopened.save_transform_project().unwrap();
        let mut saved_again = ModelStrikeApp::default();
        saved_again
            .open_transform_project(Path::new(&project_path))
            .unwrap();
        assert_eq!(saved_again.scale, 2.0);
        assert!(
            saved_again
                .source_warning
                .as_ref()
                .unwrap()
                .contains("changed")
        );
        assert!(saved_again.transform().is_err());
    }
}
