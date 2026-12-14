# 前瞻盲测规格：交给 agy 执行

仓库：`~/ir-spectra-analyzer`（IRANA）
规则冻结点：commit `4936e89`，标签 `forward-blind-base-2026-12-13`
执行者：**agy**（Google Antigravity CLI）
测试数据：`tests/samples/forward/`

## 这是一次真正的前瞻盲测，纪律不可让步

1. **答案在下载样品之前就已写定**：`tests/samples/forward/CANDIDATES.tsv` 里的 `classes` 列是预期官能团类别，在抓取 NIST 谱**之前**由 `tests/select_forward_set.py` 写定。它们不是根据工具输出反推的。
2. **规则已冻结**：`4936e89`。盲测期间**不得修改** `irana/` 下的任何逻辑、阈值或知识库。任何改动都会让这次盲测失效。
3. **样品是从未见过的**：已排除仓库里全部 131 个用过的 slug 与 125 个用过的 CAS（`select_forward_set.py` 按 slug 和 CAS 双重排除）。
4. **工具不得看到化合物身份**：运行器只喂文件字节和类别列表，`expect` 不传给 `analyze()`。化合物名、CAS、预期类别只在评分阶段使用。
5. **只跑一次**：结果落盘后不得回头改规则再重跑。若结果不理想，如实记录。

## 你的任务（agy）

### 阶段 0　准备

```sh
cd ~/ir-spectra-analyzer
git rev-parse HEAD          # 必须是 4936e89...（冻结点）
git status --short          # 工作树应只有 tests/ 下的新文件，irana/ 不应有改动
```

**若 `irana/` 或 `data/` 有任何改动，停下来报告，不要继续**——那说明规则没有真正冻结。

抓取尚未完成时（`tests/samples/forward/*.dx` 数量少于候选数），先执行抓取：

```sh
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/fetch_forward_set.py
```

抓取脚本会打印每个化合物的 CAS、状态（气相/固态/溶液）、点数。**把这些原样记录下来**——相态是解释结果的关键（气相单体的键位与固态/溶液不同）。

### 阶段 1　跑盲测

```sh
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/run_forward_test.py
```

它会写出 `tests/samples/forward/RESULTS.tsv` 并打印判定分布。

### 阶段 2　逐条核对（**不能只看总数**）

对**每一条**失败或降级的谱，逐条回答：

1. 工具给了什么判定（found / possible / band / overlapped / missing / indeterminate）
2. 工具的 findings 里说了什么
3. **这是工具的错，还是样品/相态的物理限制？**
   - 气相谱：单分子、转动线精细结构、可能与 NIST 的凝聚相数据不同
   - 溶液谱：溶剂会遮蔽某些带
   - 固态：氢键、晶格效应会移动键位
4. 给出可核查的依据（哪些带在、哪些不在、窗口在哪）

### 阶段 3　判断有没有真问题

**关键判据**（区分"工具错了"和"物理上做不到"）：

- 若工具**该给 found 却给了 band/missing**，且证据在谱里确实存在 → **真缺陷**，要指出具体哪条规则、哪个阈值、为什么不够
- 若工具给了 band/missing，而证据**确实不在谱里**（低于噪声、窗口重叠、相态差异） → **不是缺陷**，是物理限制
- 若工具给了**错误的 found**（比如把别的官能团当成这个） → **严重缺陷**，优先报告

**特别检查 `alkyl_halide` 与 `phosphorus` 两类**：它们的立场是"IR 单独不能确立"，所以预期是 `indeterminate`/`missing`。**如果工具对它们给出了 `found`，那是过度断言，属于严重问题。**

### 阶段 4　报告

写入 `tests/samples/forward/FORWARD_REPORT.md`：

1. **样本清单**：每个化合物的 slug、CAS、相态、点数、预期类别、实际判定
2. **判定分布**：五级判定各多少条，占比
3. **逐条失败分析**：每条降级/失败的谱，附工具原话与你的判断（缺陷 / 物理限制）
4. **过度断言清单**（若有）——最高优先级
5. **结论**：
   - 这个工具在**从未见过的样品**上表现如何
   - 确认率与"仅带位证据"率各是多少
   - 与题内已知结果（`CAPABILITY-AUDIT.md` 的 31 个 NIST 谱：14 found / 11 band / 1 overlapped）对比，**是否在未见样品上明显退化**
   - 泛化能力的判断，以及**还需要什么样的新数据**才能进一步验证
6. **冻结纪律的证据**：贴出 `git rev-parse HEAD` 与 `git status --short` 的实际输出，证明盲测期间未改规则

## 纪律

- **不要修改 `irana/`、`data/`、`build/`** 下的任何文件
- **不要为了让数字好看而改阈值**
- **不要重跑直到结果好看**
- 如果发现工具确有缺陷，**写进报告，不要动手修**——修复是下一轮的事，且必须在盲测记录之后
- 报告用中文写，但保留工具的英文原话

## 可用命令

```sh
cd ~/ir-spectra-analyzer
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/fetch_forward_set.py   # 抓取（若未完成）
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/run_forward_test.py    # 跑盲测
PYTHONPATH=. /opt/homebrew/opt/python@3.12/bin/python3.12 tests/test_*.py  # 确认 43 套件仍全过
```

注意：**`run_forward_test.py` 只跑一次**。若它已经产出 `RESULTS.tsv`，不要覆盖，先读现有结果。
