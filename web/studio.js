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

  const PRIMITIVE_AXIS_SPECS = {
    Cube: [
      { label: "Width (m)", editable: true },
      { label: "Height (m)", editable: true },
      { label: "Depth (m)", editable: true },
    ],
    Cylinder: [
      { label: "Diameter (m)", editable: true },
      { label: "Height (m)", editable: true },
      { label: "Depth (locked)", editable: false },
    ],
    Cone: [
      { label: "Diameter (m)", editable: true },
      { label: "Height (m)", editable: true },
      { label: "Depth (locked)", editable: false },
    ],
    Torus: [
      { label: "Outer Ø (m)", editable: true },
      { label: "Tube Ø (m)", editable: true },
      { label: "Depth (locked)", editable: false },
    ],
    Sphere: [
      { label: "Diameter (m)", editable: true },
      { label: "Height (locked)", editable: false },
      { label: "Depth (locked)", editable: false },
    ],
    Plane: [
      { label: "Width (m)", editable: true },
      { label: "Height (m)", editable: true },
      { label: "Depth (0 m)", editable: false },
    ],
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

  // --- Pure-JS RFC 6234 SHA-256 fallback (for file:// or Node VM where crypto.subtle is unavailable) ---
  function sha256FallbackHex(bytes) {
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const hiBits = Math.floor(bitLen / 0x100000000);
    const loBits = bitLen >>> 0;
    buf[paddedLen - 8] = (hiBits >>> 24) & 0xff;
    buf[paddedLen - 7] = (hiBits >>> 16) & 0xff;
    buf[paddedLen - 6] = (hiBits >>> 8) & 0xff;
    buf[paddedLen - 5] = hiBits & 0xff;
    buf[paddedLen - 4] = (loBits >>> 24) & 0xff;
    buf[paddedLen - 3] = (loBits >>> 16) & 0xff;
    buf[paddedLen - 2] = (loBits >>> 8) & 0xff;
    buf[paddedLen - 1] = loBits & 0xff;

    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) {
        const j = off + i * 4;
        w[i] = ((buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, "0")).join("");
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  async function computeSha256Hex(text) {
    const bytes = utf8Bytes(text);
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      }
    } catch (_) {
      // Fall back to RFC 6234 JS implementation on non-secure origins (e.g. file://)
    }
    return sha256FallbackHex(bytes);
  }

  // --- Parametric Mesh Generator ---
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

  // --- Real Float32 Quantization Fidelity Evaluator (mirrors src/editor.rs::glb_bytes) ---
  function evaluateFloat32Fidelity(doc) {
    if (!doc || !doc.objects.length) {
      return { state: "idle", totalTriangles: 0, failingTriangles: 0, maxDriftPct: 0 };
    }
    let totalTriangles = 0;
    let failingTriangles = 0;
    let maxDriftPct = 0;

    for (const obj of doc.objects) {
      const vMap = new Map(obj.vertices.map((v) => [v.id, v.position]));
      for (const tri of obj.triangles) {
        totalTriangles++;
        const p0 = vMap.get(tri.vertices[0]);
        const p1 = vMap.get(tri.vertices[1]);
        const p2 = vMap.get(tri.vertices[2]);
        if (!p0 || !p1 || !p2) {
          failingTriangles++;
          maxDriftPct = Math.max(maxDriftPct, 100);
          continue;
        }
        const p = [p0, p1, p2];
        const origCross = cross3(sub3(p1, p0), sub3(p2, p0));
        const origLen = Math.hypot(origCross[0], origCross[1], origCross[2]);
        if (!Number.isFinite(origLen) || origLen < 1e-20) {
          failingTriangles++;
          maxDriftPct = Math.max(maxDriftPct, 100);
          continue;
        }
        const q = p.map((pt) => [Math.fround(pt[0]), Math.fround(pt[1]), Math.fround(pt[2])]);
        if (q.some((pt) => pt.some((c) => !Number.isFinite(c)))) {
          failingTriangles++;
          maxDriftPct = Math.max(maxDriftPct, 100);
          continue;
        }
        const qCross = cross3(sub3(q[1], q[0]), sub3(q[2], q[0]));
        const qLen = Math.hypot(qCross[0], qCross[1], qCross[2]);
        const aligned = dot3(origCross, qCross) > 0;
        const shortestEdge = Math.min(
          Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1], p[0][2] - p[1][2]),
          Math.hypot(p[1][0] - p[2][0], p[1][1] - p[2][1], p[1][2] - p[2][2]),
          Math.hypot(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])
        );
        const maxPosErr = Math.max(
          Math.hypot(p[0][0] - q[0][0], p[0][1] - q[0][1], p[0][2] - q[0][2]),
          Math.hypot(p[1][0] - q[1][0], p[1][1] - q[1][1], p[1][2] - q[1][2]),
          Math.hypot(p[2][0] - q[2][0], p[2][1] - q[2][1], p[2][2] - q[2][2])
        );
        const areaRatio = qLen / origLen;
        const areaDriftPct = Math.abs(areaRatio - 1) * 100;
        const posDriftPct = shortestEdge > 1e-18 ? (maxPosErr / shortestEdge) * 100 : 100;
        maxDriftPct = Math.max(maxDriftPct, areaDriftPct, posDriftPct);
        if (!aligned || areaRatio < 0.99 || areaRatio > 1.01 || maxPosErr > shortestEdge * 0.01) {
          failingTriangles++;
        }
      }
    }

    if (totalTriangles === 0) {
      return { state: "idle", totalTriangles: 0, failingTriangles: 0, maxDriftPct: 0 };
    }
    return {
      state: failingTriangles === 0 ? "ok" : "err",
      totalTriangles,
      failingTriangles,
      maxDriftPct,
    };
  }

  // --- Strict Wavefront OBJ Validator (mirrors src/lib.rs::inspect_obj_bytes) ---
  function segmentsIntersect2D(a, b, c, d, span) {
    const orient = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const areaEps = 1e-12 * span * span;
    const posEps = 1e-12 * span;
    const side = (v) => (v > areaEps ? 1 : v < -areaEps ? -1 : 0);
    const onSeg = (pt, p1, p2) =>
      pt[0] >= Math.min(p1[0], p2[0]) - posEps &&
      pt[0] <= Math.max(p1[0], p2[0]) + posEps &&
      pt[1] >= Math.min(p1[1], p2[1]) - posEps &&
      pt[1] <= Math.max(p1[1], p2[1]) + posEps;
    const abC = side(orient(a, b, c));
    const abD = side(orient(a, b, d));
    const cdA = side(orient(c, d, a));
    const cdB = side(orient(c, d, b));
    return (
      (abC * abD < 0 && cdA * cdB < 0) ||
      (abC === 0 && onSeg(c, a, b)) ||
      (abD === 0 && onSeg(d, a, b)) ||
      (cdA === 0 && onSeg(a, c, d)) ||
      (cdB === 0 && onSeg(b, c, d))
    );
  }

  function validateSimpleFace(points, line, precision) {
    const n = cross3(sub3(points[1], points[0]), sub3(points[2], points[0]));
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-10) throw new Error(`line ${line}: face has zero area${precision}`);
    const unit = [n[0] / len, n[1] / len, n[2] / len];
    const min = [...points[0]];
    const max = [...points[0]];
    for (const pt of points) {
      for (let k = 0; k < 3; k++) {
        if (pt[k] < min[k]) min[k] = pt[k];
        if (pt[k] > max[k]) max[k] = pt[k];
      }
    }
    const span = Math.max(1.0, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
    for (let i = 3; i < points.length; i++) {
      if (Math.abs(dot3(sub3(points[i], points[0]), unit)) > 1e-8 * span) {
        throw new Error(`line ${line}: nonplanar OBJ polygon is unsupported${precision}`);
      }
    }
    const absU = unit.map(Math.abs);
    const dropped = absU[0] >= absU[1] && absU[0] >= absU[2] ? 0 : absU[1] >= absU[2] ? 1 : 2;
    const axes = dropped === 0 ? [1, 2] : dropped === 1 ? [0, 2] : [0, 1];
    const proj = points.map((pt) => [pt[axes[0]], pt[axes[1]]]);
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
        if (segmentsIntersect2D(proj[i], proj[(i + 1) % points.length], proj[j], proj[(j + 1) % points.length], span)) {
          throw new Error(`line ${line}: self-intersecting OBJ polygon is unsupported${precision}`);
        }
      }
    }
    for (let i = 0; i < points.length; i++) {
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      const p2 = points[(i + 2) % points.length];
      const turn = dot3(cross3(sub3(p1, p0), sub3(p2, p1)), unit);
      if (turn < -1e-10 * span * span) {
        throw new Error(`line ${line}: concave OBJ polygon is unsupported${precision}`);
      }
    }
    for (let i = 2; i < points.length; i++) {
      const tri = cross3(sub3(points[i - 1], points[0]), sub3(points[i], points[0]));
      if (Math.hypot(tri[0], tri[1], tri[2]) < 1e-10) {
        throw new Error(`line ${line}: fan triangle has zero area${precision}`);
      }
    }
  }

  function inspectObjText(sourceText) {
    let vertices = 0;
    let texcoords = 0;
    let normals = 0;
    let faces = 0;
    let triangles = 0;
    let facesWithoutUv = 0;
    let facesWithoutNormal = 0;
    const positions = [];
    const repPositions = [];
    const boundsMin = [Infinity, Infinity, Infinity];
    const boundsMax = [-Infinity, -Infinity, -Infinity];

    const resolveIdx = (tok, count, line) => {
      if (!/^-?\d+$/.test(tok)) throw new Error(`line ${line}: invalid face index`);
      const v = parseInt(tok, 10);
      const resolved = v > 0 ? v - 1 : count + v;
      if (v === 0 || resolved < 0 || resolved >= count) {
        throw new Error(`line ${line}: face index outside declared geometry`);
      }
      return resolved;
    };

    const lines = sourceText.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = idx + 1;
      const content = lines[idx].split("#")[0].trim();
      if (!content) continue;
      const parts = content.split(/\s+/);
      const head = parts[0];
      if (head === "v") {
        if (parts.length < 4) throw new Error(`line ${line}: missing vertex coordinate`);
        const coords = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
        if (coords.some((n) => !Number.isFinite(n))) throw new Error(`line ${line}: non-finite vertex coordinate`);
        const rep = coords.map((n) => Math.fround(n));
        if (rep.some((n) => !Number.isFinite(n))) throw new Error(`line ${line}: coordinate exceeds float32 range`);
        positions.push(coords);
        repPositions.push(rep);
        for (let k = 0; k < 3; k++) {
          boundsMin[k] = Math.min(boundsMin[k], coords[k]);
          boundsMax[k] = Math.max(boundsMax[k], coords[k]);
        }
        vertices++;
      } else if (head === "vt") {
        if (parts.length < 3 || !Number.isFinite(Number(parts[1])) || !Number.isFinite(Number(parts[2]))) {
          throw new Error(`line ${line}: invalid texture coordinate`);
        }
        texcoords++;
      } else if (head === "vn") {
        if (parts.length < 4) throw new Error(`line ${line}: missing normal component`);
        const nv = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
        if (nv.some((n) => !Number.isFinite(n))) throw new Error(`line ${line}: invalid normal`);
        if (nv[0] === 0 && nv[1] === 0 && nv[2] === 0) throw new Error(`line ${line}: zero normal`);
        normals++;
      } else if (head === "f") {
        const corners = parts.slice(1);
        if (corners.length < 3) throw new Error(`line ${line}: face has fewer than three corners`);
        if (corners.length > 1024) throw new Error(`line ${line}: face exceeds 1024-corner validation limit`);
        const distinct = new Set();
        const faceVerts = [];
        let missingUv = false;
        let missingNormal = false;
        for (const corner of corners) {
          const fields = corner.split("/");
          if (fields.length > 3) throw new Error(`line ${line}: invalid face corner`);
          const vIdx = resolveIdx(fields[0], vertices, line);
          if (distinct.has(vIdx)) throw new Error(`line ${line}: repeated vertex in face`);
          distinct.add(vIdx);
          faceVerts.push(vIdx);
          if (fields[1]) resolveIdx(fields[1], texcoords, line);
          else missingUv = true;
          if (fields[2]) resolveIdx(fields[2], normals, line);
          else missingNormal = true;
        }
        const origPts = faceVerts.map((i) => positions[i]);
        const repPts = faceVerts.map((i) => repPositions[i]);
        validateSimpleFace(origPts, line, "");
        validateSimpleFace(repPts, line, " at float32 OBJ precision");
        for (let k = 2; k < origPts.length; k++) {
          const t0 = [origPts[0], origPts[k - 1], origPts[k]];
          const r0 = [repPts[0], repPts[k - 1], repPts[k]];
          const cOrig = cross3(sub3(t0[1], t0[0]), sub3(t0[2], t0[0]));
          const cRep = cross3(sub3(r0[1], r0[0]), sub3(r0[2], r0[0]));
          const aOrig = Math.hypot(cOrig[0], cOrig[1], cOrig[2]);
          const aRep = Math.hypot(cRep[0], cRep[1], cRep[2]);
          const shortEdge = Math.min(
            Math.hypot(t0[0][0] - t0[1][0], t0[0][1] - t0[1][1], t0[0][2] - t0[1][2]),
            Math.hypot(t0[1][0] - t0[2][0], t0[1][1] - t0[2][1], t0[1][2] - t0[2][2]),
            Math.hypot(t0[2][0] - t0[0][0], t0[2][1] - t0[0][1], t0[2][2] - t0[0][2])
          );
          const maxErr = Math.max(
            Math.hypot(t0[0][0] - r0[0][0], t0[0][1] - r0[0][1], t0[0][2] - r0[0][2]),
            Math.hypot(t0[1][0] - r0[1][0], t0[1][1] - r0[1][1], t0[1][2] - r0[1][2]),
            Math.hypot(t0[2][0] - r0[2][0], t0[2][1] - r0[2][1], t0[2][2] - r0[2][2])
          );
          const ratio = aRep / aOrig;
          if (ratio < 0.99 || ratio > 1.01 || maxErr > shortEdge * 0.01) {
            throw new Error(`line ${line}: OBJ face loses shape beyond 1% at float32 precision`);
          }
        }
        faces++;
        triangles += corners.length - 2;
        if (missingUv) facesWithoutUv++;
        if (missingNormal) facesWithoutNormal++;
      }
    }

    if (vertices === 0 || faces === 0) throw new Error("OBJ needs vertices and faces");
    const warnings = [];
    if (facesWithoutUv > 0) warnings.push(`${facesWithoutUv} faces lack complete UV coordinates`);
    if (facesWithoutNormal > 0) warnings.push(`${facesWithoutNormal} faces lack complete normals`);

    return {
      schema_version: 1,
      vertices,
      texture_coordinates: texcoords,
      normals,
      faces,
      triangles_after_fan: triangles,
      bounds_min: boundsMin,
      bounds_max: boundsMax,
      warnings,
    };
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
    const base = createPrimitiveDoc("Cube", [1.20, 0.72, 0.84]);
    snapObjectFloor(base, 1);
    base.objects[0].name = "Crate Chassis";
    base.materials[0] = {
      id: base.materials[0].id,
      name: "Tactical Gunmetal",
      base_color: [0.24, 0.285, 0.36, 1.0],
      metallic: 0.48,
      roughness: 0.44,
    };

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

    const vMap = new Map(lidVerts.map((v) => [v.id, v]));
    const topLidFace =
      lidTris.find((t) => {
        const pts = t.vertices.map((id) => vMap.get(id).position);
        const n = norm3(cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0])));
        return n[1] > 0.9;
      })?.id || lidTris[0].id;

    return { doc: base, selectedObj: lidObjId, highlightFace: topLidFace };
  }

  // --- Studio State (O(1) revision tracking replaces expensive JSON.stringify dirty checks) ---
  const initial = buildShowcaseCrate();
  const state = {
    activeWorkspace: "mesh",
    meshStatus: { msg: "Ready — Tactical crate assembly loaded.", kind: "ok" },
    objStatus: { msg: "Open a Wavefront OBJ or generate a reference cube to inspect and transform.", kind: "ok" },
    doc: initial.doc,
    revision: 1,
    nextRevision: 2,
    savedRevision: 1,
    docName: "tactical-crate.mstrike.json",
    undoStack: [],
    redoStack: [],
    mode: "face",
    selectedObject: initial.selectedObj,
    selectedVertex: null,
    selectedFace: initial.highlightFace,
    filterQuery: "",
    page: 0,
    primKind: "Cube",
    emptyPrimKind: "Cube",
    fidelity: { state: "ok", totalTriangles: 24, failingTriangles: 0, maxDriftPct: 0 },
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
      activePreset: "threeQuarter",
    },
    objCamera: {
      yaw: 38,
      pitch: 24,
      distance: 3.0,
      target: [0, 0, 0],
      fov: 42,
      projection: "perspective",
      shading: "litWire",
      showGrid: true,
      showBounds: true,
      activePreset: "threeQuarter",
    },
    lastScreenTris: [],
    lastScreenVerts: [],
    gizmoArms: [],
    objGizmoArms: [],
    pendingGuardAction: null,
  };

  function isDirty() {
    return Boolean(state.doc) && state.revision !== state.savedRevision;
  }

  function revalidateSelectionAndMaterial() {
    if (!state.doc || !state.doc.objects.length) {
      state.selectedObject = null;
      state.selectedVertex = null;
      state.selectedFace = null;
      return;
    }
    let activeObj = state.doc.objects.find((o) => o.id === state.selectedObject);
    if (!activeObj) {
      activeObj = state.doc.objects[0];
      state.selectedObject = activeObj.id;
    }
    if (state.selectedVertex !== null) {
      const exists = state.doc.objects.some((o) => o.vertices.some((v) => v.id === state.selectedVertex));
      if (!exists) {
        state.selectedVertex = state.mode === "vertex" ? (activeObj.vertices[0]?.id ?? null) : null;
      }
    } else if (state.mode === "vertex") {
      state.selectedVertex = activeObj.vertices[0]?.id ?? null;
    }
    if (state.selectedFace !== null) {
      const exists = state.doc.objects.some((o) => o.triangles.some((t) => t.id === state.selectedFace));
      if (!exists) {
        state.selectedFace = state.mode === "face" ? (activeObj.triangles[0]?.id ?? null) : null;
      }
    } else if (state.mode === "face") {
      state.selectedFace = activeObj.triangles[0]?.id ?? null;
    }
    syncMaterialInputsFromObject(activeObj);
  }

  function pushTransaction(mutator, statusMsg) {
    if (!state.doc) return;
    const prevDoc = cloneDoc(state.doc);
    const prevRev = state.revision;
    try {
      const candidate = cloneDoc(state.doc);
      mutator(candidate);
      state.undoStack.push({ doc: prevDoc, rev: prevRev });
      if (state.undoStack.length > 100) state.undoStack.shift();
      state.redoStack = [];
      state.doc = candidate;
      state.revision = state.nextRevision++;
      revalidateSelectionAndMaterial();
      setStatus(statusMsg, "ok");
      syncAllUI();
    } catch (err) {
      setStatus(err.message || String(err), "err");
    }
  }

  // --- Slider Progress Sync (Modern Web Guidance slider pattern) ---
  function syncSliderVisual(slider) {
    if (!slider || !slider.style || typeof slider.style.setProperty !== "function") return;
    const min = Number(slider.min || 0);
    const max = Number(slider.max || 100);
    const val = Number(slider.value || 0);
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    slider.style.setProperty("--slider-progress", `${pct.toFixed(2)}%`);
  }

  function syncAllSliders() {
    for (const id of ["faceInset", "matMetallic", "matRoughness"]) {
      syncSliderVisual(document.getElementById(id));
    }
  }

  // --- 3D Camera & Studio PBR Shader ---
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
    const albedo = isClay ? [0.72, 0.75, 0.80] : mat.base_color.slice(0, 3);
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
    const amb = [0.13 + 0.11 * hemi, 0.14 + 0.11 * hemi, 0.18 + 0.12 * hemi];

    const halfVec = norm3([keyDir[0] + viewDir[0], keyDir[1] + viewDir[1], keyDir[2] + viewDir[2]]);
    const shininess = Math.min(256, Math.max(4, 2 / Math.max(0.001, rough ** 4) - 2));
    const specLobe = Math.max(0, dot3(n, halfVec)) ** shininess;
    const specNorm = Math.min(3.2, (shininess + 8) / 32) * (1 - rough * 0.65);
    const fresnel = (1 - ndV) ** 4;

    const diffWeight = Math.max(0.12, 1 - metal * 0.82);
    const keyTint = [1.02, 0.99, 0.95];
    const fillTint = [0.76, 0.86, 1.0];
    const rimTint = [1.0, 0.85, 0.70];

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

  function frameCameraToBounds(cam, b) {
    if (!b) return;
    cam.target = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) * 0.5);
    const dx = b.max[0] - b.min[0];
    const dy = b.max[1] - b.min[1];
    const dz = b.max[2] - b.min[2];
    const radius = Math.max(0.15, Math.hypot(dx, dy, dz) * 0.5);
    const halfFov = ((cam.fov * Math.PI) / 180) * 0.5;
    cam.distance = Math.min(250000, Math.max(0.3, (radius / Math.tan(halfFov)) * 1.48));
  }

  function frameCameraToDoc() {
    frameCameraToBounds(state.camera, computeBounds(state.doc));
  }

  // --- Shared Canvas 3D Viewport Renderer (powers both Mesh Studio & live OBJ Batch Preview) ---
  const canvas = document.getElementById("viewportCanvas");
  const ctx = canvas.getContext("2d");

  function drawLine3D(c2d, cam, basis, a, b, stroke, lineWidth, w, h) {
    const steps = 6;
    c2d.beginPath();
    c2d.strokeStyle = stroke;
    c2d.lineWidth = lineWidth;
    let started = false;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const q = projectPoint(cam, basis, p, w, h);
      if (q) {
        if (!started) {
          c2d.moveTo(q.x, q.y);
          started = true;
        } else {
          c2d.lineTo(q.x, q.y);
        }
      } else {
        started = false;
      }
    }
    c2d.stroke();
  }

  // Operate Mode Signature Move: Live Calibrated Metric + Source 2 Hammer-Unit Scale Datum Bar
  function drawHammerScaleDatumBar(c2d, cam, basis, bounds, w, h, hudRowId) {
    const p0 = projectPoint(cam, basis, cam.target, w, h);
    const p1 = projectPoint(
      cam,
      basis,
      [cam.target[0] + basis.right[0], cam.target[1] + basis.right[1], cam.target[2] + basis.right[2]],
      w,
      h
    );
    if (!p0 || !p1) return;
    const pxPerMetre = Math.max(0.01, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const candidates = [0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 25.0, 50.0, 100.0];
    let chosenM = 1.0;
    for (const step of candidates) {
      chosenM = step;
      const px = step * pxPerMetre;
      if (px >= 56 && px <= 136) break;
    }
    const barPx = Math.max(48, Math.min(140, chosenM * pxPerMetre));
    const hu = chosenM * HAMMER_UNITS_PER_METRE;
    const scaleText = chosenM >= 1 ? `${chosenM.toFixed(1)} m · ${hu.toFixed(1)} hu` : `${chosenM.toFixed(2)} m · ${hu.toFixed(1)} hu`;

    let datumText = "Y=0 Datum";
    let datumCol = "#92a4c0";
    if (bounds) {
      if (Math.abs(bounds.min[1]) <= 0.002) {
        datumText = "Y=0 Grounded";
        datumCol = "#4ade80";
      } else {
        datumText = `ΔY ${bounds.min[1] >= 0 ? "+" : ""}${bounds.min[1].toFixed(2)}m`;
        datumCol = "#fbbf24";
      }
    }

    const boxH = 34;
    const padX = 10;
    const leftW = Math.max(barPx, scaleText.length * 6.5);
    const rightW = datumText.length * 6.5 + 8;
    const boxW = padX * 2 + leftW + 14 + rightW;
    const hudRow = document.getElementById(hudRowId);
    const hudH = hudRow && hudRow.offsetHeight ? hudRow.offsetHeight : 28;
    const x = 10;
    const y = h - hudH - boxH - 18;
    if (y < 70 || x + boxW > w - 10) return;

    c2d.beginPath();
    if (typeof c2d.roundRect === "function") {
      c2d.roundRect(x, y, boxW, boxH, 6);
    } else {
      c2d.rect(x, y, boxW, boxH);
    }
    c2d.fillStyle = "rgba(14, 21, 37, 0.90)";
    c2d.fill();
    c2d.strokeStyle = "#25324a";
    c2d.lineWidth = 1;
    c2d.stroke();

    const rx0 = x + padX;
    const rx1 = rx0 + barPx;
    const ry = y + boxH - 8;
    c2d.beginPath();
    c2d.moveTo(rx0, ry);
    c2d.lineTo(rx1, ry);
    c2d.moveTo(rx0, ry - 5);
    c2d.lineTo(rx0, ry + 1);
    c2d.moveTo(rx1, ry - 5);
    c2d.lineTo(rx1, ry + 1);
    c2d.strokeStyle = "#60a5fa";
    c2d.lineWidth = 1.4;
    c2d.stroke();

    const mid = (rx0 + rx1) * 0.5;
    c2d.beginPath();
    c2d.moveTo(mid, ry - 3.5);
    c2d.lineTo(mid, ry);
    c2d.strokeStyle = "#92a4c0";
    c2d.lineWidth = 1;
    c2d.stroke();

    c2d.font = "600 10.5px 'Cascadia Mono', Consolas, monospace";
    c2d.fillStyle = "#f1f5fb";
    c2d.fillText(scaleText, rx0, y + 13);

    const sepX = rx0 + leftW + 7;
    c2d.beginPath();
    c2d.moveTo(sepX, y + 6);
    c2d.lineTo(sepX, y + boxH - 6);
    c2d.strokeStyle = "#25324a";
    c2d.lineWidth = 1;
    c2d.stroke();

    c2d.fillStyle = datumCol;
    c2d.fillText(datumText, sepX + 8, y + 20);
  }

  function renderSceneToCanvas(targetCanvas, targetStage, doc, cam, opts = {}) {
    if (!targetCanvas || !targetStage) return { tris: [], verts: [], gizmoArms: [] };
    const c2d = targetCanvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, targetStage.clientWidth || 640);
    const h = Math.max(180, targetStage.clientHeight || 420);
    if (targetCanvas.width !== Math.floor(w * dpr) || targetCanvas.height !== Math.floor(h * dpr)) {
      targetCanvas.width = Math.floor(w * dpr);
      targetCanvas.height = Math.floor(h * dpr);
    }
    c2d.save();
    c2d.scale(dpr, dpr);

    // Cobalt-tinted optical studio backdrop
    const grad = c2d.createRadialGradient(w * 0.5, h * 0.44, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, "#121b2e");
    grad.addColorStop(1, "#090d16");
    c2d.fillStyle = grad;
    c2d.fillRect(0, 0, w, h);

    const basis = cameraBasis(cam);

    // Ground Grid (y = 0)
    if (cam.showGrid) {
      const step = cam.distance > 40 ? 5.0 : cam.distance > 14 ? 1.0 : 0.25;
      const count = 12;
      const ext = count * step;
      for (let i = -count; i <= count; i++) {
        if (i === 0) continue;
        const off = i * step;
        const major = i % 4 === 0;
        const col = major ? "rgba(84, 108, 148, 0.46)" : "rgba(44, 58, 84, 0.36)";
        const lw = major ? 1.0 : 0.75;
        drawLine3D(c2d, cam, basis, [-ext, 0, off], [ext, 0, off], col, lw, w, h);
        drawLine3D(c2d, cam, basis, [off, 0, -ext], [off, 0, ext], col, lw, w, h);
      }
      const axSpan = Math.max(2.5, cam.distance * 1.25);
      drawLine3D(c2d, cam, basis, [-axSpan, 0, 0], [axSpan, 0, 0], "rgba(255, 122, 122, 0.65)", 1.3, w, h);
      drawLine3D(c2d, cam, basis, [0, 0, -axSpan], [0, 0, axSpan], "rgba(108, 176, 255, 0.65)", 1.3, w, h);
      drawLine3D(c2d, cam, basis, [0, 0, 0], [0, axSpan * 0.45, 0], "rgba(74, 222, 128, 0.48)", 1.15, w, h);
    }

    const screenTris = [];
    const screenVerts = [];
    let bounds = null;

    if (doc) {
      bounds = computeBounds(doc);
      if (cam.showBounds && bounds) {
        const { min, max } = bounds;
        const c = [
          [min[0], min[1], min[2]], [max[0], min[1], min[2]],
          [max[0], max[1], min[2]], [min[0], max[1], min[2]],
          [min[0], min[1], max[2]], [max[0], min[1], max[2]],
          [max[0], max[1], max[2]], [min[0], max[1], max[2]],
        ];
        const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
        for (const [e0, e1] of edges) {
          drawLine3D(c2d, cam, basis, c[e0], c[e1], "rgba(96, 165, 250, 0.36)", 0.95, w, h);
        }
      }

      const matMap = new Map((doc.materials || []).map((m) => [m.id, m]));
      const fallbackMat = { base_color: [0.74, 0.78, 0.85, 1], metallic: 0.14, roughness: 0.50 };

      for (const obj of doc.objects) {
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
          screenTris.push({
            id: t.id,
            pts: [q0, q1, q2],
            depth: (q0.depth + q1.depth + q2.depth) / 3,
            fill: shadeTriangle(cam, basis, normal, centroid, mat),
            mat,
            normal,
            centroid,
          });
        }

        if (opts.interactive) {
          for (const v of obj.vertices) {
            const q = projectPoint(cam, basis, v.position, w, h);
            if (q) screenVerts.push({ id: v.id, x: q.x, y: q.y, depth: q.depth });
          }
        }
      }

      screenTris.sort((a, b) => b.depth - a.depth);

      let selectedNormal = null;
      const drawFill = cam.shading !== "wire";
      const drawWire = cam.shading === "litWire" || cam.shading === "wire";

      for (const tri of screenTris) {
        c2d.beginPath();
        c2d.moveTo(tri.pts[0].x, tri.pts[0].y);
        c2d.lineTo(tri.pts[1].x, tri.pts[1].y);
        c2d.lineTo(tri.pts[2].x, tri.pts[2].y);
        c2d.closePath();

        if (drawFill) {
          c2d.fillStyle = tri.fill;
          c2d.fill();
          c2d.strokeStyle = tri.fill;
          c2d.lineWidth = 0.45;
          c2d.stroke();
        }
        if (drawWire) {
          c2d.strokeStyle =
            cam.shading === "wire"
              ? `rgba(${Math.round(tri.mat.base_color[0] * 220 + 35)}, ${Math.round(tri.mat.base_color[1] * 220 + 35)}, ${Math.round(tri.mat.base_color[2] * 220 + 35)}, 0.92)`
              : "rgba(10, 14, 24, 0.56)";
          c2d.lineWidth = cam.shading === "wire" ? 1.15 : 0.85;
          c2d.stroke();
        }
        if (opts.interactive && opts.selectedFace === tri.id) {
          c2d.fillStyle = "rgba(249, 115, 22, 0.36)";
          c2d.fill();
          c2d.strokeStyle = "#fb923c";
          c2d.lineWidth = 2.0;
          c2d.stroke();
          selectedNormal = { centroid: tri.centroid, normal: tri.normal };
        }
      }

      if (selectedNormal) {
        const len = Math.max(0.08, cam.distance * 0.095);
        const tip = [0, 1, 2].map((k) => selectedNormal.centroid[k] + selectedNormal.normal[k] * len);
        const cP = projectPoint(cam, basis, selectedNormal.centroid, w, h);
        const tP = projectPoint(cam, basis, tip, w, h);
        if (cP && tP) {
          c2d.beginPath();
          c2d.moveTo(cP.x, cP.y);
          c2d.lineTo(tP.x, tP.y);
          c2d.strokeStyle = "#f97316";
          c2d.lineWidth = 2.2;
          c2d.stroke();

          c2d.beginPath();
          c2d.arc(cP.x, cP.y, 3.0, 0, Math.PI * 2);
          c2d.fillStyle = "#fb923c";
          c2d.fill();

          const dx = tP.x - cP.x;
          const dy = tP.y - cP.y;
          const dl = Math.hypot(dx, dy);
          if (dl > 4) {
            const ux = dx / dl, uy = dy / dl;
            const px = -uy, py = ux;
            c2d.beginPath();
            c2d.moveTo(tP.x, tP.y);
            c2d.lineTo(tP.x - ux * 9 + px * 4.5, tP.y - uy * 9 + py * 4.5);
            c2d.lineTo(tP.x - ux * 9 - px * 4.5, tP.y - uy * 9 - py * 4.5);
            c2d.closePath();
            c2d.fillStyle = "#f97316";
            c2d.fill();
          }

          c2d.font = "600 11px 'Cascadia Mono', Consolas, monospace";
          c2d.fillStyle = "#fdba74";
          c2d.fillText("+N", tP.x + 8, tP.y - 4);
        }
      }

      if (opts.interactive && (opts.mode === "vertex" || opts.selectedVertex !== null)) {
        for (const v of screenVerts) {
          const isSel = v.id === opts.selectedVertex;
          if (isSel) {
            c2d.beginPath();
            c2d.arc(v.x, v.y, 8.5, 0, Math.PI * 2);
            c2d.fillStyle = "rgba(249, 115, 22, 0.28)";
            c2d.fill();

            c2d.beginPath();
            c2d.arc(v.x, v.y, 4.8, 0, Math.PI * 2);
            c2d.fillStyle = "#f97316";
            c2d.fill();
            c2d.strokeStyle = "#f1f5fb";
            c2d.lineWidth = 1.3;
            c2d.stroke();
          } else if (opts.mode === "vertex") {
            c2d.beginPath();
            c2d.arc(v.x, v.y, 2.6, 0, Math.PI * 2);
            c2d.fillStyle = "rgba(226, 236, 250, 0.78)";
            c2d.fill();
          }
        }
      }

      drawHammerScaleDatumBar(c2d, cam, basis, bounds, w, h, opts.hudRowId || "vpHudRow");
    }

    const gizmoArms = drawGizmo(c2d, basis, w - 48, 52, 32);
    c2d.restore();
    return { tris: screenTris, verts: screenVerts, gizmoArms };
  }

  function renderViewport() {
    const stage = document.getElementById("viewportStage");
    const out = renderSceneToCanvas(canvas, stage, state.doc, state.camera, {
      interactive: true,
      mode: state.mode,
      selectedFace: state.selectedFace,
      selectedVertex: state.selectedVertex,
      hudRowId: "vpHudRow",
    });
    state.lastScreenTris = out.tris;
    state.lastScreenVerts = out.verts;
    state.gizmoArms = out.gizmoArms;
  }

  function drawGizmo(c2d, basis, cx, cy, radius) {
    c2d.beginPath();
    c2d.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    c2d.fillStyle = "rgba(14, 21, 37, 0.88)";
    c2d.fill();
    c2d.strokeStyle = "#25324a";
    c2d.lineWidth = 1;
    c2d.stroke();

    const axes = [
      { label: "X", dir: [1, 0, 0], color: "#ff7a7a", preset: "right" },
      { label: "Y", dir: [0, 1, 0], color: "#4ade80", preset: "top" },
      { label: "Z", dir: [0, 0, 1], color: "#6cb0ff", preset: "front" },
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

    for (const arm of axes) {
      c2d.beginPath();
      c2d.moveTo(cx, cy);
      c2d.lineTo(arm.x, arm.y);
      c2d.strokeStyle = arm.color;
      c2d.lineWidth = 2;
      c2d.stroke();

      c2d.beginPath();
      c2d.arc(arm.x, arm.y, 8.2, 0, Math.PI * 2);
      c2d.fillStyle = arm.color;
      c2d.fill();

      c2d.font = "700 10px 'Segoe UI', Inter, sans-serif";
      c2d.fillStyle = "#0a0e17";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.fillText(arm.label, arm.x, arm.y + 0.5);
    }
    c2d.textAlign = "start";
    c2d.textBaseline = "alphabetic";
    return axes;
  }

  function pointInTri2D(px, py, pts) {
    const [a, b, c] = pts;
    const e1 = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    const e2 = (c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x);
    const e3 = (a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x);
    return (e1 >= 0 && e2 >= 0 && e3 >= 0) || (e1 <= 0 && e2 <= 0 && e3 <= 0);
  }

  // --- Lightweight Camera-Only HUD & Render Loop (decoupled from DOM sync during drag!) ---
  let pendingRaf = null;
  function updateCameraHudText() {
    if (!state.doc) {
      document.getElementById("hudLeft").textContent = "Empty workspace";
      return;
    }
    const triTotal = state.doc.objects.reduce((s, o) => s + o.triangles.length, 0);
    const vtxTotal = state.doc.objects.reduce((s, o) => s + o.vertices.length, 0);
    const modeName = state.mode === "vertex" ? "Vertices (V)" : "Faces (T)";
    document.getElementById("hudLeft").textContent = `${modeName} · ${state.doc.objects.length} obj · ${vtxTotal} vtx · ${triTotal} tris · Yaw ${Math.round(state.camera.yaw)}° Pitch ${Math.round(state.camera.pitch)}°`;
  }

  function syncCameraPresetButtons() {
    document.querySelectorAll("[data-cam]").forEach((b) => {
      const active = b.dataset.cam === state.camera.activePreset;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  function scheduleViewportRender() {
    updateCameraHudText();
    if (typeof requestAnimationFrame !== "function") {
      renderViewport();
      return;
    }
    if (pendingRaf !== null) return;
    pendingRaf = requestAnimationFrame(() => {
      pendingRaf = null;
      renderViewport();
    });
  }

  // --- UI Synchronization ---
  function renderStatus(msg, kind = "ok") {
    document.getElementById("statusMessage").textContent = msg;
    const dot = document.getElementById("statusDot");
    dot.className = `status-dot is-${kind}`;
  }

  function setStatus(msg, kind = "ok", workspace = state.activeWorkspace) {
    if (workspace === "obj") state.objStatus = { msg, kind };
    else state.meshStatus = { msg, kind };
    if (workspace === state.activeWorkspace) {
      renderStatus(msg, kind);
    }
  }

  function syncFidelityBadge() {
    const res = evaluateFloat32Fidelity(state.doc);
    state.fidelity = res;
    const bar = document.getElementById("fidelityBar");
    const text = document.getElementById("fidelityText");
    const icon = document.getElementById("fidelityIcon");
    if (!bar || !text) return;
    bar.dataset.state = res.state;
    if (res.state === "idle") {
      text.textContent = "No geometry loaded for float32 check";
      if (icon) icon.innerHTML = `<circle cx="8" cy="8" r="5"/>`;
    } else if (res.state === "ok") {
      text.textContent = `float32 glTF 2.0 Fidelity Passed (${res.maxDriftPct.toFixed(4)}% max drift)`;
      if (icon) icon.innerHTML = `<path d="M3.2 8.2 6.4 11.4 12.8 4.8"/>`;
    } else {
      text.textContent = `float32 Fidelity Failed: ${res.failingTriangles} tri(s) >1% (${res.maxDriftPct.toFixed(2)}%)`;
      if (icon) icon.innerHTML = `<path d="M8 3.2 13.5 12.8h-11L8 3.2ZM8 6.8v2.8m0 1.6v.4"/>`;
    }
  }

  function syncAllUI() {
    const hasDoc = Boolean(state.doc);
    document.getElementById("emptyOverlay").hidden = hasDoc;
    document.getElementById("vpToolbar").hidden = !hasDoc;
    document.getElementById("vpHudRow").hidden = !hasDoc;
    document.getElementById("inspectorActiveCards").hidden = !hasDoc;
    document.getElementById("inspectorEmptyBuilder").hidden = hasDoc;

    const dirty = isDirty();
    document.getElementById("docTitle").textContent = hasDoc ? state.docName : "No active mesh";
    document.getElementById("docDot").className = `doc-dot ${!hasDoc ? "is-empty" : dirty ? "is-dirty" : "is-saved"}`;
    const stateTag = document.getElementById("inspectorStateTag");
    stateTag.textContent = !hasDoc ? "Empty" : dirty ? "Unsaved" : "Saved";
    stateTag.className = `status-tag ${!hasDoc ? "is-empty" : dirty ? "is-dirty" : "is-saved"}`;

    document.getElementById("btnHeaderUndo").disabled = !hasDoc || state.undoStack.length === 0;
    document.getElementById("btnHeaderRedo").disabled = !hasDoc || state.redoStack.length === 0;

    // Disable EVERY mesh-dependent control cleanly when workspace is empty (zero silent no-ops / zero crashes!)
    for (const id of [
      "btnClearScene",
      "btnExportGltf",
      "btnExportObj",
      "btnSaveJson",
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
      "vtxX",
      "vtxY",
      "vtxZ",
      "faceInset",
      "faceRaise",
      "moveX",
      "moveY",
      "moveZ",
      "scaleFactor",
      "matColorPicker",
      "matMetallic",
      "matRoughness",
    ]) {
      const el = document.getElementById(id);
      if (el) el.disabled = !hasDoc;
    }
    document.querySelectorAll("[data-preset]").forEach((chip) => {
      chip.disabled = !hasDoc;
    });

    const modeV = document.getElementById("modeVertices");
    const modeF = document.getElementById("modeFaces");
    modeV.classList.toggle("is-active", state.mode === "vertex");
    modeV.setAttribute("aria-selected", String(state.mode === "vertex"));
    modeF.classList.toggle("is-active", state.mode === "face");
    modeF.setAttribute("aria-selected", String(state.mode === "face"));
    document.getElementById("vertexControls").hidden = state.mode !== "vertex";
    document.getElementById("faceControls").hidden = state.mode !== "face";

    syncFidelityBadge();
    syncCameraPresetButtons();
    syncAllSliders();

    if (!hasDoc) {
      document.getElementById("outlinerTriBadge").textContent = "0 tris";
      document.getElementById("objectList").innerHTML = `<div class="helper-copy">No objects in scene.</div>`;
      document.getElementById("elementTable").innerHTML = "";
      document.getElementById("elementCountLabel").textContent = "0 elements";
      document.getElementById("pageIndicator").textContent = "1 / 1";
      document.getElementById("btnPagePrev").disabled = true;
      document.getElementById("btnPageNext").disabled = true;
      document.getElementById("activeSelectionTag").textContent = "No selection";
      document.getElementById("boundsReadout").innerHTML = `<div class="helper-copy">No geometry loaded.</div>`;
      document.getElementById("hudLeft").textContent = "Empty workspace";
      document.getElementById("hudRight").textContent = "0.00 × 0.00 × 0.00 m";
      renderViewport();
      return;
    }

    const triTotal = state.doc.objects.reduce((s, o) => s + o.triangles.length, 0);
    document.getElementById("outlinerTriBadge").textContent = `${triTotal} tris`;

    // Object list — semantic focusable <button> elements!
    const matMap = new Map(state.doc.materials.map((m) => [m.id, m]));
    const objContainer = document.getElementById("objectList");
    objContainer.innerHTML = "";
    for (const obj of state.doc.objects) {
      const mat = matMap.get(obj.triangles[0]?.material);
      const rgb = mat
        ? `rgb(${Math.round(mat.base_color[0] * 255)}, ${Math.round(mat.base_color[1] * 255)}, ${Math.round(mat.base_color[2] * 255)})`
        : "#92a4c0";
      const isActive = state.selectedObject === obj.id;
      const row = document.createElement("button");
      row.type = "button";
      row.className = `object-item ${isActive ? "is-active" : ""}`;
      row.setAttribute("aria-pressed", String(isActive));

      const leftSpan = document.createElement("span");
      leftSpan.className = "obj-left";
      const swatchEl = document.createElement("i");
      swatchEl.className = "obj-swatch";
      swatchEl.style.background = rgb;
      const nameSpan = document.createElement("span");
      nameSpan.className = "obj-name";
      nameSpan.textContent = obj.name;
      leftSpan.appendChild(swatchEl);
      leftSpan.appendChild(nameSpan);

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

    // Element Table — semantic role="option" + aria-selected!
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
        const selected = state.selectedVertex === v.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `elem-row ${selected ? "is-selected" : ""}`;
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", String(selected));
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
        const selected = state.selectedFace === f.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `elem-row ${selected ? "is-selected" : ""}`;
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", String(selected));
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

    updateCameraHudText();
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
    syncAllSliders();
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
    const fidelity = evaluateFloat32Fidelity(doc);
    if (fidelity.state !== "ok") {
      throw new Error(
        `glTF 2.0 export blocked: ${fidelity.failingTriangles} triangle(s) exceed 1% float32 drift (max ${fidelity.maxDriftPct.toFixed(2)}%). Move geometry nearer the origin or enlarge it.`
      );
    }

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
    // Validate strictly before importing
    inspectObjText(text);
    const rawPos = [];
    const faces = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      if (parts[0] === "v" && parts.length >= 4) {
        const coords = parts.slice(1, 4).map(Number);
        rawPos.push(coords.map((c) => round6(c * scale)));
      } else if (parts[0] === "f" && parts.length >= 4) {
        const idx = parts.slice(1).map((tok) => {
          const v = parseInt(tok.split("/")[0], 10);
          return v > 0 ? v - 1 : rawPos.length + v;
        });
        for (let k = 2; k < idx.length; k++) faces.push([idx[0], idx[k - 1], idx[k]]);
      }
    }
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
      materials: [{ id: matId, name: "Imported PBR", base_color: [0.74, 0.78, 0.85, 1], metallic: 0.15, roughness: 0.52 }],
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

  // --- Dialog Helper (supports real native <dialog>.showModal() + VM test mock fallback) ---
  function openDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.open = true;
      dlg.hidden = false;
    }
  }

  function closeDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === "function") {
      if (dlg.open) dlg.close();
    } else {
      dlg.open = false;
      dlg.hidden = true;
    }
  }

  function isDialogOpen(dlg) {
    return Boolean(dlg && (dlg.open || (typeof dlg.showModal !== "function" && !dlg.hidden)));
  }

  // Light-dismiss fallback for browsers without native dialog `closedby="any"`
  if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) closeDialog(dialog);
      });
    });
  }

  // --- Unsaved Changes Guard ---
  const confirmModal = document.getElementById("confirmModal");
  function guardUnsavedChanges(actionDesc, proceedFn) {
    if (!isDirty()) {
      proceedFn();
      return;
    }
    state.pendingGuardAction = proceedFn;
    document.getElementById("confirmMessage").textContent =
      `You have unsaved edits to ${state.docName}. Save a portable .mstrike.json backup before ${actionDesc}?`;
    openDialog(confirmModal);
  }

  function saveCurrentDocumentJson() {
    if (!state.doc) return;
    const json = JSON.stringify(state.doc, null, 2);
    state.savedRevision = state.revision;
    const filename = state.docName.endsWith(".mstrike.json")
      ? state.docName
      : state.docName.replace(/\.mstrike$/, "") + ".mstrike.json";
    state.docName = filename;
    downloadBlob(filename, json, "application/json");
    setStatus(`Saved portable JSON mesh document (${filename}).`);
    syncAllUI();
  }

  document.getElementById("btnConfirmCancel").addEventListener("click", () => {
    state.pendingGuardAction = null;
    closeDialog(confirmModal);
  });
  document.getElementById("btnConfirmClose").addEventListener("click", () => {
    state.pendingGuardAction = null;
    closeDialog(confirmModal);
  });
  document.getElementById("btnConfirmDiscard").addEventListener("click", () => {
    const fn = state.pendingGuardAction;
    state.pendingGuardAction = null;
    closeDialog(confirmModal);
    if (fn) fn();
  });
  document.getElementById("btnConfirmSave").addEventListener("click", () => {
    saveCurrentDocumentJson();
    const fn = state.pendingGuardAction;
    state.pendingGuardAction = null;
    closeDialog(confirmModal);
    if (fn) fn();
  });

  // --- Viewport Pointer & Keyboard Event Wiring (decoupled from DOM rebuilds!) ---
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
    if (state.camera.activePreset !== null) {
      state.camera.activePreset = null;
      syncCameraPresetButtons();
    }
    scheduleViewportRender();
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!dragState) return;
    const wasClick = !dragState.moved && dragState.button === 0;
    dragState = null;
    if (!wasClick) return;

    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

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
      scheduleViewportRender();
    },
    { passive: false }
  );

  // Keyboard orbit / pan / zoom when canvas is focused
  canvas.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 28 : 22;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (e.shiftKey) {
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
      state.camera.activePreset = null;
      syncCameraPresetButtons();
      scheduleViewportRender();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      state.camera.distance = Math.max(0.2, state.camera.distance * 0.86);
      scheduleViewportRender();
    } else if (e.key === "-") {
      e.preventDefault();
      state.camera.distance = Math.min(100000, state.camera.distance * 1.16);
      scheduleViewportRender();
    }
  });

  function applyCameraPreset(preset) {
    state.camera.activePreset = preset;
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
    syncCameraPresetButtons();
    const projBtn = document.getElementById("btnToggleProj");
    projBtn.textContent = state.camera.projection === "perspective" ? "Persp" : "Ortho";
    projBtn.setAttribute("aria-pressed", String(state.camera.projection === "orthographic"));
    scheduleViewportRender();
  }

  document.querySelectorAll("[data-cam]").forEach((btn) =>
    btn.addEventListener("click", () => applyCameraPreset(btn.dataset.cam))
  );

  document.getElementById("btnToggleProj").addEventListener("click", (e) => {
    state.camera.projection = state.camera.projection === "perspective" ? "orthographic" : "perspective";
    e.currentTarget.textContent = state.camera.projection === "perspective" ? "Persp" : "Ortho";
    e.currentTarget.setAttribute("aria-pressed", String(state.camera.projection === "orthographic"));
    scheduleViewportRender();
  });

  document.querySelectorAll("[data-shade]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.camera.shading = btn.dataset.shade;
      document.querySelectorAll("[data-shade]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      scheduleViewportRender();
    })
  );

  document.getElementById("btnToggleGrid").addEventListener("click", (e) => {
    state.camera.showGrid = !state.camera.showGrid;
    e.currentTarget.classList.toggle("is-active", state.camera.showGrid);
    e.currentTarget.setAttribute("aria-pressed", String(state.camera.showGrid));
    scheduleViewportRender();
  });

  document.getElementById("btnToggleBounds").addEventListener("click", (e) => {
    state.camera.showBounds = !state.camera.showBounds;
    e.currentTarget.classList.toggle("is-active", state.camera.showBounds);
    e.currentTarget.setAttribute("aria-pressed", String(state.camera.showBounds));
    scheduleViewportRender();
  });

  document.getElementById("btnFrameBounds").addEventListener("click", () => {
    frameCameraToDoc();
    scheduleViewportRender();
  });

  // High-contrast studio toggle
  document.getElementById("btnHighContrast").addEventListener("click", (e) => {
    const root = document.documentElement;
    const next = root && root.dataset ? root.dataset.contrast !== "high" : false;
    if (root && root.dataset) {
      if (next) root.dataset.contrast = "high";
      else delete root.dataset.contrast;
    }
    e.currentTarget.setAttribute("aria-pressed", String(next));
    setStatus(next ? "High-contrast studio mode enabled." : "Standard Cobalt-Slate studio mode restored.");
  });

  // Workspace tabs — strict isolation matching Native (hides Mesh doc pill & Undo/Redo in OBJ Utility!)
  document.querySelectorAll(".ws-tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      const isMesh = tab.dataset.workspace === "mesh";
      state.activeWorkspace = isMesh ? "mesh" : "obj";
      document.querySelectorAll(".ws-tab").forEach((t) => {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", String(t === tab));
      });
      document.getElementById("meshWorkspace").hidden = !isMesh;
      document.getElementById("meshRibbon").hidden = !isMesh;
      document.getElementById("objWorkspace").hidden = isMesh;
      document.getElementById("docBadge").hidden = !isMesh;
      document.getElementById("historyCluster").hidden = !isMesh;
      setPrimPopoverOpen(false);
      const st = isMesh ? state.meshStatus : state.objStatus;
      renderStatus(st.msg, st.kind);
      if (isMesh) renderViewport();
      else renderObjPreviewViewport();
    })
  );

  // Primitive axis helper shared by #primitivePopover AND empty-state #inspectorEmptyBuilder
  function syncPrimitiveAxisPair(kind, ids) {
    const specs = PRIMITIVE_AXIS_SPECS[kind] || PRIMITIVE_AXIS_SPECS.Cube;
    const wEl = document.getElementById(ids.w);
    const hEl = document.getElementById(ids.h);
    const dEl = document.getElementById(ids.d);
    const wLab = document.getElementById(ids.wLab);
    const hLab = document.getElementById(ids.hLab);
    const dLab = document.getElementById(ids.dLab);
    if (wLab) wLab.textContent = specs[0].label;
    if (hLab) hLab.textContent = specs[1].label;
    if (dLab) dLab.textContent = specs[2].label;
    if (wEl) wEl.disabled = !specs[0].editable;
    if (hEl) hEl.disabled = !specs[1].editable;
    if (dEl) dEl.disabled = !specs[2].editable;
    const wVal = Math.max(0.02, Number(wEl.value) || 1.0);
    if (kind === "Plane") {
      dEl.value = "0.00";
    } else if (kind === "Sphere") {
      hEl.value = wVal.toFixed(2);
      dEl.value = wVal.toFixed(2);
    } else if (kind === "Cylinder" || kind === "Cone" || kind === "Torus") {
      dEl.value = wVal.toFixed(2);
    } else if (Number(dEl.value) === 0) {
      dEl.value = "0.80";
    }
  }

  // Primitive popover with synced aria-expanded + dynamic axis locks
  const primPopover = document.getElementById("primitivePopover");
  const btnAddPrim = document.getElementById("btnAddPrimitive");

  function setPrimPopoverOpen(open) {
    primPopover.hidden = !open;
    btnAddPrim.setAttribute("aria-expanded", String(open));
  }

  function syncPrimitiveAxisControls(kind) {
    syncPrimitiveAxisPair(kind, {
      w: "primW",
      h: "primH",
      d: "primD",
      wLab: "primWLabel",
      hLab: "primHLabel",
      dLab: "primDLabel",
    });
  }

  function syncEmptyPrimitiveAxisControls(kind) {
    syncPrimitiveAxisPair(kind, {
      w: "emptyPrimW",
      h: "emptyPrimH",
      d: "emptyPrimD",
      wLab: "emptyPrimWLabel",
      hLab: "emptyPrimHLabel",
      dLab: "emptyPrimDLabel",
    });
  }

  btnAddPrim.addEventListener("click", () => {
    setPrimPopoverOpen(primPopover.hidden);
  });

  document.getElementById("primW").addEventListener("input", () => {
    if (state.primKind !== "Cube" && state.primKind !== "Plane") {
      syncPrimitiveAxisControls(state.primKind);
    }
  });

  document.querySelectorAll(".prim-chip[data-prim]").forEach((chip) =>
    chip.addEventListener("click", () => {
      state.primKind = chip.dataset.prim;
      document.querySelectorAll(".prim-chip[data-prim]").forEach((c) => {
        const active = c === chip;
        c.classList.toggle("is-active", active);
        c.setAttribute("aria-pressed", String(active));
      });
      syncPrimitiveAxisControls(state.primKind);
    })
  );

  // Empty-state Custom Primitive Builder controls
  document.getElementById("emptyPrimW").addEventListener("input", () => {
    if (state.emptyPrimKind !== "Cube" && state.emptyPrimKind !== "Plane") {
      syncEmptyPrimitiveAxisControls(state.emptyPrimKind);
    }
  });

  document.querySelectorAll("[data-empty-prim]").forEach((chip) =>
    chip.addEventListener("click", () => {
      state.emptyPrimKind = chip.dataset.emptyPrim;
      document.querySelectorAll("[data-empty-prim]").forEach((c) => {
        const active = c === chip;
        c.classList.toggle("is-active", active);
        c.setAttribute("aria-pressed", String(active));
      });
      syncEmptyPrimitiveAxisControls(state.emptyPrimKind);
    })
  );

  document.getElementById("btnBuildEmptyPrimitive").addEventListener("click", () => {
    const w = Math.max(0.02, Number(document.getElementById("emptyPrimW").value) || 1);
    const h = state.emptyPrimKind === "Sphere" ? w : Math.max(0.02, Number(document.getElementById("emptyPrimH").value) || 1);
    const d =
      state.emptyPrimKind === "Plane"
        ? 0
        : state.emptyPrimKind === "Cube"
          ? Math.max(0.02, Number(document.getElementById("emptyPrimD").value) || w)
          : w;
    spawnPrimitive(state.emptyPrimKind, [w, h, d]);
  });

  // Close primitive popover on click outside
  if (typeof document.addEventListener === "function") {
    document.addEventListener("pointerdown", (e) => {
      if (primPopover.hidden) return;
      if (typeof primPopover.contains === "function" && !primPopover.contains(e.target) && !btnAddPrim.contains(e.target)) {
        setPrimPopoverOpen(false);
      }
    });
  }

  function spawnPrimitiveUnchecked(kind, dims) {
    state.doc = createPrimitiveDoc(kind, dims);
    snapObjectFloor(state.doc, 1);
    state.docName = `${kind.toLowerCase()}-prop.mstrike.json`;
    state.revision = state.nextRevision++;
    state.savedRevision = 0;
    state.undoStack = [];
    state.redoStack = [];
    state.selectedObject = 1;
    state.selectedFace = state.doc.objects[0].triangles[0]?.id ?? null;
    state.selectedVertex = null;
    state.mode = "face";
    state.page = 0;
    syncMaterialInputsFromObject(state.doc.objects[0]);
    frameCameraToDoc();
    setStatus(`Created ${kind} prop (${dims.map((n) => n.toFixed(2)).join(" × ")} m), aligned to Y = 0 floor.`);
    syncAllUI();
  }

  function spawnPrimitive(kind, dims) {
    guardUnsavedChanges(`creating a new ${kind} scene`, () => spawnPrimitiveUnchecked(kind, dims));
  }

  document.getElementById("btnConfirmPrimitive").addEventListener("click", () => {
    const w = Math.max(0.02, Number(document.getElementById("primW").value) || 1);
    const h = state.primKind === "Sphere" ? w : Math.max(0.02, Number(document.getElementById("primH").value) || 1);
    const d =
      state.primKind === "Plane"
        ? 0
        : state.primKind === "Cube"
          ? Math.max(0.02, Number(document.getElementById("primD").value) || w)
          : w;
    setPrimPopoverOpen(false);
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
    if (!state.doc) return;
    guardUnsavedChanges("clearing the workspace", () => {
      state.doc = null;
      state.revision = state.nextRevision++;
      state.savedRevision = state.revision;
      state.undoStack = [];
      state.redoStack = [];
      state.selectedObject = null;
      state.selectedFace = null;
      state.selectedVertex = null;
      setStatus("Workspace cleared — select a parametric template or import an OBJ prop.", "ok", "mesh");
      syncAllUI();
    });
  });

  // Outliner modes, filter, keyboard listbox navigation & paging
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

  const elementTable = document.getElementById("elementTable");
  elementTable.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(elementTable.children || []);
    const idx = rows.indexOf(document.activeElement);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx = e.key === "ArrowDown" ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
    rows[nextIdx]?.focus();
  });

  // Inspector actions (strictly guarded against null state.doc!)
  document.getElementById("btnApplyVertex").addEventListener("click", () => {
    if (!state.doc) return;
    if (state.selectedVertex === null) return setStatus("Select a vertex first.", "warn", "mesh");
    const pos = ["vtxX", "vtxY", "vtxZ"].map((id) => Number(document.getElementById(id).value));
    if (pos.some((n) => !Number.isFinite(n))) return setStatus("Coordinates must be finite numbers.", "err", "mesh");
    pushTransaction((doc) => {
      for (const obj of doc.objects) {
        const v = obj.vertices.find((x) => x.id === state.selectedVertex);
        if (v) v.position = pos.map(round6);
      }
    }, `Moved Vertex #${state.selectedVertex} to (${pos.map((n) => n.toFixed(3)).join(", ")}) m.`);
  });

  document.getElementById("faceInset").addEventListener("input", (e) => {
    document.getElementById("faceInsetVal").textContent = Number(e.target.value).toFixed(2);
    syncSliderVisual(e.target);
  });

  document.getElementById("btnApplyFace").addEventListener("click", () => {
    if (!state.doc) return;
    if (state.selectedFace === null) return setStatus("Select a triangle face first.", "warn", "mesh");
    const inset = Number(document.getElementById("faceInset").value);
    const raise = Number(document.getElementById("faceRaise").value);
    pushTransaction(
      (doc) => insetRaiseTriangle(doc, state.selectedFace, inset, raise),
      `Inset & extruded Face #${state.selectedFace} (+12 triangles along +N).`
    );
  });

  document.getElementById("btnSnapFloor").addEventListener("click", () => {
    if (!state.doc) return;
    pushTransaction((doc) => snapObjectFloor(doc, state.selectedObject), "Aligned prop base to ground floor (Y = 0.000 m).");
  });

  document.getElementById("btnCenterOrigin").addEventListener("click", () => {
    if (!state.doc) return;
    pushTransaction((doc) => centerObjectOrigin(doc, state.selectedObject), "Centered prop bounds on world origin (0, 0, 0).");
    frameCameraToDoc();
    renderViewport();
  });

  document.getElementById("btnMoveObj").addEventListener("click", () => {
    if (!state.doc) return;
    const d = ["moveX", "moveY", "moveZ"].map((id) => Number(document.getElementById(id).value) || 0);
    pushTransaction((doc) => {
      const obj = doc.objects.find((o) => o.id === state.selectedObject) || doc.objects[0];
      for (const v of obj.vertices) {
        for (let k = 0; k < 3; k++) v.position[k] = round6(v.position[k] + d[k]);
      }
    }, `Offset object by (${d.map((n) => n.toFixed(2)).join(", ")}) m.`);
  });

  document.getElementById("btnScaleObj").addEventListener("click", () => {
    if (!state.doc) return;
    const s = Number(document.getElementById("scaleFactor").value);
    if (!(s > 0 && Number.isFinite(s))) return setStatus("Scale must be positive.", "err", "mesh");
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
      if (!state.doc) return;
      const p = PBR_PRESETS[chip.dataset.preset];
      if (!p) return;
      document.querySelectorAll("[data-preset]").forEach((c) => c.classList.toggle("is-active", c === chip));
      document.getElementById("matColorPicker").value = p.hex;
      document.getElementById("matColorHex").textContent = p.hex.toUpperCase();
      document.getElementById("matMetallic").value = String(p.metallic);
      document.getElementById("matMetallicVal").textContent = p.metallic.toFixed(2);
      document.getElementById("matRoughness").value = String(p.roughness);
      document.getElementById("matRoughnessVal").textContent = p.roughness.toFixed(2);
      syncAllSliders();
      applyMaterialFromInputs(p.name);
    })
  );

  document.getElementById("matColorPicker").addEventListener("input", (e) => {
    document.getElementById("matColorHex").textContent = e.target.value.toUpperCase();
  });
  document.getElementById("matMetallic").addEventListener("input", (e) => {
    document.getElementById("matMetallicVal").textContent = Number(e.target.value).toFixed(2);
    syncSliderVisual(e.target);
  });
  document.getElementById("matRoughness").addEventListener("input", (e) => {
    document.getElementById("matRoughnessVal").textContent = Number(e.target.value).toFixed(2);
    syncSliderVisual(e.target);
  });

  function applyMaterialFromInputs(name = "Custom PBR") {
    if (!state.doc) return;
    const color = hexToRgb01(document.getElementById("matColorPicker").value);
    const metallic = Number(document.getElementById("matMetallic").value);
    const roughness = Number(document.getElementById("matRoughness").value);
    const targetName = state.doc.objects.find((o) => o.id === state.selectedObject)?.name || "object";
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
    }, `Applied ${name} PBR surface to ${targetName} (M ${metallic.toFixed(2)}, R ${roughness.toFixed(2)}).`);
  }

  document.getElementById("btnApplyMaterial").addEventListener("click", () => applyMaterialFromInputs());

  // Undo / Redo with full selection revalidation & PBR material resync!
  function doUndo() {
    if (!state.undoStack.length) return;
    state.redoStack.push({ doc: cloneDoc(state.doc), rev: state.revision });
    const prev = state.undoStack.pop();
    state.doc = prev.doc;
    state.revision = prev.rev;
    revalidateSelectionAndMaterial();
    setStatus("Undid last mesh operation.");
    syncAllUI();
  }

  function doRedo() {
    if (!state.redoStack.length) return;
    state.undoStack.push({ doc: cloneDoc(state.doc), rev: state.revision });
    const next = state.redoStack.pop();
    state.doc = next.doc;
    state.revision = next.rev;
    revalidateSelectionAndMaterial();
    setStatus("Redid mesh operation.");
    syncAllUI();
  }

  document.getElementById("btnHeaderUndo").addEventListener("click", doUndo);
  document.getElementById("btnHeaderRedo").addEventListener("click", doRedo);
  document.getElementById("btnSaveJson").addEventListener("click", saveCurrentDocumentJson);

  document.getElementById("btnExportObj").addEventListener("click", () => {
    if (!state.doc) return;
    downloadBlob("modelstrike-prop.obj", exportWavefrontObj(state.doc), "text/plain");
    setStatus("Exported triangulated Wavefront OBJ with flat face normals.");
  });

  document.getElementById("btnExportGltf").addEventListener("click", () => {
    if (!state.doc) return;
    try {
      const gltfText = exportGltfJson(state.doc);
      downloadBlob("modelstrike-prop.gltf", gltfText, "model/gltf+json");
      setStatus("Exported float32-verified glTF 2.0 PBR asset with embedded buffer.");
    } catch (err) {
      setStatus(err.message || String(err), "err");
    }
  });

  async function importStudioFile(file) {
    try {
      const text = await file.text();
      let importedDoc;
      if (file.name.toLowerCase().endsWith(".json")) {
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
        importedDoc = parsed;
      } else {
        const scale = Number(document.getElementById("importUnitScale").value) || 1;
        importedDoc = parseObjToDoc(text, scale, file.name);
      }
      state.doc = importedDoc;
      state.docName = file.name.replace(/\.[^.]+$/, ".mstrike.json");
      state.revision = state.nextRevision++;
      state.savedRevision = state.revision;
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
  }

  document.getElementById("btnImportObj").addEventListener("click", () => {
    document.getElementById("fileImportInput").click();
  });

  document.getElementById("fileImportInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    guardUnsavedChanges(`importing ${file.name}`, () => {
      importStudioFile(file);
    });
  });

  // Drag-and-drop file import onto 3D viewport
  const vpStage = document.getElementById("viewportStage");
  vpStage.addEventListener("dragover", (e) => {
    e.preventDefault();
    vpStage.classList.add("is-drag-over");
  });
  vpStage.addEventListener("dragleave", () => {
    vpStage.classList.remove("is-drag-over");
  });
  vpStage.addEventListener("drop", (e) => {
    e.preventDefault();
    vpStage.classList.remove("is-drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      guardUnsavedChanges(`importing ${file.name}`, () => {
        importStudioFile(file);
      });
    }
  });

  // --- OBJ Batch Utility Workspace (Live 3D Transformed Preview + Structured Audit + Real SHA-256) ---
  let batchObjContent = "";
  let batchSourceName = "";
  let batchReport = null;
  let batchSourceDoc = null;
  const objCanvas = document.getElementById("objViewportCanvas");

  function getTransformedBatchDoc() {
    if (!batchSourceDoc) return null;
    const tx = Number(document.getElementById("batchTx").value) || 0;
    const ty = Number(document.getElementById("batchTy").value) || 0;
    const tz = Number(document.getElementById("batchTz").value) || 0;
    const sc = Math.max(0.001, Number(document.getElementById("batchScale").value) || 1);
    const copy = cloneDoc(batchSourceDoc);
    for (const obj of copy.objects) {
      for (const v of obj.vertices) {
        v.position = [
          round6(v.position[0] * sc + tx),
          round6(v.position[1] * sc + ty),
          round6(v.position[2] * sc + tz),
        ];
      }
    }
    return copy;
  }

  function renderObjPreviewViewport(reframe = false) {
    const stage = document.getElementById("objViewportStage");
    const emptyOv = document.getElementById("objEmptyOverlay");
    const hudRow = document.getElementById("objHudRow");
    const doc = getTransformedBatchDoc();
    if (emptyOv) emptyOv.hidden = Boolean(doc);
    if (hudRow) hudRow.hidden = !doc;

    if (doc && reframe) {
      frameCameraToBounds(state.objCamera, computeBounds(doc));
    }

    const out = renderSceneToCanvas(objCanvas, stage, doc, state.objCamera, {
      interactive: false,
      hudRowId: "objHudRow",
    });
    state.objGizmoArms = out.gizmoArms;

    if (doc) {
      const vTotal = doc.objects.reduce((s, o) => s + o.vertices.length, 0);
      const tTotal = doc.objects.reduce((s, o) => s + o.triangles.length, 0);
      const b = computeBounds(doc);
      const hl = document.getElementById("objHudLeft");
      const hr = document.getElementById("objHudRight");
      if (hl) {
        hl.textContent = `OBJ Preview · ${vTotal} vtx · ${tTotal} tris · Yaw ${Math.round(state.objCamera.yaw)}° Pitch ${Math.round(state.objCamera.pitch)}°`;
      }
      if (hr && b) {
        const sp = [0, 1, 2].map((k) => b.max[k] - b.min[k]);
        hr.textContent = `${sp[0].toFixed(2)} × ${sp[1].toFixed(2)} × ${sp[2].toFixed(2)} units`;
      }
    }
  }

  // Orbit / Pan / Zoom on live OBJ Batch Utility 3D Preview Canvas
  let objDrag = null;
  if (objCanvas) {
    objCanvas.addEventListener("pointerdown", (e) => {
      objCanvas.setPointerCapture(e.pointerId);
      objDrag = { x: e.clientX, y: e.clientY, moved: false, button: e.button, shift: e.shiftKey };
    });
    objCanvas.addEventListener("pointermove", (e) => {
      if (!objDrag) return;
      const dx = e.clientX - objDrag.x;
      const dy = e.clientY - objDrag.y;
      if (Math.hypot(dx, dy) > 3) objDrag.moved = true;
      objDrag.x = e.clientX;
      objDrag.y = e.clientY;
      if (objDrag.button === 2 || objDrag.shift) {
        const basis = cameraBasis(state.objCamera);
        const scale =
          (2 * state.objCamera.distance * Math.tan(((state.objCamera.fov * Math.PI) / 180) * 0.5)) /
          Math.max(80, objCanvas.clientHeight);
        for (let k = 0; k < 3; k++) {
          state.objCamera.target[k] -= basis.right[k] * dx * scale;
          state.objCamera.target[k] += basis.up[k] * dy * scale;
        }
      } else {
        state.objCamera.yaw = (state.objCamera.yaw - dx * 0.42 + 360) % 360;
        state.objCamera.pitch = Math.max(-89, Math.min(89, state.objCamera.pitch + dy * 0.36));
      }
      renderObjPreviewViewport(false);
    });
    objCanvas.addEventListener("pointerup", (e) => {
      if (!objDrag) return;
      const wasClick = !objDrag.moved && objDrag.button === 0;
      objDrag = null;
      if (!wasClick) return;
      const rect = objCanvas.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      for (const arm of state.objGizmoArms) {
        if (Math.hypot(lx - arm.x, ly - arm.y) <= 11) {
          if (arm.preset === "front") { state.objCamera.yaw = 0; state.objCamera.pitch = 0; state.objCamera.projection = "orthographic"; }
          else if (arm.preset === "right") { state.objCamera.yaw = 90; state.objCamera.pitch = 0; state.objCamera.projection = "orthographic"; }
          else if (arm.preset === "top") { state.objCamera.yaw = 0; state.objCamera.pitch = 89; state.objCamera.projection = "orthographic"; }
          renderObjPreviewViewport(false);
          return;
        }
      }
    });
    objCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
    objCanvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = Math.max(0.8, Math.min(1.25, 1 + e.deltaY * 0.0011));
        state.objCamera.distance = Math.max(0.2, Math.min(200000, state.objCamera.distance * factor));
        renderObjPreviewViewport(false);
      },
      { passive: false }
    );
  }

  function syncBatchActionHierarchy() {
    const hasValid = Boolean(batchReport);
    const btnOpen = document.getElementById("btnBatchOpenObj");
    const btnExport = document.getElementById("btnBatchExport");
    const btnRep = document.getElementById("btnBatchReportDownload");
    const btnCopy = document.getElementById("btnCopySha256");
    if (btnExport) {
      btnExport.disabled = !hasValid;
      btnExport.classList.toggle("btn-primary", hasValid);
      btnExport.classList.toggle("btn-action", !hasValid);
    }
    if (btnOpen) {
      btnOpen.classList.toggle("btn-action", true);
      btnOpen.classList.remove("btn-primary");
    }
    if (btnRep) btnRep.disabled = !hasValid;
    if (btnCopy) btnCopy.disabled = !hasValid;
  }

  function updateBatchPreviewBounds(reframe = false) {
    const box = document.getElementById("batchPreviewBounds");
    syncBatchActionHierarchy();
    if (!batchReport) {
      box.textContent = "Transformed bounds will appear once a valid source OBJ is loaded.";
      renderObjPreviewViewport(false);
      return;
    }
    const tx = Number(document.getElementById("batchTx").value) || 0;
    const ty = Number(document.getElementById("batchTy").value) || 0;
    const tz = Number(document.getElementById("batchTz").value) || 0;
    const sc = Math.max(0.001, Number(document.getElementById("batchScale").value) || 1);
    const tMin = [
      batchReport.bounds_min[0] * sc + tx,
      batchReport.bounds_min[1] * sc + ty,
      batchReport.bounds_min[2] * sc + tz,
    ];
    const tMax = [
      batchReport.bounds_max[0] * sc + tx,
      batchReport.bounds_max[1] * sc + ty,
      batchReport.bounds_max[2] * sc + tz,
    ];
    box.textContent = `Output bounds: X [${tMin[0].toFixed(3)}..${tMax[0].toFixed(3)}]  Y [${tMin[1].toFixed(3)}..${tMax[1].toFixed(3)}]  Z [${tMin[2].toFixed(3)}..${tMax[2].toFixed(3)}]`;
    renderObjPreviewViewport(reframe);
  }

  async function runBatchInspection(objText, sourceLabel) {
    const reportOut = document.getElementById("batchReportOutput");
    const statusPill = document.getElementById("batchAuditStatus");
    const nameEl = document.getElementById("batchSourceName");
    const warnEl = document.getElementById("batchWarningsList");
    try {
      const inspected = inspectObjText(objText);
      const digest = await computeSha256Hex(objText);
      batchObjContent = objText;
      batchSourceName = sourceLabel;
      batchSourceDoc = parseObjToDoc(objText, 1.0, sourceLabel);
      batchReport = {
        schema_version: 1,
        source_name: sourceLabel,
        source_sha256: digest,
        ...inspected,
      };
      nameEl.textContent = sourceLabel;
      statusPill.textContent = inspected.warnings.length ? `${inspected.warnings.length} warning(s)` : "Valid";
      document.getElementById("batchMetricVerts").textContent = `${inspected.vertices} vertices`;
      document.getElementById("batchMetricFaces").textContent = `${inspected.faces} faces`;
      document.getElementById("batchMetricTris").textContent = `${inspected.triangles_after_fan} tris`;
      document.getElementById("batchMetricUvs").textContent = `${inspected.texture_coordinates} UVs`;
      document.getElementById("batchMetricNormals").textContent = `${inspected.normals} normals`;
      document.getElementById("batchShaValue").textContent = digest;
      document.getElementById("batchBoundsStrip").textContent =
        `Source bounds: X [${inspected.bounds_min[0].toFixed(3)}..${inspected.bounds_max[0].toFixed(3)}]  Y [${inspected.bounds_min[1].toFixed(3)}..${inspected.bounds_max[1].toFixed(3)}]  Z [${inspected.bounds_min[2].toFixed(3)}..${inspected.bounds_max[2].toFixed(3)}]`;
      if (warnEl) {
        warnEl.hidden = inspected.warnings.length === 0;
        warnEl.textContent = inspected.warnings.join(" · ");
      }
      reportOut.textContent = JSON.stringify(batchReport, null, 2);
      updateBatchPreviewBounds(true);
      setStatus(
        `Validated ${sourceLabel} (${inspected.vertices} vertices, ${inspected.triangles_after_fan} tris, SHA-256 ${digest.slice(0, 12)}…).`,
        "ok",
        "obj"
      );
    } catch (err) {
      batchObjContent = "";
      batchReport = null;
      batchSourceDoc = null;
      nameEl.textContent = `${sourceLabel} (rejected)`;
      statusPill.textContent = "Rejected";
      document.getElementById("batchMetricVerts").textContent = "0 vertices";
      document.getElementById("batchMetricFaces").textContent = "0 faces";
      document.getElementById("batchMetricTris").textContent = "0 tris";
      document.getElementById("batchMetricUvs").textContent = "0 UVs";
      document.getElementById("batchMetricNormals").textContent = "0 normals";
      document.getElementById("batchShaValue").textContent = "—";
      document.getElementById("batchBoundsStrip").textContent = "Source bounds: —";
      if (warnEl) {
        warnEl.hidden = false;
        warnEl.textContent = err.message || String(err);
      }
      reportOut.textContent = `Validation failed for ${sourceLabel}:\n${err.message || String(err)}`;
      updateBatchPreviewBounds(false);
      setStatus(`OBJ validation rejected: ${err.message}`, "err", "obj");
    }
  }

  document.getElementById("btnBatchOpenObj").addEventListener("click", () => {
    document.getElementById("batchObjFileInput").click();
  });
  document.getElementById("btnObjEmptyOpen").addEventListener("click", () => {
    document.getElementById("batchObjFileInput").click();
  });
  document.getElementById("btnObjEmptyCube").addEventListener("click", () => {
    document.getElementById("btnBatchGenCube").click();
  });

  document.getElementById("btnCopySha256").addEventListener("click", async () => {
    if (!batchReport) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(batchReport.source_sha256);
      }
      setStatus(`Copied SHA-256 fingerprint (${batchReport.source_sha256.slice(0, 16)}…).`, "ok", "obj");
    } catch (_) {
      setStatus("Select and copy the SHA-256 digest directly from the audit bar.", "warn", "obj");
    }
  });

  document.getElementById("batchObjFileInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const text = await file.text();
    await runBatchInspection(text, file.name);
  });

  const objDropZone = document.getElementById("objDropZone");
  objDropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    objDropZone.classList.add("is-drag-over");
  });
  objDropZone.addEventListener("dragleave", () => {
    objDropZone.classList.remove("is-drag-over");
  });
  objDropZone.addEventListener("drop", async (e) => {
    e.preventDefault();
    objDropZone.classList.remove("is-drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      const text = await file.text();
      await runBatchInspection(text, file.name);
    }
  });

  document.getElementById("btnBatchGenCube").addEventListener("click", async () => {
    const edge = Math.max(0.1, Number(document.getElementById("batchEdge").value) || 64);
    const doc = createPrimitiveDoc("Cube", [edge, edge, edge]);
    const objText = exportWavefrontObj(doc);
    await runBatchInspection(objText, `reference-cube-${edge}.obj`);
  });

  for (const id of ["batchTx", "batchTy", "batchTz", "batchScale"]) {
    document.getElementById(id).addEventListener("input", () => updateBatchPreviewBounds(true));
  }

  document.getElementById("btnBatchExport").addEventListener("click", () => {
    if (!batchObjContent || !batchReport) {
      setStatus("Open or generate a valid source OBJ first.", "warn", "obj");
      return;
    }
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
    const base = (batchSourceName || "prop.obj").replace(/\.obj$/i, "");
    downloadBlob(`${base}-transformed.obj`, out, "text/plain");
    setStatus(`Downloaded transformed OBJ (${base}-transformed.obj).`, "ok", "obj");
  });

  document.getElementById("btnBatchReportDownload").addEventListener("click", () => {
    if (!batchReport) return;
    const base = (batchSourceName || "prop.obj").replace(/\.obj$/i, "");
    downloadBlob(`${base}.modelstrike.json`, JSON.stringify(batchReport, null, 2), "application/json");
    setStatus(`Downloaded geometry audit report (${base}.modelstrike.json).`, "ok", "obj");
  });

  // Resizable panel splitters (Pointer + Full Keyboard Arrow/Home/End Support!)
  function bindSplitter(splitterId, isLeft) {
    const splitter = document.getElementById(splitterId);
    const workspace = document.getElementById("meshWorkspace");
    const minW = isLeft ? 196 : 248;
    const maxW = isLeft ? 400 : 440;
    let active = false;

    const getWidths = () => {
      const cols = getComputedStyle(workspace).gridTemplateColumns.split(" ");
      return [parseFloat(cols[0]) || 248, parseFloat(cols[4]) || 304];
    };

    const applyWidth = (nextVal) => {
      const clamped = Math.max(minW, Math.min(maxW, Math.round(nextVal)));
      const [leftW, rightW] = getWidths();
      const newLeft = isLeft ? clamped : leftW;
      const newRight = isLeft ? rightW : clamped;
      workspace.style.gridTemplateColumns = `${newLeft}px 5px 1fr 5px ${newRight}px`;
      splitter.setAttribute("aria-valuenow", String(clamped));
      renderViewport();
    };

    splitter.addEventListener("pointerdown", (e) => {
      active = true;
      splitter.setPointerCapture(e.pointerId);
    });
    splitter.addEventListener("pointermove", (e) => {
      if (!active) return;
      applyWidth(isLeft ? e.clientX : window.innerWidth - e.clientX);
    });
    splitter.addEventListener("pointerup", () => {
      active = false;
    });
    splitter.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 40 : 16;
      const [leftW, rightW] = getWidths();
      const cur = isLeft ? leftW : rightW;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        applyWidth(isLeft ? cur - step : cur + step);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        applyWidth(isLeft ? cur + step : cur - step);
      } else if (e.key === "Home") {
        e.preventDefault();
        applyWidth(minW);
      } else if (e.key === "End") {
        e.preventDefault();
        applyWidth(maxW);
      }
    });
  }
  bindSplitter("leftSplitter", true);
  bindSplitter("rightSplitter", false);

  // Native Shortcuts Modal & Global Hotkeys
  const shortcutsModal = document.getElementById("shortcutsModal");
  document.getElementById("btnShortcuts").addEventListener("click", () => {
    if (isDialogOpen(shortcutsModal)) closeDialog(shortcutsModal);
    else openDialog(shortcutsModal);
  });
  document.getElementById("btnCloseShortcuts").addEventListener("click", () => {
    closeDialog(shortcutsModal);
  });

  window.addEventListener("keydown", (e) => {
    if (e.target && typeof e.target.matches === "function" && e.target.matches("input, select, textarea")) return;
    // Always-global controls (Shortcuts & Escape)
    if (e.key === "?" || e.key === "F1") {
      e.preventDefault();
      if (isDialogOpen(shortcutsModal)) closeDialog(shortcutsModal);
      else openDialog(shortcutsModal);
      return;
    }
    if (e.key === "Escape") {
      setPrimPopoverOpen(false);
      return;
    }

    const isMeshActive = !document.getElementById("meshWorkspace").hidden;
    const mod = e.ctrlKey || e.metaKey;

    if (!isMeshActive) {
      // OBJ Batch Utility camera-only shortcuts (never mutate hidden Mesh Studio document!)
      if (!mod && batchSourceDoc) {
        if (e.key.toLowerCase() === "f") renderObjPreviewViewport(true);
        else if (e.key === "1") { state.objCamera.yaw = 0; state.objCamera.pitch = 0; state.objCamera.projection = "orthographic"; renderObjPreviewViewport(false); }
        else if (e.key === "3") { state.objCamera.yaw = 90; state.objCamera.pitch = 0; state.objCamera.projection = "orthographic"; renderObjPreviewViewport(false); }
        else if (e.key === "7") { state.objCamera.yaw = 0; state.objCamera.pitch = 89; state.objCamera.projection = "orthographic"; renderObjPreviewViewport(false); }
        else if (e.key === "0") { state.objCamera.yaw = 38; state.objCamera.pitch = 24; state.objCamera.projection = "perspective"; renderObjPreviewViewport(false); }
        else if (e.key === "5") { state.objCamera.projection = state.objCamera.projection === "perspective" ? "orthographic" : "perspective"; renderObjPreviewViewport(false); }
      }
      return;
    }

    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) {
      e.preventDefault();
      doRedo();
    } else if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveCurrentDocumentJson();
    } else if (!mod && state.doc && e.key.toLowerCase() === "v") {
      document.getElementById("modeVertices").click();
    } else if (!mod && state.doc && e.key.toLowerCase() === "t") {
      document.getElementById("modeFaces").click();
    } else if (!mod && state.doc && e.key.toLowerCase() === "f") {
      frameCameraToDoc();
      scheduleViewportRender();
    } else if (!mod && state.doc && e.key.toLowerCase() === "g") {
      document.getElementById("btnToggleGrid").click();
    } else if (!mod && state.doc && e.key.toLowerCase() === "z") {
      const order = ["litWire", "lit", "clay", "wire"];
      const next = order[(order.indexOf(state.camera.shading) + 1) % order.length];
      document.querySelector(`[data-shade="${next}"]`)?.click();
    } else if (!mod && state.doc && e.key === "1") applyCameraPreset("front");
    else if (!mod && state.doc && e.key === "3") applyCameraPreset("right");
    else if (!mod && state.doc && e.key === "7") applyCameraPreset("top");
    else if (!mod && state.doc && e.key === "0") applyCameraPreset("threeQuarter");
    else if (!mod && state.doc && e.key === "5") document.getElementById("btnToggleProj").click();
  });

  window.addEventListener("resize", () => {
    if (state.activeWorkspace === "mesh") renderViewport();
    else renderObjPreviewViewport(false);
  });
  syncPrimitiveAxisControls(state.primKind);
  syncEmptyPrimitiveAxisControls(state.emptyPrimKind);
  frameCameraToDoc();
  setStatus(
    `Ready — Tactical crate assembly loaded (${state.doc.objects.length} objects, ${state.doc.objects.reduce((s, o) => s + o.triangles.length, 0)} triangles, resting on Y = 0.000 m floor).`,
    "ok",
    "mesh"
  );
  syncAllUI();
})();
