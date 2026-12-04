// China SynBio Civ — main application controller (zero-build ES modules).
import { Camera } from "./camera.js";
import { prepareWorld, computeLensColors, renderFrame, hitTestRoute } from "./render.js";
import { SCOPES, YIELDS, TRACKS, TIERS, SITES, WONDER_KIND, PARK_TYPE, t, tc } from "./terms.js";

const SCOPE_TIERS = {
  core_native: new Set(["core_native"]),
  full_chain: new Set(["core_native", "biomanuf_leader"]),
  broad_bioeconomy: new Set(["core_native", "biomanuf_leader", "ecosystem_ext"]),
};

const QUICK_LENSES = ["density", "capital", "track", "capacity", "feedstock", "power", "research"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = (v, unit = "") => (v == null ? "—" : `${Number(v).toLocaleString("zh-CN", { maximumFractionDigits: 1 })}${unit ? " " + unit : ""}`);

const DATA_VER = "1.2.1";

async function loadAll() {
  const names = ["world", "inset", "cities", "provinces", "companies", "sites", "trade", "nation", "lenses", "sources"];
  const res = await Promise.all(names.map((n) => fetch(`data/${n}.json?v=${DATA_VER}`, { cache: "no-cache" }).then((r) => r.json())));
  return Object.fromEntries(names.map((n, i) => [n, res[i]]));
}

const state = {
  mode: "civ", // "civ" | "industry"
  scope: "full_chain", // "core_native" | "full_chain" | "broad_bioeconomy"
  lensId: null, // null = terrain
  lensCatFilter: null,
  lensRgba: null,
  layers: { trade: true, wonders: true, forts: true, parks: true, borders: true },
  hoverCell: -1,
  hoverCity: null,
  hoverRoute: null,
  selectedCity: null,
  selectedCompany: null,
  selectedProvince: null,
  selectedRoute: null,
  selectedSite: null,
  detailOpen: false,
  activeRoutes: [],
};

let world, data, cam, canvas, ctx, dpr = 1, lastHits = [], dirty = true;
const compById = new Map();
const cityById = new Map();
const wonderById = new Map();
const parkById = new Map();

function requestDraw() { dirty = true; }

function updateScopeDerived() {
  const tiers = SCOPE_TIERS[state.scope];
  state.activeRoutes = data.trade.routes.filter((r) => tiers.has(r.tier));
  const lens = state.lensId ? data.lenses.lenses.find((l) => l.id === state.lensId) : null;
  state.lensRgba = computeLensColors(world, lens, state.scope, state.lensCatFilter, state.mode === "industry");
  renderTopbar();
  renderLayersMenu();
  renderLegend();
  if (state.detailOpen) renderDetail();
  requestDraw();
}

function setMode(nextMode) {
  state.mode = nextMode;
  document.body.classList.toggle("theme-academic", nextMode === "industry");
  const lens = state.lensId ? data.lenses.lenses.find((l) => l.id === state.lensId) : null;
  state.lensRgba = computeLensColors(world, lens, state.scope, state.lensCatFilter, nextMode === "industry");
  renderTopbar();
  renderLayersMenu();
  renderLensDock();
  renderLegend();
  if (state.detailOpen) renderDetail();
  requestDraw();
}

function setLens(id) {
  state.lensId = id;
  state.lensCatFilter = null;
  const lens = id ? data.lenses.lenses.find((l) => l.id === id) : null;
  state.lensRgba = computeLensColors(world, lens, state.scope, null, state.mode === "industry");
  renderLensDock();
  renderLegend();
  document.getElementById("lens-picker").hidden = true;
  requestDraw();
}

// ---------------------------------------------------------------- UI: Topbar
function renderTopbar() {
  const m = state.mode;
  const ny = data.nation.yields[state.scope];
  document.getElementById("brand-title").textContent = m === "civ" ? "中国合成生物" : "中国合成生物产业地图";

  // National yields
  const yEl = document.getElementById("yields");
  yEl.innerHTML = YIELDS.map((y) => {
    const val = ny[y.key];
    return `<div class="yield-chip" data-yield="${y.key}" title="${esc(t(y, m))}：${esc(y.desc)}（点击查看全国排行）">
      <span>${y.emoji}</span>
      <span class="yield-val" style="color:${tc(y, m)}">${fmtNum(val)}</span>
      <span class="yield-lbl">${esc(t(y, m))}</span>
    </div>`;
  }).join("");
  yEl.querySelectorAll(".yield-chip").forEach((el) => {
    el.onclick = () => openLeaderboard(el.dataset.yield);
  });

  // Scope switcher
  const scEl = document.getElementById("scope-switch");
  scEl.innerHTML = SCOPES.map((s) =>
    `<button class="seg-btn ${state.scope === s.id ? "active" : ""}" data-scope="${s.id}">${esc(t(s, m))}</button>`
  ).join("");
  scEl.querySelectorAll(".seg-btn").forEach((b) => {
    b.onclick = () => { state.scope = b.dataset.scope; updateScopeDerived(); };
  });

  // Mode toggle
  const mb = document.getElementById("btn-mode");
  mb.className = `mode-btn ${m}`;
  mb.textContent = m === "civ" ? "🎮 文明" : "📊 投研";
}

// ---------------------------------------------------------------- UI: Layers menu
function renderLayersMenu() {
  const m = state.mode;
  const el = document.getElementById("layers-pop");
  const rows = [
    ["trade", `${m === "civ" ? "🐪" : "↗"} ${t(SITES.route, m)} (${state.activeRoutes.length})`],
    ["wonders", `${m === "civ" ? "🏛️" : "■"} ${t(SITES.wonder, m)} (${data.sites.wonders.length})`],
    ["forts", `${m === "civ" ? "🏰" : "◆"} ${t(SITES.fort, m)} (${data.sites.forts.length})`],
    ["parks", `${m === "civ" ? "🏕️" : "●"} ${t(SITES.park, m)} (${data.sites.parks.length})`],
    ["borders", "🗺️ 省界与省名"],
  ];
  el.innerHTML = `<div class="pop-title">地图视觉形态</div>
    <div class="style-seg">
      <button class="style-opt ${m === "civ" ? "active" : ""}" data-style="civ">🎮 文明战棋</button>
      <button class="style-opt ${m === "industry" ? "active" : ""}" data-style="industry">📊 投研学术</button>
    </div>
    <div class="pop-title">地图图层开关</div>` + rows.map(([k, lbl]) =>
    `<label class="layer-row"><span>${esc(lbl)}</span><input type="checkbox" data-layer="${k}" ${state.layers[k] ? "checked" : ""}></label>`
  ).join("");
  el.querySelectorAll(".style-opt").forEach((btn) => {
    btn.onclick = () => setMode(btn.dataset.style);
  });
  el.querySelectorAll("input").forEach((inp) => {
    inp.onchange = () => { state.layers[inp.dataset.layer] = inp.checked; requestDraw(); };
  });
}

// ---------------------------------------------------------------- UI: Lens Dock & Legend
function renderLensDock() {
  const m = state.mode;
  const qEl = document.getElementById("lens-quick");
  const btns = [`<button class="lens-btn ${state.lensId === null ? "active" : ""}" data-lens="">⛰️ ${m === "civ" ? "地形地貌" : "自然底图"}</button>`];
  for (const id of QUICK_LENSES) {
    const l = data.lenses.lenses.find((x) => x.id === id);
    if (!l) continue;
    btns.push(`<button class="lens-btn ${state.lensId === id ? "active" : ""}" data-lens="${id}">${l.icon} ${esc(t(l.name, m))}</button>`);
  }
  qEl.innerHTML = btns.join("");
  qEl.querySelectorAll(".lens-btn").forEach((b) => {
    b.onclick = () => setLens(b.dataset.lens || null);
  });

  // Full lens picker
  const pEl = document.getElementById("lens-picker");
  pEl.innerHTML = data.lenses.groups.map((g) => {
    const list = data.lenses.lenses.filter((l) => l.group === g.id);
    return `<div class="lp-group"><div class="lp-group-title">${esc(g.name)}</div><div class="lp-grid">` +
      list.map((l) => `<button class="lens-btn ${state.lensId === l.id ? "active" : ""}" data-lens="${l.id}">${l.icon} ${esc(t(l.name, m))}</button>`).join("") +
      `</div></div>`;
  }).join("");
  pEl.querySelectorAll(".lens-btn").forEach((b) => {
    b.onclick = () => setLens(b.dataset.lens);
  });
}

function renderLegend() {
  const el = document.getElementById("legend");
  const l = state.lensId ? data.lenses.lenses.find((x) => x.id === state.lensId) : null;
  if (!l) { el.hidden = true; return; }
  el.hidden = false;
  const m = state.mode;
  let body = "";
  if (l.format === "category") {
    body = `<div class="leg-cats">` + l.categories.map((cat, idx) => {
      const label = TRACKS[cat.id] ? t(TRACKS[cat.id], m) : (cat.name || cat.id);
      const act = state.lensCatFilter === idx ? "active" : "";
      return `<span class="leg-cat ${act}" data-cat="${idx}"><span class="leg-swatch" style="background:${l.ramp[idx]}"></span>${esc(label)}</span>`;
    }).join("") + `</div>`;
  } else {
    const grad = `linear-gradient(90deg, ${l.ramp.join(",")})`;
    body = `<div class="leg-ramp" style="background:${grad}"></div>
      <div class="leg-ticks"><span>${l.domain[0]}</span><span>${l.scale === "log" ? "对数刻度" : "线性刻度"}</span><span>${l.domain[1]}</span></div>`;
  }
  el.innerHTML = `<div class="leg-head"><span class="leg-title">${l.icon} ${esc(t(l.name, m))}</span><span class="leg-unit">${esc(l.unit)}</span></div>
    ${body}
    <div class="leg-desc">${esc(l.description)}</div>
    ${l.note ? `<div class="leg-note">⚠ ${esc(l.note)}</div>` : ""}`;
  el.querySelectorAll(".leg-cat").forEach((c) => {
    c.onclick = () => {
      const idx = Number(c.dataset.cat);
      state.lensCatFilter = state.lensCatFilter === idx ? null : idx;
      state.lensRgba = computeLensColors(world, l, state.scope, state.lensCatFilter, state.mode === "industry");
      renderLegend();
      requestDraw();
    };
  });
}

// ---------------------------------------------------------------- UI: Detail Panel
function closeDetail() {
  state.selectedCity = null;
  state.selectedCompany = null;
  state.selectedProvince = null;
  state.selectedRoute = null;
  state.selectedSite = null;
  state.detailOpen = false;
  document.getElementById("detail-panel").hidden = true;
  requestDraw();
}

function selectCity(c, fly = true) {
  state.selectedCity = c;
  state.selectedCompany = null;
  state.selectedProvince = null;
  state.selectedRoute = null;
  state.selectedSite = null;
  state.detailOpen = true;
  if (fly) {
    const s = Math.max(cam.scale, 0.72);
    const offsetKm = window.innerWidth > 860 ? (185 / s) : 0;
    cam.flyTo(c.x + offsetKm, c.y, s);
  }
  renderDetail();
  requestDraw();
}

function selectCompany(co, fly = true) {
  if (!co) return;
  // Auto-widen scope if company tier isn't currently included
  if (!SCOPE_TIERS[state.scope].has(co.tier)) {
    state.scope = co.tier === "ecosystem_ext" ? "broad_bioeconomy" : "full_chain";
    updateScopeDerived();
  }
  state.selectedCompany = co;
  state.selectedCity = null;
  state.selectedProvince = null;
  state.selectedRoute = null;
  state.selectedSite = null;
  state.detailOpen = true;
  if (fly) {
    const coRoutes = data.trade.routes.filter((r) => r.company_id === co.id);
    const hqCity = data.cities.find((ci) => ci.hq.includes(co.id));
    if (coRoutes.length) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const r of coRoutes) {
        minX = Math.min(minX, r.ax, r.bx);
        maxX = Math.max(maxX, r.ax, r.bx);
        minY = Math.min(minY, r.ay, r.by);
        maxY = Math.max(maxY, r.ay, r.by);
      }
      const spanW = Math.max(420, (maxX - minX) * 1.45);
      const spanH = Math.max(360, (maxY - minY) * 1.55);
      const availW = window.innerWidth > 860 ? (window.innerWidth - 420) : window.innerWidth - 40;
      const availH = window.innerHeight - 140;
      const targetScale = Math.max(0.24, Math.min(0.75, Math.min(availW / spanW, availH / spanH)));
      const offsetKm = window.innerWidth > 860 ? (190 / targetScale) : 0;
      cam.flyTo((minX + maxX) / 2 + offsetKm, (minY + maxY) / 2, targetScale);
    } else if (hqCity) {
      const s = Math.max(cam.scale, 0.72);
      const offsetKm = window.innerWidth > 860 ? (185 / s) : 0;
      cam.flyTo(hqCity.x + offsetKm, hqCity.y, s);
    }
  }
  renderDetail();
  requestDraw();
}

function selectProvince(pIdx) {
  state.selectedCity = null;
  state.selectedCompany = null;
  state.selectedProvince = pIdx;
  state.selectedRoute = null;
  state.selectedSite = null;
  state.detailOpen = true;
  renderDetail();
  requestDraw();
}

function selectSite(kind, item) {
  state.selectedCity = null;
  state.selectedCompany = null;
  state.selectedProvince = null;
  state.selectedRoute = null;
  state.selectedSite = { kind, item };
  state.detailOpen = true;
  renderDetail();
  requestDraw();
}

function selectRoute(r) {
  state.selectedCity = null;
  state.selectedCompany = null;
  state.selectedProvince = null;
  state.selectedSite = null;
  state.selectedRoute = r;
  state.detailOpen = true;
  renderDetail();
  requestDraw();
}

function renderDetail() {
  const el = document.getElementById("detail-panel");
  if (!state.detailOpen) { el.hidden = true; return; }
  el.hidden = false;
  const m = state.mode;
  const s = state.scope;

  if (state.selectedCompany) {
    const co = state.selectedCompany;
    const ti = TIERS[co.tier];
    const hqCity = data.cities.find((ci) => ci.hq.includes(co.id));
    const coRoutes = data.trade.routes.filter((r) => r.company_id === co.id);
    const bases = co.production_bases || [];
    el.innerHTML = `
      <div class="dp-header">
        <div>
          <h2 class="dp-title">${esc(co.name)}</h2>
          <div class="dp-sub">${esc(co.full_name || co.name)}${co.listed_ticker ? ` · ${esc(co.listed_ticker)}` : ""}</div>
        </div>
        <button class="icon-btn" id="dp-close">✕</button>
      </div>
      <div class="co-focus-bar">
        <span>🎯 仅高亮本企业专属全国布局与连线</span>
        ${hqCity ? `<button class="btn-link" id="btn-back-city">← ${esc(hqCity.name)}总览</button>` : ""}
      </div>
      <div class="pill-row">
        <span class="pill" style="border-color:${tc(ti, m)};color:${tc(ti, m)}">${esc(t(ti, m))}</span>
        ${co.founded_year ? `<span class="pill">成立于 ${co.founded_year}</span>` : ""}
        ${co.funding_stage ? `<span class="pill">${esc(co.funding_stage)}</span>` : ""}
      </div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-k">资本规模</div><div class="stat-v" style="color:${tc(YIELDS[1], m)}">${fmtNum(co.capital_rmb_100m, "亿元")}${co.capital_estimated ? " *" : ""}</div></div>
        <div class="stat-box"><div class="stat-k">核心发酵/转化产能</div><div class="stat-v" style="color:${tc(YIELDS[2], m)}">${fmtNum(co.fermentation_tonnage_kt, "千吨/年")}</div></div>
        <div class="stat-box"><div class="stat-k">研发/总部节点</div><div class="stat-v" style="font-size:14px">${esc(co.hq_province)}·${esc(co.hq_city)}</div></div>
        <div class="stat-box"><div class="stat-k">跨省连线 / 基地</div><div class="stat-v">${coRoutes.length} 条 / ${bases.length} 处</div></div>
      </div>
      <div class="sec-h"><span>技术底盘与核心产品</span></div>
      <div class="item-card">
        <div class="ic-meta"><b>底盘/技术：</b>${esc(co.chassis_or_tech || "—")}</div>
        <div class="ic-meta" style="margin-top:4px"><b>核心产品：</b>${esc((co.core_products || []).join(" · "))}</div>
        ${co.note ? `<div class="ic-note" style="margin-top:6px">${esc(co.note)}</div>` : ""}
        <div class="ic-meta" style="margin-top:6px">来源：${esc(co.source_tag || "—")}</div>
      </div>
      <div class="sec-h"><span>全国研发与制造基地布局 (${bases.length + 1})</span></div>
      <div class="card-list">
        <div class="item-card clickable" data-fly-city="${esc(hqCity?.id || "")}">
          <div class="ic-top">
            <span class="ic-name">📍 ${esc(co.hq_province)}·${esc(co.hq_city)}（总部/研发）</span>
            <span class="sr-meta">飞往 →</span>
          </div>
          <div class="ic-meta">${esc(co.hq_district_or_park || "总部/核心研发中心")}</div>
        </div>
        ${bases.map((b) => {
          const matchRoute = coRoutes.find((r) => r.dest_city === b.city && r.dest_province === b.province);
          const targetCityId = matchRoute?.b || data.cities.find((ci) => ci.name === b.city && ci.province === b.province)?.id || "";
          return `<div class="item-card ${targetCityId ? "clickable" : ""}" data-fly-city="${esc(targetCityId)}">
            <div class="ic-top">
              <span class="ic-name">🏭 ${esc(b.province)}·${esc(b.city)}</span>
              <span class="sr-meta">${b.capacity_kt != null ? fmtNum(b.capacity_kt, "千吨/年") : esc(b.status || "基地")}</span>
            </div>
            <div class="ic-meta">${esc(b.county_or_zone || "")}</div>
            <div class="ic-note">${esc(b.products || "")}</div>
          </div>`;
        }).join("")}
      </div>
      ${coRoutes.length ? `<div class="sec-h"><span>本企业专属跨省研产连线 (${coRoutes.length})</span></div>
        <div class="card-list">${coRoutes.map((r) => `
          <div class="item-card clickable" data-fly-city="${esc(r.b || "")}">
            <div class="ic-top">
              <span class="ic-name">${esc(r.origin_city)} ➔ ${esc(r.dest_province)}·${esc(r.dest_city)}</span>
              <span class="sr-meta">${r.distance_km} km</span>
            </div>
            <div class="ic-meta">${esc(r.products)}${r.capacity_kt ? ` · ${r.capacity_kt} 千吨/年` : ""}</div>
          </div>`).join("")}</div>`
        : `<div class="sec-h"><span>跨省研产连线</span></div><div class="item-card"><div class="ic-meta">当前以 ${esc(co.hq_city)} 本地研发/产研一体化布局为主，暂无跨省异地发酵基地连线。</div></div>`}
    `;
    el.querySelector("#dp-close").onclick = closeDetail;
    const backBtn = el.querySelector("#btn-back-city");
    if (backBtn && hqCity) backBtn.onclick = () => selectCity(hqCity, false);
    el.querySelectorAll("[data-fly-city]").forEach((card) => {
      card.onclick = () => {
        const target = cityById.get(card.dataset.flyCity);
        if (target) {
          const s = Math.max(cam.scale, 0.72);
          const offsetKm = window.innerWidth > 860 ? (185 / s) : 0;
          cam.flyTo(target.x + offsetKm, target.y, s);
          requestDraw();
        }
      };
    });
    return;
  }

  if (state.selectedCity) {
    const c = state.selectedCity;
    const y = c.yields[s];
    const tiers = SCOPE_TIERS[s];
    const hqList = c.hq.map((id) => compById.get(id)).filter((x) => x && tiers.has(x.tier));
    const baseList = c.bases.filter((b) => tiers.has(compById.get(b.company)?.tier));
    const routes = state.activeRoutes.filter((r) => r.a === c.id || r.b === c.id);
    const badge = c.districts[s]?.[0] ? TRACKS[c.districts[s][0].id].badge[m] : (m === "civ" ? "综合城邦" : "综合节点");

    el.innerHTML = `
      <div class="dp-header">
        <div>
          <h2 class="dp-title">${esc(c.name)}</h2>
          <div class="dp-sub">${esc(c.province)} · ${esc(badge)} · ${esc(t(SCOPES.find((x) => x.id === s), m))}</div>
        </div>
        <button class="icon-btn" id="dp-close">✕</button>
      </div>
      <div class="stat-grid">
        ${YIELDS.slice(0, 4).map((ym) => `<div class="stat-box">
          <div class="stat-k">${ym.emoji} ${esc(t(ym, m))}</div>
          <div class="stat-v" style="color:${tc(ym, m)}">${fmtNum(y[ym.key], ym.unit)}</div>
        </div>`).join("")}
      </div>
      ${c.districts[s]?.length ? `<div class="sec-h"><span>${m === "civ" ? "特色区域 (Districts)" : "主导细分赛道 (区位商 LQ)"}</span></div>
        <div class="pill-row">${c.districts[s].map((d) => {
          const tr = TRACKS[d.id];
          return `<span class="pill" style="border-color:${tr.color}">${tr.icon} ${esc(t(tr, m))}${d.lq ? ` · LQ ${d.lq}` : ""}</span>`;
        }).join("")}</div>` : ""}
      ${hqList.length ? `<div class="sec-h"><span>总部企业 (${hqList.length}) · 点击看专属布局</span></div>
        <div class="card-list">${hqList.map((co) => {
          const ti = TIERS[co.tier];
          const coRouteCount = data.trade.routes.filter((r) => r.company_id === co.id).length;
          return `<div class="item-card clickable" data-comp-id="${esc(co.id)}">
            <div class="ic-top">
              <span class="ic-name">${esc(co.name)}${co.listed_ticker ? ` <small style="color:var(--gold)">${esc(co.listed_ticker)}</small>` : ""}</span>
              <span class="ic-tag" style="color:${tc(ti, m)};border-color:${tc(ti, m)}">${esc(t(ti, m))}</span>
            </div>
            <div class="ic-meta">${esc((co.core_products || []).slice(0, 3).join(" · "))}</div>
            <div class="ic-meta">资本：${fmtNum(co.capital_rmb_100m, "亿元")}${co.capital_estimated ? " (估算)" : ""} · 产能：${fmtNum(co.fermentation_tonnage_kt, "千吨/年")}${coRouteCount ? ` · <b>${coRouteCount}条专属连线 →</b>` : " · 查看布局 →"}</div>
            ${co.note ? `<div class="ic-note">${esc(co.note)}</div>` : ""}
          </div>`;
        }).join("")}</div>` : ""}
      ${baseList.length ? `<div class="sec-h"><span>落户生产基地 (${baseList.length})</span></div>
        <div class="card-list">${baseList.map((b) => {
          const co = compById.get(b.company);
          return `<div class="item-card clickable" data-comp-id="${esc(b.company)}">
            <div class="ic-top"><span class="ic-name">${esc(co?.name || b.company)}</span><span class="sr-meta">${fmtNum(b.capacity_kt, "千吨/年")}</span></div>
            <div class="ic-meta">${esc(b.county_or_zone || b.city)} · ${esc(b.products || "")}</div>
          </div>`;
        }).join("")}</div>` : ""}
      ${routes.length ? `<div class="sec-h"><span>${esc(t(SITES.route, m))} (${routes.length})</span></div>
        <div class="card-list">${routes.map((r) => {
          const isOut = r.a === c.id;
          const otherId = isOut ? r.b : r.a;
          return `<div class="item-card clickable" data-fly-city="${esc(otherId || "")}">
            <div class="ic-top">
              <span class="ic-name">${isOut ? "研发输出 ➔ " + esc(r.dest_city) : esc(r.origin_city) + " ➔ 制造基地"}</span>
              <span class="sr-meta">${r.distance_km} km</span>
            </div>
            <div class="ic-meta">${esc(r.company_name)} · ${esc(r.products)}${r.capacity_kt ? ` · ${r.capacity_kt} 千吨` : ""}</div>
          </div>`;
        }).join("")}</div>` : ""}
      ${c.wonders.length ? `<div class="sec-h"><span>${esc(t(SITES.wonder, m))} (${c.wonders.length})</span></div>
        <div class="card-list">${c.wonders.map((wid) => {
          const w = wonderById.get(wid);
          return `<div class="item-card"><div class="ic-top"><span class="ic-name">🏛️ ${esc(w.name)}</span><span class="sr-meta">${esc(t(WONDER_KIND[w.kind], m))}</span></div>
            <div class="ic-note">${esc(w.highlights)}</div></div>`;
        }).join("")}</div>` : ""}
      ${c.parks.length ? `<div class="sec-h"><span>园区与中试平台 (${c.parks.length})</span></div>
        <div class="card-list">${c.parks.map((pid) => {
          const p = parkById.get(pid);
          return `<div class="item-card"><div class="ic-top"><span class="ic-name">${p.type === "miit_pilot" ? "🏰" : "🏕️"} ${esc(p.name)}</span><span class="sr-meta">${esc(p.level)}</span></div>
            <div class="ic-note">${esc(p.highlights)}</div></div>`;
        }).join("")}</div>` : ""}
    `;
    el.querySelector("#dp-close").onclick = closeDetail;
    el.querySelectorAll("[data-comp-id]").forEach((card) => {
      card.onclick = () => {
        const co = compById.get(card.dataset.compId);
        if (co) selectCompany(co, true);
      };
    });
    el.querySelectorAll("[data-fly-city]").forEach((card) => {
      card.onclick = () => { const target = cityById.get(card.dataset.flyCity); if (target) selectCity(target, true); };
    });
    return;
  }

  if (state.selectedProvince !== null) {
    const p = data.provinces[state.selectedProvince];
    const e = p.endowment || {};
    const py = p.yields[s];
    const pCities = p.cities.map((id) => cityById.get(id)).filter(Boolean);
    el.innerHTML = `
      <div class="dp-header">
        <div>
          <h2 class="dp-title">${esc(p.name)}</h2>
          <div class="dp-sub">${esc(e.region || "")} · ${esc(e.role_archetype || "")}</div>
        </div>
        <button class="icon-btn" id="dp-close">✕</button>
      </div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-k">🏢 收录总部企业</div><div class="stat-v">${py.companies} 家</div></div>
        <div class="stat-box"><div class="stat-k">⚙️ 商业发酵产能</div><div class="stat-v" style="color:#e08a4a">${fmtNum(py.production, "千吨")}</div></div>
        <div class="stat-box"><div class="stat-k">🌽 年玉米 / 蔗糖</div><div class="stat-v" style="color:#9bc85a">${fmtNum(e.corn_output_mt, "Mt")}${e.cane_sugar_mt ? ` / ${e.cane_sugar_mt}Mt糖` : ""}</div></div>
        <div class="stat-box"><div class="stat-k">⚡ 大工业电价</div><div class="stat-v" style="color:#6fb6e8">${fmtNum(e.industrial_power_rmb_kwh, "元/度")}</div></div>
      </div>
      <div class="sec-h"><span>上游要素禀赋评分</span></div>
      ${[
        ["糖源原料禀赋", e.starch_feedstock_score, "#e8c55a"],
        ["绿电成本优势", e.green_power_advantage_score, "#5fb36b"],
        ["化工园区配套", e.chem_infra_score, "#7ccbe8"],
      ].map(([k, v, col]) => `<div class="bar-row"><div class="bar-lbl"><span>${k}</span><span>${v ?? "—"}/100</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${v || 0}%;background:${col}"></div></div></div>`).join("")}
      <div class="sec-h"><span>专项政策与基金</span></div>
      <div class="item-card">
        <div class="ic-top"><span class="ic-name">${esc(e.synbio_policy_tier || "—")}</span><span class="sr-meta">基金：${fmtNum(e.synbio_fund_rmb_100m, "亿元")}</span></div>
        <div class="ic-meta">${esc(e.key_policy_doc || "")}</div>
        <div class="ic-note">${esc(e.note || "")}</div>
      </div>
      ${pCities.length ? `<div class="sec-h"><span>省内产业节点 (${pCities.length})</span></div>
        <div class="card-list">${pCities.map((c) => `<div class="item-card clickable" data-fly-city="${c.id}">
          <div class="ic-top"><span class="ic-name">${esc(c.name)}</span><span class="sr-meta">总部 ${c.counts[s].hq} · 基地 ${c.counts[s].bases}</span></div>
        </div>`).join("")}</div>` : ""}
    `;
    el.querySelector("#dp-close").onclick = closeDetail;
    el.querySelectorAll("[data-comp-id]").forEach((card) => {
      card.onclick = () => {
        const co = compById.get(card.dataset.compId);
        if (co) selectCompany(co, true);
      };
    });
    el.querySelectorAll("[data-fly-city]").forEach((card) => {
      card.onclick = () => { const target = cityById.get(card.dataset.flyCity); if (target) selectCity(target, true); };
    });
    return;
  }

  if (state.selectedSite) {
    const { kind, item } = state.selectedSite;
    const tag = kind === "wonder" ? t(WONDER_KIND[item.kind], m) : t(PARK_TYPE[item.type], m);
    el.innerHTML = `
      <div class="dp-header">
        <div>
          <h2 class="dp-title">${esc(item.name)}</h2>
          <div class="dp-sub">${esc(item.province)} · ${esc(item.city)} · ${esc(tag)}</div>
        </div>
        <button class="icon-btn" id="dp-close">✕</button>
      </div>
      <div class="item-card">
        ${item.host_institution ? `<div class="ic-meta">依托单位：${esc(item.host_institution)}</div>` : ""}
        ${item.level ? `<div class="ic-meta">级别：${esc(item.level)}</div>` : ""}
        ${item.max_reactor_kl ? `<div class="ic-meta">最大中试/发酵罐容：<b>${item.max_reactor_kl} 千升</b></div>` : ""}
        ${item.science_score ? `<div class="ic-meta">科研平台权重：<b>${item.science_score}</b></div>` : ""}
        <div class="ic-note" style="margin-top:8px">${esc(item.highlights)}</div>
        <div class="ic-meta" style="margin-top:8px">来源：${esc(item.source_tag || "")}</div>
      </div>
    `;
    el.querySelector("#dp-close").onclick = closeDetail;
    return;
  }

  if (state.selectedRoute) {
    const r = state.selectedRoute;
    const ti = TIERS[r.tier];
    el.innerHTML = `
      <div class="dp-header">
        <div>
          <h2 class="dp-title">${esc(r.company_name)}</h2>
          <div class="dp-sub">${esc(t(SITES.route, m))} · ${esc(t(ti, m))}</div>
        </div>
        <button class="icon-btn" id="dp-close">✕</button>
      </div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-k">研发起点</div><div class="stat-v" style="font-size:14px">${esc(r.origin_province)}·${esc(r.origin_city)}</div></div>
        <div class="stat-box"><div class="stat-k">制造基地</div><div class="stat-v" style="font-size:14px">${esc(r.dest_province)}·${esc(r.dest_city)}</div></div>
        <div class="stat-box"><div class="stat-k">直线跨距</div><div class="stat-v">${r.distance_km} km</div></div>
        <div class="stat-box"><div class="stat-k">基地产能</div><div class="stat-v" style="color:#e08a4a">${fmtNum(r.capacity_kt, "千吨/年")}</div></div>
      </div>
      <div class="item-card">
        <div class="ic-meta">园区：${esc(r.dest_zone || "—")} · 状态：${esc(r.status)}</div>
        <div class="ic-note" style="margin-top:6px">产品：${esc(r.products)}</div>
      </div>
      <div class="pill-row" style="margin-top:10px">
        <button class="btn" id="btn-route-comp">🎯 查看「${esc(r.company_name)}」专属布局</button>
        ${r.a ? `<button class="btn" data-fly-city="${r.a}">飞往研发城市 (${esc(r.origin_city)})</button>` : ""}
        ${r.b ? `<button class="btn" data-fly-city="${r.b}">飞往制造基地 (${esc(r.dest_city)})</button>` : ""}
      </div>
    `;
    el.querySelector("#dp-close").onclick = closeDetail;
    el.querySelector("#btn-route-comp").onclick = () => {
      const co = compById.get(r.company_id);
      if (co) selectCompany(co, true);
    };
    el.querySelectorAll("[data-fly-city]").forEach((btn) => {
      btn.onclick = () => { const target = cityById.get(btn.dataset.flyCity); if (target) selectCity(target, true); };
    });
  }
}

// ---------------------------------------------------------------- UI: Modals (Leaderboard & Almanac)
function openModal(html) {
  document.getElementById("modal-body").innerHTML = html;
  document.getElementById("modal-overlay").hidden = false;
}

function openLeaderboard(sortKey = "science") {
  const m = state.mode, s = state.scope;
  const rows = [...data.cities]
    .filter((c) => (c.yields[s][sortKey] ?? 0) > 0)
    .sort((a, b) => (b.yields[s][sortKey] || 0) - (a.yields[s][sortKey] || 0))
    .slice(0, 30);
  const ym = YIELDS.find((x) => x.key === sortKey) || YIELDS[0];
  openModal(`
    <h2>${ym.emoji} 全国城市排行榜 · ${esc(t(ym, m))}</h2>
    <p>当前口径：<b>${esc(t(SCOPES.find((x) => x.id === s), m))}</b>（点击任意城市飞往地图位置）。</p>
    <div class="pill-row">${YIELDS.slice(0, 5).map((y) => `<button class="btn" data-lb="${y.key}">${y.emoji} ${esc(t(y, m))}</button>`).join("")}</div>
    <table class="tbl">
      <thead><tr><th>#</th><th>城市</th><th>省份</th><th class="num">🧪 科技</th><th class="num">💰 资本(亿)</th><th class="num">⚙️ 产能(千吨)</th><th class="num">总部/基地</th></tr></thead>
      <tbody>${rows.map((c, idx) => `<tr class="click-row" data-city="${c.id}">
        <td>${idx + 1}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.province)}</td>
        <td class="num">${fmtNum(c.yields[s].science)}</td>
        <td class="num">${fmtNum(c.yields[s].gold)}</td>
        <td class="num">${fmtNum(c.yields[s].production)}</td>
        <td class="num">${c.counts[s].hq} / ${c.counts[s].bases}</td>
      </tr>`).join("")}</tbody>
    </table>
  `);
  document.querySelectorAll("[data-lb]").forEach((b) => { b.onclick = () => openLeaderboard(b.dataset.lb); });
  document.querySelectorAll("[data-city]").forEach((tr) => {
    tr.onclick = () => {
      document.getElementById("modal-overlay").hidden = true;
      const c = cityById.get(tr.dataset.city);
      if (c) selectCity(c, true);
    };
  });
}

function openAlmanac() {
  openModal(`
    <h2>📜 典籍 · 数据口径、开源署名与方法说明（v1.1 · 十五五规划扩充版）</h2>
    <p>本项目致敬并套用 <b>Andrej Karpathy</b> 开源的 <a href="https://karpathy.ai/usaciv/" target="_blank" rel="noopener" style="color:var(--gold)">usaciv</a>（<a href="USACIV_LICENSE.txt" target="_blank" rel="noopener" style="color:var(--accent)">MIT License</a>，原版源码包：<a href="https://karpathy.ai/usaciv/usaciv-source.zip" target="_blank" rel="noopener" style="color:var(--accent)">usaciv-source.zip</a>）的方法论与六边形网格架构：采用中国标准等积圆锥投影（CGCS2000 Albers，25°N/47°N，105°E）与 26 km 六边形网格，结合四部门 2026 年末最新印发的<b>《生物制造产业发展“十五五”规划》（工信部联规〔2026〕227号）</b>重点赛道，将真实地理、原料绿电禀赋与中国合成生物学产业数据融合为双模交互地图。</p>
    <h3>数据规模（v1.1 · 截至 2026 年 12 月）</h3>
    <ul>
      <li><b>企业名录</b>：${data.companies.length} 家（纯正原生 ${data.nation.yields.core_native.companies} 家 / 全产业链 ${data.nation.yields.full_chain.companies} 家 / 广义生物经济 ${data.nation.yields.broad_bioeconomy.companies} 家），覆盖中国大陆、香港、澳门、台湾。</li>
      <li><b>科研奇观与中试要塞</b>：${data.nation.counts.wonders} 处国家级科研平台与重点实验室、${data.nation.counts.forts} 个工信部/区域中试平台、${data.nation.counts.parks} 个产业园。</li>
      <li><b>跨省研产商路</b>：${data.nation.counts.routes} 条研发总部 ➔ 商业发酵基地实证连线，直观呈现“北料南研、东研西产”。</li>
    </ul>
    <h3>诚实说明（Caveats）</h3>
    <ul>
      <li><b>缺失即为空（null）</b>：未知的产能或市值保留为空值，从不用 0 替代。</li>
      <li><b>未上市企业资本为估算</b>：依据已披露融资轮次区间估算，详情面板中明确标注“(估算)”。</li>
      <li><b>地表覆盖为示意</b>：自然底图植被/荒漠/雪山由 ETOPO1 海拔起伏与经纬度规则生成，后续版本可接入真实遥感土地覆盖栅格。</li>
      <li><b>名录持续扩充</b>：当前 v1.1 已对标《生物制造产业发展“十五五”规划》扩充至 ${data.companies.length} 家企业（新增一碳非粮、AI+生物制造、无细胞合成、植物底盘、高端生物反应器/分离装备、细胞培养肉与生物农业代表机构），支持直接向 <code>data/raw/companies.json</code> 追加记录并运行 <code>python3 pipeline/build.py</code> 增量重建。</li>
    </ul>
    <h3>原作者致谢、开源许可与数据来源</h3>
    <p>本项目的 <code>web/js/hex.js</code> 与 <code>pipeline/geo.py</code> 中的等积六边形网格数学实现改编自 <b>Copyright (c) 2026 Andrej Karpathy (usaciv, MIT License)</b>，完整原版许可文件随站附带于 <a href="USACIV_LICENSE.txt" target="_blank" rel="noopener" style="color:var(--accent)">USACIV_LICENSE.txt</a>。</p>
    <table class="tbl">
      <thead><tr><th>来源</th><th>发布方</th><th>用途</th></tr></thead>
      <tbody>${data.sources.map((s) => `<tr><td><b>${esc(s.title)}</b></td><td>${esc(s.publisher)}</td><td>${esc(s.used_for)}</td></tr>`).join("")}</tbody>
    </table>
  `);
}

// ---------------------------------------------------------------- Search
function setupSearch() {
  const inp = document.getElementById("search-input");
  const box = document.getElementById("search-results");
  const index = [
    ...data.cities.map((c) => ({ kind: "city", name: c.name, sub: `${c.province} · 城市节点`, ref: c })),
    ...data.provinces.map((p) => ({ kind: "prov", name: p.name, alt: p.short, sub: "省级行政区", ref: p })),
    ...data.companies.map((c) => ({ kind: "company", name: c.name, alt: `${c.listed_ticker || ""} ${c.full_name}`, sub: `${c.hq_city} · 企业`, ref: c })),
    ...data.sites.wonders.map((w) => ({ kind: "wonder", name: w.name, alt: w.short, sub: `${w.city} · 科研奇观`, ref: w })),
    ...data.sites.forts.map((f) => ({ kind: "fort", name: f.name, alt: f.short, sub: `${f.city} · 中试平台`, ref: f })),
    ...data.sites.parks.map((p) => ({ kind: "park", name: p.name, alt: p.short, sub: `${p.city} · 产业园`, ref: p })),
  ];

  inp.oninput = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { box.hidden = true; return; }
    const hits = index.filter((x) => x.name.toLowerCase().includes(q) || (x.alt || "").toLowerCase().includes(q)).slice(0, 14);
    if (!hits.length) { box.innerHTML = `<div class="sr-item"><span class="sr-meta">未找到匹配项</span></div>`; box.hidden = false; return; }
    box.innerHTML = hits.map((h, i) => `<div class="sr-item" data-idx="${i}"><span class="sr-name">${esc(h.name)}</span><span class="sr-meta">${esc(h.sub)}</span></div>`).join("");
    box.hidden = false;
    box.querySelectorAll(".sr-item").forEach((el) => {
      el.onclick = () => {
        const h = hits[Number(el.dataset.idx)];
        box.hidden = true; inp.value = "";
        if (h.kind === "city") selectCity(h.ref, true);
        else if (h.kind === "prov") {
          if (h.ref.label) cam.flyTo(h.ref.label.x, h.ref.label.y, 0.42);
          selectProvince(h.ref.index);
        } else if (h.kind === "company") {
          selectCompany(h.ref, true);
        } else if (h.kind === "wonder" || h.kind === "fort" || h.kind === "park") {
          cam.flyTo(h.ref.x, h.ref.y, 0.85);
          selectSite(h.kind, h.ref);
        }
      };
    });
  };
  document.addEventListener("keydown", (e) => {
    if ((e.key === "/" || (e.key === "k" && (e.ctrlKey || e.metaKey))) && document.activeElement !== inp) {
      e.preventDefault(); inp.focus();
    } else if (e.key === "Escape") {
      box.hidden = true;
      document.getElementById("modal-overlay").hidden = true;
      document.getElementById("layers-pop").hidden = true;
      document.getElementById("lens-picker").hidden = true;
    }
  });
}

// ---------------------------------------------------------------- Canvas interaction
function hitTestMarkers(sx, sy) {
  for (let i = lastHits.length - 1; i >= 0; i--) {
    const h = lastHits[i];
    if (h.box) {
      if (sx >= h.box[0] && sx <= h.box[2] && sy >= h.box[1] && sy <= h.box[3]) return h;
    } else if (Math.hypot(sx - h.x, sy - h.y) <= h.r) {
      return h;
    }
  }
  return null;
}

function updateTooltip(sx, sy, hit, route, cell) {
  const tt = document.getElementById("tooltip");
  const m = state.mode, s = state.scope;
  let html = "";
  if (hit) {
    if (hit.kind === "city") {
      const c = hit.data, y = c.yields[s];
      html = `<div class="tt-title">${esc(c.name)} <span class="tt-sub">${esc(c.province)}</span></div>
        <div class="tt-kv"><span>总部 / 生产基地</span><span>${c.counts[s].hq} / ${c.counts[s].bases}</span></div>
        <div class="tt-kv"><span>🧪 ${esc(t(YIELDS[0], m))}</span><span>${fmtNum(y.science)}</span></div>
        <div class="tt-kv"><span>💰 ${esc(t(YIELDS[1], m))}</span><span>${fmtNum(y.gold, "亿元")}</span></div>
        <div class="tt-kv"><span>⚙️ ${esc(t(YIELDS[2], m))}</span><span>${fmtNum(y.production, "千吨")}</span></div>`;
    } else if (hit.kind === "wonder") {
      html = `<div class="tt-title">🏛️ ${esc(hit.data.name)}</div><div class="tt-sub">${esc(t(WONDER_KIND[hit.data.kind], m))} · ${esc(hit.data.city)}</div>`;
    } else if (hit.kind === "fort" || hit.kind === "park") {
      html = `<div class="tt-title">${hit.kind === "fort" ? "🏰" : "🏕️"} ${esc(hit.data.name)}</div><div class="tt-sub">${esc(hit.data.level || "")} · ${esc(hit.data.city)}</div>`;
    }
  } else if (route) {
    html = `<div class="tt-title">🐪 ${esc(route.company_name)}</div>
      <div class="tt-sub">${esc(route.origin_city)} ➔ ${esc(route.dest_province)}·${esc(route.dest_city)} (${route.distance_km} km)</div>
      <div class="tt-kv"><span>产品</span><span>${esc(route.products.slice(0, 22))}</span></div>
      ${route.capacity_kt ? `<div class="tt-kv"><span>产能</span><span>${route.capacity_kt} 千吨/年</span></div>` : ""}`;
  } else if (cell >= 0 && world.raw.owner[cell] >= 0) {
    const p = data.provinces[world.raw.owner[cell]];
    const l = state.lensId ? data.lenses.lenses.find((x) => x.id === state.lensId) : null;
    let lensLine = "";
    if (l) {
      const vals = l.scoped ? l.values[s] : l.values;
      const v = vals[cell];
      const disp = v == null ? "无数据" : (l.format === "category"
        ? (TRACKS[l.categories[v]?.id] ? t(TRACKS[l.categories[v].id], m) : l.categories[v]?.name)
        : fmtNum(v, l.unit));
      lensLine = `<div class="tt-kv"><span>${l.icon} ${esc(t(l.name, m))}</span><span>${esc(disp)}</span></div>`;
    }
    html = `<div class="tt-title">${esc(p.name)}</div>
      <div class="tt-sub">${esc(p.endowment?.role_archetype || "")} · 海拔 ${world.raw.elev[cell]} m</div>
      ${lensLine}`;
  }
  if (!html) { tt.hidden = true; return; }
  tt.innerHTML = html;
  tt.hidden = false;
  const pad = 14;
  tt.style.left = `${Math.min(window.innerWidth - 310, sx + pad)}px`;
  tt.style.top = `${Math.min(window.innerHeight - 140, sy + pad)}px`;
}

function setupPointer() {
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    const sx = e.clientX, sy = e.clientY;
    if (drag) {
      const dx = sx - drag.x, dy = sy - drag.y;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      if (drag.moved) { cam.panBy(dx, dy); drag.x = sx; drag.y = sy; requestDraw(); }
      return;
    }
    const [wx, wy] = cam.toWorld(sx, sy);
    const cell = world.grid.cellAt(wx, wy);
    const hit = hitTestMarkers(sx, sy);
    const route = !hit && state.layers.trade ? hitTestRoute(state.activeRoutes, wx, wy, cam.scale) : null;
    const prevCell = state.hoverCell, prevCity = state.hoverCity, prevRoute = state.hoverRoute;
    state.hoverCell = cell;
    state.hoverCity = hit?.kind === "city" ? hit.data : null;
    state.hoverRoute = route;
    canvas.style.cursor = (hit || route) ? "pointer" : "grab";
    updateTooltip(sx, sy, hit, route, cell);
    if (prevCell !== cell || prevCity !== state.hoverCity || prevRoute !== route) requestDraw();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag = null;
    if (wasMoved) return;
    document.getElementById("layers-pop").hidden = true;
    document.getElementById("lens-picker").hidden = true;
    const sx = e.clientX, sy = e.clientY;
    const [wx, wy] = cam.toWorld(sx, sy);
    const hit = hitTestMarkers(sx, sy);
    if (hit) {
      if (hit.kind === "city") selectCity(hit.data, false);
      else selectSite(hit.kind, hit.data);
      return;
    }
    const route = state.layers.trade ? hitTestRoute(state.activeRoutes, wx, wy, cam.scale) : null;
    if (route) { selectRoute(route); return; }
    const cell = world.grid.cellAt(wx, wy);
    if (cell >= 0 && world.raw.owner[cell] >= 0) selectProvince(world.raw.owner[cell]);
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.15 : 1 / 1.15);
    requestDraw();
  }, { passive: false });
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  cam.resize(window.innerWidth, window.innerHeight);
  requestDraw();
}

function loop(now) {
  if (cam.step(now)) dirty = true;
  if (dirty) {
    dirty = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastHits = renderFrame(ctx, cam, world, data, state);
  }
  requestAnimationFrame(loop);
}

async function init() {
  data = await loadAll();
  for (const c of data.companies) compById.set(c.id, c);
  for (const c of data.cities) cityById.set(c.id, c);
  for (const w of data.sites.wonders) wonderById.set(w.id, w);
  for (const p of [...data.sites.forts, ...data.sites.parks]) parkById.set(p.id, p);

  world = prepareWorld(data.world);
  canvas = document.getElementById("map");
  ctx = canvas.getContext("2d");
  cam = new Camera(data.world.width, data.world.height);
  resize();
  cam.fit();
  window.addEventListener("resize", resize);

  document.getElementById("btn-home").onclick = () => { cam.fit(); requestDraw(); };
  document.getElementById("btn-mode").onclick = () => {
    setMode(state.mode === "civ" ? "industry" : "civ");
  };
  document.getElementById("btn-layers").onclick = () => {
    const p = document.getElementById("layers-pop");
    p.hidden = !p.hidden;
    if (!p.hidden) renderLayersMenu();
  };
  document.getElementById("btn-lenses").onclick = () => {
    const p = document.getElementById("lens-picker");
    p.hidden = !p.hidden;
  };
  document.getElementById("btn-leaderboard").onclick = () => openLeaderboard("science");
  document.getElementById("btn-pedia").onclick = openAlmanac;
  document.getElementById("modal-close").onclick = () => { document.getElementById("modal-overlay").hidden = true; };
  document.getElementById("modal-overlay").onclick = (e) => {
    if (e.target.id === "modal-overlay") e.target.hidden = true;
  };

  updateScopeDerived();
  renderLayersMenu();
  renderLensDock();
  setupSearch();
  setupPointer();

  document.getElementById("loading").remove();
  requestAnimationFrame(loop);
}

init().catch((err) => {
  document.getElementById("loading").textContent = `加载失败：${err.message}`;
  console.error(err);
});
