# 给第 9 轮（Codex 盲测/评审与后续轮次）的交接档

**本轮角色**：agy 改代码，Codex 负责第 8 轮盲测与评审。本交接档记录 R8 实际改动、阈值变动、被否决的方案、遗留问题与下一步建议。

## 1. R8 实际做了什么

1. **修复了 R8 任务书 D1 的 4 例羰基/酰胺误确认 `alkene = found`**：
   - 改了判据顺序与结构性重叠判据（见 `data/group_frequencies.json`、`irana/interpret.py` 与同步 `build/IRANA-engine.js`、`build/IRANA-KB.js`、`build/irana-kb.json`）。
   - `fb_caprolactam`：`alkene` `found → band`，`amide` `band → possible`（`Possible amide carbonyl`）。
   - `fb_n_methylbenzamide`：`alkene` `found → band`，`amide` `band → found`。
   - `fb_4_hydroxybenzaldehyde`：`alkene` `found → possible`。
   - `fb_4_chlorobenzaldehyde`：`alkene` `found → possible`。
   - 原有 130 谱池 93/185 正标签零丢失，并因 `fb_n_methylbenzamide` 新增 1 个确认（**93 → 94 / 185**）。
   - 全量 `tests/test_*.py` 退出 0；全量 pytest 通过；Python 与浏览器 JS 在 130 张实谱的全部 findings 与 21 类判定上 **0 差异**。
2. **查明了 D2（`fb_4_hydroxybenzaldehyde -> sulfur = found`）**：
   - 来自 `sulfonyl_pair.rules[0]`（`1310–1340` + `1130–1165`）命中酚羟基 $\delta(\text{OH})/\nu(\text{C-O})$ `1315.02`（`0.667`）与对二取代苯 $\beta(\text{CH})$ `1160.38`（`0.700`）。
   - 经比对 `fb_diphenyl_sulfone`（`1311.26 / 0.866 / 7.1 cm⁻¹`，`1155.48 / 1.000 / 10.4 cm⁻¹`）与 `p_toluenesulfonamide`，两者频位、强度和宽度均重合，属 IR 指纹区物理限制，**未修改 `sulfonyl_pair`**。
3. **实现了 D3 独立负证据扫描（`tests/sweep_molecule_claims.py` & `tests/sweep_forward_pool.py`）**：
   - 从 JCAMP `##MOLFORM=` 解析元素与闭壳层 DBE（覆盖 **130/130** 实谱，替代仅覆盖 74/130 的化合物名正则作为独立元素审计）。
   - 名称正则门禁 `over = 0`，但 `##MOLFORM=` 审计诚实检出 **`1` 例元素矛盾**：`fb_4_hydroxybenzaldehyde`（`C7 H6 O2` 不含 `S`）报 `sulfur = found`。

## 2. 修改的既有阈值与窗口（逐条核查）

1. `data/group_frequencies.json`：`carbonyl_type` 二级酰胺 & `carbonyl_below_1700[0]` 的 N–H 窗 `[3280, 3320]` → `[3270, 3340]`（依据：溶液相反式二级酰胺 N–H 实测可至 `~3330–3340`，`nh_stretch` 既定 `3300±20`/`3350±35`；仍要求 `nh_stretch` 归属、`single_amide_nh` 与 `1530–1570` Amide II）。
2. `data/group_frequencies.json`：`carbonyl_below_1700[0]` 与 `[1]` 移除 `"no_olefin_oop": true`（依据：完整 3/4 带酰胺签名与 `carbonyl_type` 一致，不应被 `997 cm⁻¹` 芳环弱峰否决）。
3. `data/group_frequencies.json`：`carbonyl_below_1700[2]` 的 `"exclude": [[1570, 1540], [1630, 1620]]` → `"exclude_significant": [[1570, 1540, 0.15], [1630, 1620, 0.15]]`（依据：对齐 `[0]`/`[1]` 的 `0.15` 伙伴下限，消除 `0 < rel < 0.15` 死区）。
4. `irana/interpret.py` & `build/IRANA-engine.js`：`_rule_matches` 的 `no_olefin_oop` 增加 `relative >= 0.08` 且 `above_noise`（依据：对齐 `alkene_substitution` 对 OOP 摇摆既有的 `0.08` 门槛）。
5. `irana/interpret.py` & `build/IRANA-engine.js`：`alkene_substitution` 的 `shared_wag` 在 `ring_supported` 成立时将 `cis`（`650–730`）与 `trisubstituted`（`795–840`）降为 `low`（依据：两者在有苯环时分别与 `arom_pucker`/`oop_arom_5H` 和 `oop_arom_2H` 重叠）。
6. `irana/interpret.py` & `build/IRANA-engine.js`：`alkene`（`strong_olefin` `>=0.25`）在 `ring_supported` 成立时要求独立烯烃摇摆（`vinyl`/`vinylidene`/`trans` 或 `shifted_terminal`），不再接受芳环 `30xx` + 芳环重叠摇摆（`cis`/`trisub`）升 `medium`。

**未触动任何 `min_relative` 强度门槛、`4x/8x` 噪声门槛或 `known_limits.py`。**

## 3. 被否决的方案及原因（重要——请勿重试）

1. **无条件把 `cis`（`650–730`）在 `alkene_substitution` 中一律降为 `low`**：
   - 在本轮实现中曾尝试过，实测立刻打断 `tests/test_forward_r2.py::ForwardRepairs::test_true_cyclohexene`（无芳环的合成 `[(720.82, .3319), (1652.49, .0622), (2925, 1)]`）。仅在 `ring_supported` 成立时降级 `cis`，既消除了芳环 `690–715` 误报，又保留非芳环顺式烯烃测试与现有能力。
2. **用“酯的 C=O (`1715–1735`)”或全局把 `sulfonyl_pair` 降级/加酚排斥来修 D2（`fb_4_hydroxybenzaldehyde -> sulfur`）**：
   - 提高 `sulfonyl_pair` 强度门槛（如 `>=0.8`）会违背学科原则并伤及气相二甲砜（`0.564/0.549`）；
   - 排斥酚/芳环/羰基会误杀真实的羟基芳基砜（如双酚 S）和芳基磺酰胺；
   - 把 `sulfonyl_pair` 全局降为 `low` 会导致 `fb_dibutyl_sulfone` 与 `fb_diphenyl_sulfone` 失去 `found`，打断 R5/R6 回归测试并使池确认数低于 93。
3. **把 `fb_4_hydroxybenzaldehyde` 写进 `EXCLUDES` 来换取 `"0"`**：
   - 名称正则无法替代元素解析；且隐藏 `MOLFORM` 检出的 `1` 例元素矛盾违背诚实报告原则。

## 4. 遗留问题与已知可疑之处

1. **元素负证据下的唯一残余过度断言**：`fb_4_hydroxybenzaldehyde`（`C7 H6 O2`）因指纹重叠仍报 `sulfur = found`。这是已知的 IR 指纹重叠边界（需 Raman C–S 区分）。
2. **`acetophenone_gas` 顺带从 `amide: band → possible`**：由于 `carbonyl_below_1700[2]` 的 `no_olefin_oop` 不再被 `<0.08` 峰否决，共轭酮约 `1690`（紧邻 `1630–1690` 边界）可触发低置信 `Possible amide carbonyl`。`ketone` 与 `aromatic` 状态未变（`possible` / `found`），需留意低置信 `amide = possible` 在 `~1685–1690` 共轭酮上的表现。
3. **池外遗留的 `alkene = found`（已在前几轮样品集存在）**：
   - `blind2/1,2-dibromoethane`（非芳环，`656` C–Br 重叠 `cis` 窗 + `1651` 弱峰）与 `blind2/ethyl_isocyanate`（`1649`）等非 `forward/` 历史样本未作为本轮目标修改。
4. **合成对模型（`fumarate` / `vinyl_benzoate`）暴露的共轭酯窗边界**：`ester` 规则的 `C=O` (`1735–1755`) 与 `acyl C-O` (`1150–1250`) 尚未覆盖低移至 `1720–1728` 且 `acyl C-O` 在 `1260–1280` 的共轭芳酯/延胡索酸酯（如 `fb_benzyl_benzoate` 仍只确认 `aromatic`，未确认 `ester`）。本轮未扩酯窗以防与酮/酸酐混淆，留待盲测评估是否值得专题立项。
5. **待查边界（承接 R7）**：R6 `fb_cyclohexanone_gas` 的 `1114.8`（`.146` 贴近 `.15`）、环戊烯 `1618`、戊醛气相 `2793/2696`。

## 5. 下一步（第 8 轮盲测方 Codex）该做什么、不该做什么

- **该做什么**：
  1. 从仓库根独立重跑全量 pytest、全部单脚本、四轮回放与三项扫描，逐项核实本交接档所有数字，不轻信自述。
  2. 为第 8 轮正式盲测**冻结版本并选样**（12–18 张未见真实谱，覆盖跨相态、真烯烃+羰基如丙烯酸/肉桂醛/甲基丙烯酸甲酯/富马酸酯/乙烯基酯、真二级酰胺/内酰胺、与芳香醛负控），答案先于数据并预登记非芳香 C=C 的明确负标签。
- **不该做什么**：
  1. 盲测期间不得修改 `irana/`、`data/`、`build/`。
  2. 不要为消除 `fb_4_hydroxybenzaldehyde -> sulfur` 去硬调 `sulfonyl_pair` 强度门槛或加单化合物补丁；也不要用名称正则去掩盖 `MOLFORM` 的元素矛盾。
