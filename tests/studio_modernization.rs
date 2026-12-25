use effectcraft_model::prim::PrimitiveKind;
use modelstrike::editor::{Document, EditSession};
use modelstrike::viewport_math::{CameraPreset, OrbitCamera, ProjectionMode, ShadingMode};

#[test]
fn all_six_studio_primitives_generate_valid_metre_documents() {
    for (kind, dims) in [
        (PrimitiveKind::Cube, [1.2, 0.85, 0.8]),
        (PrimitiveKind::Plane, [2.0, 2.0, 0.0]),
        (PrimitiveKind::Cylinder, [0.8, 1.4, 0.8]),
        (PrimitiveKind::Sphere, [1.0, 1.0, 1.0]),
        (PrimitiveKind::Cone, [0.9, 1.3, 0.9]),
        (PrimitiveKind::Torus, [1.2, 0.36, 1.2]),
    ] {
        let doc = Document::new_primitive(kind, dims).unwrap();
        doc.validate().unwrap();
        assert!(doc.triangle_count() >= 2, "{kind:?}");
    }
}

#[test]
fn prop_floor_snap_and_origin_center_are_undoable() {
    let source = Document::new_primitive(PrimitiveKind::Cube, [1.2, 0.8, 0.6]).unwrap();
    let obj_id = source.objects[0].id;
    let mut session = EditSession::new(source.clone()).unwrap();

    session.snap_object_to_floor(obj_id).unwrap();
    let (min_floor, max_floor) = session.document().bounds().unwrap();
    assert!(min_floor[1].abs() < 1e-6);
    assert!((max_floor[1] - 0.8).abs() < 1e-6);

    session.translate_object(obj_id, [3.0, 1.5, -2.0]).unwrap();
    session.center_object_origin(obj_id).unwrap();
    let (min_c, max_c) = session.document().bounds().unwrap();
    for axis in 0..3 {
        assert!((min_c[axis] + max_c[axis]).abs() < 1e-5);
    }

    session.undo().unwrap();
    session.undo().unwrap();
    session.undo().unwrap();
    assert_eq!(session.document(), &source);
}

#[test]
fn pbr_metallic_roughness_round_trips_in_mstrike_and_glb() {
    let dir = tempfile::tempdir().unwrap();
    let archive = dir.path().join("anodized.mstrike");
    let glb = dir.path().join("anodized.glb");

    let mut doc = Document::new_primitive(PrimitiveKind::Cylinder, [0.6, 1.0, 0.6]).unwrap();
    let obj_id = doc.objects[0].id;
    doc.set_object_pbr_material(obj_id, [0.976, 0.451, 0.086, 1.0], 0.35, 0.32)
        .unwrap();
    doc.save_new(&archive).unwrap();

    let reopened = Document::load(&archive).unwrap();
    assert_eq!(reopened.materials[0].metallic, 0.35);
    assert_eq!(reopened.materials[0].roughness, 0.32);

    reopened.export_glb_new(&glb).unwrap();
    let parsed = gltf::Gltf::open(&glb).unwrap();
    let pbr = parsed.materials().next().unwrap().pbr_metallic_roughness();
    assert!((pbr.metallic_factor() - 0.35).abs() < 1e-5);
    assert!((pbr.roughness_factor() - 0.32).abs() < 1e-5);
}

#[test]
fn viewport_orbit_camera_frames_presets_and_shades_modes() {
    let mut cam = OrbitCamera::default();
    cam.frame_bounds([-0.6, 0.0, -0.4], [0.6, 0.9, 0.4]);
    let center = cam.project_point([0.0, 0.45, 0.0], 1280.0, 820.0).unwrap();
    assert!((center.xy[0] - 640.0).abs() < 1.0);
    assert!((center.xy[1] - 410.0).abs() < 1.0);

    cam.apply_preset(CameraPreset::Front);
    assert_eq!(cam.projection, ProjectionMode::Orthographic);
    assert!(cam.project_point([0.0, 0.45, 0.0], 1280.0, 820.0).is_some());

    cam.shading = ShadingMode::ClayStudio;
    let clay = cam.shade_triangle(
        [0.0, 1.0, 0.0],
        [0.0, 0.9, 0.0],
        [0.9, 0.2, 0.1, 1.0],
        0.8,
        0.2,
    );
    // Clay mode neutralizes saturated base tint into neutral grey clay
    assert!((i16::from(clay[0]) - i16::from(clay[2])).abs() < 25);
}
