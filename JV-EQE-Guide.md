# JV–EQE Studio 1.0.0

[中文版](JV-EQE-Studio.html) · [English edition](JV-EQE-Studio-EN.html)

解压后用桌面浏览器打开任一 HTML 即可。两个版本均含完整计算模块，不需要服务器。新版以 JV Studio 2.0.0 和 EQE Studio 1.9.0 为基础，保留各自的原始文件导入、分析、作图和项目格式。

## 用模拟数据试算

- 单结工作区选 Target A，以 Control 为基准。两次 J–V 的 Jsc 相差约 +3.10 mA/cm²，两个 EQE 积分值相差约 +3.50 mA/cm²，其余约 −0.40 mA/cm² 是两种电流间差额的变化。波段表可查看哪段响应变化较大。
- 两端叠层工作区选 Film B RS。J–V 电流密度约 18.88 mA/cm²，顶结和底结积分电流密度分别约为 18.74、18.73 mA/cm²，较小值与 J–V 的相对偏差约 −0.79%。正反扫可分别选入同一器件的光谱。
- 首次显示的全部数据均为模拟示例。示例文件夹含两个联合项目、独立报告和图样。移动鼠标可查看相邻的实际绘图节点，各曲线显示各自的横坐标。

## 自己的数据

1. 选择单结或两端叠层。单结和叠层分别保留在内存中。通过「导入 J–V」和「导入 EQE」各导入一组文件，也可以在「打开项目」中依次打开原 .jvstudio 和 .eqestudio。导入前请核对是否已另存现有项目。
2. J–V 以整器件扫描为单位。检查电压、电流密度、电流符号、面积、扫描方向和 Pin。电压须覆盖零点和开路点，建议同方向同速率对比。
3. EQE 核对 nm、百分数或小数、波段和缺口。两端叠层应使用在完整器件中测得、按同一入射面标定的子结 EQE。可命名为 A Top EQE (%) 和 A Bottom EQE (%)。在「EQE 解析」内核对顶底结、光偏置与电压偏置，确认两结独立测量。不能用两块未匹配过滤条件的单结光谱替代子结。
4. 回到「联合分析」打开「配对与核查」。同名匹配为建议，核实每一行的光谱和条件再勾选。选中的各扫描请使用不同图例和颜色。两种采集流程的模拟数据和实测数据不能混算。未确认、入射功率密度不是 100 mW/cm²、光谱截断或有测量缺口时，数值仅供复核，不解释电流差额。
5. 选择当前器件、基准和图表。结果 CSV 和联合报告覆盖已入选的配对，投稿图跟随当前视图及「仅当前器件」。差谱从目标中剔除基准自身。支持矢量 PDF、SVG、PNG、TIFF（300、600、1200 dpi）。含中文图例建议用 SVG。ZIP 保留作图点、指标、波段表和参数。各解析工作区仍提供专用投稿图。
6. 确认可比后，可把当前扫描的 Jsc 写给对应 EQE 记录，2T 同时将积分电流写入该 J–V 扫描。只写入一次快照，共用同一光谱时保留最后一次写入值。独立参考曲线条件需在 J–V 页重新确认。联合分析始终从测点重算。
7. 「保存联合项目」保存当前电池类型的两个数据集、设置及配对。若同时使用单结和叠层，请分别保存两份 .jveqe。保留仪器原文件。实测文件名、来源和图例可能出现在导出内容中，对外分享前请复核。

## 计算口径

- 采用 [ASTM G173 AM1.5G](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.spectrum.get_reference_spectra.html)，以波长 nm、EQE 小数、光谱辐照度 W m⁻² nm⁻¹ 计算 J = 0.1 ∫ EQE(λ) λ I(λ) / 1239.841984 dλ，单位 mA/cm²。以测点和辐照度联合节点分段插值、Simpson 积分，不外推或跨缺口补值。
- Jref 对单结为积分值，对两端叠层为 min(Jtop, Jbottom)。联合页 ΔJ = Jref − Jsc，δ = 100 × ΔJ / Jsc。原 JV 子结工作区的相对偏差采用不同分母和符号。5% 仅为可调筛查值。匹配率为两个积分值之比（小值 / 大值），不等于实际最大功率点的电流匹配程度。
- Jsc = Jref + R。以相同 Pin 下 PCE(%) = Voc × Jsc × FF(%) / Pin 为基础，对三项按六种次序替换并取平均边际贡献。Jsc 的贡献再按同一系数分成 ΔJref 和 ΔR 两部分。两者相加等于电流项，不能再加一次 Jsc 项。R 涵盖测量条件、标定和器件响应差异。它不等于某个确定的损失通道。
- 分波段差值仅在两者完整覆盖该波段，或二者具有相同积分区间时给出。差谱与累计差按共同波长区间计算。全区间不同或 2T 较小电流侧变化时，单个子结的这些值不能直接相加得到整器件变化。表观带边按原 EQE 算法估计，出现多重跃迁、采样过稀或识别不稳时留空。ΣEg/q − Voc 不能直接归因于非辐射复合。
- 参考阅读包括 [J–V 与 EQE 电流差异研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC10482911/)、[光谱失配与校准](https://www.nlr.gov/news/video/text-spectral-mismatch-corrections)和[叠层子结 EQE 测量](https://onlinelibrary.wiley.com/doi/full/10.1002/solr.202400517)。此工具不执行太阳模拟器的绝对光谱失配校正。

## English quick start

Open JV-EQE-Studio-EN.html locally. Choose Single junction or 2T tandem. Load both datasets, or open the corresponding standalone projects in sequence. For 2T, verify the bias-isolated top and bottom spectra of the complete device in EQE Studio. Use Pair & verify to check sample identity and conditions. Choose a focus and reference scan. Under Methods, review the sign convention and calculation limits. The figures, report and CSV are generated locally. Save a separate .jveqe for each cell type. Example data are simulated. Validation used synthetic inputs and software regression tests, not independently certified devices.
