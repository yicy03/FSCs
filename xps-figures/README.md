# XPS 13.0 · 期刊制图 / Publication figures

[中文单页](../XPS-Interpretation.html) · [English page](../XPS-Interpretation-EN.html) · [中文使用说明](../XPS-Interpretation.README.md) · [English guide](../XPS-Interpretation-EN.README.md)

## 使用方法

1. 导入数据，核对结合能、光源、校准、背景与拟合区间。在主图、导出窗口、多谱图对比或联合拟合中打开 **期刊制图**。导入的实测谱可以直接绘制。需显示拟合线、分峰和残差时先执行拟合。
2. 单谱和多谱区组图沿用各自的分析窗口。多谱区和联合拟合可选最多 6 个面板。叠加、分层叠谱和差谱可选 2–12 条具有共同能窗的谱线。用箭头将基准排在第一、目标排在第二。差谱只显示这两条曲线及目标减基准，所有选中谱图都参与确定共同能窗。
3. 选择预设或自定义毫米尺寸，以 pt 设置文字和线条。图内默认使用英文。可修改图例、组分名、配色、线型和峰标注。自动标记只显示已检测的峰位或拟合中心。手工标注每行写能量与名称，例如 `284.8 C–C`，请自行核实归属。
4. 检查警告和可读性，再导出可编辑 PDF、SVG 或白底 RGB PNG、TIFF（300、600、1200 dpi）。可另存作图数据 CSV。PDF 嵌入 Liberation Sans，支持常见化学上下标。含中文等缺字时请选系统打印为 PDF、SVG 或位图，并核查目标设备的字体。
5. 选 **保存版式到项目**，关闭制图窗后导出项目 JSON。重新打开项目再选 **恢复已存版式**。每个项目保存一套版式。需要多套时请分别导出项目。

## 数据含义

- 结合能从左向右递减。图中保留分析阶段已有的能轴与传输校正，不做额外平滑或峰顶对齐。单谱遇缺口断线。对比使用分析模块的共同网格与归一化，不能据归一化峰高判断浓度。
- 残差等于输入强度减去含背景的总拟合。显示的各分峰均已叠加同一背景，每一对受约束的自旋轨道双峰算一个组分。重建总谱需先扣除各分峰自带的背景，求和后再加一次背景。
- CSV 记录谱图、横坐标、曲线、归一化除数、背景类型、能轴平移量和缺口标记。分层叠谱的垂直错位仅用于显示。内置示例带 SIMULATED 标识。绘图设置不会重新拟合或改变原始数组。

## Workflow

Import spectra, check energy calibration and the working window, then open **Publication figure** from the main plot, export dialog, spectrum comparison or joint fit. Fit first if you want to show the model. Use one spectrum, up to six panels, or 2–12 spectra for overlay, stacked or difference views. The first two scans define reference and target, in that order. The difference is target minus reference. All selected scans set the common range. No extra smoothing or peak alignment is applied.

Set the final size in mm and type and stroke sizes in pt. Use arrows to reorder scans. Edit legends, components and annotations. Automatic annotations show measured peak positions or fitted centers. Check chemical assignments independently. Component curves include the shared background for display. Subtract this baseline from each curve before summing and add it back once. Each constrained doublet is one component. Residuals are input minus the full model.

Export PDF with embedded fonts, SVG with editable text, RGB PNG or uncompressed RGB TIFF at 300, 600 or 1200 dpi. For characters outside the PDF font use system print, SVG or raster output. Plot CSV includes source, energy corrections, normalization divisors and gap flags. Stacking offsets are visual only. **Save layout in project**, export the project JSON, reopen it, then choose **Recall saved layout**. Save a separate project for each layout.

## 栏宽与来源 / Dimensions and sources

| Width presets | mm |
|---|---|
| [Nature figure guide](https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/) | 89, 183 |
| [Science author instructions](https://www.science.org/content/page/instructions-preparing-revised-manuscript) | 57, 121, 184 |

栏宽仅供排版参考，投稿前核对目标期刊、文章类型及当前阶段的要求。The presets are starting sizes. Check the current journal instructions and inspect the figure at final size.

The physical sizing and local export workflow follow [JV 中文版](../JV-Interpretation.html) and [JV English](../JV-Interpretation-EN.html). The PDF and raster writers and font data are adapted from the English JV file at blob `0208913e`. See [MIT and SIL Open Font License notices](LICENSE.txt). The XPS data layers and plotting logic live in `data.js` and `draw.js`. The two HTML builds inline all runtime assets. No network or external font service is required.

## 构建与测试 / Build and test

Run from the repository root with Python 3 and Node.js 20+. The last two commands require `linkedom@0.18.12` on NODE_PATH. See the [dependency setup](../xps-interpretation-tool/README.md).

```sh
python3 xps-interpretation-tool-cn/build.py
python3 xps-interpretation-tool/build.py
node xps-figures/test.cjs XPS-Interpretation.html
node xps-figures/test.cjs XPS-Interpretation-EN.html
```
