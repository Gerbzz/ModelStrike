use modelstrike::ui::ModelStrikeApp;

fn main() -> eframe::Result<()> {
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
        Box::new(|_| Ok(Box::new(ModelStrikeApp::default()))),
    )
}
