/**
 * Real-Browser Headless Chromium E2E Smoke & Visual Capture Suite for ModelStrike Web Studio.
 * Zero external npm dependencies — uses Node.js built-in http, child_process, crypto, and WebSocket
 * over Chrome DevTools Protocol (CDP) against an installed Chromium / Chrome / Edge binary.
 *
 * Run tests:
 *   node --test tests/e2e_web_smoke.mjs
 *
 * Run & refresh fresh screenshots into docs/screenshots/ and docs/assets/modelstrike-studio.png:
 *   $env:CAPTURE_SCREENSHOTS='1'; node --test tests/e2e_web_smoke.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CAPTURE = process.env.CAPTURE_SCREENSHOTS === "1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
};

function findChromiumBinary() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const localAppData = process.env.LOCALAPPDATA || "";
  const pwRoot = path.join(localAppData, "ms-playwright");
  if (fs.existsSync(pwRoot)) {
    const dirs = fs
      .readdirSync(pwRoot)
      .filter((d) => d.startsWith("chromium-"))
      .sort()
      .reverse();
    for (const d of dirs) {
      for (const rel of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe"]) {
        const candidate = path.join(pwRoot, d, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  const fallbacks = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const candidate of fallbacks) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error("No Chromium/Chrome/Edge executable found. Set CHROME_PATH.");
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, "http://127.0.0.1");
      const rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, "");
      const filePath = path.resolve(ROOT, rel || "web/index.html");
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result);
        }
      } else if (msg.method) {
        this.events.push(msg);
        if (msg.method === "Runtime.exceptionThrown") {
          const text = msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || "Runtime exception";
          this.pageErrors.push(text);
        } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
          this.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
        } else if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
          this.failedRequests.push(`${msg.params.response.status} ${msg.params.response.url}`);
        }
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || "Eval error");
    }
    return res.result.value;
  }

  async setViewport(width, height) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await this.eval("window.dispatchEvent(new Event('resize'));");
    await sleep(120);
  }

  async screenshot(destPath) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, Buffer.from(data, "base64"));
  }

  async pressKey(key, modifiers = 0) {
    const codeMap = {
      Escape: "Escape",
      Tab: "Tab",
      Enter: "Enter",
      ArrowRight: "ArrowRight",
      ArrowLeft: "ArrowLeft",
      ArrowUp: "ArrowUp",
      ArrowDown: "ArrowDown",
      F1: "F1",
    };
    const keyCodeMap = {
      Escape: 27,
      Tab: 9,
      Enter: 13,
      ArrowRight: 39,
      ArrowLeft: 37,
      ArrowUp: 38,
      ArrowDown: 40,
      F1: 112,
    };
    const payload = {
      type: "keyDown",
      key,
      code: codeMap[key] || (key.length === 1 ? `Key${key.toUpperCase()}` : key),
      windowsVirtualKeyCode: keyCodeMap[key] || key.toUpperCase().charCodeAt(0),
      modifiers,
    };
    await this.send("Input.dispatchKeyEvent", payload);
    await this.send("Input.dispatchKeyEvent", { ...payload, type: "keyUp" });
    await sleep(60);
  }

  async setFileInput(selector, files) {
    const { root } = await this.send("DOM.getDocument");
    const { nodeId } = await this.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    assert.ok(nodeId > 0, `file input not found: ${selector}`);
    await this.send("DOM.setFileInputFiles", { nodeId, files });
    await sleep(180);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser() {
  const chromePath = findChromiumBinary();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "modelstrike-e2e-"));
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "--window-size=1440,900",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let stderr = "";
  const wsEndpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for DevTools URL:\n${stderr}`)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium exited early (${code}):\n${stderr}`));
    });
  });

  const debugBase = wsEndpoint.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
  const targets = await (await fetch(`${debugBase}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  const cdp = new CdpSession(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("DOM.enable");
  await cdp.send("Network.enable");

  return {
    cdp,
    async close() {
      try {
        ws.close();
      } catch {}
      try {
        proc.kill();
      } catch {}
      await sleep(150);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {}
    },
  };
}

function rgbStrToLum(str) {
  const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  const ch = [Number(m[1]), Number(m[2]), Number(m[3])].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrastFromRgb(fgStr, bgStr) {
  const l1 = rgbStrToLum(fgStr);
  const l2 = rgbStrToLum(bgStr);
  if (l1 === null || l2 === null) return 0;
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test("Real Chromium E2E: 1440x900 + 1024x768 layout, 3D orbit/sculpt/undo, float32 fidelity, OBJ Batch Utility SHA-256, and keyboard a11y", async () => {
  const { server, baseUrl } = await startStaticServer();
  const browser = await launchBrowser();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "modelstrike-e2e-files-"));

  try {
    const { cdp } = browser;
    await cdp.setViewport(1440, 900);
    await cdp.send("Page.navigate", { url: `${baseUrl}/web/index.html` });
    await sleep(450);

    // 1. Verify zero console/runtime errors, zero 404 assets, and v2 brand icon loaded
    const logoLoaded = await cdp.eval(`(() => {
      const img = document.querySelector('.brand-logo');
      return Boolean(img && img.complete && img.naturalWidth === 512);
    })()`);
    assert.equal(logoLoaded, true, "v2 ModelStrike.png (512x512) must load cleanly");
    assert.deepEqual(cdp.consoleErrors, [], `Console errors: ${cdp.consoleErrors.join("; ")}`);
    assert.deepEqual(cdp.pageErrors, [], `Page errors: ${cdp.pageErrors.join("; ")}`);
    assert.deepEqual(cdp.failedRequests, [], `Failed requests: ${cdp.failedRequests.join("; ")}`);

    // Capture fresh primary hero screenshot at 1440x900 right after clean load!
    if (CAPTURE) {
      await cdp.screenshot(path.join(ROOT, "docs/assets/modelstrike-studio.png"));
      await cdp.screenshot(path.join(ROOT, "docs/screenshots/web-studio-1440x900.png"));
    }

    // 1b. Clean 1024x768 responsive check & screenshot BEFORE running destructive/error test mutations!
    await cdp.setViewport(1024, 768);
    await sleep(180);
    const layout1024 = await cdp.eval(`(() => {
      const vp = document.getElementById('viewportStage').getBoundingClientRect();
      const tb = document.getElementById('vpToolbar').getBoundingClientRect();
      const sb = document.querySelector('.status-bar').getBoundingClientRect();
      const rp = document.querySelector('.inspector-scroll');
      return {
        toolbarClearsGizmo: tb.right <= vp.right - 84,
        viewportWidth: vp.width,
        statusBarHeight: sb.height,
        noHorizontalOverflow: document.documentElement.scrollWidth <= 1024,
        noInspectorHScroll: rp.scrollWidth <= rp.clientWidth + 1,
      };
    })()`);
    assert.equal(layout1024.toolbarClearsGizmo, true, "Toolbar must wrap cleanly clear of gizmo at 1024x768");
    assert.ok(layout1024.viewportWidth >= 460, `Viewport must keep healthy width at 1024px (got ${layout1024.viewportWidth})`);
    assert.equal(layout1024.noHorizontalOverflow, true, "Zero horizontal overflow at 1024x768");
    assert.equal(layout1024.noInspectorHScroll, true, "Zero horizontal clipping inside Studio Inspector at 1024x768");
    if (CAPTURE) {
      await cdp.screenshot(path.join(ROOT, "docs/screenshots/web-studio-1024x768.png"));
    }
    await cdp.setViewport(1440, 900);
    await sleep(140);

    // 2. Layout & non-overlap verification at 1440x900
    const layout1440 = await cdp.eval(`(() => {
      const vp = document.getElementById('viewportStage').getBoundingClientRect();
      const tb = document.getElementById('vpToolbar').getBoundingClientRect();
      const hl = document.getElementById('hudLeft').getBoundingClientRect();
      const hr = document.getElementById('hudRight').getBoundingClientRect();
      const sb = document.querySelector('.status-bar').getBoundingClientRect();
      return {
        toolbarClearsGizmo: tb.right <= vp.right - 84,
        hudNonOverlapping: hl.right <= hr.left || hl.bottom <= hr.top,
        statusBarHeight: sb.height,
        statusBarBottom: sb.bottom,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
      };
    })()`);
    assert.equal(layout1440.toolbarClearsGizmo, true, "viewport toolbar must never collide with XYZ gizmo at 1440px");
    assert.equal(layout1440.hudNonOverlapping, true, "left/right HUD pills must not overlap at 1440px");
    assert.ok(layout1440.statusBarHeight <= 32 && layout1440.statusBarHeight >= 24, "status bar height stays ~28px");

    // 3. Computed WCAG AA contrast check (>= 4.5:1) across key controls
    const contrastSamples = await cdp.eval(`(() => {
      const pick = (sel, bgSel) => {
        const el = document.querySelector(sel);
        const bgEl = bgSel ? document.querySelector(bgSel) : el;
        return {
          fg: getComputedStyle(el).color,
          bg: getComputedStyle(bgEl).backgroundColor,
        };
      };
      return {
        primaryCta: pick('#btnExportGltf'),
        activeTab: pick('.ws-tab.is-active'),
        actionBtn: pick('#btnApplyFace'),
        mutedMeta: pick('#elementCountLabel', '#leftPanel'),
        axisX: pick('.axis-tag.axis-x', '#cardSculpt'),
        axisZ: pick('.axis-tag.axis-z', '#cardSculpt'),
        selectedRow: pick('.elem-row.is-selected'),
      };
    })()`);
    for (const [name, pair] of Object.entries(contrastSamples)) {
      const ratio = contrastFromRgb(pair.fg, pair.bg);
      assert.ok(
        ratio >= 4.5,
        `WCAG AA contrast failed for ${name}: ${ratio.toFixed(2)}:1 (fg=${pair.fg}, bg=${pair.bg})`
      );
    }

    // 4. Real mouse drag orbit on canvas clears [data-cam] .is-active & updates Yaw/Pitch!
    const vpCenter = await cdp.eval(`(() => {
      const r = document.getElementById('viewportCanvas').getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    const yawBefore = await cdp.eval(`document.getElementById('hudLeft').textContent`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: vpCenter.x, y: vpCenter.y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: vpCenter.x + 85, y: vpCenter.y - 30, button: "left", buttons: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: vpCenter.x + 85, y: vpCenter.y - 30, button: "left", clickCount: 1 });
    await sleep(100);
    const orbitCheck = await cdp.eval(`(() => ({
      hud: document.getElementById('hudLeft').textContent,
      anyCamActive: Array.from(document.querySelectorAll('[data-cam]')).some(b => b.classList.contains('is-active')),
    }))()`);
    assert.notEqual(orbitCheck.hud, yawBefore, "orbit drag must update camera yaw/pitch");
    assert.equal(orbitCheck.anyCamActive, false, "manual orbit must clear .is-active on [data-cam] presets");

    // 5. Sculpt + PBR + Undo/Redo selection & PBR resync
    await cdp.eval(`document.getElementById('btnApplyFace').click()`);
    await cdp.eval(`document.querySelector('[data-preset="titanium"]').click()`);
    await sleep(80);
    const postEdit = await cdp.eval(`({
      tris: document.getElementById('outlinerTriBadge').textContent,
      metallic: document.getElementById('matMetallicVal').textContent,
      stateTag: document.getElementById('inspectorStateTag').textContent,
    })`);
    assert.equal(postEdit.tris, "36 tris");
    assert.equal(postEdit.metallic, "0.86");
    assert.equal(postEdit.stateTag, "Unsaved");

    // Undo material + Undo extrude -> metallic resyncs & subsequent face extrude succeeds cleanly!
    await cdp.eval(`document.getElementById('btnHeaderUndo').click()`);
    await cdp.eval(`document.getElementById('btnHeaderUndo').click()`);
    await sleep(80);
    const postUndo = await cdp.eval(`({
      tris: document.getElementById('outlinerTriBadge').textContent,
      metallic: document.getElementById('matMetallicVal').textContent,
      stateTag: document.getElementById('inspectorStateTag').textContent,
    })`);
    assert.equal(postUndo.tris, "24 tris");
    assert.equal(postUndo.metallic, "0.32", "Undo must resync PBR sliders back to Strike Anodized");
    assert.equal(postUndo.stateTag, "Saved");

    // 6. Unsaved-changes modal guard on Empty Scene & New Primitive!
    await cdp.eval(`document.getElementById('btnApplyFace').click()`); // make dirty
    await cdp.eval(`document.getElementById('btnClearScene').click()`);
    await sleep(80);
    const guardOpen = await cdp.eval(`document.getElementById('confirmModal').open`);
    assert.equal(guardOpen, true, "Clearing dirty scene must open native <dialog id='confirmModal'>");
    await cdp.eval(`document.getElementById('btnConfirmCancel').click()`);
    await sleep(60);
    assert.equal(await cdp.eval(`document.getElementById('outlinerTriBadge').textContent`), "36 tris", "Canceling confirm guard preserves edits");

    // 7. Real Float32 Fidelity failure check (deliberate collapse at X = 50,000,000!)
    await cdp.eval(`(() => {
      document.getElementById('moveX').value = '50000000';
      document.getElementById('btnMoveObj').click();
    })()`);
    await sleep(80);
    const failFidelity = await cdp.eval(`({
      state: document.getElementById('fidelityBar').dataset.state,
      text: document.getElementById('fidelityText').textContent,
    })`);
    assert.equal(failFidelity.state, "err", "Extreme far-from-origin offset must trigger real float32 failure");
    assert.match(failFidelity.text, /Failed:/);
    // Attempting glTF export while failed must surface error message instead of silently exporting corrupt geometry
    await cdp.eval(`document.getElementById('btnExportGltf').click()`);
    const blockedMsg = await cdp.eval(`document.getElementById('statusMessage').textContent`);
    assert.match(blockedMsg, /export blocked/i);
    // Undo extreme offset & reset offset field -> fidelity returns to ok
    await cdp.eval(`(() => {
      document.getElementById('btnHeaderUndo').click();
      document.getElementById('moveX').value = '0.00';
    })()`);
    await sleep(60);
    assert.equal(await cdp.eval(`document.getElementById('fidelityBar').dataset.state`), "ok");

    // 8. New Primitive popover aria-expanded & locked Sphere axes
    await cdp.eval(`document.getElementById('btnAddPrimitive').click()`);
    assert.equal(await cdp.eval(`document.getElementById('btnAddPrimitive').getAttribute('aria-expanded')`), "true");
    await cdp.eval(`document.querySelector('.prim-chip[data-prim="Sphere"]').click()`);
    const sphereLocks = await cdp.eval(`({
      hDisabled: document.getElementById('primH').disabled,
      dDisabled: document.getElementById('primD').disabled,
    })`);
    assert.equal(sphereLocks.hDisabled, true, "Sphere must lock Height");
    assert.equal(sphereLocks.dDisabled, true, "Sphere must lock Depth");
    await cdp.pressKey("Escape");
    assert.equal(await cdp.eval(`document.getElementById('btnAddPrimitive').getAttribute('aria-expanded')`), "false");

    // 9. Keyboard Accessibility (Persona Sam): semantic buttons, keyboard splitters, Shortcuts <dialog> + Escape focus restore
    const a11yChecks = await cdp.eval(`({
      objectItemsAreButtons: Array.from(document.querySelectorAll('.object-item')).every(el => el.tagName === 'BUTTON'),
      tabsHaveRoleTab: Array.from(document.querySelectorAll('.segmented-bar button')).every(el => el.getAttribute('role') === 'tab'),
      optionsHaveRoleOption: Array.from(document.querySelectorAll('#elementTable button')).every(el => el.getAttribute('role') === 'option'),
    })`);
    assert.equal(a11yChecks.objectItemsAreButtons, true);
    assert.equal(a11yChecks.tabsHaveRoleTab, true);
    assert.equal(a11yChecks.optionsHaveRoleOption, true);

    // Keyboard splitter resize
    const leftBefore = await cdp.eval(`parseFloat(getComputedStyle(document.getElementById('meshWorkspace')).gridTemplateColumns.split(' ')[0])`);
    await cdp.eval(`document.getElementById('leftSplitter').focus()`);
    await cdp.pressKey("ArrowRight");
    await cdp.pressKey("ArrowRight");
    const leftAfter = await cdp.eval(`parseFloat(getComputedStyle(document.getElementById('meshWorkspace')).gridTemplateColumns.split(' ')[0])`);
    assert.ok(leftAfter > leftBefore, `Keyboard ArrowRight on #leftSplitter must widen left panel (${leftBefore} -> ${leftAfter})`);

    // Shortcuts <dialog> open + Escape close + focus return!
    await cdp.eval(`(() => { const b = document.getElementById('btnShortcuts'); b.focus(); b.click(); })()`);
    await sleep(80);
    assert.equal(await cdp.eval(`document.getElementById('shortcutsModal').open`), true);
    if (CAPTURE) {
      await cdp.screenshot(path.join(ROOT, "docs/screenshots/web-shortcuts-dialog.png"));
    }
    await cdp.pressKey("Escape");
    await sleep(80);
    assert.equal(await cdp.eval(`document.getElementById('shortcutsModal').open`), false, "Escape must close native shortcuts <dialog>");
    assert.equal(await cdp.eval(`document.activeElement?.id`), "btnShortcuts", "Closing native <dialog> must restore focus to invoker");

    // 10. Switch to OBJ Batch Utility: verify workspace isolation, non-collapsed layout, live 3D OBJ preview, SHA-256 & CTA promotion!
    const trisBeforeObjTab = await cdp.eval(`document.getElementById('outlinerTriBadge').textContent`);
    await cdp.eval(`document.getElementById('tabObjUtility').click()`);
    await sleep(120);
    const objIsolation = await cdp.eval(`(() => {
      const ws = document.getElementById('objWorkspace').getBoundingClientRect();
      const sb = document.querySelector('.status-bar').getBoundingClientRect();
      return {
        wsHeight: ws.height,
        sbHeight: sb.height,
        docBadgeHidden: document.getElementById('docBadge').hidden,
        historyHidden: document.getElementById('historyCluster').hidden,
      };
    })()`);
    assert.ok(objIsolation.wsHeight >= 600, `OBJ Batch Utility workspace must NOT collapse (got ${objIsolation.wsHeight}px)`);
    assert.ok(objIsolation.sbHeight <= 32, `Status bar must stay ~28px in OBJ Utility (got ${objIsolation.sbHeight}px)`);
    assert.equal(objIsolation.docBadgeHidden, true, "Mesh doc badge must hide in OBJ Batch Utility");
    assert.equal(objIsolation.historyHidden, true, "Mesh Undo/Redo cluster must hide in OBJ Batch Utility");

    // Pressing Ctrl+Z inside OBJ Batch Utility must NOT mutate the hidden Mesh Studio document!
    await cdp.pressKey("z", 2);
    assert.equal(await cdp.eval(`document.getElementById('outlinerTriBadge').textContent`), trisBeforeObjTab, "Mesh hotkeys must be gated off in OBJ Batch Utility");

    // Upload real valid OBJ and verify exact SHA-256, live 3D preview & promoted Strike Orange Export CTA!
    const validObjContent =
      "v 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nvn 0 0 1\nf 1/1/1 2/2/1 3/3/1 4/4/1\n";
    const expectedSha = crypto.createHash("sha256").update(validObjContent, "utf8").digest("hex");
    const validObjPath = path.join(tmpDir, "valid-quad.obj");
    fs.writeFileSync(validObjPath, validObjContent, "utf8");
    await cdp.setFileInput("#batchObjFileInput", [validObjPath]);
    await sleep(160);
    const batchCheck = await cdp.eval(`(() => ({
      report: JSON.parse(document.getElementById('batchReportOutput').textContent),
      shaText: document.getElementById('batchShaValue').textContent,
      emptyHidden: document.getElementById('objEmptyOverlay').hidden,
      exportIsPrimary: document.getElementById('btnBatchExport').classList.contains('btn-primary'),
      openIsPrimary: document.getElementById('btnBatchOpenObj').classList.contains('btn-primary'),
    }))()`);
    assert.equal(batchCheck.report.source_sha256, expectedSha, "Web OBJ Batch Utility must output exact cryptographic SHA-256");
    assert.equal(batchCheck.shaText, expectedSha);
    assert.equal(batchCheck.emptyHidden, true, "Live 3D OBJ preview overlay must clear when valid OBJ is loaded");
    assert.equal(batchCheck.exportIsPrimary, true, "Download Transformed OBJ must promote to singular Strike Orange CTA");
    assert.equal(batchCheck.openIsPrimary, false, "Open Source OBJ must demote to secondary action once OBJ is loaded");

    // Edit translate/scale -> verify live transformed bounds preview
    await cdp.eval(`(() => {
      document.getElementById('batchTx').value = '10';
      document.getElementById('batchScale').value = '2';
      document.getElementById('batchTx').dispatchEvent(new Event('input'));
    })()`);
    const previewBounds = await cdp.eval(`document.getElementById('batchPreviewBounds').textContent`);
    assert.match(previewBounds, /10\.000\.\.14\.000/);

    // Generate & Inspect a 3D Reference Cube (2m edge, translated & scaled) so both live 3D OBJ preview & audit showcase a crisp 3D prop!
    await cdp.eval(`(() => {
      document.getElementById('batchEdge').value = '2';
      document.getElementById('batchTx').value = '1.5';
      document.getElementById('batchTy').value = '0.5';
      document.getElementById('batchTz').value = '0';
      document.getElementById('batchScale').value = '1.25';
      document.getElementById('btnBatchGenCube').click();
    })()`);
    await sleep(160);
    const cubeAudit = await cdp.eval(`({
      verts: document.getElementById('batchMetricVerts').textContent,
      tris: document.getElementById('batchMetricTris').textContent,
      shaLen: document.getElementById('batchShaValue').textContent.length,
    })`);
    assert.equal(cubeAudit.verts, "24 vertices");
    assert.equal(cubeAudit.tris, "12 tris");
    assert.equal(cubeAudit.shaLen, 64, "Reference cube audit must compute full 64-hex SHA-256");

    if (CAPTURE) {
      await cdp.screenshot(path.join(ROOT, "docs/screenshots/web-obj-utility-1440x900.png"));
    }

    // Upload invalid concave OBJ -> verify strict rejection!
    const concaveObj = "v 0 0 0\nv 4 0 0\nv 1 1 0\nv 0 4 0\nf 1 2 3 4\n";
    const concavePath = path.join(tmpDir, "concave-bad.obj");
    fs.writeFileSync(concavePath, concaveObj, "utf8");
    await cdp.setFileInput("#batchObjFileInput", [concavePath]);
    await sleep(120);
    assert.equal(await cdp.eval(`document.getElementById('batchAuditStatus').textContent`), "Rejected");
    assert.equal(await cdp.eval(`document.getElementById('btnBatchExport').disabled`), true);

    // 11. Empty Scene E2E verification (zero crash, all mesh controls disabled, vpToolbar hidden, Custom Primitive Builder shown!)
    await cdp.eval(`document.getElementById('tabMeshStudio').click()`);
    await cdp.eval(`document.getElementById('meshWorkspace').style.gridTemplateColumns = ''`);
    await cdp.eval(`document.getElementById('btnClearScene').click()`);
    await sleep(80);
    if (await cdp.eval(`document.getElementById('confirmModal').open`)) {
      await cdp.eval(`document.getElementById('btnConfirmDiscard').click()`);
      await sleep(80);
    }
    const emptyStateCheck = await cdp.eval(`(() => {
      const disabledIds = [
        'btnClearScene', 'btnApplyVertex', 'btnApplyFace',
        'btnSnapFloor', 'btnCenterOrigin', 'btnMoveObj', 'btnScaleObj',
        'btnApplyMaterial', 'modeVertices', 'modeFaces', 'outlinerFilter',
      ];
      return {
        allDisabled: disabledIds.every((id) => document.getElementById(id).disabled === true),
        presetsDisabled: Array.from(document.querySelectorAll('[data-preset]')).every((el) => el.disabled === true),
        vpToolbarHidden: document.getElementById('vpToolbar').hidden === true,
        emptyBuilderVisible: document.getElementById('inspectorEmptyBuilder').hidden === false,
        activeCardsHidden: document.getElementById('inspectorActiveCards').hidden === true,
      };
    })()`);
    assert.equal(emptyStateCheck.allDisabled, true, "All mesh-only controls must disable on Empty Scene");
    assert.equal(emptyStateCheck.presetsDisabled, true, "All PBR preset buttons must disable on Empty Scene");
    assert.equal(emptyStateCheck.vpToolbarHidden, true, "Viewport toolbar must hide on Empty Scene");
    assert.equal(emptyStateCheck.emptyBuilderVisible, true, "Empty Custom Primitive Builder must appear on Empty Scene");
    assert.equal(emptyStateCheck.activeCardsHidden, true, "Active mesh cards must hide on Empty Scene");

    // Programmatically dispatching clicks on disabled PBR/Apply buttons must cause ZERO errors!
    await cdp.eval(`(() => {
      document.getElementById('btnApplyMaterial').dispatchEvent(new Event('click'));
      document.querySelector('[data-preset="strike"]').dispatchEvent(new Event('click'));
      document.getElementById('btnSnapFloor').dispatchEvent(new Event('click'));
    })()`);
    await sleep(80);

    if (CAPTURE) {
      await cdp.screenshot(path.join(ROOT, "docs/screenshots/web-empty-state-1440x900.png"));
    }

    // Final error check
    assert.deepEqual(cdp.consoleErrors, [], `Console errors during flow: ${cdp.consoleErrors.join("; ")}`);
    assert.deepEqual(cdp.pageErrors, [], `Page errors during flow: ${cdp.pageErrors.join("; ")}`);
  } finally {
    await browser.close();
    server.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
});
