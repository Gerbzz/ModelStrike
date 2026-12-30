//! PWDS Strike Spotify Matte Neutral Dark + Strike Orange visual token system and reusable chrome widgets.
//! Every interactive foreground/background pair meets WCAG AA (>= 4.5:1) contrast.
use eframe::egui;

/// Pure Spotify deep obsidian viewport void behind 3D lit geometry (`#000000`).
pub const BG_VIEWPORT: egui::Color32 = egui::Color32::from_rgb(0, 0, 0);
/// Spotify primary matte charcoal top header, command ribbon, and status strip (`#121212`).
pub const BG_CHROME: egui::Color32 = egui::Color32::from_rgb(18, 18, 18);
/// Resizable left Scene Outliner and right Studio Inspector surface (`#181818`).
pub const BG_PANEL: egui::Color32 = egui::Color32::from_rgb(24, 24, 24);
/// Elevated section cards and secondary buttons (`#242424`).
pub const BG_ELEVATED: egui::Color32 = egui::Color32::from_rgb(36, 36, 36);
/// Recessed numeric and text input wells (`#121212`).
pub const BG_INPUT: egui::Color32 = egui::Color32::from_rgb(18, 18, 18);
/// Tactile hover surface (`#282828`).
pub const BG_HOVER: egui::Color32 = egui::Color32::from_rgb(40, 40, 40);
/// Crisp 1px structural hairline border (`#2a2a2a`).
pub const BORDER_SUBTLE: egui::Color32 = egui::Color32::from_rgb(42, 42, 42);
/// Stronger focus / card border (`#383838`).
pub const BORDER_STRONG: egui::Color32 = egui::Color32::from_rgb(56, 56, 56);

/// PWDS Strike Orange primary accent (`#f97316`).
pub const ACCENT_STRIKE: egui::Color32 = egui::Color32::from_rgb(249, 115, 22);
/// Warm hover Strike Orange (`#fb923c`).
pub const ACCENT_HOVER: egui::Color32 = egui::Color32::from_rgb(251, 146, 60);
/// Pure black ink on solid Strike Orange (`#000000`, 7.64:1 WCAG AAA contrast).
pub const INK_ON_STRIKE: egui::Color32 = egui::Color32::from_rgb(0, 0, 0);
/// Bright apricot text token for orange labels on dark surfaces (`#fdba74`, >10:1 contrast).
pub const ACCENT_TEXT: egui::Color32 = egui::Color32::from_rgb(253, 186, 116);
/// Translucent Strike Orange badge fill.
pub const ACCENT_SOFT_BG: egui::Color32 = egui::Color32::from_rgba_premultiplied(58, 28, 10, 225);

/// Active/selected Strike Orange surface fill (`#3b2210`; `#ffffff` text = 12.6:1 contrast).
pub const SELECTION_BG: egui::Color32 = egui::Color32::from_rgb(59, 34, 16);
/// Active pressed Strike Orange surface (`#522d12`; `#ffffff` text = 10.1:1 contrast).
pub const ACTIVE_BG: egui::Color32 = egui::Color32::from_rgb(82, 45, 18);
/// Strike Orange focus outline and active indicator (`#fb923c`).
pub const ACCENT_COBALT: egui::Color32 = egui::Color32::from_rgb(251, 146, 60);
/// Subtle elevated neutral action surface (`#282828`).
pub const ACTION_BG: egui::Color32 = egui::Color32::from_rgb(40, 40, 40);

/// High-contrast primary foreground (`#ffffff`, >17:1 on panels).
pub const TEXT_PRIMARY: egui::Color32 = egui::Color32::from_rgb(255, 255, 255);
/// Readable secondary label foreground (`#b3b3b3`, >8:1 on panels).
pub const TEXT_SECONDARY: egui::Color32 = egui::Color32::from_rgb(179, 179, 179);
/// Quiet metadata / unit hint foreground lifted for WCAG AA (`#9a9a9a`, >=5.2:1 on elevated/hover).
pub const TEXT_MUTED: egui::Color32 = egui::Color32::from_rgb(154, 154, 154);

/// 3D world-axis semantic accents lifted for >=4.5:1 on elevated dark surfaces & dark gizmo ink.
pub const AXIS_X: egui::Color32 = egui::Color32::from_rgb(255, 122, 122);
pub const AXIS_Y: egui::Color32 = egui::Color32::from_rgb(74, 222, 128);
pub const AXIS_Z: egui::Color32 = egui::Color32::from_rgb(108, 176, 255);

/// Status colors (all >= 7:1 on dark surfaces).
pub const STATUS_OK: egui::Color32 = egui::Color32::from_rgb(74, 222, 128);
pub const STATUS_WARN: egui::Color32 = egui::Color32::from_rgb(251, 191, 36);
pub const STATUS_ERR: egui::Color32 = egui::Color32::from_rgb(252, 165, 165);

/// Viewport rendering tokens (const premultiplied RGBA; eliminates inline literals across viewport.rs).
pub const VP_GRID_MAJOR: egui::Color32 = egui::Color32::from_rgba_premultiplied(54, 54, 54, 128);
pub const VP_GRID_MINOR: egui::Color32 = egui::Color32::from_rgba_premultiplied(24, 24, 24, 92);
pub const VP_WIRE_DARK: egui::Color32 = egui::Color32::from_rgba_premultiplied(8, 8, 8, 145);
pub const VP_BOUNDS_STROKE: egui::Color32 = egui::Color32::from_rgba_premultiplied(92, 54, 24, 110);
pub const VP_FACE_SEL_FILL: egui::Color32 = egui::Color32::from_rgba_premultiplied(84, 39, 7, 86);
pub const VP_VERTEX_HALO: egui::Color32 = egui::Color32::from_rgba_premultiplied(72, 33, 6, 74);
pub const VP_VERTEX_IDLE: egui::Color32 =
    egui::Color32::from_rgba_premultiplied(179, 179, 179, 190);
pub const VP_HUD_BG: egui::Color32 = egui::Color32::from_rgba_premultiplied(18, 18, 18, 236);
pub const VP_EMPTY_CARD_BG: egui::Color32 = egui::Color32::from_rgba_premultiplied(24, 24, 24, 244);
pub const MODAL_SCRIM: egui::Color32 = egui::Color32::from_rgba_premultiplied(0, 0, 0, 180);

/// Metres to Valve Source 2 Hammer units (`1 m ≈ 39.3700787 hu`).
pub const HAMMER_UNITS_PER_METRE: f64 = 39.3700787;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StudioIcon {
    Undo,
    Redo,
    ChevronLeft,
    ChevronRight,
    Keyboard,
}

pub fn apply_studio_theme(ctx: &egui::Context, high_contrast: bool) {
    let border_subtle = if high_contrast {
        egui::Color32::from_rgb(96, 120, 160)
    } else {
        BORDER_SUBTLE
    };
    let border_strong = if high_contrast {
        egui::Color32::from_rgb(148, 180, 230)
    } else {
        BORDER_STRONG
    };
    let text_secondary = if high_contrast {
        TEXT_PRIMARY
    } else {
        TEXT_SECONDARY
    };

    ctx.style_mut(|style| {
        style.spacing.item_spacing = egui::vec2(7.0, 6.0);
        style.spacing.button_padding = egui::vec2(10.0, 5.5);
        style.spacing.window_margin = egui::Margin::same(14.0);
        style.spacing.menu_margin = egui::Margin::same(10.0);
        style.spacing.interact_size = egui::vec2(38.0, 26.0);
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
        visuals.extreme_bg_color = BG_INPUT;
        visuals.faint_bg_color = BG_ELEVATED;
        visuals.code_bg_color = BG_INPUT;
        visuals.hyperlink_color = ACCENT_COBALT;
        visuals.warn_fg_color = STATUS_WARN;
        visuals.error_fg_color = STATUS_ERR;

        visuals.window_rounding = egui::Rounding::same(8.0);
        visuals.menu_rounding = egui::Rounding::same(7.0);
        visuals.window_stroke = egui::Stroke::new(1.0_f32, border_strong);
        visuals.window_shadow = egui::epaint::Shadow {
            offset: egui::vec2(0.0, 12.0),
            blur: 28.0,
            spread: 0.0,
            color: egui::Color32::from_rgba_unmultiplied(4, 7, 14, 175),
        };
        visuals.popup_shadow = egui::epaint::Shadow {
            offset: egui::vec2(0.0, 8.0),
            blur: 20.0,
            spread: 0.0,
            color: egui::Color32::from_rgba_unmultiplied(4, 7, 14, 165),
        };
        visuals.slider_trailing_fill = true;

        visuals.widgets.noninteractive.bg_fill = BG_PANEL;
        visuals.widgets.noninteractive.weak_bg_fill = BG_PANEL;
        visuals.widgets.noninteractive.bg_stroke = egui::Stroke::new(1.0_f32, border_subtle);
        visuals.widgets.noninteractive.fg_stroke = egui::Stroke::new(1.0_f32, text_secondary);
        visuals.widgets.noninteractive.rounding = egui::Rounding::same(6.0);

        visuals.widgets.inactive.bg_fill = BG_ELEVATED;
        visuals.widgets.inactive.weak_bg_fill = BG_ELEVATED;
        visuals.widgets.inactive.bg_stroke = egui::Stroke::new(1.0_f32, border_subtle);
        visuals.widgets.inactive.fg_stroke = egui::Stroke::new(1.0_f32, TEXT_PRIMARY);
        visuals.widgets.inactive.rounding = egui::Rounding::same(6.0);

        visuals.widgets.hovered.bg_fill = BG_HOVER;
        visuals.widgets.hovered.weak_bg_fill = BG_HOVER;
        visuals.widgets.hovered.bg_stroke = egui::Stroke::new(1.0_f32, ACCENT_COBALT);
        visuals.widgets.hovered.fg_stroke = egui::Stroke::new(1.0_f32, TEXT_PRIMARY);
        visuals.widgets.hovered.rounding = egui::Rounding::same(6.0);

        // High-contrast cobalt active/selected states (never white text on orange).
        visuals.widgets.active.bg_fill = ACTIVE_BG;
        visuals.widgets.active.weak_bg_fill = ACTIVE_BG;
        visuals.widgets.active.bg_stroke = egui::Stroke::new(1.0_f32, ACCENT_COBALT);
        visuals.widgets.active.fg_stroke = egui::Stroke::new(1.0_f32, TEXT_PRIMARY);
        visuals.widgets.active.rounding = egui::Rounding::same(6.0);

        visuals.widgets.open.bg_fill = BG_HOVER;
        visuals.widgets.open.weak_bg_fill = BG_HOVER;
        visuals.widgets.open.bg_stroke = egui::Stroke::new(1.0_f32, ACCENT_COBALT);
        visuals.widgets.open.fg_stroke = egui::Stroke::new(1.0_f32, TEXT_PRIMARY);
        visuals.widgets.open.rounding = egui::Rounding::same(6.0);

        visuals.selection.bg_fill = SELECTION_BG;
        visuals.selection.stroke = egui::Stroke::new(1.0_f32, TEXT_PRIMARY);

        style.visuals = visuals;
    });
}

pub fn load_brand_icon_texture(ctx: &egui::Context) -> egui::TextureHandle {
    let rgba = include_bytes!("../../assets/branding/ModelStrike-128.rgba");
    let image = egui::ColorImage::from_rgba_unmultiplied([128, 128], rgba);
    ctx.load_texture("modelstrike_brand_128", image, egui::TextureOptions::LINEAR)
}

pub fn studio_card(ui: &mut egui::Ui, title: &str, add_contents: impl FnOnce(&mut egui::Ui)) {
    egui::Frame::none()
        .fill(BG_ELEVATED)
        .stroke(egui::Stroke::new(1.0_f32, BORDER_SUBTLE))
        .rounding(egui::Rounding::same(7.0))
        .inner_margin(egui::Margin::symmetric(9.0, 6.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            if !title.is_empty() {
                ui.label(
                    egui::RichText::new(title)
                        .strong()
                        .size(12.5)
                        .color(TEXT_PRIMARY),
                );
                ui.add_space(3.0);
            }
            add_contents(ui);
        });
}

/// Primary Strike Orange CTA — use at most ONCE per active screen.
/// Avoids double-dimming disabled text since `ui.add_enabled(false, ...)` already fades widgets.
pub fn primary_button(
    ui: &mut egui::Ui,
    label: impl Into<String>,
    enabled: bool,
) -> egui::Response {
    let text = egui::RichText::new(label.into())
        .strong()
        .color(if enabled { INK_ON_STRIKE } else { TEXT_PRIMARY });
    let fill = if enabled { ACCENT_STRIKE } else { BG_ELEVATED };
    ui.add_enabled(
        enabled,
        egui::Button::new(text)
            .fill(fill)
            .stroke(egui::Stroke::new(
                1.0_f32,
                if enabled { ACCENT_HOVER } else { BORDER_SUBTLE },
            ))
            .rounding(egui::Rounding::same(6.0)),
    )
}

/// Uniform-bordered PBR material preset chip with painted circular color swatch dot
/// and high-contrast cobalt active fill/stroke (matching Web Studio).
pub fn pbr_preset_chip(
    ui: &mut egui::Ui,
    label: &str,
    swatch: egui::Color32,
    active: bool,
) -> egui::Response {
    let font_id = egui::FontId::proportional(11.5);
    let galley = ui.painter().layout_no_wrap(
        label.to_owned(),
        font_id,
        if active { TEXT_PRIMARY } else { TEXT_SECONDARY },
    );
    let desired = egui::vec2(24.0 + galley.size().x + 8.0, 24.0);
    let (rect, response) = ui.allocate_exact_size(desired, egui::Sense::click());
    let fill = if active {
        SELECTION_BG
    } else if response.hovered() {
        BG_HOVER
    } else {
        BG_PANEL
    };
    let stroke = if active {
        ACCENT_COBALT
    } else if response.hovered() {
        BORDER_STRONG
    } else {
        BORDER_SUBTLE
    };
    let fg = if active || response.hovered() {
        TEXT_PRIMARY
    } else {
        TEXT_SECONDARY
    };

    let painter = ui.painter();
    painter.rect(
        rect,
        egui::Rounding::same(5.0),
        fill,
        egui::Stroke::new(1.0_f32, stroke),
    );
    let dot_center = egui::pos2(rect.left() + 11.0, rect.center().y);
    painter.circle_filled(dot_center, 4.2, swatch);
    painter.circle_stroke(
        dot_center,
        4.2,
        egui::Stroke::new(
            0.8_f32,
            egui::Color32::from_rgba_premultiplied(255, 255, 255, 70),
        ),
    );
    painter.text(
        egui::pos2(rect.left() + 20.0, rect.center().y),
        egui::Align2::LEFT_CENTER,
        label,
        egui::FontId::proportional(11.5),
        fg,
    );
    response
}

/// High-contrast cobalt action button for inspector commit controls (keeps orange CTA singular).
pub fn action_button(ui: &mut egui::Ui, label: impl Into<String>, enabled: bool) -> egui::Response {
    let text = egui::RichText::new(label.into())
        .strong()
        .color(if enabled { TEXT_PRIMARY } else { TEXT_MUTED });
    let fill = if enabled { ACTION_BG } else { BG_ELEVATED };
    ui.add_enabled(
        enabled,
        egui::Button::new(text)
            .fill(fill)
            .stroke(egui::Stroke::new(
                1.0_f32,
                if enabled {
                    ACCENT_COBALT
                } else {
                    BORDER_SUBTLE
                },
            ))
            .rounding(egui::Rounding::same(6.0)),
    )
}

pub fn pill_badge(ui: &mut egui::Ui, text: &str, fg: egui::Color32, bg: egui::Color32) {
    egui::Frame::none()
        .fill(bg)
        .stroke(egui::Stroke::new(1.0_f32, fg.gamma_multiply(0.45)))
        .rounding(egui::Rounding::same(99.0))
        .inner_margin(egui::Margin::symmetric(8.0, 2.5))
        .show(ui, |ui| {
            ui.label(egui::RichText::new(text).size(11.0).strong().color(fg));
        });
}

/// Vector status indicator dot painted directly (no raw Unicode circle glyph).
pub fn status_dot(ui: &mut egui::Ui, color: egui::Color32) {
    let (rect, _) = ui.allocate_exact_size(egui::vec2(10.0, 10.0), egui::Sense::hover());
    ui.painter().circle_filled(rect.center(), 3.8, color);
}

/// Crisp vector-painted icon button (uniform 1.5px stroke, zero raw Unicode glyphs).
pub fn icon_button(
    ui: &mut egui::Ui,
    icon: StudioIcon,
    label: Option<&str>,
    enabled: bool,
    tooltip: &str,
) -> egui::Response {
    let desired = if let Some(text) = label {
        egui::vec2(30.0 + (text.len() as f32) * 7.2, 26.0)
    } else {
        egui::vec2(26.0, 26.0)
    };
    let (rect, response) = ui.allocate_exact_size(
        desired,
        if enabled {
            egui::Sense::click()
        } else {
            egui::Sense::hover()
        },
    );
    let fill = if !enabled {
        BG_PANEL
    } else if response.is_pointer_button_down_on() {
        ACTIVE_BG
    } else if response.hovered() {
        BG_HOVER
    } else {
        BG_ELEVATED
    };
    let stroke_col = if !enabled {
        BORDER_SUBTLE
    } else if response.hovered() || response.has_focus() {
        ACCENT_COBALT
    } else {
        BORDER_SUBTLE
    };
    let fg = if enabled { TEXT_PRIMARY } else { TEXT_MUTED };

    let painter = ui.painter();
    painter.rect(
        rect,
        egui::Rounding::same(6.0),
        fill,
        egui::Stroke::new(1.0_f32, stroke_col),
    );
    let icon_center = if label.is_some() {
        egui::pos2(rect.left() + 14.0, rect.center().y)
    } else {
        rect.center()
    };
    paint_studio_icon(painter, icon_center, icon, fg);
    if let Some(text) = label {
        painter.text(
            egui::pos2(rect.left() + 24.0, rect.center().y),
            egui::Align2::LEFT_CENTER,
            text,
            egui::FontId::proportional(12.5),
            fg,
        );
    }
    response.on_hover_text(tooltip)
}

fn paint_studio_icon(
    painter: &egui::Painter,
    center: egui::Pos2,
    icon: StudioIcon,
    color: egui::Color32,
) {
    let stroke = egui::Stroke::new(1.5_f32, color);
    match icon {
        StudioIcon::Undo => {
            let p_tip = center + egui::vec2(-5.0, -1.5);
            painter.line_segment([p_tip, p_tip + egui::vec2(3.2, -3.0)], stroke);
            painter.line_segment([p_tip, p_tip + egui::vec2(3.2, 3.0)], stroke);
            painter.line_segment([p_tip, center + egui::vec2(2.5, -1.5)], stroke);
            painter.line_segment(
                [
                    center + egui::vec2(2.5, -1.5),
                    center + egui::vec2(4.8, 0.5),
                ],
                stroke,
            );
            painter.line_segment(
                [center + egui::vec2(4.8, 0.5), center + egui::vec2(4.8, 3.2)],
                stroke,
            );
            painter.line_segment(
                [center + egui::vec2(4.8, 3.2), center + egui::vec2(2.5, 4.6)],
                stroke,
            );
            painter.line_segment(
                [
                    center + egui::vec2(2.5, 4.6),
                    center + egui::vec2(-0.5, 4.6),
                ],
                stroke,
            );
        }
        StudioIcon::Redo => {
            let p_tip = center + egui::vec2(5.0, -1.5);
            painter.line_segment([p_tip, p_tip + egui::vec2(-3.2, -3.0)], stroke);
            painter.line_segment([p_tip, p_tip + egui::vec2(-3.2, 3.0)], stroke);
            painter.line_segment([p_tip, center + egui::vec2(-2.5, -1.5)], stroke);
            painter.line_segment(
                [
                    center + egui::vec2(-2.5, -1.5),
                    center + egui::vec2(-4.8, 0.5),
                ],
                stroke,
            );
            painter.line_segment(
                [
                    center + egui::vec2(-4.8, 0.5),
                    center + egui::vec2(-4.8, 3.2),
                ],
                stroke,
            );
            painter.line_segment(
                [
                    center + egui::vec2(-4.8, 3.2),
                    center + egui::vec2(-2.5, 4.6),
                ],
                stroke,
            );
            painter.line_segment(
                [
                    center + egui::vec2(-2.5, 4.6),
                    center + egui::vec2(0.5, 4.6),
                ],
                stroke,
            );
        }
        StudioIcon::ChevronLeft => {
            let tip = center + egui::vec2(-2.2, 0.0);
            painter.line_segment([tip + egui::vec2(4.0, -4.0), tip], stroke);
            painter.line_segment([tip, tip + egui::vec2(4.0, 4.0)], stroke);
        }
        StudioIcon::ChevronRight => {
            let tip = center + egui::vec2(2.2, 0.0);
            painter.line_segment([tip + egui::vec2(-4.0, -4.0), tip], stroke);
            painter.line_segment([tip, tip + egui::vec2(-4.0, 4.0)], stroke);
        }
        StudioIcon::Keyboard => {
            let kb = egui::Rect::from_center_size(center, egui::vec2(12.0, 8.0));
            painter.rect_stroke(kb, egui::Rounding::same(1.5), stroke);
            for dx in [-3.5_f32, -1.0, 1.5, 3.5] {
                painter.line_segment(
                    [
                        center + egui::vec2(dx, -1.5),
                        center + egui::vec2(dx + 0.8, -1.5),
                    ],
                    stroke,
                );
            }
            painter.line_segment(
                [
                    center + egui::vec2(-3.0, 1.6),
                    center + egui::vec2(3.0, 1.6),
                ],
                stroke,
            );
        }
    }
}

/// Full-viewport modal scrim that blocks background pointer interactions.
pub fn modal_backdrop(ctx: &egui::Context, id_salt: &str) -> bool {
    let screen = ctx.screen_rect();
    let mut clicked_outside = false;
    egui::Area::new(egui::Id::new(id_salt))
        .fixed_pos(screen.min)
        .order(egui::Order::Middle)
        .show(ctx, |ui| {
            let (rect, resp) = ui.allocate_exact_size(screen.size(), egui::Sense::click());
            ui.painter()
                .rect_filled(rect, egui::Rounding::ZERO, MODAL_SCRIM);
            if resp.clicked() {
                clicked_outside = true;
            }
        });
    clicked_outside
}

pub fn axis_input(
    ui: &mut egui::Ui,
    axis: usize,
    value: &mut f64,
    speed: f64,
    suffix: &str,
) -> bool {
    axis_input_with_label(ui, axis, None, value, speed, suffix, true)
}

pub fn axis_input_with_label(
    ui: &mut egui::Ui,
    axis: usize,
    custom_label: Option<&str>,
    value: &mut f64,
    speed: f64,
    suffix: &str,
    enabled: bool,
) -> bool {
    let (axis_code, color) = match axis {
        0 => ("X", AXIS_X),
        1 => ("Y", AXIS_Y),
        _ => ("Z", AXIS_Z),
    };
    let mut changed = false;
    ui.horizontal(|ui| {
        let chip_fg = if enabled { color } else { TEXT_MUTED };
        egui::Frame::none()
            .fill(if enabled {
                color.gamma_multiply(0.18)
            } else {
                BG_INPUT
            })
            .stroke(egui::Stroke::new(
                1.0_f32,
                if enabled {
                    color.gamma_multiply(0.55)
                } else {
                    BORDER_SUBTLE
                },
            ))
            .rounding(egui::Rounding::same(4.0))
            .inner_margin(egui::Margin::symmetric(5.0, 2.0))
            .show(ui, |ui| {
                ui.label(
                    egui::RichText::new(axis_code)
                        .monospace()
                        .strong()
                        .size(11.0)
                        .color(chip_fg),
                );
            });
        if let Some(label) = custom_label {
            ui.label(egui::RichText::new(label).size(11.5).color(if enabled {
                TEXT_SECONDARY
            } else {
                TEXT_MUTED
            }));
        }
        let resp = ui.add_enabled(
            enabled,
            egui::DragValue::new(value)
                .speed(speed)
                .max_decimals(4)
                .suffix(suffix),
        );
        changed = resp.changed();
    });
    changed
}
