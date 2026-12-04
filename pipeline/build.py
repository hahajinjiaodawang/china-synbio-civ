#!/usr/bin/env python3
"""Build web/data/*.json for the China SynBio strategy map.

Flow (same idea as usaciv: source -> builder -> web/data):
  data/geo/*     boundaries (DataV GeoAtlas), elevation (NOAA ETOPO1 via ERDDAP), rivers & lakes (Natural Earth)
  data/raw/*     the reviewed stage-2 tables (companies, wonders, parks, provinces, trade routes)
  -> web/data/world.json, cities.json, provinces.json, nation.json, lenses.json, sites.json, trade.json, inset.json

Python standard library only. Missing values stay null, never 0.
"""
from __future__ import annotations

import csv
import json
import math
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from geo import Albers, HexGrid, MapProjection, Shape, ShapeIndex, geojson_lines, geojson_rings  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "data" / "geo"
RAW = ROOT / "data" / "raw"
WEB = ROOT / "web" / "data"

RADIUS = 26.0
MARGIN = 160.0
MAIN_MIN_LAT = 17.5          # islands south of this are drawn in the South China Sea inset
SCOPES = ["core_native", "full_chain", "broad_bioeconomy"]
SCOPE_TIERS = {
    "core_native": {"core_native"},
    "full_chain": {"core_native", "biomanuf_leader"},
    "broad_bioeconomy": {"core_native", "biomanuf_leader", "ecosystem_ext"},
}
TRACKS = ["enabling_campus", "beauty_health_plaza", "biomaterial_forge", "amino_ferment_zone", "biomed_sanctuary", "agri_green_grove"]

PROV_SHORT = {
    "北京市": "北京", "天津市": "天津", "河北省": "河北", "山西省": "山西", "内蒙古自治区": "内蒙古", "辽宁省": "辽宁",
    "吉林省": "吉林", "黑龙江省": "黑龙江", "上海市": "上海", "江苏省": "江苏", "浙江省": "浙江", "安徽省": "安徽",
    "福建省": "福建", "江西省": "江西", "山东省": "山东", "河南省": "河南", "湖北省": "湖北", "湖南省": "湖南",
    "广东省": "广东", "广西壮族自治区": "广西", "海南省": "海南", "重庆市": "重庆", "四川省": "四川", "贵州省": "贵州",
    "云南省": "云南", "西藏自治区": "西藏", "陕西省": "陕西", "甘肃省": "甘肃", "青海省": "青海", "宁夏回族自治区": "宁夏",
    "新疆维吾尔自治区": "新疆", "台湾省": "台湾", "香港特别行政区": "香港", "澳门特别行政区": "澳门",
}


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def dump(name, obj):
    WEB.mkdir(parents=True, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    (WEB / name).write_text(s, encoding="utf-8")
    print(f"  wrote {name:18s} {len(s) / 1024:8.1f} kB")


def r1(v, nd=1):
    return None if v is None else round(v, nd)


# ---------------------------------------------------------------- geography
def build_geography():
    china = load(GEO / "china_full.json")["features"]
    prov_feats = [f for f in china if str(f["properties"].get("adcode")).isdigit()]
    jd_feat = next(f for f in china if str(f["properties"].get("adcode")) == "100000_JD")

    # Main-map bounding box: every China vertex north of MAIN_MIN_LAT
    alb = Albers()
    xs, ys = [], []
    for f in prov_feats:
        for ring in geojson_rings(f["geometry"]):
            for lon, lat in ring:
                if lat >= MAIN_MIN_LAT:
                    x, y = alb(lon, lat)
                    xs.append(x), ys.append(y)
    proj = MapProjection(min(xs), max(ys), MARGIN)
    width = max(xs) - min(xs) + 2 * MARGIN
    height = max(ys) - min(ys) + 2 * MARGIN
    grid = HexGrid.covering(width, height, RADIUS)
    print(f"  grid {grid.cols} x {grid.rows} = {grid.size} cells, {width:.0f} x {height:.0f} km")

    provinces = []
    shapes = []
    small_rings = []   # (province index, x, y) for islands/SARs smaller than a hex
    for k, f in enumerate(prov_feats):
        p = f["properties"]
        name = p["name"]
        provinces.append({"code": str(p["adcode"]), "name": name, "short": PROV_SHORT.get(name, name),
                          "center": p.get("center")})
        rings = []
        for ring in geojson_rings(f["geometry"]):
            if max(lat for _, lat in ring) < MAIN_MIN_LAT:
                continue
            pr = [proj(lon, lat) for lon, lat in ring]
            rings.append(pr)
            rx = [q[0] for q in pr]
            ry = [q[1] for q in pr]
            if (max(rx) - min(rx)) * (max(ry) - min(ry)) < 1800:
                small_rings.append((k, sum(rx) / len(rx), sum(ry) / len(ry)))
        shapes.append(Shape(rings))
    index = ShapeIndex(shapes)

    # Elevation samples (ETOPO1, every 0.1 degree) binned into hexes
    elev_bins = defaultdict(list)
    with open(GEO / "etopo_china_s6.csv", newline="") as fh:
        rows = csv.reader(fh)
        next(rows), next(rows)
        for la, lo, al in rows:
            if al == "NaN":
                continue
            lat, lon = float(la), float(lo)
            if lat < MAIN_MIN_LAT - 3:
                continue
            x, y = proj(lon, lat)
            c = grid.cell_at(x, y)
            if c >= 0:
                elev_bins[c].append(int(float(al)))

    owner = [-1] * grid.size
    elev = [0] * grid.size
    elev_max = [0] * grid.size
    relief = [0] * grid.size
    water = [0] * grid.size
    off = [(0, 0)] + [(0.55 * RADIUS * math.cos(a), 0.55 * RADIUS * math.sin(a))
                      for a in [math.radians(30 + 60 * k) for k in range(6)]]
    for i in range(grid.size):
        cx, cy = grid.center_i(i)
        votes = Counter(index.locate(cx + dx, cy + dy) for dx, dy in off)
        china_votes = {k: v for k, v in votes.items() if k >= 0}
        samples = elev_bins.get(i, [])
        land_s = [a for a in samples if a > 0]
        if china_votes and sum(china_votes.values()) >= 3:
            owner[i] = max(china_votes, key=china_votes.get)
        elif samples and len(land_s) >= max(1, len(samples) // 2):
            owner[i] = -2
        else:
            owner[i] = -1
        if owner[i] == -1:
            sea = [a for a in samples if a <= 0]
            elev[i] = int(statistics.mean(sea)) if sea else -3000
        else:
            ls = land_s or [max(samples)] if samples else [10]
            ls = [max(1, a) for a in ls]
            elev[i] = int(statistics.mean(ls))
            elev_max[i] = max(ls)
            sd = statistics.pstdev(ls) if len(ls) > 1 else 0
            relief[i] = 3 if elev_max[i] > 5200 or (sd > 650) else 2 if sd > 330 or elev[i] > 3300 else 1 if sd > 110 else 0

    # Small islands and the SARs: make sure each gets at least its own hex
    for k, x, y in small_rings:
        c = grid.cell_at(x, y)
        if c >= 0 and owner[c] < 0:
            owner[c] = k
            elev[c] = max(elev[c], 20)
    for k, p in enumerate(provinces):
        if p["center"] and k not in owner:
            c = grid.cell_at(*proj(*p["center"]))
            owner[c] = k
            elev[c] = max(elev[c], 20)
    # HK and Macau share the Pearl River mouth with Guangdong: force their centre hexes
    for k, p in enumerate(provinces):
        if p["short"] in ("香港", "澳门"):
            c = grid.cell_at(*proj(*p["center"]))
            owner[c] = k
            elev[c] = max(elev[c], 20)

    # Lakes (Natural Earth 1:50m): hex centres inside a lake polygon become lake water
    lake_shapes = []
    for f in load(GEO / "ne_50m_lakes.geojson")["features"]:
        rings = [[proj(lon, lat) for lon, lat in ring] for ring in geojson_rings(f["geometry"])
                 if any(70 < lon < 140 and 15 < lat < 56 for lon, lat in ring)]
        if rings:
            lake_shapes.append(Shape(rings))
    lake_idx = ShapeIndex(lake_shapes)
    for i in range(grid.size):
        if owner[i] >= 0 or owner[i] == -2:
            cx, cy = grid.center_i(i)
            if lake_idx.locate(cx, cy) >= 0:
                water[i] = 3
                owner[i] = -1 if owner[i] == -2 else owner[i]
    for i in range(grid.size):
        if owner[i] == -1 and water[i] == 0:
            near_land = any(owner[n] != -1 for n in grid.neighbours(i))
            water[i] = 2 if near_land or elev[i] > -200 else 1

    # Schematic biome: derived from elevation, latitude and longitude (no land-cover raster yet).
    # 0 none 1 cropland/plain 2 forest 3 grassland/steppe 4 desert 5 alpine plateau 6 ice/snow 7 urban (set later)
    cover = [0] * grid.size
    for i in range(grid.size):
        if owner[i] == -1 or water[i] == 3:
            continue
        lon, lat = proj.inverse(*grid.center_i(i))
        e = elev[i]
        if elev_max[i] > 5800 and relief[i] == 3:
            cover[i] = 6
        elif e > 3300:
            cover[i] = 5
        elif lon < 106 and lat > 35.5 and relief[i] <= 1 and e < 2500:
            cover[i] = 4                     # Tarim, Junggar, Qaidam, Alxa, Gobi
        elif lat > 40.5 and lon < 122 and relief[i] <= 1:
            cover[i] = 3                     # Inner Mongolian steppe
        elif lat > 43 and lon >= 122 and relief[i] >= 1:
            cover[i] = 2                     # NE forests (Greater/Lesser Khingan, Changbai)
        elif relief[i] >= 1 and lat < 34:
            cover[i] = 2                     # southern hills
        elif relief[i] >= 2:
            cover[i] = 2 if lat < 40 else 3
        else:
            cover[i] = 1                     # North China Plain, NE plain, Sichuan basin, river plains

    # Rivers (Natural Earth 1:50m), clipped and thinned
    rivers = []
    for f in load(GEO / "ne_50m_rivers_lake_centerlines.geojson")["features"]:
        pr = f["properties"]
        rank = pr.get("scalerank", 9)
        if rank > 7:
            continue
        for line in geojson_lines(f["geometry"]):
            if not any(73 < lon < 136 and MAIN_MIN_LAT < lat < 54 for lon, lat in line):
                continue
            pts, last = [], None
            for lon, lat in line:
                x, y = proj(lon, lat)
                if not (0 <= x <= width and 0 <= y <= height):
                    continue
                if last is None or math.hypot(x - last[0], y - last[1]) >= 6:
                    pts += [round(x, 1), round(y, 1)]
                    last = (x, y)
            if len(pts) >= 4:
                rivers.append({"name": pr.get("name_zh") or pr.get("name"), "rank": rank, "pts": pts})

    # Nine-dash line (DataV 100000_JD) in main-map coordinates (the dashes north of the inset show on the main map)
    jd_main = [[[round(v, 1) for xy in [proj(lon, lat)] for v in xy] for lon, lat in ring]
               for ring in geojson_rings(jd_feat["geometry"])]

    # Province label anchors: mean of their hex centres
    cells_by_prov = defaultdict(list)
    for i, o in enumerate(owner):
        if o >= 0:
            cells_by_prov[o].append(i)
    for k, p in enumerate(provinces):
        cs = cells_by_prov.get(k, [])
        if cs:
            p["label"] = {"x": round(sum(grid.center_i(c)[0] for c in cs) / len(cs), 1),
                          "y": round(sum(grid.center_i(c)[1] for c in cs) / len(cs), 1), "cells": len(cs)}
        else:
            p["label"] = None

    return {
        "proj": proj, "grid": grid, "width": width, "height": height, "provinces": provinces,
        "owner": owner, "elev": elev, "elev_max": elev_max, "relief": relief, "water": water, "cover": cover,
        "rivers": rivers, "jd_main": jd_main, "prov_feats": prov_feats, "jd_feat": jd_feat,
    }


def build_inset(G):
    """South China Sea inset: its own hex grid (same radius), drawn scaled-down in a framed box by the browser."""
    alb = Albers()
    lon0, lon1, lat0, lat1 = 105.5, 123.0, 3.0, 24.5
    xs, ys = [], []
    for lon in (lon0, (lon0 + lon1) / 2, lon1):
        for lat in (lat0, lat1):
            x, y = alb(lon, lat)
            xs.append(x), ys.append(y)
    proj = MapProjection(min(xs), max(ys), 0)
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    grid = HexGrid.covering(w, h, RADIUS)
    shapes, kidx = [], []
    vertex_cells = set()
    for k, f in enumerate(G["prov_feats"]):
        rings = []
        for ring in geojson_rings(f["geometry"]):
            if not any(lon0 - 1 < lon < lon1 + 1 and lat0 - 1 < lat < lat1 + 1 for lon, lat in ring):
                continue
            pr = [proj(lon, lat) for lon, lat in ring]
            rings.append(pr)
            for x, y in pr:
                c = grid.cell_at(x, y)
                if c >= 0:
                    vertex_cells.add((c, k))
        if rings:
            shapes.append(Shape(rings))
            kidx.append(k)
    index = ShapeIndex(shapes)
    land = defaultdict(list)
    with open(GEO / "etopo_china_s6.csv", newline="") as fh:
        rows = csv.reader(fh)
        next(rows), next(rows)
        for la, lo, al in rows:
            if al == "NaN":
                continue
            lat, lon = float(la), float(lo)
            if not (lon0 <= lon <= lon1 and lat0 <= lat <= lat1):
                continue
            c = grid.cell_at(*proj(lon, lat))
            if c >= 0:
                land[c].append(int(float(al)))
    owner = [-1] * grid.size
    for i in range(grid.size):
        cx, cy = grid.center_i(i)
        k = index.locate(cx, cy)
        if k >= 0:
            owner[i] = kidx[k]
        else:
            s = land.get(i, [])
            if s and sum(1 for a in s if a > 0) >= max(1, len(s) // 2):
                owner[i] = -2
    for c, k in vertex_cells:            # islands (Xisha, Zhongsha, Nansha, Dongsha...) get their hex
        if owner[c] == -1:
            owner[c] = k
    jd = [[[round(v, 1) for xy in [proj(lon, lat)] for v in xy] for lon, lat in ring]
          for ring in geojson_rings(G["jd_feat"]["geometry"])]
    return {"grid": {"radius": RADIUS, "cols": grid.cols, "rows": grid.rows}, "width": round(w, 1), "height": round(h, 1),
            "owner": owner, "jd": jd, "bbox_lonlat": [lon0, lat0, lon1, lat1],
            "note": "南海诸岛附图：与主图同为 26 km 六边形，按比例缩小绘制于右下角；岛礁按 DataV 边界顶点落格，示意位置。"}


# ---------------------------------------------------------------- industry layers
def nearest_land_cell(G, x, y, prov=None):
    grid, owner = G["grid"], G["owner"]
    c = grid.cell_at(x, y)
    if c >= 0 and owner[c] >= 0:
        return c
    best, bd = -1, 1e18
    for i, d in grid.cells_near(x, y, 160):
        if owner[i] >= 0 and d < bd and (prov is None or owner[i] == prov):
            best, bd = i, d
    if best < 0 and prov is not None:
        return nearest_land_cell(G, x, y, None)
    return best if best >= 0 else c


def clean_city(name):
    return (name or "").replace("市", "").strip()


def build_industry(G):
    proj, grid, owner = G["proj"], G["grid"], G["owner"]
    companies = load(RAW / "companies.json")
    wonders = load(RAW / "wonders_and_labs.json")
    parks = load(RAW / "parks_and_pilots.json")
    provs = load(RAW / "provincial_endowments.json")
    routes = load(RAW / "trade_routes.json")

    pidx = {p["short"]: k for k, p in enumerate(G["provinces"])}
    endow = {p["short"]: p for p in provs}

    # ---- sites: every located thing, so cities can be clustered from all of them
    sites = []
    for c in companies:
        x, y = proj(c["hq_lon"], c["hq_lat"])
        sites.append({"kind": "hq", "ref": c["id"], "label": clean_city(c["hq_city"]), "prov": c["hq_province"], "x": x, "y": y})
        for b in c.get("production_bases") or []:
            bx, by = proj(b["lon"], b["lat"])
            sites.append({"kind": "base", "ref": c["id"], "label": clean_city(b["city"]), "prov": b["province"], "x": bx, "y": by, "base": b})
    for w in wonders:
        x, y = proj(w["lon"], w["lat"])
        sites.append({"kind": "wonder", "ref": w["id"], "label": clean_city(w["city"]), "prov": w["province"], "x": x, "y": y})
    for p in parks:
        x, y = proj(p["lon"], p["lat"])
        sites.append({"kind": "park", "ref": p["id"], "label": clean_city(p["city"]), "prov": p["province"], "x": x, "y": y})

    # ---- cluster into cities: same (prov, city_label) always merges, else greedy 40 km radius
    CLUSTER_KM = 40.0
    order = sorted(range(len(sites)), key=lambda k: {"hq": 0, "wonder": 1, "park": 2, "base": 3}[sites[k]["kind"]])
    clusters = []
    for k in order:
        s = sites[k]
        best = None
        for cl in clusters:
            if cl["prov"] == s["prov"] and s["label"] and s["label"] in cl["labels"]:
                best = cl
                break
        if best is None:
            bd = CLUSTER_KM
            for cl in clusters:
                if cl["prov"] != s["prov"]:
                    continue
                d = math.hypot(cl["x"] - s["x"], cl["y"] - s["y"])
                if d < bd:
                    best, bd = cl, d
        if best is None:
            best = {"prov": s["prov"], "x": s["x"], "y": s["y"], "members": [], "labels": Counter()}
            clusters.append(best)
        best["members"].append(s)
        best["labels"][s["label"]] += 3 if s["kind"] == "hq" else 1
        n = len(best["members"])
        best["x"] += (s["x"] - best["x"]) / n
        best["y"] += (s["y"] - best["y"]) / n

    comp_by_id = {c["id"]: c for c in companies}
    wonder_by_id = {w["id"]: w for w in wonders}
    park_by_id = {p["id"]: p for p in parks}

    nat_track = {s: Counter() for s in SCOPES}
    for c in companies:
        for s in SCOPES:
            if c["tier"] in SCOPE_TIERS[s]:
                for t in c["sub_tracks"]:
                    nat_track[s][t] += 1

    cities = []
    used_cells = set()
    for cl in clusters:
        label = cl["labels"].most_common(1)[0][0] or cl["prov"]
        prov = cl["prov"]
        pk = pidx.get(prov)
        cell = nearest_land_cell(G, cl["x"], cl["y"], pk)
        if cell in used_cells:          # nudge to a free neighbour so each city keeps its own banner hex
            for n in grid.neighbours(cell):
                if n not in used_cells and owner[n] >= 0:
                    cell = n
                    break
        used_cells.add(cell)
        hq_ids = sorted({m["ref"] for m in cl["members"] if m["kind"] == "hq"})
        base_list = [(m["ref"], m["base"]) for m in cl["members"] if m["kind"] == "base"]
        w_ids = sorted({m["ref"] for m in cl["members"] if m["kind"] == "wonder"})
        p_ids = sorted({m["ref"] for m in cl["members"] if m["kind"] == "park"})
        e = endow.get(prov, {})

        yields, districts, counts = {}, {}, {}
        for s in SCOPES:
            tiers = SCOPE_TIERS[s]
            hq = [comp_by_id[i] for i in hq_ids if comp_by_id[i]["tier"] in tiers]
            bases = [(comp_by_id[i], b) for i, b in base_list if comp_by_id[i]["tier"] in tiers]
            sci = sum((wonder_by_id[w].get("science_score") or 50) / 10 for w in w_ids) + \
                sum(3 if "enabling_campus" in c["sub_tracks"] else 1 for c in hq)
            caps = [c["capital_rmb_100m"] for c in hq if c.get("capital_rmb_100m") is not None]
            gold = round(sum(caps), 1) if caps else None
            prod_vals = [b["capacity_kt"] for _, b in bases if b.get("capacity_kt") is not None]
            # companies whose tonnage is not split into listed bases count it at the HQ
            prod_vals += [c["fermentation_tonnage_kt"] for c in hq
                          if c.get("fermentation_tonnage_kt") and not c.get("production_bases")]
            prod = round(sum(prod_vals), 1) if prod_vals else None
            culture = len(p_ids) * 2 + len(hq) + len(w_ids)
            yields[s] = {"science": round(sci, 1), "gold": gold, "production": prod,
                         "food": e.get("starch_feedstock_score"), "culture": culture}
            counts[s] = {"hq": len(hq), "bases": len(bases)}
            # districts: location quotient of sub-tracks among HQ companies
            ct = Counter(t for c in hq for t in c["sub_tracks"])
            tot, ntot = sum(ct.values()), sum(nat_track[s].values())
            ds = []
            for t, n in ct.items():
                lq = (n / tot) / (nat_track[s][t] / ntot) if tot and nat_track[s][t] else 0
                if lq >= 1.25 or (n >= 2 and lq >= 1.0):
                    ds.append({"id": t, "n": n, "lq": round(lq, 2), "strength": round(n * lq, 2)})
            if prod and prod >= 100 and not any(d["id"] == "amino_ferment_zone" for d in ds):
                ds.append({"id": "amino_ferment_zone", "n": len(bases), "lq": None, "strength": round(prod / 100, 2), "via": "capacity"})
            ds.sort(key=lambda d: -d["strength"])
            districts[s] = ds[:4]

        cities.append({
            "id": f"c{len(cities)}", "name": label, "province": prov, "prov_index": pk,
            "x": round(cl["x"], 1), "y": round(cl["y"], 1), "cell": cell,
            "hq": hq_ids, "bases": [{"company": i, **{k: b.get(k) for k in ("city", "county_or_zone", "products", "capacity_kt", "status")}} for i, b in base_list],
            "wonders": w_ids, "parks": p_ids, "yields": yields, "districts": districts, "counts": counts,
        })

    # rank / city type
    for s in SCOPES:
        for key in ("science", "gold", "production"):
            vals = sorted([c for c in cities if c["yields"][s][key] is not None], key=lambda c: -c["yields"][s][key])
            for r, c in enumerate(vals, 1):
                c.setdefault("ranks", {}).setdefault(s, {})[key] = r
    for c in cities:
        c["score"] = {s: (c["yields"][s]["science"] or 0) + (c["yields"][s]["gold"] or 0) / 15 +
                      (c["yields"][s]["production"] or 0) / 60 for s in SCOPES}
    cities.sort(key=lambda c: -c["score"]["broad_bioeconomy"])
    remap = {}
    for k, c in enumerate(cities):
        remap[c["id"]] = f"c{k}"
        c["id"] = f"c{k}"

    # ---- sites for drawing
    site_out = {"wonders": [], "forts": [], "parks": []}
    for w in wonders:
        x, y = proj(w["lon"], w["lat"])
        site_out["wonders"].append({**w, "x": round(x, 1), "y": round(y, 1), "cell": nearest_land_cell(G, x, y)})
    site_out["wonders"].sort(key=lambda w: -(w.get("science_score") or 0))
    for p in parks:
        x, y = proj(p["lon"], p["lat"])
        key = "forts" if p["type"] == "miit_pilot" else "parks"
        site_out[key].append({**p, "x": round(x, 1), "y": round(y, 1), "cell": nearest_land_cell(G, x, y)})

    # ---- trade routes: attach city ids
    def city_for(x, y, prov):
        best, bd = None, 1e9
        for c in cities:
            d = math.hypot(c["x"] - x, c["y"] - y)
            if d < bd and (c["province"] == prov or d < 15):
                best, bd = c, d
        return best

    trade = []
    for r in routes:
        ox, oy = proj(r["origin_lon"], r["origin_lat"])
        dx, dy = proj(r["dest_lon"], r["dest_lat"])
        a, b = city_for(ox, oy, r["origin_province"]), city_for(dx, dy, r["dest_province"])
        trade.append({**{k: r[k] for k in ("route_id", "company_id", "company_name", "tier", "origin_city", "origin_province",
                                            "dest_city", "dest_province", "dest_zone", "distance_km", "cross_province",
                                            "products", "capacity_kt", "status")},
                      "ax": round(ox, 1), "ay": round(oy, 1), "bx": round(dx, 1), "by": round(dy, 1),
                      "a": a["id"] if a else None, "b": b["id"] if b else None})

    # ---- provinces
    prov_out = []
    for k, p in enumerate(G["provinces"]):
        e = endow.get(p["short"], {})
        mine = [c for c in cities if c["prov_index"] == k]
        y = {}
        for s in SCOPES:
            def tot(key):
                vals = [c["yields"][s][key] for c in mine if c["yields"][s][key] is not None]
                return round(sum(vals), 1) if vals else None
            y[s] = {"science": tot("science"), "gold": tot("gold"), "production": tot("production"),
                    "food": e.get("starch_feedstock_score"), "culture": tot("culture"),
                    "companies": sum(1 for cc in companies if cc["hq_province"] == p["short"] and cc["tier"] in SCOPE_TIERS[s])}
        prov_out.append({"index": k, "code": p["code"], "name": p["name"], "short": p["short"], "label": p["label"],
                         "endowment": e, "yields": y, "cities": [c["id"] for c in mine]})

    nation = {"yields": {}}
    for s in SCOPES:
        cs = [c for c in companies if c["tier"] in SCOPE_TIERS[s]]
        caps = [c["capital_rmb_100m"] for c in cs if c.get("capital_rmb_100m") is not None]
        nation["yields"][s] = {
            "companies": len(cs),
            "science": round(sum(c["yields"][s]["science"] for c in cities), 1),
            "gold": round(sum(caps), 1),
            "production": round(sum((c["yields"][s]["production"] or 0) for c in cities), 1),
            "food": round(statistics.mean(p["starch_feedstock_score"] for p in provs), 1),
            "culture": sum(c["yields"][s]["culture"] for c in cities),
            "listed": sum(1 for c in cs if c.get("listed_ticker")),
            "unknown_capital": sum(1 for c in cs if c.get("capital_rmb_100m") is None),
        }
    nation["counts"] = {"wonders": len(wonders), "forts": len(site_out["forts"]), "parks": len(site_out["parks"]),
                        "routes": len(trade), "cities": len(cities), "provinces": len(prov_out)}

    return companies, cities, prov_out, nation, site_out, trade, endow


# ---------------------------------------------------------------- lenses
def kernel(G, points, sigma):
    """Gaussian-smoothed density per land cell. points = [(x, y, weight)]. Returns None on non-China cells."""
    grid, owner = G["grid"], G["owner"]
    out = [0.0] * grid.size
    for x, y, w in points:
        if not w:
            continue
        for i, d in grid.cells_near(x, y, 3 * sigma):
            out[i] += w * math.exp(-(d * d) / (2 * sigma * sigma))
    return [round(v, 3) if owner[i] >= 0 else None for i, v in enumerate(out)]


def pct_domain(vals, lo=0.02, hi=0.98, floor=None):
    v = sorted(x for x in vals if x is not None and (floor is None or x > floor))
    if not v:
        return [0, 1]
    a, b = v[int(lo * (len(v) - 1))], v[int(hi * (len(v) - 1))]
    return [round(a, 3), round(b if b > a else a + 1, 3)]


def build_lenses(G, companies, cities, site_out, endow):
    proj, owner = G["proj"], G["owner"]
    provinces = G["provinces"]
    prov_val = lambda key: [endow.get(provinces[o]["short"], {}).get(key) if o >= 0 else None for o in owner]
    lenses = []

    def scoped(fn):
        return {s: fn(s) for s in SCOPES}

    def comp_pts(s, weight):
        pts = []
        for c in companies:
            if c["tier"] in SCOPE_TIERS[s]:
                x, y = proj(c["hq_lon"], c["hq_lat"])
                pts.append((x, y, weight(c)))
        return pts

    dens = scoped(lambda s: kernel(G, comp_pts(s, lambda c: 1.0), 70))
    lenses.append({"id": "density", "group": "industry", "icon": "🏢", "scoped": True,
                   "name": {"civ": "人口·企业聚落", "industry": "企业密度"}, "unit": "家 (70 km 高斯平滑)",
                   "scale": "log", "format": "float", "higher_is": "good",
                   "ramp": ["#1d2b3a", "#2f6b8f", "#4fb3bf", "#f2e394", "#f29e4c"],
                   "domain": pct_domain(dens["broad_bioeconomy"], floor=0.01), "values": dens,
                   "description": "每个六边形 70 km 范围内合成生物企业总部数量的高斯核平滑值。",
                   "note": "当前为 v1.1（“生物制造十五五规划”专题扩充版，收录 121 家企业与初创团队），后续可持续增量更新。"})

    cap = scoped(lambda s: kernel(G, comp_pts(s, lambda c: c.get("capital_rmb_100m") or 0), 80))
    lenses.append({"id": "capital", "group": "industry", "icon": "💰", "scoped": True,
                   "name": {"civ": "金币储量", "industry": "资本与市值规模"}, "unit": "亿元 (80 km 平滑)",
                   "scale": "log", "format": "float", "higher_is": "good",
                   "ramp": ["#1d2b3a", "#5a4a1f", "#a8842c", "#e8c55a", "#fff3b0"],
                   "domain": pct_domain(cap["broad_bioeconomy"], floor=0.1), "values": cap,
                   "description": "上市公司为市值量级，未上市公司为按融资轮次区间的估算值。",
                   "note": "未上市企业资本为估算；缺失值不计入。"})

    def track_cat(s):
        grid = G["grid"]
        score = [Counter() for _ in range(grid.size)]
        for c in companies:
            if c["tier"] not in SCOPE_TIERS[s]:
                continue
            x, y = proj(c["hq_lon"], c["hq_lat"])
            for i, d in grid.cells_near(x, y, 160):
                for t in c["sub_tracks"]:
                    score[i][t] += math.exp(-(d * d) / (2 * 60 * 60))
        return [TRACKS.index(sc.most_common(1)[0][0]) if owner[i] >= 0 and sc and sc.most_common(1)[0][1] > 0.05 else None
                for i, sc in enumerate(score)]
    tc = scoped(track_cat)
    lenses.append({"id": "track", "group": "industry", "icon": "⬡", "scoped": True,
                   "name": {"civ": "特色区域分布", "industry": "主导细分赛道"}, "unit": "类别", "format": "category",
                   "scale": "linear", "domain": [0, len(TRACKS) - 1], "values": tc, "higher_is": "neutral",
                   "categories": [{"id": t} for t in TRACKS],
                   "ramp": ["#4a7bd0", "#d96aa7", "#5fb36b", "#e0a43a", "#c8504b", "#8fbf4a"],
                   "description": "160 km 范围内企业细分赛道的距离加权众数。"})

    def cap_pts(s):
        pts = []
        for c in companies:
            if c["tier"] not in SCOPE_TIERS[s]:
                continue
            bases = c.get("production_bases") or []
            for b in bases:
                if b.get("capacity_kt"):
                    x, y = proj(b["lon"], b["lat"])
                    pts.append((x, y, b["capacity_kt"]))
            if not bases and c.get("fermentation_tonnage_kt"):
                x, y = proj(c["hq_lon"], c["hq_lat"])
                pts.append((x, y, c["fermentation_tonnage_kt"]))
        return pts
    capk = scoped(lambda s: kernel(G, cap_pts(s), 90))
    lenses.append({"id": "capacity", "group": "manufacturing", "icon": "⚙️", "scoped": True,
                   "name": {"civ": "生产力", "industry": "商业发酵产能"}, "unit": "千吨/年 (90 km 平滑)",
                   "scale": "log", "format": "float", "higher_is": "good",
                   "ramp": ["#1d2b3a", "#3b4f2a", "#6f8f35", "#c9d65a", "#fff7b0"],
                   "domain": pct_domain(capk["broad_bioeconomy"], floor=0.5), "values": capk,
                   "description": "企业披露的生产基地产能，按基地位置分配；无基地明细时记在总部。",
                   "note": "产能口径为企业披露或年报量级，不同产品不可直接比较。"})

    pilot_pts = [(f["x"], f["y"], f.get("max_reactor_kl") or 5) for f in site_out["forts"]]
    pv = kernel(G, pilot_pts, 80)
    lenses.append({"id": "pilot", "group": "manufacturing", "icon": "🏰",
                   "name": {"civ": "工程要塞辐射", "industry": "中试放大能力"}, "unit": "千升 (80 km 平滑)",
                   "scale": "log", "format": "float", "higher_is": "good",
                   "ramp": ["#1d2b3a", "#3a3060", "#6a4fa0", "#b48ae0", "#f0dcff"],
                   "domain": pct_domain(pv, floor=0.2), "values": pv,
                   "description": "工信部及区域生物制造中试平台的最大罐容（千升）加权核密度。"})

    wv = kernel(G, [(w["x"], w["y"], w.get("science_score") or 50) for w in site_out["wonders"]], 90)
    lenses.append({"id": "research", "group": "knowledge", "icon": "🧪",
                   "name": {"civ": "科技辐射", "industry": "科研平台密度"}, "unit": "加权分 (90 km 平滑)",
                   "scale": "log", "format": "float", "higher_is": "good",
                   "ramp": ["#1d2b3a", "#1f4c6b", "#2f87b8", "#7ccbe8", "#e6f7ff"],
                   "domain": pct_domain(wv, floor=1), "values": wv,
                   "description": "大科学装置、国家创新中心、全国重点实验室与高校中心按科研分值加权。"})

    def prov_lens(id_, key, civ, ind, unit, ramp, hib, group, desc, fmt="float"):
        vals = prov_val(key)
        lenses.append({"id": id_, "group": group, "icon": {"feedstock": "🌽", "power": "⚡", "green": "🌿", "chem": "🏭", "policy": "📜"}[id_],
                       "name": {"civ": civ, "industry": ind}, "unit": unit, "scale": "linear", "format": fmt,
                       "higher_is": hib, "ramp": ramp, "domain": pct_domain(vals, 0, 1), "values": vals,
                       "description": desc, "note": "省级数值，同一省内各六边形相同。"})

    prov_lens("feedstock", "starch_feedstock_score", "粮草·原料", "糖源原料禀赋", "0–100 指数",
              ["#2a2016", "#6b4e1f", "#b8862b", "#e8c55a", "#fff1a8"], "good", "endowment",
              "玉米淀粉糖与甘蔗糖蜜碳源丰度综合指数（依据国家统计局分省产量量级）。")
    prov_lens("power", "industrial_power_rmb_kwh", "能源代价", "大工业电价", "元/千瓦时",
              ["#1f4d3a", "#4f8f4a", "#d8c84a", "#e07a3a", "#b0302a"], "bad", "endowment",
              "代表性大工业/工商业电价（2024–2026 公开区间量级）。")
    prov_lens("green", "green_power_advantage_score", "绿电之泉", "绿电成本优势", "0–100 指数",
              ["#1d2b3a", "#235a3e", "#3f9a5a", "#9ad66a", "#e8ffb0"], "good", "endowment",
              "低电价与可再生电力可得性的综合指数。")
    prov_lens("chem", "chem_infra_score", "工业底座", "化工园区配套", "0–100 指数",
              ["#1d2b3a", "#3b3b4f", "#6b6b8f", "#a8a8d0", "#e8e8ff"], "good", "endowment",
              "化工园区与下游分离纯化配套程度（定性评分）。")
    prov_lens("policy", "synbio_fund_rmb_100m", "声望·政令", "专项基金规模", "亿元",
              ["#1d2b3a", "#4a2a4f", "#8f3f7a", "#d86aa0", "#ffc0d8"], "good", "endowment",
              "省/市合成生物或生物制造专项基金披露规模；无披露为空。")

    arch = ["策源研发与资本高地", "研产一体全能集群", "中试转化与工程枢纽", "超级发酵粮仓与绿电基地", "特色资源与生态潜力区"]
    av = [arch.index(v) if v in arch else None for v in prov_val("role_archetype")]
    lenses.append({"id": "archetype", "group": "endowment", "icon": "🗺️", "format": "category",
                   "name": {"civ": "文明定位", "industry": "省域角色定位"}, "unit": "类别", "scale": "linear",
                   "domain": [0, 4], "values": av, "higher_is": "neutral",
                   "categories": [{"id": a, "name": a} for a in arch],
                   "ramp": ["#e8c55a", "#4fb3bf", "#b48ae0", "#8fbf4a", "#a0a0a0"],
                   "description": "依据研发、产能、原料与政策禀赋给出的省域角色归类（编辑判断）。",
                   "note": "定性归类，不是统计结果。"})

    ev = [G["elev"][i] if o >= 0 else None for i, o in enumerate(owner)]
    lenses.append({"id": "elevation", "group": "endowment", "icon": "⛰️",
                   "name": {"civ": "地势", "industry": "海拔"}, "unit": "米", "scale": "linear", "format": "int",
                   "higher_is": "neutral", "ramp": ["#2f6b3a", "#9bbf5a", "#e8d690", "#b08850", "#f4f4f4"],
                   "domain": [0, 5000], "values": ev, "description": "ETOPO1 海拔，六边形内陆地样本均值。"})
    return lenses


# ---------------------------------------------------------------- main
def main():
    print("geography …")
    G = build_geography()
    print("inset …")
    inset = build_inset(G)
    print("industry …")
    companies, cities, provinces, nation, sites, trade, endow = build_industry(G)
    # urban cover for hexes holding a city with an HQ
    for c in cities:
        if c["hq"] and G["owner"][c["cell"]] >= 0:
            G["cover"][c["cell"]] = 7
    print("lenses …")
    lenses = build_lenses(G, companies, cities, sites, endow)

    grid = G["grid"]
    dump("world.json", {
        "version": 1, "grid": {"radius": RADIUS, "cols": grid.cols, "rows": grid.rows},
        "width": round(G["width"], 1), "height": round(G["height"], 1), "margin": MARGIN,
        "projection": {"type": "albers", "lat1": 25, "lat2": 47, "lat0": 35, "lon0": 105,
                       "min_x": G["proj"].min_x, "max_y": G["proj"].max_y, "margin": MARGIN},
        "owner": G["owner"], "elev": G["elev"], "elev_max": G["elev_max"], "relief": G["relief"],
        "water": G["water"], "cover": G["cover"],
        "cover_table": ["none", "cropland", "forest", "steppe", "desert", "plateau", "snow", "urban"],
        "provinces": [{"code": p["code"], "name": p["name"], "short": p["short"], "label": p["label"]} for p in G["provinces"]],
        "rivers": G["rivers"], "jd": G["jd_main"],
        "notes": {"cover": "地表类型为示意：依据海拔、起伏与经纬度推断，并非土地覆盖遥感数据。",
                  "border": "行政区划边界来自阿里云 DataV GeoAtlas（含台湾省、港澳及南海诸岛）。"},
    })
    dump("inset.json", inset)
    dump("cities.json", cities)
    dump("provinces.json", provinces)
    dump("companies.json", companies)
    dump("sites.json", sites)
    dump("trade.json", {"version": 1, "rule": "企业研发/总部城市到其披露的异地生产基地（距离 ≥ 45 km 或跨省）。",
                        "path_note": "弧线仅连接起止点，不代表实际物流路线。", "routes": trade})
    dump("nation.json", {**nation, "scopes": SCOPES, "tracks": TRACKS, "vintage": "数据截至 2026-12（v1.1 · 十五五规划扩充版）"})
    dump("lenses.json", {"groups": [{"id": "industry", "name": "产业集聚"}, {"id": "manufacturing", "name": "制造与中试"},
                                    {"id": "knowledge", "name": "科研"}, {"id": "endowment", "name": "要素禀赋"}],
                         "lenses": lenses})
    dump("sources.json", [
        {"id": "usaciv", "title": "usaciv (Andrej Karpathy, MIT License)", "publisher": "Andrej Karpathy", "url": "https://karpathy.ai/usaciv/ (源码包: https://karpathy.ai/usaciv/usaciv-source.zip)", "used_for": "原版 4X 六边形策略地图方法论、Albers 等积六边形网格算法（hex.js / geo.py）与数据契约架构"},
        {"id": "plan15", "title": "《生物制造产业发展“十五五”规划》（工信部联规〔2026〕227号）", "publisher": "工信部、国家发改委、教育部、中国科学院", "url": "https://www.miit.gov.cn", "used_for": "v1.1 重点赛道对标（非粮一碳原料、AI+生物制造、高性能生物反应器、植物底盘、三新食品、生物基材料与生物农业）"},
        {"id": "datav", "title": "DataV GeoAtlas 中国省级行政区划边界", "publisher": "阿里云 DataV", "url": "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json", "used_for": "省界、台湾省、港澳、南海诸岛与断续线"},
        {"id": "etopo", "title": "ETOPO1 Global Relief Model (via ERDDAP)", "publisher": "NOAA NCEI", "url": "https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.html", "used_for": "海拔、起伏、海陆判别（Public Domain）"},
        {"id": "ne", "title": "Natural Earth 1:50m rivers & lakes", "publisher": "Natural Earth", "url": "https://www.naturalearthdata.com", "used_for": "河流与湖泊（Public Domain）"},
        {"id": "stage2", "title": "中国合成生物学企业/平台/省级禀赋数据集 v1.1", "publisher": "本项目整理（公开报道、年报、工信部公示文件、权威榜单）", "url": "data/raw/*.csv", "used_for": "城市产出、特色区域、奇观、中试要塞、跨省研产商路与专题透镜"},
    ])
    land = sum(1 for o in G["owner"] if o >= 0)
    print(f"done: {land} China land hexes, {len(cities)} cities, {len(trade)} routes, {len(lenses)} lenses")


if __name__ == "__main__":
    main()
