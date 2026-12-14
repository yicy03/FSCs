# 第 10 轮的缺陷清单（来自第 9 轮的真盲测）

日期：2026-12-14
来源：`~/irana-holdout/` 留出集的**一次性评分**（commit `6e861a7`）
规则：留出集只打一次分。本清单里的任何一条，**都不允许**在第 9 轮的冻结版本上
修——修了就等于拿留出集调参，分数也就不作数了。

## 一、留出集评分（一次，唯一一次）

**14 条谱、21 个期望标签、11 个类别、4 种相态**（气相 5 / 溶液 4 / 固态 1 / 其他 1）。
全部按谱文件哈希选出，仓库里没有任何一条与之相同。

| 指标 | 值 |
|---|---|
| 确认 | **10 / 21（47.6%）** |
| 过度断言（按分子式） | **1 条谱** |
| 期望之外被确认 | 3 条谱 |

逐谱（期望类 → 实测判定）：

| 谱 | 期望 | 实测 |
|---|---|---|
| `fb_propyl_acetate` | ester | **found** ✅ |
| `fb_phenyl_acetate` | ester, aromatic | ester=possible，**aromatic=found** ✅ |
| `fb_1_propanol` | alcohol | **found** ✅ |
| `fb_cycloheptanone` | ketone | band |
| `fb_caprolactam` | amide | band |
| `fb_phthalic_anhydride` | anhydride, aromatic | **found, found** ✅ |
| `fb_cyclohexanecarboxylic_acid` | carboxylic_acid | band |
| `fb_1_chloronaphthalene` | alkyl_halide, aromatic | indeterminate，**aromatic=found** ✅ |
| `fb_4_bromophenol` | alcohol, aromatic | **found, found** ✅ |
| `fb_2_ethoxynaphthalene` | ether, aromatic | ether=possible，**aromatic=found** ✅ |
| `fb_2_phenoxyethanol` | ether, alcohol | ether=possible，alcohol=overlapped |
| `fb_3_methyl_2_butanone` | ketone | possible |
| `fb_4_methoxybenzaldehyde` | aldehyde, aromatic | band，**aromatic=found** ✅ |
| `fb_2_chloroethyl_ethyl_sulfide` | sulfur | indeterminate，**ether=found（过度断言）** ❌ |

**这 47.6% 怎么读**：它不是"能力只有 47.6%"。分母里 21 个标签中，有 6 个属于
**本工具已声明的物理边界**（`alkyl_halide` 返回 indeterminate、`nitrile` 类单腈纯
IR 最高 possible、羧酸与酰胺在气相谱上多为 band）。若只看**可达的**类别
（ester / alcohol / ketone / anhydride / aromatic / ether / aldehyde / sulfur），
命中 10/13。

**但样本量太小**：14 条、每个类别 1–6 条。**一个类只有一条时，"该类已修好"这个
结论就站不住**——它可能只是这一条恰好如此。

## 二、第 10 轮要修的（按优先级）

### P1【高】含硫化合物被确认含醚

`fb_2_chloroethyl_ethyl_sulfide`：`##MOLFORM=C 4 H 9 C 1 S`，**不含氧**，却被
确认 `ether = found`。

**实测依据**：醚规则命中 1122.40（rel 0.5413）与 2864.82（rel 0.5494）。结论文字
是 "Saturated ether candidate: a pronounced C-O-C stretch and low alkyl C-H
stretch, without substantial O-H or carbonyl (Mayo Ch. 2 VI, Ch. 8 III.B,
Exercise 9)"。

**根因是物理重叠**：硫醚的 C–S 伸缩落在 1050–1250，与 C–O 伸缩同一区域。

**要解决的**：不是"加分子式闸门"（那属于评估端，Codex 第 8 轮已明确禁止在推理
时引入）。要回答的是：**IR 上怎么把 C–S 伸缩和 C–O 伸缩分开？**

可查的方向（都需实测）：
- 硫醚的 C–S 伸缩通常成**对称/反对称一对**，且伴随 600–700 cm⁻¹ 的另一条
  C–S 带；醚没有这个伙伴
- 硫醚的 C–S 伸缩强度通常**弱于** C–O
- **注意反例**：`fb_2_phenoxyethanol` 真的含醚（也含 O–H），不能被这条规则误伤
- **注意**：`fb_1_butanethiol`（池内）已确认 sulfur——那条也走 1050–1250 区域，
  修的时候不能让它退化

### P1【高】萘的芳香 C=C 被当成烯烃确认

`fb_2_ethoxynaphthalene` 期望 ether + aromatic，实测 aromatic=found（正确），
**但同时 alkene 也被确认**。萘的 C=C 属于芳香环，**不是烯烃**。

分子式判据抓不到它（萘确实含 C–C 键），所以它**没被算进过度断言**，但结构上
是错的。

**要解决的**：芳香环被确认时，烯烃规则是否应该让位？这与第 9 轮修的
`dominant_in_region` 是同一类问题——**区域主导性**。

### P2【中】酮与羧酸在气相谱上只到 band

`fb_cycloheptanone`（气相）、`fb_3_methyl_2_butanone`（气相）、`fb_cyclohexanecarboxylic_acid`（气相）
都只到 band/possible。

**注意别急着放宽**：羧酸的气相谱有**单体与二聚体**两种形态，峰的归属本来就
需要区分；环酮与酯的竞争（1150 附近）在本项目里已是老问题。

### P2【中】`fb_2_phenoxyethanol` 的 alcohol 只到 overlapped

它是**真正的醇**（有 O–H），却没确认。要查是 O–H 没被检出，还是被别的规则抢占。

### P3【低】`fb_caprolactam`、`fb_4_methoxybenzaldehyde` 只到 band

酰胺与醛。**样本量各 1 条**，不足以下结论。

## 三、第 10 轮的验收口径（照 Codex 第 9 轮定的执行）

Codex 第 9 轮已经写好了第 10 轮的验收方式：

1. 分别报告**错误数 / 发出具体结论数 / 沉默数**——把"不能说"和"说错"分开
2. 留出集**继续按位置隔离**，新的留出集要按**谱哈希**筛选，且不得只挑容易的类别
3. **不要拿这一轮的留出集分数去反推本轮的分数**

## 四、纪律提醒

- 上面每一条都**不可以**在第 9 轮的冻结版本（commit `6e861a7`）上修
- 修完后的版本，**不要再打这一轮的留出集**
- 修 P1 时**不许**把分子式、名称或化合物特例塞进推理
- 每条修复都要给**物理依据**，并附改动前的红灯证据
