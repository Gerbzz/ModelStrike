import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const sha256 = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, file))).digest("hex");

test("approved branding assets and runtime bindings remain exact", () => {
  const EXPECTED_PNG = "3d6338d9e314369ffe04da23036ef923684f53377e350a36fcd910d26d6f6d83";
  const EXPECTED_WEBP = "037027d2122253231dceef3b46ae2b34a635c56515d88073dbd920709a4ee152";

  assert.equal(sha256("assets/branding/ModelStrike.png"), EXPECTED_PNG);
  assert.equal(sha256("docs/branding/ModelStrike-website.webp"), EXPECTED_WEBP);

  const provenance = JSON.parse(
    fs.readFileSync(path.join(ROOT, "assets/branding/provenance.json"), "utf8")
  );
  assert.equal(provenance.sha256, EXPECTED_PNG);

  const rgbaStat = fs.statSync(path.join(ROOT, "assets/branding/ModelStrike-128.rgba"));
  assert.equal(rgbaStat.size, 128 * 128 * 4);

  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.ok(readme.includes('src="docs/branding/ModelStrike-website.webp"'));

  const uiBin = fs.readFileSync(path.join(ROOT, "src/bin/modelstrike-ui.rs"), "utf8");
  assert.ok(uiBin.includes("ModelStrike-128.rgba"));
});

test("2026 dark-studio design tokens and UI structure are present in both native Rust and web studio", () => {
  const themeRs = fs.readFileSync(path.join(ROOT, "src/ui/theme.rs"), "utf8");
  assert.ok(themeRs.includes("from_rgb(17, 19, 24)"), "native chrome #111318");
  assert.ok(themeRs.includes("from_rgb(24, 27, 34)"), "native panel #181b22");
  assert.ok(themeRs.includes("from_rgb(249, 115, 22)"), "native Strike orange #f97316");

  const css = fs.readFileSync(path.join(ROOT, "web/studio.css"), "utf8");
  assert.ok(css.includes("--bg-chrome: #111318"));
  assert.ok(css.includes("--bg-panel: #181b22"));
  assert.ok(css.includes("--accent-strike: #f97316"));

  const html = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  assert.ok(html.includes("../assets/branding/ModelStrike.png"));
  assert.ok(!/lorem ipsum/i.test(html));

  const js = fs.readFileSync(path.join(ROOT, "web/studio.js"), "utf8");
  assert.ok(js.includes("exportGltfJson"));
  assert.ok(js.includes("exportWavefrontObj"));
  assert.ok(js.includes("insetRaiseTriangle"));
  assert.ok(js.includes("snapObjectFloor"));
});
