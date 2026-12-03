# China SynBio Civ (`sinosynbiociv`) — Data Contracts & Architecture Spec (v1)

Derived from Andrej Karpathy's MIT-licensed `usaciv` architecture (`pipeline/` Python stdlib ETL + `web/` zero-build ES Modules & Canvas 2D), adapted for China's Synthetic Biology & Biomanufacturing ecosystem (Mainland 31 provinces + Hong Kong, Macau, Taiwan + South China Sea inset).

---

## 1. Spatial Projection & Hex Grid (`pipeline/core/geo.py` & `hexgrid.py`)

- **Projection**: China Equal-Area Albers Conic (`CGCS2000 / China Albers`)
  - `lat1 = 25.0`, `lat2 = 47.0`, `lat0 = 35.0`, `lon0 = 105.0`
- **Hex Grid**: Pointy-top `odd-r` offset grid, `radius = 26.0` km (~1,750 km² per hex), approx. `116 × 92` (~10,672 cells, matching `usaciv`'s 10,530-cell performance budget).
- **Administrative Units (`world.json`)**:
  - `states`: 34 provincial-level divisions (23 Provinces, 5 Autonomous Regions, 4 Municipalities, Hong Kong SAR, Macau SAR; Taiwan Province included with complete academic & biotech nodes).
  - **South China Sea Inset (`scs_inset`)**: Dedicated inset box rendered in the lower-right corner of the Canvas (`render/map.js`) displaying Hainan offshore waters, Xisha, Zhongsha, Nansha Islands, and standard dashed boundary lines.

---

## 2. Three-Tier Industry Scope Filter (`scope`)

Every company entity in `data/raw/companies.json` carries a `tier` classification, enabling instant client-side switching across three cumulative scopes:

1. **`core_native` (纯正合成生物原生)**:
   - Companies founded/built natively around synthetic biology DBTL cycles, gene/DNA synthesis, AI protein/strain design, cell-free synthesis, novel chassis (e.g., halophiles), and native synbio product startups/unicorns/STAR-market pioneers.
2. **`full_chain` (全产业链 — includes `core_native` + `biomanuf_leader`)**:
   - Adds listed industrial fermentation & biomanufacturing leaders that have established synthetic biology R&D platforms and scale-up pipelines (e.g., Cathay Biotech 凯赛生物, Huaheng 华恒生物, Kelun-Chuanning 川宁生物, Meihua 梅花生物, Bloomage 华熙生物, Angel Yeast 安琪酵母, Eppen 伊品, Fufeng 阜丰, Giant Biogene 巨子生物, Jinbo 锦波生物), plus dedicated pilot platforms & industrial parks.
3. **`broad_bioeconomy` (广义生物经济 — includes `full_chain` + `ecosystem_ext`)**:
   - Adds upstream life-science instruments/consumables/sequencing/automation (e.g., MGI 华大智造, GenScript 金斯瑞全业务, Sangon 生工, Tecan/local biofoundry hardware), biopharma/industrial CDMOs, and major downstream cosmetics/food/agri-feed integrators.

In `cities.json`, `states.json`, `nation.json`, and `lenses.json`, scope-dependent metrics are stored as `{ "core_native": ..., "full_chain": ..., "broad_bioeconomy": ... }` so toggling scopes requires zero network roundtrips.

---

## 3. Dual-Mode Terminology Mapping (`mode`: `civ` ↔ `industry`)

| Yield / Mechanic Key | 🎮 Civ 4X Game Mode (`civ`) | 📊 Industry BI Mode (`industry`) | Underlying Quantitative Formula |
| :--- | :--- | :--- | :--- |
| `science` (🧪) | **科技值 (Science)** | **科研与平台创新力** | Weighted index: National labs/platforms + DBTL/AI biofoundries + core patents/iGEM/top publications |
| `gold` (💰) | **金币 (Gold)** | **资本与产值规模 (亿元)** | Cumulative disclosed VC/PE funding (unlisted) + SynBio-attributed revenue / market-cap weight (listed, RMB 100M) |
| `production` (⚙️) | **生产力 (Production)** | **中试与发酵制造产能** | Mapped pilot-scale bioreactors + commercial fermentation capacity (10k tons/yr equivalent) |
| `food` (🌽) | **粮草·原料 (Feedstock)** | **上游糖源与绿电禀赋** | Provincial corn/starch sugar output + industrial green-power cost advantage index (0–100) |
| `culture` (🏛️) | **文化·声望 (Influence)** | **政策支持与集群密度** | Dedicated municipal/provincial SynBio policies + industrial funds + active company headcount |
| `wonders` (🏛️) | **世界奇观 (Wonders)** | **大科学装置与国家战略平台** | Rule-selected national major sci-tech infrastructure, national innovation centers & State Key Labs |
| `districts` (⬡) | **特色区域 (Districts)** | **城市主导细分赛道** | Location Quotient (LQ) specialization across 6 sub-tracks |
| `trade` (🐪) | **研产商路 (Trade Routes)** | **跨省研产转化飞地连线** | Verified HQ/R&D city → Commercial fermentation manufacturing base pairs |
| `forts` (🏰) | **工程要塞 (Bio-Fortresses)** | **工信部/省级中试放大平台** | MIIT & regional open-access biomanufacturing pilot-scale platforms |

---

## 4. Six Sub-Track Districts (`districts.json`)

Computed via Location Quotient (LQ) of enterprises & capacity in each city hub:
1. **`enabling_campus` (使能学院区 / AI与基因使能高地)**: DNA synthesis, gene editing, AI protein design, microfluidic/biofoundry automation.
2. **`beauty_health_plaza` (消费珍品商业区 / 医美与功能营养高地)**: Collagen, ergothioneine, ectoine, HMOs, steviol glycosides, hyaluronic acid, rare ginsenosides.
3. **`biomaterial_forge` (新材料工坊 / 生物基材料与化工区)**: PHA, long-chain diacids, bio-polyamide, PDO, succinic acid, bio-based monomers.
4. **`amino_ferment_zone` (巨型发酵工业区 / 大宗氨基酸与大单品基地)**: Alanine, valine, glutamic acid, lysine, single-cell/methanol protein.
5. **`biomed_sanctuary` (生命圣地 / 合成生物医药与活体药区)**: Engineered probiotics/LBPs, mRNA/vaccine enzymes, biosynthetic APIs & natural product intermediates (artemisinin, steroid intermediates, paclitaxel precursors).
6. **`agri_green_grove` (生态农牧区 / 生物育种与绿色农化区)**: Microbial nitrogen fixation, biopesticides, feed enzymes, alternative agricultural inputs.

---

## 5. Master Entity Tables (`data/raw/*.json` — Auditable Source of Truth)

1. **`companies.json`**:
   - `id`, `name`, `short_name`, `tier` (`core_native` | `biomanuf_leader` | `ecosystem_ext`), `founded_year`, `hq_city`, `hq_province`, `hq_lon`, `hq_lat`, `park_id` (optional), `sub_tracks` (list), `core_products` (list), `chassis_or_tech` (e.g., *Halomonas*, *Corynebacterium*, *E. coli*, *Pichia*, AI Protein, Cell-free), `funding_stage` (`Seed`..`IPO`), `listed_ticker` (optional), `capital_rmb_100m` (estimated valuation/market-cap/funding index), `fermentation_tonnage_kt` (commercial capacity if applicable), `production_bases` (list of `{city, province, lon, lat, products, capacity_kt, status}` — drives `trade.json`!), `sources` (citation URLs/reports).
2. **`wonders_and_labs.json`**:
   - National Major Sci-Tech Infrastructure, National Innovation Centers, State Key Laboratories (Mainland + HK + TW), top iGEM/SynBio research universities.
3. **`parks_and_pilots.json`**:
   - Specialized Synthetic Biology Industrial Parks + MIIT Batch-1/Regional Biomanufacturing Pilot Platforms (`中试平台`, bioreactor volume range, host institution).
4. **`provincial_endowments.json`**:
   - 34 provincial-level divisions' corn output (10k tons), starch/glucose processing cluster score, industrial/green electricity price tier, chemical park infrastructure score, and provincial SynBio 14th/15th Five-Year Plan policy status.
