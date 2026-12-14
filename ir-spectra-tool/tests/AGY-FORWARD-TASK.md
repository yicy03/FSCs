# 交给 agy 的任务书：IRANA 前瞻盲测

你在 `~/ir-spectra-analyzer` 仓库里执行一次**真正的前瞻盲测**。请先完整阅读 `tests/FORWARD-BLIND-SPEC.md`（完整规格），那是这次任务的全部细节。

## 一句话背景

这个 IR/Raman 谱解析工具（IRANA）此前所有的验证都在**已知样品**上做回放——从来没在**规则冻结之后**、面对**从未见过的真实谱**上检验过。这次盲测就是补上这一课。

## 最重要的三条纪律

1. **规则必须冻结在 `4936e89`**（标签 `forward-blind-base-2026-12-13`）。
   开始前先跑 `git rev-parse HEAD` 和 `git status --short` 并记录到报告里。
   **盲测期间绝对不许改** `irana/`、`data/`、`build/` 下的任何文件——改了这次盲测就作废了。
2. **答案早于数据**：`tests/samples/forward/CANDIDATES.tsv` 里的 `classes` 列（预期官能团类别）是在下载任何谱**之前**写定的。工具运行时**不得**看到化合物名或这些类别。
3. **只跑一次**。`tests/run_forward_test.py` 跑完就定案。结果不好看也如实记录，**不要回头改阈值再重跑**。

## 执行顺序

```sh
cd ~/ir-spectra-analyzer

# 0. 记录冻结证据
git rev-parse HEAD
git status --short

# 1. 抓取谱（若 forward/ 下 .dx 数量少于候选数）
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/fetch_forward_set.py

# 2. 跑盲测（只跑一次）
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/run_forward_test.py

# 3. 确认现有 43 个套件仍全过（回归，不是盲测的一部分）
for t in tests/test_*.py; do PYTHONPATH=. /opt/homebrew/opt/python@3.12/bin/python3.12 "$t" >/dev/null 2>&1 || echo "FAIL $t"; done
```

## 逐条核对（不能只看总数）

对每一条降级或失败的谱，判断它是**工具的缺陷**还是**样品/相态的物理限制**，并给出可核查的依据。

判据：
- 证据**确实在谱里**、工具却没给 found → **真缺陷**（指出哪条规则、哪个阈值不够）
- 证据**确实不在谱里**（低于噪声、窗口重叠、气相 vs 溶液差异） → **物理限制**，不是缺陷
- 工具给了**错误的 found** → **严重缺陷，最高优先级**

**特别检查 `alkyl_halide` 与 `phosphorus`**：工具的既定立场是"IR 单独不能确立"，预期是 indeterminate/missing。若它给出 found，那是过度断言，必须重点报告。

**注意相态**：气相、固态、溶液的键位不同，NIST 上同一种化合物常有多条谱。抓取脚本会打印相态与点数，请据此判断差异是否合理。

## 交付物

`tests/samples/forward/FORWARD_REPORT.md`（中文，保留工具英文原话），包含：

1. 样本清单：slug、CAS、相态、点数、预期类别、实际判定
2. 判定分布：五级各多少条、占比
3. **逐条失败分析**：每条降级/失败的谱 + 工具原话 + 你的判断（缺陷 / 物理限制）
4. **过度断言清单**（若有）
5. 结论：在从未见过的样品上表现如何；确认率 vs 仅带位证据率；与题内已知结果（`CAPABILITY-AUDIT.md`：31 个 NIST 谱 14 found / 11 band / 1 overlapped）对比**是否在未见样品上明显退化**；泛化能力判断；还需要什么新数据
6. **冻结纪律的证据**：贴 `git rev-parse HEAD` 与 `git status --short` 的实际输出

## 不要做

- 不要改 `irana/`、`data/`、`build/`
- 不要为让数字好看而调阈值
- 不要重复运行直到结果满意
- 发现的缺陷**写进报告**，不要动手修（修复是盲测记录之后的事）

跑完后，在最终回复里给出：判定分布、逐条失败清单的要点、泛化判断、以及 commit 状态证明。
