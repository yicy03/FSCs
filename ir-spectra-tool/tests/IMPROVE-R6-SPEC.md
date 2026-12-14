# IRANA 改进规格（第 6 轮）：amine 与 ketone 的证据覆盖

来源：第 5 轮后的**每类确认率实测**（116 条池）、第 4 轮盲测评审
规则冻结点：`84e30a3`（第 5 轮修复已提交）
基线：116 条池 过度断言 0、确认 77/164；round4 = 4/8 found

## 目标与「请先质疑本规格的方案」

### 目标

第 5 轮修完了三个确定性缺陷，池的过度断言归零。但按**每类**拆开看，能力很不均衡：

| 类别 | 第5轮后确认率 | 性质 |
|---|--:|---|
| aromatic / nitro / silicon / alcohol | 69–83% | 强项 |
| alkene / alkyne / ester / anhydride / sulfur | 50–62% | 中等 |
| **amine 1/10 = 10%**、ketone 1/5 = 20%、carboxylic_acid 1/5 = 20%、ether 1/4 = 25%、amide 1/2 = 50% | | **本轮目标** |
| acid_halide / alkane / alkyl_halide / aldehyde / nitrile | 0% | 多为刻意的保守立场（见下）|

本轮做**两件**事：

1. **补 amine 与 ketone 的证据覆盖**——把两类从 10%/20% 提到可确认
2. **把 0% 的类别分成"该标注边界"与"该修"两类**——不要让"查不出"和"不该查"混为一谈

**不做会怎样**：直链脂肪胺（丁胺、二乙胺等）是极常见的样品，工具现在给 `band` 或 `missing`；用户拿到的不是"证据不足的线索"，而是几乎什么都没��。

### 请先质疑本规格的方案

**如果你认为本规格的方案不对、或有更好的做法，请先说明理由再动手。**

**我自己也不确定、请你特别评估的三点**：

1. **直链胺的 N–H 剪式带（1590–1650）为什么检不出来？** 我实测 `fb_butylamine`、`fb_diethylamine` 给 `missing`——**一条带都没有**。是预处理把它滤掉了，还是根本没检出？**如果是预处理的问题，修规则没用。** 请先查清这一点再动手。我在规格里假设"缺独立证据"，但这可能只是**我的假设错了**。

2. **ketone 的"排除酯"判据该怎么写？** 目前只有 2-庚酮能 found（直链、气相），环己酮/环戊酮停在 band、苯乙酮停在 possible。Mayo Ch. 7 要求羰基**且无酯的酰基 C–O 伴随带**。但**共轭酮**（苯乙酮）的 C=O 在 1685 左右，正好和共轭酯/酰胺 I 重叠。**能否区分？** 如果物理上做不到，就该像 `alkyl_halide` 那样标注，而不是硬凑。

3. **0% 的五类里，哪些该标注边界、哪些该修？** 我的初步判断：
   - `alkyl_halide`、`acid_halide` → **标注边界**（Mayo Ch. 9 明说 IR 单独不能确立卤素）
   - `alkane` → **标注边界**（无特征官能团，只能靠"其他缺席"的负证据）
   - `nitrole`（nitrile）→ 已在第 5 轮定为 `possible` 上限，**标注边界**
   - `aldehyde` → 池里只有 1 条，**样本不足不能下结论**
   
   **请逐类判断并给依据**，特别是 `aldehyde`——它只有 1 条样本，说它"不行"是没有统计意义的。

## 本轮要修的缺陷

### D1【高】直链脂肪胺无法确认

实测（116 条池的 10 条胺）：

| 谱 | 判定 |
|---|---|
| fb_cyclohexylamine | **found** ✓ |
| fb_1_hexylamine / fb_butylamine / fb_heptylamine / fb_octylamine | band |
| fb_dibutylamine / fb_diethylamine | **missing**（一条带都没有）|
| fb_morpholine / fb_nn_dimethylaniline / fb_tributylamine | overlapped |

**要求**：
1. **先查清 `missing` 的原因**（见「请先质疑」第 1 点）——是预处理、寻峰、还是窗口
2. 直链伯胺/仲胺应能 `found`，且依据是**实测的 N–H 伸缩 + N–H 剪式**，不是强度门槛
3. 芳胺（N,N-二甲基苯胺）与脂环胺（吗啉）不得被连带升格——它们的 N–H 剪式与芳环骨架重叠
4. 不得用降低全局强度门槛来救（会复活假烯烃假芳环）

### D2【高】酮类的证据覆盖

实测（5 条酮）：

| 谱 | 判定 |
|---|---|
| fb_2_heptanone（直链气相）| **found** ✓ |
| fb_2_hexanone | band |
| fb_acetophenone_gas（芳基）| possible |
| fb_cyclohexanone_gas / fb_cyclopentanone（环状）| band / possible |

**要求**：
1. **直链脂肪酮**（链长不同的两条都应能 found）应能 `found`
2. **环状脂肪酮**应能确认——环己酮是极常见样品
3. **芳基酮**若物理上与共轭酯/酰胺不可区分，按「请先质疑」第 2 点处理（可确认 或 标注边界），**不要硬凑**
4. 判据要能排除酯：Mayo Ch. 7 的酰基 C–O 伴随带

### D3【中】0% 类别要分类，不是全部归为"边界"

**要求**：逐类给出结论并写进 `expected_classes` 的 `needs`：

| 类别 | 我的初步判断 | 请核实 |
|---|---|---|
| `alkyl_halide` | 边界：IR 单独不能确立卤素 | |
| `acid_halide` | 边界：同理 | |
| `alkane` | 边界：只能靠负证据 | |
| `nitrile` | 边界：单腈纯 IR 最高 `possible`（第 5 轮已定）| |
| `aldehyde` | **样本不足**（池里仅 1 条），本轮不下结论 | |
| `carboxylate` | 池里 0 条 | |

**要求**：
1. 能确认的类别 → 补规则或标注"IR 单独不足以确立"
2. 标注边界的类别 → `needs` 写明理由，`check_expected` 返回 `indeterminate` 而非含糊的 `band`
3. 样本不足的类别 → **明确写"样本不足，未验证"**，不要写成"不可确立"——这两件事不一样

## 要求

### R1　新增有鉴别力的回归测试

必须包含：
1. **直链脂肪胺**（丁胺、二乙胺等）→ `amine = found`
2. **芳胺与吗啉不得连带升格**：N,N-二甲基苯胺、吗啉不得 `amine = found`
3. **直链脂肪酮**（2-己酮）→ `ketone = found`；**环己酮**→ `ketone = found`
4. **酯不得被误判为酮**：乙酸乙酯、苯甲酸乙酯不得 `ketone = found`
5. **真实弱带不得退化**：苯乙烯、环己烯、男来酸酐、二丁基砜、苯甲酸酐
6. 报告里给出**改动前的红灯证据**

### R2　验收新增分层基线对照

用 `tests/samples/forward/STRATIFIED-BASELINE.md`（agy 正在生成）作基线，**每一类**的 found / possible / band / EXTRA 都要与基线对照：
- 目标类别：不得退化
- 新增确认的类别：列出
- 过度断言：必须为 0
- **高置信未挂类 finding**（`tests/sweep_high_confidence.py`）：矛盾必须为 0

### R3　不得回归

- 43 个既有脚本退出 0 + **pytest 全量**（8 个文件没有 `__main__`，直接 `python3.12 tests/x.py` 会跳过断言）
- round1–4 的目标判定不得退化
- 116 条池过度断言保持 0
- **既有阈值改动必须给物理依据**（第 5 轮已建立这个标准，本轮沿用）

### R4　盲测集不动

`tests/samples/forward/` 下任何 round 目录的文件不得修改。

## 交付物

- 更新后的 `irana/` 源码
- 新增回归测试
- `tests/samples/forward/round6/ROUND6-FIX-NOTES.md`：每条缺陷的根因、改法、依据、红灯证据、改了哪些既有阈值及理由、**以及 0% 类别的逐类结论**
- 交付说明：43 脚本退出码 + pytest 全量、round1–4 与 116 条池前后对照、**每类确认率的前后对照表**、高置信 finding 对照

## 纪律

- **不得**用降低全局强度门槛提高召回
- **不得**为单个化合物新增专属规则
- **不得**把"样本不足"与"物理上不可确立"混为一谈
- **不得**把"降低能力"与"诚实标注边界"混为一谈——前者要说明取舍，后者是必须做的
- 不要动 `known_limits.py`；不要修改任何 round 目录下的文件
- 改完后**先跑 43 脚本 + pytest 全量**，再跑 check_round.py round1..round5、sweep_forward_pool.py、sweep_high_confidence.py，**把前后数字都写进交付说明**
