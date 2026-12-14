# IRANA 第 2 轮交付：round1 冻结样本回放

**8 个目标从 5 found / 2 band / 1 overlapped 变为 6 / 1 / 1；112 个非目标的 found 从 3 变为 0。** 唯一新增的 found 是 1-己炔的炔基。独立于类别评分的错误 `primary -NH2` 确认也从 1 条变为 0 条。这是修复回放，不是第二次前瞻盲测，不能据此推算未见样本的误报率。

## 口径和复现

- 基线 `4936e8983f43637ce5a9d303afad0bb05a8ab33d`。使用 `tests/IMPROVE-R2-SPEC.md`（实际路径）和同目录 `FORWARD_REPORT.md`。两个版本都读取 `round1/CANDIDATES.tsv` 的同一批 6 个 slug 和其父目录下的同一批 DX；先 `analyze`，不传 `expect`，再对 `expected_classes()` 的全部 20 类调用 `check_expected`。IR、`tol=6`、默认转吸光度、无基线/ATR/有机金属修正，相态来自原文件。
- 复现：从仓库根运行 `PYTHONPATH=. python3.12 tests/audit_forward_r2.py`，JSON 输出到 stdout，不调用会覆写历史 TSV 的 `run_forward_test.py`。对历史版本，可在独立目录解出 `git archive 4936e89 irana data`，从该目录用 `PYTHONPATH=.` 运行同一个审计脚本，`--samples` 指向本仓库 `tests/samples` 的绝对路径。
- 当前乙酸乙酯文件 SHA-256 `efcac7f6abdbf145365b3884fe5d0e2505cd4c145f2e0882d680d44997d9d69c`，56,419 个点，步长 0.0625；本环境两版均检出 37 峰，不沿用历史文档中互不一致的峰数。关键峰、基线三个误确认和 8 个目标判定均独立复现。

## D1：微弱转振线不是烯烃取代证据

以前 8 条 `alkene_substitution` 均未声明主带下限；6 条摇摆规则的隐式 C=C 伴随窗也只要求有峰。乙酸乙酯的 789.94 / **0.0187** 和 1682.60 / **0.0133** 分别落在 795 和 1680 之外，却均在原容差内。如今各带独立过门；通用 `alkene` 分支也先筛掉极弱 C=C，避免同一条微线改走另一路返回 `possible`。实谱为 `alkene: found → band`，无烯烃整谱断言；酯仍 `found`。

**定阈样本。** 数值是各自实谱的检出峰相对高度，不是库表强度，也不是不同谱之间的绝对吸光度。为避免将其它振动算成标签正例，仅选相关窗口列出；个别峰可处于匹配容差内而不在名义窗内。

| NIST 实谱 | C=C 区 cm⁻¹ / rel | 摇摆区 cm⁻¹ / rel |
|---|---|---|
| 环己烯 | 1652.49 / .0622，1665.69 / .0570 | 720.82 / .3319 |
| 苯乙烯 | 1640.65 / .1215 | 913.24 / .4138，995.90 / .1500 |
| 丙烯酸 | 1641.27 / .4725 | 984.97 / .3443 |
| 丙烯腈（nist 与 forward 是同一文件，不重复计样本） | 1626 / .1074 | 970 / .9580，954 / 1.0000；不据此认定 trans 构型 |
| 马来酸酐（历史弱带对照） | 1634.81 / .0374 | 895.05 / .5158，839.59 / .5821，695.39 / .4043；取代解释竞争，只保留 `possible` |
| 阴性：乙酸乙酯 | 1682.60 / .0133，1650.53 / .0099 | 789.94 / .0187 |

另取 NIST WebBook IR index 0 气相谱核查较少见的取代型（临时下载，不加入前瞻样本）：异丁烯 CAS 115-11-7：890 / 1.0000 + 1658 / .1775，`found`；2-甲基-2-丁烯 CAS 513-35-9：802 / .1822；反-2-丁烯 CAS 624-64-6：962 / .5567。后两者没有在带容差的 C=C 窗检出伴随峰，不能仅凭真摇摆带强制确认。这三条是核查，不是对结果再调参。

## 新增门槛清单

扫描 `structural_diagnostics[*].rules`，原来缺主带门槛的 **16 条**现在均有正下限。下表编号从 0 起；未列作改动的既有伙伴下限均原样保留。取值是保守的工程分界，不是教材给出的普适相对吸光度常数。

| 规则和波段 | 新增下限（主；伴随） | 选择依据 |
|---|---|---|
| `alkene_substitution[0]` 中强 C=C | .25 | 明列原 `medium-to-strong` 的实际下限，未改变有效门槛；丙烯酸 .4725 在其上，.0622 的弱伸缩走多带路径。 |
| `[1]` 弱 C=C；通用弱伸缩报告 | .03 | 高于假线 .0133，低于真弱对照 .0374，按百分位小数取整；没有把二者都挤出窗口。通用分支升到 medium 时原有的 .04 条件保留。 |
| `[2–7]` 六个面外窗口（885–895、905–915、985–995、960–970、650–730、795–840） | 每条 .08；C=C 每条 .03 | .08 接近负例 .0187 与乙烯基真带 .1500 的中点 .084，也与原通用分支的摇摆证据量级一致。C=C 比摇摆弱，单独取 .03，不挪用主带下限。主、伴独立测试，单边变强也救不了另一条微线。保留 tol=6：若禁止容差裙边，丙烯腈的 1626 也会被丢弃。 |
| `carbonyl_type[3,6,8,10]` 开链酮、伯酰胺、叔酰胺候选、高频酰卤候选 | 每条 .20 | 沿用引擎对约 1700 弱带的 .20 分界。乙酸乙酯非主羰基线 .0153–.0467；真羰基量级可比：丙酮 1717.48 / .5908、乙酰胺 1682.78 / 1、甲酰胺 1686 / 1、乙酰氯 1808.35 / 1。不是声称四个子窗都有足够样本独立拟合；尤其不能凭单峰确立叔酰胺或酰卤。 |
| `carboxylate_nitro[0]` 羧酸盐非对称 / 对称带 | .15；.04 | 对照乙酸铵的 1605.89 / .3240、1337.76 / .0797，约取各自一半；前者是邻近的强度参照，实际略超出匹配窗，未为其放宽频率窗。乙酸乙酯 1577.13 / .0097 明显不足。 |
| `strength_and_shape[0,2]` 弱羰基提醒 / 1630 附近弱水带提醒 | 每条 .01 | 这是弱线的**提醒**，不是确认。实测 1694.47 / .0153（乙酸乙酯）、1635.70 / .0222（丙酮），保留百分之一量级的观察，不把它们标成杂质真值。原 .20/.25 上限不变；低于报告门槛的线仍执行羰基降级，不能因未打印提醒变成可靠 C=O。 |
| `organic_vs_inorganic[0]` 有机 C–H 多峰 | .03，每个计数的峰都须达到 | 乙醇区内弱线 3067.23 / .0162，实峰 2997.34 / .4903、2994.14 / .5087；乙酸乙酯两个实峰 .1805/.1370。按百分位取高于微线且远低于成组实峰的分界，保留“至少两个”。 |
| D2 强羰基互斥窗 1650–1855（不加 tol） | .55 | 复用现有 strong 分级。丙酸 .895/1、乙酸乙酯 .6049/.6624 在其上；乙二醇 1654.41 / .0931、环己醇 1699.51 / .5099 不会仅因落窗触发。见下节。 |
| D3 气相分裂轮廓的独立弯曲证据 590–670 | .55；两个 X–H 分支 .28，C≡C .03 | 新增的是**强弯曲带**要求，复用 strong 分级；1-己炔 634 / 1，乙酸乙酯同窗最高 .0313，乙二醇 .1832。伸缩及伴随下限照抄原端炔规则，所有见证须高于噪声。 |
| D3 双峰形状确认的 NH₂ 剪式证据 1590–1650 | .04 | 复用现有伯胺诊断的剪式带下限；还要求该带是合格的 `nh2_scissor` 解释。只是峰数或落窗都不够。 |

## D2、D3：共享波段不等于共享结论

- **丙酸。** 3576.09 / .2641 和 1146 / .5404 足以落进原醇规则，却不能把酸的 O–H 确认为独立醇；同时观察到 1790 / 1 和 1774 / .895。两条醇规则都检查强羰基，返回解释重叠的 `advisory`，而非降低原规则置信度。`alcohol: found → band`；没有宽酸包络及二聚体带，`carboxylic_acid: band → band`。依据：Mayo、Miller、Hannah，*Course Notes on the Interpretation of Infrared and Raman Spectra*，Ch. 6 III.A.2.c、IV.A（醇的 O–H/C–O）、IV.B（羧酸）、Ch. 7 Table 7.2（气相单体羰基）。不是“羰基与醇不可共存”：已有水杨酸甲酯对照另有环证据、完整螯合酯链和不同于酰基 C–O 的伙伴，保留其酚羟基。
- **1-己炔。** 原醇解释用的是 3322 + 1254，后者 rel=.2042，足以跨过原 .20 伴随下限；原炔 `evidence` 有 634 和 2118，缺的是 **3322**。降级既有展示排名原因，也有物理门控原因：3322/3334 的 FWHM 是 36.9/41.1，均不能通过原窄带路径的 30 cm⁻¹ 宽度否决。保留该否决，另让气相的同一轮廓内两个分支（间距 12，小于主峰半高全宽的一半）、独立 C≡C 和强 acetylenic bend 共同作证。两条伸缩下限及 `ch_sp` 本身的频率窗都未放宽。Mayo Ch. 4 I.A–C 区分端炔伸缩及弯曲；分裂不是两个不同官能团的证据。
- **展示 / 判定。** 先做伙伴、噪声、参考项等物理筛选，再做展示排名。单峰列表仍只留一个非 `broad` 解释；仅因排名输掉的候选标作 `alternative`，而不是把所有宽泛候选都当证据。诊断规则使用每一带合格解释的集合；完整规则实际使用的备选归属写入该带的结构证据。3322 展示仍提示另一个组更匹配，`alkyne` 的 `evidence` 却有 **634 / 1、3322 / .3201、2118 / .0448**，整谱结论还列出 3334 / .2893。可靠端炔占用的是相应的伸缩见证，不是一刀切排除样品中其它独立 O–H。`alkyne: band → found`，`alcohol: found → band`。
- **伯胺。** 误报来自独立的形状提示，不是 `amine_type` 赢得了 3322。现在两个分支不能单独给出 medium；须有剪式带且没有已确立的端炔竞争。无剪式带只说明双峰不足以确认 NH₂。1-己炔的 `amine` 前后都是 `overlapped`，原来额外的 medium 双峰断言消失。依据：Mayo Ch. 6 V.E；Ning Ch. 5.5.1.1。

## 全 20 类前后矩阵

`F`=found，`P`=possible，`B`=band，`O`=overlapped，`M`=missing，`I`=indeterminate。单字母表示前后相同，箭头为全部变化。列依次是 1-己炔、丙烯腈、N-甲基乙酰胺、丙酸、乙酸乙酯、苯乙酸乙酯。

| 类别 | 己炔 | 丙烯腈 | 酰胺 | 丙酸 | 乙酸乙酯 | 苯乙酸乙酯 |
|---|---|---|---|---|---|---|
| alcohol | F→B | O | O | F→B | B | O |
| ether | B | O | O | O | O | O |
| ester | M | M | P | B | F | F |
| ketone | M | M | P | B | P | P |
| aldehyde | O | M | B | B | B | B |
| carboxylic_acid | O | O | B | B | B | B |
| amide | O | O | F | B | B | B |
| amine | O | O | B | O | O | O |
| anhydride | O | O | B | B | B | B |
| acid_halide | M | M | B | B | B | B |
| nitrile | O | O | M | M | B | M |
| alkyne | B→F | O | O | O | O | O |
| alkene | O | F | B | O | F→B | B |
| aromatic | O | B | B | B | B | F |
| nitro | O | O | O | O | O | O |
| carboxylate | O | O | O | O | O | O |
| alkyl_halide | I | I | I | I | I | I |
| sulfur | O | O | O | O | O | O |
| phosphorus | I | I | I | I | I | I |
| silicon | O | O | O | O | O | O |

总计 `F/P/B/O/M/I`：**8/4/32/54/10/12 → 6/4/34/54/10/12**。116 格不变，3 个错误 found 撤回，1 个正确 found 新增，没有用新的 possible 承接误确认；8 个目标无退化。所有 6 个新版本 found 均在预先登记的目标内。

## D4：腈基 C≡N（调查，不改生产参数）

运行 `PYTHONPATH=. python3.12 tests/audit_forward_r2.py --nitriles`。从峰表取 **2210–2260 cm⁻¹** 内各局部峰；没有峰不按零参与分布。仓库内 7 个文件、按字节去重 5 条谱、4 种化合物。以下四列仅在内存分别替换**低阶候选主带下限** X，重新分析同一原始谱；不移动窗口、不改噪声、宽度、干扰窗或高阶规则。

| 样本 / 相态 | 波数 / rel（该谱窗口内） | X=.010 | X=.015 | X=.030 现行 | X=.050 |
|---|---|---|---|---|---|
| 乙腈 gas，nist=blind2 | 2247.40/.0283，2250.96/.0302，2256.49/.0282 | B | B | B | B |
| 丙烯腈 gas，nist=forward | 2250/.0171 | O | O | O | O |
| 丙烯腈 gas，blind2 另一采集 | 2240.83/.0108 | B | B | B | B |
| 苯甲腈，溶液（以 JCAMP 头为准） | 2239.15/.4934 | B | B | B | B |
| 丙腈 gas | 无；2270/.0630 在窗外 | M | M | M | M |
| 额外核查：前轮 NIST 乙腈 index 1 gas | 窗内无检出峰 | B | B | B | B |
| 额外核查：前轮 NIST 乙腈 index 2 neat liquid | 2257.83/.5845 | P | P | P | P |

去重后，仓库内有检出的四条谱每谱最大 rel 从低到高是 **.0108、.0171、.0302、.4934**（中位数 .02365）；其余一条未检出。这不是四个独立分子的四次测量。额外两条不计入分布，可用 `--extra` 传入 NIST `JCAMP=C75058&Index=1` 和 `Index=2` 的 IR 文件复现。前瞻丙烯腈 `above_noise=False`、宽 42.9 ≥ 25，降低 X 也无法穿过另外两道门；气相乙腈有 2275.15/.0362，另一条丙烯腈有 1918.10/.0367 的干扰；2239.15 不在弱候选的 2240–2260 窗。纯液乙腈由原 .58 强带路径给 `possible`，不是由弱带下限触发。**没有证据支持下调 .03。**

## 红灯、退出码与冻结纪律

- 在生产改动前先写合成测试：6 个方法，退出 **1**，8 个失败断言/子测试，包括乙酸乙酯双弱和两种单边加强、两种 O–H 窗加羰基、单纯双峰误报、端炔仍为 band，以及 16 条缺门槛。真实强度的环己烯阳性在旧版已通过。最终测试再加实谱，独立加载冻结源码重放：7 个方法、11 个失败断言/子测试、退出 **1**；同一测试在修复后 **7/7，退出 0**。不需 `pytest` 就能执行新增回归。
- **43 个既有脚本**按 `git ls-files 'tests/test_*.py'` 在冻结点列出，从仓库根逐个运行 `PYTHONPATH=. python3.12 tests/test_<名称>.py`，直接采集各进程 returncode，不用管道状态或 PASS 文本代替。最终一轮各自退出码如下，全部完成后才跑最终 6×20 扫描。

```text
acetophenone 0               against_book 0               appendix1 0
blind4_regressions 0         blind_spectra 0              boundary_followup_regressions 0
class_coverage 0             demo 0                       engine_regressions 0
expected 0                   figure412 0                  final_review_regressions 0
functional_evidence 0        ground_truth 0               js_parity 0
kb_endpoints 0               kb_semantics 0               kb_wording 0
mineral_audit 0              minerals 0                   nakamoto 0
newblind_regressions 0       nist_expanded 0              nist_spectra 0
oh_nh_regression 0           orientation 0                preprocessing_and_shape 0
published_spectra 0          reference 0                  review3_regressions 0
review4_regressions 0        round3 0                     round4 0
round5 0                     round6 0                     round7 0
round8 0                     rule_floors 0                sadtler 0
server_expect 0              shape_baselines 0            web_page 0
web_server 0
```

- **脚本退出 0 不等于全部断言执行。** 8 个文件没有 `__main__`，另用 pytest 收集实际断言：**406 passed，1 failed，退出 1**。唯一失败 `test_review3_regressions.py::test_web_short_result_replaces_old_content_and_reset_clears_notes` 在冻结点独立复现：旧网页测试桩没有载入文件，`renderExpectations(..., irFile.name)` 在 `irFile=null` 时出错。不是本轮引入，未改网页/测试来掩盖它。
- HTTP 测试中两份完整响应的 SHA-256 快照有意刷新，未删除断言或跳过测试：尿素的 findings 不变，增加 5 个仅因排名降级的候选标记；乙腈增加 86 个标记，弱峰的三条烯烃取代提示消失，C–H/弱 C=C 见证列表更新。旧摘要当然不会匹配新输出。缺省与空 `expect` 仍按字节比较，Python/浏览器仍比对 evidence、status、missing。
- **没有改变任何原有 `min_relative` / `partner_min_relative` 数值或原规则置信度。** 醇 `.10/.20`、端炔 `.28/.03`、乙炔 `.09/.99`、腈 `.03/.58/.49`、可靠性 `.06`、酯酰基 C–O `.70`、炔宽度 30、腈宽度 25、`above_noise` 和酸二聚体判据均保留。未改 `tests/known_limits.py`，没有为丙酸制造 `carboxylic_acid=found`。
- round1 原有 4 个文件的事前/事后校验和一致，只在该目录新增本说明。没有改 `RESULTS.tsv`，没有提交或打冻结标签；此回放不取代冻结新版本后由独立执行者开展的 round2。
