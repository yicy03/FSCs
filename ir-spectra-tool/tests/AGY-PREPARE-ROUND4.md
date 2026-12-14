# 预备任务：为第 4 轮盲测准备数据

Codex 正在改代码（第 4 轮：弱线门槛体系化 + 规则自洽性 + 类别覆盖边界）。你的任务是**并行准备 round4 的盲测数据**。

## 背景

`tests/FORWARD-SUMMARY.md` 记录了三轮盲测的结论。第 4 轮要修三件事：

| 要修的 | 具体 |
|---|---|
| 弱线门槛 | 己腈 1629.7/rel 0.0569 被读成 alkene、碘苯 886.0/rel 0.0394 被读成 alkene、八甲基环四硅氧烷 1609.6/0.0549 与 1554.6/0.0685 被读成 aromatic |
| 规则自洽性 | `Possible anhydride` 规则只要求一个窗口（1855–1810）却写"look for the second carbonyl"，导致辛酰氯（1810 是酰氯特征）被判成酸酐 |
| 类别覆盖 | round3 显示 silicon / nitro / sulfur / acid_halide / nitrile / anhydride 六类几乎都不能确认 |

## 你的任务

### 第一步：扩充候选池

`tests/select_forward_set.py` 里有 61 个候选，已下载 54 条，还有 7 条没下到（`fb_cinnamonitrile`、`fb_diethylamine`、`fb_benzyl_amine`、`fb_trimethyl_phosphate_gas`、`fb_diisopropyl_ether`、`fb_diethyl_oxalate`、`fb_ethyl_lactate`）。

**先把这 7 条抓下来**——`tests/fetch_forward_set.py` 已经修好了限流与命名匹配的问题。然后**再扩充至少 15 个新候选**。

### 第二步：选样必须覆盖本轮要修的判据

这是重点。round4 的成败取决于能否测到**弱线门槛**：

**A. 弱线样本（负对照）**——用来验证新门槛挡住了误判：
- 腈类：己腈（已有）、**庚腈、辛腈、苯甲腈、丙烯腈**（不同长度与取代）
- 卤代芳烃：碘苯（已有）、**溴苯、氯苯、对氯甲苯**
- 饱和硅烷：**八甲基环四硅氧烷（已有）、六甲基二硅氧烷、十四甲基五硅氧烷**
- 酯与酸酐：辛酰氯（已有）、**乙酰氯、丙酰氯、苯甲酰氯、醋酐**（真酸酐）
- 硝基与砜类：**硝基甲烷、硝基乙烷、二苯砜、二苯亚砜、硫酸二甲酯**
- **弱带官能团**：含真正很弱但可确认的带的化合物（如环己烯、马来酸酐的弱 C=C）

**B. 边界样本（正对照）**——用来验证新门槛没挡住真实弱带：
- 已知真实弱带的实例：**马来酸酐**（弱 C=C 0.0374）、**环己烯**（弱伸缩 0.0622）、**苯乙烯**（0.1500/0.4138）
- 真实醇：正丁醇、正己醇、叔丁醇、苄醇、苯酚
- 真实炔：1-戊炔、1-己炔、1-庚炔、1-辛炔、苯乙炔、**2-丁炔**（非端炔，只有 C≡C 无 ≡C–H）
- 真实胺：正丁胺、环己胺、二乙胺、三乙胺、苯胺
- 真实酯与酸酐：**邻苯二甲酸酐、醋酐、苯甲酸酐、苯甲酸乙酯**
- 真实硅烷：六甲基二硅氧烷、**三甲基氯硅烷**

**C. 相态多样性**——这是第 3 轮没做够的：
- **气相、液相、固态、溶液各若干**。相态影响键位（1-甲基环己烯的 C=C 区因 CCl₄ 吸收被掩蔽，而它的 NIST 条目没写相态，工具就给不出诊断）
- 特别留意**同一种化合物有多个 NIST 条目**的（不同相态/不同溶剂），挑覆盖最全的那个

### 第三步：每条都要写具体理由

`why` 字段要具体到"检验哪条规则的哪个条件"，例如：

- ✅「检验 alkene_substitution 的 C=C 伴随带门槛：正己腈的 C#N 在 2250，窗口内只有一条弱线，不得读成烯烃」
- ❌「增加多样性」

### 第四步：建 round4

- `tests/samples/forward/round4/CANDIDATES.tsv`（**6 条**，与 round1/2/3 零重复）
- `tests/samples/forward/round4/MANIFEST.tsv`（CAS、相态、点数）
- 沿用 `tests/make_forward_round.py` 的写法；**保持那个文件现有行为不变**（它现在写的是 round1，你可以加参数或另建目录）

### 第五步：验真

每条下载到的谱核实：`##CAS REGISTRY NO` 与 MANIFEST 一致、`##STATE`、`##NPOINTS`、`irana.peakfind.load_spectrum` 能加载。

**不要运行 `tests/run_forward_test.py`**——那会让工具提前看到答案。

## 交付物

- 扩充后的 `tests/select_forward_set.py`
- `tests/samples/forward/round4/CANDIDATES.tsv` 与 `MANIFEST.tsv`（6 条）
- `tests/samples/forward/SETUP-NOTES-R4.md`：round4 覆盖了哪些判据、相态分布、放弃的化合物及原因
- 抓取结果统计（区分"真的没有 IR 谱"与"请求失败"）

## 纪律

- **不要修改** `irana/`、`data/`、`build/`——规则正在被改
- **不要运行** `tests/run_forward_test.py`
- **不要修改** round1/2/3 的任何文件
- NIST 确实没有 IR 谱的化合物就放弃换别的，不要硬凑
- 抓取若大量失败，用 `curl -sS --max-time 40 'https://webbook.nist.gov/cgi/cbook.cgi?JCAMP=<CAS>&Index=0&Type=IR' | head -3` 核实是限流还是无谱

在最终回复里给出：round4 的 6 条清单与各自检验的判据、相态分布、抓取成败统计、放弃的化合物及原因。
