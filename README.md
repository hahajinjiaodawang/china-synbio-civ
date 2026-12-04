# 中国合成生物学地图 · China SynBio Civ (v1.1)

**中文** | [English](README.en.md)

**在线体验（Live）**：[https://hahajinjiaodawang.github.io/china-synbio-civ/](https://hahajinjiaodawang.github.io/china-synbio-civ/)  
**开源仓库**：[https://github.com/hahajinjiaodawang/china-synbio-civ](https://github.com/hahajinjiaodawang/china-synbio-civ) · **最新版本**：[v1.1.0](https://github.com/hahajinjiaodawang/china-synbio-civ/releases/tag/v1.1.0)（对标《生物制造产业发展“十五五”规划》扩充版）

> **English Summary**: An interactive 4X strategy-style hex map of **China's Synthetic Biology & Biomanufacturing ecosystem** (121 companies, 34 national labs/wonders, 42 parks & MIIT pilot platforms, 72 cross-provincial R&D-to-fermentation trade routes, and 13 data lenses), adapted from Andrej Karpathy's MIT-licensed [usaciv](https://karpathy.ai/usaciv/) and updated for China's *15th Five-Year Plan for Biomanufacturing*. Read the full **[English README →](README.en.md)**.

基于 **Andrej Karpathy** 开源项目 **[usaciv](https://karpathy.ai/usaciv/)**（MIT License）的方法论与六边形网格架构，结合四部门联合印发的 **《生物制造产业发展“十五五”规划》（工信部联规〔2026〕227号）** 重点赛道，将中国境内（含大陆 31 省市区、香港、澳门、台湾省及南海诸岛附图）截至 2026 年 12 月的合成生物学与生物制造产业数据可视化为一座可交互的 4X 策略地图。

## 核心特性（v1.1）

- **等积六边形地理与地形底座**：采用中国标准等积圆锥投影（CGCS2000 Albers，`25°N / 47°N`，`105°E`）与 26 km 六边形网格（`116 × 114`，中国陆地 5,536 格），融合 NOAA ETOPO1 高程、Natural Earth 水系湖泊与右下角南海诸岛规范附图。
- **双模术语一键切换**：支持在 **「🎮 文明战棋术语」**（科技 / 金币 / 生产力 / 粮草 / 声望 / 奇观 / 工程要塞 / 研产商路）与 **「📊 真实产业指标」** 之间随时切换。
- **三档产业收录口径实时过滤**：
  - `纯正原生`（56 家原生合成生物初创与独角兽，覆盖一碳非粮、AI+生物制造、无细胞合成、植物底盘、HMOs、细胞培养肉、精准育种等“十五五”重点方向）
  - `全产业链`（99 家，叠加生物制造与发酵上市龙头）
  - `广义生物经济`（121 家，叠加高性能生物反应器、色谱分离纯化、测序/基因合成、自动化/CDMO 与下游应用巨头）
- **跨省「研产商路」飞地连线**：收录 72 条研发总部 ➔ 异地规模化发酵/制造基地实证连线（60 条跨省），直观呈现中国生物制造**“北料南研、东研西产”**的地缘格局。
- **13 个专题热力透镜**：覆盖企业密度、资本规模、主导细分赛道（区位商分类筛选）、商业发酵产能、中试放大能力、科研平台密度、糖源原料禀赋、大工业电价、绿电成本优势、化工园区配套、专项基金规模、省域角色定位与海拔地势。
- **零构建依赖纯静态前端**：原生 ES Modules + HTML5 Canvas 2D，直接托管至 GitHub Pages 即可全球访问。

---

## 本地运行与增量更新数据

### 1. 本地预览（无需安装任何依赖）
```bash
python3 -m http.server 8766 --directory web
# 浏览器打开 http://127.0.0.1:8766/
```

### 2. 扩充企业或园区数据并重建地图
所有原始结构化数据均位于 `data/raw/`（同时提供 `.json` 与 Excel 可直接打开的 `.csv`）：
- `data/raw/companies.json` — 企业名录（82 家）
- `data/raw/wonders_and_labs.json` — 国家级大科学装置、创新中心与重点实验室（34 处）
- `data/raw/parks_and_pilots.json` — 合成生物产业园与工信部首批中试平台（42 处）
- `data/raw/provincial_endowments.json` — 34 个省级行政区原料、电价与政策禀赋
- `data/raw/trade_routes.json` — 跨省研产商路（57 条）

编辑或追加数据后，执行（仅需 Python 3 标准库，约 4.5 秒）：
```bash
python3 pipeline/build.py
```
重新提交 `web/data/` 后，GitHub Actions 会自动重新部署 GitHub Pages。

---

## 原作者致谢与开源许可（Attribution & Credits）

本项目致敬并改编自 **Andrej Karpathy** 的开源项目 **`usaciv`**：

- **原版网站**：[https://karpathy.ai/usaciv/](https://karpathy.ai/usaciv/)
- **原版源码包**：[https://karpathy.ai/usaciv/usaciv-source.zip](https://karpathy.ai/usaciv/usaciv-source.zip)
- **原版协议**：MIT License（Copyright (c) 2026 Andrej Karpathy）

### 复用与改编清单
- `web/js/hex.js`：改编自 `usaciv/web/js/hex.js`（尖顶奇偶行六边形网格坐标与哈希函数）。
- `pipeline/geo.py`：改编自 `usaciv/pipeline/core/geo.py` 与 `hexgrid.py`（Albers 等积投影、多边形空间索引与六边形网格，投影参数已切换为中国标准等积参数）。
- 完整上游许可原文见 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) 及随站发布的 [web/USACIV_LICENSE.txt](web/USACIV_LICENSE.txt)。

### 地理数据来源
- 中国省级行政区划与南海诸岛边界：阿里云 DataV GeoAtlas
- 全球地形高程（ETOPO1）：NOAA NCEI（Public Domain）
- 河流与湖泊（1:50m）：Natural Earth（Public Domain）

本项目代码采用 **MIT License** 开源（详见 [LICENSE](LICENSE)）。
