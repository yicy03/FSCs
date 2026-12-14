# IRANA 前瞻盲测第 4 轮分析报告（Round 4）

- **规则冻结点**：commit `f3af8ec625c00089e915f8a29e59f2b944a53473`（tag `forward-blind-r4-2026-12-13`）
- **盲测数据集**：`tests/samples/forward/round4/CANDIDATES.tsv`（6 条全新 NIST 红外光谱，覆盖 6 个不同主类别，共 8 个预期类别-谱图判定）
- **复核范围**：只读核验 `irana/interpret.py`、`irana/knowledge.py`、`data/group_frequencies.json` 及全部 6 条 `.dx` 原文件；未修改 `irana/`、`data/`、`build/` 或 `round1/round2/round3` 任何文件。

---

## 一、冻结纪律证据与运行记录

```text
$ git rev-parse HEAD
f3af8ec625c00089e915f8a29e59f2b944a53473

$ git status --short   # 运行前
 M make_browser_build.py

$ git status --short   # 运行后
 M make_browser_build.py
?? tests/samples/forward/round4/RESULTS.tsv
```

说明：
- 工作树中 `make_browser_build.py` 的局部修改在盲测启动前已存在，本轮未做任何源码或规则修改；`irana/`、`data/`、`build/` 与 `round1/round2/round3` 均未改动。
- 为避免 `tests/run_forward_test.py` 主循环覆写 `round1/2/3/RESULTS.tsv`，本轮仅调用其 `run_round(SAMPLES / 'round4')` 对 `round4` 运行一次生成 `tests/samples/forward/round4/RESULTS.tsv`，随后运行一次 `/opt/homebrew/opt/python@3.12/bin/python3.12 tests/check_round.py round4 --against round2`。

关键原始输出：

```text
=== round: round4 ===
fb_benzoic_anhydride       expect=anhydride,aromatic     -> {'anhydride': 'band', 'aromatic': 'found'}
fb_bromobenzene            expect=alkyl_halide,aromatic  -> {'alkyl_halide': 'indeterminate', 'aromatic': 'found'}
fb_cyclopentene            expect=alkene                 -> {'alkene': 'band'}
fb_decamethylcyclopentasiloxane expect=silicon                -> {'silicon': 'found'}
fb_hexanoyl_chloride       expect=acid_halide            -> {'acid_halide': 'indeterminate'}
fb_nonanenitrile           expect=nitrile                -> {'nitrile': 'band'}

=== FORWARD BLIND RESULT (n=8 class-spectra) ===
  found          3  (38%)
  band           3  (38%)
  indeterminate  2  (25%)
  confirmed or plausible: 3/8 (38%)

=== round4 acceptance ===
  class-spectra        : 8
  confirmed            : 3 (38%)
  found or plausible   : 6   # 注：check_round.py 将 band (rank=2) 计入了非 weak，实际 found+possible=3
  band/overlapped/miss : 2   # 注：check_round.py 按 rank<=1 统计，实际含 2 个 indeterminate
  OVER-CLAIMS          : 1 [('fb_benzoic_anhydride', 'ester')]
  vs round2: improved 0, regressed 0
```

> **脚本统计口径注记**：`check_round.py` 的 `found or plausible : 6` 与 `band/overlapped/miss : 2` 因 `RANK` 阈值划分存在展示失真（它把 `band` 算作非 weak）；准确五级计数以 `run_forward_test.py` 与 `acceptance.json` 为准：**`found=3, possible=0, band=3, overlapped=0, missing=0, indeterminate=2`**。

---

## 二、样本清单与五级判定总表

### 2.1 样本清单（JCAMP 原文件实测核对）

| slug | 化合物 | CAS | 相态 (`##STATE`) | 点数 (`NPOINTS`) | 间隔 / 分辨率 | 纵轴与范围 (`min–max`) | 峰数 (`n_peaks`) | 预期类别 | 实际判定 |
|---|---|---|---|---:|---|---|---|---|---|
| `fb_nonanenitrile` | Nonanenitrile | `C2243278` | `gas` | 880 | `DELTAX=4.0` | `ABSORBANCE`, `450.00–3966.00 cm^-1`, `0.00000–1.48239` | 16 | `nitrile` | `nitrile: band` |
| `fb_bromobenzene` | Bromobenzene | `C108861` | `SOLUTION (10% CCl4 FOR 3800-1330, 10% CS2 FOR 1330-450 CM^-^1)` | 3348 | `RESOLUTION=2` | `TRANSMITTANCE`, `447.00–3794.00 cm^-1`, `0.00160–0.94360` | 27 | `alkyl_halide,aromatic` | `alkyl_halide: indeterminate`, `aromatic: found` |
| `fb_decamethylcyclopentasiloxane` | Decamethylcyclopentasiloxane | `C541026` | `SOLUTION (5% IN CCl4 FOR 3800-1270, 2% IN CS2 FOR 1270-625, AND 5% IN CCl4 FOR 625-210 CM^-^1)` | 3800 | `DELTAX=0.940072`, `RES=2` | `TRANSMITTANCE`, `207.29–3778.62 cm^-1`, `0.04000–0.96600` | 21 | `silicon` | `silicon: found` |
| `fb_benzoic_anhydride` | Benzoic anhydride | `C93970` | `SOLUTION (10% IN CCl4 FOR 4000-1330 CM^-^1, 10% IN CS2 FOR 1330-600 CM^-^1)` | 5283 | `DELTAX=0.643974`, `RES=4` | `TRANSMITTANCE`, `596.14–3997.61 cm^-1`, `0.00400–0.89800` | 39 | `anhydride,aromatic` | `anhydride: band`, `aromatic: found` (**过度断言 `ester=found`**) |
| `fb_hexanoyl_chloride` | Hexanoyl chloride | `C142610` | `gas` | 825 | `DELTAX=4.0` | `ABSORBANCE`, `550.00–3846.00 cm^-1`, `0.00000–0.01900` | 13 | `acid_halide` | `acid_halide: indeterminate` |
| `fb_cyclopentene` | Cyclopentene | `C142290` | `gas` | 825 | `DELTAX=4.0` | `ABSORBANCE`, `550.00–3846.00 cm^-1`, `0.00000–0.01800` | 15 | `alkene` | `alkene: band` |

### 2.2 五级判定汇总（n = 8 个预期类别-谱图判定）

| 判定 (`status`) | 数量 | 占比 | 明细 |
|---|---:|---:|---|
| `found` | **3** | **37.5%** | `fb_bromobenzene` (`aromatic`), `fb_decamethylcyclopentasiloxane` (`silicon`), `fb_benzoic_anhydride` (`aromatic`) |
| `possible` | **0** | **0.0%** | — |
| `band` | **3** | **37.5%** | `fb_nonanenitrile` (`nitrile`), `fb_benzoic_anhydride` (`anhydride`), `fb_cyclopentene` (`alkene`) |
| `overlapped` | **0** | **0.0%** | — |
| `missing` | **0** | **0.0%** | — |
| `indeterminate` | **2** | **25.0%** | `fb_bromobenzene` (`alkyl_halide`), `fb_hexanoyl_chloride` (`acid_halide`) |

- 确认率（`found`）：**3/8 (37.5%，约 38%)**；可信/疑似（`found + possible`）：**3/8 (37.5%)**。
- 过度断言（`EXTRA`）：**1 例**（`fb_benzoic_anhydride` 被高置信确认出 `ester = found`）。

---

## 三、逐谱详细分析

### 3.1 `fb_nonanenitrile`（Nonanenitrile，预期 `nitrile` → 实际 `band`）

- **相态 / 点数**：`gas`，`880` 点，`DELTAX=4.0`，覆盖 `450.00–3966.00 cm^-1`，吸收度 `0.00000–1.48239`（无截断、无溶剂掩蔽）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（4 条）：
1. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2870, 2938 cm^-1)`
2. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1386 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
3. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
4. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`

`check_expected("nitrile")`：`status = "band"`，`evidence = [{"wavenumber": 2254.0, "name": "C#N stretch (nitrile)", "relative": 0.0159, "needs_also": []}]`，`overlapped = []`，`missing = []`。

#### (b) 实测谱带（全 16 峰中的关键带）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `prominence` | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 归属 / 形状 |
|---:|---:|---:|---:|---|---|---|
| `2938.00` | `1.0000` | `1.48209` | `1024.0` | `True` | `47.9` | `sp3 C-H stretch (alkane)` (`blunt`) |
| `2870.00` | `0.4143` | `0.28773` | `256.0` | `True` | `26.5` | `sp3 C-H stretch (alkane)` (`blunt`) |
| `2254.00` | `0.0159` | `0.02312` | `16.0` | `True` | `21.1` | `C#N stretch (nitrile)` (`sharp`) |
| `1462.00` | `0.1225` | `0.18130` | `128.0` | `True` | `43.3` | `sp3 C-H deformation` (`blunt`) |
| `1386.00` | `0.0362` | `0.02965` | `16.0` | `True` | `67.4` | `CH3 symmetric deformation` (`broad`) |
| `730.00` | `0.0280` | `0.03558` | `32.0` | `True` | `32.7` | `methylene rocking` (`blunt`) |

（其余峰：`1354.00/0.0361 (above=False)`, `1118.00/0.0099 (False)`, `946.00/0.0100 (False)`, `834.00/0.0121 (False)`, `675.19/0.0120 (False)`, `622.00/0.0106 (False)`, `589.77/0.0096 (False)`, `562.00/0.0150 (True)`, `510.00/0.0160 (False)`, `486.00/0.0204 (True)`。）

#### (c) 缺陷 vs 物理限制判定

- **双重性质——部分物理限制、主要为工具缺陷**：
  1. **不能达到 `found` 的物理/知识库边界**：`2254.00 cm^-1`（FWHM `21.1 cm^-1`，16× 噪声，区段干净，无异氰酸酯/丙二烯/硫氰酸酯竞争）是明确的无共轭饱和脂肪腈 C≡N 伸缩。但长链（C9）中 17 个脂肪氢使 2938 cm⁻¹ C–H 达到极强吸收（1.482），C≡N 的相对高度被压低到 `0.0159`。且脂肪单腈在 IR 中本来就只有这一条特征官能团带（缺乏另一个独立模态，需 Raman 验证）；因此按单带不给 `found` 是物理慎重的，但**完全不输出任何 nitrile 诊断提示**则过于保守。
  2. **未达到 `possible` 则是明确的规则缺陷（`nitrile_type` 设计矛盾）**：`nitrile_type[0]` 设 `min_relative: 0.03`（来源仅为 acetonitrile 气相 `0.0302`），导致 `2254.00` 虽满足 `above_noise=True`、`nm=16.0`、窄峰 `21.1 < 25`、干净背景，仍被 `0.03` 拒之门外，连 `possible` 都拿不到。更重要的是，`nitrile_type[1]["corroborated"]` 要求**同一条谱里同时存在无共轭 (`2246-2260`) 与共轭 (`2210-2240`) 两个 C≡N 峰**——这只对混合二腈成立，导致一切单腈在设计上永远不可能 `found`。
- **弱线门槛对比（D1 靶点）**：无 `alkene` 误判（`alkene = overlapped`），D1 修复有效。
- **与 round2 对照**：round2 不包含 `nitrile` 样本；与 round3 的 `fb_hexanenitrile`（`nitrile = band`，2212.4 cm⁻¹）相比，本轮无 `alkene` 过度断言，但 `nitrile` 自身仍停在 `band`。

---

### 3.2 `fb_bromobenzene`（Bromobenzene，预期 `alkyl_halide, aromatic` → 实际 `indeterminate, found`）

- **相态 / 点数**：`SOLUTION (10% CCl4 FOR 3800-1330, 10% CS2 FOR 1330-450 CM^-^1)`，`3348` 点，`RESOLUTION=2`，透射率 `0.00160–0.94360`（无强干扰掩蔽）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（4 条）：
1. `[medium] (family evidence) Aromatic ring candidate: aromatic C-H stretch, ring vibration and out-of-plane C-H bending together (Mayo Ch. 5). Confirm substitution separately.  (bands at 738, 1480, 3076 cm^-1)`
2. `[high] (aromatic substitution) monosubstituted benzene: the all-in-phase out-of-plane bend of 5 adjacent C-H at 770-730, plus the ring-puckering band near 690 (Table 5.2, 5.3)  (bands at 687, 738 cm^-1)`
3. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
4. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`

`check_expected`：
- `alkyl_halide`：`status = "indeterminate"`，`evidence = []`，`overlapped = [C-Cl @ 738 (1.0), C-F @ 1071 (0.4679), C-Cl @ 687 (0.4675), C-Br @ 687 (0.4675), C-F @ 1022 (0.4151), C-Cl @ 675 (0.4123), C-Br @ 675 (0.4123), C-F @ 1003 (0.1668)]`。
- `aromatic`：`status = "found"`，`evidence = [738.0 (1.0), 1480.0 (0.8246), 687.0 (0.4675), 1584.0 (0.3398), 615.0 (0.0113)]`。

#### (b) 实测谱带（27 峰中主要特征峰）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 主要物理归属 |
|---:|---:|---:|---:|---|---|
| `3076.00` | `0.0678` | `256.0` | `True` | `32.4` | 芳环 C–H 伸缩 |
| `1584.00` | `0.3398` | `1024.0` | `True` | `8.0` | 芳环骨架 $\nu_{8a/8b}$ |
| `1480.00` | `0.8246` | `4096.0` | `True` | `4.1` | 芳环骨架 $\nu_{19a}$ |
| `1448.00` | `0.2731` | `1024.0` | `True` | `4.9` | 芳环骨架 $\nu_{19b}$ |
| `1071.00`, `1022.00`, `1003.00` | `0.4679`, `0.4151`, `0.1668` | `512–2048` | `True` | `4.4–5.9` | 单取代芳环面内 C–H 弯曲 + C–Br 耦合 |
| `903.00`, `859.00` | `0.0632`, `0.0396` | `256.0`, `128.0` | `True` | `5.4`, `20.5` | 芳环面外 C–H 弯曲弱峰 |
| `738.00` | `1.0000` | `4096.0` | `True` | `4.7` | 5 相邻 H 面外弯曲 |
| `687.00`, `675.00` | `0.4675`, `0.4123` | `2048`, `1024` | `True` | `4.2`, `3.9` | 环折曲 + C–Br 伸缩重叠区 |

（另有弱和频/倍频：`1944 (0.0250)`, `1887 (0.0187)`, `1870 (0.0270)`, `1792 (0.0196)`, `1734 (0.0177)`, `1552 (0.1160)`, `1323 (0.0198)`, `1264 (0.0172)`, `1162 (0.0160)`, `989 (0.0376)`, `615 (0.0113)` 等。）

#### (c) 缺陷 vs 物理限制判定

- **完全正确（非缺陷，符合既有物理限制）**：
  - `aromatic = found` 且精准给出 **单取代苯**（738 + 687 cm⁻¹），并准确提取 3076 + 1480 + 1584 cm⁻¹。
  - `alkyl_halide = indeterminate` 是**物理限制**（Mayo Ch. 9 Halogen I）：C–Br（~675–687 cm⁻¹）落在指纹区并与单取代苯环折曲（687 cm⁻¹）完全重合，仅凭 IR 不应确立 Br 存在。
  - **D1 验证成功**：碘苯对照中的 `903.00 (0.0632)` 与 `1734 (0.0177)` 等弱带未触发 `alkene` 过度断言（`alkene = band`）。
- **与 round2 对照**：round2 未测 `alkyl_halide` / `aromatic`。本条验证了 D1 在溶液芳卤上的稳健性。

---

### 3.3 `fb_decamethylcyclopentasiloxane`（十甲基环五硅氧烷 D5，预期 `silicon` → 实际 `found`）

- **相态 / 点数**：`SOLUTION (5% CCl4 / 2% CS2 / 5% CCl4)`，`3800` 点，`DELTAX=0.940072`，`RESOLUTION=2`，透射率 `0.04000–0.96600`（无溶剂全吸收阻塞）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（9 条）：
1. `[low] (strength and shape) A weak band near 1700 cm^-1 alone gives little evidence about carbonyl or impurity. Assess any separate strong carbonyl-region peak independently (Ning Ch. 5.5.1.1).`
2. `[high] (strength and shape) Several strong fingerprint bands are consistent with C-F absorption; C-O can overlap. Confirm fluorine independently (Ning Ex. 5.3; Mayo Ch. 9).  (bands at 1076.85, 1260.17 cm^-1)`
3. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2900.59, 2964.52, 3043.48 cm^-1)`
4. `[low] (family evidence) Ether candidate: C-O-C region and aliphatic C-H without a substantial carbonyl or O-H stretch. Fingerprint overlap with other groups limits specificity (Mayo Ch. 8 III.B).  (bands at 1076.85, 2964.52 cm^-1)`
5. `[medium] (siloxane type) Dimethylsiloxane unit candidate: sharp Si-Me deformation, broader Si-O-Si stretch and rocking near 800, with methyl C-H (Launer and Arkles, Infrared Analysis of Organosilicon Compounds).  (bands at 807.05, 1076.85, 1260.17, 2964.52 cm^-1)`
6. `[high] (hybridisation) Bands above 3000 (3043.48 cm^-1) and below 3000 (2964.52, 2900.59 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).`
7. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
8. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`
9. `[advisory] (missing C=C stretch) Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (5% IN CCl4 FOR 3800-1270, 2% IN CS2 FOR 1270-625, AND 5% IN CCl4 FOR 625-210 CM^-^1). Raw transmission in window: 82.40%-83.60%. No cause established.`

`check_expected("silicon")`：`status = "found"`，`evidence = [{"wavenumber": 1260.17, "name": "Si-CH3 symmetric deformation", "relative": 0.9225}]`，`overlapped = [1076.85 Si-O-Si (1.0), 855.0 Si-CH3 rocking (0.0963)]`（另 `807.05` 通过 `structure_notes` 参与 `siloxane type` 规则）。

#### (b) 实测谱带（21 峰中关键带）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 归属 |
|---:|---:|---:|---:|---|---|
| `3043.48` | `0.0584` | `8.0` | `True` | `3.2` | 弱杂质/合频（原可能诱发芳环） |
| `2964.52` | `0.4466` | `1024.0` | `True` | `16.8` | 甲基 `sp3 C-H` |
| `2900.59` | `0.0989` | `64.0` | `True` | `None` | 甲基 `sp3 C-H` |
| `1407.76` | `0.1496` | `256.0` | `True` | `26.7` | $\text{Si–CH}_3$ 不对称变形 |
| `1260.17` | `0.9225` | `2048.0` | `True` | `4.6` | 尖锐 $\text{Si–CH}_3$ 对称变形 |
| `1076.85` | `1.0000` | `2048.0` | `True` | `53.7` | 宽大 $\text{Si–O–Si}$ 反对称伸缩 |
| `855.00` | `0.0963` | `32.0` | `True` | `13.0` | $\text{Si–CH}_3$ 摇摆 |
| `807.05` | `0.9847` | `2048.0` | `True` | `16.6` | $\text{Si(CH}_3)_2$ 摇摆（极强） |
| `698.94` | `0.1388` | `256.0` | `True` | `9.6` | $\text{Si–C}$ 伸缩/环变形 |
| `385.90`, `351.12` | `0.6397`, `0.3590` | `1024`, `64` | `True` | `32.8`, `72.5` | 硅氧烷骨架弯曲（远红外，被矿物质占位） |

（另弱峰：`3709.07 (0.0329)`, `3130.91 (0.0542)`, `1940.78 (0.0439)`, `1695.42 (0.0511)`, `1536.55 (0.0573)`, `1445.36 (0.0828)`, `669.80 (0.0553)`, `613.40 (0.0757)`, `529.73 (0.1003)`, `483.67 (0.0473)`。）

#### (c) 缺陷 vs 物理限制判定

- **`silicon = found` 命中且逻辑合理**：R4 新增的 `dimethylsiloxane unit` 规则通过四重独立证据（尖锐 1260.17、较宽 1076.85、807.05 rocking、2964.52 甲基 C–H）正确确认了 D5 硅氧烷。
- **D1 防误伤有效**：`3043.48 (0.0584)` + `807.05 (0.9847)` + `698.94 (0.1388)` 未再触发 `aromatic = found`（`aromatic = overlapped`），因为 1536.55/1445.36 不足构成两个独立芳环骨架模态，且 `unsupported_ring` 抑制了硅甲基与芳环的重叠。
- **次级瑕疵（非过度断言，值得记录）**：`ether = possible`（low）与 `C-F`（high finding `[1]`, 不归入 expected class）把 `1076.85 + 1260.17` 同时解释成了 `C-O-C` 与 `C-F`。当 `siloxane` 已经以四证确立 `Si-O-Si` (1076.85) 与 `Si-Me` (1260.17) 时，仍发一条 `high` 级别的“Several strong fingerprint bands are consistent with C-F”会分散专家复核注意力。
- **与 round2 对照**：round2 未测 `silicon`；相比 round3 中未修前的 D4/二硅氧烷，D5 直接命中 `found`。

---

### 3.4 `fb_benzoic_anhydride`（苯甲酸酐，预期 `anhydride, aromatic` → 实际 `band, found`；**过度断言 `ester = found`**）

- **相态 / 点数**：`SOLUTION (10% IN CCl4 FOR 4000-1330 CM^-^1, 10% IN CS2 FOR 1330-600 CM^-^1)`，`5283` 点，`DELTAX=0.643974`，`RESOLUTION=4`，透射率 `0.00400–0.89800`（无溶剂掩蔽）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（10 条）：
1. `[high] (carbonyl type) Ester candidate: carbonyl and two separated C-O regions (Mayo Ch. 7 Table 7.7, Ch. 8 III.C).  (bands at 1011.5, 1213.71, 1732.11 cm^-1)`
2. `[low] (carbonyl type) Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7). This band does not distinguish those subtypes.`
3. `[low] (carbonyl type) Possible conjugated ketone (Table 7.7)`
4. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2879.67, 3033.58, 3067.71, 3092.18 cm^-1)`
5. `[medium] (family evidence) Aromatic ring candidate: aromatic C-H stretch, ring vibration and out-of-plane C-H bending together (Mayo Ch. 5). Confirm substitution separately.  (bands at 701.1, 1490.62, 3067.71 cm^-1)`
6. `[medium] (aromatic substitution) monosubstituted benzene: the all-in-phase out-of-plane bend of 5 adjacent C-H at 770-730, plus the ring-puckering band near 690 (Table 5.2, 5.3) Strongly polar substituents may introduce interfering bands at 700-725 cm^-1; ortho disubstitution cannot be excluded (Ning Ch. 5).  (bands at 701.1, 774.52 cm^-1)`
7. `[high] (hybridisation) Bands above 3000 (3092.18, 3067.71, 3033.58 cm^-1) and below 3000 (2879.67 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).`
8. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
9. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`
10. `[advisory] (missing C=C stretch) Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (10% IN CCl4 FOR 4000-1330 CM^-^1, 10% IN CS2 FOR 1330-600 CM^-^1). Raw transmission in window: 58.50%-76.10%. No cause established.`

`check_expected`：
- `aromatic`：`status = "found"`。
- `anhydride`：`status = "band"`，`evidence = [1732.11 C=O (0.6937), 1695.4 C=O (0.3829)]`，`overlapped = [anhydride C-O @ 1011.5 (0.9251), 1213.71 (0.8502), 1032.75 (0.7971), ...]`，`missing = ["1740-1800", "1805-1870"]`。
- 扫描外过度断言：**`ester = found`**（由 `findings[0]` 高置信触发）。

#### (b) 实测谱带（39 峰中核心诊断峰）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 真实化学归属与工具读法 |
|---:|---:|---:|---:|---|---|
| `3067.71`, `3033.58` | `0.1103`, `0.0843` | `128`, `16` | `True` | `48.4`, `14.2` | 芳环 C–H 伸缩 |
| `1797.15` | `0.8720` | `1024.0` | `True` | `22.8` | **酸酐对称 C=O（强高带）**；工具**未识别为 `carbonyl`**，顶候选竟是 `oop_overtone` |
| `1732.11` | `0.6937` | `512.0` | `True` | `13.2` | **酸酐反对称 C=O（强低带）**；落入 `carbonyl_type[1]` 酯窗 `[1735±6, 1755±6]` |
| `1695.40` | `0.3829` | `256.0` | `True` | `14.5` | 羰基次级肩峰 / 费米分裂 |
| `1600.09`, `1585.28`, `1490.62`, `1450.69` | `0.3021`, `0.1805`, `0.0869`, `0.4333` | `64–512` | `True` | `4.0–8.2` | 苯环骨架伸缩 |
| `1213.71`, `1169.92` | `0.8502`, `0.6937` | `1024.0` | `True` | `17.9`, `6.5` | **苯甲酸酐 C–O–C 伸缩**（命中 `1150–1250` 酯 acyl C–O 窗） |
| `1032.75`, `1011.50`, `994.11` | `0.7971`, `0.9251`, `0.8720` | `512–1024` | `True` | `17.1–27.3` | **酸酐 C–O–C + 芳环面内 C–H**（`1011.5` 命中 `1000–1125` 酯 alkoxy C–O 窗） |
| `774.52`, `701.10`, `683.72` | `0.2369`, `1.0000`, `0.2289` | `32–1024` | `True` | `10.0`, `10.6` | 单取代苯 5 相邻 H 与环折曲 |

#### (c) 缺陷 vs 物理限制判定

- **纯粹的工具缺陷（双向故障：漏判 `anhydride` + 错判 `ester = found`）**：
  1. **`anhydride` 漏判的三个叠加原因**：
     - 知识库 `carbonyl` 组在 `1780–1800 cm^-1` 之间存在**频率盲区**（`esters, conjugated to oxygen` 止于 `1780`，`acid halides` 始于 `1800`，且 `kb.lookup` 用范围自身 `tolerance=0`），导致 `1797.15`（`rel=0.8720`）根本不被当作 `carbonyl`，顶候选被归为 `oop_overtone`（仅因 `broad=True` 未升为 `overtone check`）。
     - R4 新增的共轭开链酸酐规则 `carbonyl_type[9]` 窗口过窄（仅 `1770–1780` + `1715–1725` + `1035–1060`），哪怕加 `tol=6.0` 也只到 `[1764, 1786]` 和 `[1709, 1731]`；而共轭芳香开链酸酐（如苯甲酸酐在 CCl₄ 中）的两条真实强羰基在 **`1797.15` 与 `1732.11` cm⁻¹**（分裂 `65 cm^-1`），同时错过了饱和规则 `[1810–1855, 1740–1770]`、共轭开链规则 `[1770–1780, 1715–1725]` 与环状规则 `[1840–1870, 1760–1800]`。
  2. **`ester = found` 过度断言的成因**：
     - 低频羰基 `1732.11 (0.6937)` 落入酯规则 `carbonyl_type[1]` (`[1735-6, 1755+6] = [1729, 1761]`)，而酸酐自身的两个强 C–O–C 带（`1213.71 / 0.8502`、`1011.50 / 0.9251`）正好落在酯的 `[1150, 1250]` 与 `[1000, 1125]` 窗内。
     - `carbonyl_type[1]` **没有排除** `1770–1870 cm^-1` 存在更强或耦合高羰基（`1797.15 / 0.8720`）的情形。因此工具把酸酐双羰基的低频支 + 酸酐 C–O–C 错读为 `Ester candidate`（高置信）。
- **与 round2 对照**：round2 含 `fb_methyl_isobutyrate`（`ester = found`，正确），未测 `anhydride`；本条暴露了 R4 对 `anhydride`（D2 正对照）覆盖仍严重不足，且导致了全轮唯一的 `OVER-CLAIM`。

---

### 3.5 `fb_hexanoyl_chloride`（己酰氯，预期 `acid_halide` → 实际 `indeterminate`）

- **相态 / 点数**：`gas`，`825` 点，`DELTAX=4.0`，`ABSORBANCE`，`550.00–3846.00 cm^-1`，吸收度 `0.00000–0.01900`（弱气体池吸收，总跨度仅 `0.019`）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（6 条）：
1. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2882, 2942 cm^-1)`
2. `[low] (alkyne type) Possible C#C absorption near 2120 cm^-1; no band detected in the terminal C-H window. This band alone cannot establish an alkyne (Mayo Ch. 4 I.A).`
3. `[high] (overtone check) Band at 1810 cm^-1: the overtone of the terminal =CH2 wag of a vinyl: 2 x 910 = 1820 cm^-1 (Ch. 3 III.B.5)`
4. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
5. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`
6. `[advisory] (missing C=C stretch) Trans wag at 962 cm^-1; C=C stretch at 1630-1680 cm^-1 not resolved. No cause established.`

`check_expected("acid_halide")`：`status = "indeterminate"`，`evidence = []`，`overlapped = [{"wavenumber": 1810.0, "name": "C=O stretch (carbonyl)", "relative": 1.0, "needs_also": []}]`，`missing = []`。

#### (b) 实测谱带（全 13 峰中主要峰）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `prominence` | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 说明 |
|---:|---:|---:|---:|---|---|---|
| `2942.00`, `2882.00` | `0.5555`, `0.2561` | `0.01039`, `0.00084` | `128`, `16` | `True` | `58.2`, `29.1` | 脂肪 `sp3 C-H` 伸缩 |
| `2122.00` | `0.2207` | `0.00395` | `64.0` | `True` | `35.4` | 未知弱带（A ≈ 0.0042，极低总吸收下的杂峰/合频） |
| `1810.00` | `1.0000` | `0.01884` | `256.0` | `True` | `39.3` | **酰氯 C=O 伸缩（全谱最强峰）** |
| `1462.00` | `0.0969` | `0.00168` | `32.0` | `True` | `47.2` | `CH2/CH3` 弯曲 |
| `1122.00` | `0.0894` | `0.00087` | `16.0` | `True` | `36.7` | 酰氯骨架 C–C / C–O 区弱峰 |
| `962.00` | `0.2524` | `0.00464` | `64.0` | `True` | `132.6` | 宽带（C–C/C–Cl 耦合区） |
| `922.00` | `0.1991` | `0.00051` | `8.0` | **`False`** | `25.8` | 962 cm⁻¹ 宽带侧翼肩峰（未过噪声！） |
| `730.00`, `686.00`, `568.15` | `0.1394`, `0.1112`, `0.1423` | `0.00058–0.00229` | `8–32` | `True` | `38.8–80.0` | 长链 `CH2` 摇摆与 C–Cl 区 |

（其余峰：`3602.00/0.0337 (above=False)`, `1198.00/0.0240 (above=False)`。）

#### (c) 缺陷 vs 物理限制判定

- **`acid_halide` 最终定级 `indeterminate`（非 `found`）是正确的物理边界，但中间推理过程有严重工具缺陷**：
  1. **D2 正确之处**：`1810.00` + `1122.00` 未再触发 `anhydride = found`，D2 成功阻断了酰氯误判酸酐。
  2. **严重工具缺陷——`oop_overtone` 误杀全谱最强 C=O 峰**：`1810.00` 是全谱最强吸收（`rel = 1.0000`, `prom = 0.01884`, `nm = 256`），而 `922.00` 只是 `962` 宽带上的肩峰（`rel = 0.1991`, `prom = 0.00051`, **`above_noise = False`**）。然而 `kb.lookup(..., category="overtone")` 只检查了 `requires_min_relative: 0.15`，既不检查 `above_noise`，也不检查倍频不可能比基频强 5 倍（显著度强 37 倍），导致 `overtones[1810.0]` 成立！
  3. **后果**：(a) 工具给出一条 **`[high] overtone check`** 错误断言 `1810 cm^-1` 是乙烯基 `=CH2` 倍频；(b) `carbonyl_type[10]`（`Possible acid halide`）因带有 `"no_overtone": true` 被屏蔽，本来按 R4 设计（`ROUND4-FIX-NOTES.md` 第 40 行）应报 `acid_halide = possible`（低置信候选并提示独立卤素检验），结果被迫跌落至无任何羰基候选的 `indeterminate`（注意我们在池扫描中也观测到 `fb_butyric_anhydride` 的 `1822 / 0.494` 因同样 `922 / 0.202` 被 `oop_overtone` 误杀）。
- **与 round2 对照**：round2 未测 `acid_halide`；与 round3 `fb_octanoyl_chloride`（误报 `anhydride = found`）相比，消除了 `anhydride` 过度断言，但暴露出 `oop_overtone` 误杀真高羰基的问题。

---

### 3.6 `fb_cyclopentene`（环戊烯，预期 `alkene` → 实际 `band`）

- **相态 / 点数**：`gas`，`825` 点，`DELTAX=4.0`，`ABSORBANCE`，`550.00–3846.00 cm^-1`，吸收度 `0.00000–0.01800`（弱气体池吸收，但关键带信噪比 `16–512×` 噪声）。

#### (a) 工具原话（Findings 与 `check_expected`）

`findings`（4 条）：
1. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2873.72, 2914, 2938, 2962, 3066 cm^-1)`
2. `[high] (hybridisation) Bands above 3000 (3066 cm^-1) and below 3000 (2962, 2938, 2914, 2873.72 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).`
3. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
4. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`

`check_expected("alkene")`：`status = "band"`，`evidence = [3066.0 sp2 C-H stretch (0.2976), 898.0 =CH2 wag (0.0885)]`，`overlapped = [694.0 cis C-H wag (0.3662), 678.0 cis C-H wag (0.1992)]`，`missing = []`。

#### (b) 实测谱带（全 15 峰中核心带）

| 波数 (cm⁻¹) | 相对高度 (`rel`) | `prominence` | `noise_multiple` | `above_noise` | FWHM (cm⁻¹) | 归属 |
|---:|---:|---:|---:|---|---|---|
| `3066.00` | `0.2976` | `0.00387` | `128.0` | `True` | `50.5` | `sp2 C-H stretch`（环内 `=C-H` 伸缩，实测明确） |
| `2962.00`, `2914.00`, `2873.72` | `1.0000`, `0.7361`, `0.5706` | `0.01800`, `0.00101`, `0.00096` | `32–512` | `True` | `75–81` | 环戊烷骨架 `sp3 C-H` |
| **`1618.00`** | **`0.0455`** | `0.00081` | **`16.0`** | **`True`** | `54.4` | **环戊烯环张力位移后的 C=C 伸缩**（被知识库漏掉） |
| `1446.00` | `0.0431` | `0.00073` | `16.0` | `True` | `51.5` | `CH2` 剪式弯曲 |
| `1046.00` | `0.1208` | `0.00213` | `64.0` | `True` | `16.1` | 环骨架模式 |
| `898.00` | `0.0885` | `0.00150` | `32.0` | `True` | `46.9` | 环 `CH2` 摇摆（撞入 `=CH2` 乙烯基/偏二乙烯基 wag 窗） |
| **`694.00`** | **`0.3662`** | `0.00636` | **`128.0`** | **`True`** | `None` | **强 cis `=C-H` 面外弯曲**（在 `assign_bands` 中输给了 `arom_pucker`） |

（其余峰：`2938.00/0.8522 (above=False)`, `1350.00/0.0321 (False)`, `1290.00/0.0328 (False)`, `1210.00/0.0415 (True)`, `678.00/0.1992 (False)`, `594.00/0.0909 (True)`。）

#### (c) 缺陷 vs 物理限制判定

- **工具缺陷（知识库窗口未包含张力五元环烯烃 C=C 下移）**：
  - 谱图质量足够：虽最大吸收度仅 `0.018`，但**全部三条关键带均清晰高于噪声**——`3066.00` (`rel=0.2976`, `nm=128`)、`1618.00` (`rel=0.0455`, `nm=16`)、`694.00` (`rel=0.3662`, `nm=128`)。
  - 按标准红外物理（Mayo Ch. 3 II.B）：环戊烯因环角张力降低 $C=C$ 耦合与力常数，顺式 $C=C$ 伸缩由常规 `1660–1630 cm^-1` 下移到 **`~1614–1618 cm^-1`**（六元环环己烯在 ~1652，五元环环戊烯在 ~1614）。
  - 但工具的 `cc_stretch` 范围、`interpret.py` 第 1166 行（`1630–1680` ± `tol=6` → 下限 `1624`）以及 `require_c_c`（第 108 行）硬编码了 `1630–1680`，`1618.00` 刚好差 `6 cm^-1` 被挡在门外，所以整条谱甚至没有生成任何 `alkene` finding（`possible` 也没有）。
  - 注意：`CANDIDATES.tsv` 将该样本标注为“正对照：验证 D1 弱带门槛不会打掉真实弱 C=C 烯烃”。它实际连 D1 的门槛都没进入——在窗口边界就先被 `1630–1680` 刷掉了；即便打开到 `1610–1680`，`898.00 (0.0885)` 与 `694.00 (0.3662)` 还会产生竞争取代型（`ambiguous = True`），仍须结构性处理。
- **与 round2 对照**：round2 唯一 `alkene` 样本 `fb_1_methylcyclohexene` 也为 `band`（但它是无 `sp2 C-H`、且气相四取代/三取代 C=C 未分辨）；本条 `fb_cyclopentene` 既有强 `3066` 又有清晰 `1618` 与强 `694`，却仍停在 `band`，两者性质不同（1-甲基环己烯未见 1650 峰，`fb_cyclopentene` 见峰但窗口漏收）。

---

## 四、全 20 类别扫描与过度断言核查

### 4.1 过度断言（`EXTRA`、`found` 级）

- **总过度断言数**：**1 例**
  - **`fb_benzoic_anhydride` → `ester = found`**（期望为 `anhydride, aromatic`）。
  - 触发链：`carbonyl_type[1]`（`bands: [[1755, 1735], [1150, 1250], [1000, 1125]]`, `min_relative: 0.25`, `partner_min_relative: [0.3, 0.15]`）匹配了苯甲酸酐的低频羰基 `1732.11 (0.6937)` 与两个 C–O 峰 `1213.71 (0.8502)`、`1011.50 (0.9251)`，给出 `high` 置信度 `Ester candidate`。规则未检查是否存在更高频强耦合羰基（`1797.15 / 0.8720`）。

### 4.2 非 `found` 的低置信疑似 (`possible`) 与无类别高置信错误（一并记录以供审核）

- `fb_decamethylcyclopentasiloxane` → `ether = possible`（`Ether candidate`, `low`：`1076.85 + 2964.52`，与 `Si-O-Si` 重合）；另有一条归类为 `strength and shape` 的 `high` finding 提示 `1076.85, 1260.17` 符合 `C-F`。
- `fb_benzoic_anhydride` → `ketone = possible`（`ester / ketone overlap` + `conjugated ketone` `1695.40`, `low`）。
- `fb_hexanoyl_chloride` → 有一条不挂 expected class 的 **`high` 置信误判**：`[high] (overtone check) Band at 1810 cm^-1: the overtone of the terminal =CH2 wag of a vinyl: 2 x 910 = 1820 cm^-1`，以及 `alkyne type` `low`（`2122 cm^-1`）。

### 4.3 立场类与第 4 轮重点修复项核验

| 核查项 | 结果 | 依据 |
|---|---|---|
| `alkyl_halide` 立场 | **无过度断言** | `fb_bromobenzene` 为 `indeterminate`，仅在 advisory 中说明 IR 单独不能确立 Cl/Br/I |
| `phosphorus` 立场 | **无过度断言** | 全部 6 谱均为 `indeterminate` |
| D1 弱线门槛（腈/芳卤/饱和硅氧烷） | **通过（3/3 无过度断言）** | `fb_nonanenitrile` (`alkene=overlapped`)、`fb_bromobenzene` (`alkene=band`)、`fb_decamethylcyclopentasiloxane` (`aromatic=overlapped`) 均未重演 round3 池的假阳性 |
| D2 酸酐 vs 酰氯 | **部分失败（1/2 通过）** | 反对照 `fb_hexanoyl_chloride` 成功排除 `anhydride`（但 1810 被过强倍频规则误杀导致连 `possible` 都没有）；正对照 `fb_benzoic_anhydride` **漏判 `anhydride=band` 且误判 `ester=found`** |
| D3 六类覆盖 | **硅氧烷成功，其余暴露新缺口** | `silicon=found`；`acid_halide=indeterminate`（立场正确但推理链被 `oop_overtone` 干扰）；`nitrile=band`（单腈永不能 `found` 且 0.03 挡住长链腈）；`anhydride=band`（共轭开链规则漏掉苯甲酸酐）；`nitro/sulfur` 本轮 6 谱未包含（注：本轮 6 谱由 `CANDIDATES.tsv` 固定，无 nitro 与 sulfur 样本） |

---

## 五、与 round2 的对照

1. **`check_round.py round4 --against round2` 同规则比较**：
   - `improved 0, regressed 0`：在同一套 `f3af8ec` 规则下，round2 原 6 条谱的判定全部保持不变（与 `ROUND4-FIX-NOTES.md` 一致：5 `found` + 1 `band`，0 过度断言）。
2. **盲测成绩纵向对比**：
   - **round2（已知修复的靶向验收集，6 谱 6 判定）**：`5/6 found (83%)`，`0` 过度断言。
   - **round4（跨 6 个不同主类别的未见多样化盲测集，6 谱 8 判定）**：`3/8 found (37.5%)`，`3/8 band (37.5%)`，`2/8 indeterminate (25.0%)`，`1` 过度断言（`fb_benzoic_anhydride -> ester`）。
   - **变化含义**：round4 的确认率下降不是因为 round2 退化，而是因为 round4 离开了 round2 已充分打磨的端炔/伯胺/环醇/简单酯，去测试了工具仍未完整建模或存在规则缝隙的类别（长链脂肪腈、芳香共轭开链酸酐、张力环烯烃、酰氯），直接暴露了跨类别泛化的真实短板。
