import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const sha256 = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, file))).digest("hex");

function hexLuminance(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(fgHex, bgHex) {
  const l1 = hexLuminance(fgHex);
  const l2 = hexLuminance(bgHex);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test("approved branding assets and runtime bindings remain exact", () => {
  const EXPECTED_PNG = "fb549d8104217ad0d06bc53982202757719d5da250421757f237af8f62d7535b";
  const EXPECTED_WEBP = "97c1feb3c70e76127f635707c6146889063783209998c59d8c8ed866c5f4df78";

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
  assert.ok(uiBin.includes('windows_subsystem = "windows"'));
});

test("2026 cobalt-slate dark-studio design tokens and WCAG AA contrast hold across native Rust and web studio", () => {
  const themeRs = fs.readFileSync(path.join(ROOT, "src/ui/theme.rs"), "utf8");
  assert.ok(themeRs.includes("from_rgb(14, 21, 37)"), "native chrome #0e1525");
  assert.ok(themeRs.includes("from_rgb(19, 26, 40)"), "native panel #131a28");
  assert.ok(themeRs.includes("from_rgb(10, 14, 23)"), "native viewport #0a0e17");
  assert.ok(themeRs.includes("from_rgb(249, 115, 22)"), "native Strike orange #f97316");
  assert.ok(themeRs.includes("from_rgb(29, 53, 92)"), "native cobalt selection #1d355c");
  assert.ok(
    !themeRs.includes("visuals.selection.bg_fill = ACCENT_STRIKE"),
    "native selection must never pair white text on solid Strike Orange (2.80:1 fail)"
  );

  const css = fs.readFileSync(path.join(ROOT, "web/studio.css"), "utf8");
  assert.ok(css.includes("--bg-chrome: #0e1525"));
  assert.ok(css.includes("--bg-panel: #131a28"));
  assert.ok(css.includes("--bg-viewport: #0a0e17"));
  assert.ok(css.includes("--accent-strike: #f97316"));
  assert.ok(css.includes("--text-muted: #92a4c0"));
  assert.ok(css.includes("grid-row: 2 / 4"), "OBJ Batch Utility must span rows 2-3 explicitly");

  // WCAG AA >= 4.5:1 contrast ratios across EVERY foreground/background pair (including muted & axes!)
  assert.ok(contrastRatio("#f1f5fb", "#0e1525") >= 14.0, "primary text on chrome");
  assert.ok(contrastRatio("#f1f5fb", "#131a28") >= 13.0, "primary text on panel");
  assert.ok(contrastRatio("#b6c5dc", "#1b2436") >= 7.5, "secondary text on elevated card");
  assert.ok(contrastRatio("#92a4c0", "#1b2436") >= 5.0, "muted text on elevated card (>=4.5:1)");
  assert.ok(contrastRatio("#92a4c0", "#243047") >= 4.6, "muted text on hover (>=4.5:1)");
  assert.ok(contrastRatio("#140c06", "#f97316") >= 6.5, "dark ink on Strike orange primary button");
  assert.ok(contrastRatio("#f1f5fb", "#1d355c") >= 10.0, "primary text on cobalt selection");
  assert.ok(contrastRatio("#ff7a7a", "#1b2436") >= 5.0, "Axis X label contrast (>=4.5:1)");
  assert.ok(contrastRatio("#4ade80", "#1b2436") >= 8.0, "Axis Y label contrast (>=4.5:1)");
  assert.ok(contrastRatio("#6cb0ff", "#1b2436") >= 6.0, "Axis Z label contrast (>=4.5:1)");

  const html = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  assert.ok(html.includes("../assets/branding/ModelStrike.png"));
  assert.ok(!html.includes("3D PROP AUTHORING STUDIO"), "banned kicker pill must be removed");
  assert.ok(!html.includes("GLB Fidelity Verified"), "hardcoded fake GLB badge must be removed");
  assert.ok(!/lorem ipsum/i.test(html));
});

function createStudioHarness() {
  const html = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  const script = fs.readFileSync(path.join(ROOT, "web/studio.js"), "utf8");

  const elementsById = new Map();
  const allElements = [];
  const downloads = [];

  class FakeClassList {
    constructor(el, initial = "") {
      this.el = el;
      this.set = new Set(initial.split(/\s+/).filter(Boolean));
    }
    add(...names) {
      names.forEach((n) => this.set.add(n));
    }
    remove(...names) {
      names.forEach((n) => this.set.delete(n));
    }
    toggle(name, force) {
      const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
      if (shouldAdd) this.set.add(name);
      else this.set.delete(name);
      return shouldAdd;
    }
    contains(name) {
      return this.set.has(name);
    }
    toString() {
      return [...this.set].join(" ");
    }
  }

  class FakeElement {
    constructor(tag = "div", attrs = {}) {
      this.tagName = tag.toUpperCase();
      this.id = attrs.id || "";
      this.dataset = {};
      for (const [k, v] of Object.entries(attrs)) {
        if (k.startsWith("data-")) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          this.dataset[camel] = v;
        }
      }
      this.value = attrs.value ?? "";
      this.hidden = "hidden" in attrs;
      this.disabled = false;
      this.textContent = "";
      this._innerHTML = "";
      this.style = {};
      this.children = [];
      this.listeners = new Map();
      this._classList = new FakeClassList(this, attrs.class || "");
      this.clientWidth = 860;
      this.clientHeight = 760;
      this.width = 860;
      this.height = 760;
      allElements.push(this);
      if (this.id) elementsById.set(this.id, this);
    }
    get className() {
      return this._classList.toString();
    }
    set className(val) {
      this._classList = new FakeClassList(this, val);
    }
    get classList() {
      return this._classList;
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(val) {
      this._innerHTML = String(val);
      if (val === "") this.children = [];
    }
    appendChild(child) {
      this.children.push(child);
      if (child && typeof child.textContent === "string") {
        this.textContent += child.textContent;
      }
      return child;
    }
    setAttribute(name, val) {
      this[name] = val;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    click() {
      if (this.tagName === "A" && this.download) {
        downloads.push({ filename: this.download, href: this.href });
      }
      const fns = this.listeners.get("click") || [];
      for (const fn of fns) fn({ currentTarget: this, target: this, preventDefault() {} });
    }
    matches() {
      return false;
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
    }
    setPointerCapture() {}
    getContext() {
      return {
        save() {},
        restore() {},
        scale() {},
        createRadialGradient() {
          return { addColorStop() {} };
        },
        fillRect() {},
        rect() {},
        roundRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        stroke() {},
        fill() {},
        arc() {},
        fillText() {},
      };
    }
    contains() {
      return false;
    }
    focus() {}
  }

  // Parse IDs and data-* elements from web/index.html
  const tagRegex = /<([a-zA-Z0-9]+)\s+([^>]+)>/g;
  let match;
  while ((match = tagRegex.exec(html)) !== null) {
    const [, tag, attrStr] = match;
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
    let am;
    while ((am = attrRegex.exec(attrStr)) !== null) {
      attrs[am[1]] = am[2] ?? "";
    }
    if (attrs.id || Object.keys(attrs).some((k) => k.startsWith("data-")) || attrs.class?.includes("ws-tab") || attrs.class?.includes("prim-chip")) {
      new FakeElement(tag, attrs);
    }
  }

  const blobStore = new Map();
  let blobSeq = 0;

  const documentMock = {
    getElementById(id) {
      if (!elementsById.has(id)) {
        return new FakeElement("div", { id });
      }
      return elementsById.get(id);
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    createTextNode(text) {
      return { textContent: String(text) };
    },
    querySelectorAll(selector) {
      if (selector === "[data-cam]") return allElements.filter((e) => e.dataset.cam);
      if (selector === "[data-shade]") return allElements.filter((e) => e.dataset.shade);
      if (selector === "[data-quick-prim]") return allElements.filter((e) => e.dataset.quickPrim);
      if (selector === "[data-preset]") return allElements.filter((e) => e.dataset.preset);
      if (selector === ".ws-tab") return allElements.filter((e) => e.classList.contains("ws-tab"));
      if (selector === ".prim-chip") return allElements.filter((e) => e.classList.contains("prim-chip"));
      if (selector === ".prim-chip[data-prim]") return allElements.filter((e) => e.classList.contains("prim-chip") && e.dataset.prim);
      if (selector === "[data-empty-prim]") return allElements.filter((e) => e.dataset.emptyPrim);
      return [];
    },
    querySelector(selector) {
      const m = selector.match(/^\[data-shade="([^"]+)"\]$/);
      if (m) return allElements.find((e) => e.dataset.shade === m[1]) || null;
      return null;
    },
  };

  const sandbox = {
    window: {
      devicePixelRatio: 1,
      innerWidth: 1440,
      innerHeight: 900,
      addEventListener() {},
    },
    document: documentMock,
    getComputedStyle() {
      return { gridTemplateColumns: "248px 5px 880px 5px 304px" };
    },
    TextEncoder,
    Uint8Array,
    Uint32Array,
    Float32Array,
    Blob: class FakeBlob {
      constructor(parts, opts = {}) {
        this.content = parts.join("");
        this.type = opts.type || "";
      }
    },
    URL: {
      createObjectURL(blob) {
        const key = `blob:modelstrike/${++blobSeq}`;
        blobStore.set(key, blob.content);
        return key;
      },
      revokeObjectURL() {},
    },
    btoa: (str) => Buffer.from(str, "binary").toString("base64"),
    setTimeout: () => 0,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Error,
    RegExp,
    parseInt,
    parseFloat,
    Infinity,
  };

  vm.runInNewContext(script, sandbox, { filename: "web/studio.js" });
  return { elementsById, downloads, blobStore };
}

test("web studio runtime exports multi-object glTF 2.0 & OBJ and synchronizes vertex/face selection", () => {
  const { elementsById, downloads, blobStore } = createStudioHarness();

  // 1. Default 2-object tactical crate assembly loaded
  assert.equal(elementsById.get("outlinerTriBadge").textContent, "24 tris");
  assert.equal(elementsById.get("objectList").children.length, 2);

  // 2. Switching to Vertices (V) while Strike Access Lid (object #2) is active selects a lid vertex
  elementsById.get("modeVertices").click();
  const selTag = elementsById.get("activeSelectionTag").textContent;
  assert.match(selTag, /^Vertex #\d+$/, "active lid vertex must be selected instead of 'No vertex'");
  assert.notEqual(elementsById.get("vtxY").value, "");

  // 3. Switch back to Faces (T), inset & extrude selected face (+12 tris -> 36 tris), then Undo & Redo
  elementsById.get("modeFaces").click();
  elementsById.get("btnApplyFace").click();
  assert.equal(elementsById.get("outlinerTriBadge").textContent, "36 tris");
  assert.equal(elementsById.get("inspectorStateTag").textContent, "Unsaved");

  elementsById.get("btnHeaderUndo").click();
  assert.equal(elementsById.get("outlinerTriBadge").textContent, "24 tris");
  assert.equal(elementsById.get("inspectorStateTag").textContent, "Saved");

  elementsById.get("btnHeaderRedo").click();
  assert.equal(elementsById.get("outlinerTriBadge").textContent, "36 tris");

  // 4. Multi-object glTF 2.0 export includes BOTH objects and BOTH PBR materials
  elementsById.get("btnExportGltf").click();
  const gltfDownload = downloads.find((d) => d.filename === "modelstrike-prop.gltf");
  assert.ok(gltfDownload, "expected glTF download");
  const gltf = JSON.parse(blobStore.get(gltfDownload.href));
  assert.equal(gltf.asset.version, "2.0");
  assert.equal(gltf.nodes.length, 2, "both Crate Chassis and Strike Access Lid exported");
  assert.equal(gltf.meshes.length, 2);
  assert.equal(gltf.materials.length, 2);
  assert.deepEqual(gltf.scenes[0].nodes, [0, 1]);
  for (const view of gltf.bufferViews) {
    assert.equal(view.byteOffset % 4, 0, "glTF bufferViews must be 4-byte aligned");
  }
  for (const acc of gltf.accessors.filter((a) => a.type === "VEC3" && a.min)) {
    assert.ok(acc.min.every(Number.isFinite) && acc.max.every(Number.isFinite));
  }

  // 5. Wavefront OBJ export includes both named objects
  elementsById.get("btnExportObj").click();
  const objDownload = downloads.find((d) => d.filename === "modelstrike-prop.obj");
  assert.ok(objDownload, "expected OBJ download");
  const objText = blobStore.get(objDownload.href);
  assert.ok(objText.includes("o Crate_Chassis"));
  assert.ok(objText.includes("o Strike_Access_Lid"));

  // 6. Real float32 fidelity check passes on normal mesh and updates live
  assert.equal(elementsById.get("fidelityBar").dataset.state, "ok");
  assert.match(elementsById.get("fidelityText").textContent, /float32 glTF 2\.0 Fidelity Passed/);

  // 7. Primitive popover toggles aria-expanded accurately
  const btnPrim = elementsById.get("btnAddPrimitive");
  btnPrim.click();
  assert.equal(btnPrim["aria-expanded"], "true");
  btnPrim.click();
  assert.equal(btnPrim["aria-expanded"], "false");

  // 8. Undo/Redo resyncs PBR material sliders cleanly
  elementsById.get("matMetallic").value = "0.95";
  elementsById.get("matRoughness").value = "0.10";
  elementsById.get("btnApplyMaterial").click();
  assert.equal(elementsById.get("matMetallicVal").textContent, "0.95");
  elementsById.get("btnHeaderUndo").click();
  assert.equal(elementsById.get("matMetallicVal").textContent, "0.32");

  // 9. Empty Scene disables ALL mesh-only controls, hides vpToolbar, and clicking PBR presets throws zero errors!
  elementsById.get("btnHeaderUndo").click(); // undo face extrude so doc is clean (no confirm dialog)
  elementsById.get("btnClearScene").click();
  assert.equal(elementsById.get("vpToolbar").hidden, true, "vpToolbar must hide on empty scene");
  for (const id of [
    "btnClearScene",
    "btnApplyVertex",
    "btnApplyFace",
    "btnSnapFloor",
    "btnCenterOrigin",
    "btnMoveObj",
    "btnScaleObj",
    "btnApplyMaterial",
    "modeVertices",
    "modeFaces",
    "outlinerFilter",
  ]) {
    assert.equal(elementsById.get(id).disabled, true, `${id} must be disabled on empty scene`);
  }
  assert.doesNotThrow(() => {
    elementsById.get("btnApplyMaterial").click();
    elementsById.get("btnSnapFloor").click();
  });
});

test("web OBJ Batch Utility isolates header, promotes singular CTA, and computes real SHA-256 fingerprint", async () => {
  const { elementsById } = createStudioHarness();
  elementsById.get("tabObjUtility").click();
  assert.equal(elementsById.get("docBadge").hidden, true, "Mesh doc badge must hide in OBJ Batch Utility");
  assert.equal(elementsById.get("historyCluster").hidden, true, "Mesh Undo/Redo must hide in OBJ Batch Utility");

  elementsById.get("btnBatchGenCube").click();
  await new Promise((r) => setImmediate(r));
  const report = JSON.parse(elementsById.get("batchReportOutput").textContent);
  assert.equal(report.vertices, 24);
  assert.equal(report.faces, 12);
  assert.equal(report.triangles_after_fan, 12);
  assert.match(report.source_sha256, /^[0-9a-f]{64}$/, "must compute real 64-hex SHA-256 digest");
  assert.equal(elementsById.get("btnBatchExport").disabled, false);
  assert.equal(elementsById.get("btnBatchExport").classList.contains("btn-primary"), true, "Download Transformed OBJ promotes to primary CTA once valid OBJ loaded");
  assert.equal(elementsById.get("btnBatchReportDownload").disabled, false);
});

test("strike-app.json and release-windows.yml match PWDS Strike Suite release contracts", () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "strike-app.json"), "utf8"));
  assert.equal(meta.id, "modelstrike");
  assert.equal(meta.name, "ModelStrike");
  assert.equal(meta.repo, "Gerbzz/ModelStrike");
  assert.equal(meta.lane, "bucket_b");
  assert.equal(meta.upstream_commit, "4b58cd2eb733bdc7ad39161e93dd8e2ff4af6416");
  assert.equal(meta.binary_name, "ModelStrike.exe");
  assert.equal(meta.portable_zip_pattern, "ModelStrike-windows-x64.zip");
  assert.equal(meta.appdata_dir, "%APPDATA%\\ModelStrike");
  assert.equal(meta.ui_theme, "pwds-dark-studio");
  assert.equal(meta.release_workflow, ".github/workflows/release-windows.yml");

  const workflow = fs.readFileSync(
    path.join(ROOT, ".github/workflows/release-windows.yml"),
    "utf8"
  );
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("- 'v*'"));
  assert.ok(workflow.includes("runs-on: windows-latest"));
  assert.ok(workflow.includes("ModelStrike-windows-x64.zip"));
  assert.ok(workflow.includes("build-manifest.json"));
  assert.ok(workflow.includes("softprops/action-gh-release@v2"));

  const projectMd = fs.readFileSync(path.join(ROOT, "PROJECT.md"), "utf8");
  assert.ok(
    !/[A-Z]:\\(?:Users|Dev)\\/i.test(projectMd) && !/\/Users\/[A-Za-z0-9]/.test(projectMd),
    "PROJECT.md must contain zero machine-local paths"
  );
});
