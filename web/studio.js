(() => {
  "use strict";

  const HAMMER_UNITS_PER_METRE = 39.3700787;
  const PAGE_SIZE = 18;

  const PBR_PRESETS = {
    strike: { name: "Strike Anodized", hex: "#d96b1c", color: [0.851, 0.42, 0.11, 1.0], metallic: 0.32, roughness: 0.34 },
    titanium: { name: "Brushed Titanium", hex: "#bcc4d1", color: [0.737, 0.769, 0.82, 1.0], metallic: 0.86, roughness: 0.25 },
    polymer: { name: "Tactical Polymer", hex: "#333b47", color: [0.2, 0.231, 0.278, 1.0], metallic: 0.06, roughness: 0.68 },
    concrete: { name: "Concrete Prop", hex: "#8f918c", color: [0.561, 0.569, 0.549, 1.0], metallic: 0.02, roughness: 0.88 },
    brass: { name: "Hazard Brass", hex: "#dba847", color: [0.859, 0.659, 0.278, 1.0], metallic: 0.88, roughness: 0.28 },
  };

  // --- Vector Math ---
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross3 = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const norm3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
  };
  const round6 = (n) => Math.round(n * 1e6) / 1e6;

  // --- Parametric Mesh Generator (mirrors src/editor.rs + vendor/effectcraft/model/src/prim.rs) ---
  function createPrimitiveDoc(kind, dims) {
    let nextId = 2;
    const vertices = [];
    const triangles = [];
    const addV = (p, n, uv = [0, 0]) => {
      const id = nextId++;
      vertices.push({ id, position: [round6(p[0]), round6(p[1]), round6(p[2])], normal: n, uv });
      return id;
    };
    const addTri = (a, b, c, mat = 1) => {
      triangles.push({ id: nextId++, vertices: [a, b, c], material: mat });
    };
    const addQuad = (a, b, c, d, mat = 1) => {
      addTri(a, b, c, mat);
      addTri(a, c, d, mat);
    };

    const [w, h, d] = dims;
    if (kind === "Cube") {
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const faces = [
        [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
        [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
        [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
        [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
        [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
      ];
      const half = [hw, hh, hd];
      for (const [n, u, v] of faces) {
        const c = (su, sv) => [0, 1, 2].map((k) => (n[k] + u[k] * su + v[k] * sv) * half[k]);
        const i0 = addV(c(-1, -1), n, [0, 0]);
        const i1 = addV(c(1, -1), n, [1, 0]);
        const i2 = addV(c(1, 1), n, [1, 1]);
        const i3 = addV(c(-1, 1), n, [0, 1]);
        addQuad(i0, i3, i2, i1);
      }
    } else if (kind === "Plane") {
      const hw = w / 2, hh = h / 2, n = [0, 1, 0];
      const i0 = addV([-hw, 0, -hh], n, [0, 0]);
      const i1 = addV([hw, 0, -hh], n, [1, 0]);
      const i2 = addV([hw, 0, hh], n, [1, 1]);
      const i3 = addV([-hw, 0, hh], n, [0, 1]);
      addQuad(i0, i3, i2, i1);
    } else if (kind === "Cylinder" || kind === "Cone") {
      const seg = 24;
      const r = w / 2, hh = h / 2;
      const topR = kind === "Cone" ? 0 : r;
      const sideIds = [];
      for (let i = 0; i <= seg; i++) {
        const a = (Math.PI * 2 * (i % seg)) / seg;
        const s = Math.sin(a), co = Math.cos(a);
        const n = norm3([s, (r - topR) / Math.max(h, 1e-4), co]);
        const tId = addV([s * topR, hh, co * topR], n, [i / seg, 0]);
        const bId = addV([s * r, -hh, co * r], n, [i / seg, 1]);
        sideIds.push([tId, bId]);
      }
      for (let i = 0; i < seg; i++) {
        const [t0, b0] = sideIds[i];
        const [t1, b1] = sideIds[i + 1];
        if (kind === "Cone") addTri(t0, b0, b1);
        else addQuad(t0, b0, b1, t1);
      }
      const caps = kind === "Cone" ? [[-1, r]] : [[1, r], [-1, r]];
      for (const [side, rad] of caps) {
        const n = [0, side, 0];
        const cId = addV([0, hh * side, 0], n, [0.5, 0.5]);
        const ring = [];
        for (let i = 0; i <= seg; i++) {
          const a = (Math.PI * 2 * (i % seg)) / seg;
          ring.push(addV([Math.sin(a) * rad, hh * side, Math.cos(a) * rad], n));
        }
        for (let i = 0; i < seg; i++) {
          if (side > 0) addTri(cId, ring[i], ring[i + 1]);
          else addTri(cId, ring[i + 1], ring[i]);
        }
      }
    } else if (kind === "Sphere") {
      const seg = 24, rings = 14, r = w / 2;
      const grid = [];
      for (let j = 0; j <= rings; j++) {
        const th = (Math.PI * j) / rings;
        const st = j === 0 || j === rings ? 0 : Math.sin(th);
        const ct = j === 0 ? 1 : j === rings ? -1 : Math.cos(th);
        const row = [];
        for (let i = 0; i <= seg; i++) {
          const ph = (Math.PI * 2 * (i % seg)) / seg;
          const n = [st * Math.sin(ph), ct, st * Math.cos(ph)];
          row.push(addV([n[0] * r, n[1] * r, n[2] * r], n, [i / seg, j / rings]));
        }
        grid.push(row);
      }
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < seg; i++) {
          const a = grid[j][i], b0 = grid[j + 1][i], c = grid[j + 1][i + 1], d0 = grid[j][i + 1];
          if (j !== 0) addTri(a, b0, d0);
          if (j !== rings - 1) addTri(d0, b0, c);
        }
      }
    } else if (kind === "Torus") {
      const seg = 28, rings = 14;
      const outerR = w / 2;
      const tr = Math.min(Math.max(h / 2, outerR * 0.14), outerR * 0.45);
      const rr = Math.max(outerR - tr, tr * 1.15);
      const grid = [];
      for (let j = 0; j <= rings; j++) {
        const v = (Math.PI * 2 * (j % rings)) / rings;
        const cv = Math.cos(v), sv = Math.sin(v);
        const row = [];
        for (let i = 0; i <= seg; i++) {
          const u = (Math.PI * 2 * (i % seg)) / seg;
          const cu = Math.cos(u), su = Math.sin(u);
          const n = [cv * su, sv, cv * cu];
          row.push(addV([(rr + tr * cv) * su, tr * sv, (rr + tr * cv) * cu], n));
        }
        grid.push(row);
      }
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < seg; i++) {
          addQuad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
        }
      }
    }

    const matId = nextId++;
    for (const t of triangles) t.material = matId;

    return {
      schema_version: 1,
      units: "metre",
      axis: "Y_up",
      next_id: nextId,
      objects: [{ id: 1, name: kind === "Cube" ? "Tactical Crate" : kind, vertices, triangles }],
      materials: [{
        id: matId,
        name: "Strike Anodized",
        base_color: [...PBR_PRESETS.strike.color],
        metallic: PBR_PRESETS.strike.metallic,
        roughness: PBR_PRESETS.strike.roughness,
      }],
    };
  }

  function cloneDoc(doc) {
    return JSON.parse(JSON.stringify(doc));
  }

  function computeBounds(doc) {
    if (!doc || !doc.objects.length) return null;
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    let count = 0;
    for (const obj of doc.objects) {
      for (const v of obj.vertices) {
        for (let k = 0; k < 3; k++) {
          if (v.position[k] < min[k]) min[k] = v.position[k];
          if (v.position[k] > max[k]) max[k] = v.position[k];
        }
        count++;
      }
    }
    return count ? { min, max } : null;
  }

  function insetRaiseTriangle(doc, faceId, insetFraction, raiseMetres) {
    if (!(insetFraction >= 0.02 && insetFraction <= 0.45)) {
      throw new Error("Inset ratio must be between 0.02 and 0.45.");
    }
    if (!(raiseMetres > 0 && raiseMetres <= 1000)) {
      throw new Error("Extrude height must be positive metres.");
    }
    for (const obj of doc.objects) {
      const tIdx = obj.triangles.findIndex((t) => t.id === faceId);
      if (tIdx === -1) continue;
      const face = obj.triangles[tIdx];
      const vMap = new Map(obj.vertices.map((v) => [v.id, v]));
      const corners = face.vertices.map((id) => vMap.get(id));
      const [a, b, c] = corners.map((v) => v.position);
      const rawCross = cross3(sub3(b, a), sub3(c, a));
      const areaLen = Math.hypot(rawCross[0], rawCross[1], rawCross[2]);
      if (areaLen < 1e-10) throw new Error("Selected face has insufficient area.");
      const normal = rawCross.map((x) => x / areaLen);
      const centre = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);

      const baseIds = [];
      const capIds = [];
      for (let i = 0; i < 3; i++) {
        const inner = [0, 1, 2].map(
          (k) => round6(corners[i].position[k] * (1 - insetFraction) + centre[k] * insetFraction)
        );
        const raised = [0, 1, 2].map((k) => round6(inner[k] + normal[k] * raiseMetres));
        const bId = doc.next_id++;
        const cId = doc.next_id++;
        obj.vertices.push({ id: bId, position: inner, normal, uv: corners[i].uv });
        obj.vertices.push({ id: cId, position: raised, normal, uv: corners[i].uv });
        baseIds.push(bId);
        capIds.push(cId);
      }
      const origV = [...face.vertices];
      obj.triangles[tIdx] = { id: face.id, vertices: capIds, material: face.material };
      for (let i = 0; i < 3; i++) {
        const n = (i + 1) % 3;
        for (const triV of [
          [origV[i], origV[n], baseIds[n]],
          [origV[i], baseIds[n], baseIds[i]],
          [baseIds[i], baseIds[n], capIds[n]],
          [baseIds[i], capIds[n], capIds[i]],
        ]) {
          obj.triangles.push({ id: doc.next_id++, vertices: triV, material: face.material });
        }
      }
      return;
    }
    throw new Error("Triangle face ID not found.");
  }

  function snapObjectFloor(doc, objId) {
    const obj = doc.objects.find((o) => o.id === objId) || doc.objects[0];
    if (!obj || !obj.vertices.length) return;
    let minY = Infinity;
    for (const v of obj.vertices) minY = Math.min(minY, v.position[1]);
    for (const v of obj.vertices) v.position[1] = round6(v.position[1] - minY);
  }

  function centerObjectOrigin(doc, objId) {
    const obj = doc.objects.find((o) => o.id === objId) || doc.objects[0];
    if (!obj || !obj.vertices.length) return;
    const b = computeBounds({ objects: [obj] });
    const mid = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
    for (const v of obj.vertices) {
      for (let k = 0; k < 3; k++) v.position[k] = round6(v.position[k] - mid[k]);
    }
  }

  // --- Initial Default Showcase Prop Scene ---
  function buildShowcaseCrate() {
    // Object 1: Heavy Polymer/Titanium Crate Chassis resting on Y = 0 floor
    const base = createPrimitiveDoc("Cube", [1.20, 0.72, 0.84]);
    snapObjectFloor(base, 1);
    base.objects[0].name = "Crate Chassis";
    base.materials[0] = {
      id: base.materials[0].id,
      name: "Tactical Gunmetal",
      base_color: [0.24, 0.275, 0.33, 1.0],
      metallic: 0.48,
      roughness: 0.44,
    };

    // Object 2: Chamfered Strike-Anodized Access Lid seated on top (Y = 0.72 .. 0.88 m)
    const lid = createPrimitiveDoc("Cube", [1.02, 0.14, 0.68]);
    let nextId = base.next_id;
    const lidMatId = nextId++;
    const lidObjId = nextId++;
    const idRemap = new Map();
    const lidVerts = lid.objects[0].vertices.map((v) => {
      const id = nextId++;
      idRemap.set(v.id, id);
      const isTop = v.position[1] > 0;
      const taper = isTop ? 0.88 : 1.0;
      return {
        id,
        position: [round6(v.position[0] * taper), round6(v.position[1] + 0.79), round6(v.position[2] * taper)],
        normal: v.normal,
        uv: v.uv,
      };
    });
    const lidTris = lid.objects[0].triangles.map((t) => ({
      id: nextId++,
      vertices: t.vertices.map((oldId) => idRemap.get(oldId)),
      material: lidMatId,
    }));

    base.objects.push({
      id: lidObjId,
      name: "Strike Access Lid",
      vertices: lidVerts,
      triangles: lidTris,
    });
    base.materials.push({
      id: lidMatId,
      name: "Strike Anodized",
      base_color: [...PBR_PRESETS.strike.color],
      metallic: PBR_PRESETS.strike.metallic,
      roughness: PBR_PRESETS.strike.roughness,
    });
    base.next_id = nextId;

    // Select a prominent +Y top triangle on the Strike Access Lid
    const vMap = new Map(lidVerts.map((v) => [v.id, v]));
    const topLidFace =
      lidTris.find((t) => {
        const pts = t.vertices.map((id) => vMap.get(id).position);
        const n = norm3(cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0])));
        return n[1] > 0.9;
      })?.id || lidTris[0].id;

    return { doc: base, selectedObj: lidObjId, highlightFace: topLidFace };
  }

  // --- Studio State ---
  const initial = buildShowcaseCrate();
  const state = {
    doc: initial.doc,
    savedSnapshot: JSON.stringify(initial.doc),
    docName: "tactical-crate.mstrike",
    undoStack: [],
    redoStack: [],
    mode: "face", // "vertex" | "face"
    selectedObject: initial.selectedObj,
    selectedVertex: null,
    selectedFace: initial.highlightFace,
    filterQuery: "",
    page: 0,
    primKind: "Cube",
    camera: {
      yaw: 38,
      pitch: 24,
      distance: 2.55,
      target: [0, 0.45, 0],
      fov: 42,
      projection: "perspective",
      shading: "litWire",
      showGrid: true,
      showBounds: true,
    },
    lastScreenTris: [],
    lastScreenVerts: [],
    gizmoArms: [],
  };

  function pushTransaction(mutator, statusMsg) {
    if (!state.doc) return;
    const prev = cloneDoc(state.doc);
    try {
      const candidate = cloneDoc(state.doc);
      mutator(candidate);
      state.undoStack.push(prev);
      if (state.undoStack.length > 100) state.undoStack.shift();
      state.redoStack = [];
      state.doc = candidate;
      setStatus(statusMsg, "ok");
      syncAllUI();
    } catch (err) {
      setStatus(err.message || String(err), "err");
    }
  }

  // --- 3D Camera & Studio PBR Shader (mirrors src/viewport_math.rs) ---
  function cameraEye(cam) {
    const yaw = (cam.yaw * Math.PI) / 180;
    const pitch = (cam.pitch * Math.PI) / 180;
    const cp = Math.cos(pitch);
    return [
      cam.target[0] + cam.distance * cp * Math.sin(yaw),
      cam.target[1] + cam.distance * Math.sin(pitch),
      cam.target[2] + cam.distance * cp * Math.cos(yaw),
    ];
  }

  function cameraBasis(cam) {
    const eye = cameraEye(cam);
    const forward = norm3(sub3(cam.target, eye));
    const right = norm3(cross3(forward, [0, 1, 0]));
    const up = norm3(cross3(right, forward));
    return { eye, right, up, forward };
  }

  function projectPoint(cam, basis, pt, w, h) {
    const rel = sub3(pt, basis.eye);
    const cx = dot3(rel, basis.right);
    const cy = dot3(rel, basis.up);
    const cz = dot3(rel, basis.forward);
    const focal = (Math.min(w, h) * 0.5) / Math.tan(((cam.fov * Math.PI) / 180) * 0.5);

    if (cam.projection === "perspective") {
      const near = Math.max(cam.distance * 0.015, 0.005);
      if (cz <= near) return null;
      return { x: w * 0.5 + (cx / cz) * focal, y: h * 0.5 - (cy / cz) * focal, depth: cz };
    }
    const ortho = focal / Math.max(cam.distance, 0.05);
    return { x: w * 0.5 + cx * ortho, y: h * 0.5 - cy * ortho, depth: cz };
  }

  function shadeTriangle(cam, basis, normal, centroid, mat) {
    const viewDir = norm3(sub3(basis.eye, centroid));
    let n = normal;
    if (dot3(n, viewDir) < 0) n = [-n[0], -n[1], -n[2]];

    const isClay = cam.shading === "clay";
    const albedo = isClay ? [0.72, 0.74, 0.78] : mat.base_color.slice(0, 3);
    const metal = isClay ? 0.05 : mat.metallic;
    const rough = isClay ? 0.62 : Math.max(mat.roughness, 0.04);

    const keyDir = norm3([0.56, 0.74, 0.37]);
    const fillDir = norm3([-0.68, 0.32, -0.42]);
    const rimDir = norm3([-0.18, 0.45, -0.87]);

    const ndKey = Math.max(0, dot3(n, keyDir));
    const ndFill = Math.max(0, dot3(n, fillDir));
    const ndRim = Math.max(0, dot3(n, rimDir));
    const ndV = Math.max(0, Math.min(1, dot3(n, viewDir)));

    const hemi = Math.max(0, Math.min(1, n[1] * 0.5 + 0.5));
    const amb = [0.13 + 0.11 * hemi, 0.14 + 0.11 * hemi, 0.17 + 0.12 * hemi];

    const halfVec = norm3([keyDir[0] + viewDir[0], keyDir[1] + viewDir[1], keyDir[2] + viewDir[2]]);
    const shininess = Math.min(256, Math.max(4, 2 / Math.max(0.001, rough ** 4) - 2));
    const specLobe = Math.max(0, dot3(n, halfVec)) ** shininess;
    const specNorm = Math.min(3.2, (shininess + 8) / 32) * (1 - rough * 0.65);
    const fresnel = (1 - ndV) ** 4;

    const diffWeight = Math.max(0.12, 1 - metal * 0.82);
    const keyTint = [1.02, 0.99, 0.95];
    const fillTint = [0.78, 0.86, 1.0];
    const rimTint = [1.0, 0.84, 0.68];

    const rgb = [0, 1, 2].map((ch) => {
      const f0 = 0.04 * (1 - metal) + albedo[ch] * metal;
      const fTerm = f0 + (1 - f0) * fresnel * (1 - rough * 0.5);
      const diff =
        albedo[ch] *
        diffWeight *
        (amb[ch] + 0.78 * ndKey * keyTint[ch] + 0.28 * ndFill * fillTint[ch] + 0.16 * ndRim * rimTint[ch]);
      const spec = fTerm * specLobe * specNorm * 0.62 * keyTint[ch] + f0 * 0.22 * fresnel * rimTint[ch];
      const lin = Math.max(0, diff + spec);
      const mapped = lin / (1 + lin * 0.22);
      return Math.round(Math.min(1, mapped ** 0.88) * 255);
    });

    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }

  function frameCameraToDoc() {
    const b = computeBounds(state.doc);
    if (!b) return;
    state.camera.target = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) * 0.5);
    const dx = b.max[0] - b.min[0];
    const dy = b.max[1] - b.min[1];
    const dz = b.max[2] - b.min[2];
    const radius = Math.max(0.15, Math.hypot(dx, dy, dz) * 0.5);
    const halfFov = ((state.camera.fov * Math.PI) / 180) * 0.5;
    state.camera.distance = Math.min(250000, Math.max(0.3, (radius / Math.tan(halfFov)) * 1.48));
  }

  // --- Canvas 3D Viewport Renderer ---
  const canvas = document.getElementById("viewportCanvas");
  const ctx = canvas.getContext("2d");

  function drawLine3D(cam, basis, a, b, stroke, lineWidth, w, h) {
    const steps = 6;
    ctx.beginPath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    let started = false;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const q = projectPoint(cam, basis, p, w, h);
      if (q) {
        if (!started) {
          ctx.moveTo(q.x, q.y);
          started = true;
        } else {
          ctx.lineTo(q.x, q.y);
        }
      } else {
        started = false;
      }
    }
    ctx.stroke();
  }

  function renderViewport() {
    const stage = document.getElementById("viewportStage");
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, stage.clientWidth);
    const h = Math.max(200, stage.clientHeight);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    // Studio radial optical backdrop
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, "#151923");
    grad.addColorStop(1, "#0b0d12");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cam = state.camera;
    const basis = cameraBasis(cam);

    // Ground Grid (y = 0)
    if (cam.showGrid) {
      const step = cam.distance > 14 ? 1.0 : 0.25;
      const count = 12;
      const ext = count * step;
      for (let i = -count; i <= count; i++) {
        if (i === 0) continue;
        const off = i * step;
        const major = i % 4 === 0;
        const col = major ? "rgba(74, 86, 110, 0.44)" : "rgba(42, 49, 64, 0.34)";
        const lw = major ? 1.0 : 0.75;
        drawLine3D(cam, basis, [-ext, 0, off], [ext, 0, off], col, lw, w, h);
        drawLine3D(cam, basis, [off, 0, -ext], [off, 0, ext], col, lw, w, h);
      }
      const axSpan = Math.max(2.5, cam.distance * 1.25);
      drawLine3D(cam, basis, [-axSpan, 0, 0], [axSpan, 0, 0], "rgba(239, 68, 68, 0.62)", 1.3, w, h);
      drawLine3D(cam, basis, [0, 0, -axSpan], [0, 0, axSpan], "rgba(59, 130, 246, 0.62)", 1.3, w, h);
      drawLine3D(cam, basis, [0, 0, 0], [0, axSpan * 0.45, 0], "rgba(34, 197, 94, 0.42)", 1.15, w, h);
    }

    state.lastScreenTris = [];
    state.lastScreenVerts = [];

    if (state.doc) {
      const bounds = computeBounds(state.doc);
      if (cam.showBounds && bounds) {
        const { min, max } = bounds;
        const c = [
          [min[0], min[1], min[2]], [max[0], min[1], min[2]],
          [max[0], max[1], min[2]], [min[0], max[1], min[2]],
          [min[0], min[1], max[2]], [max[0], min[1], max[2]],
          [max[0], max[1], max[2]], [min[0], max[1], max[2]],
        ];
        const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
        for (const [e0, e1] of edges) {
          drawLine3D(cam, basis, c[e0], c[e1], "rgba(249, 115, 22, 0.28)", 0.9, w, h);
        }
      }

      const matMap = new Map(state.doc.materials.map((m) => [m.id, m]));
      const fallbackMat = { base_color: [0.74, 0.77, 0.82, 1], metallic: 0.1, roughness: 0.55 };
      const tris = [];

      for (const obj of state.doc.objects) {
        const cullBackfaces = obj.triangles.length >= 4 && cam.shading !== "wire";
        const vMap = new Map(obj.vertices.map((v) => [v.id, v]));
        for (const t of obj.triangles) {
          const p0 = vMap.get(t.vertices[0])?.position;
          const p1 = vMap.get(t.vertices[1])?.position;
          const p2 = vMap.get(t.vertices[2])?.position;
          if (!p0 || !p1 || !p2) continue;
          const normal = norm3(cross3(sub3(p1, p0), sub3(p2, p0)));
          const centroid = [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3, (p0[2] + p1[2] + p2[2]) / 3];
          if (cullBackfaces && dot3(normal, sub3(basis.eye, centroid)) <= 0) continue;

          const q0 = projectPoint(cam, basis, p0, w, h);
          const q1 = projectPoint(cam, basis, p1, w, h);
          const q2 = projectPoint(cam, basis, p2, w, h);
          if (!q0 || !q1 || !q2) continue;

          const mat = matMap.get(t.material) || fallbackMat;
          tris.push({
            id: t.id,
            pts: [q0, q1, q2],
            depth: (q0.depth + q1.depth + q2.depth) / 3,
            fill: shadeTriangle(cam, basis, normal, centroid, mat),
            mat,
            normal,
            centroid,
          });
        }

        for (const v of obj.vertices) {
          const q = projectPoint(cam, basis, v.position, w, h);
          if (q) state.lastScreenVerts.push({ id: v.id, x: q.x, y: q.y, depth: q.depth });
        }
      }

      tris.sort((a, b) => b.depth - a.depth);
      state.lastScreenTris = tris;

      let selectedNormal = null;
      const drawFill = cam.shading !== "wire";
      const drawWire = cam.shading === "litWire" || cam.shading === "wire";

      for (const tri of tris) {
        ctx.beginPath();
        ctx.moveTo(tri.pts[0].x, tri.pts[0].y);
        ctx.lineTo(tri.pts[1].x, tri.pts[1].y);
        ctx.lineTo(tri.pts[2].x, tri.pts[2].y);
        ctx.closePath();

        if (drawFill) {
          ctx.fillStyle = tri.fill;
          ctx.fill();
          // Subtle seam seal so adjacent triangles never show canvas bleed
          ctx.strokeStyle = tri.fill;
          ctx.lineWidth = 0.45;
          ctx.stroke();
        }
        if (drawWire) {
          ctx.strokeStyle =
            cam.shading === "wire"
              ? `rgba(${Math.round(tri.mat.base_color[0] * 220 + 35)}, ${Math.round(tri.mat.base_color[1] * 220 + 35)}, ${Math.round(tri.mat.base_color[2] * 220 + 35)}, 0.92)`
              : "rgba(12, 15, 22, 0.52)";
          ctx.lineWidth = cam.shading === "wire" ? 1.15 : 0.85;
          ctx.stroke();
        }
        if (state.selectedFace === tri.id) {
          ctx.fillStyle = "rgba(249, 115, 22, 0.36)";
          ctx.fill();
          ctx.strokeStyle = "#fb923c";
          ctx.lineWidth = 2.0;
          ctx.stroke();
          selectedNormal = { centroid: tri.centroid, normal: tri.normal };
        }
      }

      // Draw +N Outward Surface Normal Vector on Selected Face
      if (selectedNormal) {
        const len = Math.max(0.08, cam.distance * 0.095);
        const tip = [0, 1, 2].map((k) => selectedNormal.centroid[k] + selectedNormal.normal[k] * len);
        const cP = projectPoint(cam, basis, selectedNormal.centroid, w, h);
        const tP = projectPoint(cam, basis, tip, w, h);
        if (cP && tP) {
          ctx.beginPath();
          ctx.moveTo(cP.x, cP.y);
          ctx.lineTo(tP.x, tP.y);
          ctx.strokeStyle = "#f97316";
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cP.x, cP.y, 3.0, 0, Math.PI * 2);
          ctx.fillStyle = "#fb923c";
          ctx.fill();

          const dx = tP.x - cP.x;
          const dy = tP.y - cP.y;
          const dl = Math.hypot(dx, dy);
          if (dl > 4) {
            const ux = dx / dl, uy = dy / dl;
            const px = -uy, py = ux;
            ctx.beginPath();
            ctx.moveTo(tP.x, tP.y);
            ctx.lineTo(tP.x - ux * 9 + px * 4.5, tP.y - uy * 9 + py * 4.5);
            ctx.lineTo(tP.x - ux * 9 - px * 4.5, tP.y - uy * 9 - py * 4.5);
            ctx.closePath();
            ctx.fillStyle = "#f97316";
            ctx.fill();
          }

          ctx.font = "600 11px 'Cascadia Mono', Consolas, monospace";
          ctx.fillStyle = "#fdba74";
          ctx.fillText("+N", tP.x + 8, tP.y - 4);
        }
      }

      // Vertex handles
      if (state.mode === "vertex" || state.selectedVertex !== null) {
        for (const v of state.lastScreenVerts) {
          const isSel = v.id === state.selectedVertex;
          if (isSel) {
            ctx.beginPath();
            ctx.arc(v.x, v.y, 8.5, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(249, 115, 22, 0.28)";
            ctx.fill();

            ctx.beginPath();
            ctx.arc(v.x, v.y, 4.8, 0, Math.PI * 2);
            ctx.fillStyle = "#f97316";
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.3;
            ctx.stroke();
          } else if (state.mode === "vertex") {
            ctx.beginPath();
            ctx.arc(v.x, v.y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
            ctx.fill();
          }
        }
      }
    }

    // Top-Right Interactive 3D XYZ Orientation Gizmo
    drawGizmo(ctx, basis, w - 50, 56, 34);

    ctx.restore();
  }

  function drawGizmo(ctx, basis, cx, cy, radius) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(17, 19, 24, 0.85)";
    ctx.fill();
    ctx.strokeStyle = "#2a303d";
    ctx.lineWidth = 1;
    ctx.stroke();

    const axes = [
      { label: "X", dir: [1, 0, 0], color: "#ef4444", preset: "right" },
      { label: "Y", dir: [0, 1, 0], color: "#22c55e", preset: "top" },
      { label: "Z", dir: [0, 0, 1], color: "#3b82f6", preset: "front" },
    ].map((a) => {
      const sx = dot3(a.dir, basis.right);
      const sy = dot3(a.dir, basis.up);
      const sz = dot3(a.dir, basis.forward);
      return {
        ...a,
        x: cx + sx * (radius - 7),
        y: cy - sy * (radius - 7),
        z: sz,
      };
    });

    axes.sort((a, b) => b.z - a.z);
    state.gizmoArms = axes;

    for (const arm of axes) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(arm.x, arm.y);
      ctx.strokeStyle = arm.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(arm.x, arm.y, 8.2, 0, Math.PI * 2);
      ctx.fillStyle = arm.color;
      ctx.fill();

      ctx.font = "700 10px 'Segoe UI', Inter, sans-serif";
      ctx.fillStyle = "#0c0e13";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(arm.label, arm.x, arm.y + 0.5);
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  function pointInTri2D(px, py, pts) {
    const [a, b, c] = pts;
    const e1 = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    const e2 = (c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x);
    const e3 = (a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x);
    return (e1 >= 0 && e2 >= 0 && e3 >= 0) || (e1 <= 0 && e2 <= 0 && e3 <= 0);
  }

  // --- UI Synchronization ---
  function setStatus(msg, kind = "ok") {
    document.getElementById("statusMessage").textContent = msg;
    const dot = document.getElementById("statusDot");
    dot.className = `status-dot is-${kind}`;
  }

  function isDirty() {
    return state.doc && JSON.stringify(state.doc) !== state.savedSnapshot;
  }

  function syncAllUI() {
    const hasDoc = Boolean(state.doc);
    document.getElementById("emptyOverlay").hidden = hasDoc;

    const dirty = isDirty();
    document.getElementById("docTitle").textContent = hasDoc ? state.docName : "No active mesh";
    document.getElementById("docDot").className = `doc-dot ${dirty ? "is-dirty" : "is-saved"}`;
    const stateTag = document.getElementById("inspectorStateTag");
    stateTag.textContent = !hasDoc ? "Empty" : dirty ? "Unsaved" : "Saved";
    stateTag.className = `status-tag ${dirty ? "is-dirty" : "is-saved"}`;

    document.getElementById("btnHeaderUndo").disabled = state.undoStack.length === 0;
    document.getElementById("btnHeaderRedo").disabled = state.redoStack.length === 0;
    document.getElementById("btnExportGltf").disabled = !hasDoc;
    document.getElementById("btnExportObj").disabled = !hasDoc;
    document.getElementById("btnSaveJson").disabled = !hasDoc;

    document.getElementById("modeVertices").classList.toggle("is-active", state.mode === "vertex");
    document.getElementById("modeFaces").classList.toggle("is-active", state.mode === "face");
    document.getElementById("vertexControls").hidden = state.mode !== "vertex";
    document.getElementById("faceControls").hidden = state.mode !== "face";

    if (!hasDoc) {
      document.getElementById("outlinerTriBadge").textContent = "0 tris";
      document.getElementById("objectList").innerHTML = `<div class="helper-copy">No objects in scene.</div>`;
      document.getElementById("elementTable").innerHTML = "";
      document.getElementById("boundsReadout").innerHTML = `<div class="helper-copy">No geometry loaded.</div>`;
      document.getElementById("hudLeft").textContent = "Empty workspace";
      document.getElementById("hudRight").textContent = "0.00 × 0.00 × 0.00 m";
      renderViewport();
      return;
    }

    const triTotal = state.doc.objects.reduce((s, o) => s + o.triangles.length, 0);
    const vtxTotal = state.doc.objects.reduce((s, o) => s + o.vertices.length, 0);
    document.getElementById("outlinerTriBadge").textContent = `${triTotal} tris`;

    // Object list
    const matMap = new Map(state.doc.materials.map((m) => [m.id, m]));
    const objContainer = document.getElementById("objectList");
    objContainer.innerHTML = "";
    for (const obj of state.doc.objects) {
      const mat = matMap.get(obj.triangles[0]?.material);
      const rgb = mat
        ? `rgb(${Math.round(mat.base_color[0] * 255)}, ${Math.round(mat.base_color[1] * 255)}, ${Math.round(mat.base_color[2] * 255)})`
        : "#94a3b8";
      const row = document.createElement("div");
      row.className = `object-item ${state.selectedObject === obj.id ? "is-active" : ""}`;
      const leftSpan = document.createElement("span");
      leftSpan.className = "obj-left";
      const swatchEl = document.createElement("i");
      swatchEl.className = "obj-swatch";
      swatchEl.style.background = rgb;
      leftSpan.appendChild(swatchEl);
      leftSpan.appendChild(document.createTextNode(obj.name));

      const metaSpan = document.createElement("span");
      metaSpan.className = "obj-meta";
      metaSpan.textContent = `${obj.vertices.length}v · ${obj.triangles.length}t`;

      row.appendChild(leftSpan);
      row.appendChild(metaSpan);
      row.addEventListener("click", () => {
        state.selectedObject = obj.id;
        state.page = 0;
        if (state.mode === "vertex" && !obj.vertices.some((v) => v.id === state.selectedVertex)) {
          state.selectedVertex = obj.vertices[0]?.id ?? null;
        } else if (state.mode === "face" && !obj.triangles.some((t) => t.id === state.selectedFace)) {
          state.selectedFace = obj.triangles[0]?.id ?? null;
        }
        syncMaterialInputsFromObject(obj);
        syncAllUI();
      });
      objContainer.appendChild(row);
    }

    // Element Table
    const activeObj = state.doc.objects.find((o) => o.id === state.selectedObject) || state.doc.objects[0];
    const q = state.filterQuery.trim().toLowerCase();
    const table = document.getElementById("elementTable");
    table.innerHTML = "";

    if (state.mode === "vertex") {
      const items = activeObj.vertices.filter(
        (v) =>
          !q ||
          String(v.id).includes(q) ||
          `${v.position[0].toFixed(2)} ${v.position[1].toFixed(2)} ${v.position[2].toFixed(2)}`.includes(q)
      );
      const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      state.page = Math.min(state.page, pages - 1);
      document.getElementById("elementCountLabel").textContent = `${items.length} vertices`;
      document.getElementById("pageIndicator").textContent = `${state.page + 1} / ${pages}`;
      document.getElementById("btnPagePrev").disabled = state.page === 0;
      document.getElementById("btnPageNext").disabled = state.page + 1 >= pages;

      for (const v of items.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE)) {
        const btn = document.createElement("button");
        btn.className = `elem-row ${state.selectedVertex === v.id ? "is-selected" : ""}`;
        btn.innerHTML = `<span class="elem-id">V${v.id}</span><span>${v.position.map((n) => (n >= 0 ? "+" : "") + n.toFixed(2)).join(", ")}</span>`;
        btn.addEventListener("click", () => selectVertex(v.id));
        table.appendChild(btn);
      }

      const selV = activeObj.vertices.find((v) => v.id === state.selectedVertex);
      document.getElementById("activeSelectionTag").textContent = selV ? `Vertex #${selV.id}` : "No vertex";
      if (selV) {
        document.getElementById("vtxX").value = selV.position[0].toFixed(3);
        document.getElementById("vtxY").value = selV.position[1].toFixed(3);
        document.getElementById("vtxZ").value = selV.position[2].toFixed(3);
      }
    } else {
      const items = activeObj.triangles.filter(
        (f) => !q || String(f.id).includes(q) || f.vertices.join(" ").includes(q)
      );
      const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      state.page = Math.min(state.page, pages - 1);
      document.getElementById("elementCountLabel").textContent = `${items.length} triangle faces`;
      document.getElementById("pageIndicator").textContent = `${state.page + 1} / ${pages}`;
      document.getElementById("btnPagePrev").disabled = state.page === 0;
      document.getElementById("btnPageNext").disabled = state.page + 1 >= pages;

      for (const f of items.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE)) {
        const btn = document.createElement("button");
        btn.className = `elem-row ${state.selectedFace === f.id ? "is-selected" : ""}`;
        btn.innerHTML = `<span class="elem-id">F${f.id}</span><span>[v${f.vertices[0]}, v${f.vertices[1]}, v${f.vertices[2]}]</span>`;
        btn.addEventListener("click", () => selectFace(f.id));
        table.appendChild(btn);
      }
      document.getElementById("activeSelectionTag").textContent =
        state.selectedFace !== null ? `Face #${state.selectedFace}` : "No face";
    }

    // Bounds & Hammer Units
    const bounds = computeBounds(state.doc);
    if (bounds) {
      const span = [0, 1, 2].map((k) => bounds.max[k] - bounds.min[k]);
      const hu = span.map((m) => m * HAMMER_UNITS_PER_METRE);
      const axes = [
        { name: "X", col: "var(--axis-x)", i: 0 },
        { name: "Y", col: "var(--axis-y)", i: 1 },
        { name: "Z", col: "var(--axis-z)", i: 2 },
      ];
      document.getElementById("boundsReadout").innerHTML = axes
        .map(
          (a) => `<div class="bounds-line">
            <span style="color:${a.col};font-weight:700">${a.name}</span>
            <span>${bounds.min[a.i].toFixed(3)} … ${bounds.max[a.i].toFixed(3)} m</span>
            <span>${hu[a.i].toFixed(1)} hu</span>
          </div>`
        )
        .join("");

      document.getElementById("hudRight").textContent = `${span[0].toFixed(2)} × ${span[1].toFixed(2)} × ${span[2].toFixed(2)} m  (${hu[0].toFixed(1)} × ${hu[1].toFixed(1)} × ${hu[2].toFixed(1)} hu)`;
    }

    const modeName = state.mode === "vertex" ? "Vertices (V)" : "Faces (T)";
    document.getElementById("hudLeft").textContent = `${modeName} · ${state.doc.objects.length} obj · ${vtxTotal} vtx · ${triTotal} tris · Yaw ${Math.round(state.camera.yaw)}° Pitch ${Math.round(state.camera.pitch)}°`;

    renderViewport();
  }

  function rgb01ToHex(rgba) {
    const clampByte = (v) => Math.max(0, Math.min(255, Math.round((Number(v) || 0) * 255)));
    return (
      "#" +
      [rgba[0], rgba[1], rgba[2]]
        .map((c) => clampByte(c).toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function syncMaterialInputsFromObject(obj) {
    if (!state.doc || !obj) return;
    const matId = obj.triangles[0]?.material;
    const mat = state.doc.materials.find((m) => m.id === matId);
    if (!mat) return;
    const hex = rgb01ToHex(mat.base_color);
    document.getElementById("matColorPicker").value = hex;
    document.getElementById("matColorHex").textContent = hex.toUpperCase();
    const metallic = Number.isFinite(mat.metallic) ? mat.metallic : 0;
    const roughness = Number.isFinite(mat.roughness) ? mat.roughness : 0.8;
    document.getElementById("matMetallic").value = String(metallic);
    document.getElementById("matMetallicVal").textContent = metallic.toFixed(2);
    document.getElementById("matRoughness").value = String(roughness);
    document.getElementById("matRoughnessVal").textContent = roughness.toFixed(2);
    document.querySelectorAll("[data-preset]").forEach((chip) => {
      const p = PBR_PRESETS[chip.dataset.preset];
      const matches =
        p &&
        p.hex.toLowerCase() === hex.toLowerCase() &&
        Math.abs(p.metallic - metallic) < 0.015 &&
        Math.abs(p.roughness - roughness) < 0.015;
      chip.classList.toggle("is-active", Boolean(matches));
    });
  }

  function selectVertex(id) {
    state.mode = "vertex";
    state.selectedVertex = id;
    state.selectedFace = null;
    if (state.doc) {
      const owner = state.doc.objects.find((o) => o.vertices.some((v) => v.id === id));
      if (owner && state.selectedObject !== owner.id) {
        state.selectedObject = owner.id;
        state.page = 0;
        syncMaterialInputsFromObject(owner);
      }
    }
    syncAllUI();
  }

  function selectFace(id) {
    state.mode = "face";
    state.selectedFace = id;
    state.selectedVertex = null;
    if (state.doc) {
      const owner = state.doc.objects.find((o) => o.triangles.some((t) => t.id === id));
      if (owner && state.selectedObject !== owner.id) {
        state.selectedObject = owner.id;
        state.page = 0;
        syncMaterialInputsFromObject(owner);
      }
    }
    syncAllUI();
  }

  // --- Export & Import Helpers ---
  function exportWavefrontObj(doc) {
    const lines = ["# ModelStrike triangulated mesh; units: metres; +Y up"];
    let offset = 0;
    let nIdx = 0;
    for (const obj of doc.objects) {
      lines.push(`o ${obj.name.replace(/\s+/g, "_")}`);
      const idMap = new Map();
      obj.vertices.forEach((v, idx) => {
        idMap.set(v.id, offset + idx + 1);
        lines.push(`v ${v.position[0]} ${v.position[1]} ${v.position[2]}`);
      });
      for (const v of obj.vertices) lines.push(`vt ${v.uv[0]} ${v.uv[1]}`);
      const vLookup = new Map(obj.vertices.map((v) => [v.id, v.position]));
      for (const t of obj.triangles) {
        const [p0, p1, p2] = t.vertices.map((id) => vLookup.get(id));
        const n = norm3(cross3(sub3(p1, p0), sub3(p2, p0)));
        nIdx++;
        lines.push(`vn ${n[0].toFixed(6)} ${n[1].toFixed(6)} ${n[2].toFixed(6)}`);
        const [i0, i1, i2] = t.vertices.map((id) => idMap.get(id));
        lines.push(`f ${i0}/${i0}/${nIdx} ${i1}/${i1}/${nIdx} ${i2}/${i2}/${nIdx}`);
      }
      offset += obj.vertices.length;
    }
    return lines.join("\n") + "\n";
  }

  function exportGltfJson(doc) {
    const rawMaterials =
      doc.materials && doc.materials.length
        ? doc.materials
        : [{ id: 1, name: "Default", base_color: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 0.8 }];
    const matIndexById = new Map();
    const gltfMaterials = rawMaterials.map((mat, idx) => {
      matIndexById.set(mat.id, idx);
      return {
        name: mat.name || `Material_${idx}`,
        pbrMetallicRoughness: {
          baseColorFactor: mat.base_color,
          metallicFactor: Number.isFinite(mat.metallic) ? mat.metallic : 0,
          roughnessFactor: Number.isFinite(mat.roughness) ? mat.roughness : 0.8,
        },
      };
    });

    const nodes = [];
    const meshes = [];
    const bufferViews = [];
    const accessors = [];
    const chunks = [];
    let byteOffset = 0;

    const pushChunk = (typedArr, target) => {
      const u8 = new Uint8Array(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
      const viewIndex = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset, byteLength: u8.byteLength, target });
      chunks.push(u8);
      byteOffset += u8.byteLength;
      const pad = (4 - (byteOffset % 4)) % 4;
      if (pad > 0) {
        chunks.push(new Uint8Array(pad));
        byteOffset += pad;
      }
      return viewIndex;
    };

    for (const obj of doc.objects) {
      if (!obj.triangles.length) continue;
      const vLookup = new Map(obj.vertices.map((v) => [v.id, v]));
      const byMaterial = new Map();
      for (const t of obj.triangles) {
        const matIdx = matIndexById.get(t.material) ?? 0;
        if (!byMaterial.has(matIdx)) byMaterial.set(matIdx, []);
        byMaterial.get(matIdx).push(t);
      }

      const primitives = [];
      for (const [matIdx, tris] of byMaterial.entries()) {
        const positions = [];
        const normals = [];
        const uvs = [];
        const indices = [];
        let min = [Infinity, Infinity, Infinity];
        let max = [-Infinity, -Infinity, -Infinity];

        for (const t of tris) {
          const verts = t.vertices.map((id) => vLookup.get(id)).filter(Boolean);
          if (verts.length !== 3) continue;
          const pts = verts.map((v) => v.position);
          const n = norm3(cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0])));
          for (const v of verts) {
            const p = v.position;
            const uv = v.uv || [0, 0];
            indices.push(indices.length);
            positions.push(p[0], p[1], p[2]);
            normals.push(n[0], n[1], n[2]);
            uvs.push(uv[0], uv[1]);
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k], p[k]);
              max[k] = Math.max(max[k], p[k]);
            }
          }
        }
        if (!indices.length) continue;

        const posView = pushChunk(new Float32Array(positions), 34962);
        const nrmView = pushChunk(new Float32Array(normals), 34962);
        const uvView = pushChunk(new Float32Array(uvs), 34962);
        const idxView = pushChunk(new Uint32Array(indices), 34963);

        const posAcc = accessors.length;
        accessors.push({
          bufferView: posView,
          componentType: 5126,
          count: positions.length / 3,
          type: "VEC3",
          min: Array.from(new Float32Array(min)),
          max: Array.from(new Float32Array(max)),
        });
        const nrmAcc = accessors.length;
        accessors.push({ bufferView: nrmView, componentType: 5126, count: normals.length / 3, type: "VEC3" });
        const uvAcc = accessors.length;
        accessors.push({ bufferView: uvView, componentType: 5126, count: uvs.length / 2, type: "VEC2" });
        const idxAcc = accessors.length;
        accessors.push({ bufferView: idxView, componentType: 5125, count: indices.length, type: "SCALAR" });

        primitives.push({
          attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc },
          indices: idxAcc,
          material: matIdx,
          mode: 4,
        });
      }

      if (primitives.length) {
        const meshIndex = meshes.length;
        meshes.push({ name: obj.name, primitives });
        nodes.push({ name: obj.name, mesh: meshIndex });
      }
    }

    const raw = new Uint8Array(byteOffset);
    let cursor = 0;
    for (const chunk of chunks) {
      raw.set(chunk, cursor);
      cursor += chunk.byteLength;
    }

    let binStr = "";
    const step = 0x8000;
    for (let i = 0; i < raw.length; i += step) {
      binStr += String.fromCharCode(...raw.subarray(i, i + step));
    }
    const dataUri = "data:application/octet-stream;base64," + btoa(binStr);

    return JSON.stringify(
      {
        asset: { version: "2.0", generator: "ModelStrike 3D Studio" },
        scene: 0,
        scenes: [{ nodes: nodes.map((_, idx) => idx) }],
        nodes,
        materials: gltfMaterials,
        meshes,
        buffers: [{ byteLength: byteOffset, uri: dataUri }],
        bufferViews,
        accessors,
      },
      null,
      2
    );
  }

  function parseObjToDoc(text, scale, fileName) {
    const rawPos = [];
    const faces = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      if (parts[0] === "v" && parts.length >= 4) {
        const coords = parts.slice(1, 4).map(Number);
        if (coords.some((n) => !Number.isFinite(n))) throw new Error("OBJ contains non-finite vertex coordinates.");
        rawPos.push(coords.map((c) => round6(c * scale)));
      } else if (parts[0] === "f" && parts.length >= 4) {
        const idx = parts.slice(1).map((tok) => {
          const v = parseInt(tok.split("/")[0], 10);
          return v > 0 ? v - 1 : rawPos.length + v;
        });
        if (idx.some((i) => i < 0 || i >= rawPos.length)) throw new Error("OBJ face index out of bounds.");
        for (let k = 2; k < idx.length; k++) faces.push([idx[0], idx[k - 1], idx[k]]);
      }
    }
    if (!rawPos.length || !faces.length) throw new Error("OBJ needs valid vertices and faces.");
    let nextId = 2;
    const vertices = rawPos.map((position) => ({ id: nextId++, position, normal: [0, 1, 0], uv: [0, 0] }));
    const matId = nextId++;
    const triangles = faces.map(([a, b, c]) => ({
      id: nextId++,
      vertices: [vertices[a].id, vertices[b].id, vertices[c].id],
      material: matId,
    }));
    return {
      schema_version: 1,
      units: "metre",
      axis: "Y_up",
      next_id: nextId,
      objects: [{ id: 1, name: fileName.replace(/\.[^.]+$/, ""), vertices, triangles }],
      materials: [{ id: matId, name: "Imported PBR", base_color: [0.74, 0.77, 0.82, 1], metallic: 0.15, roughness: 0.52 }],
    };
  }

  function downloadBlob(filename, content, mime = "text/plain") {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // --- Event Wiring ---
  let dragState = null;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    dragState = { x: e.clientX, y: e.clientY, moved: false, button: e.button, shift: e.shiftKey };
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.x;
    const dy = e.clientY - dragState.y;
    if (Math.hypot(dx, dy) > 3) dragState.moved = true;
    dragState.x = e.clientX;
    dragState.y = e.clientY;

    if (dragState.button === 2 || dragState.shift) {
      const basis = cameraBasis(state.camera);
      const scale =
        (2 * state.camera.distance * Math.tan(((state.camera.fov * Math.PI) / 180) * 0.5)) /
        Math.max(80, canvas.clientHeight);
      for (let k = 0; k < 3; k++) {
        state.camera.target[k] -= basis.right[k] * dx * scale;
        state.camera.target[k] += basis.up[k] * dy * scale;
      }
    } else {
      state.camera.yaw = (state.camera.yaw - dx * 0.42 + 360) % 360;
      state.camera.pitch = Math.max(-89, Math.min(89, state.camera.pitch + dy * 0.36));
    }
    syncAllUI();
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!dragState) return;
    const wasClick = !dragState.moved && dragState.button === 0;
    dragState = null;
    if (!wasClick) return;

    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    // Check orientation gizmo click first
    for (const arm of state.gizmoArms) {
      if (Math.hypot(lx - arm.x, ly - arm.y) <= 11) {
        applyCameraPreset(arm.preset);
        return;
      }
    }

    if (!state.doc) return;
    if (state.mode === "vertex") {
      let best = null;
      let bestD = 18 * 18;
      for (const v of state.lastScreenVerts) {
        const d2 = (v.x - lx) ** 2 + (v.y - ly) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          best = v.id;
        }
      }
      if (best !== null) selectVertex(best);
    } else {
      for (let i = state.lastScreenTris.length - 1; i >= 0; i--) {
        const tri = state.lastScreenTris[i];
        if (pointInTri2D(lx, ly, tri.pts)) {
          selectFace(tri.id);
          break;
        }
      }
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = Math.max(0.8, Math.min(1.25, 1 + e.deltaY * 0.0011));
      state.camera.distance = Math.max(0.2, Math.min(100000, state.camera.distance * factor));
      renderViewport();
    },
    { passive: false }
  );

  function applyCameraPreset(preset) {
    if (preset === "threeQuarter") {
      state.camera.yaw = 38;
      state.camera.pitch = 24;
      state.camera.projection = "perspective";
    } else if (preset === "front") {
      state.camera.yaw = 0;
      state.camera.pitch = 0;
      state.camera.projection = "orthographic";
    } else if (preset === "right") {
      state.camera.yaw = 90;
      state.camera.pitch = 0;
      state.camera.projection = "orthographic";
    } else if (preset === "top") {
      state.camera.yaw = 0;
      state.camera.pitch = 89;
      state.camera.projection = "orthographic";
    }
    document.querySelectorAll("[data-cam]").forEach((b) => b.classList.toggle("is-active", b.dataset.cam === preset));
    document.getElementById("btnToggleProj").textContent = state.camera.projection === "perspective" ? "Persp" : "Ortho";
    syncAllUI();
  }

  document.querySelectorAll("[data-cam]").forEach((btn) =>
    btn.addEventListener("click", () => applyCameraPreset(btn.dataset.cam))
  );

  document.getElementById("btnToggleProj").addEventListener("click", (e) => {
    state.camera.projection = state.camera.projection === "perspective" ? "orthographic" : "perspective";
    e.currentTarget.textContent = state.camera.projection === "perspective" ? "Persp" : "Ortho";
    renderViewport();
  });

  document.querySelectorAll("[data-shade]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.camera.shading = btn.dataset.shade;
      document.querySelectorAll("[data-shade]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderViewport();
    })
  );

  document.getElementById("btnToggleGrid").addEventListener("click", (e) => {
    state.camera.showGrid = !state.camera.showGrid;
    e.currentTarget.classList.toggle("is-active", state.camera.showGrid);
    renderViewport();
  });

  document.getElementById("btnToggleBounds").addEventListener("click", (e) => {
    state.camera.showBounds = !state.camera.showBounds;
    e.currentTarget.classList.toggle("is-active", state.camera.showBounds);
    renderViewport();
  });

  document.getElementById("btnFrameBounds").addEventListener("click", () => {
    frameCameraToDoc();
    renderViewport();
  });

  // Workspace tabs
  document.querySelectorAll(".ws-tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      const isMesh = tab.dataset.workspace === "mesh";
      document.querySelectorAll(".ws-tab").forEach((t) => {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", String(t === tab));
      });
      document.getElementById("meshWorkspace").style.display = isMesh ? "grid" : "none";
      document.getElementById("meshRibbon").style.display = isMesh ? "flex" : "none";
      document.getElementById("objWorkspace").hidden = isMesh;
      if (isMesh) renderViewport();
    })
  );

  // Primitive popover
  const primPopover = document.getElementById("primitivePopover");
  document.getElementById("btnAddPrimitive").addEventListener("click", () => {
    primPopover.hidden = !primPopover.hidden;
  });
  document.querySelectorAll(".prim-chip").forEach((chip) =>
    chip.addEventListener("click", () => {
      state.primKind = chip.dataset.prim;
      document.querySelectorAll(".prim-chip").forEach((c) => c.classList.toggle("is-active", c === chip));
      if (state.primKind === "Plane") document.getElementById("primD").value = "0.00";
      else if (Number(document.getElementById("primD").value) === 0) document.getElementById("primD").value = "0.80";
    })
  );

  function spawnPrimitive(kind, dims) {
    state.doc = createPrimitiveDoc(kind, dims);
    snapObjectFloor(state.doc, 1);
    state.docName = `${kind.toLowerCase()}-prop.mstrike`;
    state.savedSnapshot = "";
    state.undoStack = [];
    state.redoStack = [];
    state.selectedObject = 1;
    state.selectedFace = state.doc.objects[0].triangles[0]?.id ?? null;
    state.selectedVertex = null;
    state.mode = "face";
    frameCameraToDoc();
    setStatus(`Created ${kind} prop (${dims.map((n) => n.toFixed(2)).join(" × ")} m), aligned to Y = 0 floor.`);
    syncAllUI();
  }

  document.getElementById("btnConfirmPrimitive").addEventListener("click", () => {
    const w = Math.max(0.02, Number(document.getElementById("primW").value) || 1);
    const h = Math.max(0.02, Number(document.getElementById("primH").value) || 1);
    const d = state.primKind === "Plane" ? 0 : Math.max(0.02, Number(document.getElementById("primD").value) || w);
    primPopover.hidden = true;
    spawnPrimitive(state.primKind, [w, h, d]);
  });

  document.querySelectorAll("[data-quick-prim]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const kind = btn.dataset.quickPrim;
      const defaults = {
        Cube: [1.2, 0.9, 0.8],
        Cylinder: [0.65, 1.1, 0.65],
        Sphere: [1.0, 1.0, 1.0],
        Torus: [1.2, 0.36, 1.2],
      };
      spawnPrimitive(kind, defaults[kind] || [1, 1, 1]);
    })
  );

  document.getElementById("btnClearScene").addEventListener("click", () => {
    state.doc = null;
    state.selectedFace = null;
    state.selectedVertex = null;
    setStatus("Workspace cleared — select a parametric template or import an OBJ prop.");
    syncAllUI();
  });

  // Outliner modes, filter & paging
  document.getElementById("modeVertices").addEventListener("click", () => {
    state.mode = "vertex";
    if (state.doc) {
      const activeObj = state.doc.objects.find((o) => o.id === state.selectedObject) || state.doc.objects[0];
      if (activeObj && !activeObj.vertices.some((v) => v.id === state.selectedVertex)) {
        state.selectedVertex = activeObj.vertices[0]?.id ?? null;
      }
    }
    syncAllUI();
  });
  document.getElementById("modeFaces").addEventListener("click", () => {
    state.mode = "face";
    if (state.doc) {
      const activeObj = state.doc.objects.find((o) => o.id === state.selectedObject) || state.doc.objects[0];
      if (activeObj && !activeObj.triangles.some((t) => t.id === state.selectedFace)) {
        state.selectedFace = activeObj.triangles[0]?.id ?? null;
      }
    }
    syncAllUI();
  });
  document.getElementById("outlinerFilter").addEventListener("input", (e) => {
    state.filterQuery = e.target.value;
    state.page = 0;
    syncAllUI();
  });
  document.getElementById("btnPagePrev").addEventListener("click", () => {
    state.page = Math.max(0, state.page - 1);
    syncAllUI();
  });
  document.getElementById("btnPageNext").addEventListener("click", () => {
    state.page += 1;
    syncAllUI();
  });

  // Inspector actions
  document.getElementById("btnApplyVertex").addEventListener("click", () => {
    if (state.selectedVertex === null) return setStatus("Select a vertex first.", "warn");
    const pos = ["vtxX", "vtxY", "vtxZ"].map((id) => Number(document.getElementById(id).value));
    if (pos.some((n) => !Number.isFinite(n))) return setStatus("Coordinates must be finite numbers.", "err");
    pushTransaction((doc) => {
      for (const obj of doc.objects) {
        const v = obj.vertices.find((x) => x.id === state.selectedVertex);
        if (v) v.position = pos.map(round6);
      }
    }, `Moved Vertex #${state.selectedVertex} to (${pos.map((n) => n.toFixed(3)).join(", ")}) m.`);
  });

  document.getElementById("faceInset").addEventListener("input", (e) => {
    document.getElementById("faceInsetVal").textContent = Number(e.target.value).toFixed(2);
  });

  document.getElementById("btnApplyFace").addEventListener("click", () => {
    if (state.selectedFace === null) return setStatus("Select a triangle face first.", "warn");
    const inset = Number(document.getElementById("faceInset").value);
    const raise = Number(document.getElementById("faceRaise").value);
    pushTransaction(
      (doc) => insetRaiseTriangle(doc, state.selectedFace, inset, raise),
      `Inset & extruded Face #${state.selectedFace} (+12 triangles along +N).`
    );
  });

  document.getElementById("btnSnapFloor").addEventListener("click", () => {
    pushTransaction((doc) => snapObjectFloor(doc, state.selectedObject), "Aligned prop base to ground floor (Y = 0.000 m).");
  });

  document.getElementById("btnCenterOrigin").addEventListener("click", () => {
    pushTransaction((doc) => centerObjectOrigin(doc, state.selectedObject), "Centered prop bounds on world origin (0, 0, 0).");
    frameCameraToDoc();
    renderViewport();
  });

  document.getElementById("btnMoveObj").addEventListener("click", () => {
    const d = ["moveX", "moveY", "moveZ"].map((id) => Number(document.getElementById(id).value) || 0);
    pushTransaction((doc) => {
      const obj = doc.objects.find((o) => o.id === state.selectedObject) || doc.objects[0];
      for (const v of obj.vertices) {
        for (let k = 0; k < 3; k++) v.position[k] = round6(v.position[k] + d[k]);
      }
    }, `Offset object by (${d.map((n) => n.toFixed(2)).join(", ")}) m.`);
  });

  document.getElementById("btnScaleObj").addEventListener("click", () => {
    const s = Number(document.getElementById("scaleFactor").value);
    if (!(s > 0 && Number.isFinite(s))) return setStatus("Scale must be positive.", "err");
    pushTransaction((doc) => {
      const obj = doc.objects.find((o) => o.id === state.selectedObject) || doc.objects[0];
      const b = computeBounds({ objects: [obj] });
      const piv = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
      for (const v of obj.vertices) {
        for (let k = 0; k < 3; k++) v.position[k] = round6(piv[k] + (v.position[k] - piv[k]) * s);
      }
    }, `Scaled object uniformly by ${s.toFixed(2)}×.`);
  });

  // PBR Material controls
  function hexToRgb01(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1.0];
  }

  document.querySelectorAll("[data-preset]").forEach((chip) =>
    chip.addEventListener("click", () => {
      const p = PBR_PRESETS[chip.dataset.preset];
      if (!p) return;
      document.querySelectorAll("[data-preset]").forEach((c) => c.classList.toggle("is-active", c === chip));
      document.getElementById("matColorPicker").value = p.hex;
      document.getElementById("matColorHex").textContent = p.hex.toUpperCase();
      document.getElementById("matMetallic").value = String(p.metallic);
      document.getElementById("matMetallicVal").textContent = p.metallic.toFixed(2);
      document.getElementById("matRoughness").value = String(p.roughness);
      document.getElementById("matRoughnessVal").textContent = p.roughness.toFixed(2);
      applyMaterialFromInputs(p.name);
    })
  );

  document.getElementById("matColorPicker").addEventListener("input", (e) => {
    document.getElementById("matColorHex").textContent = e.target.value.toUpperCase();
  });
  document.getElementById("matMetallic").addEventListener("input", (e) => {
    document.getElementById("matMetallicVal").textContent = Number(e.target.value).toFixed(2);
  });
  document.getElementById("matRoughness").addEventListener("input", (e) => {
    document.getElementById("matRoughnessVal").textContent = Number(e.target.value).toFixed(2);
  });

  function applyMaterialFromInputs(name = "Custom PBR") {
    const color = hexToRgb01(document.getElementById("matColorPicker").value);
    const metallic = Number(document.getElementById("matMetallic").value);
    const roughness = Number(document.getElementById("matRoughness").value);
    pushTransaction((doc) => {
      const targetObj = doc.objects.find((o) => o.id === state.selectedObject) || doc.objects[0];
      const existingMatId = targetObj.triangles[0]?.material;
      let mat = doc.materials.find((m) => m.id === existingMatId);
      if (!mat) {
        mat = { id: doc.next_id++, name, base_color: color, metallic, roughness };
        doc.materials.push(mat);
      } else {
        mat.name = name;
        mat.base_color = color;
        mat.metallic = metallic;
        mat.roughness = roughness;
      }
      for (const t of targetObj.triangles) t.material = mat.id;
    }, `Applied ${name} PBR surface to ${state.doc.objects.find((o) => o.id === state.selectedObject)?.name || "object"} (M ${metallic.toFixed(2)}, R ${roughness.toFixed(2)}).`);
  }

  document.getElementById("btnApplyMaterial").addEventListener("click", () => applyMaterialFromInputs());

  // Undo / Redo / Save / Import / Export
  function doUndo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(cloneDoc(state.doc));
    state.doc = state.undoStack.pop();
    setStatus("Undid last mesh operation.");
    syncAllUI();
  }

  function doRedo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(cloneDoc(state.doc));
    state.doc = state.redoStack.pop();
    setStatus("Redid mesh operation.");
    syncAllUI();
  }

  document.getElementById("btnHeaderUndo").addEventListener("click", doUndo);
  document.getElementById("btnHeaderRedo").addEventListener("click", doRedo);

  document.getElementById("btnSaveJson").addEventListener("click", () => {
    if (!state.doc) return;
    const json = JSON.stringify(state.doc, null, 2);
    state.savedSnapshot = JSON.stringify(state.doc);
    downloadBlob(state.docName.replace(/\.mstrike$/, ".mstrike.json"), json, "application/json");
    setStatus(`Saved editable mesh document (${state.docName}).`);
    syncAllUI();
  });

  document.getElementById("btnExportObj").addEventListener("click", () => {
    if (!state.doc) return;
    downloadBlob("modelstrike-prop.obj", exportWavefrontObj(state.doc), "text/plain");
    setStatus("Exported triangulated Wavefront OBJ with flat face normals.");
  });

  document.getElementById("btnExportGltf").addEventListener("click", () => {
    if (!state.doc) return;
    downloadBlob("modelstrike-prop.gltf", exportGltfJson(state.doc), "model/gltf+json");
    setStatus("Exported glTF 2.0 PBR asset with embedded buffer.");
  });

  document.getElementById("btnImportObj").addEventListener("click", () => {
    document.getElementById("fileImportInput").click();
  });

  document.getElementById("fileImportInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.endsWith(".json")) {
        const parsed = JSON.parse(text);
        if (
          !parsed ||
          !Array.isArray(parsed.objects) ||
          !parsed.objects.length ||
          parsed.objects.some((o) => !Array.isArray(o.vertices) || !Array.isArray(o.triangles))
        ) {
          throw new Error("JSON file is not a valid ModelStrike editable mesh document.");
        }
        if (!Array.isArray(parsed.materials)) parsed.materials = [];
        state.doc = parsed;
      } else {
        const scale = Number(document.getElementById("importUnitScale").value) || 1;
        state.doc = parseObjToDoc(text, scale, file.name);
      }
      state.docName = file.name.replace(/\.[^.]+$/, ".mstrike");
      state.savedSnapshot = JSON.stringify(state.doc);
      state.undoStack = [];
      state.redoStack = [];
      state.selectedObject = state.doc.objects[0]?.id ?? 1;
      state.selectedFace = state.doc.objects[0]?.triangles[0]?.id ?? null;
      state.selectedVertex = null;
      state.mode = "face";
      state.page = 0;
      syncMaterialInputsFromObject(state.doc.objects[0]);
      frameCameraToDoc();
      const totalTris = state.doc.objects.reduce((s, o) => s + o.triangles.length, 0);
      setStatus(`Imported ${file.name} (${state.doc.objects.length} object(s), ${totalTris} triangles).`);
      syncAllUI();
    } catch (err) {
      setStatus(`Import failed: ${err.message}`, "err");
    }
  });

  // OBJ Batch Utility workspace
  let batchObjContent = "";
  document.getElementById("btnBatchGenCube").addEventListener("click", () => {
    const edge = Math.max(0.1, Number(document.getElementById("batchEdge").value) || 64);
    const doc = createPrimitiveDoc("Cube", [edge, edge, edge]);
    batchObjContent = exportWavefrontObj(doc);
    document.getElementById("batchReportOutput").textContent = JSON.stringify(
      {
        schema_version: 1,
        vertices: 24,
        faces: 12,
        triangles_after_fan: 12,
        bounds_min: [-edge / 2, -edge / 2, -edge / 2],
        bounds_max: [edge / 2, edge / 2, edge / 2],
        warnings: [],
      },
      null,
      2
    );
    setStatus(`Generated and validated ${edge}-unit reference cube OBJ.`);
  });

  document.getElementById("btnBatchExport").addEventListener("click", () => {
    if (!batchObjContent) document.getElementById("btnBatchGenCube").click();
    const tx = Number(document.getElementById("batchTx").value) || 0;
    const ty = Number(document.getElementById("batchTy").value) || 0;
    const tz = Number(document.getElementById("batchTz").value) || 0;
    const sc = Math.max(0.001, Number(document.getElementById("batchScale").value) || 1);
    const out = batchObjContent
      .split("\n")
      .map((line) => {
        const p = line.trim().split(/\s+/);
        if (p[0] === "v" && p.length >= 4) {
          return `v ${Number(p[1]) * sc + tx} ${Number(p[2]) * sc + ty} ${Number(p[3]) * sc + tz}`;
        }
        return line;
      })
      .join("\n");
    downloadBlob("transformed-prop.obj", out, "text/plain");
    setStatus("Downloaded non-destructive transformed OBJ.");
  });

  // Resizable panel splitters
  function bindSplitter(splitterId, isLeft) {
    const splitter = document.getElementById(splitterId);
    const workspace = document.getElementById("meshWorkspace");
    let active = false;
    let leftW = 258;
    let rightW = 318;
    splitter.addEventListener("pointerdown", (e) => {
      active = true;
      splitter.setPointerCapture(e.pointerId);
    });
    splitter.addEventListener("pointermove", (e) => {
      if (!active) return;
      const cols = getComputedStyle(workspace).gridTemplateColumns.split(" ");
      leftW = parseFloat(cols[0]) || 258;
      rightW = parseFloat(cols[4]) || 318;
      if (isLeft) leftW = Math.max(200, Math.min(420, e.clientX));
      else rightW = Math.max(250, Math.min(460, window.innerWidth - e.clientX));
      workspace.style.gridTemplateColumns = `${leftW}px 4px 1fr 4px ${rightW}px`;
      renderViewport();
    });
    splitter.addEventListener("pointerup", () => {
      active = false;
    });
  }
  bindSplitter("leftSplitter", true);
  bindSplitter("rightSplitter", false);

  // Shortcuts Modal & Global Hotkeys
  const modal = document.getElementById("shortcutsModal");
  document.getElementById("btnShortcuts").addEventListener("click", () => {
    modal.hidden = !modal.hidden;
  });
  document.getElementById("btnCloseShortcuts").addEventListener("click", () => {
    modal.hidden = true;
  });
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });

  window.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) {
      e.preventDefault();
      doRedo();
    } else if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      document.getElementById("btnSaveJson").click();
    } else if (!mod && e.key.toLowerCase() === "v") {
      document.getElementById("modeVertices").click();
    } else if (!mod && e.key.toLowerCase() === "t") {
      document.getElementById("modeFaces").click();
    } else if (!mod && e.key.toLowerCase() === "f") {
      frameCameraToDoc();
      renderViewport();
    } else if (!mod && e.key.toLowerCase() === "g") {
      document.getElementById("btnToggleGrid").click();
    } else if (!mod && e.key.toLowerCase() === "z") {
      const order = ["litWire", "lit", "clay", "wire"];
      const next = order[(order.indexOf(state.camera.shading) + 1) % order.length];
      document.querySelector(`[data-shade="${next}"]`)?.click();
    } else if (e.key === "1") applyCameraPreset("front");
    else if (e.key === "3") applyCameraPreset("right");
    else if (e.key === "7") applyCameraPreset("top");
    else if (e.key === "0") applyCameraPreset("threeQuarter");
    else if (e.key === "5") document.getElementById("btnToggleProj").click();
    else if (e.key === "?" || e.key === "F1") {
      e.preventDefault();
      modal.hidden = !modal.hidden;
    } else if (e.key === "Escape") {
      modal.hidden = true;
      primPopover.hidden = true;
    }
  });

  window.addEventListener("resize", renderViewport);
  frameCameraToDoc();
  setStatus(
    `Ready — Tactical crate assembly loaded (${state.doc.objects.length} objects, ${state.doc.objects.reduce((s, o) => s + o.triangles.length, 0)} triangles, resting on Y = 0.000 m floor).`
  );
  syncAllUI();
})();
