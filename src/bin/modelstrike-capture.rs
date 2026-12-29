//! Evidence-only capture of the actual native egui renderer.
//! Supports both legacy positional usage:
//!   `modelstrike-capture <input.mstrike> <new.png> [face:<id>|vertex:<id>]`
//! and extended studio capture flags:
//!   `modelstrike-capture --out <path.png> [--width 1280] [--height 820] [--overwrite]`
//!     `[--showcase | --empty | --mstrike <path> [--select face:<id>|vertex:<id>] | --obj <path> [--tx 0 --ty 0 --tz 0 --scale 1]]`
//!     `[--shortcuts]`
use eframe::egui;
use modelstrike::ui::ModelStrikeApp;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

struct Capture {
    app: ModelStrikeApp,
    output: PathBuf,
    overwrite: bool,
    frames: usize,
}

impl eframe::App for Capture {
    fn update(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        self.app.update(ctx, frame);
        for event in ctx.input(|input| input.events.clone()) {
            if let egui::Event::Screenshot { image, .. } = event {
                if let Err(error) = save_png(&self.output, &image, self.overwrite) {
                    eprintln!("capture failed: {error}");
                }
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            }
        }
        self.frames += 1;
        if self.frames == 3 {
            ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(Default::default()));
        }
        ctx.request_repaint_after(std::time::Duration::from_millis(50));
    }
}

fn save_png(path: &Path, image: &egui::ColorImage, overwrite: bool) -> Result<(), String> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true);
    if overwrite {
        opts.create(true).truncate(true);
    } else {
        opts.create_new(true);
    }
    let file = opts.open(path).map_err(|e| e.to_string())?;
    let mut encoder = png::Encoder::new(
        BufWriter::new(file),
        image.size[0] as u32,
        image.size[1] as u32,
    );
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    let rgba: Vec<u8> = image
        .pixels
        .iter()
        .flat_map(|pixel| pixel.to_array())
        .collect();
    writer.write_image_data(&rgba).map_err(|e| e.to_string())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        return Err(
            "usage: modelstrike-capture <input.mstrike> <new.png> [face:<id>|vertex:<id>] OR --out <png> [--showcase|--empty|--obj <path>]"
                .into(),
        );
    }

    let mut width = 1280.0_f32;
    let mut height = 820.0_f32;
    let mut overwrite = false;
    let mut output: Option<PathBuf> = None;
    let mut mstrike_path: Option<PathBuf> = None;
    let mut obj_path: Option<PathBuf> = None;
    let mut showcase = false;
    let mut empty = false;
    let mut obj_empty = false;
    let mut show_shortcuts = false;
    let mut selection: Option<String> = None;
    let mut tx = 0.0_f64;
    let mut ty = 0.0_f64;
    let mut tz = 0.0_f64;
    let mut scale = 1.0_f64;

    if args[0].starts_with("--") {
        let mut idx = 0;
        while idx < args.len() {
            match args[idx].as_str() {
                "--out" => {
                    idx += 1;
                    output = Some(PathBuf::from(args.get(idx).ok_or("missing --out value")?));
                }
                "--width" => {
                    idx += 1;
                    width = args.get(idx).ok_or("missing --width")?.parse()?;
                }
                "--height" => {
                    idx += 1;
                    height = args.get(idx).ok_or("missing --height")?.parse()?;
                }
                "--mstrike" => {
                    idx += 1;
                    mstrike_path = Some(PathBuf::from(args.get(idx).ok_or("missing --mstrike")?));
                }
                "--obj" => {
                    idx += 1;
                    obj_path = Some(PathBuf::from(args.get(idx).ok_or("missing --obj")?));
                }
                "--select" => {
                    idx += 1;
                    selection = Some(args.get(idx).ok_or("missing --select")?.clone());
                }
                "--tx" => {
                    idx += 1;
                    tx = args.get(idx).ok_or("missing --tx")?.parse()?;
                }
                "--ty" => {
                    idx += 1;
                    ty = args.get(idx).ok_or("missing --ty")?.parse()?;
                }
                "--tz" => {
                    idx += 1;
                    tz = args.get(idx).ok_or("missing --tz")?.parse()?;
                }
                "--scale" => {
                    idx += 1;
                    scale = args.get(idx).ok_or("missing --scale")?.parse()?;
                }
                "--showcase" => showcase = true,
                "--empty" => empty = true,
                "--obj-empty" => obj_empty = true,
                "--shortcuts" => show_shortcuts = true,
                "--overwrite" => overwrite = true,
                other => return Err(format!("unknown flag: {other}").into()),
            }
            idx += 1;
        }
    } else {
        // Legacy positional invocation preserved verbatim
        mstrike_path = Some(PathBuf::from(args.first().ok_or("missing .mstrike input")?));
        output = Some(PathBuf::from(args.get(1).ok_or("missing .png output")?));
        selection = args.get(2).cloned();
        if args.len() > 3 {
            return Err(
                "usage: modelstrike-capture <input.mstrike> <new.png> [face:<id>|vertex:<id>]"
                    .into(),
            );
        }
    }

    let output = output.ok_or("missing output png path")?;
    let mut app = ModelStrikeApp::default();

    if showcase {
        app.load_showcase()?;
    } else if obj_empty {
        app.set_mesh_mode(false);
    } else if let Some(obj) = obj_path {
        app.set_mesh_mode(false);
        app.open_obj(&obj)?;
        app.translation = [tx, ty, tz];
        app.scale = scale;
        app.sync_obj_preview(true);
    } else if !empty {
        if let Some(document) = mstrike_path {
            app.open_mesh_document(&document)?;
            match selection.as_deref() {
                Some(value) if value.starts_with("face:") => {
                    app.select_mesh_face(value[5..].parse()?)?;
                }
                Some(value) if value.starts_with("vertex:") => {
                    app.select_mesh_vertex(value[7..].parse()?)?;
                }
                None => app.select_mesh_vertex(2)?,
                _ => return Err("selection must be face:<id> or vertex:<id>".into()),
            }
        }
    }
    if show_shortcuts {
        app.set_show_shortcuts(true);
    }

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([width, height])
            .with_min_inner_size([980.0, 640.0]),
        ..Default::default()
    };
    eframe::run_native(
        "ModelStrike capture",
        options,
        Box::new(move |_| {
            Ok(Box::new(Capture {
                app,
                output,
                overwrite,
                frames: 0,
            }))
        }),
    )?;
    Ok(())
}
