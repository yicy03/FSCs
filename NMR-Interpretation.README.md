# NMR 解析台 · 中文版 v2.0

Tsinghua University, Solar Energy Conversion and Storage Lab

直接用浏览器打开 [NMR 解析台](NMR-Interpretation.html)（另有[英文版](NMR-Interpretation-EN.html)）。全部解析引擎、结构预测模型、2D 关联图谱与 8 份真实 Bruker 实验谱图均内联于单文件，**无需安装、无需服务器、完全离线本地运行**。

## 核心科研工作区

1. **1D 谱图解析**：支持拖拽或导入原生 Bruker TopSpin `.dx`（含 JCAMP-DX 6.0 NTUPLES 与 `##.SHIFT REFERENCE`）、MestReNova `.jdx` 及 `.csv/.tsv` 实测谱图；提供非破坏性**自动基线拉平**、**TMS/残余溶剂一键自动定标**、噪声自适应寻峰与积分、点击峰表行局部聚焦缩放、单峰基准积分标定、游标测 $J$、**Fulmer (2010) 常见实验室溶剂与硅脂杂质筛查**、**qNMR 摩尔比/内标纯度计算**、**ACS / RSC / Wiley 多期刊实验段一键导出**以及出版级矢量 **SVG 导出**。
2. **结构绘制与预测**：内置交互式 2D 化学结构画板与 SMILES 解析器，实时预测 `¹H` / `¹³C` / `DEPT-135` 谱图（支持 `CDCl₃`、`DMSO-d₆`、`CD₃OD`、`D₂O` 溶剂选择与原子↔谱峰双向高亮），并可将预测谱直接叠加至实测 1D 谱图进行 **MAE 与质子覆盖率定量结构校验**。
3. **多谱图对比与峰变因**：支持批量导入多张实测谱或一键引入当前 1D/预测谱，提供 **层叠 (Stacked)**、**同轴 (Overlay)** 与 **差谱 (Target − Ref)** 模式、单图层缩放与零点偏移对齐，自动追踪消失/新增/位移/展宽/裂分坍塌峰并推断物理化学成因（反应转化、D₂O 交换、酸催化快交换、pH 质子化、VT-NMR 动态合并、场强效应与批次杂质）。
4. **2D 关联归属**：交互式浏览 COSY、DQF-COSY、TOCSY、HSQC（非对映异位 $\text{CH}_2$ 提示）、HMBC（直接键连 $^1J_\text{CH}$ 突破伪影双峰预警）、NOESY 与 ROESY 关联路径。

## 实测 Bruker 谱图验证基准

全部 8 份内置实测谱图来自公开 Bruker 实验数据集，解码点数均达到 100% 比特级无损还原；在 7 份具完整 SMILES 结构的实测 ¹H 谱上，预测谱 vs. 实测谱定量校验结果如下（Fulmer 杂质误报均为 0）：

| 实测样本 | 谱仪条件 | 解码点数 | 自动定标 | 预测 vs 实测 MAE | 质子覆盖率 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 香叶醇 Geraniol | 500 MHz $\text{CD}_3\text{OD}$ | 65,536 / 65,536 | $\text{CD}_3\text{OD}$ `−0.022` | **0.029 ppm** | 100.0% |
| 薄荷醇 L-Menthol | 500 MHz $\text{CDCl}_3$ | 32,768 / 32,768 | $\text{CDCl}_3$ `−0.024` | **0.044 ppm** | 100.0% |
| L-异亮氨酸 Isoleucine | 600 MHz $\text{D}_2\text{O}$ | 65,536 / 65,536 | TMS `−0.006` | **0.053 ppm** | 100.0% |
| 邻氨基苯甲酸甲酯 | 400 MHz $\text{CDCl}_3$ | 16,384 / 16,384 | $\text{CDCl}_3$ `−0.030` | **0.077 ppm** | 100.0% |
| 乙酰乙酸乙酯 | 400 MHz $\text{CDCl}_3$ | 16,384 / 16,384 | $\text{CDCl}_3$ `−0.029` | **0.022 ppm** | 100.0% |
| 苯甲醛二甲缩醛 | 400 MHz $\text{CDCl}_3$ | 16,384 / 16,384 | $\text{CDCl}_3$ `−0.029` | **0.050 ppm** | 100.0% |
| 邻硝基甲苯 2-Nitrotoluene | 400 MHz $\text{CDCl}_3$ | 16,384 / 16,384 | $\text{CDCl}_3$ `−0.006` | **0.042 ppm** | 100.0% |
| **7 化合物平均** | — | **100% 无损** | **7 / 7 命中** | **0.045 ppm** | **100.0%** |

## 源码与重建

源码位于 `nmr-interpretation-tool/`。需要 Python 3 和 Node.js：

```sh
cd nmr-interpretation-tool
python3 build_standalone.py
cp NMR-Interpretation.html NMR-Interpretation-EN.html ..
```

构建脚本会自动对全部内联 JS 执行 `node --check` 语法校验，并对英文版执行零中文残留检查。
