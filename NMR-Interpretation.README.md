# NMR 解析台 · NMR Interpretation (v2.1)

**Tsinghua University, Solar Energy Conversion and Storage Lab**

离线单文件科研级核磁共振波谱解析、结构预测、多谱对比与 **Nature / Science 期刊投稿出图**工具。无需服务器或外部 CDN，下载即可在本地浏览器直接打开使用。

- 中文独立单文件：[NMR-Interpretation.html](NMR-Interpretation.html)
- English standalone edition：[NMR-Interpretation-EN.html](NMR-Interpretation-EN.html) · [English README](NMR-Interpretation-EN.README.md)
- 源码与自动化验证套件：[nmr-interpretation-tool/](nmr-interpretation-tool/)（运行 `node nmr-interpretation-tool/tests/verify_nmr_suite.mjs` 可一键复现全部 63 项测试与基准数据）

---

## 核心科研功能

1. **1D 核磁谱图解析（JCAMP-DX 4.24–6.0 / Bruker TopSpin NTUPLES `.dx` / `.jdx` / CSV）**
   - 严格词法解析 AFFN 科学计数法与 ASDF (SQZ/DIF/DUP)，支持 DIF 跨行校验、多区块隔离、时域 FID 拒绝与资源上限防护。
   - 非对称基线拉平、TMS/残余溶剂最强峰自动定标（避免硅脂 0.07 ppm 与边带误定标）、核素隔离（¹³C{¹H} 去耦谱不生成伪质子积分或伪 J 值）。
   - 相邻谷底切分防重叠积分、全分辨率累积积分曲线、单峰稳态积分标定（按化学位移跟踪）、Fulmer (2010) 唯一峰匹配实验室杂质候选筛查、qNMR 摩尔比与内标法纯度计算、ACS / RSC / Wiley 多期刊实验段一键导出。
2. **分子结构绘制、¹H / ¹³C / DEPT-135 预测与实测比对**
   - 严格 SMILES 解析（校验未闭合环/括号、环起始键级、方括号电荷/显式氢、杂环价态约束 Kekulization、烯烃 E/Z 构型）与 2D 画板。
   - 不动点收敛 Morgan 对称性划分、顺序无关对称耦合矩阵、经验增量位移预测。
   - **积分容量约束**的实测 vs 预测定量比对：输出未截断加权 `MAE (ppm)`、预测质子覆盖率与实测积分解释率（避免以少量实验峰过度解释多组预测质子）。
3. **多谱图对比与峰变化假设推断（层叠 / 叠加 / 差谱）**
   - 批量有序导入、全局最近优先峰匹配、3200 点差谱 (`Target − Ref`)，区分观测事实与机理假设（动态交换、D₂O 交换、pH 质子化、定标漂移、反应转化、新增杂质信号），仅在全部定量指标满足时判定高度一致。
4. **Nature / Science 高质量期刊投稿出图工作室（参照本仓库 `JV-Interpretation` 与 `xps-figures` 架构）**
   - **精确期刊栏宽预设**：Nature 单栏 `89 mm` / 双栏 `183 mm`，Science 单栏 `57 mm` / 双栏 `121 mm` / 三栏 `184 mm`，及自定义毫米尺寸（45–250 mm）。
   - **5 种核磁出图模式**：单谱 1D NMR（支持局部放大插图框 Zoom Inset、积分曲线、自动/手工 δ 标注、溶剂 `*` 标记）、多谱层叠 (Stacked)、多谱叠加 (Overlay)、差谱 (Target − Ref)、实测 vs 预测双图。
   - **规范自检与多格式离线导出**：点坐标精确矢量 **PDF 1.7**（内嵌 Liberation Sans 字体，原生支持 `¹H`、`¹³C`、`δ`、`CDCl₃`、`DMSO-d₆`；含中文字符时提供浏览器「另存为 PDF」回退）、可编辑 **SVG**、**300 / 600 / 1200 dpi** 无压缩 RGB **TIFF** 与无损 RGB **PNG**，以及 **Source Data CSV**。
5. **2D 关联归属（COSY / DQF-COSY / TOCSY / HSQC / HMBC / NOESY / ROESY）**
   - 交互式二维等高线谱图、正交辅助线与交叉峰归属说明。

---

## 可复现的实测 Bruker 谱图基准（`verify_nmr_suite.mjs`）

在内置 8 份真实 Bruker 实验谱图上（统一条件：基线校正开启、3.0% 寻峰阈值、溶剂排除开启、执行一次自动定标、谷底防重叠积分、积分容量约束匹配与未截断加权 MAE）：

| 实测样品 | 声明 / 解码点数 | 自动定标 Δδ (ppm) | 未截断 MAE (ppm) | 预测覆盖率 | 实测积分解释率 |
|---|---:|---:|---:|---:|---:|
| Geraniol (`500 MHz, CD₃OD`) | 65,536 / 65,536 | −0.022 (CD₃OD) | **0.040** | 100.0% | 65.1% |
| L-Menthol (`500 MHz, CDCl₃`) | 32,768 / 32,768 | −0.024 (CDCl₃) | **0.053** | 100.0% | 77.3% |
| L-Isoleucine (`600 MHz, D₂O`) | 65,536 / 65,536 | −0.000 (TMS) | **0.077** | 100.0% | 87.5% |
| Methyl anthranilate (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.030 (CDCl₃) | **0.043** | 100.0% | 72.9% |
| Ethyl acetoacetate (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.029 (CDCl₃) | **0.022** | 100.0% | 97.6% |
| Benzaldehyde dimethyl acetal (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.029 (CDCl₃) | **0.050** | 100.0% | 99.2% |
| 2-Nitrotoluene (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.006 (CDCl₃) | **0.045** | 100.0% | 85.7% |
| Artemisinin (`500 MHz, CDCl₃`) | 65,536 / 65,536 | 仅验证点数还原 | — | — | — |
| **7 份结构对照均值** | **8/8 点数完整恢复** | — | **0.047 ppm** | **100.0%** | **83.6%** |

> **科学边界说明**：内置经验增量预测模型适用于常见有机小分子的辅助解析与快速筛查；复杂稠环/立体构象/顺磁体系与正式发表论文的定量 qNMR 或结构确证，仍需结合 2D 谱与人工核对。

---

## 本地重新构建与回归验证

```bash
python3 nmr-interpretation-tool/build_standalone.py
node nmr-interpretation-tool/tests/verify_nmr_suite.mjs
```

- 离线 PDF/TIFF/PNG 矢量与光栅写入器及 Liberation Sans 字体复用自本仓库 `JV-Interpretation-EN.html` / `xps-figures/`，遵循 MIT 与 SIL OFL 1.1 许可（详见 [PUBLICATION-FIGURES-LICENSE.txt](nmr-interpretation-tool/PUBLICATION-FIGURES-LICENSE.txt)）。
