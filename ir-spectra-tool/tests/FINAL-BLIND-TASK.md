# 终局盲测任务书：17 条分层未见集

**执行者：Codex**（本轮角色为盲测方）
**规则冻结点**：`189db8a`（标签 `forward-blind-r8-2026-12-14`）
**盲测集**：`tests/samples/forward/final/CANDIDATES.tsv`（17 条，答案已登记）

## 这是什么

八轮迭代之后第一次做**高统计力**的前瞻盲测：17 条从未进过任何盲测的谱，覆盖 16 个类别、四种相态。

前七轮的盲测集都是 6 条——agy 在第 4 轮评审里指出，6 条的二项标准误高达 ±17–20%，`3/8` 与 `5/8` 只差两个判定，而且容易诱导"看 6 条改 6 条"。这次扩到 17 条。

## 纪律

1. **答案先于数据**：`final/CANDIDATES.tsv` 的 `classes` 列在下载任何谱**之前**已写定，工具从未见过化合物名
2. **规则冻结**：开始前记录 `git rev-parse HEAD` 与 `git status --short`
3. **只跑一次**：`run_forward_test.py` 若已产出结果，先读，不要覆盖
4. **不得修改** `irana/`、`data/`、`build/`——改了这次盲测作废
5. **不得修改** round1–8 的任何文件

## 执行

```sh
cd ~/ir-spectra-analyzer
git rev-parse HEAD
git status --short

/opt/homebrew/opt/python@3.12/bin/python3.12 tests/run_forward_test.py
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/check_round.py final --against round4
```

`run_forward_test.py` 现在会自动遍历所有含 `CANDIDATES.tsv` 的目录（含 `final/`）。

## 分析要求

对 17 条**每一条**：

1. **工具原话**（逐字引用 findings）
2. **谱里有哪些带**（波数 + 相对强度，自己用 `irana.peakfind.load_spectrum` 和 `irana.interpret.analyze` 量）
3. **判定是工具缺陷还是物理限制**——相态、点数、溶剂、噪声底都要考虑
4. **与基线对照**：`STRATIFIED-BASELINE.md` 里有每类的分层基线，逐类比

## 三个扫描都要跑

```sh
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/sweep_forward_pool.py
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/sweep_molecule_claims.py
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/sweep_high_confidence.py
```

**过度断言以分子式判据为准**（`sweep_molecule_claims.py`），因为它有 130/130 的 `##MOLFORM` 覆盖，不依赖化合物名字模式。

同时报告**名称判据与分子式判据为何可能不一致**——第 8 轮引入了两层判据，它们回答的是不同问题。

## 必答的三个问题

1. **泛化结论**：在 17 条未见谱上，确认率是多少？与分层基线（每类 ≥5 条）比，是否退化？**这是八轮以来第一次有统计力的泛化估计**
2. **过度断言**：分子式判据下有几例？逐例给出是工具错还是期望表错
3. **剩余能力边界**：哪些类别在未见样本上仍然确认不了？是物理限制、规则缺失，还是期望表标注的边界

## 还要回答

- **这次盲测暴露了什么前面七轮没发现的问题？**
- **下一轮该做什么、不该做什么？**（如果已到收益递减点，请直说）
- **方法论**：17 条够不够？覆盖是否均衡？分层基线该怎么用？

## 交付物

- `tests/samples/forward/final/FORWARD_REPORT.md`：冻结证据、样本清单（相态/点数）、五级判定表、逐谱分析、过度断言、与基线对照、泛化结论
- `tests/samples/forward/final/REVIEW.md`：建设性评审 + 明确说哪些不该改
- 最终回复里把**事实**与**建议**明确分开

## 纪律提醒

- **每个数字自己重跑**，不采信任何自述
- **区分「事实」与「推断」**，推断要标明
- 此前实现方曾把 `band` 说成 `found`，也曾把 1-丁醇的 `band` 列为过度断言——这类错误要避免
- 不要为了让结论好看而调整判据
