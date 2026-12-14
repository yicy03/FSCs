# R7 交付：先看测量量，再确认结构

2026-12-14。开发池回放，不是新的盲测。对照引擎为 `ccad709`。当前 130 张谱、185 个正标签的正确确认 **90 → 93**；逐谱比较，原有 90 个都保留。指定分子排除表命中 **2 张 → 0 张**。后一个数字不是实际误报率，见下文四张漏检谱。

## 两张谱，两个根因

| 谱及查询 | 冻结版 → R7 | 改变判断的证据 |
|---|---|---|
| 丙醛，alkene | found → possible | 1684.61 是容差边缘，1653.54 是弱带；839.68 的三取代摇摆只产生 low。旧程序另把 858.70 的端乙烯基**重叠备选**当成可靠摇摆，令伸缩摘要升为 medium。没有过噪声的烯属 C–H 伙伴。保留候选，不给 1653 硬定归属。 |
| 丙醛，aldehyde | band → found | 气相，实测 1748.65、2718.76、2807.08。1725 并不在 1630–1680 内；也不必把弱带都解释为羰基来确认醛。 |
| 苯甲酰胺，alcohol / alkene | found / found → band / band | 第一数据表是 PNNL 固体半球总反射率，**不是吸光度，也不是候选清单描述的 Nujol 谱**。旧醇 finding 用 3627.48 和 1041.66，不是 3274/3041；烯烃摘要用 1674.37。同一极大值不能直接按吸收高度、宽度和强度比解释。`amide` 保留 band，不冒充已确认。 |

**为什么修而不是硬分峰？** 修的是结论超过证据，不是宣称测出了唯一振动。1650–1680 的孤峰不能定 C=C/C=O；单个指纹摇摆也可能是芳环或其他模式。强伸缩摘要要有与该伸缩匹配的摇摆模式及可分辨 sp² C–H 才达 medium；弱伸缩摘要须有相应 vinyl/vinylidene/trans 模式及 sp² C–H，或有独立可靠归属的 C=C 与取代偏移的端烯摇摆。后者不再接受 broad/alternative 充当可靠归属。原有明确取代模式的独立路径不强求每张谱都测到 sp² C–H；多解取代模式仍是 low。已用于酰胺剪式的带不再重复当作烯烃伸缩。

**为什么不封杀 3200–3400？** 单靠这段峰位不能通分 N–H/O–H。先识别完整酰胺模式，只把该模式实际用到的 N–H 从醇证据里拿掉；另有独立 O–H 时仍可两类并存。气相/凝聚相的带形不能混用。11 张已确认醇中，若“窗内有任一检出峰就禁报”会误伤 **5/11**；若限于 `above_noise` 则为 **4/11**（环戊醇、对甲酚、炔丙醇、丙二醇；第 5 张丁醇只有未过噪线）。实际方案 **0/11** 退化。

**测量量保护**：JCAMP 明示原始 `Reflectance` 时保留原曲线、极值和暂定带位，只给一条测量类型 advisory，不做吸光度基线、ATR 校正或全谱结构确认。没有对任意反射率做 `−log R`，也没有凭空断言 3274 是 N–H。它不禁止用适当方法分析反射谱，而是承认当前吸收规则不适用。见 [NIST/PNNL 数据集说明](https://webbook.nist.gov/chemistry/silmarils-solids-hrf-drf/) 及 [PNNL 对粉末散射极大和极小值的实测](https://www.pnnl.gov/publications/infrared-reflectance-spectra-effects-particle-size-provenance-and-preparation)。

**阈值清单**：未上调任何既有强度或寻峰门槛。沿用 3010–3110 的 sp² C–H、原 wag 窗及过噪判据。醛新增的是气相 IR 三带模式，不改凝聚相旧窗：1735–1765 内可靠归属的强 C=O，加 2700–2740 和 2800–2830 两条可分辨的醛氢费米双带；三者都须过噪，不外加容差。.5 沿用可靠强羰基尺度，两个 .1 沿用原醛氢伙伴线。新窗口是围绕较高气相 C=O 与约 2720/2810 双带的保守工作区，不是所有醛的常数。[气相丁醛参考谱](https://webbook.nist.gov/cgi/cbook.cgi?ID=C123-72-8&Index=0&Type=IR-SPEC)；[丙醛红外归属，表 2](https://doi.org/10.1007/s11244-017-0836-7)。去掉任一腿或去掉气相条件不触发。新增的三个正确确认是丙醛、丁醛和环己烷甲醛；不为使戊醛通过而扩窗。

## 验收与复现

- 先写实谱回归，再改引擎。修改前直接执行 `PYTHONPATH=. python3.12 tests/test_forward_r7.py`，退出 1：**3 failed, 19 passed**。三项分别是丙醛 alkene、苯甲酰胺 alcohol 和 alkene，实际均为 found。最终 35 项在冻结引擎（配修正评分器）为 9 failed / 26 passed，在 R7 为 **35 passed**。
- 正控：苯乙烯、1-己烯、环己烯、丙烯腈仍 found；马来酸酐弱 C=C 仍 possible；11 张真实醇仍 found。丁酰胺、异丁酰胺、N-乙基乙酰胺的 amide 分别保持 **found、band、found**。另有同强度换伙伴、酰胺与独立醇共存、遮掉醛双带任一腿、反射率开 baseline/ATR 仍保原值的反事实测试。
- 项目根独立执行每个 `PYTHONPATH=. python3.12 tests/test_*.py`（每次一个文件，不用 shell 通配符作为单个 Python 进程的参数）。原 **48/48** 退出 0，加 R7 共 **49/49**。`PYTHONPATH=. python3.12 -m pytest -q`：**700 passed, 1 xfailed, 247 subtests passed**，退出 0。部分老脚本独立执行并不收集测试，故两者都要跑。既有 xfail 未变。尿素 HTTP 快照随原始反射率提示及停止结构断言更新，空/省略查询字节一致及带位测试保留。
- 在两份独立项目根运行 `PYTHONPATH=. python3.12 tests/check_round.py roundN`，避免覆写历史 `acceptance.json`。round1–4 的正确 found 分别 **6/8、5/6、4/8、4/8**，各自 EXTRA=0，退出 0；**30/30** 个目标状态前后完全相同。round5 和 round6 两版均为 `no candidates`、退出 **1**；只有修复笔记，没有候选表，不计通过。Python 与浏览器对 130 张实谱的 findings 和全部查询状态逐谱相同。

| 同一 130 张实谱；相同评分器 | R6 | R7 |
|---|---:|---:|
| `sweep_forward_pool.py`：正标签 found；有未列类 found 的谱；有排除表命中的谱 | 90/185；8；2 | **93/185；4；0** |
| `sweep_molecule_claims.py`：命中不可能类的谱；无任何排除条目的谱 | 2；56 | **0；56** |
| `sweep_high_confidence.py`：未挂类 high；其中未评估；矛盾；输入错误 | 148；1；0；0 | **146；1；0；0** |

三脚本从项目根以 `PYTHONPATH=. python3.12 tests/<脚本>` 执行；R7 均退出 0，产物为上级目录的 `pool-scan.json`、`molecule-claims.json`、`high-confidence-suspects.json`。前两者在新评分器下有命中即退出 1（R6 引擎回放均为 1）。旧 forward 脚本只读到 14 张的正标签，报 6/21，第三个扫描因此也曾漏评 116 张。现在合并 POOL、候选表、manifest 与各轮候选表：较具体的非空标签优先，无 classes 的 manifest 不再清空正标签。185 是本次完整标签分母；77/164 是 **R5、116 张**，不是本轮起点。谱集指纹：按文件名排序，拼接每行 `文件名<TAB>SHA256<LF>` 再取 SHA256，得 `b9f1796615762e56549418ddebadcda6b8246a41ee29bfeb4ede453c78a9d41a`。

**怎样读这三个零**：正标签用于召回，不是排他清单。前两脚本现在共用同一个 `scan_pool()` 和 `impossible_classes(name)`，同池同版本的排除命中必须一致；它们不构成两次独立验证。所谓“分子式判据”实际是**基于参考名的正则排除表**，不是通用 MOLFORM 或结构求解器。冻结版苯甲酰胺的 alcohol 被表抓到，alkene 没被抓到，故另设独立实谱断言。第三项只查**未挂类且 high** 的文字，以 MOLFORM、已知骨架和实测带找矛盾，不能替前两者证明已挂类结论正确。

**旧 8 张不是“多数正确的多官能团”**：冻结版八张未列类谱都有 alkene；氯苯的芳环不在这八条里，苯甲酰胺的 aromatic 在冻结版也没得到 found。用未列类定罪的方法确实错，但不能因此把这批具体结果洗成正确。

**仍需人工复核**：R7 的四张未列类谱为 `fb_4_chlorobenzaldehyde`（alkene）、`fb_4_hydroxybenzaldehyde`（alkene、sulfur）、`fb_caprolactam`（alkene）、`fb_n_methylbenzamide`（alkene）。这些参考结构没有独立烯键；对羟基苯甲醛的 `C7 H6 O2` 还明确不含 S。它们是现有排除表的漏检，不能说成“四个正确的多官能团确认”。保留这些行及全部 verdict，不改真值，不把它们从报告删掉。**指定门禁已过；全池化学意义上的零过断言没有达到。**
