# China Synthetic Biology Map · China SynBio Civ (v1.1)

[中文](README.md) | **English**

**Live Interactive Map**: [https://hahajinjiaodawang.github.io/china-synbio-civ/](https://hahajinjiaodawang.github.io/china-synbio-civ/)  
**Repository**: [https://github.com/hahajinjiaodawang/china-synbio-civ](https://github.com/hahajinjiaodawang/china-synbio-civ) · **Latest Release**: [v1.1.0](https://github.com/hahajinjiaodawang/china-synbio-civ/releases/tag/v1.1.0) *(15th Five-Year Plan for Biomanufacturing Expansion)*

Inspired by and adapted from **Andrej Karpathy's** open-source **[usaciv](https://karpathy.ai/usaciv/)** (MIT License), **China SynBio Civ** transforms China's Synthetic Biology & Biomanufacturing ecosystem (as of December 2026, covering Mainland China's 31 provincial-level divisions, Hong Kong, Macau, Taiwan, and the South China Sea inset) into an interactive 4X strategy-style hex map.

Version **v1.1** aligns with China's newly issued ***15th Five-Year Plan for the Biomanufacturing Industry* (`工信部联规〔2026〕227号`)** jointly released by MIIT, NDRC, MOE, and CAS—China's first dedicated five-year national plan for biomanufacturing.

---

## Key Features (v1.1)

- **Equal-Area Hex Grid & Terrain**: Built on China's CGCS2000 Albers Equal-Area Conic projection (`25°N / 47°N`, `105°E`) with a 26 km pointy-top hex grid (`116 × 114`, 5,536 land hexes), combining NOAA ETOPO1 relief, Natural Earth rivers/lakes, and a framed South China Sea inset.
- **Dual-Mode Terminology Toggle**: Switch seamlessly between **🎮 4X Strategy Terms** (*Science / Gold / Production / Feedstock / Influence / Wonders / Bio-Fortresses / Trade Routes*) and **📊 Industry BI Metrics**.
- **Three Cumulative Industry Scopes (Real-Time Recalculation)**:
  - **Core Native (`纯正原生`, 56 companies)**: Native synthetic biology startups & unicorns across C1/CO₂ gas fermentation, non-grain lignocellulose, AI protein & strain design, cell-free synthesis, plant chassis, HMOs, cultivated meat, and precision gene-editing breeding.
  - **Full Chain (`全产业链`, 99 companies)**: Adds listed industrial fermentation & biomanufacturing leaders (e.g., Cathay Biotech, Huaheng, Kelun-Chuanning, Meihua, Bloomage, Giant Biogene, Angel Yeast, Oryzogen, etc.).
  - **Broad Bioeconomy (`广义生物经济`, 121 companies)**: Adds upstream high-performance bioreactors, chromatography/purification media, DNA synthesis/sequencing, biofoundry automation, CDMOs, and downstream brand integrators.
- **Cross-Provincial "R&D ➔ Fermentation" Trade Routes**: 72 verified links (60 cross-provincial) connecting R&D headquarters in tier-1 coastal hubs (Beijing, Shanghai, Shenzhen, Suzhou, Hangzhou, Hong Kong) with multi-thousand-ton commercial fermentation plants in low-cost starch/green-power heartlands (Inner Mongolia, Xinjiang, Heilongjiang, Jilin, Shandong, Anhui, Ningxia, Shanxi).
- **13 Interactive Data Lenses**: Enterprise density, capital/valuation scale, dominant sub-tracks (Location Quotient categorical filter), commercial fermentation capacity, MIIT pilot-scale bioreactor capacity, national lab/research density, starch/molasses feedstock endowment, industrial electricity tariffs, green-power advantage, chemical park infrastructure, provincial dedicated funds, regional archetype, and elevation.
- **Zero-Build Static Frontend**: Pure ES Modules + HTML5 Canvas 2D with zero npm/bundler dependencies, auto-deployed via GitHub Actions to GitHub Pages.

---

## Quick Start & Contributing Data

### 1. Run Locally (No dependencies required)
```bash
python3 -m http.server 8766 --directory web
# Open http://127.0.0.1:8766/
```

### 2. Add Companies, Parks, or Facilities & Rebuild
All curated source tables live in `data/raw/` (both `.json` and Excel-ready UTF-8-BOM `.csv`):
- `data/raw/companies.json` — 121 companies & startups
- `data/raw/wonders_and_labs.json` — 34 national major sci-tech facilities, innovation centers & State Key Laboratories
- `data/raw/parks_and_pilots.json` — 42 industrial parks & MIIT Batch-1 biomanufacturing pilot platforms
- `data/raw/provincial_endowments.json` — 34 provincial-level feedstock, electricity tariff & policy profiles
- `data/raw/trade_routes.json` — 72 R&D-to-manufacturing routes

After updating any table, rebuild `web/data/*.json` using Python 3 standard library only (~4.5 seconds):
```bash
python3 pipeline/build.py
```

Contributions, PRs, data corrections, and forks for other industries or countries are warmly welcome!

---

## Attribution & Open-Source Licenses

This project is inspired by and adapted from **Andrej Karpathy's `usaciv`**:

- **Original Live Site**: [https://karpathy.ai/usaciv/](https://karpathy.ai/usaciv/)
- **Original Source Archive**: [https://karpathy.ai/usaciv/usaciv-source.zip](https://karpathy.ai/usaciv/usaciv-source.zip)
- **Original License**: MIT License (`Copyright (c) 2026 Andrej Karpathy`)

### Adapted Components
- `web/js/hex.js`: Adapted from `usaciv/web/js/hex.js` (pointy-top odd-r hex grid geometry & hash).
- `pipeline/geo.py`: Adapted from `usaciv/pipeline/core/geo.py` and `hexgrid.py`, re-parameterized for China's equal-area Albers projection.
- Full upstream license notices and geographic data attributions (DataV GeoAtlas, NOAA ETOPO1 Public Domain, Natural Earth Public Domain) are included in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and served live at [web/USACIV_LICENSE.txt](web/USACIV_LICENSE.txt).

This repository's code is released under the **MIT License** (see [LICENSE](LICENSE)).
