# ModelStrike renderer capture provenance

`modelstrike-mesh-editor.png` and `native-*.png` are unedited captures from the running native `eframe`/`egui` renderer (`modelstrike-capture`), and `web-*.png` / `../assets/modelstrike-studio.png` are unedited headless Chromium captures from `tests/e2e_web_smoke.mjs`.

## Round 2 Impeccable Cobalt-Slate Studio Captures (2026-12-29)

- **Native desktop (`modelstrike-capture`)**:
  - `docs/assets/modelstrike-mesh-editor.png` & `docs/screenshots/modelstrike-mesh-editor.png` (`1280 × 820`, `fixtures/synthetic-cuboid.mstrike`, `vertex:2`, all 4 cards + live `float32 GLB OK` above the fold)
  - `docs/screenshots/native-studio-showcase-1280x820.png` (`1280 × 820`, multi-object tactical crate showcase with 1-row toolbar, swatch-dot PBR chips, `+N` normal arrow, Hammer-unit scale datum bar, and Card 4 above the fold)
  - `docs/screenshots/native-studio-min-980x640.png` (`980 × 640`, minimum window size verifying 2-row toolbar with zero trailing dividers & zero clipping)
  - `docs/screenshots/native-empty-state-1280x820.png` (`1280 × 820`, empty state & locked-axis primitive builder with uniform disabled ribbon styling)
  - `docs/screenshots/native-obj-empty-1280x820.png` (`1280 × 820`, OBJ Batch Utility empty state with wired `Open Source OBJ…` & `Open Transform Project…`)
  - `docs/screenshots/native-obj-utility-1280x820.png` (`1280 × 820`, OBJ Batch Utility with live translation/scale 3D preview, `OBJ Preview` HUD, aligned path pickers, SHA-256 fingerprint, and above-the-fold CTA)
- **Portable Web Studio (`tests/e2e_web_smoke.mjs` with `CAPTURE_SCREENSHOTS=1`)**:
  - `docs/assets/modelstrike-studio.png`, `docs/screenshots/modelstrike-studio-2026.png`, & `docs/screenshots/web-studio-1440x900.png` (`1440 × 900`)
  - `docs/screenshots/web-studio-1024x768.png` (`1024 × 768` clean compact showcase viewport)
  - `docs/screenshots/web-empty-state-1440x900.png` (`1440 × 900` empty scene with disabled mesh controls, hidden viewport toolbar, and Custom Primitive Builder)
  - `docs/screenshots/web-obj-utility-1440x900.png` (`1440 × 900` OBJ Batch Utility with isolated header, live interactive 3D OBJ preview, structured metrics, copyable SHA-256, and promoted Strike Orange CTA)
  - `docs/screenshots/web-shortcuts-dialog.png` (`1440 × 900` native `<dialog>` keyboard controls overlay)

## Historical Baseline (2026-10-15)

`modelstrike-mesh-editor.png` was originally captured at commit [`39244ec15166ab5587727262ff415bcb534e0def`](https://github.com/Gerbzz/ModelStrike/commit/39244ec15166ab5587727262ff415bcb534e0def) and superseded by the Cobalt-Slate studio captures above.
- Host and date: Office PC, 2026-10-15 UTC. Cargo 1.97.1 and rustc 1.97.1.
- Build: offline and single job, with debug symbols and incremental compilation disabled. The capture target was rebuilt from `39244ec` using cached dependencies. C: had 22.32 GiB free before the initial build and 21.09 GiB after the fix and recapture, within the 6 GiB build-growth budget.
- Rebuilt `modelstrike-capture.exe` SHA-256: `adb6e5145411bc86e4f8ad51e56175d483221cb380e51aa2d9ac7edce47f5b13`.
- The unchanged fixture-generating `modelstrike.exe` was built from source commit `605ae71e6cf89da490a393a7d5de2bf09ac5c6d3`; SHA-256: `a2ece9a3a92678784b3e5fa92321f98aa54ca256fbe4fd1d7553904bbefbdce4`.
- [Synthetic cuboid fixture](fixtures/synthetic-cuboid.mstrike) SHA-256: `28c1622f43631f408252145959f906e23165b17cdfb3bafd108eb196df5db11e`. It contains one object, 12 triangles, and bounds X -0.5 to 0.5, Y -0.4 to 0.4, Z -0.3 to 0.3 metres; the first-party CLI created it without outside assets.
- [Captured PNG](modelstrike-mesh-editor.png) SHA-256: `d271e981fc3c30920192e0bae2aa09d8e338a7ee936fdc9ac83b34896e5957a4`.

Commands run from the repository root. The fixture and CLI were built at `605ae71`; the final capture target was rebuilt after the layout fix at `39244ec`:

```powershell
$env:CARGO_PROFILE_DEV_DEBUG='0'
$env:CARGO_INCREMENTAL='0'
cargo build --locked --offline --features native-ui --bin modelstrike-capture --bin modelstrike -j 1
.\target\debug\modelstrike.exe mesh-new cube 1 0.8 0.6 docs\screenshots\fixtures\synthetic-cuboid.mstrike
.\target\debug\modelstrike.exe mesh-info docs\screenshots\fixtures\synthetic-cuboid.mstrike
# At source commit 39244ec, after its regression test passed:
cargo build --locked --offline --features native-ui --bin modelstrike-capture -j 1
.\target\debug\modelstrike-capture.exe docs\screenshots\fixtures\synthetic-cuboid.mstrike target\fixed-capture.png vertex:2
Copy-Item -LiteralPath target\fixed-capture.png -Destination docs\screenshots\modelstrike-mesh-editor.png -Force
```

The screenshot visibly shows the mesh editor, the full isometric wireframe within its preview, selected vertex 2, bounds, and properties. A headless egui regression first reproduced the old preview bottom at y=812 in an 820-pixel window; after the panel-order fix it passed. The full native-feature suite passed 41 tests with `TEMP` and `TMP` set to a writable `target/test-tmp` directory. The default sandbox temp location caused unrelated file-writing tests to fail with access denied before that targeted rerun. The capture does not exercise pointer input, native file dialogs, editing commands, save/reopen interaction, exports, accessibility, other window sizes, or installation.
