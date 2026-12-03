#!/usr/bin/env python3
"""Stage 2 Master Dataset Validator, Deduplicator, and CSV Exporter.

Follows usaciv's strict data-contract discipline:
- Missing data stays null, never 0 as a stand-in for unknown.
- Coordinates must fall within China's geographic bounds (73..136 E, 18..54 N).
- Provincial names are normalised so joins across companies, wonders, parks, and provinces are 100% lossless.
- Exports both canonical JSON and Excel-friendly UTF-8-BOM CSVs into data/raw/.
"""

from __future__ import annotations

import csv
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

STAGE2_SCRATCH = Path(
    "/Users/hahadamowang/.gemini/antigravity/brain/5d90a5c8-76d5-4f63-b606-206f709594cf/scratch/stage2"
)
RAW_OUT = Path("/Users/hahadamowang/.gemini/antigravity/scratch/china-synbio-civ/data/raw")

VALID_TIERS = {"core_native", "biomanuf_leader", "ecosystem_ext"}
VALID_TRACKS = {
    "enabling_campus",
    "beauty_health_plaza",
    "biomaterial_forge",
    "amino_ferment_zone",
    "biomed_sanctuary",
    "agri_green_grove",
}

PROVINCE_ALIASES = {
    "北京市": "北京", "北京": "北京",
    "天津市": "天津", "天津": "天津",
    "河北省": "河北", "河北": "河北",
    "山西省": "山西", "山西": "山西",
    "内蒙古自治区": "内蒙古", "内蒙古": "内蒙古", "内蒙": "内蒙古",
    "辽宁省": "辽宁", "辽宁": "辽宁",
    "吉林省": "吉林", "吉林": "吉林",
    "黑龙江省": "黑龙江", "黑龙江": "黑龙江",
    "上海市": "上海", "上海": "上海",
    "江苏省": "江苏", "江苏": "江苏",
    "浙江省": "浙江", "浙江": "浙江",
    "安徽省": "安徽", "安徽": "安徽",
    "福建省": "福建", "福建": "福建",
    "江西省": "江西", "江西": "江西",
    "山东省": "山东", "山东": "山东",
    "河南省": "河南", "河南": "河南",
    "湖北省": "湖北", "湖北": "湖北",
    "湖南省": "湖南", "湖南": "湖南",
    "广东省": "广东", "广东": "广东",
    "广西壮族自治区": "广西", "广西": "广西",
    "海南省": "海南", "海南": "海南",
    "重庆市": "重庆", "重庆": "重庆",
    "四川省": "四川", "四川": "四川",
    "贵州省": "贵州", "贵州": "贵州",
    "云南省": "云南", "云南": "云南",
    "西藏自治区": "西藏", "西藏": "西藏",
    "陕西省": "陕西", "陕西": "陕西",
    "甘肃省": "甘肃", "甘肃": "甘肃",
    "青海省": "青海", "青海": "青海",
    "宁夏回族自治区": "宁夏", "宁夏": "宁夏",
    "新疆维吾尔自治区": "新疆", "新疆": "新疆",
    "台湾省": "台湾", "台湾": "台湾",
    "香港特别行政区": "香港", "香港": "香港",
    "澳门特别行政区": "澳门", "澳门": "澳门",
}

EXPECTED_34_PROVINCES = set(PROVINCE_ALIASES.values())


def norm_prov(p: str) -> str:
    p = (p or "").strip()
    return PROVINCE_ALIASES.get(p, p)


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def check_coord(lon, lat, label: str, issues: list[str]) -> bool:
    if not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
        issues.append(f"FAIL coord missing/non-numeric for {label}: ({lon}, {lat})")
        return False
    if not (73.0 <= lon <= 135.5 and 18.0 <= lat <= 54.0):
        issues.append(f"FAIL coord out of China bounds for {label}: ({lon}, {lat})")
        return False
    return True


def write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> None:
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    RAW_OUT.mkdir(parents=True, exist_ok=True)
    issues: list[str] = []
    notes: list[str] = []

    p1 = json.loads((STAGE2_SCRATCH / "part1_core_native.json").read_text(encoding="utf-8"))
    p2 = json.loads((STAGE2_SCRATCH / "part2_leaders_and_ecosystem.json").read_text(encoding="utf-8"))
    p2b_path = STAGE2_SCRATCH / "part2b_ecosystem_ext.json"
    if p2b_path.exists():
        p2 = p2 + json.loads(p2b_path.read_text(encoding="utf-8"))
    wonders = json.loads((STAGE2_SCRATCH / "part3_wonders_and_labs.json").read_text(encoding="utf-8"))
    parks = json.loads((STAGE2_SCRATCH / "part3_parks_and_pilots.json").read_text(encoding="utf-8"))
    provs = json.loads((STAGE2_SCRATCH / "part4_provincial_endowments.json").read_text(encoding="utf-8"))

    # 1. Deduplicate & validate companies (prefer p2 if listed ticker exists and duplicate name appears, else merge production_bases)
    by_name: dict[str, dict] = {}
    seen_ids: set[str] = set()

    for src_label, items in [("part1", p1), ("part2", p2)]:
        for raw in items:
            cname = raw["name"].strip()
            raw["hq_province"] = norm_prov(raw.get("hq_province", ""))
            raw["hq_city"] = raw.get("hq_city", "").replace("市", "").strip() or raw["hq_province"]
            if raw["hq_province"] not in EXPECTED_34_PROVINCES:
                issues.append(f"WARN unknown province '{raw['hq_province']}' on company {cname}")
            if raw.get("tier") not in VALID_TIERS:
                issues.append(f"FAIL invalid tier '{raw.get('tier')}' on {cname}")
            tracks = [t for t in raw.get("sub_tracks", []) if t in VALID_TRACKS]
            if not tracks:
                issues.append(f"FAIL no valid sub_tracks on {cname}: {raw.get('sub_tracks')}")
            raw["sub_tracks"] = tracks
            check_coord(raw.get("hq_lon"), raw.get("hq_lat"), f"Company {cname}", issues)

            # Clean production bases
            clean_bases = []
            for b in raw.get("production_bases") or []:
                b["province"] = norm_prov(b.get("province", ""))
                b["city"] = (b.get("city") or "").strip()
                check_coord(b.get("lon"), b.get("lat"), f"Base {cname}->{b.get('city')}", issues)
                clean_bases.append(b)
            raw["production_bases"] = clean_bases

            if cname in by_name:
                existing = by_name[cname]
                notes.append(f"DEDUP merged duplicate company '{cname}' between {existing.get('_src')} and {src_label}")
                if not existing.get("listed_ticker") and raw.get("listed_ticker"):
                    existing["listed_ticker"] = raw["listed_ticker"]
                    existing["tier"] = raw["tier"]
                existing_cities = {b["city"] for b in existing.get("production_bases", [])}
                for b in clean_bases:
                    if b["city"] not in existing_cities:
                        existing["production_bases"].append(b)
                continue

            cid = raw["id"].strip()
            if cid in seen_ids:
                cid = f"{cid}-{len(seen_ids)}"
                raw["id"] = cid
            seen_ids.add(cid)
            raw["_src"] = src_label
            by_name[cname] = raw

    companies = []
    for c in by_name.values():
        c.pop("_src", None)
        companies.append(c)

    # Sort companies: tier order then capital desc
    tier_rank = {"core_native": 0, "biomanuf_leader": 1, "ecosystem_ext": 2}
    companies.sort(key=lambda x: (tier_rank.get(x["tier"], 9), -(x.get("capital_rmb_100m") or 0), x["name"]))

    # 2. Extract cross-city / cross-province R&D -> Fermentation Trade Routes
    trade_routes = []
    for c in companies:
        for idx, b in enumerate(c.get("production_bases") or []):
            dist = haversine_km(c["hq_lon"], c["hq_lat"], b["lon"], b["lat"])
            if dist >= 45.0 or b["province"] != c["hq_province"]:
                trade_routes.append({
                    "route_id": f"{c['id']}-r{idx+1}",
                    "company_id": c["id"],
                    "company_name": c["name"],
                    "tier": c["tier"],
                    "origin_city": c["hq_city"],
                    "origin_province": c["hq_province"],
                    "origin_lon": c["hq_lon"],
                    "origin_lat": c["hq_lat"],
                    "dest_city": b["city"],
                    "dest_province": b["province"],
                    "dest_zone": b.get("county_or_zone") or "",
                    "dest_lon": b["lon"],
                    "dest_lat": b["lat"],
                    "distance_km": round(dist, 1),
                    "cross_province": b["province"] != c["hq_province"],
                    "products": b.get("products") or "、".join(c.get("core_products", [])[:2]),
                    "capacity_kt": b.get("capacity_kt"),
                    "status": b.get("status") or "已投产",
                })
    trade_routes.sort(key=lambda r: (-(r["capacity_kt"] or 0), -r["distance_km"]))

    # 3. Validate Wonders & Parks
    for w in wonders:
        w["province"] = norm_prov(w.get("province", ""))
        w["city"] = (w.get("city") or "").replace("市", "").strip() or w["province"]
        check_coord(w.get("lon"), w.get("lat"), f"Wonder {w.get('name')}", issues)

    track_alias = {
        "nutrition_granary": "beauty_health_plaza",
        "beauty_atelier": "beauty_health_plaza",
        "agri_grove": "agri_green_grove",
        "bioenergy_nexus": "biomaterial_forge",
    }
    for p in parks:
        p["province"] = norm_prov(p.get("province", ""))
        p["city"] = (p.get("city") or "").replace("市", "").strip() or p["province"]
        raw_ft = p.get("focus_tracks") or []
        norm_ft = []
        for ft in raw_ft:
            mapped = track_alias.get(ft, ft)
            if mapped in VALID_TRACKS and mapped not in norm_ft:
                norm_ft.append(mapped)
        p["focus_tracks"] = norm_ft
        check_coord(p.get("lon"), p.get("lat"), f"Park/Pilot {p.get('name')}", issues)

    # 4. Validate 34 Provincial Endowments
    prov_seen = set()
    for pr in provs:
        pr["short"] = norm_prov(pr.get("short") or pr.get("name", ""))
        prov_seen.add(pr["short"])
        check_coord(pr.get("capital_lon"), pr.get("capital_lat"), f"Province {pr['short']}", issues)

    missing_provs = EXPECTED_34_PROVINCES - prov_seen
    if missing_provs:
        issues.append(f"FAIL missing provincial divisions: {sorted(missing_provs)}")

    # 5. Write canonical JSONs
    (RAW_OUT / "companies.json").write_text(json.dumps(companies, ensure_ascii=False, indent=2), encoding="utf-8")
    (RAW_OUT / "wonders_and_labs.json").write_text(json.dumps(wonders, ensure_ascii=False, indent=2), encoding="utf-8")
    (RAW_OUT / "parks_and_pilots.json").write_text(json.dumps(parks, ensure_ascii=False, indent=2), encoding="utf-8")
    (RAW_OUT / "provincial_endowments.json").write_text(json.dumps(provs, ensure_ascii=False, indent=2), encoding="utf-8")
    (RAW_OUT / "trade_routes.json").write_text(json.dumps(trade_routes, ensure_ascii=False, indent=2), encoding="utf-8")

    # 6. Write Excel-friendly CSVs
    write_csv(
        RAW_OUT / "companies.csv",
        [
            "id", "name", "full_name", "tier", "founded_year", "hq_province", "hq_city",
            "hq_district_or_park", "hq_lon", "hq_lat", "sub_tracks_str", "core_products_str",
            "chassis_or_tech", "funding_stage", "listed_ticker", "capital_rmb_100m",
            "fermentation_tonnage_kt", "production_bases_count", "capital_estimated", "confidence", "note", "source_tag",
        ],
        [
            {
                **c,
                "sub_tracks_str": " | ".join(c.get("sub_tracks", [])),
                "core_products_str": "、".join(c.get("core_products", [])),
                "production_bases_count": len(c.get("production_bases") or []),
            }
            for c in companies
        ],
    )
    write_csv(
        RAW_OUT / "wonders_and_labs.csv",
        ["id", "name", "short", "kind", "rule_category", "host_institution", "province", "city", "lon", "lat", "established_year", "science_score", "highlights", "source_tag"],
        wonders,
    )
    write_csv(
        RAW_OUT / "parks_and_pilots.csv",
        ["id", "name", "short", "type", "level", "province", "city", "district", "lon", "lat", "max_reactor_kl", "highlights", "source_tag"],
        parks,
    )
    write_csv(
        RAW_OUT / "provincial_endowments.csv",
        ["code", "gb_code", "abbr", "short", "name", "region", "corn_output_mt", "cane_sugar_mt", "starch_feedstock_score", "industrial_power_rmb_kwh", "green_power_advantage_score", "chem_infra_score", "synbio_policy_tier", "synbio_fund_rmb_100m", "role_archetype", "key_policy_doc", "note"],
        provs,
    )
    write_csv(
        RAW_OUT / "trade_routes.csv",
        ["route_id", "company_name", "tier", "origin_province", "origin_city", "dest_province", "dest_city", "dest_zone", "distance_km", "cross_province", "products", "capacity_kt", "status"],
        trade_routes,
    )

    # 7. Print summary report
    tier_counts = Counter(c["tier"] for c in companies)
    prov_counts = Counter(c["hq_province"] for c in companies)
    city_counts = Counter(c["hq_city"] for c in companies)
    track_counts = Counter(t for c in companies for t in c["sub_tracks"])
    dest_prov_counts = Counter(r["dest_province"] for r in trade_routes)

    print("=== STAGE 2 VALIDATION REPORT ===")
    print(f"Total unique companies: {len(companies)} -> {dict(tier_counts)}")
    print(f"Listed companies count: {sum(1 for c in companies if c.get('listed_ticker'))}")
    print(f"Total mapped commercial fermentation capacity (kt): {sum(c.get('fermentation_tonnage_kt') or 0 for c in companies):.1f}")
    print(f"Top 12 HQ Cities: {city_counts.most_common(12)}")
    print(f"Top 12 HQ Provinces: {prov_counts.most_common(12)}")
    print(f"Sub-track distribution: {dict(track_counts)}")
    print(f"Wonders & Key Labs: {len(wonders)} -> {dict(Counter(w['kind'] for w in wonders))}")
    print(f"Parks & Pilot Platforms: {len(parks)} -> {dict(Counter(p['type'] for p in parks))}")
    print(f"Provincial Endowments: {len(provs)} / 34 expected")
    print(f"R&D-to-Fermentation Trade Routes: {len(trade_routes)} (cross-province: {sum(1 for r in trade_routes if r['cross_province'])})")
    print(f"Top Manufacturing Destination Provinces: {dest_prov_counts.most_common(10)}")
    for n in notes:
        print(f"  [NOTE] {n}")
    for iss in issues:
        print(f"  [{iss}]")

    fails = [i for i in issues if i.startswith("FAIL")]
    print(f"STATUS: {'FAIL' if fails else 'PASS'} ({len(fails)} fails, {len(issues) - len(fails)} warnings)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
