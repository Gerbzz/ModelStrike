<p align="center">
  <a href="https://gerbzz.github.io/ModelStrike/"><strong>ModelStrike website</strong></a>
  &nbsp; · &nbsp; <a href="https://github.com/Gerbzz/ModelStrike/releases/latest">Windows download</a>
  &nbsp; · &nbsp; <a href="https://gerbzz.github.io/ModelStrike/#ch-timeline">Gallery</a>
</p>

<p align="center">
  <img src="docs/branding/ModelStrike-website.webp" alt="ModelStrike v2 instant-recognition logo" width="144" height="144" />
</p>

<h1 align="center">ModelStrike</h1>

<p align="center">
  <strong>Precision 3D triangle-mesh and static prop authoring studio in native Rust, with a deterministic CLI and offline Web 3D workbench.</strong>
</p>

<p align="center">
  Native Rust (eframe/egui) &nbsp; · &nbsp; Windows x64 &nbsp; · &nbsp; <a href="https://github.com/Gerbzz/ModelStrike/releases/latest">v0.1.1 Release</a> &nbsp; · &nbsp; <a href=".github/workflows/release-windows.yml">Windows CI &amp; Signing</a> &nbsp; · &nbsp; <a href="ATTRIBUTION.md">Attribution</a>
</p>

<p align="center">
  <a href="https://gerbzz.github.io/ModelStrike/"><img src="docs/assets/modelstrike-studio.png" width="100%" alt="ModelStrike 2026 PWDS Strike Dark-Studio 3D Prop Authoring Workbench showing multi-object tactical crate assembly, 3-point PBR lit + wireframe viewport, reference ground grid, +N surface normal indicator, Scene Outliner, and Studio Inspector" /></a>
</p>

<p align="center">
  <img src="docs/assets/modelstrike-overview.svg" alt="Sculpt parametric triangle meshes, apply PBR materials and floor alignment, and export validated glTF 2.0 or OBJ props." width="100%" />
</p>

## Quick Start

1. Download [`ModelStrike-windows-x64.zip`](https://github.com/Gerbzz/ModelStrike/releases/latest), verify its SHA-256 digest against `ModelStrike-windows-x64.zip.sha256`, and extract it.
2. Launch **`ModelStrike.exe`** to open the native Rust 3D Mesh Studio and OBJ Batch Utility, or open **`web/index.html`** offline in any browser for the portable Dark-Studio 3D workbench.
3. Add any of the 6 metre-scale primitives (**Cube**, **Cylinder**, **Sphere**, **Cone**, **Torus**, **Plane**) or import a static **`.obj`**, **`.gltf`**, or **`.glb`** asset.
4. Orbit (`Left-Drag`), pan (`Right`/`Shift-Drag`), zoom (`Scroll`), toggle perspective/orthographic (`5`), cycle shading (`Z`), snap props to **`Y = 0`**, tune **PBR metallic-roughness** presets, and export validated **`.glb`** or **`.obj`** geometry.

> Every save validates and rereads a temporary **`.mstrike`** archive before no-clobber persistence, retaining a **`.previous.mstrike`** backup sibling. Invalid concave, nonplanar, self-intersecting, or float32-collapsed OBJ polygons are rejected rather than silently corrupted.

## Workspace & Renderer Gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/modelstrike-studio.png"><img src="docs/assets/modelstrike-studio.png" width="100%" alt="ModelStrike 2026 Dark-Studio 3D Prop Workbench showing multi-object tactical crate assembly, 3-point PBR lit plus wireframe viewport, ground grid, +N face normal, Scene Outliner, and Studio Inspector" /></a>
      <br/><strong>2026 Dark-Studio 3D Prop Workbench</strong><br/>
      Multi-object tactical crate scene with 3-point PBR shading (<code>Lit + Wire</code>, <code>Studio Lit</code>, <code>Clay</code>, <code>Wireframe</code>), clickable <code>XYZ</code> gizmo, <code>+N</code> face-extrusion indicator, PBR material presets (<code>Strike</code>, <code>Titanium</code>, <code>Polymer</code>, <code>Concrete</code>, <code>Brass</code>), and live metres + Valve Source 2 Hammer unit bounds (<code>1 m ≈ 39.37 hu</code>).
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/modelstrike-mesh-editor.png"><img src="docs/assets/modelstrike-mesh-editor.png" width="100%" alt="Native Rust eframe/egui mesh editor renderer capture showing synthetic-cuboid.mstrike with isometric wireframe, selected Vertex 2, metre bounds, and RGBA base color controls" /></a>
      <br/><strong>Native <code>eframe</code>/<code>egui</code> Renderer Capture</strong><br/>
      Unedited 1280 × 820 capture from <a href="src/bin/modelstrike-capture.rs"><code>modelstrike-capture</code></a> loading <a href="docs/screenshots/fixtures/synthetic-cuboid.mstrike"><code>synthetic-cuboid.mstrike</code></a> with selected Vertex 2, isometric wireframe, metre bounds, and RGBA base color. See <a href="docs/screenshots/README.md">capture provenance</a> for commit and binary hashes.
    </td>
  </tr>
</table>

## Scope & Architectural Boundary

ModelStrike *(formerly discussed under the working name BlendStrike; this repository remains `Gerbzz/ModelStrike`)* is a bounded, precision **3D triangle-mesh and static prop authoring studio** built in first-party Rust (`edition = "2024"`, MSRV `1.95`).

- **What it ships today:** Native Rust `eframe`/`egui` 3D Prop Studio and OBJ Batch Utility, portable zero-dependency Web 3D workbench (`web/`), deterministic `modelstrike-cli.exe`, hashed `.mstrike` v1 archives with 100-step session undo/redo, 6 parametric primitives, vertex edits, triangle inset/extrude along `+N`, PBR metallic-roughness slots, `Snap Floor (Y=0)` / `Center Origin` grounding, and strict float32-verified `.obj` / `.glb` / `.gltf` 2.0 export.
- **Explicit boundaries:** As documented in [`docs/SOURCE_MIGRATION_BOUNDARY.md`](docs/SOURCE_MIGRATION_BOUNDARY.md), no full Blender source foundation has been adopted. ModelStrike does **not** import or export `.vmdl`, compile Source 2 assets, rig/animate characters, perform general n-gon/manifold repair, or replace a full Blender suite. Linux and macOS targets remain unverified.

## Development & CLI Reference

<details>
<summary><strong>Workspace guide</strong> · Rust engine modules, portable Web workbench, and document formats</summary>

| Path / Format | Responsibility |
| --- | --- |
| [`src/lib.rs`](src/lib.rs), [`src/mesh.rs`](src/mesh.rs) | Non-destructive Wavefront OBJ validator (rejects zero-area, concave, nonplanar, self-intersecting, and float32-collapsed polygons up to 1,024 corners), reference cube generator, and coordinate transformer. |
| [`src/project.rs`](src/project.rs) | Versioned JSON transform projects bound to source OBJ files by SHA-256 hash; keeps controls recoverable while blocking exports if a source file changes. |
| [`src/editor.rs`](src/editor.rs) | Editable `.mstrike` v1 two-entry hashed ZIP archive engine, 100-step undo/redo `EditSession`, 6 primitives, vertex moves, `+N` triangle inset/extrude, floor/origin alignment, and PBR material slots. |
| [`src/viewport_math.rs`](src/viewport_math.rs) | Pure-Rust perspective/orthographic orbit-pan-zoom camera math, `1`/`3`/`7`/`0` presets, 3-point studio PBR lighting, and 2D triangle picking. |
| [`src/ui.rs`](src/ui.rs), [`src/ui/`](src/ui) | Native `eframe`/`egui` 0.30 Dark-Studio 3D Prop Studio (`theme.rs`, `viewport.rs`, `mesh.rs`) and OBJ Batch Utility. |
| [`src/bin/modelstrike-ui.rs`](src/bin/modelstrike-ui.rs) & [`src/main.rs`](src/main.rs) | Packaged Windows GUI (`ModelStrike.exe`) and deterministic headless CLI (`modelstrike-cli.exe`). |
| [`src/bin/modelstrike-capture.rs`](src/bin/modelstrike-capture.rs) | Automated native `egui` frame-capture binary for deterministic renderer checks. |
| [`web/`](web/index.html) | Zero-dependency offline Web Dark-Studio 3D workbench mirroring camera presets, 3-point PBR shading, multi-object outliner, and glTF 2.0 / OBJ export. |
| [`vendor/effectcraft/`](vendor/effectcraft) | Pinned MIT OR Apache-2.0 `effectcraft-model` and `effectcraft-geom` donor crates (`4b58cd2eb733bdc7ad39161e93dd8e2ff4af6416`). |

| File | Role |
| --- | --- |
| Source `.obj` | Existing mesh or a ModelStrike-generated reference cube |
| Inspection report `.json` | Geometry counts, bounds, warnings, and SHA-256 source fingerprint |
| Transform project `.json` | Source reference and hash plus translation and uniform scale controls |
| Editable `.mstrike` | Hashed, versioned triangle-mesh document (retains `.previous.mstrike` on repeat saves) |
| Mesh export `.glb` / `.gltf` / `.obj` | Separate float32-verified static triangulated output (GLB preserves `pbrMetallicRoughness` factors; OBJ writes geometry without `.mtl`) |

</details>

<details>
<summary><strong>Build, test, and headless CLI commands on Windows</strong></summary>

Requires Windows x64, Rust `1.95+` (`edition = "2024"`), Node.js `20+` (for Web Studio tests), and optionally Python `3.12` + `Pillow` (for standalone branding verification).

```powershell
# Run full Rust unit, geometry, CLI, and headless native-UI test suite
cargo test --locked --features native-ui

# Run Web Dark-Studio functional, glTF/OBJ export, branding SHA-256, and contract tests
node --check web/studio.js
node --test tests/web_studio_test.mjs

# Optional Python approved-logo contract check
python scripts/check_approved_branding.py

# Build release GUI and CLI binaries, or launch the studio
cargo build --locked --release --features native-ui --bin modelstrike-ui --bin modelstrike
cargo run --locked --features native-ui --bin modelstrike-ui
```

Deterministic headless CLI commands:

```powershell
cargo run --locked --bin modelstrike -- inspect <source.obj> <new-report.json>
cargo run --locked --bin modelstrike -- new-cube <edge> <new-cube.obj>
cargo run --locked --bin modelstrike -- transform <source.obj> <new-output.obj> <dx> <dy> <dz> <scale>
cargo run --locked --bin modelstrike -- mesh-new cube 1 0.8 0.6 <new.mstrike>
cargo run --locked --bin modelstrike -- mesh-import <source.obj> <new.mstrike> 1
cargo run --locked --bin modelstrike -- mesh-move-vertex <in.mstrike> <new.mstrike> <vertex-id> <x> <y> <z>
cargo run --locked --bin modelstrike -- mesh-set-color <in.mstrike> <new.mstrike> <object-id> <r> <g> <b>
cargo run --locked --bin modelstrike -- mesh-set-pbr <in.mstrike> <new.mstrike> <object-id> <r> <g> <b> <metallic> <roughness>
cargo run --locked --bin modelstrike -- mesh-center <in.mstrike> <new.mstrike> <object-id>
cargo run --locked --bin modelstrike -- mesh-floor <in.mstrike> <new.mstrike> <object-id>
cargo run --locked --bin modelstrike -- mesh-inset-raise-face <in.mstrike> <new.mstrike> <face-id> <inset-fraction> <raise-metres>
cargo run --locked --bin modelstrike -- mesh-export-glb <in.mstrike> <new.glb>
cargo run --locked --bin modelstrike -- mesh-export-obj <in.mstrike> <new.obj>
```

Verify a downloaded release archive in PowerShell:

```powershell
Get-FileHash .\ModelStrike-windows-x64.zip -Algorithm SHA256
```

</details>

## Licensing, Attribution & Release Verification

This repository grants no public license for its first-party project source. Vendored [EffectCraft source and synthetic test fixtures](ATTRIBUTION.md) retain their MIT OR Apache-2.0 licensing and upstream notices in `vendor/effectcraft/`. Other third-party crates retain their own licenses.

Official Windows x64 builds run on GitHub-hosted runners via [`.github/workflows/release-windows.yml`](.github/workflows/release-windows.yml), publishing `ModelStrike-windows-x64.zip`, `ModelStrike-windows-x64.zip.sha256`, and `build-manifest.json` with standardized Azure Artifact Signing pipeline support. See [`PROJECT.md`](PROJECT.md) for packaging and Strike Launcher metadata (`strike-app.json`).

### PWDS brand artwork

<p align="left">
  <a href="https://prowebdevsolutions.com"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/branding/PWDS-logo-orange.svg">
    <img src="assets/branding/PWDS-logo.png" alt="PWDS company logo" width="120">
  </picture></a>
</p>

The company mark is the existing [official PWDS logo](https://github.com/Gerbzz/PWDS-Website/blob/main/public/prowebdevsolutions-logo.png), with the [official orange display asset](https://prowebdevsolutions.com/images/prowebdevsolutions-logo-orange.svg) for dark backgrounds. Any app logo above remains the original Strike suite artwork.
