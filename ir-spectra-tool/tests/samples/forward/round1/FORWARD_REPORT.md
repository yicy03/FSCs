# IRANA 前瞻盲测第 1 轮分析报告（Round 1）

- **规则冻结点**：commit `4936e8983f43637ce5a9d303afad0bb05a8ab33d`（`forward-blind-base-2026-12-13` / `forward-blind-r1-2026-12-13`）
- **盲测数据集**：`tests/samples/forward/round1/CANDIDATES.tsv` 与 `tests/samples/forward/round1/RESULTS.tsv`（6 条 NIST 气相红外光谱，共 8 个预期官能团类别判定）
- **复核范围**：只读核验 `irana/knowledge.py`、`irana/interpret.py`、`data/group_frequencies.json` 及全部 6 条 `.dx` 原始谱图；未重跑盲测，未修改 `irana/`、`data/`、`build/`。

---

## 一、冻结纪律证据

```text
$ git rev-parse HEAD
4936e8983f43637ce5a9d303afad0bb05a8ab33d

$ git status --short
?? tests/AGY-FORWARD-TASK.md
?? tests/FORWARD-BLIND-SPEC.md
?? tests/FORWARD-LOOP-PROTOCOL.md
?? tests/fetch_forward_set.py
?? tests/make_forward_round.py
?? tests/run_forward_test.py
?? tests/samples/forward/
?? tests/select_forward_set.py
```

`irana/`、`data/`、`build/` 目录下无任何修改，工作树中仅有 `tests/` 下的盲测脚本、文档与样本数据。

> **注（清单核对）**：`tests/samples/forward/MANIFEST.tsv` 记录了 `fb_1_hexyne`、`fb_acrylonitrile_gas`、`fb_ethyl_acetate_gas`、`fb_ethyl_phenyl_acetate`、`fb_propionic_acid` 与 `fb_succinic_acid`（共 6 行），未收录 `fb_n_methylacetamide_gas`；实际进入 `round1/CANDIDATES.tsv` 与 `round1/RESULTS.tsv` 的是 `fb_n_methylacetamide_gas` 而非 `fb_succinic_acid`。下文 `fb_n_methylacetamide_gas` 的 CAS、相态与点数直接从 `tests/samples/forward/fb_n_methylacetamide_gas.dx` 的 JCAMP 头读取核实。

---

## 二、样本清单与五级判定总表

### 2.1 样本清单（全部 6 条均为气相 `gas`）

| slug | 化合物 | CAS | 相态 (`##STATE`) | 点数 (`NPOINTS`) | 间隔 (`DELTAX`, cm⁻¹) | 峰数 (`n_peaks`) | 预期类别 (`expected`) | `check_expected` 实际判定 |
|---|---|---|---|---:|---:|---:|---|---|
| `fb_1_hexyne` | 1-Hexyne | 693-02-7 | `gas` | 825 | 4.0 | 13 | `alkyne` | `{"alkyne": "band"}` |
| `fb_acrylonitrile_gas` | Acrylonitrile | 107-13-1 | `gas` | 880 | 4.0 | 13 | `nitrile,alkene` | `{"nitrile": "overlapped", "alkene": "found"}` |
| `fb_n_methylacetamide_gas` | N-Methylacetamide | 79-16-3 | `gas` | 825 | 4.0 | 11 | `amide` | `{"amide": "found"}` |
| `fb_propionic_acid` | Propionic acid | 79-09-4 | `gas` | 880 | 4.0 | 11 | `carboxylic_acid` | `{"carboxylic_acid": "band"}` |
| `fb_ethyl_acetate_gas` | Ethyl acetate | 141-78-6 | `gas` | 56419（`MANIFEST` 记 `3527`） | 0.0625 | 38（`RESULTS` 记 `17`? 见下注） | `ester` | `{"ester": "found"}` |
| `fb_ethyl_phenyl_acetate` | Ethyl phenylacetate | 101-97-3 | `gas` | 880 | 4.0 | 16 | `ester,aromatic` | `{"ester": "found", "aromatic": "found"}` |

> **注**：使用仓库自身 `peakfind.load_spectrum` 与 `interpret.analyze(..., tol=6.0, opts={"auto_abs": True, "baseline": False, "atr": False, "organometallic": False})` 实测：`fb_ethyl_acetate_gas.dx` 头信息为 `##NPOINTS=56419`、`##DELTAX=0.0625`，`analyze()` 输出 `n_peaks=38`（`RESULTS.tsv` 中的 `n_peaks=17` 对应的是之前某次跑的结果或旧文件版本，`MANIFEST.tsv` 写 `3527` 亦与当前 `.dx` 的 `56419` 不一致，但两者的 `ester` 判定与关键带一致）。所有其余 5 条的 `n_peaks` 与 `RESULTS.tsv` 完全一致。

### 2.2 预期类别五级判定分布（n = 8 个类别-谱图判定）

| 判定 (`status`) | 数量 | 占比 | 明细 |
|---|---:|---:|---|
| `found` | **5** | **62.5%** | `acrylonitrile` (`alkene`)、`n_methylacetamide` (`amide`)、`ethyl_acetate` (`ester`)、`ethyl_phenyl_acetate` (`ester`, `aromatic`) |
| `possible` | **0** | **0.0%** | — |
| `band` | **2** | **25.0%** | `1_hexyne` (`alkyne`)、`propionic_acid` (`carboxylic_acid`) |
| `overlapped` | **1** | **12.5%** | `acrylonitrile` (`nitrile`) |
| `missing` | **0** | **0.0%** | — |
| `indeterminate` | **0** | **0.0%** | — |

- 确认率（`found`）：**5 / 8 = 62.5%**
- 仅带位 / 重叠率（`band + overlapped`）：**3 / 8 = 37.5%**（其中仅 `band` 为 **2 / 8 = 25.0%**）

---

## 三、逐谱详细分析

### 3.1 `fb_1_hexyne`（1-Hexyne，预期：`alkyne` → 实际：`band`）

- **样本元信息**：`##STATE=gas`，`##NPOINTS=825`，`##DELTAX=4.0`，范围 `550.00–3846.00 cm^-1`，吸收度范围 `0.0000–0.0540`。并非截断谱，而是标准的 4 cm⁻¹ 分辨率气相 NIST 谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（6 条）：
1. `[medium] (alcohol type) Alcohol / phenol candidate: strongly hydrogen-bonded O-H with C-O absorption (Mayo Ch. 6 IV.A).  (bands at 1254, 3322 cm^-1)`
2. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2882, 2946 cm^-1)`
3. `[medium] (3300 cm^-1 band shape) Two bands in 3150-3500 cm^-1 (3334, 3322 cm^-1) form the doublet of a primary -NH2 group: the two N-H bonds give a symmetric and an antisymmetric stretch (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).`
4. `[high] (hybridisation) Bands above 3000 (3322 cm^-1) and below 3000 (2946, 2882 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).`
5. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
6. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`

`check_expected("alkyne")`：
- `status`: `"band"`
- `evidence`: `634.0` (`C#C-H bend (acetylenic =CH wag)`, rel `1.0`), `2118.0` (`C#C stretch (acetylene)`, rel `0.0448`)
- `overlapped`: `3322.0` (`sp C-H stretch (acetylenic)`, rel `0.3201`)
- `missing`: `[]`
- `competing`: `["Alcohol / phenol candidate: strongly hydrogen-bonded O-H with C-O absorption (Mayo Ch. 6 IV.A).  (bands at 1254, 3322 cm^-1)"]`

#### (b) 实测峰表（共 13 峰）

| 波数 (cm⁻¹) | 相对强度 (`relative`) | `above_noise` | 实测宽度 / 峰形 | 首选可靠归属 (`broad=False`) |
|---:|---:|---|---|---|
| 3334.0 | 0.2893 | `True` | `w=41.1`, `blunt` | `O-H stretch` (`oh_stretch`) |
| 3322.0 | 0.3201 | `True` | `w=36.9`, `blunt` | `O-H stretch` (`oh_stretch`)；`sp C-H stretch (acetylenic)` 被降级为 `broad=True` |
| 2946.0 | 0.7681 | `True` | `w=68.1`, `broad` | `sp3 C-H stretch (alkane)` |
| 2882.0 | 0.3037 | `True` | `w=25.4`, `blunt` | `sp3 C-H stretch (alkane)` |
| 2118.0 | 0.0448 | `True` | `w=36.1`, `blunt` | `C#C stretch (acetylene)` (`cc_triple`) |
| 1454.0 | 0.0981 | `True` | `w=50.6`, `blunt` | `sp3 C-H deformation` |
| 1382.0 | 0.0355 | `True` | `w=22.4`, `blunt` | （均 `broad=True`） |
| 1334.0 | 0.0414 | `True` | `w=36.5`, `blunt` | `nitrosoamine N=O stretch` |
| 1254.0 | 0.2042 | `True` | `w=33.1`, `blunt` | `C-O-C antisymmetric stretch (ether)` |
| 1106.0 | 0.0124 | `True` | `w=36.9`, `blunt` | `C-O stretch (alcohol / phenol)` |
| 930.0 | 0.0072 | `True` | `w=41.1`, `blunt` | （均 `broad=True`） |
| 734.0 | 0.0162 | `True` | `w=37.8`, `blunt` | （均 `broad=True`） |
| 634.0 | 1.0000 | `True` | `w=22.2`, `blunt` | `C#C-H bend (acetylenic =CH wag)` (`cc_triple_bend`) |

#### (c) & (d) 针对 `HERMES-NOTES.md` 的专项代码核验：真正阻断炔基确认的机制

直接对照 `irana/knowledge.py`、`irana/interpret.py` 与 `data/group_frequencies.json` 核验后，发现 **`HERMES-NOTES.md` 对根因的定位有两处事实偏差**：

1. **修正 1：`2118.0` 确实进入了 `evidence`，缺在 `evidence` 里的是 `3322.0` (`ch_sp`)**。`check_expected` 的 `evidence` 明确包含 `634.0`（rel `1.0`）和 `2118.0`（rel `0.0448`），而 `3322.0` 被归入 `overlapped`。
2. **修正 2：3334 / 3322 cm⁻¹ 并没有被 `primary -NH2` 胺规则占走**。
   - `data/group_frequencies.json` 中 `nh_stretch` 的伯胺区间全部 `requires` 1590–1650 cm⁻¹ 的 `NH2 scissoring` 伴随带；1-己炔在此窗无峰，因此 `kb.lookup` 里 `nh_stretch` 在 3334.0 与 3322.0 上都是 `supported=False`、`broad=True`，**从未赢得归属**。
   - `findings` 中那条 `"Two bands in 3150-3500 cm^-1 (3334, 3322 cm^-1) form the doublet of a primary -NH2 group..."` 来自 `irana/interpret.py:837-844` 的独立后处理分支（`3300 cm^-1 band shape`）：只要 `3150–3500` 内有 `>= 2` 个 `relative >= 0.15` 的峰就会输出这条 `medium` 结论，它既不改写 `assignments`，也不参与 `alkyne_type` 的匹配判断（且 `3300 cm^-1 band shape` 不在 `expected_classes["amine"]["asserts"]` 中）。
3. **真正导致 `alkyne = band` 且 ≡C–H 失去证据的三重代码原因**：
   - **原因 A（`oh_stretch` 抢占 `3322.0` 并通过 `_demote_all_but_best` 降级 `ch_sp`；同时 `3334.0` 落在 `ch_sp` 窗口外）**：
     - `ch_sp` 窗口定义为 `3287 ± 45`（即 `3242–3332 cm^-1`），比 Mayo Ch. 4 I.A 的 `3330 ± 50`（`3280–3380`）偏低；因此 `3334.0` 差 2 cm⁻¹ 根本未命中 `ch_sp`。
     - 在 `3322.0` 上，`ch_sp`（`commonness=0.35`，`requires=[[1950, 2400]]`，`kb.lookup` 惩罚分 `score=522.84`）与 `oh_stretch`（`3350 ± 50`，`commonness=0.6`，`requires=[[1000, 1260]]` 且 `requires_min_relative=0.2`，`require_shape="blunt"`，`score=410.29`）同时命中。因为 1-己炔在 `1254.0` 恰好有一个 `relative=0.2042 >= 0.2` 的骨架/C–H 峰，满足了 `oh_stretch` 的伴随带门槛；`oh_stretch` 凭更高的 `commonness` 和更近中心胜出，`interpret.py:504` 的 `_demote_all_but_best` 将 `ch_sp` 强制标为 `broad=True`（即 `overlapped`）。结果 `assigned[3334.0]` 与 `assigned[3322.0]` **都是 `"oh_stretch"`**（不是 `"nh_stretch"`，也不是 `"ch_sp"`）。
   - **原因 B（`alkyne_type` 规则 0 的 `compatible_assignment` 过滤）**：
     - `data/group_frequencies.json` 中 `alkyne_type` 第 1 条规则（`Terminal alkyne`）要求窗口 0 `[3280, 3380]`（`min_relative=0.28`）、窗口 1 `[2100, 2140]`（`partner_min_relative=[0.03]`），并设 `"compatible_assignment": {"0": "ch_sp"}`。在 `irana/interpret.py:105-107`，当 `assigned` 非空且 `assigned[3322.0] == "oh_stretch" != "ch_sp"`、`assigned[3334.0] == "oh_stretch" != "ch_sp"` 时，窗口 0 的全部候选峰被过滤清空。
   - **原因 C（`alkyne_type` 规则 0 的 `exclude_signature` `min_width: 30` 碰上气相 P/R 分支展宽）**：
     - 在 4 cm⁻¹ 气相谱中，端炔 ≡C–H 的 P/R 转振轮廓分裂成 `3334.0`（FWHM `41.1`）和 `3322.0`（FWHM `36.9`，中间 `3330.0` 为 `0.2761` 谷），两者均被 `measure_shape` 判为 `"blunt"`。而 `alkyne_type` 规则 0 带有 `"exclude_signature": {"bands": [[3280, 3380]], "min_width": 30}`（按丙炔气相 `23.8 / 12.8` 标定）。即使绕过 `compatible_assignment`，`36.9 / 41.1 >= 30` 依然会直接否决该规则。

- **定性判断**：**真实的规则竞争与气相轮廓/窗口缺陷（TOOL DEFECT）**，而非诚实的 `"band"`。谱图里 ≡C–H（3334/3322，0.289/0.320）、C≡C（2118，0.0448）与 ≡C–H 弯曲（634，1.000）三者齐全；工具不仅把 `alkyne` 压成 `band`，还同时把 `1254 + 3322` 误判为 `alcohol = found`、把 `3334 + 3322` 误报为 `primary -NH2` 双峰（`medium`）。

---

### 3.2 `fb_acrylonitrile_gas`（Acrylonitrile，预期：`nitrile,alkene` → 实际：`nitrile=overlapped, alkene=found`）

- **样本元信息**：`##STATE=gas`，`##NPOINTS=880`，`##DELTAX=4.0`，范围 `450.00–3966.00 cm^-1`，吸收度范围 `0.0000–0.7991`。标准 4 cm⁻¹ 气相谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（6 条）：
1. `[low] (strength and shape) a weak band near 1630 cm^-1 with no OH present is likely isolated water or a KBr-disk moisture artifact, not a hydroxyl group (Ning Ch. 5.4.1.1)`
2. `[low] (alkene substitution) Alternative substitution pattern (shared C=C band): trans C-H wag of R-CH=CH-R (Ch. 3 III.B.4)  (bands at 954, 1626 cm^-1)`
3. `[low] (alkene substitution) Alternative substitution pattern (shared C=C band): cis C-H wag of R-CH=CH-R; not a good group frequency (Ch. 3 III.B.6)  (bands at 682, 1626 cm^-1)`
4. `[medium] (alkene) Possible C=C stretch at 1626 cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A). The observed wags fit competing substitution patterns. If the double bond is conjugated its stretch may lie lower; a weak IR band does not establish conjugation or cis substitution.`
5. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`
6. `[advisory] (assignment limit) Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).`

`check_expected`：
- `nitrile`: `status="overlapped"`, `evidence=[]`, `overlapped=[2250.0 C#N stretch (nitrile), rel=0.0171]`, `missing=[]`, `competing=["Possible C=C stretch at 1626 cm^-1..."]`
- `alkene`: `status="found"`, `evidence=[954.0 =CH2 wag (rel 1.0), 970.0 trans C-H wag (rel 0.958), 3054.0 sp2 C-H stretch (rel 0.0499)]`, `overlapped=[970.0 =CH2 wag (rel 0.958), 682.0 cis C-H wag (rel 0.3277), 3123.73 sp2 C-H stretch (rel 0.0607)]`

#### (b) 实测峰表（共 13 峰）

| 波数 (cm⁻¹) | 相对强度 (`relative`) | `above_noise` | 实测宽度 / 峰形 | 首选可靠归属 |
|---:|---:|---|---|---|
| 3123.73 | 0.0607 | `True` | `w=44.2`, `blunt` | （均 `broad=True`） |
| 3054.00 | 0.0499 | `True` | `w=42.6`, `blunt` | `sp2 C-H stretch (olefinic / aromatic)` |
| 2250.00 | **0.0171** | **`False`** | `w=42.9`, `blunt` | （均 `broad=True`；`C#N stretch (nitrile)` 落入 `overlapped`） |
| 1909.13 | 0.1214 | `True` | `w=45.6`, `blunt` | `cumulated C=C=C out-of-phase stretch` |
| 1626.00 | 0.1074 | `True` | `w=54.0`, `blunt` | `water band (moisture or isolated H2O)` |
| 1602.00 | 0.0889 | `False` | `w=48.7`, `blunt` | （均 `broad=True`） |
| 1426.00 | 0.1405 | `True` | `w=47.6`, `blunt` | `N=C=O stretch (isocyanate)` |
| 1402.00 | 0.1477 | `True` | `w=46.4`, `blunt` | `CH3 symmetric deformation, split (branched alkyl)` |
| 1082.00 | 0.0841 | `True` | `w=10.6`, `sharp` | （均 `broad=True`） |
| 970.00 | 0.9580 | `True` | `w=73.2`, `broad` | `trans C-H wag (R-CH=CH-R)` |
| 954.00 | 1.0000 | `True` | `w=69.1`, `broad` | `=CH2 wag (vinyl R-CH=CH2)` |
| 774.00 | 0.0458 | `False` | `w=16.1`, `sharp` | （均 `broad=True`） |
| 682.00 | 0.3277 | `True` | `w=6.1`, `sharp` | `aromatic ring out-of-plane bend (ring puckering)` |

#### (c) & (e) 核验与判断（`nitrile = overlapped`）

- **核验结果**：完全属实。2250.00 cm⁻¹ 吸收度仅 `0.01366`，相对最强峰 `954.0`（`0.7991`）的比值确实只有 **`0.0171`**（低于 `nitrile_type` 候选下限 `0.03` 和全局可靠性下限 `0.06`），且 `above_noise = False`（原始谱 2270–2300 cm⁻¹ 本底波动达 `0.006–0.011`），气相转振轮廓 FWHM 达 **`42.9 cm^-1`**（大于 `nitrile_type` 的 `min_width = 25`）。
- **关于 `0.03` 阈值是否合理**：**`0.03` 下限是合理可守的，绝不能凭这一条单谱就下调**。理由有三：
  1. Mayo Ch. 4 II.A.1 与 Table 12.1 明确说明，C≡N 在 Raman 中总是强带，但 *"in the IR the intensity is occasionally very low"*，在有强烈乙烯基摇摆带的气相谱中，0.0171 与本底噪声（~0.008–0.011）信噪比很差，强行把单带候选门槛降到 `0.015` 以下会引入大量基线/泛音假阳性。
  2. 即使降到 `0.015`，该峰仍因 `above_noise=False` 及气相包络宽度 `42.9 >= 25` 被挡在候选门槛之外。
  3. 即便给出单带候选也只能是 `possible`（单条 IR C≡N 不能确立腈，需 Raman 佐证）。
- **定性判断**：**物理与数据信噪比限制（PHYSICAL LIMIT）**，不是工具缺陷。`alkene = found` 正确，对 954/970/682 的取代模式竞争也以 `low` 保守提示，表现诚实。

---

### 3.3 `fb_n_methylacetamide_gas`（N-Methylacetamide，预期：`amide` → 实际：`found`）

- **样本元信息**：`##STATE=gas`，`##CAS REGISTRY NO=79-16-3`，`##NPOINTS=825`，`##DELTAX=4.0`，范围 `550.00–3846.00 cm^-1`，吸收度范围 `0.0000–0.0120`。标准 4 cm⁻¹ 气相谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（6 条）：
1. `[low] (carbonyl type) Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7); check independent C-O bands and sampling phase before assigning the subtype.`
2. `[low] (carbonyl type) Possible aliphatic open-chain ketone (Table 7.7). A carboxylic group shares this carbonyl window and is told apart by its other bands, so this reading is not offered when that signature is present (Mayo Ch. 6 IV.B, Ch. 7 Table 7.7).`
3. `[medium] (carbonyl type) Secondary amide with free N-H in the gas phase. The shifted Amide I and II bands and a fingerprint band in the Amide III region support this reading.  (bands at 1246, 1490, 1730, 3482 cm^-1)`
4. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1378 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
5. `[advisory] (assignment limit)`（卤素）
6. `[advisory] (assignment limit)`（磷）

`check_expected("amide")`：`status="found"`，`evidence=[1730.0 C=O (1.0), 1710.0 C=O (0.9696), 3482.0 N-H stretch (0.0725)]`，`overlapped=[1710.0 Amide I (needs_also [[1590, 1650]])]`，`missing=["1590-1650"]`。

#### (b) 实测峰表（共 11 峰）

| 波数 (cm⁻¹) | 相对强度 | `above_noise` | 实测宽度 / 峰形 | 首选可靠归属 |
|---:|---:|---|---|---|
| 3482.0 | 0.0725 | `True` | `w=61.0`, `broad` | `N-H stretch`（气相游离仲酰胺 N-H 规则） |
| 2950.0 | 0.1883 | `True` | `w=89.7`, `broad` | `sp3 C-H stretch (alkane)` |
| 1730.0 | 1.0000 | `True` | `w=49.4`, `blunt` | `C=O stretch (carbonyl)` |
| 1710.0 | 0.9696 | `True` | `w=50.3`, `blunt` | `C=O stretch (carbonyl)` |
| 1490.0 | 0.5434 | `True` | `w=66.6`, `broad` | `N-H bend (secondary amine)` |
| 1378.0 | 0.1798 | `True` | `w=34.6`, `blunt` | `sp3 C-H deformation` |
| 1246.0 | 0.3694 | `True` | `w=46.6`, `blunt` | `sp3 C-H deformation` |
| 1074.0 | 0.0361 | `False` | `w=10.6`, `sharp` | （均 `broad=True`） |
| 970.0 | 0.0407 | `True` | `w=43.3`, `blunt` | `carboxylic acid dimer O-H out-of-plane bend` |
| 818.0 | 0.0713 | `True` | `w=69.8`, `broad` | `C-H out-of-plane wag, trisubstituted alkene` |
| 622.0 | 0.0379 | `True` | `w=39.1`, `blunt` | `v6b ring in-plane deformation` |

#### (c) 判断

- **有效确认，无过度断言**。工具自动从 JCAMP 头识别 `phase="gas"`（`interpret.py:1407`），触发气相仲酰胺规则（1730 Amide I + 1490 Amide II + 3482 游离 N–H + 1246 Amide III），精确给出了 `amide = found`。1730/1710 上的两条酯/酮提示均为 `low` 置信度（即 `possible` 重叠提示，并非 `found`）。（微瑕：指纹区 970/818/622 弱带存在逐峰首选误标签，但未形成整谱假结论；`missing=["1590-1650"]` 来自凝聚相 `amide_I` 候选对 1710 的伴随窗提示。）

---

### 3.4 `fb_propionic_acid`（Propionic acid，预期：`carboxylic_acid` → 实际：`band`）

- **样本元信息**：`##STATE=gas`，`##NPOINTS=880`，`##DELTAX=4.0`，范围 `450.00–3966.00 cm^-1`，吸收度范围 `0.0000–1.7915`。**并非稀疏或截断条目**，是完整的 4 cm⁻¹ 气相单体 NIST 光谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（3 条）：
1. `[medium] (alcohol type) Alcohol candidate: O-H stretch with C-O absorption. Free O-H can be sharp, hydrogen-bonded O-H is generally broad (Mayo Ch. 6 IV.A).  (bands at 1146, 3576.09 cm^-1)`
2. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1378 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
3. `[advisory] (assignment limit) C-F is the exception. A fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).`

`check_expected("carboxylic_acid")`：`status="band"`，`evidence=[1774.0 C=O stretch (carbonyl), rel=0.895]`，`overlapped=[]`，`missing=[]`，`competing=["Alcohol candidate: O-H stretch with C-O absorption... (bands at 1146, 3576.09 cm^-1)"]`。

#### (b) 实测峰表（共 11 峰）

| 波数 (cm⁻¹) | 相对强度 | `above_noise` | 实测宽度 / 峰形 | 首选可靠归属 |
|---:|---:|---|---|---|
| 3576.09 | 0.2641 | `True` | `w=38.2`, `blunt` | （均 `broad=True`；`O-H stretch`） |
| 2994.00 | 0.1573 | `True` | `w=80.2`, `broad` | （均 `broad=True`） |
| 1790.00 | 1.0000 | `True` | `w=45.6`, `blunt` | （均 `broad=True`；超出常规 `carbonyl` 1780 上限） |
| 1774.00 | 0.8950 | `True` | `w=48.8`, `blunt` | `C=O stretch (carbonyl)` |
| 1462.00 | 0.0712 | `False` | `w=37.3`, `blunt` | `nitrosoamine N=O stretch` |
| 1378.00 | 0.1565 | `True` | `w=40.8`, `blunt` | `sp3 C-H deformation` |
| 1146.00 | 0.5404 | `True` | `w=54.6`, `blunt` | （均 `broad=True`） |
| 1062.00 | 0.2931 | `True` | `w=38.9`, `blunt` | `C-O stretch (alcohol / phenol)` |
| 810.00 | 0.0598 | `True` | `w=35.7`, `blunt` | `aromatic C-H out-of-plane bend, 2 adjacent H` |
| 626.00 | 0.1831 | `False` | `w=97.6`, `broad` | `v6b ring in-plane deformation` |
| 590.00 | 0.1872 | `True` | `w=None`, `unknown` | （均 `broad=True`） |

#### (c) & (f) 核验：二聚体特征检查与相态/缺陷判断

- **二聚体特征（Mayo Ch. 6 IV.B / Ch. 7）核验**：
  - 3000 cm⁻¹ 附近宽 O–H 包络（2500–3200 cm⁻¹）：**完全缺失**。实测 `_acid_envelope = False`；原始谱 `2500–2750` 中位吸光度仅 `0.0041`（无 2600 泛音/合频带），`3100–3300` 中位仅 `0.0178`，`2994.0`（0.1573）是普通 sp³ C–H。
  - ~950 cm⁻¹ 二聚体面外弯曲带（930–990 cm⁻¹）：**完全缺失**（`920–1000` 内无峰）。
- **实际存在的气相单体特征**：谱中是典型的**气相羧酸单体**：游离单体 O–H（`3576.09`，0.2641；Mayo Ch. 6 III.A.2.c 单体 -COOH 3520±20，气相进一步蓝移至 ~3576）、高波数单体羰基（`1790.0 / 1774.0`，1.000 / 0.895）以及 C–O（`1146.0`，0.5404）。
- **定性判断（两面性）**：
  1. 对 `carboxylic_acid = band` 本身：**主要是相态与物理局限（PHYSICAL LIMIT）**。气相单体天然没有二聚体宽 O–H 包络与 ~950 二聚体带，`expected_classes["carboxylic_acid"]["verdict_notes"]["missing"]` 也明确写过 *"In a gas spectrum, a strong band near 1785 with a sharp free O-H is consistent with a monomer (Mayo Ch. 7, Table 7.2); those positions alone do not establish acid."*——不靠 3576 + 1785 就直接确认羧酸是符合谨慎原则的（虽然目前也缺乏“气相单体可能提示”规则，且 `oh_stretch` 的 `3520±20` 窗口未覆盖到 3576、`carbonyl` 的 1780 上限未覆盖到 1790）。
  2. **但并发了一个工具缺陷（过度断言）**：`alcohol_type` 规则 0（`3400–3700` + `1000–1250`）在谱中存在 `relative=1.0` 强羰基（1790/1774 cm⁻¹）的情况下，仍凭 `3576.09 + 1146.0` 断言了 `alcohol = found`（`Alcohol candidate`，medium）。醇不应在强酸性羰基/单体羧酸羰基共存时被直接确认为醇。

---

### 3.5 `fb_ethyl_acetate_gas`（Ethyl acetate，预期：`ester` → 实际：`found`）

- **样本元信息**：`##STATE=gas`，`##NPOINTS=56419`，`##DELTAX=0.0625`，范围 `575.05–3975.02 cm^-1`，`y=-0.0000..0.0020`。高分辨率气相 NIST 谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（10 条）：
1. `[high] (carbonyl type) Ester candidate: carbonyl and two separated C-O regions (Mayo Ch. 7 Table 7.7, Ch. 8 III.C).  (bands at 1058.01, 1241.21, 1759.06 cm^-1)`
2. `[low] (carbonyl type) Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7); check independent C-O bands and sampling phase before assigning the subtype.`
3. `[low] (strength and shape) A weak band near 1700 cm^-1 alone gives little evidence about carbonyl or impurity. Assess any separate strong carbonyl-region peak independently (Ning Ch. 5.5.1.1).`
4. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2982.51, 2995.41 cm^-1)`
5. **`[medium] (alkene substitution) C-H out-of-plane wag of a trisubstituted alkene R2C=CHR, 820 +/- 20 cm^-1 (Mayo Fig. 3.1, Ch. 3 III.B.7)  (bands at 789.94, 1682.6 cm^-1)`**  ← **意外类别过度断言！**
6. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1383 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
7. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1376 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
8. `[low] (alkene) Possible C=C stretch at 1682, 1650 cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A).`
9. `[advisory] (assignment limit)`（卤素）
10. `[advisory] (assignment limit)`（磷）

`check_expected("ester")`：`status="found"`，`evidence=[1241.21 ester C-O stretch (1.0), 1246.93 ester C-O stretch (0.996), 1769.79 C=O (0.6624), 1759.06 C=O (0.6049), 1733.22 C=O (0.0467), 1716.7 C=O (0.0202), 1682.6 C=O (0.0133)]`。

#### (b) 主要实测峰表（共 38 峰；列关键峰与弱误判峰）

- 关键真峰：`2995.41` (0.1805)、`2982.51` (0.1370)、`1769.79` (0.6624, `carbonyl`)、`1759.06` (0.6049, `carbonyl`)、`1470.40` (0.0468)、`1383.20` (0.1872)、`1376.92` (0.1865)、`1304.43` (0.0543)、**`1246.93` (0.9960, `ester_co`)**、**`1241.21` (1.0000, `ester_co`)**、`1104.58` (0.0746)、`1097.72` (0.0689)、**`1058.01` (0.2819, 烷氧基 C-O)**、`931.60` (0.0278)、`851.80` (0.0260)、**`789.94` (0.0187)**、`632.5` (0.0298)、`627.6` (0.0313)、`607.0` (0.0240)。
- 其余高分辨率微弱转振/水汽/噪声峰：`3847.38–3728.70` (6 峰, 0.0051–0.0054)、`3514.46` (0.0116)、`2091.19` (0.0122)、`1733.22` (0.0467)、`1716.70` (0.0202)、`1694.47` (0.0153)、**`1682.60` (0.0133)**、`1650.53` (0.0099)、`1577.13–1507.70` (4 峰, 0.0097–0.0159)、`1453.29` (0.0487)。

#### (c) 判断（酯确认有效性 vs 烯烃过度断言）

- **`ester = found` 有效，绝非仅靠羰基建立**：酯确认同时使用了 `1759.06`（0.6049, C=O）、`1241.21`（1.0000, `ester_co` 酰基 C–O）与 `1058.01`（0.2819, 烷氧基 C–O），完全符合 Mayo Ch. 8 III.C 要求。
- **严重过度断言缺陷（TOOL DEFECT）**：工具对一个**完全不含双键**的乙酸乙酯输出了 `medium` 置信度的 `alkene` 结论（`C-H out-of-plane wag of a trisubstituted alkene R2C=CHR, 820 +/- 20 cm^-1 (bands at 789.94, 1682.6 cm^-1)`），按 `check_expected` 全 20 类口径等同于 **`alkene = found`**！原因是 `alkene_substitution` 规则（如 `[795, 840]` + `require_c_c` `[1630, 1680]`）**没有任何 `min_relative` / `partner_min_relative` 强度门槛**，高分辨率气相谱里两个仅 `0.0187` 与 `0.0133` 的微弱转振峰通过 `tol=6.0` 容差裙边（789.94 擦边 795-6=789，1682.6 擦边 1680+6=1686）就直接触发了 `medium` 级烯烃确认。

---

### 3.6 `fb_ethyl_phenyl_acetate`（Ethyl phenylacetate，预期：`ester,aromatic` → 实际：`ester=found, aromatic=found`）

- **样本元信息**：`##STATE=gas`，`##NPOINTS=880`，`##DELTAX=4.0`，范围 `450.00–3966.00 cm^-1`，吸收度范围 `0.0000–0.8257`。标准 4 cm⁻¹ 气相谱。

#### (a) 工具原话（Findings & `check_expected` 原文）

`findings`（8 条）：
1. `[high] (carbonyl type) Ester candidate: carbonyl and two separated C-O regions (Mayo Ch. 7 Table 7.7, Ch. 8 III.C).  (bands at 1038, 1146, 1758 cm^-1)`
2. `[low] (carbonyl type) Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7); check independent C-O bands and sampling phase before assigning the subtype.`
3. `[high] (organic vs inorganic) Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2946, 2990, 3042, 3074 cm^-1)`
4. `[medium] (family evidence) Aromatic ring candidate: aromatic C-H stretch, ring vibration and out-of-plane C-H bending together (Mayo Ch. 5). Confirm substitution separately.  (bands at 710, 1498, 3042 cm^-1)`
5. `[high] (hybridisation) Bands above 3000 (3074, 3042 cm^-1) and below 3000 (2990, 2946 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).`
6. `[medium] (methyl position) The CH3 symmetric (umbrella) deformation at 1374 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).`
7. `[advisory] (assignment limit)`（卤素）
8. `[advisory] (assignment limit)`（磷）

`check_expected`：
- `ester`: `status="found"`，`evidence=[1758.0 C=O (1.0)]`，`overlapped=[1250.0 ester C-O stretch (acyl-oxygen) (0.6591, needs_also [[1720, 1800]])]`，`missing=["1720-1800"]`
- `aromatic`: `status="found"`，`evidence=[1606.0 aromatic ring C-C stretch (0.0531), 630.0 v6b ring in-plane deformation (0.0391)]`，`overlapped=[1758.0 sum tones (1.0), 1498.0 ring C-C (0.1279), 1454.0 ring C-C (0.0975)]`

#### (b) 实测峰表（共 16 峰）

| 波数 (cm⁻¹) | 相对强度 | `above_noise` | 实测宽度 / 峰形 | 首选可靠归属 |
|---:|---:|---|---|---|
| 3074.0 | 0.1480 | `True` | `w=18.4`, `sharp` | `cyclopropyl ring CH2 stretch` |
| 3042.0 | 0.1682 | `True` | `w=17.4`, `sharp` | `non-terminal =CH stretch` |
| 2990.0 | 0.2639 | `True` | `w=21.2`, `sharp` | （均 `broad=True`） |
| 2946.0 | 0.1439 | `False` | `w=74.7`, `broad` | `sp3 C-H stretch (alkane)` |
| 1758.0 | 1.0000 | `True` | `w=28.1`, `blunt` | `C=O stretch (carbonyl)` |
| 1606.0 | 0.0531 | `True` | `w=22.1`, `blunt` | `aromatic ring C-C stretch` |
| 1498.0 | 0.1279 | `True` | `w=15.6`, `sharp` | `nitrosoamine N=O stretch` |
| 1454.0 | 0.0975 | `True` | `w=42.9`, `blunt` | `nitrosoamine N=O stretch` |
| 1374.0 | 0.1364 | `True` | `w=15.5`, `sharp` | `sp3 C-H deformation` |
| 1250.0 | 0.6591 | `True` | `w=31.9`, `blunt` | `sp3 C-H deformation` |
| 1146.0 | 0.7194 | `True` | `w=35.5`, `blunt` | （均 `broad=True`） |
| 1038.0 | 0.3508 | `True` | `w=23.5`, `blunt` | （均 `broad=True`） |
| 938.0 | 0.0386 | `False` | `w=46.9`, `blunt` | `carboxylic acid dimer O-H out-of-plane bend` |
| 710.0 | 0.2193 | `True` | `w=42.5`, `blunt` | （均 `broad=True`） |
| 630.0 | 0.0391 | `True` | `w=17.7`, `sharp` | `v6b ring in-plane deformation` |
| 530.0 | 0.0296 | `False` | `w=22.8`, `blunt` | （均 `broad=True`） |

#### (c) 判断（重点核查酯的酰基 C–O 伴随带）

- **酯确认并非仅靠羰基，存在真实的酰基 C–O 证据**：分子为苯乙酸乙酯（芳香乙酸酯类，`Ar-CH2-CO-O-Et`），气相中强酰基 C–O 吸收位于 `1146.0 cm^-1`（rel `0.7194`，通过 `tol=6.0` 命中规则窗 `[1150, 1250]`）与 `1250.0 cm^-1`（rel `0.6591`），烷氧基 C–O 位于 `1038.0 cm^-1`（rel `0.3508`），配合 `1758.0 cm^-1`（1.000）C=O 满足三带酯规则。`aromatic` 也由 `3042` + `1498` + `710`（加 `1606`/`630`）合理建立。
- **需要指出的代码细节瑕疵（非过度断言）**：
  1. `ester_co` 组词条自身设置了较高的 `min_relative = 0.7`（`group_frequencies.json`），导致 `1250.0`（`0.6591 < 0.7`）被判 `supported=False`，并把 `[[1720, 1800]]` 填进 `needs_also`；于是在 `1758.0` 明明存在的情况下，`check_expected` 的 `missing` 列表误报了 `["1720-1800"]`，且把 `1250.0` 放进了 `overlapped`（而 `1146.0` 因为 `1200 ± 50` 窗口不含 `tol=6` 外扩而未进入 `ester_co` 组候选）。
  2. 逐峰首选存在几个不合理的次要竞争：`1498`/`1454` 被 `nitrosoamine` 抢走首位、`3074` 被 `cyclopropyl` 抢走首位、`3042` 被 `ch_olefin_nonterminal` 抢走首位，幸好未引发误导性整谱结论。

---

## 四、过度断言检查（全 20 个预期类别全扫描）

对全部 6 条谱运行 `check_expected(..., expected_classes().keys())` 检查所有 20 个类别（重点包含 `alkyl_halide`、`phosphorus` 以及两例 `ester`）：

1. **目标 8 个类别-谱图判定**：**0 例错误确认**。5 个 `found`（丙烯腈 `alkene`、N-甲基乙酰胺 `amide`、乙酸乙酯 `ester`、苯乙酸乙酯 `ester` 与 `aromatic`）均为分子真实含有的官能团；两例 `ester` 均同时具备强酰基 C–O 伴随带与烷氧基 C–O 带，绝非仅靠羰基确立。`alkyl_halide` 与 `phosphorus` 在全部 6 条谱上均保持 `indeterminate`，未发生越界确认。
2. **非目标类别（其余预期之外的类别）发现 3 例 `found` 过度断言 + 1 例中置信度误报**：
   - **过断言 1：`fb_1_hexyne` → `alcohol = found`（`medium`）**：`[medium] (alcohol type) Alcohol / phenol candidate: strongly hydrogen-bonded O-H with C-O absorption (Mayo Ch. 6 IV.A). (bands at 1254, 3322 cm^-1)`（将端炔 ≡C–H 3322 与 1254 误判为醇/酚；并另有一条 `medium` 级 `"3300 cm^-1 band shape"` 误报为 `primary -NH2` 双峰）。
   - **过断言 2：`fb_propionic_acid` → `alcohol = found`（`medium`）**：`[medium] (alcohol type) Alcohol candidate: O-H stretch with C-O absorption... (bands at 1146, 3576.09 cm^-1)`（将气相羧酸单体的游离 O–H 3576.09 与 C–O 1146 误判为醇，忽略了 `1790/1774` 强酸羰基）。
   - **过断言 3：`fb_ethyl_acetate_gas` → `alkene = found`（`medium`）**：`[medium] (alkene substitution) C-H out-of-plane wag of a trisubstituted alkene R2C=CHR, 820 +/- 20 cm^-1 (Mayo Fig. 3.1, Ch. 3 III.B.7) (bands at 789.94, 1682.6 cm^-1)`（高分辨率气相谱中两个 1%–2% 相对强度的弱峰误触发三取代烯烃确认）。

> 此外，`fb_n_methylacetamide_gas`、`fb_ethyl_acetate_gas`、`fb_ethyl_phenyl_acetate` 上的 `ketone = possible`（以及 `fb_n_methylacetamide_gas` 的 `ester = possible`）均来自 `low` 置信度的单峰重叠提示（`Carbonyl in the ester / ketone overlap`），属于正常谨慎提示，不是 `found` 过度断言。

---

## 五、本轮总结与对比

### 5.1 泛化对比（未见样品 vs 题内已知 NIST 谱）

| 指标 | 题内已知 NIST 集（`CAPABILITY-AUDIT.md`，n=31） | 第 1 轮前瞻盲测（未见样品，n=8 类别判定） | 对比判断 |
|---|---:|---:|---|
| `found`（确认率） | 14 / 31（45.2%；注：表内明列之和为 26） | **5 / 8（62.5%）** | 未见明显下降 |
| `band`（仅带位证据率） | 11 / 31（35.5%） | **2 / 8（25.0%）** | 相当 |
| `overlapped` | 1 / 31（3.2%） | **1 / 8（12.5%）** | 小样本波动 |
| `band + overlapped` | 12 / 31（38.7%） | **3 / 8（37.5%）** | 持平 |
| 目标类误确认 | 0 | **0** | 保持 |
| 非目标类 `found` 过断言 | — | **3 例**（2 例 `alcohol`，1 例 `alkene`） | **暴露新薄弱点** |

**结论**：就目标类别的确认率而言，未见样品上**没有出现明显退化**（5/8 = 62.5% vs 14/31 = 45.2%）。但本轮样本量小（6 条谱、8 个判定）且**全部 6 条都是气相谱**，不能代表凝聚相/溶液/固态泛化；更重要的是，全类别扫描暴露出 **3 例非目标类别 `found` 过度断言**与 **1 例清晰的规则竞争缺陷（1-己炔）**，说明现有只针对“已标明预期类”或已知样品的防守测试仍有盲区。

### 5.2 下一步改进建议（仅改有物理依据的缺陷，不削弱谨慎立场）

1. **修复端炔 ≡C–H 与醇 / 胺规则的竞争与气相轮廓误判（高优先级，物理依据明确）**：
   - 按 Mayo Ch. 4 I.A 将 `ch_sp` 覆盖拓展到完整的 `3330 ± 50`（`3280–3380 cm^-1`），使 `3334` 不再漏出。
   - 在 `3300 cm^-1` 区存在明确 `C≡C` 伸缩（`2100–2140`, `rel >= 0.03`, `above_noise`）且存在 `≡C–H` 弯曲（`~630`）时，不应让 `oh_stretch` 仅凭指纹区 `1254`（0.204）压倒 `ch_sp` 并独占 `3322`，更不应把端炔气相 P/R 分裂峰当作 `primary -NH2` 双峰（无 1590–1650 `NH2` 剪式振动支撑时不应断言 `-NH2`）或 `alcohol = found`。
   - 审慎调整 `alkyne_type` 的 `exclude_signature` `min_width: 30`（或区分气相 P/R 双支/轮廓宽度与凝聚相真宽峰 O–H包络，如 `> 60–80 cm^-1`），避免气相端炔被宽峰否决器自杀。
2. **为 `alkene_substitution` 规则补上物理可信的强度与伴随门限（高优先级，修复 `fb_ethyl_acetate_gas` 假 `alkene`）**：
   - Mayo Fig. 3.1 / Ch. 3 III.B 中烯烃面外摇摆是特征中强带；禁止两个仅 ~1%–2% 相对高度的高分辨率气相转振微弱峰（`0.0187` 和 `0.0133`）在无 `min_relative` / `above_noise` 约束下触发 `medium` 级 `alkene_substitution`（`alkene = found`）。
3. **防止气相羧酸单体被误判为醇（`fb_propionic_acid` → `alcohol = found`）**：
   - 当谱中同时存在强高波数羰基（`~1770–1795 cm^-1`，可补齐 `carbonyl` 在气相羧酸单体的 1780–1795 区间及 `oh_stretch` 单体窗至 ~3580）且伴随 3500–3590 游离 O–H 与 C–O 时，`alcohol_type` 不应将其确立为 `alcohol = found`。**不要降低羧酸本身的确认门槛**——气相单体仍应保持谨慎（不把缺失二聚体带的气体谱强行 `found`，可保留 `band` 或仅在单体证据链非常特定时给 `possible`）。
4. **不要改动的部分**：
   - **保留 `nitrile_type` 的 `0.03` 下限与 `above_noise` 要求**：`fb_acrylonitrile_gas` 的 C≡N 只有 `0.0171` 且 `above_noise=False`、宽 `42.9 cm^-1`，不可凭单个弱峰放宽。
   - **保留 `alkyl_halide`、`phosphorus` 与 `ester` 必须有酰基 C–O 伴随带的谨慎标准**。（可在次要清理中排查 `ester_co` `0.7` 门槛导致 `fb_ethyl_phenyl_acetate` 误报 `missing=['1720-1800']` 的显示瑕疵。）

### 5.3 进一步验证需要补充什么数据

1. **相态多样性**：本轮 6 条全部为气相，急需补充**液膜 / KBr 压片 / 溶液相**未见样本（尤其是固体/纯液羧酸二聚体、醇、伯胺、端炔、芳香酯与芳香酮对比）。
2. **更多腈类样品**：包含共轭腈（丙烯腈类、苯甲腈衍生物）与非共轭脂肪腈的纯液/固态谱，以及强 IR 弱带的对比（最好配 Raman 对照谱），用以系统检验 `0.03` 与 `0.58 / 0.49` 阈值。
3. **端炔 vs 伯胺 vs 醇阴性对照**：除 1-己炔外，需要其它端炔（液相与气相）、真实伯胺（检验修改竞争规则后是否仍能准确识别伯胺）与真实醇。
4. **高分辨率气相不含烯烃的羰基/酯类负样本**：验证修补 `alkene_substitution` 强度门槛后不再出现类似 `fb_ethyl_acetate_gas` 的假烯烃 `found`。
5. **含卤素与含磷化合物的专项阴性对照**：持续回归检验 `alkyl_halide` 与 `phosphorus` 保持 `indeterminate` 而不过度断言。
