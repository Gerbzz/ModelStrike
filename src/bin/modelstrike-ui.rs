#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use modelstrike::ui::ModelStrikeApp;
use std::path::PathBuf;

fn main() -> eframe::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|arg| arg == "--version" || arg == "-V") {
        println!("ModelStrike {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    if args.iter().any(|arg| arg == "--help" || arg == "-h") {
        println!("Usage: ModelStrike [path.mstrike|path.obj]");
        return Ok(());
    }
    let startup_path = args
        .into_iter()
        .find(|arg| !arg.starts_with('-'))
        .map(PathBuf::from);

    eframe::run_native(
        "ModelStrike — 3D Prop Authoring Studio",
        eframe::NativeOptions {
            viewport: eframe::egui::ViewportBuilder::default()
                .with_inner_size([1440.0, 900.0])
                .with_min_inner_size([980.0, 640.0])
                .with_icon(eframe::egui::IconData {
                    rgba: include_bytes!("../../assets/branding/ModelStrike-128.rgba").to_vec(),
                    width: 128,
                    height: 128,
                }),
            ..Default::default()
        },
        Box::new(move |_| {
            let mut app = ModelStrikeApp::default();
            if let Some(path) = &startup_path {
                let ext = path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if ext == "obj" {
                    app.set_mesh_mode(false);
                    let _ = app.open_obj(path);
                } else if ext == "json" {
                    app.set_mesh_mode(false);
                    let _ = app.open_transform_project(path);
                } else {
                    let _ = app.open_mesh_document(path);
                }
            }
            Ok(Box::new(app))
        }),
    )
}
