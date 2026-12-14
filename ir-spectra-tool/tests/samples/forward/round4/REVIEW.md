# IRANA 第 4 轮盲测评审报告（Round 4 Review）

本文件是基于事实层（`FORWARD_REPORT.md`、冻结规则 `f3af8ec` 源码与 116 谱池扫描 `tests/samples/forward/pool-scan.json`）的独立评审判断。凡未直接实测、属于外推或预估的内容，均显式标注 **`[推测]`**。

---

## 1. 按价值排序的改进建议清单

### 建议 1（高价值）：消除 `carbonyl` 1780–1800 cm⁻¹ 频率盲区，并禁止 `ester` 在存在更高强羰基时单独抢占确认

- **影响面**：直接影响 round4 中唯一过度断言 `fb_benzoic_anhydride`（`anhydride=band` + `EXTRA: ester`），并影响 116 谱池中 3 例 `EXTRA` 中的 **2 例**（`fb_benzoic_anhydride -> ester` 与 `fb_4_chlorobenzoyl_chloride -> ester`）以及全部 4 例酸酐中的 **2 例**（`fb_benzoic_anhydride`、`fb_naphthalic_anhydride`）；横跨 `anhydride`、`ester`、`acid_halide` **3 个类别**。
- **可核查依据**：
  1. `data/group_frequencies.json` `carbonyl` 组（第 1374–1458 行）：`esters, conjugated to oxygen` 止于 `1780`，`acid halides` 始于 `1800`，而 `kb.lookup` 对区间只用各自 `tolerance`（默认 `0`），导致 `1780–1800 cm^-1` 完全不被识别为 `carbonyl`。实测 `fb_benzoic_anhydride` 的强高频羰基 `1797.15 (rel=0.8720)`、`fb_naphthalic_anhydride` 的 `1797.8 (rel=0.832)` 均被排除在 `carbonyl` 之外，前者甚至顶候选成了 `oop_overtone`。
  2. `carbonyl_type[1]`（第 4488–4510 行，`Ester candidate`）与 `carbonyl_type[12]`（第 4748–4776 行）没有任何针对 `1765–1870 cm^-1` 更强/共存第二羰基的排除条件，导致苯甲酸酐（`1732.11 / 0.6937` + `1213.71` + `1011.50`）与 4-氯苯甲酰氯（`1736.11` 费米分裂下支 + `1203.7` + `1093.5`）双双高置信错判为 `ester = found`。
  3. R4 新增的共轭开链酸酐规则 `carbonyl_type[9]`（第 4677–4692 行）把窗口写死为 `1770–1780 / 1715–1725 / 1035–1060`（10 cm⁻¹ 极窄窗），不仅漏掉芳香共轭酸酐（苯甲酸酐实测 `1797.15 / 1732.11`），还漏掉六元环共轭酸酐（萘二甲酸酐实测 `1797.8 / 1765.0`）。
- **建议怎么改**：
  1. 在 `carbonyl` 组补齐 `1780–1800` 覆窗（如将芳香/共轭酸酐高带 `1770–1810` 与六元环酸酐 `1780–1820` 纳入 `carbonyl` 区间）。
  2. 为 `carbonyl_type[1]` 与 `carbonyl_type[12]` 增加**双羰基排斥条件**（或对 `1765–1870` 区间存在 `rel >= 0.35` 且与主峰间距 `>= 25 cm^-1` 的强第二羰基时降级/抑制，不发高置信 `Ester candidate`）。
  3. 放宽共轭/芳香开链酸酐与六元环酸酐配对窗至覆盖 `1770–1815`（高带）+ `1715–1770`（低带）+ `1000–1300`（酸酐 `C–O`），并用间距约束（如两羰基分离 `35–85 cm^-1`）与单峰/双峰强度比控制假阳性。
- **风险与防修过头对照**：
  - 风险 1：把酮、碳酸酯或普通芳酯的肩峰/倍频误当成第二羰基，打掉真实酯确认。
  - 对照（必须存活）：`fb_ethyl_acetate_gas`、`fb_ethyl_phenyl_acetate`、`fb_methyl_isobutyrate`（round1/2 真实酯，不得退化）；`fb_acetophenone_gas`（单酮无第二高羰基）；同时 `fb_hexanoyl_chloride`、`fb_octanoyl_chloride`、`fb_4_chlorobenzoyl_chloride` 不得反被判成酸酐或酯（注意对芳酰氯费米共振双峰，不能只靠双峰距离，还须要求强 `anhydride_co` 且双峰总特征匹配文献规则；`[推测]` 对 4-氯苯甲酰氯的芳酰氯费米共振支峰仍需单独核查其 1775/1736 相对强度与 1000–1250 芳环峰形）。
- **值不值得**：**高**。这是当前仅存的 3 例池内过度断言中 2 例的共同根因，属于明确的数据与逻辑缺陷。

---

### 建议 2（高价值）：给 `oop_overtone` 补上物理必需的"过噪声 + 强度从属"约束

- **影响面**：直接修复 round4 的 `fb_hexanoyl_chloride`（高置信误判 `1810 cm^-1` 为乙烯基 `=CH2` 倍频，且错误封杀 `Possible acid halide`）与 116 谱池中的 `fb_butyric_anhydride`（`1822 / 0.494` 被 `922 / 0.202` 误杀导致 `anhydride` 失败）；横跨 `acid_halide`、`anhydride`、`ketone`、`ester` 全部高波数羰基类。
- **可核查依据**：
  1. `data/group_frequencies.json` `oop_overtone`（第 3279–3314 行）：`1820 ± 45` 要求 `898–922` 有 `rel >= 0.15`，`1780 ± 45` 要求 `878–902` 有 `rel >= 0.15`。
  2. `irana/interpret.py` 第 802–808 行调用 `kb.lookup(..., category="overtone", relatives=relatives)` 时，**完全没有检查** `910/890` 基频峰是否 `above_noise`，也**没有检查倍频与基频的物理强度关系**。
  3. 实测 `fb_hexanoyl_chloride`：`1810.00` 的 `rel = 1.0000`、`prom = 0.01884`、`nm = 256`，而配对的 `922.00` 是 `962` 宽峰肩部，`rel = 0.1991`、`prom = 0.00051`、**`above_noise = False`**。`1810` 比 `922` 高 5 倍（显著度高 37 倍），物理上绝不可能是 `922` 的倍频（Mayo Ch. 3 III.B.5 中乙烯基 `=CH2` wag 是最强基频之一，其倍频虽可见但显著弱于基频）。`fb_butyric_anhydride` 同理：`1822.0 (rel=0.494)` 被 `922.0 (rel=0.202)` 误杀。
- **建议怎么改**：
  1. `oop_overtone` 成立必须同时满足：(a) 基频伙伴峰 `above_noise == True`；(b) `rel(overtone) < rel(fundamental)`（甚至按红外倍频通常弱于基频的物理事实要求 `rel(overtone) <= 0.6 * rel(fundamental)`，`[推测]` 需在已知真实乙烯基烯烃如 1-己烯、1-庚烯、苯乙烯上实测该比值上限后再定具体系数，切勿拍脑袋写死）。
  2. 同时检查该谱是否已经呈现强 `carbonyl` / `anhydride` / `acid_halide` 上下文：当 `1810–1855` 为全谱最强峰 (`rel >= 0.5`) 且缺乏对应的强乙烯基/偏二乙烯基 C=C 或 `sp2 C–H`（>3000 cm⁻¹）时，禁止发 `high` 置信度 `overtone check`。
- **风险与防修过头对照**：
  - 风险：放过真实乙烯基末端双键的 `~1820 cm^-1` 倍频，导致真实 1-烯烃被误判出弱高羰基/酸酐。
  - 对照（必须存活）：池中真实末端乙烯基/偏二乙烯基烯烃（`fb_1_hexene`, `fb_1_heptene`, `fb_acrylonitrile_gas`, `fb_methacrylonitrile`）上的倍频识别，以及含强 `910/890` 基频的谱不得在 `1780–1820` 产生虚假酮/酸酐/酰卤。
- **值不值得**：**高**。2 行逻辑修正即可同时消灭 `high` 级错误结论与两条正样本的漏杀，且物理依据完全过硬。

---

### 建议 3（中高价值）：重整 `nitrile` 规则设计——修正"必须双腈才能确认"的伪标准，并解除长链脂肪腈对 `rel >= 0.03` 的硬卡死

- **影响面**：round4 的 `fb_nonanenitrile`（`band`）以及 116 谱池中全部 **14 条 `nitrile` 样本（当前 0/14 = 0% 确认率）**。
- **可核查依据**：
  1. `data/group_frequencies.json` `nitrile_type`（第 5451–5477 行）：全库唯一 `confidence: "medium"` 的规则是 `nitrile_type[1]["corroborated"]`，要求同时出现 `2246–2260` (`rel>=0.58`) 与 `2210–2240` (`rel>=0.49`) 两个分立 C≡N 峰（混合二腈）。任何单腈（饱和脂肪腈、芳香腈、共轭烯腈）**在结构上永无可能满足该规则**，因而池中 14/14 全部无法 `found`。
  2. `nitrile_type[0]`（单峰候选，`low` 置信）要求 `min_relative: 0.03`（取自乙腈气相 `0.0302`），但长链腈如 `fb_nonanenitrile` 含 17 个脂肪氢，C–H 伸缩 (`1.482`) 压低 `2254.00 cm^-1` 相对高度至 `0.0159`（尽管该峰 `above_noise=True`、`nm=16.0`、FWHM `21.1 cm^-1` 尖锐且 1900–2300 背景完全干净）。于是连 `possible` 都拿不到，只输出 `band`。
- **建议怎么改**（二选一明确立场，不可继续"名义可确认、实际 0/14"）：
  - **路径 A（推荐，最诚实）**：承认单腈在纯 IR 中只有 1 个孤立伸缩模态（且共轭腈、卤代芳腈的 C≡N 强度常为弱到中，且易与非典型芳族/炔烃近区混淆），将单腈在无 Raman 时的**最高可达成状态明确设为 `possible`（或在 `expected_classes.nitrile` 说明"单腈需 Raman 佐证，纯 IR 对单腈仅能给高可信候选/疑似"）**；同时对 `nitrile_type[0]`，在 `2210–2265 cm^-1` 覆盖共轭与非共轭腈（当前仅 `2240–2260` 漏掉所有芳香腈与共轭腈！），当峰满足 `above_noise == True`、`FWHM < 25 cm^-1` 且 `1900–2300 cm^-1` 无竞争峰时，用 `above_noise` 替代或下调对 `min_relative: 0.03` 的依赖（但保留干净区段/尖峰形状门槛）。
  - **路径 B**：若仍希望单腈在纯 IR 达到 `found`，则只能对强且孤立尖锐 `2210–2265`（如 `rel >= 0.25` 且 `FWHM < 22` 且无 2100–2150/2270–2300/1900–2000 干扰，并排除叠氮/碳二亚胺）允许单峰升 `medium`——但该路径有在含微量 CO₂/异氰酸酯杂峰上误报的风险，需先测池内全部 14 条腈与非腈对照的分布再定。
- **风险与防修过头对照**：
  - 风险：在含 CO₂（~2349）、金属羰基、C≡C（~2120–2250）或未知杂质弱峰的谱里把噪点或炔烃判成腈（例如 `fb_hexanoyl_chloride` 的 `2122`、`fb_bromobenzene` 的 `2321`）。
  - 对照（必须存活）：`fb_1_hexyne`、`fb_1_octyne`、`fb_1_pentyne`、`fb_2_butyne`（2225 cm⁻¹ 内炔弱吸收不可被当成腈！）、`fb_hexanoyl_chloride`（`2122` 不可触发腈）、`fb_bromobenzene`（`2321` 在 2265 之外不可触发）。
- **值不值得**：**中高**。哪怕只做路径 A（放开 `2210–2265` 干净尖峰用 `above_noise` 给 `possible` + 修正说明），也能把 `nonanenitrile` 和池内众多 `tolunitrile`/`valeronitrile` 从毫无提示的 `band` 提升到诚实的 `possible`。

---

### 建议 4（中价值）：为小环/张力环顺式烯烃补充 `C=C` 伸缩下移区间，并解决 `694 cm^-1` 与 `arom_pucker` 竞争问题

- **影响面**：round4 的 `fb_cyclopentene`（`alkene=band`），以及四元/五元张力环烯烃（如降冰片烯、环戊烯衍生物）。
- **可核查依据**：
  1. `fb_cyclopentene` 实测：`3066.00` (`rel=0.2976`, `nm=128`)、`1618.00` (`rel=0.0455`, `nm=16`, `above_noise=True`)、`694.00` (`rel=0.3662`, `nm=128`, `above_noise=True`)。
  2. `data/group_frequencies.json` `cc_stretch`（第 244–267 行）与 `irana/interpret.py` 第 108、1166 行将 C=C 伸缩窗硬编码为 `1630–1680`（`tol=6` 下限 `1624`），漏掉了张力环（环戊烯 `1614–1618 cm^-1`）与部分高度共轭烯烃的下移 `C=C`。
  3. 即便窗口放到 `1610–1680`，`694.00` 在 `assign_bands` 中被 `arom_pucker` 抢占，`898.00 (0.0885)` 又落入 `=CH2` 乙烯基/偏二乙烯基 wag 窗，会触发 `ambiguous=True` 而降为 `low`（无法 `found`）。
- **建议怎么改**：
  - 仅在同时具备**过噪声的 `sp2 C-H` (`3010–3110`)** 且**无 `NH2 scissoring` / 芳环 `v8a/v19a` 骨架配对**时，将 `1605–1629 cm^-1` 的过噪声带纳入共轭/张力 `C=C` 候选；并在 `alkene_substitution` 中结合 `694` 强顺式 wag 与缺乏 `1480–1600` 芳环骨架的特征允许顺式/环烯烃确认。
- **风险与防修过头对照**：
  - **高风险点**（必须警惕！）：`1600–1625 cm^-1` 正是芳环 $\nu_{8a/8b}$（1600/1580）与伯胺 $\text{NH}_2$ 剪式振动（1610–1630）的核心区！`fb_bromobenzene`、`fb_benzoic_anhydride` 都在 1584–1600 有强峰且在 3076 有 `sp2 C–H`；`fb_14_dichlorobenzene`（池中已有过断言 `alkene`！）正是由 `1635` + `821` 误触发烯烃。
  - 对照（必须存活）：`fb_bromobenzene`、`fb_benzoic_anhydride`、`fb_14_dichlorobenzene`、`fb_cyclohexylamine`、`fb_decamethylcyclopentasiloxane` 绝对不能因此产生 `alkene = found`。
- **值不值得**：**中**。物理上清晰可改，但因 `1610–1625` 邻近芳环/胺重叠雷区，改动时必须以"无芳环骨架与无胺 N–H"作强硬互斥，验收成本高。

---

### 建议 5（中价值）：修复 `1,4-dichlorobenzene -> alkene`（芳环骨架已确认时的芳环过频/C–H 摇摆排斥）

- **影响面**：消除 116 谱池中最后 1 例与建议 1 无关的过度断言（`fb_14_dichlorobenzene -> alkene`）。
- **可核查依据**：
  - `fb_14_dichlorobenzene` 已同时命中 `1635.16 cm^-1`（芳环组合带/倍频区）+ `821.91 cm^-1`（对二取代苯 2-相邻-H 面外弯曲，`800–840`）→ 被 `alkene_substitution` 误判为 `trisubstituted alkene (820 +/- 20)`，最终 `alkene = found`。
- **建议怎么改**：
  - 当谱图**已确认 `aromatic`（特别是已匹配 `aromatic substitution` 的 2-相邻-H / 1,4-二取代且存在典型芳环 `1480–1600` 骨架或 `1700–2000` 和频图形）**，且 `1630–1680` 带较弱时，不应仅凭与芳环 C–H wag 重合的 `800–840` 带单独给出 `trisubstituted alkene` 的 `medium` 确认（至少须在 `alkene_substitution` 中要求 `cc_stretch` 处于 `1665–1680` 三取代窗口或有额外烯烃证据）。
- **风险与防修过头对照**：
  - 风险：把真实苯乙烯/共轭芳基烯烃（如 `styrene`、肉桂酸衍生物、同时含芳环与双键的分子）误杀掉。
  - 对照（必须存活）：`styrene`（应同时有 `1630` 强 `C=C` 及乙烯基 `910/990`，不在 `820`）、`fb_acrylonitrile_gas`、`fb_1_methylcyclohexene`、`fb_cyclopentene`。
- **值不值得**：**中**。可把 116 谱池 `EXTRA` 从 3 例清零到 0（配合建议 1）。

---

### 建议 6（低价值 / 收尾整理）：修正 `check_round.py` 的 `found or plausible` 统计口径与 D5 `C-F` 冗余告警

- `tests/check_round.py` 第 85、94 行将 `RANK <= 1` 计为 `weak`，导致 `band` (`RANK=2`) 被计入 `found or plausible`（本轮打印 `found or plausible: 6` 而 `run_forward_test.py` 正确打印 `3/8`）。改 1 行即可避免报告口径混乱（价值虽低但零风险）。
- `fb_decamethylcyclopentasiloxane` 在已确认 `dimethylsiloxane unit` 后，仍发 `high` 级别的 `Several strong fingerprint bands are consistent with C-F absorption`（`1076.85, 1260.17` 已被 `Si–O–Si` 与 `Si–Me` 解释），可降级或补充已知硅氧烷重叠说明（低优先级，不可盲目删 `C-F` 提示以免漏真氟化物）。

---

## 2. 明确说出**哪些不该改**

这部分比新增规则更重要。以下几类情况**绝不能**为了提高 round4 分数而去修改：

1. **`fb_bromobenzene` 的 `alkyl_halide = indeterminate`（物理限制，不该改）**
   - 溴苯的 C–Br 伸缩在 ~675–687 cm⁻¹，与单取代苯环折曲（687 cm⁻¹）完全重合，且 C–Cl/C–Br/C–I 在指纹区广泛重叠，Mayo Ch. 9 Halogen I 明确指出 IR 单独不能确立 Cl/Br/I。保持 `indeterminate` 完全正确。
2. **`fb_hexanoyl_chloride` 的 `acid_halide` 不能升到 `found`（物理限制，不该改）**
   - 脂肪酰氯（如己酰氯、辛酰氯）仅有高频 `C=O`（~1810 cm⁻¹）和极不专一的指纹区 C–Cl 峰，无可靠的第二独立基团特征来区分 Cl / Br / I 或某些张力酯/碳酸酯/内酯。应通过修复建议 2（`oop_overtone` 不误杀 `1810`）让它诚实给出 `possible`（候选 `Possible acid halide` + 需要独立卤素证据），但**绝不该**给 `acid_halide` 造一条单峰 `found` 规则。
3. **不要因为 `fb_nonanenitrile`（`0.0159`）而把 `alkene` / `aromatic` / `nitrile` 的全局强度门槛降回 `0.01`（会引入大量过度断言）**
   - 气相/低浓度谱在 `0.01–0.02` 区间充斥着转动线、水汽与基线残留。把弱带门槛全局放宽，会立刻复活 round1/round3 中的假烯烃和假芳环。正确的修法是“按规则语境用 `above_noise` + 峰宽 + 背景干净度”，而不是降低全局数值。
4. **不要为了确认 round2 的 `fb_1_methylcyclohexene` 或无峰环烷烃而降低 `1630–1680` 的 `C=C` 要求或允许纯 `wag` 确认烯烃（物理限制 + 高误报风险）**
   - 四取代或高度对称三取代烯烃的 `C=C` 在 IR 中偶极矩变化极微弱甚至不可分辨（`fb_1_methylcyclohexene` 在 1630–1680 根本未检出峰）。允许无 `C=C` 的单 wag 确认烯烃，会使几乎所有对二取代苯、硅氧烷（807 摇摆）、长链烷烃全部误报烯烃。
5. **不要把 `carbonyl_type[9]`（共轭酸酐）写成"只要单羰基 + 1050 C–O"就能确认（R3 已证伪，会立刻回潮误判）**
   - 酸酐必须在 `1715–1870` 区间看到**两个分立羰基**。哪怕苯甲酸酐本轮漏判，也只能通过补齐 `carbonyl` 1780–1800 覆窗和放宽双羰基配对窗来修，绝不能退回单羰基旁路。
6. **不要修改 `check_expected` 的严格语义或把 `possible` 算成通过**
   - 对单峰怀疑（`possible`）、仅带位重合（`band`）保持清晰分级，是防止专家把弱证据当成铁证的最后防线。

---

## 3. 对第 4 轮规格（`tests/IMPROVE-R4-SPEC.md`）的异议

对照 round4 实测与 116 谱池实测，第 4 轮规格存在 **4 处明显错误前提或漏判设计**：

1. **D2 的前提错了：它以为"文字与要求不一致的 4 条规则里，酸酐加上第二个羰基就够了"，没看到 `carbonyl` 基组本身在 1780–1800 cm⁻¹ 有盲区，且 `ester` 规则会吞掉双羰基酸酐的低频峰**
   - 规格 D2 只盯着 `Possible anhydride` 缺第二个羰基，并提醒"第二羰基可能低于 1740"，却没有检查底层 `carbonyl` 窗在 `1780–1800` 的断档，也没意识到 `carbonyl_type[1]`（`ester`）会在 `1732–1755` 抢走共轭酸酐（`fb_benzoic_anhydride`）和芳酰氯（`fb_4_chlorobenzoyl_chloride`）的低频带。结果实现方按狭义文献加了一个 `1770–1780 / 1715–1725 / 1035–1060` 规则，不仅没覆盖住常见的**苯甲酸酐（`1797 / 1732`）和萘二甲酸酐（`1798 / 1765`）**，还留下了 `ester = found` 的过度断言。
2. **D3 对 `nitrile` 的判断自相矛盾，规格未指出核心缺陷**
   - D3 问的是“每一类到底是覆盖不足还是规则缺失”。`ROUND4-FIX-NOTES.md` 把 `nitrile` 归结为“已有套路，此谱缺少第二个独立见证、不能让单腈必须给出两个 C≡N”，但实际上知识库里唯一能 `found` 的 `nitrile_type[1]["corroborated"]` **恰恰要求单条谱里同时出现无共轭和共轭两个 C≡N（即混合二腈）**！结果就是 116 谱池里 14 条腈 **0/14 确认**。如果单腈本就不能由 IR 单独确立，就该像 `acid_halide` 一样显式标注“单腈需 Raman 佐证、IR 最高到 `possible`”，而不是留一个永远只有混合二腈才能触发的 `found` 路径让用户误以为工具支持常规腈类确认。
3. **D3 认为 round3 测试的 `sulfur` 只是“芳基亚砜证据不足、原 SO₂ 仍可确认”，但池扫描实测 `sulfur` 是 0/4 (0%)**
   - 规格和修复说明均只针对 `fb_diphenyl_sulfoxide` 一条谱把芳基亚砜标为 `indeterminate`，并断言“原亚砜、SO₂、磺酰胺完整签名仍可确认”。实测 116 谱池里的 4 条含硫化合物（`fb_dibutyl_sulfone`, `fb_dimethyl_sulfate`, `fb_diphenyl_sulfone`, `fb_diphenyl_sulfoxide`）全部 `0/4 confirmed`——其中 `fb_dibutyl_sulfone` 拥有极强的真实 SO₂ 双带（`1133.0 / 1.0`, `1323.0 / 0.739`），却因为 `sulfonyl_pair` 硬编码 `tolerance: 0`（`1133 < 1135` 差 2 cm⁻¹）+ `split_primary: true` 而失败并误出 `Ether candidate`。这说明“一谱一规则”的假设掩盖了真实覆盖缺口。
4. **“不改任何既有 `min_relative`”的硬性纪律在 `nitrile`（`0.03`）和 `oop_overtone`（缺少过噪声/强度从属）上束缚过死**
   - 第 3 轮已证明强度对很多类不是稳定判据；在 `fb_nonanenitrile` 上，`0.03` 卡死了长链化合物中固有占比较低的 C≡N（`0.0159`, `16×` 噪声），而 `oop_overtone` 的 `0.15` 允许未过噪声肩峰（`922 / 0.199`）反杀全谱最强峰（`1810 / 1.0`）。保留“工程刻度”不应等同于禁止修正显然物理不合理的单边比例门槛。

---

## 4. 对工具整体能力的判断

### 4.1 在从未见过的样品上，当前处于什么水平？

- **实测泛化水平**：
  - round4（6 类分散盲测）：**`3/8 = 37.5%` 确认（`found`）**，1 例过度断言。
  - 116 谱池全扫描（`pool-scan.json`，19 类、164 个预期类-谱判定）：**`74/164 = 45.1%` 确认（`found`）**，3 例过度断言（1.8% 类-谱误报率，或 3/116 = 2.6% 谱误报率）。
- **分层次能力画像**（均基于 116 谱池实测数据）：
  - **高可靠强项**：`aromatic` (`29/35 = 82.9%`)、`nitro` (`7/9 = 77.8%`)、`silicon` (`5/7 = 71.4%`)、`alcohol` (`11/16 = 68.8%`)、`ester` (`5/8 = 62.5%`)、`alkyne` (`5/9 = 55.6%`)、`alkene` (`6/11 = 54.5%`)。
  - **中等或仅特定子型**：`amide` (`1/2`)、`anhydride` (`1/4 = 25%`)、`ether` (`1/4 = 25%`)、`ketone` (`1/5 = 20%`, 仅气相脂肪酮规则能达 `medium`)、`carboxylic_acid` (`1/5 = 20%`)、`amine` (`1/10 = 10%`)。
  - **当前实质不可确认**：`nitrile` (`0/14`)、`sulfur` (`0/4`)、`acid_halide` (`0/4`)、`alkyl_halide` (`0/13`)、`aldehyde` (`0/1`)、`alkane` (`0/3`)。
- **综合评价**：这是一个**“高保守、低误报（约 2.6%）、但中等偏低召回（约 45%）”的辅助初筛解释器**。它的优势是输出大多有明确书目依据且很少把不存在的基团强行说成 `confirmed`；弱点是一旦遇到跨类多官能团耦合（如苯甲酸酐）、非典型链长（长链腈）、或张力环/非气相常见子型（环戊烯、凝聚相酮、二丁基砜），召回率会急剧滑落。

### 4.2 提高确认率最有效的杠杆是什么？

按 ROI 排序：
1. **第一杠杆：重做“多证据规则的覆盖宽度与冲突互斥设计”（不是调 `min_relative`）**。例如补齐 `carbonyl` 盲区、`ester` 对双羰基的排斥、放开 `sulfonyl_pair` 的过严 `tolerance: 0` + `split_primary`、为凝聚相脂肪/芳香酮建立基于 `排除酸二聚体 + 排除酯 acyl C-O + C=O 强峰` 的确认规则（目前 5 条酮只有 1 条气相酮能 `found`，`1715` 的环己酮/2-己酮竟全停在 `possible`！）。
2. **第二杠杆：修正物理失真的交叉否决器（如 `oop_overtone`）**。一个错误的否决器会同时破坏酸酐、酰氯、酮三条线。
3. **第三杠杆：清晰分离“单带候选 (`possible`)”与“多模态确立 (`found`)”的边界**。强迫单带基团硬上 `found` 会制造误报，但把合理单带（如干净尖峰 C≡N、凝聚相酮 C=O）保留在 `band` 甚至连 `possible` 都不给，是无谓的保守。
4. **低效杠杆**：继续微调 `min_relative` 小数点或新增零散特例化合物规则（第 2–4 轮已充分证明其边际收益递减且极易过拟合）。

### 4.3 哪些类别不应由 IR 单独确立（应标明 `indeterminate` 或最高仅到 `possible`）？

基于红外光谱物理原理：
- **维持“IR 单独不可确立” (`indeterminate`)**：
  - `alkyl_halide`（C–Cl / C–Br / C–I 在指纹区，惟 `C–F` 可强提示但仍常与 Si–O/C–O 重合）
  - `phosphorus`（P–O–C / P=O 与硅氧烷、醚、磺酰、芳环指纹带高度重叠）
  - `acid_halide`（除 `>1800` 高羰基外，C–X 无法确立卤素身份，且气相/张力碳酸酯、五元环内酯/酸酐也在 1790–1830 附近）
  - `alkane`（无特征官能团只能靠“一切其它强特征缺席”的负证据推断，单凭 2900/1460/1380 无法排除含长烷链的其它类——如 `fb_nonanenitrile` 若不慎把 `alkane` 设为 `found` 反而是误导；`alkane` 仅宜作为骨架上下文而非独立确认类）
- **建议明确为“单官能团常规条件下纯 IR 最高仅 `possible`（非双/多特征共存不可 `found`）”**：
  - `ether`（饱和脂肪醚只靠 1100 cm⁻¹ `C–O–C` + 烷烃 C–H，极易与硅氧烷 `fb_decamethylcyclopentasiloxane`、醇、酯、亚砜、砜 `fb_dibutyl_sulfone` 撞车）
  - **单腈 `nitrile`**（无 Raman 佐证时，单条孤立 C≡N 可以是高度可疑的 `possible` 线索，但只有具备互补 Raman 强峰或特定双环境时才给 `found`；当前代码事实如此，只缺诚实的文档与单峰 `possible` 覆窗）
  - **单硫醚/硫醇/亚砜（`sulfur` 的低对称子型）**（C–S、S–S 极弱且重叠，仅强耦合 `SO2` 对与芳环不存在重合的强 S=O+C–S–C 才有资格在 IR 中确立 `sulfur`）。

### 4.4 如果做第 5 轮，应该做什么、不应该做什么？

- **应该做**：
  1. 用 **3 项高确定性核心修复**清理现有已知结构性漏洞：建议 1（`carbonyl` 1780–1800 盲区 + `ester` 排斥高第二羰基 + 放宽芳香/六元环酸酐）、建议 2（`oop_overtone` 过噪声与强弱比约束）、建议 3（修正 `nitrile` 规则使其兼容单腈 `possible` 且标明单腈与 Raman 边界）。
  2. **`[推测]` 若目标是提高常规有机物实用覆盖，可补测目前 116 谱池中几乎未被测试或确认率极低的常见类**：`aldehyde`（池中仅 1 条且 0%）、`ketone`（池中 1/5，凝聚相酮缺失）、`carboxylic_acid`（池中 1/5）、`amine`（池中 1/10）、`ether`（池中 1/4）以及真实的 `SO2` 磺酰化合物（验证修复 `sulfonyl_pair` 的 `tolerance: 0`）。
- **不应该做**：
  1. **不要再针对单一特例化合物调阈值或新增“只认这 1 个分子”的补丁规则**。
  2. **不要强行让 `alkyl_halide`、`acid_halide`、`alkane`、`ether` 达到 `found`**。
  3. **不要只用回放绿测试（`594 passed`）代替未见类盲测**——round3/round4 已一再证明题内全绿不代表跨类可用。

---

## 5. 对盲测方法论本身的批判性建议

1. **盲测集规模与多样性：每轮 6 条太小，难以给出稳定统计率，且易诱导“看 6 条改 6 条”的过拟合**
   - 6 条（6–8 个 class-spectra）的二项标准误高达 ±17–20%，`3/8 (37.5%)` 与 `5/8 (62.5%)` 在统计学上几乎只差 2 个判定。
   - **建议**：把单轮正式 blind set 扩大到 **12–18 条**（每个大类最多 1–2 条，并刻意混入气相 + 溶液/液膜/KBr、共轭 + 非共轭、单官能团 + 双官能团），或者**用 6 条“靶向正反对照” + 12 条“分层抽样未见池”合并计分**，避免每轮把全部注意力锁死在几条靶子上。
2. **“全 20 类别扫描（`OVER-CLAIMS`）”作为过度断言发现手段，存在三个明显盲区**
   - **盲区 A：只查 `status == "found"`，漏掉“高置信但未挂 class”的误判**。典型如 `fb_hexanoyl_chloride` 的 **`[high] (overtone check)`** 错把全谱最强 `1810` 羰基说成乙烯基倍频、`fb_decamethylcyclopentasiloxane` 的 **`[high] C-F`** 提示。用户同样会相信 `confidence == "high"` 的结论，即使它不在 20 个 `expected_classes` 的 `found` 计数里。
   - **盲区 B：只查 `found`（`high/medium`），不统计 `possible`（`low`）的假阳性信噪比**。如果一个真实样品（如硅氧烷 D5、二丁基砜）每次都吐出 `ether = possible` 或 `ketone = possible`，虽然不计入 `OVER-CLAIMS`，也会实质稀释专业用户的信任。
   - **盲区 C：真值表（`CANDIDATES.tsv`）只写“期望类”，但“期望里没写的类”并未区分“明确不含”与“存在常见痕量水/CO₂ 杂质”**。
3. **四轮下来，哪些环节投入产出比（ROI）低、哪些高？**
   - **高 ROI**：
     1. 跨未见类别抽样盲测（round3 暴露 12% 覆盖缺口、round4 暴露 `benzoic anhydride -> ester`、`hexanoyl chloride` 误触发 `oop_overtone`、`cyclopentene` 漏 `1618`）。
     2. 在 50–116 条扩大池上跑 `sweep_forward_pool.py` 统计分母与每类召回/误报分布（比仅跑 6 条稳定得多）。
   - **低 ROI**：
     1. 仅针对上轮发现的 3–4 条失败案例做“只看这几条谱”的微调与靶向验收（如 round2 的 5/6=83% 掩盖了真实泛化能力）。
     2. 手工逐条对比几十个独立回归脚本进程退出码 0（已有 pytest 全量且部分旧脚本无 `__main__` 块，`ROUND4-FIX-NOTES.md` 也明确指出了这一点）。
4. **更省事且更可靠的检验方法**
   - 把 **`all-class sweep` 升级为两级监控**：不仅报告 `EXTRA (found)`，同时报告 **`high` 置信无类别 finding 在已知干净样本上的异常触发率**（如 `overtone check` 落在 `rel >= 0.5` 强带上的告警）以及 **`possible` 误报率**；
   - 按 20 个类别建立**分层基线表**（每类 ≥ 5 条跨相态/链长/共轭样本，而非每轮临时抽 1 条），只有当某类在分层基线上的 `found` / `possible` / `EXTRA` 同时改善且无邻类退化时，才算该类真正过关。
