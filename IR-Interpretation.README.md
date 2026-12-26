# 红外与拉曼光谱解析

[中文版](https://yicy03.github.io/FSCs/IR-Interpretation.html) · [English](https://yicy03.github.io/FSCs/IR-Interpretation-EN.html) · [英文说明](IR-Interpretation-EN.README.md)

下载任一 HTML 即可在本地浏览器中打开。两版使用同一个解析引擎、知识库和绘图模块。切换语言会保留数据、当前选谱及批注。中文界面保留英文版的详细判据、文献和部分原始提示，便于逐项核对。导入文件在本地处理。

## 导入与核对

- 单谱可拖入 JCAMP-DX（.dx、.jdx）或双列文本与 CSV。横轴为波数，单位 cm⁻¹。建议在 CSV 标题行明确标注 `Wavenumber,Absorbance` 或 `wavenumber_cm-1,transmittance_percent`。没有明确单位时请检查信号方向。
- 同一样品的拉曼数据可作为第二个文件导入。导入两张或更多红外谱时请用 **导入多张红外谱**，或先将第二个文件的用途改为多谱对比。
- 选择具体谱图可单独检查结构、候选归属、峰位、半峰宽和人工批注。峰表与批注请在关闭页面前导出。酰卤等类别需独立证据支持。
- 红外对比可切换叠加、层叠、差谱。固定参照谱和目标谱后，Δ 为目标波数减参照波数，负值对应红移。配峰考虑距离、峰宽和归属，每个峰至多配对一次。仪器分辨率和局部采样间隔会影响有效阈值。频率接近并不能确认振动模式相同。

## 期刊作图

1. 导入数据后点击 **期刊作图**。也可以从多谱对比区点 **绘制对比图**，或从当前样品点 **绘制单谱图**。多谱入口会沿用视图、参照谱、目标谱、可见谱线以及缩放区间。
2. 选择图形类型和信号。原始信号按输入方向显示，分数透过率按百分数表达。处理后信号使用分析区的透过率转换、基线和 ATR 设置。逐谱归一化采用每条完整曲线的最小值与最大值。差谱在共同覆盖范围内线性插值后按目标谱减参照谱计算。
3. 选择栏宽或自定义尺寸。图内英文坐标标题可直接编辑。可改图例、配色、线型、线宽、分图编号、坐标上下限、波数方向、边框和网格。标注可以自动挑选当前范围的强峰，也可手动勾选实测峰并输入文字。标注过密时优先保留突出度较高的峰，检查预览下方的提示。
4. 导出前核对样品名称、单位、截断提示、实际图幅和字号。绘图使用采样点连线，遇到明显缺口会断开。层叠图使用相同的纵轴比例。独立归一化后请勿用峰高直接推算浓度。
5. **绘图数据 CSV** 保存绘图范围内的波数、信号、单位与分段编号，便于复核。它和解析区的峰表、位移表用途不同。

| 版式参考 | 预设宽度 |
|---|---|
| [Nature 图版指南](https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/) | 单栏 89 mm，双栏 183 mm |
| [Science 修稿指南](https://www.science.org/content/page/instructions-preparing-revised-manuscript) | 单栏 57 mm，双栏 121 mm，三栏 184 mm |

栏宽只提供排版起点。请按具体期刊、栏目及投稿阶段核对最新要求。在图注中说明测试方式、样品条件、预处理和归一化方法。演示曲线仅用于测试。

| 格式 | 使用建议 |
|---|---|
| PDF | 矢量曲线和文字，嵌入 Liberation Sans。中文或缺失字形会提示通过浏览器打印为 PDF，请用无边距、100% 缩放并关闭页眉页脚。 |
| SVG | 保留矢量路径和文字，便于排版与编辑。中文字体取决于目标设备。 |
| PNG | 无损 RGB，支持 300、600、1200 dpi。 |
| TIFF | 无压缩 RGB，支持相同的分辨率，文件较大。 |

## 源码与验证

在 `ir-spectra-tool` 目录运行 `python3 make_browser_build.py` 和 `python3 assemble_html.py`，同时生成两种语言入口。源文件位于 [build/figures](ir-spectra-tool/build/figures/)，绘图格式导出沿用仓库中的 JV 实现。字体许可见 [OFL.txt](ir-spectra-tool/build/figures/OFL.txt)。

安装 pytest 和 Node.js 后，运行 `python3 -m pytest -q tests/test_publication_plot.py` 可验证图幅、坐标、图例、峰标注、缺口及双语构建。
