// Dual-mode vocabulary: 🎮 strategy-game terms ↔ 📊 real industry terms.
export const SCOPES = [
  { id: "core_native", civ: "原生部落", industry: "纯正原生" },
  { id: "full_chain", civ: "王国疆域", industry: "全产业链" },
  { id: "broad_bioeconomy", civ: "帝国版图", industry: "广义生物经济" },
];

export const YIELDS = [
  { key: "science", emoji: "🧪", color: "#6fb6e8", colorLight: "#1d4ed8", civ: "科技", industry: "科研", unit: "分",
    desc: "科研奇观分值/10 之和 + 总部企业数（AI/基因使能类企业计 3）。" },
  { key: "gold", emoji: "💰", color: "#e8c55a", colorLight: "#b45309", civ: "金币", industry: "资本", unit: "亿元",
    desc: "总部企业市值（上市）或按融资轮次估算的资本规模（未上市）之和；未知不计。" },
  { key: "production", emoji: "⚙️", color: "#e08a4a", colorLight: "#c2410c", civ: "生产力", industry: "产能", unit: "千吨/年",
    desc: "位于此地的生产基地披露产能之和；无基地明细的企业产能记在总部。" },
  { key: "food", emoji: "🌽", color: "#9bc85a", colorLight: "#3f6212", civ: "粮草", industry: "原料", unit: "指数",
    desc: "所在省份糖源原料禀赋指数（0–100）。" },
  { key: "culture", emoji: "🏛️", color: "#c58ae0", colorLight: "#6d28d9", civ: "声望", industry: "集群", unit: "分",
    desc: "园区/中试平台×2 + 总部企业数 + 科研奇观数。" },
];

export const TRACKS = {
  enabling_campus: { color: "#4a7bd0", icon: "🧬", civ: "学院区", industry: "AI与基因使能", badge: { civ: "学者之城", industry: "使能科技城" } },
  beauty_health_plaza: { color: "#d96aa7", icon: "💎", civ: "珍品商业区", industry: "医美与营养", badge: { civ: "珍宝之城", industry: "医美营养城" } },
  biomaterial_forge: { color: "#5fb36b", icon: "🧱", civ: "新材料工坊", industry: "生物基材料", badge: { civ: "工匠之城", industry: "新材料城" } },
  amino_ferment_zone: { color: "#e0a43a", icon: "🏭", civ: "巨型工业区", industry: "大宗发酵", badge: { civ: "熔炉之城", industry: "发酵重镇" } },
  biomed_sanctuary: { color: "#c8504b", icon: "💊", civ: "生命圣地", industry: "合成生物医药", badge: { civ: "圣医之城", industry: "生物医药城" } },
  agri_green_grove: { color: "#8fbf4a", icon: "🌾", civ: "生态农牧区", industry: "绿色农牧", badge: { civ: "丰饶之城", industry: "绿色农牧城" } },
};

export const TIERS = {
  core_native: { civ: "原生部落", industry: "纯正原生", color: "#4fd1c5", colorLight: "#0f766e" },
  biomanuf_leader: { civ: "工业王国", industry: "生物制造龙头", color: "#e8c55a", colorLight: "#b45309" },
  ecosystem_ext: { civ: "盟邦", industry: "广义生态", color: "#b0a8d8", colorLight: "#5b21b6" },
};

export const SITES = {
  wonder: { civ: "世界奇观", industry: "国家战略科研平台" },
  fort: { civ: "工程要塞", industry: "生物制造中试平台" },
  park: { civ: "城邦营地", industry: "合成生物产业园" },
  route: { civ: "研产商路", industry: "跨省研产连线" },
};

export const WONDER_KIND = {
  mega_facility: { civ: "大奇观", industry: "重大科技基础设施" },
  national_center: { civ: "国家奇观", industry: "国家级创新中心" },
  state_key_lab: { civ: "学术奇观", industry: "全国重点实验室" },
  university_hub: { civ: "学府", industry: "高校合成生物中心" },
};

export const PARK_TYPE = {
  miit_pilot: { civ: "工程要塞", industry: "中试平台" },
  synbio_park: { civ: "城邦营地", industry: "合成生物园" },
  ferment_heartland_park: { civ: "粮仓营地", industry: "发酵原料基地园" },
};

export const t = (obj, mode) => (obj ? obj[mode] ?? obj.industry ?? obj.civ : "");
export const tc = (obj, mode) => (obj ? ((mode === "industry" && obj.colorLight) ? obj.colorLight : obj.color) : "");
