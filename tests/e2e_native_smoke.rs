//! End-to-end native desktop GUI & engine smoke tests covering:
//! 1. All 6 primitives -> floor snap -> vertex edit -> face extrude -> PBR -> Undo/Redo
//!    -> Save `.mstrike` + `.previous.mstrike` retention -> Reopen -> Export `.glb` & `.obj`
//!    validated by independent `gltf` parser + `inspect_obj`.
//! 2. OBJ Batch Utility live 3D transform preview, transform project recovery on modified source,
//!    blocked export, and valid transformed OBJ + inspection report write.
//! 3. Headless `egui::Context` multi-frame render checks across empty state, loaded showcase,
//!    OBJ Batch Utility, Shortcuts modal + Escape dismissal, and narrow 980x640 minimum window.
#![cfg(feature = "native-ui")]

use effectcraft_model::prim::PrimitiveKind;
use eframe::egui;
use modelstrike::editor::{Document, EditSession};
use modelstrike::inspect_obj;
use modelstrike::ui::ModelStrikeApp;
use modelstrike::ui::theme;

fn run_frame(
    app: &mut ModelStrikeApp,
    ctx: &egui::Context,
    size: [f32; 2],
    events: Vec<egui::Event>,
) -> egui::FullOutput {
    ctx.run(
        egui::RawInput {
            screen_rect: Some(egui::Rect::from_min_size(
                egui::Pos2::ZERO,
                egui::vec2(size[0], size[1]),
            )),
            events,
            ..Default::default()
        },
        |ctx| app.render_ui(ctx),
    )
}

#[test]
fn e2e_native_full_six_primitive_sculpt_pbr_save_reopen_export_roundtrip() {
    let dir = tempfile::tempdir().unwrap();

    // 1. Verify all 6 primitives generate valid metre-scale meshes with float32 fidelity pass
    for (kind, dims) in [
        (PrimitiveKind::Cube, [1.2, 0.9, 0.8]),
        (PrimitiveKind::Cylinder, [0.65, 1.1, 0.65]),
        (PrimitiveKind::Sphere, [1.0, 1.0, 1.0]),
        (PrimitiveKind::Cone, [0.85, 1.2, 0.85]),
        (PrimitiveKind::Torus, [1.2, 0.36, 1.2]),
        (PrimitiveKind::Plane, [2.0, 2.0, 0.0]),
    ] {
        let doc = Document::new_primitive(kind, dims).unwrap();
        let (ok, max_drift, failing) = doc.check_float32_fidelity();
        assert!(ok && failing == 0 && max_drift < 0.01, "float32 check failed for {kind:?}");
    }

    // 2. Full editing session round-trip
    let doc = Document::new_primitive(PrimitiveKind::Cube, [1.2, 0.9, 0.8]).unwrap();
    let obj_id = doc.objects[0].id;
    let v0_id = doc.objects[0].vertices[0].id;
    let f0_id = doc.objects[0].triangles[0].id;
    let mut session = EditSession::new(doc).unwrap();
    let start_rev = session.revision();

    // Floor snap -> Y_min == 0
    session.snap_object_to_floor(obj_id).unwrap();
    let (min, _) = session.document().bounds().unwrap();
    assert!(min[1].abs() < 1e-6);

    // Move vertex
    let orig_pos = session.document().objects[0].vertices[0].position;
    session
        .move_vertex(v0_id, [orig_pos[0] + 0.05, orig_pos[1], orig_pos[2]])
        .unwrap();

    // Inset & extrude face (+12 tris: 12 -> 24)
    session.inset_raise_triangle(f0_id, 0.22, 0.14).unwrap();
    assert_eq!(session.document().triangle_count(), 24);

    // Apply PBR preset & custom factors
    session
        .set_object_pbr_material(obj_id, [0.851, 0.42, 0.11, 1.0], 0.32, 0.34)
        .unwrap();
    assert_ne!(session.revision(), start_rev);

    // Undo / Redo preserves exact revision and geometry
    let pre_undo_rev = session.revision();
    session.undo().unwrap();
    session.undo().unwrap();
    assert_eq!(session.document().triangle_count(), 12);
    session.redo().unwrap();
    session.redo().unwrap();
    assert_eq!(session.revision(), pre_undo_rev);
    assert_eq!(session.document().triangle_count(), 24);

    // Save `.mstrike` twice -> verify `.previous.mstrike` retention
    let archive = dir.path().join("tactical-prop.mstrike");
    session.document().save_new(&archive).unwrap();
    let hash1 = Document::archive_sha256(&archive).unwrap();
    session
        .set_object_pbr_material(obj_id, [0.74, 0.77, 0.82, 1.0], 0.88, 0.24)
        .unwrap();
    session.document().save_replace(&archive, &hash1).unwrap();
    assert!(Document::previous_path(&archive).is_file());

    // Reopen through ModelStrikeApp + verify independent GLB & OBJ export validation
    let mut app = ModelStrikeApp::default();
    app.open_mesh_document(&archive).unwrap();
    let reopened = Document::load(&archive).unwrap();
    assert_eq!(reopened.triangle_count(), 24);
    assert_eq!(reopened.materials[0].metallic, 0.88);
    assert_eq!(reopened.materials[0].roughness, 0.24);

    let glb_path = dir.path().join("tactical-prop.glb");
    let obj_path = dir.path().join("tactical-prop.obj");
    reopened.export_glb_new(&glb_path).unwrap();
    reopened.export_obj_new(&obj_path).unwrap();

    let parsed_glb = gltf::Gltf::open(&glb_path).unwrap();
    assert_eq!(parsed_glb.meshes().count(), 1);
    let pbr = parsed_glb
        .materials()
        .next()
        .unwrap()
        .pbr_metallic_roughness();
    assert!((pbr.metallic_factor() - 0.88).abs() < 1e-5);
    assert!((pbr.roughness_factor() - 0.24).abs() < 1e-5);

    let obj_report = inspect_obj(&obj_path).unwrap();
    assert_eq!(obj_report.triangles_after_fan, 24);
    assert!(obj_report.warnings.is_empty());
}

#[test]
fn e2e_native_obj_batch_utility_live_preview_recovery_and_export() {
    let dir = tempfile::tempdir().unwrap();
    let src_obj = dir.path().join("crate-source.obj");
    let alt_obj = dir.path().join("crate-altered.obj");
    modelstrike::mesh::create_cube(2.0, &src_obj).unwrap();
    modelstrike::mesh::create_cube(4.0, &alt_obj).unwrap();

    let mut app = ModelStrikeApp::default();
    app.set_mesh_mode(false);
    app.open_obj(&src_obj).unwrap();

    // Base preview bounds should be [-1, 1]
    let (bmin, bmax) = app.preview_bounds().unwrap();
    assert!((bmin[0] - (-1.0)).abs() < 1e-6);
    assert!((bmax[0] - 1.0).abs() < 1e-6);

    // Edit translation & scale -> live preview MUST reflect transformed bounds immediately
    app.translation = [5.0, 2.0, -3.0];
    app.scale = 1.5;
    app.sync_obj_preview(false);
    let (pmin, pmax) = app.preview_bounds().unwrap();
    assert!((pmin[0] - 3.5).abs() < 1e-6);
    assert!((pmax[0] - 6.5).abs() < 1e-6);
    assert!((pmin[1] - 0.5).abs() < 1e-6);
    assert!((pmax[2] - (-1.5)).abs() < 1e-6);

    // Save transform project & inspection report
    app.save_transform_project().unwrap();
    app.save_inspection().unwrap();
    let project_path = std::path::PathBuf::from(&app.project_path);
    let report_path = std::path::PathBuf::from(&app.report_path);
    assert!(project_path.is_file());
    assert!(report_path.is_file());

    // Write valid transformed OBJ and verify bounds
    app.transform().unwrap();
    let out_report = inspect_obj(std::path::Path::new(&app.transform_path)).unwrap();
    assert!((out_report.bounds_min[0] - 3.5).abs() < 1e-6);
    assert!((out_report.bounds_max[0] - 6.5).abs() < 1e-6);

    // Tamper with source OBJ -> reopen project -> verify recovery warning & blocked export
    std::fs::copy(&alt_obj, &src_obj).unwrap();
    let mut recovered = ModelStrikeApp::default();
    recovered.open_transform_project(&project_path).unwrap();
    assert!(recovered.source_warning.as_ref().unwrap().contains("changed"));
    assert!(recovered.transform().is_err());
    assert_eq!(recovered.translation, [5.0, 2.0, -3.0]);
    assert_eq!(recovered.scale, 1.5);
}

#[test]
fn e2e_native_showcase_and_theme_contrast_contracts() {
    let mut app = ModelStrikeApp::default();
    app.load_showcase().unwrap();

    // Verify showcase assembly has 2 objects, 24 triangles, grounded at Y = 0, passes float32 check
    let doc = Document::showcase_tactical_crate().unwrap();
    assert_eq!(doc.objects.len(), 2);
    assert_eq!(doc.triangle_count(), 24);
    let (min, _) = doc.bounds().unwrap();
    assert!(min[1].abs() < 1e-6);
    let (ok, max_drift, failing) = doc.check_float32_fidelity();
    assert!(ok && failing == 0 && max_drift < 0.01);

    // Verify WCAG AA >= 4.5:1 across all native theme foreground/background pairs
    fn srgb_lin(c: u8) -> f64 {
        let s = f64::from(c) / 255.0;
        if s <= 0.03928 {
            s / 12.92
        } else {
            ((s + 0.055) / 1.055).powf(2.4)
        }
    }
    fn contrast(fg: egui::Color32, bg: egui::Color32) -> f64 {
        let l1 = 0.2126 * srgb_lin(fg.r()) + 0.7152 * srgb_lin(fg.g()) + 0.0722 * srgb_lin(fg.b());
        let l2 = 0.2126 * srgb_lin(bg.r()) + 0.7152 * srgb_lin(bg.g()) + 0.0722 * srgb_lin(bg.b());
        let (hi, lo) = if l1 > l2 { (l1, l2) } else { (l2, l1) };
        (hi + 0.05) / (lo + 0.05)
    }

    assert!(contrast(theme::INK_ON_STRIKE, theme::ACCENT_STRIKE) >= 6.5);
    assert!(contrast(theme::TEXT_PRIMARY, theme::SELECTION_BG) >= 10.0);
    assert!(contrast(theme::TEXT_PRIMARY, theme::ACTIVE_BG) >= 8.0);
    assert!(contrast(theme::TEXT_MUTED, theme::BG_ELEVATED) >= 5.0);
    assert!(contrast(theme::TEXT_MUTED, theme::BG_HOVER) >= 4.6);
    assert!(contrast(theme::AXIS_X, theme::BG_ELEVATED) >= 5.0);
    assert!(contrast(theme::AXIS_Y, theme::BG_ELEVATED) >= 8.0);
    assert!(contrast(theme::AXIS_Z, theme::BG_ELEVATED) >= 6.0);
}

#[test]
fn e2e_native_headless_egui_renders_all_states_min_window_and_escape_dismissal() {
    let dir = tempfile::tempdir().unwrap();
    let obj_path = dir.path().join("prop.obj");
    modelstrike::mesh::create_cube(2.0, &obj_path).unwrap();

    let ctx = egui::Context::default();
    let mut app = ModelStrikeApp::default();

    // 1. Empty state at default 1280x820 and minimum 980x640
    let out_empty = run_frame(&mut app, &ctx, [1280.0, 820.0], vec![]);
    assert!(!out_empty.shapes.is_empty());
    let out_min = run_frame(&mut app, &ctx, [980.0, 640.0], vec![]);
    assert!(!out_min.shapes.is_empty());

    // 2. Loaded showcase at 980x640: viewport must fit cleanly above status bar
    app.load_showcase().unwrap();
    let out_showcase_min = run_frame(&mut app, &ctx, [980.0, 640.0], vec![]);
    let vp_rect = out_showcase_min
        .shapes
        .iter()
        .find_map(|s| match &s.shape {
            egui::Shape::Rect(r) if r.fill == theme::BG_VIEWPORT => Some(r.rect),
            _ => None,
        })
        .expect("viewport rect rendered at 980x640");
    assert!(vp_rect.width() >= 320.0, "viewport width too narrow at 980px: {}", vp_rect.width());
    assert!(vp_rect.bottom() <= 614.0, "viewport overlaps status bar at 640px: {}", vp_rect.bottom());

    // 3. Shortcuts modal opens and dismisses cleanly on Escape key press!
    app.set_show_shortcuts(true);
    run_frame(&mut app, &ctx, [1280.0, 820.0], vec![]);
    assert!(app.is_shortcuts_open());
    run_frame(
        &mut app,
        &ctx,
        [1280.0, 820.0],
        vec![egui::Event::Key {
            key: egui::Key::Escape,
            physical_key: None,
            pressed: true,
            repeat: false,
            modifiers: egui::Modifiers::NONE,
        }],
    );
    assert!(!app.is_shortcuts_open(), "Escape must dismiss native Shortcuts modal");

    // 4. Switch to EMPTY OBJ Batch Utility -> verify OBJ-specific empty state and zero Mesh Studio button leaks!
    app.set_mesh_mode(false);
    let out_obj_empty = run_frame(&mut app, &ctx, [1280.0, 820.0], vec![]);
    let empty_texts: Vec<String> = out_obj_empty
        .shapes
        .iter()
        .filter_map(|s| match &s.shape {
            egui::Shape::Text(t) => Some(t.galley.text().to_owned()),
            _ => None,
        })
        .collect();
    assert!(
        empty_texts.iter().any(|t| t.contains("Open a Wavefront OBJ")),
        "Empty OBJ Batch Utility must display OBJ-specific empty state copy"
    );
    assert!(
        !empty_texts.iter().any(|t| t.contains("Create Tactical Crate")
            || t.contains("Barrel (Cylinder)")
            || t.contains("Open .mstrike Archive")),
        "Empty OBJ Batch Utility must NEVER render dead Mesh Studio buttons"
    );

    // 5. Load OBJ with live transform preview -> verify HUD shows "OBJ Preview" (NOT "Faces (T)")
    app.open_obj(&obj_path).unwrap();
    app.translation = [1.5, 0.5, 0.0];
    app.scale = 1.25;
    app.sync_obj_preview(true);
    let out_obj = run_frame(&mut app, &ctx, [1280.0, 820.0], vec![]);
    let loaded_obj_texts: Vec<String> = out_obj
        .shapes
        .iter()
        .filter_map(|s| match &s.shape {
            egui::Shape::Text(t) => Some(t.galley.text().to_owned()),
            _ => None,
        })
        .collect();
    assert!(
        loaded_obj_texts.iter().any(|t| t.contains("OBJ Preview")),
        "Loaded OBJ Batch Utility HUD must display 'OBJ Preview'"
    );
    assert!(
        !loaded_obj_texts.iter().any(|t| t.contains("Faces (T)")),
        "Loaded OBJ Batch Utility HUD must not falsely display 'Faces (T)'"
    );
    let out_obj_min = run_frame(&mut app, &ctx, [980.0, 640.0], vec![]);
    assert!(!out_obj_min.shapes.is_empty());
}
