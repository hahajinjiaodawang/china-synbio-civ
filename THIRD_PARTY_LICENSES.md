# Third-Party Licenses & Upstream Attributions

## 1. `usaciv` by Andrej Karpathy (MIT License)

- **Original Project**: [karpathy.ai/usaciv](https://karpathy.ai/usaciv/)
- **Original Source Archive**: [usaciv-source.zip](https://karpathy.ai/usaciv/usaciv-source.zip)
- **Author**: Andrej Karpathy
- **License**: MIT License (full text reproduced below and also distributed with the static site at `web/USACIV_LICENSE.txt`)
- **Files & Concepts Adapted in This Repository**:
  - `web/js/hex.js`: Directly adapted from `usaciv/web/js/hex.js` (pointy-top odd-r hexagonal grid geometry and deterministic per-cell hash).
  - `pipeline/geo.py`: Equal-area Albers conic projection, `Shape`/`ShapeIndex` point-in-polygon helpers, and `HexGrid` adapted from `usaciv/pipeline/core/geo.py` and `usaciv/pipeline/core/hexgrid.py`, re-parameterized for China (`CGCS2000 Albers: lat1=25°, lat2=47°, lat0=35°, lon0=105°`).
  - Overall zero-build Canvas 2D + Python stdlib static-site pipeline pattern, data-contract philosophy (`null` for missing values), 4X strategy yields/wonders/districts/lenses/trade-route visualization design.

### Full Original MIT License (`usaciv/LICENSE`)

```text
MIT License

Copyright (c) 2026 Andrej Karpathy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Geographic & Cartographic Data Sources

- **DataV GeoAtlas (阿里云 DataV)**: China provincial-level administrative boundaries (Mainland, Hong Kong, Macau, Taiwan, and South China Sea islands/boundary lines) — `https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json`.
- **NOAA NCEI ETOPO1 Global Relief Model (via ERDDAP)**: Elevation and bathymetry — Public Domain (U.S. Government work), `https://www.ncei.noaa.gov/products/etopo-global-relief-model`.
- **Natural Earth 1:50m Rivers & Lakes**: River and lake vectors — Public Domain, `https://www.naturalearthdata.com/`.

---

## 3. Industry Dataset Notice

The MIT License covers the software code in this repository. The curated synthetic biology industry tables in `data/raw/` synthesize publicly available corporate filings, MIIT public notices, official industrial park disclosures, and public industry reports as of December 2026 (`v1.0`), provided for research and visualization purposes only.
