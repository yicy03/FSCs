# 分层基线（Stratified baseline）

每类至少 5 条跨相态样本，作为盲测的对照基准。`rate` = found / n。

| 类别 | 样本 | found | possible | band | 缺失 | 其他类别被确认 | 确认率 | 相态分布 |
|---|--:|--:|--:|--:|--:|--:|--:|---|
| acid_halide | 4 | 0 | 3 | 0 | 1 | 0 | 0% | gas×3, solution×1 |
| alcohol | 17 | 11 | 0 | 6 | 0 | 6 | 65% | gas×11, liquid×1, solid×1, solution×4 |
| aldehyde | 8 | 0 | 1 | 7 | 0 | 1 | 0% | gas×3, solid×1, solution×3, unstated×1 |
| alkane | 3 | 0 | 0 | 0 | 3 | 0 | 0% | gas×2, solution×1 |
| alkene | 11 | 6 | 1 | 4 | 0 | 1 | 55% | gas×7, liquid×1, solution×3 |
| alkyl_halide | 14 | 0 | 0 | 0 | 14 | 9 | 0% | gas×8, solution×6 |
| alkyne | 9 | 5 | 0 | 3 | 1 | 2 | 56% | gas×7, liquid×1, solution×1 |
| amide | 9 | 4 | 0 | 5 | 0 | 7 | 44% | gas×2, solid×3, solution×4 |
| amine | 10 | 6 | 1 | 3 | 0 | 2 | 60% | gas×7, liquid×2, solution×1 |
| anhydride | 4 | 2 | 0 | 2 | 0 | 2 | 50% | gas×3, solution×1 |
| aromatic | 40 | 32 | 3 | 5 | 0 | 17 | 80% | gas×19, liquid×3, solid×4, solution×14 |
| carboxylate | 0 | 0 | 0 | 0 | 0 | 0 | — |  |
| carboxylic_acid | 5 | 1 | 0 | 4 | 0 | 1 | 20% | gas×4, solid×1 |
| ester | 8 | 5 | 0 | 3 | 0 | 2 | 62% | gas×6, solution×1, unstated×1 |
| ether | 4 | 1 | 2 | 1 | 0 | 3 | 25% | gas×4 |
| ketone | 5 | 3 | 2 | 0 | 0 | 1 | 60% | solution×4, unstated×1 |
| nitrile | 14 | 0 | 5 | 0 | 9 | 0 | 0% | gas×8, liquid×2, solid×1, solution×3 |
| nitro | 9 | 7 | 0 | 2 | 0 | 4 | 78% | gas×7, liquid×1, solution×1 |
| phosphorus | 0 | 0 | 0 | 0 | 0 | 0 | — |  |
| silicon | 7 | 5 | 0 | 2 | 0 | 0 | 71% | solution×7 |
| sulfur | 4 | 2 | 0 | 1 | 1 | 2 | 50% | solid×1, solution×3 |

## 样本不足 5 条的类别

acid_halide (4), alkane (3), anhydride (4), carboxylate (0), ether (4), phosphorus (0), sulfur (4)
