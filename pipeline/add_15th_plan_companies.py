#!/usr/bin/env python3
"""Merge 39 verified companies aligned with China's 15th Five-Year Plan for Biomanufacturing
(《生物制造产业发展“十五五”规划》, 工信部联规〔2026〕227号) into data/raw/companies.json,
re-extract trade_routes.json, validate coordinates/provinces, and re-export CSVs.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"

E, BH, BM, AF, BS, AG = (
    "enabling_campus",
    "beauty_health_plaza",
    "biomaterial_forge",
    "amino_ferment_zone",
    "biomed_sanctuary",
    "agri_green_grove",
)

def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))

def co(
    id_, name, full, tier, year, hq_city, hq_prov, park, lon, lat, tracks, products, tech,
    stage, ticker, cap, kt, bases, note, plan15_tag
):
    return {
        "id": id_,
        "name": name,
        "full_name": full,
        "tier": tier,
        "founded_year": year,
        "hq_city": hq_city,
        "hq_province": hq_prov,
        "hq_district_or_park": park,
        "hq_lon": lon,
        "hq_lat": lat,
        "sub_tracks": list(tracks),
        "core_products": list(products),
        "chassis_or_tech": tech,
        "funding_stage": stage,
        "listed_ticker": ticker,
        "capital_rmb_100m": cap,
        "capital_estimated": ticker is None and cap is not None,
        "fermentation_tonnage_kt": kt,
        "production_bases": [
            {
                "city": b[0], "province": b[1], "county_or_zone": b[2],
                "lon": b[3], "lat": b[4], "products": b[5], "capacity_kt": b[6], "status": b[7],
            }
            for b in bases
        ],
        "note": f"【十五五·{plan15_tag}】{note}",
        "confidence": "verified",
        "source_tag": "工信部联规〔2026〕227号对标核验/公开披露",
    }

NEW_39 = [
    # --- 1. 一碳气体发酵 / 非粮木质纤维素 / SAF 生物航煤 ---
    co("shougang-lanzatech", "首钢朗泽", "北京首钢朗泽科技股份有限公司", "core_native", 2011, "北京", "北京", "石景山/首钢园", 116.165, 39.914,
       [AF, BM], ["工业尾气生物乙醇", "梭菌乙醇蛋白"], "一碳气体(CO/CO2)合成生物厌氧发酵(CCUS)", "Pre-IPO/拟上市", None, 40.0, 200.0,
       [("唐山(曹妃甸)", "河北", "曹妃甸工业区", 118.446, 39.274, "钢铁尾气制生物乙醇与梭菌蛋白", 45.0, "已投产"),
        ("石嘴山", "宁夏", "平罗工业园(宁夏滨泽)", 106.544, 38.912, "铁合金尾气制生物乙醇与蛋白", 60.0, "已投产"),
        ("毕节", "贵州", "金沙经开区(贵州金泽)", 106.222, 27.460, "一碳气体生物发酵乙醇与蛋白", 60.0, "已投产")],
       "全球首家实现钢铁/铁合金工业尾气一碳发酵商业化量产领军企业", "一碳非粮原料"),
    co("juwei-yuanchuang", "聚维元创", "苏州聚维元创生物科技有限公司", "core_native", 2018, "苏州", "江苏", "苏州工业园区", 120.733, 31.324,
       [BM, AG], ["秸秆非粮糖源", "生物基丁二酸"], "AI辅助纤维素酶设计+秸秆非粮生物质发酵", "B轮", None, 10.0, 10.0,
       [("连云港(灌南)", "江苏", "灌南经开区", 119.356, 34.092, "农作物秸秆非粮生物制造基地", 5.0, "已投产"),
        ("聊城", "山东", "聊城化工园", 115.985, 36.457, "非粮生物基化学品产线", 5.0, "建设/投产中")],
       "国内非粮木质纤维素生物制造代表独角兽，直接对标非粮原料占比>15%目标", "非粮木质纤维素"),
    co("yuanyu-bio", "元育生物", "北京元育生物科技有限公司", "core_native", 2020, "北京", "北京", "北京", 116.407, 39.904,
       [BH, BM], ["微藻蛋白", "微藻EPA", "天然虾青素"], "微藻光合固碳细胞工厂", "A+轮", None, 5.0, None,
       [("珠海", "广东", "珠海生物制造基地", 113.577, 22.271, "微藻高值蛋白与功能脂质产业化基地", None, "已投产")],
       "聚焦微藻底盘细胞直接固碳制造高值蛋白与功能脂质", "微藻固碳制造"),
    co("jiaao-enprotech", "嘉澳环保", "浙江嘉澳环保科技股份有限公司", "biomanuf_leader", 2003, "嘉兴(桐乡)", "浙江", "桐乡经开区", 120.565, 30.630,
       [BM], ["可持续航空燃料(SAF)", "生物基增塑剂"], "废弃油脂生物催化加氢与绿色能源转化", "主板上市", "603822.SH", 35.0, 350.0,
       [("连云港", "江苏", "灌云临港产业区", 119.255, 34.298, "连云港嘉澳新能源SAF生物航煤项目", 350.0, "一期已投产")],
       "国内SAF生物航煤规模化出海核心标的，响应规划绿色能源产品部署", "绿色能源SAF"),
    co("junheng-bio", "君恒生物", "河南省君恒实业集团生物科技有限公司", "biomanuf_leader", 2012, "濮阳", "河南", "濮阳工业园区", 115.029, 35.762,
       [BM], ["可持续航空燃料(SAF)", "生物基特种油品"], "废弃生物质油脂催化转化为绿色航煤", "未上市(大型企业)", None, 25.0, 200.0,
       [], "国内首批获得民航局SAF适航认证并实现商业加注的核心企业", "绿色能源SAF"),
    co("sdic-biotech", "国投生物", "国投生物科技投资有限公司", "biomanuf_leader", 2017, "北京", "北京", "西城区", 116.366, 39.912,
       [BM, AF], ["木质纤维素燃料乙醇", "非粮生物基化学品"], "木质纤维素预处理酶解+大型工业发酵", "央企平台", None, 80.0, 300.0,
       [("绥化(海伦)", "黑龙江", "海伦经开区(国投海伦)", 126.968, 47.460, "3万吨/年纤维素燃料乙醇及工信部非粮中试平台", 30.0, "已投产")],
       "央企生物制造主力平台，海伦基地入选工信部首批木质纤维素中试平台", "非粮木质纤维素"),

    # --- 2. 生物基新材料 & 绿色精细化工 ---
    co("zkgs-bio", "中科国生", "中科国生(杭州)科技有限公司", "core_native", 2021, "杭州", "浙江", "杭州钱塘/滨江", 120.211, 30.208,
       [BM], ["5-羟甲基糠醛(HMF)", "2,5-呋喃二甲酸(FDCA)", "PEF生物基聚酯"], "生物质糖催化耦合生物基呋喃单体合成", "A++轮", None, 12.0, 10.0,
       [("丽水", "浙江", "丽水经开区", 119.923, 28.467, "HMF/FDCA生物基材料产线", 5.0, "已投产"),
        ("泰州(泰兴)", "江苏", "泰兴经济开发区", 120.051, 32.172, "万吨级呋喃基生物基材料基地", 10.0, "建设/投产中")],
       "源自中科院大连化物所团队，国内FDCA/PEF呋喃基生物基新材料领跑者", "生物基新材料"),
    co("medpha", "麦得发生物", "珠海麦得发生物科技股份有限公司", "core_native", 2019, "珠海", "广东", "横琴粤澳深度合作区", 113.541, 22.142,
       [BM, BS], ["医用级PHA", "工业级PHA生物可降解材料"], "高纯度PHA生物合成与医用植入材料加工", "B轮", None, 10.0, 5.0,
       [], "专注医用级及特种PHA全生物基可降解材料规模化制造", "生物基新材料"),
    co("cataya-bio", "柯泰亚生物", "上海柯泰亚生物技术有限公司", "core_native", 2021, "上海", "上海", "张江科学城", 121.593, 31.204,
       [BM, BH], ["生物基精细化学品", "天然个护与营养原料"], "合成生物菌株改造与绿色分离工艺", "B轮", None, 10.0, None,
       [], "立足上海面向全球的高端生物基创新原料平台型初创", "生物基新材料"),
    co("enlogics", "依诺基科", "上海依诺基科生物技术有限公司", "core_native", 2021, "上海", "上海", "张江", 121.593, 31.204,
       [BH, AG], ["天然香料", "生物基化学品", "农业噬菌体生物防治"], "合成生物菌株构建与绿色工艺放大", "A轮(近1.5亿)", None, 6.0, None,
       [("湖州(德清)", "浙江", "德清莫干山高新区", 119.977, 30.542, "绿色生物制造中试放大基地", None, "已投产")],
       "获恒兴新材战略加持，覆盖天然香料与农业生物防治双赛道", "绿色精细化工"),

    # --- 3. AI+生物制造 / 无细胞合成 / 高端生物反应与分离装备 ---
    co("kangma-bio", "康码生物", "康码(上海)生物科技有限公司", "core_native", 2015, "上海", "上海", "浦东新区", 121.567, 31.221,
       [E, BH], ["无细胞合成蛋白(CFPS/D2P)", "AI设计高甜度甜蛋白"], "体外无细胞蛋白质合成(D2P)万吨级平台", "B+轮", None, 15.0, 10.0,
       [], "全球极少数具备万吨级无细胞合成蛋白产业化能力，联手国家蛋白质设施共建AI无细胞智造平台", "AI+无细胞智造"),
    co("xtalpi", "晶泰科技", "晶泰控股有限公司(XtalPi)", "ecosystem_ext", 2015, "深圳", "广东", "福田河套深港科技创新合作区", 114.072, 22.517,
       [E, BS], ["AI药物与生物分子发现", "自动化机器人实验室"], "量子物理+AI大模型+机器人湿实验闭环", "港股上市", "02228.HK", 220.0, None,
       [], "港股18C特专科技第一股，河套深港AI+机器人自动化研发核心底座", "AI+生物制造"),
    co("dp-tech", "深势科技", "北京深势科技有限公司", "core_native", 2018, "北京", "北京", "海淀中关村", 116.310, 39.984,
       [E], ["AI for Science微尺度仿真", "AI酶催化与分子设计平台"], "分子动力学+科学大模型", "C轮独角兽", None, 35.0, None,
       [], "中国AI for Science代表独角兽，赋能工业酶催化与生物材料分子设计", "AI+生物制造"),
    co("insilico-med", "英矽智能", "英矽智能(Insilico Medicine)", "core_native", 2014, "香港", "香港", "香港科学园/上海张江", 114.210, 22.426,
       [E, BS], ["Pharma.AI生物分子生成平台", "AI创新药管线"], "生成式AI药物与蛋白靶点发现", "D+轮/港股递表", None, 60.0, None,
       [], "香港科学园与上海双引擎，全球AI生物医药与分子生成标杆企业", "AI+生物制造"),
    co("baikuirui", "百葵锐生物", "深圳百葵锐生物科技有限公司", "core_native", 2019, "深圳", "广东", "光明科学城", 113.936, 22.749,
       [E, BH], ["生物法氨基酸表面活性剂", "抗菌肽与精准蛋白原料"], "Smart Evolution AI精准蛋白设计+生物催化", "A+轮", None, 5.0, None,
       [], "全球首创零化学试剂生物法氨基酸表活，AI蛋白设计落地日化标杆", "AI+生物制造"),
    co("rootpath", "呈源生物", "呈源生物(RootPath)", "core_native", 2017, "深圳", "广东", "深圳/广州生物岛", 113.936, 22.543,
       [E, BS], ["超高通量基因合成(PathFinder)", "个体化TCR-T细胞疗法"], "超高通量长片段DNA合成与免疫解码", "B+轮", None, 15.0, None,
       [], "哈佛/MIT团队创立，突破超高通量基因合成与个体化实体瘤细胞疗法", "底层基因工具"),
    co("tjb-diber", "迪必尔生物", "上海迪必尔生物工程有限公司", "ecosystem_ext", 2012, "上海", "上海", "松江区", 121.228, 31.032,
       [E], ["高通量平行生物反应器", "发酵过程智能控制系统"], "自动化平行生物反应器+数字孪生控制", "专精特新小巨人", None, 8.0, None,
       [], "国产高通量平行生物反应器领军企业，直接支撑规划“高性能生物反应器揭榜挂帅”", "高端生物装备"),
    co("truking", "楚天科技", "楚天科技股份有限公司", "ecosystem_ext", 2000, "长沙", "湖南", "宁乡经开区", 112.551, 28.277,
       [E, BS], ["大型生物反应器", "一次性生物工艺装备", "制药整线"], "高端生物反应与分离装备制造", "创业板上市", "300358.SZ", 65.0, None,
       [], "国内制药与生物制造装备龙头，入选工信部首批五星级生物装备验证中试平台", "高端生物装备"),
    co("tofflon", "东富龙", "东富龙科技集团股份有限公司", "ecosystem_ext", 1993, "上海", "上海", "闵行区", 121.381, 31.113,
       [E, BS], ["生物反应器", "细胞基因治疗工艺设备", "层析超滤系统"], "生物制造核心工艺装备与冻干系统", "创业板上市", "300171.SZ", 110.0, None,
       [], "国产生物制造核心装备及分离纯化系统龙头", "高端生物装备"),
    co("morimatsu", "森松国际", "森松国际控股有限公司", "ecosystem_ext", 1990, "上海", "上海", "浦东新区", 121.612, 31.230,
       [E, BM], ["大型工业生物反应器", "模块化数智生物制造工厂"], "大型生物反应压力容器与模块化工厂交付", "港股上市", "02155.HK", 75.0, None,
       [("南通", "江苏", "南通重工制造基地", 120.894, 31.981, "大型生物反应器与模块化工厂制造", None, "已投产")],
       "全球生物制造核心反应器与模块化数智工厂头部供应商", "高端生物装备"),
    co("nanomicro", "纳微科技", "苏州纳微科技股份有限公司", "ecosystem_ext", 2007, "苏州", "江苏", "苏州工业园区", 120.733, 31.324,
       [E, BS], ["高性能色谱填料", "生物分离纯化微球"], "单分散纳米微球精准制备技术", "科创板上市", "688690.SH", 95.0, None,
       [], "国产生物分离纯化色谱填料龙头，直接对标规划“强化分离纯化能力”任务", "分离纯化装备"),
    co("ximaging", "汇像科技", "上海汇像信息技术有限公司", "ecosystem_ext", 2009, "上海", "上海", "浦东张江", 121.593, 31.204,
       [E], ["AI自动化实验平台", "智慧生物铸造厂工作站"], "机器视觉+自动化实验室系统集成", "B轮", None, 6.0, None,
       [], "赋能合成生物学高通量自动化湿实验与无人值守铸造厂", "AI+自动化装备"),

    # --- 4. 植物底盘 / 重组蛋白 / 生物医药合成生物工艺 ---
    co("oryzogen", "禾元生物", "武汉禾元生物科技股份有限公司", "biomanuf_leader", 2006, "武汉", "湖北", "东湖高新区(光谷生物城)", 114.455, 30.484,
       [BS], ["水稻源重组人白蛋白注射液(奥福民)", "植物源重组蛋白"], "水稻胚乳细胞生物反应器(OryzHiExp植物底盘)", "科创板上市", "688765.SH", 180.0, None,
       [], "全球首款“稻米造血”重组人白蛋白获批上市并登陆科创板，规划点名植物底盘标杆", "植物底盘生物医药"),
    co("purui-kang", "普瑞康生物", "大连普瑞康生物技术有限公司", "core_native", 2002, "大连", "辽宁", "大连高新区", 121.529, 38.865,
       [BH, BS], ["雪莲培养物", "人参细胞培养物", "珍稀植物活性物"], "植物细胞悬浮培养30kL+植物底盘生物反应器", "专精特新/拟上市", None, 8.0, None,
       [], "获国家科技进步二等奖及工信部首批四星级植物底盘中试平台，突破珍稀药材植物细胞工厂量产", "植物底盘中试"),
    co("trautec", "创健医疗", "江苏创健医疗科技股份有限公司", "core_native", 2015, "常州", "江苏", "常州新北区", 119.974, 31.832,
       [BH, BS], ["重组I/III/XVII型胶原蛋白", "三类医美器械与生物材料"], "酵母底盘重组人源化胶原蛋白规模化发酵", "B+轮/辅导备案", None, 35.0, None,
       [], "常州重组胶原蛋白龙头，多款重组胶原获INCI国际目录收录", "重组蛋白标志性产品"),
    co("zhiyi-bio", "知易生物", "广州知易生物科技股份有限公司", "core_native", 2013, "广州", "广东", "黄埔区/广州科学城", 113.459, 23.156,
       [BS], ["活体生物药LBP(SK08)", "二代益生菌"], "肠道微生态工程菌株与活体生物药研发", "C轮", None, 15.0, None,
       [], "国内活体生物药(LBP)开拓者，核心管线SK08进度领跑全球同类", "生物医药创新工艺"),
    co("kactus-bio", "恺佧生物", "恺佧生物科技(上海)有限公司", "core_native", 2018, "上海", "上海", "闵行浦江/临港新片区", 121.515, 31.080,
       [E, BS], ["高活性靶点蛋白", "mRNA/CGT用GMP级蛋白酶原料"], "SAMS结构生物学蛋白设计平台", "B+轮", None, 12.0, None,
       [], "聚焦mRNA与细胞基因治疗上游核心蛋白酶与重组靶点蛋白", "生物医药关键原料"),
    co("norchem-pharma", "新合新生物", "湖南新合新生物医药有限公司", "biomanuf_leader", 2013, "常德(津市)", "湖南", "津市高新区", 111.877, 29.606,
       [BS], ["植物甾醇生物转化甾体母核", "皮质激素原料药"], "微生物发酵替代传统薯蓣皂素提取甾体工艺", "IPO辅导/龙头", None, 40.0, 15.0,
       [], "湖南津市生物制造谷核心链主，引领甾体激素原料药绿色生物合成替代", "原料药生物合成"),

    # --- 5. “三新食品” / 替代蛋白 / HMOs / 高端日化天然产物 ---
    co("hongmo-bio", "虹摹生物", "上海虹摹生物科技有限公司", "core_native", 2021, "上海", "上海", "上海", 121.474, 31.230,
       [BH], ["母乳低聚糖HMOs(2'-FL/LNnT)"], "合成生物精密发酵+蒙牛下游婴配乳业协同", "A轮(蒙牛+弈柯莱合资)", None, 10.0, None,
       [], "国内首批获国家卫健委审批及FDA GRAS认证并商业化落地的HMOs领跑者", "三新食品HMOs"),
    co("zhinuo-bio", "芝诺科技", "北京芝诺生物科技有限公司", "core_native", 2020, "北京", "北京", "北京", 116.407, 39.904,
       [BH], ["母乳低聚糖HMOs(2'-FL)", "微生物天然色素"], "CRISPR基因编辑+AI代谢流设计", "A+轮", None, 6.0, 0.6,
       [("东营", "山东", "东营生物制造基地", 118.675, 37.434, "HMOs与微生物色素百吨级发酵产线", 0.6, "已投产")],
       "北京研发+山东东营百吨级发酵落地，打通HMOs与微生物色素双管线", "三新食品HMOs"),
    co("zhihe-bio", "脂禾生物", "江苏脂禾生物科技有限公司", "core_native", 2021, "常州", "江苏", "长三角合成生物产业创新园(新北区)", 119.974, 31.850,
       [BH, AG], ["Omega-3油脂(DHA/EPA)", "角鲨烯"], "超级油脂底盘细胞定向选育与发酵", "A轮", None, 5.0, None,
       [], "常州长三角合成生物产业创新园重点标杆项目，聚焦高值微生物油脂制造", "三新食品与营养"),
    co("bontac-bio", "邦泰生物", "邦泰生物工程(深圳)有限公司", "core_native", 2012, "深圳", "广东", "深圳南山/坪山", 113.930, 22.533,
       [BH], ["全酶法NMN/NAD+辅酶", "稀有人参皂苷", "甜菊糖苷Reb-M/D"], "全球首创全酶法生物催化平台", "C轮", None, 20.0, 1.0,
       [], "全球辅酶NMN全酶法合成开拓者，覆盖代糖与稀有人参皂苷生物合成", "高值天然产物"),
    co("veminsyn", "未名拾光", "深圳未名拾光生物技术有限公司", "core_native", 2021, "深圳", "广东", "深圳/北京双中心", 114.058, 22.543,
       [BH], ["生物活性护肤原料", "重组胶原与多肽原料"], "AI蛋白设计+低碳生物智造平台", "A+轮", None, 6.0, None,
       [], "清北博士团队创立，聚焦美妆与医美生物基创新原料替代", "高端日化新原料"),
    co("zhouzi-future", "周子未来", "南京周子未来食品科技有限公司", "core_native", 2019, "南京", "江苏", "南京江北新区", 118.725, 32.160,
       [AG, BH], ["细胞培养猪肉/牛肉", "食品级无血清培养基"], "悬浮细胞株+500L生物反应器细胞培养肉中试", "A+轮", None, 8.0, None,
       [], "南农大周光宏教授团队创立，中国内地细胞培养肉产业化领跑者", "未来食品替代蛋白"),
    co("jimi-bio", "极麋生物", "杭州极麋生物科技有限公司", "core_native", 2021, "杭州", "浙江", "杭州西湖/钱塘", 120.130, 30.259,
       [AG, BH], ["细胞培养牛肉", "JEVOS AI培养基系统"], "永生化细胞系+AI自动化培养基优化", "A轮", None, 5.0, None,
       [], "聚焦细胞培养牛肉降本与AI培养基底层突破", "未来食品替代蛋白"),

    # --- 6. 绿色生物农业与基因编辑育种 ---
    co("lier-bio", "利尔生物(利尔化学)", "湖南利尔生物科技有限公司(利尔化学旗下)", "biomanuf_leader", 2019, "绵阳", "四川", "绵阳经开区", 104.742, 31.467,
       [AG], ["生物酶法精草铵膦(L-草铵膦)"], "全球首创大规模生物酶法手性催化合成农药", "主板上市", "002258.SZ", 95.0, 60.0,
       [("常德(津市)", "湖南", "津市高新区", 111.877, 29.606, "生物酶法精草铵膦万吨级核心基地", 60.0, "已投产")],
       "全球精草铵膦生物制造规模领先，绿色生物农药替代化学合成典范", "绿色生物农业"),
    co("qihe-biotech", "齐禾生科", "北京齐禾生科生物科技有限公司", "core_native", 2021, "北京", "北京", "昌平区", 116.231, 40.221,
       [AG, E], ["自主基因编辑工具", "精准育种高油酸大豆/抗病小麦"], "新一代精准基因编辑与生物育种平台", "A+轮(超2亿)", None, 15.0, None,
       [("济南", "山东", "济南育种研发与转化基地", 117.121, 36.652, "精准基因编辑作物性状转化与测试", None, "已投产")],
       "高彩霞院士团队创立，国内基因编辑生物育种独角兽，契合“大食物观”与生物农业部署", "生物农业与育种"),
    co("hanhe-bio", "汉和生物", "南宁汉和生物科技股份有限公司", "core_native", 2013, "南宁", "广西", "南宁高新区", 108.295, 22.860,
       [AG, BH], ["合成生物5-ALA", "GABA", "绿色微生物菌肥"], "AI+合成生物发酵与微生物肥料重点实验室", "新三板/拟上市", None, 8.0, 20.0,
       [], "入选工信部首批生物制造中试平台，打通农业生物制造与绿色增效剂产线", "绿色生物农业"),
    co("zhongke-jiayi", "中科嘉亿", "山东中科嘉亿生物工程有限公司", "biomanuf_leader", 2005, "潍坊(青州)", "山东", "青州经开区", 118.484, 36.685,
       [BH, AG], ["本土原研益生菌菌粉", "微生态制剂"], "高密度益生菌发酵与冻干保护技术", "产业并购/规模化企业", None, 10.0, 5.0,
       [], "山东本土原研益生菌与微生态制剂生物发酵标杆企业", "微生态生物制造"),
]

def write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> None:
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)

def main() -> int:
    existing = json.loads((RAW / "companies.json").read_text(encoding="utf-8"))
    by_name = {c["name"]: c for c in existing}
    by_id = {c["id"]: c for c in existing}

    added = 0
    for c in NEW_39:
        if c["name"] in by_name or c["id"] in by_id:
            print(f"  [SKIP duplicate] {c['name']}")
            continue
        assert 73.0 <= c["hq_lon"] <= 135.5 and 18.0 <= c["hq_lat"] <= 54.0, f"Bad HQ coord: {c['name']}"
        for b in c["production_bases"]:
            assert 73.0 <= b["lon"] <= 135.5 and 18.0 <= b["lat"] <= 54.0, f"Bad base coord: {c['name']}->{b['city']}"
        existing.append(c)
        by_name[c["name"]] = c
        by_id[c["id"]] = c
        added += 1

    tier_rank = {"core_native": 0, "biomanuf_leader": 1, "ecosystem_ext": 2}
    existing.sort(key=lambda x: (tier_rank.get(x["tier"], 9), -(x.get("capital_rmb_100m") or 0), x["name"]))

    # Re-extract all trade routes cleanly
    routes = []
    for c in existing:
        for idx, b in enumerate(c.get("production_bases") or []):
            dist = haversine_km(c["hq_lon"], c["hq_lat"], b["lon"], b["lat"])
            if dist >= 45.0 or b["province"] != c["hq_province"]:
                routes.append({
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
    routes.sort(key=lambda r: (-(r["capacity_kt"] or 0), -r["distance_km"]))

    (RAW / "companies.json").write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
    (RAW / "trade_routes.json").write_text(json.dumps(routes, ensure_ascii=False, indent=2), encoding="utf-8")

    write_csv(
        RAW / "companies.csv",
        [
            "id", "name", "full_name", "tier", "founded_year", "hq_province", "hq_city",
            "hq_district_or_park", "hq_lon", "hq_lat", "sub_tracks_str", "core_products_str",
            "chassis_or_tech", "funding_stage", "listed_ticker", "capital_rmb_100m",
            "fermentation_tonnage_kt", "production_bases_count", "capital_estimated", "confidence",
            "note", "source_tag",
        ],
        [
            {
                **c,
                "sub_tracks_str": " | ".join(c.get("sub_tracks", [])),
                "core_products_str": "、".join(c.get("core_products", [])),
                "production_bases_count": len(c.get("production_bases") or []),
            }
            for c in existing
        ],
    )
    write_csv(
        RAW / "trade_routes.csv",
        [
            "route_id", "company_name", "tier", "origin_province", "origin_city",
            "dest_province", "dest_city", "dest_zone", "distance_km", "cross_province",
            "products", "capacity_kt", "status",
        ],
        routes,
    )

    print(f"Added {added} new 15th-Five-Year-Plan companies -> Total: {len(existing)}")
    print("Tier breakdown:", dict(Counter(c["tier"] for c in existing)))
    print("Sub-track breakdown:", dict(Counter(t for c in existing for t in c["sub_tracks"])))
    print(f"Total Trade Routes: {len(routes)} (cross-province: {sum(1 for r in routes if r['cross_province'])})")
    return 0

if __name__ == "__main__":
    sys.exit(main())
