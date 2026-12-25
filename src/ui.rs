use crate::editor::Document;
use crate::mesh::{create_cube, transform_obj};
use crate::project::{TransformProject, load_project_recoverable, new_project, save_project};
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
    brand_icon: Option<egui::TextureHandle>,
    show_shortcuts: bool,
    obj_preview_doc: Option<Document>,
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
            brand_icon: None,
            show_shortcuts: false,
            obj_preview_doc: None,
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

impl ModelStrikeApp {
    pub fn open_mesh_document(&mut self, path: &Path) -> Result<(), String> {
        self.mesh_panel.open_document(path)
    }

    pub fn select_mesh_vertex(&mut self, id: u64) -> Result<(), String> {
        self.mesh_panel.select_vertex(id)
    }

    pub fn select_mesh_face(&mut self, id: u64) -> Result<(), String> {
        self.mesh_panel.select_face(id)
    }

    fn has_unsaved_controls(&self) -> bool {
        self.source.is_some() && (self.translation, self.scale) != self.saved_controls
    }

    fn refresh_obj_preview(&mut self, path: &Path) {
        self.obj_preview_doc = Document::import_model(path, 1.0).ok().map(|(doc, _)| {
            if let Some((min, max)) = doc.bounds() {
                self.obj_camera.frame_bounds(min, max);
            }
            doc
        });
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
                self.transform_path = path
                    .with_file_name(format!(
                        "{}-transformed.obj",
                        path.file_stem().unwrap_or_default().to_string_lossy()
                    ))
                    .display()
                    .to_string();
                self.report_path = path
                    .with_extension("modelstrike.json")
                    .display()
                    .to_string();
                self.project_path = path
                    .with_extension("modelstrike-project.json")
                    .display()
                    .to_string();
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
                self.report = inspect_obj(&source).ok();
                if self.report.is_some() {
                    self.refresh_obj_preview(&source);
                } else {
                    self.obj_preview_doc = None;
                }
                self.source = Some(source.clone());
                self.expected_source_sha256 = Some(project.source_sha256.clone());
                self.loaded_project = Some(project.clone());
                self.loaded_project_path = Some(path.to_path_buf());
                self.source_warning = warning;
                self.translation = project.translation;
                self.scale = project.scale;
                self.saved_controls = (self.translation, self.scale);
                self.project_path = path.display().to_string();
                self.transform_path = source
                    .with_file_name(format!(
                        "{}-transformed.obj",
                        source.file_stem().unwrap_or_default().to_string_lossy()
                    ))
                    .display()
                    .to_string();
                self.report_path = source
                    .with_extension("modelstrike.json")
                    .display()
                    .to_string();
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
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::symmetric(14.0, 8.0)),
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
                            .size(16.0)
                            .color(theme::TEXT_PRIMARY),
                    );
                    theme::pill_badge(
                        ui,
                        "PWDS Strike 3D",
                        theme::ACCENT_HOVER,
                        theme::ACCENT_SOFT_BG,
                    );
                    ui.add_space(6.0);
                    ui.separator();
                    ui.add_space(4.0);

                    ui.selectable_value(&mut self.mesh_mode, true, "3D Mesh Studio");
                    ui.selectable_value(&mut self.mesh_mode, false, "OBJ Batch Utility");

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .button("? Shortcuts")
                            .on_hover_text("View studio keyboard & mouse controls (F1)")
                            .clicked()
                        {
                            self.show_shortcuts = !self.show_shortcuts;
                        }
                        if self.mesh_mode {
                            if ui
                                .add_enabled(self.mesh_panel.can_redo(), egui::Button::new("↷"))
                                .on_hover_text("Redo (Ctrl+Y)")
                                .clicked()
                            {
                                self.mesh_panel.trigger_redo();
                            }
                            if ui
                                .add_enabled(self.mesh_panel.can_undo(), egui::Button::new("↶"))
                                .on_hover_text("Undo (Ctrl+Z)")
                                .clicked()
                            {
                                self.mesh_panel.trigger_undo();
                            }
                            ui.separator();
                            let doc_name = self.mesh_panel.active_title();
                            let badge_text = if self.mesh_panel.dirty() {
                                format!("{doc_name}  ●")
                            } else {
                                doc_name
                            };
                            theme::pill_badge(
                                ui,
                                &badge_text,
                                if self.mesh_panel.dirty() {
                                    theme::STATUS_WARN
                                } else {
                                    theme::TEXT_SECONDARY
                                },
                                theme::BG_ELEVATED,
                            );
                        }
                    });
                });
            });
    }

    fn show_obj_utility(&mut self, ctx: &egui::Context) {
        egui::SidePanel::left("obj_utility_controls")
            .default_width(430.0)
            .width_range(340.0..=580.0)
            .resizable(true)
            .frame(
                egui::Frame::none()
                    .fill(theme::BG_PANEL)
                    .stroke(egui::Stroke::new(1.0, theme::BORDER_SUBTLE))
                    .inner_margin(egui::Margin::same(12.0)),
            )
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    ui.label(
                        egui::RichText::new("Non-Destructive OBJ Inspector & Transform")
                            .strong()
                            .size(15.0)
                            .color(theme::TEXT_PRIMARY),
                    );
                    ui.small(
                        "Inspects Wavefront OBJ prop geometry with SHA-256 source binding and writes transformed copies without altering source bytes.",
                    );
                    ui.add_space(8.0);

                    theme::studio_card(ui, "1. Source OBJ or Reference Cube", |ui| {
                        ui.horizontal_wrapped(|ui| {
                            if theme::primary_button(ui, "Open Source OBJ…", true).clicked() {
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
                        ui.small("Generate UV + flat-normal reference cube");
                        ui.horizontal(|ui| {
                            ui.label("Edge");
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
                                    self.cube_path = p.display().to_string();
                                }
                            }
                        });
                        ui.add(
                            egui::TextEdit::singleline(&mut self.cube_path)
                                .hint_text("Output path for new reference cube .obj…"),
                        );
                        if ui.button("Generate Reference Cube").clicked() {
                            let _ = self.create_primitive();
                        }
                    });

                    if let Some(error) = &self.error {
                        ui.add_space(6.0);
                        ui.colored_label(theme::STATUS_ERR, format!("Error: {error}"));
                    }
                    if let Some(warning) = &self.source_warning {
                        ui.add_space(6.0);
                        ui.colored_label(theme::STATUS_WARN, format!("Warning: {warning}"));
                    }
                    if let Some(status) = &self.status {
                        ui.add_space(6.0);
                        ui.colored_label(theme::STATUS_OK, status);
                    }

                    if let Some(report) = &self.report {
                        ui.add_space(8.0);
                        theme::studio_card(ui, "2. Geometry & Fingerprint Audit", |ui| {
                            if let Some(source) = &self.source {
                                ui.monospace(source.display().to_string());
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
                                    theme::ACCENT_HOVER,
                                    theme::ACCENT_SOFT_BG,
                                );
                            });
                            let sha_short =
                                &report.source_sha256[..16.min(report.source_sha256.len())];
                            ui.small(format!("SHA-256: {sha_short}…"))
                                .on_hover_text(&report.source_sha256);
                            for axis in 0..3 {
                                ui.monospace(format!(
                                    "{}: {:.3} … {:.3}",
                                    ["X", "Y", "Z"][axis],
                                    report.bounds_min[axis],
                                    report.bounds_max[axis]
                                ));
                            }
                            for warning in &report.warnings {
                                ui.colored_label(theme::STATUS_WARN, format!("• {warning}"));
                            }
                        });
                    }

                    if self.source.is_some() {
                        ui.add_space(8.0);
                        let mut run_transform = false;
                        let mut run_save_proj = false;
                        let mut run_save_rep = false;
                        theme::studio_card(ui, "3. Transform & Non-Clobber Outputs", |ui| {
                            if self.report.is_none() {
                                ui.colored_label(
                                    theme::STATUS_WARN,
                                    "Saved controls remain editable while source OBJ is unavailable.",
                                );
                            }
                            for axis in 0..3 {
                                theme::axis_input(ui, axis, &mut self.translation[axis], 0.25, "");
                            }
                            ui.horizontal(|ui| {
                                ui.label("Uniform scale");
                                ui.add(
                                    egui::DragValue::new(&mut self.scale)
                                        .speed(0.05)
                                        .range(0.001..=10_000.0),
                                );
                            });
                            ui.separator();
                            ui.small("Transformed OBJ destination");
                            ui.text_edit_singleline(&mut self.transform_path);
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
                            ui.small("Transform project (.json)");
                            ui.text_edit_singleline(&mut self.project_path);
                            if ui.button("Save Transform Project").clicked() {
                                run_save_proj = true;
                            }
                            ui.add_space(4.0);
                            ui.small("Inspection report (.json)");
                            ui.text_edit_singleline(&mut self.report_path);
                            if ui.button("Save Inspection Report").clicked() {
                                run_save_rep = true;
                            }
                        });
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
                let _ = viewport::show_studio_viewport(
                    ui,
                    &mut self.obj_camera,
                    self.obj_preview_doc.as_ref(),
                    viewport::ElementMode::Face,
                    None,
                    None,
                );
            });

        if self.pending_open.is_some() {
            let mut discard = false;
            let mut cancel = false;
            egui::Window::new("Unsaved transform controls")
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
                .show(ctx, |ui| {
                    ui.label(
                        "Save the current transform project or discard control changes before opening another file.",
                    );
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        discard = theme::primary_button(ui, "Discard & continue", true).clicked();
                        cancel = ui.button("Cancel").clicked();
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
        let mut open = self.show_shortcuts;
        egui::Window::new("ModelStrike Studio Shortcuts")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, egui::Vec2::ZERO)
            .show(ctx, |ui| {
                egui::Grid::new("shortcuts_grid")
                    .striped(true)
                    .spacing([18.0, 6.0])
                    .show(ui, |ui| {
                        for (key, desc) in [
                            ("Left-Drag", "Orbit 3D studio camera"),
                            ("Right / Shift-Drag", "Pan camera target"),
                            ("Scroll Wheel", "Zoom camera in / out"),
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
                            ("Ctrl+Z / Ctrl+Y", "Undo / Redo (100-step history)"),
                        ] {
                            ui.monospace(egui::RichText::new(key).color(theme::ACCENT_HOVER));
                            ui.label(desc);
                            ui.end_row();
                        }
                    });
            });
        self.show_shortcuts = open;
    }
}

impl eframe::App for ModelStrikeApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        theme::apply_studio_theme(ctx);
        self.show_top_studio_bar(ctx);
        self.show_shortcuts_window(ctx);

        if self.mesh_mode {
            self.mesh_panel.show(ctx);
        } else {
            self.show_obj_utility(ctx);
        }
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
