//! PWDS Strike 2026 Dark-Studio visual token system and reusable chrome widgets.
use eframe::egui;

/// Deep optical canvas void behind 3D lit geometry (`#0c0e13`).
pub const BG_VIEWPORT: egui::Color32 = egui::Color32::from_rgb(12, 14, 19);
/// Primary window frame, top header bar, and telemetry status strip (`#111318`).
pub const BG_CHROME: egui::Color32 = egui::Color32::from_rgb(17, 19, 24);
/// Resizable left Scene Outliner and right Studio Inspector surface (`#181b22`).
pub const BG_PANEL: egui::Color32 = egui::Color32::from_rgb(24, 27, 34);
/// Elevated section cards, numeric inputs, and secondary buttons (`#20242e`).
pub const BG_ELEVATED: egui::Color32 = egui::Color32::from_rgb(32, 36, 46);
/// Tactile hover surface (`#292f3d`).
pub const BG_HOVER: egui::Color32 = egui::Color32::from_rgb(41, 47, 61);
/// Crisp 1px structural hairline border (`#2a303d`).
pub const BORDER_SUBTLE: egui::Color32 = egui::Color32::from_rgb(42, 48, 61);
/// Stronger focus / card border (`#3a4254`).
pub const BORDER_STRONG: egui::Color32 = egui::Color32::from_rgb(58, 66, 84);

/// PWDS Strike Orange primary brand accent (`#f97316`).
pub const ACCENT_STRIKE: egui::Color32 = egui::Color32::from_rgb(249, 115, 22);
/// Warm hover Strike Orange (`#fb923c`).
pub const ACCENT_HOVER: egui::Color32 = egui::Color32::from_rgb(251, 146, 60);
/// Translucent Strike Orange badge fill.
pub const ACCENT_SOFT_BG: egui::Color32 = egui::Color32::from_rgba_premultiplied(54, 26, 9, 220);

/// High-contrast primary foreground (`#f1f5f9`).
pub const TEXT_PRIMARY: egui::Color32 = egui::Color32::from_rgb(241, 245, 249);
/// Readable secondary label foreground (`#94a3b8`).
pub const TEXT_SECONDARY: egui::Color32 = egui::Color32::from_rgb(148, 163, 184);
/// Quiet metadata / unit hint foreground (`#64748b`).
pub const TEXT_MUTED: egui::Color32 = egui::Color32::from_rgb(100, 116, 139);

/// 3D world-axis semantic accents.
pub const AXIS_X: egui::Color32 = egui::Color32::from_rgb(239, 68, 68);
pub const AXIS_Y: egui::Color32 = egui::Color32::from_rgb(34, 197, 94);
pub const AXIS_Z: egui::Color32 = egui::Color32::from_rgb(59, 130, 246);

/// Status colors.
pub const STATUS_OK: egui::Color32 = egui::Color32::from_rgb(34, 197, 94);
pub const STATUS_WARN: egui::Color32 = egui::Color32::from_rgb(245, 158, 11);
pub const STATUS_ERR: egui::Color32 = egui::Color32::from_rgb(248, 113, 113);

/// Metres to Valve Source 2 Hammer units (`1 m ≈ 39.3700787 hu`).
pub const HAMMER_UNITS_PER_METRE: f64 = 39.3700787;

pub fn apply_studio_theme(ctx: &egui::Context) {
    ctx.style_mut(|style| {
        style.spacing.item_spacing = egui::vec2(7.0, 6.0);
        style.spacing.button_padding = egui::vec2(10.0, 5.5);
        style.spacing.window_margin = egui::Margin::same(12.0);
        style.spacing.menu_margin = egui::Margin::same(8.0);
        style.spacing.interact_size = egui::vec2(38.0, 24.0);
        style.spacing.slider_rail_height = 6.0;

        style.text_styles.insert(
            egui::TextStyle::Heading,
            egui::FontId::new(16.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Body,
            egui::FontId::new(13.5, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Button,
            egui::FontId::new(13.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Small,
            egui::FontId::new(11.5, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Monospace,
            egui::FontId::new(12.0, egui::FontFamily::Monospace),
        );

        let mut visuals = egui::Visuals::dark();
        visuals.panel_fill = BG_PANEL;
        visuals.window_fill = BG_PANEL;
        visuals.extreme_bg_color = BG_CHROME;
        visuals.faint_bg_color = BG_ELEVATED;
        visuals.code_bg_color = BG_ELEVATED;
        visuals.hyperlink_color = ACCENT_HOVER;
        visuals.warn_fg_color = STATUS_WARN;
        visuals.error_fg_color = STATUS_ERR;

        visuals.window_rounding = egui::Rounding::same(8.0);
        visuals.menu_rounding = egui::Rounding::same(7.0);
        visuals.window_stroke = egui::Stroke::new(1.0, BORDER_STRONG);
        visuals.slider_trailing_fill = true;

        visuals.widgets.noninteractive.bg_fill = BG_PANEL;
        visuals.widgets.noninteractive.weak_bg_fill = BG_PANEL;
        visuals.widgets.noninteractive.bg_stroke = egui::Stroke::new(1.0, BORDER_SUBTLE);
        visuals.widgets.noninteractive.fg_stroke = egui::Stroke::new(1.0, TEXT_SECONDARY);
        visuals.widgets.noninteractive.rounding = egui::Rounding::same(6.0);

        visuals.widgets.inactive.bg_fill = BG_ELEVATED;
        visuals.widgets.inactive.weak_bg_fill = BG_ELEVATED;
        visuals.widgets.inactive.bg_stroke = egui::Stroke::new(1.0, BORDER_SUBTLE);
        visuals.widgets.inactive.fg_stroke = egui::Stroke::new(1.0, TEXT_PRIMARY);
        visuals.widgets.inactive.rounding = egui::Rounding::same(6.0);

        visuals.widgets.hovered.bg_fill = BG_HOVER;
        visuals.widgets.hovered.weak_bg_fill = BG_HOVER;
        visuals.widgets.hovered.bg_stroke = egui::Stroke::new(1.0, ACCENT_STRIKE);
        visuals.widgets.hovered.fg_stroke = egui::Stroke::new(1.0, egui::Color32::WHITE);
        visuals.widgets.hovered.rounding = egui::Rounding::same(6.0);

        visuals.widgets.active.bg_fill = ACCENT_STRIKE;
        visuals.widgets.active.weak_bg_fill = ACCENT_STRIKE;
        visuals.widgets.active.bg_stroke = egui::Stroke::new(1.0, ACCENT_HOVER);
        visuals.widgets.active.fg_stroke = egui::Stroke::new(1.0, egui::Color32::WHITE);
        visuals.widgets.active.rounding = egui::Rounding::same(6.0);

        visuals.widgets.open.bg_fill = BG_HOVER;
        visuals.widgets.open.weak_bg_fill = BG_HOVER;
        visuals.widgets.open.bg_stroke = egui::Stroke::new(1.0, ACCENT_STRIKE);
        visuals.widgets.open.fg_stroke = egui::Stroke::new(1.0, TEXT_PRIMARY);
        visuals.widgets.open.rounding = egui::Rounding::same(6.0);

        visuals.selection.bg_fill = ACCENT_STRIKE;
        visuals.selection.stroke = egui::Stroke::new(1.0, egui::Color32::WHITE);

        style.visuals = visuals;
    });
}

pub fn load_brand_icon_texture(ctx: &egui::Context) -> egui::TextureHandle {
    let rgba = include_bytes!("../../assets/branding/ModelStrike-128.rgba");
    let image = egui::ColorImage::from_rgba_unmultiplied([128, 128], rgba);
    ctx.load_texture(
        "modelstrike_nautilus_128",
        image,
        egui::TextureOptions::LINEAR,
    )
}

pub fn studio_card(ui: &mut egui::Ui, title: &str, add_contents: impl FnOnce(&mut egui::Ui)) {
    egui::Frame::none()
        .fill(BG_ELEVATED)
        .stroke(egui::Stroke::new(1.0, BORDER_SUBTLE))
        .rounding(egui::Rounding::same(7.0))
        .inner_margin(egui::Margin::same(10.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            if !title.is_empty() {
                ui.label(
                    egui::RichText::new(title)
                        .strong()
                        .size(12.5)
                        .color(TEXT_PRIMARY),
                );
                ui.add_space(4.0);
            }
            add_contents(ui);
        });
}

pub fn primary_button(
    ui: &mut egui::Ui,
    label: impl Into<String>,
    enabled: bool,
) -> egui::Response {
    let text = egui::RichText::new(label.into())
        .strong()
        .color(if enabled {
            egui::Color32::from_rgb(18, 12, 8)
        } else {
            TEXT_MUTED
        });
    let fill = if enabled { ACCENT_STRIKE } else { BG_ELEVATED };
    ui.add_enabled(
        enabled,
        egui::Button::new(text)
            .fill(fill)
            .stroke(egui::Stroke::new(
                1.0,
                if enabled { ACCENT_HOVER } else { BORDER_SUBTLE },
            ))
            .rounding(egui::Rounding::same(6.0)),
    )
}

pub fn pill_badge(ui: &mut egui::Ui, text: &str, fg: egui::Color32, bg: egui::Color32) {
    egui::Frame::none()
        .fill(bg)
        .stroke(egui::Stroke::new(1.0, fg.gamma_multiply(0.35)))
        .rounding(egui::Rounding::same(99.0))
        .inner_margin(egui::Margin::symmetric(8.0, 2.5))
        .show(ui, |ui| {
            ui.label(egui::RichText::new(text).size(11.0).strong().color(fg));
        });
}

pub fn axis_input(
    ui: &mut egui::Ui,
    axis: usize,
    value: &mut f64,
    speed: f64,
    suffix: &str,
) -> bool {
    let (label, color) = match axis {
        0 => ("X", AXIS_X),
        1 => ("Y", AXIS_Y),
        _ => ("Z", AXIS_Z),
    };
    let mut changed = false;
    ui.horizontal(|ui| {
        egui::Frame::none()
            .fill(color.gamma_multiply(0.18))
            .stroke(egui::Stroke::new(1.0, color.gamma_multiply(0.55)))
            .rounding(egui::Rounding::same(4.0))
            .inner_margin(egui::Margin::symmetric(5.0, 2.0))
            .show(ui, |ui| {
                ui.label(
                    egui::RichText::new(label)
                        .monospace()
                        .strong()
                        .size(11.0)
                        .color(color),
                );
            });
        let resp = ui.add(
            egui::DragValue::new(value)
                .speed(speed)
                .max_decimals(4)
                .suffix(suffix),
        );
        changed = resp.changed();
    });
    changed
}
