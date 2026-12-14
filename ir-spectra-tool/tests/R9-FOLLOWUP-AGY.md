# 第 9 轮：审计后需要补的几件事

你的交付基本成立。我独立复核的结果如下，然后是四处需要你补。

## 我独立复核到的（这些不用改）

| 项 | 我的复核结果 |
|---|---|
| 池确认数 | 94/185 → **96/185**，逐谱只有三处变化：`fb_4_hydroxybenzaldehyde` −sulfur、`fb_butyric_anhydride` +anhydride、`fb_4_chloronitrobenzene` +aromatic。**没有任何原有确认被撤销** |
| 过度断言 | 分子式判据 1 → **0**；名称判据 0 → 0 |
| D1 纪律 | 推理端无分子式、无名称黑名单、无单分子特例。`dominant_in_region` 是结构性判据，不是调门槛 ✅ |
| D2 验收 | 酸酐 9 条里 **7 条 found**（含丁酸酐）；酰氯 9 条**没有一条被误确认**（indeterminate 或 possible）✅ |
| D3 | 硝基苯甲醚已改为 "1,4-disubstituted (para)" + "Aromatic nitro"；2-氯甲苯已改为 "1,2-disubstituted (ortho)" ✅ |
| D4 | 对称内炔标为边界，没有放宽门槛 ✅ |
| D5 | 判定为采集缺陷（Y=0 饱和截断），加了 clipping 提示，没有调门槛 ✅ |
| pytest | 768 passed、1 xfailed、247 subtests ✅ |
| 改 `fb_2_chlorobenzoyl_chloride` 的 aromatic found→possible | **不是退化**。改前它被判 "1,3,5-trisubstituted benzene"（high），而该化合物是邻位二取代。改后判 "1,2-disubstituted (ortho)"（low）是对的。你要求骨架证据、这条谱的芳环 C–H 只有 rel 0.073，保守降级是恰当的 |

你在 ROUND9-FIX-NOTES 里主动说 DEV 集太薄、"在看到留出集分数前不放宽门槛"——这个判断是对的。

## 需要你补的四件事

### 1【必做】`irana/knowledge.py` 改了既有数值，但没有依据

```python
-            score = ((1 - 0.75 * centrality ** 1.5)
+            score = ((1 - 0.75 * centrality ** 2.0)
```

这是改了一个**既有打分指数**，任务书要求"任何改动既有阈值必须给物理依据"，但 ROUND9-FIX-NOTES 和 HANDOVER-9-agy 里**都没有提到它**。

我实测了它对池的影响：**完全没有影响**——回退这一处，池仍然是 96/185、过度断言仍然是 0。所以它现在是一个**没有效果的改动**。

请二选一：
- **删掉它**（如果它只是调试残留），或
- **写清依据**，说明为什么 centrality 的权重应该随偏移量更快衰减，并说明它在哪个具体判据上起了作用。

不要留着不说。

### 2【必做】DEV 集的回归检查要能自动跑

我写了 `tests/check_dev_set.py`（新文件，你可以直接用或改写它）。原因：`tests/sweep_forward_pool.py` 只扫 `tests/samples/forward/` **根目录**，**不包含 `dev/` 子目录**，所以它从来就没检查过 DEV 集。

现在 DEV 集是 8/31（改前 6/31）。**19 条谱里只有 8 个标签被确认**——作为回归基准，这个集偏弱。请：
- 把 `check_dev_set.py` 纳入常规检查，并让它**非零退出**表示有退化
- 考虑给 DEV 集补几条**能确认的正控**，让"改坏了"能被立刻发现

### 3【应做】把 D3 的措辞做成真正可测的

Codex 上轮建议"把结构措辞正确性做成独立核查表"。你修了两个案例，但没有留下可复跑的核查。

请加一个检查脚本（或扩展 `check_dev_set.py`），对 DEV 和池里的样本断言：
- **取代模式**与实际结构一致（例如 4-硝基苯甲醚必须是 para，不是 1,3,5）
- **连接方式**措辞正确（芳香硝基不能说成脂肪族硝基）

这样下一轮 Codex 再评审时，"措辞"就有数字可看，而不是只能凭读。

### 4【必做】关于 POOL.tsv 里那三行

`fb_1_chloronaphthalene`、`fb_caprolactam`、`fb_phthalic_anhydride` 你恢复回 POOL.tsv 是对的——我删掉它们导致 `sweep_high_confidence.py` 缺标签而退出 1，**是我删错了**。

但有一个事实需要你知道：这三行对应的 `.dx` 文件**仓库里本来就有**，而留出集里那三条**是 NIST 的不同条目（哈希不同）**。也就是说：

- 化合物**名字**是已知的（这符合我给你的标准：谱文件哈希不同即可）
- 但 `tests/samples/forward/` 里同时存在这两个条目，容易让人误以为实现方见过留出集的那一个

请在 POOL.tsv 的备注里加一句，说明仓库里这条是**哪个 NIST 条目**（CAS + 索引），以免以后有人拿它跟留出集混为一谈。这是记录问题，不是代码问题。

## 不要做的事

- 不要为了"让 DEV 集变好看"而放宽门槛
- 不要动 `tests/known_limits.py`
- 不要修改既有 round 目录
- **不要碰 `~/irana-holdout/`**——留出集在你冻结后由保管方打一次分

## 交付

补完后给出：
- 上面四件事各自的处理方式
- 改完后重跑的完整验收（脚本退出码、pytest、池扫描、分子式扫描、DEV 扫描）
- HANDOVER-9-agy.md 的更新
