// Procedural 4X strategy hex map renderer (Canvas 2D), inspired by usaciv.
import { makeGrid, hash01 } from "./hex.js";
import { TRACKS, t } from "./terms.js";

const COVER_COLORS = [
  "#1a344c", // 0 none
  "#5a7d43", // 1 cropland/plain
  "#345c3b", // 2 forest
  "#7b844c", // 3 steppe
  "#b89a64", // 4 desert
  "#8a7d6c", // 5 alpine plateau
  "#d9e2ea", // 6 snow/ice
  "#6e6961", // 7 urban
];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r, g, b, a = 1) {
  return a < 1 ? `rgba(${r | 0},${g | 0},${b | 0},${a})` : `rgb(${r | 0},${g | 0},${b | 0})`;
}

function sampleRamp(rampRgb, u) {
  const x = Math.max(0, Math.min(1, u)) * (rampRgb.length - 1);
  const i = Math.min(rampRgb.length - 2, Math.floor(x));
  const f = x - i;
  const a = rampRgb[i], b = rampRgb[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function prepareWorld(worldData) {
  const grid = makeGrid(worldData.grid);
  const n = grid.size;
  // Precompute terrain RGB (Civ 4X) and editorial light RGB (Academic/Investor) per cell
  const terrainRgb = new Uint8ClampedArray(n * 3);
  const academicRgb = new Uint8ClampedArray(n * 3);
  const coverRgb = COVER_COLORS.map(hexToRgb);
  for (let i = 0; i < n; i++) {
    const o = worldData.owner[i];
    const w = worldData.water[i];
    let r, g, b, ar, ag, ab;
    if (o === -1 || w === 3) {
      if (w === 3) { r = 36; g = 86; b = 122; ar = 205; ag = 224; ab = 244; }
      else if (w === 2) { r = 29; g = 67; b = 100; ar = 222; ag = 232; ab = 243; }
      else {
        const d = Math.min(1, Math.max(0, (-worldData.elev[i]) / 4500));
        r = 22 - d * 10; g = 50 - d * 20; b = 78 - d * 26;
        ar = 228 - d * 8; ag = 235 - d * 8; ab = 243 - d * 6;
      }
    } else if (o === -2) {
      // Neighbouring foreign land: muted dark slate-olive (civ) / soft cool gray (academic)
      const h = (hash01(i, 7) - 0.5) * 10;
      const e = Math.min(1, Math.max(0, worldData.elev[i] / 5000));
      r = 34 + e * 22 + h; g = 43 + e * 20 + h; b = 48 + e * 18 + h;
      ar = 223 - e * 6; ag = 228 - e * 6; ab = 234 - e * 5;
    } else {
      const c = coverRgb[worldData.cover[i]] || coverRgb[1];
      const jitter = (hash01(i, 3) - 0.5) * 14;
      const rel = worldData.relief[i];
      const shade = rel === 3 ? 22 : rel === 2 ? 8 : rel === 1 ? -4 : 0;
      r = Math.max(0, Math.min(255, c[0] + jitter + shade));
      g = Math.max(0, Math.min(255, c[1] + jitter + shade));
      b = Math.max(0, Math.min(255, c[2] + jitter + shade));
      // Clean editorial alabaster-ivory landmass with subtle hypsometric elevation tint
      const e = Math.min(1, Math.max(0, worldData.elev[i] / 5200));
      ar = 248 - e * 11;
      ag = 249 - e * 14;
      ab = 251 - e * 20;
    }
    terrainRgb[i * 3] = r;
    terrainRgb[i * 3 + 1] = g;
    terrainRgb[i * 3 + 2] = b;
    academicRgb[i * 3] = ar;
    academicRgb[i * 3 + 1] = ag;
    academicRgb[i * 3 + 2] = ab;
  }

  // Precompute provincial & international border edge segments (between adjacent hexes of different owner)
  const provEdges = [];
  const intlEdges = [];
  const corners = grid.corners;
  for (let i = 0; i < n; i++) {
    const o = worldData.owner[i];
    if (o < 0) continue;
    const cx = grid.cx(i), cy = grid.cy(i);
    for (let d = 0; d < 6; d++) {
      const nb = grid.neighbour(i, d);
      const no = nb >= 0 ? worldData.owner[nb] : -1;
      if (no === o) continue;
      if (no >= 0 && nb < i) continue; // draw internal provincial border once
      const c0 = corners[d], c1 = corners[(d + 1) % 6];
      const seg = [cx + c0[0], cy + c0[1], cx + c1[0], cy + c1[1]];
      if (no >= 0) provEdges.push(seg);
      else intlEdges.push(seg);
    }
  }

  return { raw: worldData, grid, terrainRgb, academicRgb, provEdges, intlEdges };
}

export function computeLensColors(world, lens, scope, categoryFilter = null, isAcademic = false) {
  if (!lens) return null;
  const vals = lens.scoped ? lens.values[scope] : lens.values;
  const n = world.grid.size;
  const out = new Uint8ClampedArray(n * 4); // RGBA, alpha=0 means use terrain
  const rampRgb = lens.ramp.map(hexToRgb);
  const [d0, d1] = lens.domain;
  const isLog = lens.scale === "log";
  const isCat = lens.format === "category";
  const l0 = isLog ? Math.log10(Math.max(1e-4, d0)) : d0;
  const l1 = isLog ? Math.log10(Math.max(1e-4, d1)) : d1;

  for (let i = 0; i < n; i++) {
    if (world.raw.owner[i] < 0) continue;
    const v = vals[i];
    if (v == null || (isLog && v <= 0)) {
      if (isAcademic) {
        out[i * 4] = 232; out[i * 4 + 1] = 236; out[i * 4 + 2] = 242; out[i * 4 + 3] = 225;
      } else {
        out[i * 4] = 28; out[i * 4 + 1] = 38; out[i * 4 + 2] = 50; out[i * 4 + 3] = 225;
      }
      continue;
    }
    if (isCat) {
      const rgb = rampRgb[v] || rampRgb[0];
      const dim = categoryFilter !== null && v !== categoryFilter;
      out[i * 4] = dim ? rgb[0] * 0.35 : rgb[0];
      out[i * 4 + 1] = dim ? rgb[1] * 0.35 : rgb[1];
      out[i * 4 + 2] = dim ? rgb[2] * 0.35 : rgb[2];
      out[i * 4 + 3] = dim ? 150 : 230;
    } else {
      const lv = isLog ? Math.log10(Math.max(1e-4, v)) : v;
      const u = l1 > l0 ? (lv - l0) / (l1 - l0) : 0.5;
      const [r, g, b] = sampleRamp(rampRgb, u);
      out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 235;
    }
  }
  return out;
}

function drawHexPath(ctx, cx, cy, corners, inset = 1.0) {
  ctx.beginPath();
  ctx.moveTo(cx + corners[0][0] * inset, cy + corners[0][1] * inset);
  for (let k = 1; k < 6; k++) ctx.lineTo(cx + corners[k][0] * inset, cy + corners[k][1] * inset);
  ctx.closePath();
}

function quadPoint(ax, ay, cx, cy, bx, by, u) {
  const m = 1 - u;
  return [m * m * ax + 2 * m * u * cx + u * u * bx, m * m * ay + 2 * m * u * cy + u * u * by];
}

export function routeControlPoint(r) {
  const mx = (r.ax + r.bx) / 2, my = (r.ay + r.by) / 2;
  const dx = r.bx - r.ax, dy = r.by - r.ay;
  const len = Math.hypot(dx, dy) || 1;
  // Bend gracefully northward/outward for visual separation
  const bend = Math.min(260, len * 0.16);
  return [mx - (dy / len) * bend, my + (dx / len) * bend];
}

export function hitTestRoute(routes, wx, wy, scale) {
  const tol = Math.max(16, 12 / scale);
  let best = null, bd = tol;
  for (const r of routes) {
    const [cx, cy] = routeControlPoint(r);
    for (let k = 1; k <= 14; k++) {
      const [px, py] = quadPoint(r.ax, r.ay, cx, cy, r.bx, r.by, k / 15);
      const d = Math.hypot(wx - px, wy - py);
      if (d < bd) { bd = d; best = r; }
    }
  }
  return best;
}

export function renderFrame(ctx, cam, world, data, state) {
  const { vw, vh, scale } = cam;
  const { grid, raw, terrainRgb, academicRgb } = world;
  const isAcad = state.mode === "industry";
  const baseRgb = isAcad ? academicRgb : terrainRgb;
  const Rpx = grid.R * scale;
  const hitList = []; // interactive hit boxes in screen coords {kind, data, x, y, r}

  ctx.save();
  ctx.fillStyle = isAcad ? "#e4ebf3" : "#102336";
  ctx.fillRect(0, 0, vw, vh);

  // World transform
  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cam.x, -cam.y);

  const b = cam.bounds();
  const rg = grid.range(b.x0, b.y0, b.x1, b.y1);
  const corners = grid.corners;
  const lensRgba = state.lensRgba;

  // 1. Hex tiles
  for (let row = rg.r0; row <= rg.r1; row++) {
    for (let col = rg.c0; col <= rg.c1; col++) {
      const i = row * grid.cols + col;
      const cx = grid.cx(i), cy = grid.cy(i);
      const o = raw.owner[i];
      drawHexPath(ctx, cx, cy, corners, isAcad ? 1.028 : 1.012);
      if (lensRgba && o >= 0 && lensRgba[i * 4 + 3] > 0) {
        ctx.fillStyle = rgbStr(lensRgba[i * 4], lensRgba[i * 4 + 1], lensRgba[i * 4 + 2]);
      } else {
        ctx.fillStyle = rgbStr(baseRgb[i * 3], baseRgb[i * 3 + 1], baseRgb[i * 3 + 2]);
      }
      ctx.fill();

      // Subtle hex grid lines when zoomed in (hidden in clean academic base map)
      if (!isAcad && Rpx > 7 && o >= 0) {
        ctx.strokeStyle = lensRgba ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.06)";
        ctx.lineWidth = Math.max(0.4, 0.7 / scale);
        ctx.stroke();
      } else if (isAcad && lensRgba && Rpx > 10 && o >= 0) {
        ctx.strokeStyle = "rgba(15,23,42,0.06)";
        ctx.lineWidth = Math.max(0.35, 0.5 / scale);
        ctx.stroke();
      }

      // Procedural terrain micro-art (mountains, trees, crops) in Civ terrain mode only
      if (!isAcad && !lensRgba && o >= 0 && raw.water[i] !== 3 && Rpx > 4.5) {
        const rel = raw.relief[i];
        if (rel >= 2) {
          const mh = grid.R * (rel === 3 ? 0.52 : 0.38);
          const mw = grid.R * 0.45;
          ctx.beginPath();
          ctx.moveTo(cx - mw, cy + mh * 0.45);
          ctx.lineTo(cx, cy - mh * 0.65);
          ctx.lineTo(cx + mw, cy + mh * 0.45);
          ctx.closePath();
          ctx.fillStyle = rel === 3 ? "rgba(225,235,244,0.45)" : "rgba(55,46,38,0.34)";
          ctx.fill();
        } else if (raw.cover[i] === 2 && Rpx > 8) {
          ctx.fillStyle = "rgba(20,48,25,0.38)";
          const dx = (hash01(i, 11) - 0.5) * grid.R * 0.6;
          const dy = (hash01(i, 12) - 0.5) * grid.R * 0.4;
          ctx.beginPath();
          ctx.arc(cx + dx, cy + dy, grid.R * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Selected province highlight
  if (state.selectedProvince !== null) {
    ctx.fillStyle = isAcad ? "rgba(30,58,138,0.13)" : "rgba(232,197,90,0.16)";
    for (let row = rg.r0; row <= rg.r1; row++) {
      for (let col = rg.c0; col <= rg.c1; col++) {
        const i = row * grid.cols + col;
        if (raw.owner[i] === state.selectedProvince) {
          drawHexPath(ctx, grid.cx(i), grid.cy(i), corners, 1.0);
          ctx.fill();
        }
      }
    }
  }

  // Hover hex highlight
  if (state.hoverCell >= 0 && raw.owner[state.hoverCell] >= 0) {
    drawHexPath(ctx, grid.cx(state.hoverCell), grid.cy(state.hoverCell), corners, 0.98);
    ctx.strokeStyle = isAcad ? "rgba(30,58,138,0.45)" : "rgba(255,240,180,0.85)";
    ctx.lineWidth = Math.max(1.2, 2 / scale);
    ctx.stroke();
  }

  // 2. Rivers
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const rv of raw.rivers) {
    ctx.beginPath();
    const pts = rv.pts;
    ctx.moveTo(pts[0], pts[1]);
    for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
    ctx.strokeStyle = isAcad
      ? (lensRgba ? "rgba(59,130,246,0.22)" : "rgba(96,165,250,0.52)")
      : (lensRgba ? "rgba(82,155,210,0.32)" : "rgba(74,148,205,0.68)");
    ctx.lineWidth = (rv.rank <= 3 ? 2.1 : 1.15) / Math.sqrt(scale * 3.5);
    ctx.stroke();
  }

  // 3. Borders
  if (state.layers.borders) {
    ctx.beginPath();
    for (const s of world.provEdges) { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); }
    ctx.strokeStyle = isAcad
      ? (lensRgba ? "rgba(255,255,255,0.62)" : "rgba(100,116,139,0.45)")
      : (lensRgba ? "rgba(255,255,255,0.22)" : "rgba(232,208,150,0.34)");
    ctx.lineWidth = (isAcad ? 0.9 : 1.0) / scale;
    ctx.stroke();
  }
  ctx.beginPath();
  for (const s of world.intlEdges) { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); }
  ctx.strokeStyle = isAcad ? "rgba(30,58,138,0.72)" : "rgba(232,197,90,0.72)";
  ctx.lineWidth = (isAcad ? 1.5 : 1.6) / scale;
  ctx.stroke();

  // 4. Trade Routes (研产商路 / 跨省研产连线)
  const selCo = state.selectedCompany;
  const visibleRoutes = state.layers.trade ? state.activeRoutes : [];
  if (visibleRoutes.length) {
    // Draw dimmed routes first, highlighted routes on top
    const orderedRoutes = (selCo || state.selectedCity || state.selectedRoute)
      ? [...visibleRoutes].sort((a, b) => {
          const ha = selCo ? (a.company_id === selCo.id) : (state.selectedRoute === a || (state.selectedCity && (a.a === state.selectedCity.id || a.b === state.selectedCity.id)));
          const hb = selCo ? (b.company_id === selCo.id) : (state.selectedRoute === b || (state.selectedCity && (b.a === state.selectedCity.id || b.b === state.selectedCity.id)));
          return (ha ? 1 : 0) - (hb ? 1 : 0);
        })
      : visibleRoutes;
    for (const r of orderedRoutes) {
      const isCompanyMatch = selCo ? (r.company_id === selCo.id) : false;
      const isHi = selCo
        ? (isCompanyMatch || state.hoverRoute === r)
        : (state.hoverRoute === r || state.selectedRoute === r ||
          (state.selectedCity && (r.a === state.selectedCity.id || r.b === state.selectedCity.id)));
      const isDim = Boolean(selCo || state.selectedCity || state.selectedRoute) && !isHi;
      const [cx, cy] = routeControlPoint(r);
      const w = (r.capacity_kt ? Math.min(3.8, 1.2 + Math.log10(1 + r.capacity_kt) * 0.85) : 1.4) / scale;
      ctx.beginPath();
      ctx.moveTo(r.ax, r.ay);
      ctx.quadraticCurveTo(cx, cy, r.bx, r.by);
      if (isDim) {
        ctx.strokeStyle = isAcad ? "rgba(100,116,139,0.08)" : "rgba(148,163,184,0.09)";
        ctx.lineWidth = Math.max(0.7 / scale, w * 0.65);
        ctx.setLineDash([]);
        ctx.stroke();
        continue;
      }
      if (isAcad) {
        ctx.strokeStyle = isHi
          ? "rgba(220,38,38,0.92)"
          : (r.tier === "core_native" ? "rgba(29,78,216,0.42)" : "rgba(180,83,9,0.34)");
        ctx.lineWidth = isHi ? w * 1.9 : w * 0.9;
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = isHi
          ? "rgba(255,226,115,0.96)"
          : (r.tier === "core_native" ? "rgba(79,209,197,0.52)" : "rgba(232,188,82,0.38)");
        ctx.lineWidth = isHi ? w * 1.9 : w;
        ctx.setLineDash(isHi ? [] : [8 / scale, 5 / scale]);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional chevron near 68% along curve
      const [px, py] = quadPoint(r.ax, r.ay, cx, cy, r.bx, r.by, 0.68);
      const [px2, py2] = quadPoint(r.ax, r.ay, cx, cy, r.bx, r.by, 0.72);
      const ang = Math.atan2(py2 - py, px2 - px);
      const ah = (isHi ? 8.5 : 5.2) / scale;
      ctx.beginPath();
      ctx.moveTo(px2, py2);
      ctx.lineTo(px2 - ah * Math.cos(ang - 0.55), py2 - ah * Math.sin(ang - 0.55));
      ctx.lineTo(px2 - ah * Math.cos(ang + 0.55), py2 - ah * Math.sin(ang + 0.55));
      ctx.closePath();
      ctx.fillStyle = isAcad
        ? (isHi ? "#dc2626" : (r.tier === "core_native" ? "#1d4ed8" : "#b45309"))
        : (isHi ? "#ffe273" : (r.tier === "core_native" ? "#4fd1c5" : "#e8bc52"));
      ctx.fill();
    }
  }

  ctx.restore(); // back to screen pixels for crisp typography & markers

  // 5. Province names (screen space, low-to-mid zoom)
  if (state.layers.borders && scale < 0.75) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fsz = Math.max(10, Math.min(13, 9 + scale * 8));
    ctx.font = isAcad
      ? `500 ${fsz}px -apple-system, "PingFang SC", "Helvetica Neue", sans-serif`
      : `600 ${fsz}px "Songti SC", "PingFang SC", serif`;
    for (const p of raw.provinces) {
      if (!p.label || p.label.cells < 6) continue;
      const [sx, sy] = cam.toScreen(p.label.x, p.label.y);
      if (sx < -40 || sx > vw + 40 || sy < 40 || sy > vh + 20) continue;
      if (isAcad) {
        ctx.fillStyle = lensRgba ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.85)";
        ctx.fillText(p.short, sx + 0.8, sy + 0.8);
        ctx.fillStyle = lensRgba ? "rgba(255,255,255,0.9)" : "rgba(71,85,105,0.82)";
      } else {
        ctx.fillStyle = "rgba(10,16,24,0.68)";
        ctx.fillText(p.short, sx + 1, sy + 1);
        ctx.fillStyle = lensRgba ? "rgba(255,255,255,0.62)" : "rgba(238,226,192,0.62)";
      }
      ctx.fillText(p.short, sx, sy);
    }
  }

  // 6. Parks & Pilot Bio-Fortresses
  if (state.layers.parks && scale > 0.25) {
    for (const pk of data.sites.parks) {
      const [sx, sy] = cam.toScreen(pk.x, pk.y);
      if (sx < -20 || sx > vw + 20 || sy < 40 || sy > vh + 20) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.0, 0, Math.PI * 2);
      ctx.fillStyle = isAcad
        ? (pk.type === "ferment_heartland_park" ? "#b45309" : "#0f766e")
        : (pk.type === "ferment_heartland_park" ? "#d69e2e" : "#4fd1c5");
      ctx.fill();
      ctx.strokeStyle = isAcad ? "#ffffff" : "#0e1722";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      hitList.push({ kind: "park", data: pk, x: sx, y: sy, r: 8 });
    }
  }

  if (state.layers.forts) {
    for (const ft of data.sites.forts) {
      const [sx, sy] = cam.toScreen(ft.x, ft.y);
      if (sx < -20 || sx > vw + 20 || sy < 40 || sy > vh + 20) continue;
      const s = scale > 0.5 ? 6.2 : 4.8;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0); ctx.closePath();
      ctx.fillStyle = isAcad ? "#6d28d9" : "#b48ae0";
      ctx.fill();
      ctx.strokeStyle = isAcad ? "#ffffff" : "#120d1e";
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
      hitList.push({ kind: "fort", data: ft, x: sx, y: sy, r: 10 });
    }
  }

  // 7. Wonders (大科学装置与国家战略科研平台)
  if (state.layers.wonders) {
    for (const w of data.sites.wonders) {
      if (scale < 0.26 && w.kind === "university_hub") continue;
      const [sx, sy] = cam.toScreen(w.x, w.y);
      if (sx < -20 || sx > vw + 20 || sy < 40 || sy > vh + 20) continue;
      const isMega = w.kind === "mega_facility" || w.kind === "national_center";
      if (isAcad) {
        // Clean institutional square marker
        const sz = isMega ? 5.6 : 4.2;
        ctx.fillStyle = isMega ? "#1e3a8a" : "#0369a1";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(sx - sz, sy - sz, sz * 2, sz * 2, 1.5);
        ctx.fill();
        ctx.stroke();
      } else {
        const r = isMega ? 7.5 : 5.5;
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const rr = k % 2 === 0 ? r : r * 0.48;
          const a = (k * Math.PI) / 5 - Math.PI / 2;
          if (k === 0) ctx.moveTo(sx + rr * Math.cos(a), sy + rr * Math.sin(a));
          else ctx.lineTo(sx + rr * Math.cos(a), sy + rr * Math.sin(a));
        }
        ctx.closePath();
        ctx.fillStyle = isMega ? "#ffe066" : "#7ccbe8";
        ctx.fill();
        ctx.strokeStyle = "#141008";
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      hitList.push({ kind: "wonder", data: w, x: sx, y: sy, r: 11 });
    }
  }

  // 8. City banners / Proportional Investor Bubbles (collision-avoided, sorted by active scope score)
  const placedBoxes = [];
  const scope = state.scope;
  const coHqCityIds = new Set();
  const coBaseCityIds = new Set();
  if (selCo) {
    for (const c of data.cities) {
      if (c.hq.includes(selCo.id)) coHqCityIds.add(c.id);
      if (c.bases.some((b) => b.company === selCo.id)) coBaseCityIds.add(c.id);
    }
    for (const r of data.trade.routes) {
      if (r.company_id === selCo.id) {
        if (r.a) coHqCityIds.add(r.a);
        if (r.b) coBaseCityIds.add(r.b);
      }
    }
  }
  const sortedCities = [...data.cities].sort((a, b) => {
    if (selCo) {
      const pa = coHqCityIds.has(a.id) ? 2 : (coBaseCityIds.has(a.id) ? 1 : 0);
      const pb = coHqCityIds.has(b.id) ? 2 : (coBaseCityIds.has(b.id) ? 1 : 0);
      if (pa !== pb) return pb - pa;
    }
    return (b.score[scope] || 0) - (a.score[scope] || 0);
  });

  for (const c of sortedCities) {
    const y = c.yields[scope];
    const isCoHq = selCo && coHqCityIds.has(c.id);
    const isCoBase = selCo && coBaseCityIds.has(c.id);
    const isCoNode = isCoHq || isCoBase;
    const hasActivity = isCoNode || (c.counts[scope].hq + c.counts[scope].bases + c.wonders.length + c.parks.length) > 0;
    if (!hasActivity) continue;
    const [sx, sy] = cam.toScreen(c.x, c.y);
    if (sx < -80 || sx > vw + 80 || sy < 48 || sy > vh + 20) continue;

    const isSel = state.selectedCity?.id === c.id || isCoNode;
    const isHov = state.hoverCity?.id === c.id;
    const primaryTrack = c.districts[scope]?.[0]?.id;
    const badgeColor = primaryTrack ? TRACKS[primaryTrack].color : (isAcad ? "#1e3a8a" : "#b89648");

    ctx.save();
    if (selCo && !isCoNode) ctx.globalAlpha = 0.28;

    if (isAcad) {
      // Proportional translucent investor data bubble + crisp center point
      const weight = c.counts[scope].hq * 1.8 + c.counts[scope].bases * 0.9 + Math.log10(1 + (y.gold || 0)) * 2.2;
      const bubbleR = Math.max(5.5, Math.min(22, 4.2 + Math.sqrt(weight) * 2.6));
      const [br, bg, bb] = hexToRgb(isCoHq ? "#dc2626" : (isCoBase ? "#1d4ed8" : badgeColor));
      ctx.beginPath();
      ctx.arc(sx, sy, isCoNode ? Math.max(bubbleR, 10) : bubbleR, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? `rgba(${br},${bg},${bb},0.34)` : `rgba(${br},${bg},${bb},0.18)`;
      ctx.fill();
      ctx.strokeStyle = isCoHq ? "#dc2626" : (isSel || isHov ? "#1e3a8a" : `rgba(${br},${bg},${bb},0.78)`);
      ctx.lineWidth = isSel || isHov ? 2.0 : 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy, isCoNode ? 3.8 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = isCoHq ? "#dc2626" : (isCoBase ? "#1d4ed8" : (isSel ? "#dc2626" : badgeColor));
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Clean editorial callout pill
      const label = isCoHq ? `${c.name} · 总部` : (isCoBase ? `${c.name} · 基地` : c.name);
      const showStats = !selCo && (scale > 0.36 || isSel || isHov);
      const statParts = [];
      if (showStats) {
        const cnt = c.counts[scope].hq + c.counts[scope].bases;
        if (cnt > 0) statParts.push(`${cnt}家`);
        if (y.gold >= 10) statParts.push(`¥${Math.round(y.gold)}亿`);
        else if (y.production >= 10) statParts.push(`${Math.round(y.production)}kt`);
      }
      const statStr = statParts.join(" · ");
      ctx.font = "600 11px -apple-system, 'PingFang SC', sans-serif";
      const nameW = ctx.measureText(label).width;
      ctx.font = "500 9.8px -apple-system, 'PingFang SC', sans-serif";
      const statW = statStr ? ctx.measureText(statStr).width + 6 : 0;

      const bw = Math.max(40, nameW + statW + 16);
      const bh = 19;
      const bx = sx - bw / 2;
      const by = sy - (isCoNode ? Math.max(bubbleR, 10) : bubbleR) - bh - 3;
      const box = [bx - 3, by - 3, bx + bw + 3, by + bh + 3];

      const collides = !isSel && !isHov && placedBoxes.some((p) => box[0] < p[2] && p[0] < box[2] && box[1] < p[3] && p[1] < box[3]);
      if (!collides) {
        placedBoxes.push(box);
        ctx.fillStyle = isCoHq ? "#dc2626" : (isSel ? "#1e3a8a" : "rgba(255,255,255,0.93)");
        ctx.strokeStyle = isCoHq ? "#991b1b" : (isSel || isHov ? "#1e3a8a" : "rgba(15,23,42,0.18)");
        ctx.lineWidth = isSel || isHov ? 1.5 : 1.0;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 4);
        ctx.fill();
        ctx.stroke();

        // Crisp track dot
        ctx.beginPath();
        ctx.arc(bx + 6.5, by + bh / 2, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? "#ffffff" : badgeColor;
        ctx.fill();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.font = "600 11px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillStyle = isSel ? "#ffffff" : "#0f172a";
        ctx.fillText(label, bx + 12, by + bh / 2 + 0.5);

        if (statStr) {
          ctx.font = "500 9.8px -apple-system, 'PingFang SC', sans-serif";
          ctx.fillStyle = isSel ? "#cbd5e1" : "#475569";
          ctx.fillText(statStr, bx + 12 + nameW + 5, by + bh / 2 + 0.5);
        }
        hitList.push({ kind: "city", data: c, x: sx, y: by + bh / 2, r: Math.max(bubbleR, bw / 2), box: [bx, by, bx + bw, by + bh] });
      } else {
        hitList.push({ kind: "city", data: c, x: sx, y: sy, r: Math.max(9, bubbleR) });
      }
      ctx.restore();
      continue;
    }

    // Civ 4X City dot + game banner
    const dotR = Math.min(7, 3 + Math.sqrt(c.counts[scope].hq + c.counts[scope].bases * 0.7) * 1.1);
    ctx.beginPath();
    ctx.arc(sx, sy, isCoNode ? Math.max(dotR, 5.5) : dotR, 0, Math.PI * 2);
    ctx.fillStyle = isCoHq ? "#ffe273" : (isCoBase ? "#4fd1c5" : (isSel ? "#fff2a6" : (c.counts[scope].hq > 0 ? "#e8c55a" : "#7ccbe8")));
    ctx.fill();
    ctx.strokeStyle = "#0e1520";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Banner plate (hide overlapping smaller cities at low zoom)
    const label = isCoHq ? `${c.name} · 总部` : (isCoBase ? `${c.name} · 基地` : c.name);
    const showStats = !selCo && (scale > 0.38 || isSel || isHov);
    const statParts = [];
    if (showStats) {
      if (y.science > 0) statParts.push(`🧪${Math.round(y.science)}`);
      if (y.gold) statParts.push(`💰${Math.round(y.gold)}`);
      if (y.production) statParts.push(`⚙️${Math.round(y.production)}`);
    }
    const statStr = statParts.join(" ");
    ctx.font = "700 11.5px -apple-system, 'PingFang SC', sans-serif";
    const nameW = ctx.measureText(label).width;
    ctx.font = "600 10px -apple-system, 'PingFang SC', sans-serif";
    const statW = statStr ? ctx.measureText(statStr).width + 8 : 0;

    const bw = Math.max(46, nameW + statW + 18);
    const bh = 21;
    const bx = sx - bw / 2;
    const by = sy - dotR - bh - 4;
    const box = [bx - 3, by - 3, bx + bw + 3, by + bh + 3];

    const collides = !isSel && !isHov && placedBoxes.some((p) => box[0] < p[2] && p[0] < box[2] && box[1] < p[3] && p[1] < box[3]);
    if (!collides) {
      placedBoxes.push(box);
      ctx.fillStyle = isSel ? "rgba(38,52,72,0.97)" : "rgba(15,24,35,0.9)";
      ctx.strokeStyle = isCoHq ? "#ffe273" : (isCoBase ? "#4fd1c5" : (isSel || isHov ? "#ffe273" : "rgba(201,164,92,0.65)"));
      ctx.lineWidth = isSel || isHov ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();
      ctx.stroke();

      // Left track accent bar
      ctx.fillStyle = isCoHq ? "#ffe273" : (isCoBase ? "#4fd1c5" : badgeColor);
      ctx.fillRect(bx + 1, by + 2, 3.5, bh - 4);

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "700 11.5px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillStyle = isSel ? "#fff6c2" : "#f3ebd4";
      ctx.fillText(label, bx + 9, by + bh / 2 + 0.5);

      if (statStr) {
        ctx.font = "600 10px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillStyle = "#c9d6e4";
        ctx.fillText(statStr, bx + 9 + nameW + 6, by + bh / 2 + 0.5);
      }
      hitList.push({ kind: "city", data: c, x: sx, y: by + bh / 2, r: Math.max(18, bw / 2), box: [bx, by, bx + bw, by + bh] });
    } else {
      hitList.push({ kind: "city", data: c, x: sx, y: sy, r: 9 });
    }
    ctx.restore();
  }

  // 9. South China Sea Inset Cartouche (南海诸岛附图，规范绘于右下角)
  drawSouthChinaSeaInset(ctx, vw, vh, data.inset, state.detailOpen, isAcad);

  ctx.restore();
  return hitList;
}

function drawSouthChinaSeaInset(ctx, vw, vh, inset, detailOpen, isAcad = false) {
  if (!inset || vw < 520) return;
  const boxW = 148, boxH = 186;
  const marginR = detailOpen ? 398 : 14;
  const x0 = vw - boxW - marginR;
  const y0 = vh - boxH - 14;
  if (x0 < 220) return;

  ctx.save();
  // Frame
  ctx.fillStyle = isAcad ? "rgba(232, 238, 246, 0.96)" : "rgba(15, 34, 54, 0.94)";
  ctx.strokeStyle = isAcad ? "rgba(30, 58, 138, 0.32)" : "rgba(201, 164, 92, 0.72)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x0, y0, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(x0 + 2, y0 + 2, boxW - 4, boxH - 4, 5);
  ctx.clip();

  const ig = makeGrid(inset.grid);
  const s = Math.min((boxW - 12) / inset.width, (boxH - 24) / inset.height);
  const ox = x0 + (boxW - inset.width * s) / 2;
  const oy = y0 + 18 + (boxH - 24 - inset.height * s) / 2;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  for (let i = 0; i < ig.size; i++) {
    const o = inset.owner[i];
    if (o === -1) continue;
    drawHexPath(ctx, ig.cx(i), ig.cy(i), ig.corners, 1.05);
    ctx.fillStyle = isAcad
      ? (o === -2 ? "#dce2ea" : "#f5f7fa")
      : (o === -2 ? "#253442" : "#6c8c50");
    ctx.fill();
  }
  // Nine/ten-dash line
  ctx.strokeStyle = isAcad ? "#1e3a8a" : "#e8c55a";
  ctx.lineWidth = 2.0 / s;
  for (const ring of inset.jd || []) {
    if (ring.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(ring[0][0], ring[0][1]);
    for (let k = 1; k < ring.length; k++) ctx.lineTo(ring[k][0], ring[k][1]);
    ctx.stroke();
  }
  ctx.restore();

  // Header label
  ctx.fillStyle = isAcad ? "rgba(255, 255, 255, 0.92)" : "rgba(12, 22, 34, 0.85)";
  ctx.fillRect(x0, y0, boxW, 20);
  ctx.font = isAcad ? "600 11px -apple-system, 'PingFang SC', sans-serif" : "600 11px 'Songti SC', 'PingFang SC', serif";
  ctx.fillStyle = isAcad ? "#1e3a8a" : "#e8c55a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("南海诸岛", x0 + boxW / 2, y0 + 10.5);
  ctx.restore();
}
