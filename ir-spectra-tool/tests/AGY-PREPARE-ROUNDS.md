# 预备任务：为第 2、3 轮盲测准备数据

Codex 正在改代码（第 2 轮修复）。你的任务是**并行准备后续两轮的盲测数据**，不要等它改完。

## 背景

`tests/samples/forward/` 下已有 14 条下载好的 NIST 谱和 `CANDIDATES.tsv`（25 个候选的完整清单）。第 1 轮用了其中 6 条。

`tests/FORWARD-LOOP-PROTOCOL.md` 规定了纪律，你必须遵守，尤其是：
- **答案先于数据**：期望类别在下载之前就写定
- **不得复用已进过盲测的化合物**
- **每轮的样本与结果要分目录留档**，不覆盖

## 你的任务

### 第一步：扩充候选池

`tests/select_forward_set.py` 里的 `CANDIDATES` 列表是当前 25 个候选。你要**扩充**它，新增至少 **24 个**此前从未用过的化合物，凑够两个各 6 条的轮次（round2、round3）。

**排除规则**（`select_forward_set.py` 已有实现，直接复用）：按 slug 和按 CAS 双重排除已用过的样本。还要排除 `tests/samples/forward/` 里已下载的 14 条。

**选样要能检验第 2 轮修的三件事**（Codex 正在修）：

| 第 2 轮修的缺陷 | round2 / round3 怎么检验 |
|---|---|
| 过度断言：弱带擦容差边就触发烯烃/醇确认 | 选**含真实双键**的化合物（必须能被正确确认）、**含真实羰基但不含双键**的化合物（不该被判烯烃/醇）、以及**含弱带**的化合物 |
| 端炔的 ≡C–H 被醇/胺抢占 | 选**更多端炔**（气相与液相各一）、**真实伯胺**（改规则后仍要能识别）、**真实醇** |
| 腭基阈值是否保守 | 选**多个腭基**（不同相态、不同取代），让强度分布有足够样本 |

另外建议覆盖这些**目前判定较弱或从未测过的类别**：sulfoxide / sulfone、nitro（芳香与非芳香）、alkene（各种取代模式）、anhydride、acid_halide、amine（伯仲叔）、siloxane。

### 第二步：写选样理由

每个候选要有一句 `why`，说明**它检验什么**。理由要具体到"某条规则的哪个条件"，不要写"增加多样性"这种空话。

### 第三步：抓取

```sh
cd ~/ir-spectra-analyzer
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/fetch_forward_set.py
```

**注意**：`fetch_nist_spectra.best_spectrum()` 把"请求失败"和"谱不存在"混为一谈——NIST 限流时会把本来有谱的化合物报成 "no IR spectrum"。`tests/fetch_forward_set.py` 已经修好了这一点（区分两者、并发降到 3、重试 3 次）。如果仍有大量 REJECT，先确认是限流还是真的没有谱：

```sh
curl -sS --max-time 40 "https://webbook.nist.gov/cgi/cbook.cgi?JCAMP=<CAS>&Index=0&Type=IR" | head -3
```

### 第四步：组建 round2 与 round3

用 `tests/make_forward_round.py` 的做法，为每轮建 `tests/samples/forward/round<N>/CANDIDATES.tsv`，各 6 条。**round2 和 round3 不得共用化合物。**

注意 `make_forward_round.py` 目前只写 round1。你可以照它的写法扩展成参数化（`--round 2`），或者直接新建 round2/round3 目录并写各自的 CANDIDATES.tsv——**保留 make_forward_round.py 的现有行为**，不要破坏它。

### 第五步：验真

对每个下载到的谱，核实：
- JCAMP 头里的 `##CAS REGISTRY NO` 与 MANIFEST 记录一致
- `##STATE`（气相/固态/溶液）与 `##NPOINTS`
- 谱能正常加载（用 `irana.peakfind.load_spectrum`）

**不要运行工具去"看结果"**——答案已经写定，看结果就污染了盲测。跑 `run_forward_test.py` 是留给盲测执行环节的，**你不要跑**。

## 交付物

- 扩充后的 `tests/select_forward_set.py`（新增候选 + 每条的理由）
- `tests/samples/forward/round2/CANDIDATES.tsv` 与 `round3/CANDIDATES.tsv`（各 6 条，含 why）
- `tests/samples/forward/round2/MANIFEST.tsv` 与 `round3/MANIFEST.tsv`（相态、点数、CAS）
- 抓取结果报告：每条写成功/失败与原因（区分"真的没有 IR 谱"与"请求失败"）
- `tests/samples/forward/SETUP-NOTES.md`：两轮各覆盖了哪些能力、为什么这样选、有哪些化合物因为 NIST 无谱而放弃（以及是否换了替代品）

## 纪律

- **不要修改** `irana/`、`data/`、`build/` 下的任何文件——规则正在被改，盲测要等它冻结
- **不要运行** `tests/run_forward_test.py`——那会让工具提前看到答案
- **不要修改** `tests/samples/forward/round1/` 的任何文件
- 化合物若 NIST 确实没有 IR 谱，就放弃并换一个，**不要硬凑**

在最终回复里给出：两轮各 6 条的清单与覆盖点、抓取成败统计、放弃的化合物及原因。
