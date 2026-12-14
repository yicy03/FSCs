# 预备任务：为最终验证扩充盲测池（分层基线）

agy 在第 4 轮评审里对盲测方法本身提了几条意见，其中一条直接影响最终验证：

> 每轮 6 条太小，难以给出稳定统计率，且易诱导"看 6 条改 6 条"的过拟合。6 条（6–8 个 class-spectra）的二项标准误高达 ±17–20%，`3/8 (37.5%)` 与 `5/8 (62.5%)` 在统计学上几乎只差 2 个判定。
>
> 建议：把单轮正式 blind set 扩大到 **12–18 条**（每个大类最多 1–2 条，并刻意混入气相 + 溶液/液膜/KBr、共轭 + 非共轭、单官能团 + 双官能团），或者**用 6 条"靶向正反对照" + 12 条"分层抽样未见池"合并计分**。
>
> 按 20 个类别建立**分层基线表**（每类 ≥ 5 条跨相态/链长/共轭样本，而非每轮临时抽 1 条）。

## 你的任务

第 5 轮正在改代码。你要**并行把池子扩到能做分层基线**。

### 第一步：补足薄弱的类别

当前 116 条池（112 条已下载）的每类可用条数：

```
aromatic 33   alcohol 14   nitrile 14   alkyl_halide 12   alkene 10
amine 10       alkyne 9      nitro 9      ester 8         silicon 7
ketone 5       acid_halide 4 ether 4     carboxylic_acid 4 anhydride 4
sulfur 4       alkane 3      amide 2      aldehyde 1
```

**目标：让每一类都至少有 5 条已下载样本**（分层基线的最小规模）。所以还需要补：

| 类别 | 现有 | 还需 |
|---|--:|--:|
| acid_halide | 4 | 至少 2 |
| ether | 4 | 至少 2 |
| carboxylic_acid | 4 | 至少 2 |
| anhydride | 4 | 至少 2 |
| sulfur | 4 | 至少 2 |
| alkane | 3 | 至少 3 |
| amide | 2 | 至少 4 |
| aldehyde | 1 | 至少 5 |

再加若干 ketone、nitrile、amine、alkene、ester 的补充样本，凑到 **≥ 130 条已下载**。

**同时补相态多样性**——这是第 4 轮暴露的短板：池里大量是气相。每类尽量包含**气相、液相、固态（KBr/Nujol）、溶液**各至少 1 条。

**凑不齐的类别请说明原因**（NIST 确实无谱 / 别名不匹配 / 该类化合物太少），不要硬凑。

### 第二步：写清每条的期望类别与理由

`tests/select_forward_set.py` 里新增的候选，格式与现有一致：

```python
("fb_slug", "Compound Name", ["alias1", "alias2"], ["class1", "class2"],
 "why this compound is here"),
```

`why` 要具体到检验什么判据，并**在下载之前**写好。

### 第三步：抓取并验真

```sh
cd ~/ir-spectra-analyzer
/opt/homebrew/opt/python@3.12/bin/python3.12 tests/fetch_forward_set.py
```

抓取后更新 `tests/samples/forward/POOL.tsv`（用 `tests/rebuild_pool.py` 重建，它会合并所有来源的期望类别）。

每条核实：`##CAS REGISTRY NO` 与 MANIFEST 一致、`##STATE`、`##NPOINTS`、`irana.peakfind.load_spectrum` 能加载。

### 第四步：分层基线表

写 `tests/samples/forward/STRATIFIED-BASELINE.md`：

| 类别 | 样本数 | 相态分布 | 链长/共轭分布 | 当前 found / possible / band | 当前 EXTRA |
|---|--:|---|---|---|---|

最后一列用 `tests/sweep_forward_pool.py` 的结果填。**这张表就是最终验证的基线**——第 5 轮改进后，每一类的 found / possible / band / EXTRA 都要与它对照。

同时列出**仍然不足 5 条的类别**，以及为什么。

## 纪律

- **不要修改** `irana/`、`data/`、`build/`——第 5 轮正在改
- **不要运行** `tests/run_forward_test.py`——那会让工具提前看到答案
- **不要修改** round1/2/3/4 下的任何文件
- 期望类别与理由**必须在下载之前**写好
- NIST 确实没有 IR 谱的化合物就放弃换别的；用
  `curl -sS --max-time 40 'https://webbook.nist.gov/cgi/cbook.cgi?JCAMP=<CAS>&Index=0&Type=IR' | head -3`
  核实是限流还是无谱（`tests/fetch_nist_spectra.py` 的 `title_matches` 已能处理 NIST 的多种命名形式）

## 交付物

- 扩充后的 `tests/select_forward_set.py`
- `tests/samples/forward/MANIFEST.tsv` 更新（全部已下载样本的 CAS、相态、点数）
- 重建的 `tests/samples/forward/POOL.tsv`
- `tests/samples/forward/STRATIFIED-BASELINE.md`（分层基线表）
- 抓取统计：成功 / 失败，区分"真的无谱"与"请求失败"；放弃的化合物及原因

在最终回复里给出：每类最终样本数与相态分布、总下载数、抓取统计、仍然不足 5 条的类别及原因、以及分层基线表里当前最弱的 5 个类别。
