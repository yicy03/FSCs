# IRANA R3 修复回放（2026-12-13）

**五种端炔均为 `alkyne=found`、`alcohol≠found`；四个真实羟基对照均为 `alcohol=found`。round1 的 120 格判定完全不变。完整标签下，45 条池的过度断言从 6 降到 4，不是零；剩余 4 个都是冻结版已有的其它类别误报。** 这是对开发样本的回放，不是新的盲测，也没有为达标改标签或做分子特判。

## D1：区分的是振动组合，不是 3300 带的高度

- **根因。** 五条气相端炔的三键伸缩都在原 `.03` 门槛以上；不存在一个实际的 `.045` 门槛。原窄带路径有 30 cm⁻¹ 宽度否决，另一条气相路径要求同一轮廓内两支都达 `.28`。庚炔只有一支，戊炔有一支只有 `.273`；苯乙炔的 3333.38 甚至不在单带 `ch_sp` 候选 3287±45 内，却在端炔结构窗 3330±50 内。把这些失败归因于三键伸缩的 `.045` vs `.037`，会修错地方。
- **不采用**“3300 有带就禁止确认醇”，也不以 O–H/sp C–H 的强度作分类器。D1b 的醇 `.037/.253/.267/.504` 与端炔 `.255/.273/.289/.318/.366` 没有可分的阈值。反过来，找不到三键伙伴也不是醇的阳性证据。
- **新增气相路径（Mayo Ch. 4 I.A–C）。** 同时要求：590–670 的可归属强炔氢弯曲；2100–2140 的可归属、实测非宽的 C≡C 伸缩；3280–3380 的实测非宽 X–H 轮廓。三者均须高于本谱噪声，两个伸缩的 FWHM 必须可测。复用已有 `sharp/blunt` 形状分级、弯曲 `.55` 和 C≡C `.03`；不设 X–H 的分类强度下限。这里的非宽包括气相转动轮廓，不等于取消旧二带路径的 30 cm⁻¹ 否决。保守限于气相；不给未知相态的钝峰同样的豁免。
- **证据层。** 整谱规则可解释单峰匹配没有选中的峰，不伪造单峰 `matches`。完整组合把实际 X–H 见证写回其结构注记和 `alkyne.evidence`；醇规则不能复用这个见证，但另一个独立 O–H 仍可与炔基共存。苯乙炔现在列出 **644.42、2122.15、3333.38**，不是仅凭弯曲确认。原规则和单峰库均保留。
- **环戊醇是新增阳性，不是“原样保持”。** 冻结版为 `band`。其 1068.4 的 C–O 为 `.110`，不足以通过常规 `.20` 伙伴下限。另建三带证据：缔合态宽 O–H（3332，FWHM 217.5）、独立游离态尖 O–H（3614，20.7）和可靠归属的 C–O（1068.4）；三者均过噪声，仍执行原强羰基冲突检查。这利用同谱两种氢键环境，而非给单个弱 C–O 开例外（Mayo Ch. 6 III.A、IV.A）。1-丁醇的 `.037` 不是其确认所依赖的强度；原谱另有 3679.96 与 1066.96 的见证。

| 实谱 | alkyne 前 → 后 | alcohol 前 → 后 |
|---|---|---|
| 1-己炔，气相 | found → found | band → band |
| 1-庚炔，气相 | band → found | **found → band** |
| 1-戊炔、1-辛炔，气相（各自独立运行） | band → found | band → band |
| 苯乙炔，气相 | band → found | **found → band**（芳香环仍 found） |
| 1-辛炔，另一条溶液谱 | found → found | band → band |
| 1-丁醇、对甲酚、丙二醇 | band → band | found → found |
| 环戊醇 | overlapped → overlapped | **band → found** |
| 1-丁胺、环己胺 | 分别保持 missing、band | 均保持 overlapped |

两条辛炔不是同一次采集。池内文件在任务期间被其它进程替换成溶液谱。规格对应 NIST WebBook CAS 629-05-0 IR index 0 气相谱（3326/.2547，2118/.0371），独立保存于 `tests/samples/regressions/1_octyne_gas.dx`，SHA-256 `d1dbb2640ed118b7cb310c142dce2b4c6708782351adde69224f1f4f1afc681c`。不把它塞进固定大小的 `nist` 语料或盲测池。

## D2：未检出、无法测量和溶剂归因是三个不同结论

**根因及异议。** 原分析只传了气相标志，未把原始透射率和溶液元数据带到缺窗解释。trans-3-己烯的 `##YUNITS=TRANSMITTANCE`；`.8638` 是 **86.38% T**，不是高吸收。NIST/Coblentz 6560 原记录说明：3800–1330 用 CCl₄，1330 以下用 CS₂；扣除的是约 1550 和 850 的干扰，不是 1630–1680。没有证据把未检出归因为这两个溶剂。对称双键的伸缩可弱，但也不应把它写作已证明原因。

**判据。** 对已有可靠 trans wag、在含原匹配容差的 C=C 区没有可分辨峰的 IR 谱，给出不主张类别的 advisory，同时显示在 `alkene` 核查依据中。区分未覆盖、部分覆盖与已覆盖。对原始声明为透射率的谱报告窗内实测范围（不拿处理后的吸光度、基线或 ATR 结果作证）。窗口覆盖且至少有三个采样点、所有窗内 T 均在已有转换下限 `1e-5` 或以下且非负时，说明透射到底；平台中点不作为吸收峰。只有另有**明确水溶剂元数据**（`AQUEOUS SOLUTION` 或 `SOLUTION IN WATER`）和水弯曲带的同窗依据时，才说**可能**被水吸收掩蔽。未知溶剂或非重叠溶剂只报传输受限；普通平谱只说未检出。没有给所有缺峰类别套用同一解释。

实谱输出（`alkene=band` 前后不变）：

> Trans wag at 964 cm^-1; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (10% CCl4 FOR 3800-1330, 10% CS2 FOR 1330-460 CM^-^1). Raw transmission in window: 86.38%-87.92%. No cause established.

合成水溶液实测到底，附加文字为：`Sampled window is at the transmission floor. C=C may be masked by the overlapping water bending absorption.` 同一平台只改为 CCl₄ 时不归因于溶剂；同样标水但未到底、没有溶剂标记、没有该区覆盖，也均不得报溶剂掩蔽。

## D3 与红灯依据

- 空文件时 `render` 首句解引用 `irFile.name`；短响应还可能没有 `expected_check`。同时为空列表及默认导出文件名提供后备值，结果卡片继续渲染。原 Node 测试桩补齐空选择器的 `querySelectorAll()`，不伪造文件、不删重绘和 reset 断言。
- 生产改动前，新增实谱和缺窗测试 **11 failed / 7 passed，退出 1**：四条气相端炔漏确认、环戊醇漏确认、trans 实谱及五种缺窗诊断均无依据文字；旧网页回归独立 **1 failed，退出 1**。把合成不透光平台移到以 1655 为中心，还复现 **2 failed**（把平台当峰，错误确认烯烃）；修复后水 / CCl₄ 同样保持 `band`，但解释不同。
- 新测试共 24 项，包括只去掉 C≡C、置其为噪声、去掉弯曲、把 X–H 换成宽包络，以及同谱另有独立 O–H；不靠文件标题或用户期望触发。Python 与离线浏览器额外在 8 条实谱逐对象比对三个类别的核查记录，一致。两处已有测试原用 `rules[-1]` 查找酚规则，现按原特征 `exclude_primary_signature` 选中同一条，断言原样保留。

## 冻结纪律与全量验收

基线 `fdda195`；实际规格在 `tests/IMPROVE-R3-SPEC.md`。从 JSON 删除仅追加的 `alkyne_type`、`alcohol_type` 各一条规则后，与 `git show fdda195:data/group_frequencies.json` **整树相等**。未更改任何已有 `min_relative`、`partner_min_relative`、`confidence`、候选窗口或候选定义。常规醇 `.10/.20`、端炔 `.28/.03`、弯曲 `.55`、乙炔 `.09/.99`、腈 `.03/.58/.49`、可靠性 `.06`、宽度 30/25、羰基竞争和噪声门控未改。`known_limits.py` 未动；round 目录只新增本交付说明，无原文件回写，无新提交或标签。

从仓库根，以 `PYTHONPATH=. python3.12 tests/test_<name>.py` 独立运行，逐进程采集 returncode。**原 43 个全部 0**，冻结点另有 R2 新增的 `forward_r2`，亦为 0，共 44 个。

```text
acetophenone 0                against_book 0                appendix1 0
blind4_regressions 0          blind_spectra 0               boundary_followup_regressions 0
class_coverage 0              demo 0                        engine_regressions 0
expected 0                    figure412 0                   final_review_regressions 0
functional_evidence 0         ground_truth 0                js_parity 0
kb_endpoints 0                kb_semantics 0                kb_wording 0
mineral_audit 0               minerals 0                    nakamoto 0
newblind_regressions 0        nist_expanded 0               nist_spectra 0
oh_nh_regression 0            orientation 0                 preprocessing_and_shape 0
published_spectra 0           reference 0                   review3_regressions 0
review4_regressions 0         round3 0                      round4 0
round5 0                      round6 0                      round7 0
round8 0                      rule_floors 0                 sadtler 0
server_expect 0               shape_baselines 0             web_page 0
web_server 0                  forward_r2 0
```

`PYTHONPATH=. python3.12 -m pytest tests/ -q`：**568 passed、1 xfailed、246 subtests passed，退出 0**。包括 8 个没有 `__main__` 的文件。`xfailed` 是原有 `ClassCoverage.test_acid_halide_found_gap`；不是跳过 D3，也没有新增预期失败。

## 回放：按同谱、同标签比较

`check_round.py round1` / `sweep_forward_pool.py` 会写 JSON，故在临时目录放置脚本的原样副本和固定输入，以 `PYTHONPATH` 切换冻结源码（`git archive fdda195 irana data`）和修复版。先跑全脚本和 pytest，再做最终扫描。下表每组前后输入相同，扫描均退出 0；脚本退出码本身不能代替 EXTRA 计数。采集进程同时在更新工作区，不能用动态 glob 的两次运行比较版本。

| 输入及标签覆盖 | 目标 found 前 → 后 | EXTRA 谱数前 → 后 |
|---|---:|---:|
| round1：6 条，全部 8 个目标 | 6/8 → 6/8 | **0 → 0** |
| 历史 45 条、原 `pool-scan.json` 的 3 条有标签 | 1/4 → 1/4 | **0 → 0**（其余 42 条不可评分） |
| **同一批 45 条原始字节**，完整标签 45/45 | **29/61 → 33/61** | **6 → 4** |
| 扩大快照 52 条，完整标签 52/52 | 32/71 → 36/71 | 8 → 6 |

round1 前后 6×20 状态矩阵与 EXTRA 的 JSON 字节完全相同。己炔的炔基、丙烯腈的烯基、N-甲基乙酰胺的酰胺、乙酸乙酯的酯、苯乙酸乙酯的酯和芳香环仍 `found`；丙烯腈的腈仍 `overlapped`，丙酸的酸仍 `band`。

45 条只有四条谱的 confirmed 集合发生改变：庚炔 `[alcohol] → [alkyne]`；戊炔 `[] → [alkyne]`；环戊醇 `[] → [alcohol]`；苯乙炔 `[alcohol, aromatic] → [alkyne, aromatic]`。完整标签剩余四个 EXTRA：1-丁醇的 `alkene`、碘苯的 `alkene`、N,N-二甲基苯胺的 `nitro`、八甲基环四硅氧烷的 `aromatic`。52 条另有己腈的 `alkene`、辛酰氯的 `anhydride`。没有新增 EXTRA，也不能因此宣称满足完整标签下的零误报要求。

复现历史口径：从原 `pool-scan.json` 的 `rows` 取 slug，对应 DX 放入临时 `tests/samples/forward/`，把 `slug,expect` 写为两列 TSV `slug,classes`（未标注留空）；完整标签回放仅替换临时 TSV，再运行同一脚本。45 条输入清单 SHA-256（逐文件按文件名排序，行格式 `sha256␠␠文件名\n` 后再哈希）：`6ac5ca2593e7cb95ca29c295df7b9540c058b76b6e5c8ed5dbe099d42d3cb11d`。52 条快照同口径 `9017d6e086b1cdbf48610d9712909c00b17c542a2fe3a460cdcc542d9ac29bc6`。这使后续下载覆盖同名文件时的输入差异可检测，而不是误算成规则回归。
