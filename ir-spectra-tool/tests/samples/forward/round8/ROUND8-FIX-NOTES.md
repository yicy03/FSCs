# R8 修复说明：先判羰基/酰胺与独立烯烃证据，再补 MOLFORM 独立负证据

2026-12-14。实施方：agy（R8 角色轮换首轮）；盲测/复核方：Codex。工作起点 `43508bd`（对应 R7 提交 `394bd1f` 后的交接态）。130 张实谱池的指纹未变：`b9f1796615762e56549418ddebadcda6b8246a41ee29bfeb4ede453c78a9d41a`。

## 缺陷根因、改法与物理依据

### D1【高】羰基/酰胺的 C=O 带及芳环重叠摇摆被确认成 `alkene = found`

**红灯证据（修改源码前）**：先写 `tests/test_forward_r8.py` 并运行 `PYTHONPATH=. python3.12 -m pytest -q tests/test_forward_r8.py`，结果 **9 failed, 17 passed**：
- `fb_caprolactam`（`alkene=found`，`amide=band`）
- `fb_n_methylbenzamide`（`alkene=found`，`amide=band`）
- `fb_4_hydroxybenzaldehyde`（`alkene=found`）
- `fb_4_chlorobenzaldehyde`（`alkene=found`）
- `fumarate` 合成对照、`aromatic` cis/trisub 负控、以及尚未实现的 `formula_impossible_classes` 均红灯。

**根因（按谱图实测拆解）**：
1. **`fb_n_methylbenzamide`（二级芳族酰胺，C₈H₉NO）**：Amide I (`1643.00`, rel=1.000)、Amide II (`1538.00`, rel=1.000) 与 N–H (`3330.78`, rel=0.330) 在 `assign_bands` 中**均已正确归属**。但 `carbonyl_type` 与 `carbonyl_below_1700[0]` 将二级酰胺 N–H 窗写死为 `[3280, 3320]`（加 `tol=6` 止于 `3326`，漏掉 CCl₄ 稀溶液中 `3330.78`），且 `carbonyl_below_1700[0]` 仍挂 `"no_olefin_oop": true`（被单取代苯 `997.00` cm⁻¹、rel=`0.034` 的弱峰否决）。因此 `1643` 未进 `carbonyl` 集合，随后被 `cis` wag (`710.00`) + `strong_olefin` 判成 `alkene = found`。
2. **`fb_caprolactam`（七元内酰胺，C₆H₁₁NO）**：内酰胺 C=O 在 `1667.93`（rel=1.000），顺式内酰胺无强反式 Amide II（`1551.59` 仅 `0.082 < 0.15`）。但 `carbonyl_below_1700[2]`（`Possible amide carbonyl`）同时被两条无门槛排斥卡死：`exclude: [[1570, 1540], [1630, 1620]]` 被 `0.082` 的弱峰触发（与 `[0]` 的 `0.15` 门槛形成死区），而 `no_olefin_oop` 又被 `887.45`（`0.041`）与 `978.75`（`0.071`）两个低于烯烃摇摆门槛 `0.08` 的 CH₂/环骨架峰否决。`1667.93` 未进 `carbonyl`，被 `816.35`（`trisubstituted`）与 `3088.32`（Amide II 倍频）判成 `alkene = found`。
3. **`fb_4_chlorobenzaldehyde`（对氯苯甲醛，C₇H₅ClO）**：`alkene` 摘要已正确降为 `low`（`possible`），仅 `alkene_substitution` 的 `trisubstituted`（`795–840`）把对二取代苯 `820.30`（rel=0.431，同为 `1,2,4-trisubstituted` 芳环定位峰）与弱峰 `1674.45`（rel=0.065）判为 `medium`——原因在于 `shared_wag` 只排除了 `< 1665 - tol` 的低频，未考虑 `ring_supported` 时 `795–840` 本身与芳环 `oop_arom_2H`（`800–860`）重叠。
4. **`fb_4_hydroxybenzaldehyde`（对羟基苯甲醛，C₇H₆O₂）**：固相分裂峰 `1662.62`（rel=0.928）进入 `carbonyl`，肩峰 `1646.01`（rel=0.543）仍在 `strong_olefin`。旧版 `strong_olefin` 仅检查 `sp2_ch` 与任意 `olefin_patterns`，未区分芳环谱里与苯环重叠的 `cis`（`717.43`）/`trisubstituted`（`835.78`）和真正独立的烯烃摇摆（`vinyl`/`vinylidene`/`trans` 或 `oop_vinyl_terminal`），于是把芳环 `3046.65` + `835.78`/`717.43` 当成烯烃双证。

**改动内容（只改判据顺序与结构性重叠判定，不提高强度门槛）**：
- `data/group_frequencies.json`：
  - 将 `carbonyl_type` 二级酰胺和 `carbonyl_below_1700[0]` 的 N–H 窗 `[3280, 3320]` 调整为 `[3270, 3340]`（仍在 `nh_stretch` 既定 `3300±20`/`3350±35` 范围内，且继续要求 `assigned_groups: nh_stretch`、`single_amide_nh`、`amide_I` 与 `1530–1570` Amide II）。
  - 从完整多带酰胺签名 `carbonyl_below_1700[0]`（3 带）与 `[1]`（4 带）移除 `"no_olefin_oop": true`，与 `carbonyl_type` 一致；仅在单带规则 `[2]`、`[3]` 与 `carbonyl_type` 叔酰胺规则保留 `no_olefin_oop`。
  - `carbonyl_below_1700[2]`（`Possible amide carbonyl`）将 `"exclude": [[1570, 1540], [1630, 1620]]` 改为 `"exclude_significant": [[1570, 1540, 0.15], [1630, 1620, 0.15]]`，对齐规则 `[0]`/`[1]` 既有的 `0.15` 伙伴下限。
- `irana/interpret.py` 及同步 `build/IRANA-engine.js`：
  - `_rule_matches` 的 `no_olefin_oop` 要求匹配峰满足 `relative >= 0.08` 且 `above_noise`（对齐 `alkene_substitution` 自身对 OOP 摇摆的 `0.08` 下限，不改变全局门槛）。
  - `alkene_substitution` 的 `shared_wag` 扩展为：当 `ring_supported` 为真时，`cis`（`650–730`，与 `arom_pucker`/`oop_arom_5H` 重叠）与 `trisubstituted`（`795–840`，与 `oop_arom_2H` 重叠）均降为 `low`（`ring_supported=False` 时保留 `test_true_cyclohexene` 的非芳环顺式路径与原 `trisubstituted` `< 1665 - tol` 逻辑）。
  - `alkene` 摘要的 `strong_olefin`（`>= 0.25`）路径不再接受“有芳环时的 `cis`/`trisubstituted` + 芳环 `30xx`”；要求 `shifted_terminal`（`oop_vinyl_terminal` `>=0.08` 配 `cc_stretch`，或配 `sp2_ch` 且非 `nh2_scissor`/`amide_II`，保护如苯甲酸乙烯酯的位移端烯）或 `sp2_ch` 配 `vinyl`/`vinylidene`/`trans`（仅当 `not ring_supported` 时允许 `cis`）。

### 触及的既有窗口/阈值清单

| 位置 | 旧值 → 新值 | 物理与规则依据 |
|---|---|---|
| `carbonyl_type` 二级酰胺 N–H 窗 & `carbonyl_below_1700[0]` | `[3280, 3320]` → `[3270, 3340]` | 溶液相氢键/稀溶液反式二级酰胺 N–H（Mayo Ch. 8 I.B.2，`fb_n_methylbenzamide` 10% CCl₄ 实测 `3330.78`）；仍需 `nh_stretch` 归属、`single_amide_nh` 与 Amide II |
| `carbonyl_below_1700[0]`, `[1]` | 移除 `"no_olefin_oop": true` | 完整 3/4 带酰胺签名（Amide I + Amide II/剪式 + N–H）与 `carbonyl_type` 保持一致，避免芳环 `997 cm⁻¹ (0.034)` 误否决芳香二级酰胺 |
| `carbonyl_below_1700[2]` 排斥门槛 | `exclude` (`0`) → `exclude_significant` (`0.15`) | 与 `[0]`/`[1]` 既有的 `0.15` 伙伴下限衔接，消除 `0 < rel < 0.15` 死区 |
| `_rule_matches` `no_olefin_oop` | 无相对强度要求 → `relative >= 0.08` 且 `above_noise` | 复用 `alkene_substitution` 对 OOP 摇摆既有的 `0.08` 下限，防止 `<0.08` 的 CH₂ 摇摆/环模式屏蔽 `1630–1690` 强酰胺羰基 |
| `alkene_substitution` `shared_wag` | `trisub & <0.25 & <1665-tol` → 增加 `(cis or trisub) & ring_supported` | 芳环骨架成立时，`650–730` 与 `795–840` 分别与芳环 `arom_pucker`/`oop_arom_2H` 重叠，不能作独立烯烃确立证据 |
| `alkene` (`strong_olefin`) | `sp2_ch & any(olefin_patterns)` → 芳环成立时禁 `cis`/`trisub`，并支持 `shifted_terminal` | 保持与 `weak_olefin` 一致的独立取代模式要求，同时保护同时含芳环+酯基+端烯的苯甲酸乙烯酯等双官能团 |

**未改动**：全局寻峰噪声倍数（4×/8×）、`.004` 跨度、`cc_stretch`/`alkene_substitution`/`sulfonyl_pair` 的 `min_relative` 与 `partner_min_relative`、以及 `known_limits.py` 均未动。

### D2【中】`fb_4_hydroxybenzaldehyde` 被确认含硫

- **触发规则与带位**：`structural_diagnostics.sulfonyl_pair.rules[0]`（`1310–1340` `rel>=0.5` + `1130–1165` `rel>=0.5`，`above_noise=True`，`confidence=medium`），命中 **`1315.02 cm⁻¹`（rel=`0.667`，width=`6.8 cm⁻¹`）** 与 **`1160.38 cm⁻¹`（rel=`0.700`，width=`11.9 cm⁻¹`）**。
- **物理核查结论**：对羟基苯甲醛固相谱中，对二取代苯环面内 $\beta(\text{CH})$ 落在 `1160.38`，酚羟基 $\delta(\text{OH})/\nu(\text{C-O})$ 耦合带落在 `1315.02`；其频位、相对强度和峰宽均与真实二芳基砜 `fb_diphenyl_sulfone`（`1311.26 / 0.866 / 7.1 cm⁻¹`，`1155.48 / 1.000 / 10.4 cm⁻¹`）及 `p_toluenesulfonamide`（`1316 / 0.654`，`1149 / 1.000`）完全重叠。KB 中 `so2_asym`/`so2_sym` 本身已注明 `"fingerprint region; less useful as a group frequency (Ch. 9)"`，`sulfur.needs` 也声明需 Raman C–S 佐证。
- **决定**：这是 **IR 指纹重叠的物理限制 + 评估端排除表漏判**，**不是**可安全通过规则修补的缺陷。提高 `min_relative` 到 `0.75+` 会违反“不用强度门槛代替结构判据”纪律并伤及气相二甲砜（`0.564/0.549`）；排斥酚/芳环会误杀真实羟基砜/芳基砜；全盘把 `sulfonyl_pair` 降为 `low` 会令 `fb_dibutyl_sulfone` / `fb_diphenyl_sulfone` 失 confirm 并违背池正标签不下降约束。因此引擎侧保持 `sulfonyl_pair` 不动。

### D3【中】独立于名称模式的负证据来源

- **可行性实测**：检查 130 张池谱的 JCAMP 头，**`130/130` 均带有可解析的 `##MOLFORM=`**（其中 `126/130` 可计算闭壳层 DBE；另 4 张为含硫谱）。此前 `sweep_molecule_claims.py` 的名称正则 `EXCLUDES` 仅覆盖 **74/130**（56 张无任何排除项），且 `\baldehyde\b` 词边界漏掉了 `benzaldehyde`。
- **实现**：在 `tests/sweep_molecule_claims.py` 新增基于 `##MOLFORM=` 的 `composition`、`unsaturation`、`formula_impossible_classes`（元素与闭壳层 DBE 必要条件，覆盖 `130/130`），并在 `tests/sweep_forward_pool.py` 同步输出 `MOLFORM` 过度断言计数。
- **诚实结果与口径边界**：
  - 名称正则门禁：`0/130`（覆盖 74/130）；
  - **`##MOLFORM=` 元素/DBE 判据**：覆盖 **130/130**，暴露 **`1` 例元素矛盾：`fb_4_hydroxybenzaldehyde`（`C7 H6 O2` 不含 S）报 `sulfur = found`**（D2 的指纹重叠）。
  - **方法边界**：对于 `DBE >= 1` 的分子（如 `fb_caprolactam` `C6H11NO` DBE=2、`fb_4_chlorobenzaldehyde` `C7H5ClO` DBE=5），仅靠分子式无法排除“非芳环 `alkene`”（必须结合已知环/羰基的剩余 DBE 预算或独立人工预登记负标签）。因此“0 名称排除命中”不能读成“全部化学正确”。

### D4【低】池中 4 张未列类谱核实结论

| 谱 | 真实化学结构与分子式 | 期望表正标签 | R7 → R8 判定变化 | 错归属归因 |
|---|---|---|---|---|
| `fb_caprolactam` | 己内酰胺（七元内酰胺，无 C=C），`C6 H11 N O` | `amide`（POOL 另有 `alkane`） | `alkene`: found → **band**；`amide`: band → **possible** | 工具错误确认 `alkene`（内酰胺 C=O 1667.93 未进 `carbonyl`）；期望表正标签无误 |
| `fb_n_methylbenzamide` | N-甲基苯甲酰胺（二级芳族酰胺，无 C=C），`C8 H9 N O` | `amide,aromatic` | `alkene`: found → **band**；`amide`: band → **found** | 工具错误确认 `alkene` 且漏认 `amide`；期望表无误 |
| `fb_4_hydroxybenzaldehyde` | 4-羟基苯甲醛（酚醛，无 C=C、无 S），`C7 H6 O2` | `aldehyde,alcohol,aromatic` | `alkene`: found → **possible**；`sulfur`: **found**（保留并由 `MOLFORM` 检出） | `alkene` 为工具误报；`sulfur` 为指纹物理重叠 + 名称排除表漏检 |
| `fb_4_chlorobenzaldehyde` | 4-氯苯甲醛（氯代芳醛，无 C=C），`C7 H5 Cl O` | `aldehyde,aromatic,alkyl_halide` | `alkene`: found → **possible** | `alkene` 为工具把对二取代苯 `820.30` 误当三取代烯烃；期望表注记芳氯归入 `alkyl_halide`（保守 `indeterminate`） |

## 验收对照（全部在最终编辑后从仓库根实测）

| 检查项 | R7 基线 | R8 实测 |
|---|---:|---:|
| 4 张目标 `alkene` 状态 | 4/4 `found` | **0/4 `found`**（2 `band`、2 `possible`） |
| 130 谱正标签确认数 | 93 / 185 | **94 / 185**（`fb_n_methylbenzamide` `amide` 升 `found`；原有 93 个零丢失） |
| 130 谱 `unlisted found` 谱数 | 4 | **1**（仅 `fb_4_hydroxybenzaldehyde -> sulfur`） |
| `sweep_molecule_claims.py` | 名称排除 0（56 无覆盖） | 名称排除 **0**（56 无覆盖）；**`MOLFORM` 覆盖 130/130，检出 1 例（`fb_4_hydroxybenzaldehyde -> sulfur`）** |
| `sweep_high_confidence.py` | 146 high 未挂类，1 未评估，0 矛盾，0 错误 | **146 high 未挂类，1 未评估，0 矛盾，0 错误** |
| `check_round.py round1..4` | 6/8, 5/6, 4/8, 4/8；EXTRA=0；30/30 一致 | **6/8, 5/6, 4/8, 4/8；EXTRA=0；30/30 完全一致** |
| Python vs JS 一致性（130 谱全量 findings + 21 类） | 130/130 一致 | **130/130 一致（0 mismatches）** |
| 单脚本独立执行 `test_*.py` | 49/49 退出 0 | **50/50 退出 0**（其中 12 个无 `__main__`，故必配合全量 pytest；`test_server_expect.py`/`test_web_server.py`/`test_ground_truth.py` 需本地端口或 `~/ir-spectra-books` 读取权限） |
| 全量 `pytest` | 700 passed, 1 xfailed, 247 subtests passed | **726 passed, 1 xfailed, 247 subtests passed**（非网络测试 722 + `test_server_expect.py` 4） |
