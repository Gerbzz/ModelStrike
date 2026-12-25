# PROJECT.md — ModelStrike

- **Application:** ModelStrike *(formerly BlendStrike)*
- **Repository:** `Gerbzz/ModelStrike`
- **Suite:** PWDS Strike Suite (`com.pwds.modelstrike`, Bucket B Custom Application)
- **UI Theme:** PWDS 2026 Dark-Studio (`pwds-dark-studio`)
- **Stack:** First-party Rust (`edition = "2024"`, MSRV `1.95`, `eframe` / `egui` `0.30`) + zero-dependency portable Web 3D Studio Workbench (`web/`)

---

## 1. Scope & Architectural Boundary

ModelStrike is a bounded, precision **3D triangle-mesh and static prop authoring studio** built in first-party Rust for inspecting, reshaping, floor-aligning, and exporting static `.obj` and `.glb` / `.gltf` 2.0 prop geometry (`+Y` up, metre scale with live Valve Source 2 Hammer unit conversion `1 m ≈ 39.3700787 hu`).

As recorded in [`README.md`](README.md) and [`docs/SOURCE_MIGRATION_BOUNDARY.md`](docs/SOURCE_MIGRATION_BOUNDARY.md), this repository ships the preserved Rust triangle-mesh studio and OBJ transform pipeline rather than a full Blender source fork or `.vmdl` Source 2 model compiler. All geometry mutations enforce strict float32 representation bounds and non-clobber persistence so source prop files are never silently corrupted.

---

## 2. Repository Architecture

| Module / Path | Responsibility |
| --- | --- |
| `src/lib.rs`, `src/mesh.rs` | Non-destructive Wavefront OBJ validator (rejects zero-area, concave, nonplanar, self-intersecting, and float32-collapsed faces), reference cube generator, and coordinate transformer. |
| `src/project.rs` | Versioned JSON transform projects bound to source OBJ files by SHA-256 fingerprint; preserves saved controls while blocking mismatched exports if a source file changes. |
| `src/editor.rs` | Editable `.mstrike` v1 archive engine (two-entry SHA-256-verified ZIP container with `.previous.mstrike` revision retention, 100-step undo/redo `EditSession`, 6 parametric primitives, vertex edits, triangle inset/extrude along `+N`, floor snap, origin centering, and PBR metallic-roughness slots). |
| `src/viewport_math.rs` | Shared 3D perspective/orthographic orbit-pan-zoom camera math, `1`/`3`/`7`/`0` view presets, 3-point studio PBR lighting (`Lit + Wire`, `Studio Lit`, `Clay`, `Wireframe`), and 2D triangle picking. |
| `src/ui.rs`, `src/ui/{theme,viewport,mesh}.rs` | Native desktop `eframe`/`egui` 3D Prop Authoring Studio and OBJ Batch Utility workspaces. |
| `src/bin/modelstrike-ui.rs` | Native Windows GUI desktop entry point (`ModelStrike.exe` in packaged releases, embedding approved `assets/branding/ModelStrike-128.rgba`). |
| `src/main.rs` | Deterministic headless CLI (`modelstrike` / `modelstrike-cli.exe`) for automated inspection, `.mstrike` authoring, PBR assignment, and `.obj` / `.glb` export. |
| `src/bin/modelstrike-capture.rs` | Automated native `egui` frame-capture binary for deterministic renderer verification. |
| `web/index.html`, `web/studio.{css,js}` | Zero-dependency portable Web / WebView Dark-Studio 3D workbench mirroring the native viewport camera, 3-point PBR shader, multi-object outliner, and glTF 2.0 / OBJ exporters. |
| `vendor/effectcraft/{model,geom}` | Vendored MIT / Apache-2.0 geometry and glTF/OBJ interchange donor crates from EffectCraft `4b58cd2eb733bdc7ad39161e93dd8e2ff4af6416` (see [`ATTRIBUTION.md`](ATTRIBUTION.md)). |

---

## 3. 2026 PWDS Dark-Studio UI Modernization

Both the native Rust `eframe`/`egui` desktop interface and the portable `web/` workbench implement the unified **PWDS Strike 2026 Dark-Studio** visual system:

- **Surface Hierarchy & Accent Tokens:** `#111318` primary window chrome and telemetry bars, `#181b22` resizable Scene Outliner and Studio Inspector panels, `#20242e` elevated studio cards, `#0c0e13` deep optical 3D viewport canvas, `#f1f5f9` high-contrast foreground text, and `#f97316` Strike Orange primary actions/selection highlights.
- **Interactive 3D Shaded Viewport:** Perspective and orthographic camera (`Left-Drag` orbit, `Right/Shift-Drag` pan, `Scroll` zoom, `F` frame bounds, `1`/`3`/`7`/`0` presets, `5` projection toggle, `Z` shading cycle), 3-point studio PBR lighting with back-face culling, `Y = 0` reference ground grid (`G`), 3D bounds cage, clickable `XYZ` orientation gizmo, and `+N` outward surface-normal extrusion indicator.
- **Parametric Primitives & Prop Grounding:** Six metre-scale primitives (`Cube`, `Cylinder`, `Sphere`, `Cone`, `Torus`, `Plane`), undoable `Snap Floor (Y=0)` and `Center Origin` grounding actions, object translation/uniform scale, and real-time metre + Hammer unit (`hu`) dimension readouts.
- **PBR Metallic-Roughness Materials:** Five one-click studio surface presets (`Strike`, `Titanium`, `Polymer`, `Concrete`, `Brass`) plus custom RGBA albedo, metallic (`0..1`), and roughness (`0.04..1`) controls round-tripping cleanly to glTF 2.0 `pbrMetallicRoughness`.
- **Searchable, Paged Scene Outliner:** Multi-object hierarchy list with live material swatches and a filtered, paged vertex/triangle component browser (`V` / `T` modes).

---

## 4. Local Development & QA Verification

### Prerequisites

- **Rust:** `1.95+` (`edition = "2024"`, `x86_64-pc-windows-msvc` on Windows)
- **Node.js:** `20+` (for Web Dark-Studio functional & metadata tests)
- **Python:** `3.12` with `Pillow==12.3.0` (optional, for standalone Pillow branding verification; SHA-256 asset checks also run under Node)

### Build & Test Commands

```powershell
# Run full Rust unit, geometry, CLI, and headless native-UI test suite
cargo test --locked --features native-ui

# Run Web Dark-Studio functional, glTF/OBJ export, branding SHA-256, and metadata tests
node --check web/studio.js
node --test tests/web_studio_test.mjs

# Optional Python approved-logo contract check
python scripts/check_approved_branding.py

# Build release GUI and CLI binaries
cargo build --locked --release --features native-ui --bin modelstrike-ui --bin modelstrike

# Launch the native 3D Prop Authoring Studio
cargo run --locked --features native-ui --bin modelstrike-ui
```

---

## 5. Windows Release Packaging & Launcher Integration

[`strike-app.json`](strike-app.json) defines canonical metadata for **PWDS Strike Launcher** discovery (`id: "modelstrike"`, `repo: "Gerbzz/ModelStrike"`, `binary_name: "ModelStrike.exe"`, `portable_zip_pattern: "ModelStrike-windows-x64.zip"`, `appdata_dir: "%APPDATA%\\ModelStrike"`).

[`.github/workflows/release-windows.yml`](.github/workflows/release-windows.yml) runs on `windows-latest` via `workflow_dispatch` and `v*` version tags:

1. Verifies the approved nautilus branding assets, Web Dark-Studio test suite, and full Rust `--features native-ui` test suite.
2. Compiles locked release binaries (`modelstrike-ui.exe` and `modelstrike.exe`) and runs CLI `.mstrike` → `.glb` smoke verification.
3. Packages `ModelStrike-windows-x64.zip` containing:
   - `ModelStrike.exe` — primary native Windows GUI studio executable (auto-detected by PWDS Strike Launcher)
   - `modelstrike-cli.exe` — deterministic headless mesh/OBJ/GLB CLI
   - `web/` + `assets/branding/ModelStrike.png` — portable offline Web Dark-Studio 3D workbench
   - `strike-app.json`, `build-manifest.json` (SHA-256 checksums, version, commit, and file inventory), `ATTRIBUTION.md`, `PROJECT.md`, and `README.md`
4. Uploads the `ModelStrike-windows-x64` workflow artifact and publishes the ZIP, `build-manifest.json`, and `.sha256` digest to GitHub Releases on `v*` tags.
