# 第 3 轮验收清单（Codex 完成后我独立核验）

不依赖 Codex 的自述，以下每一项我都要自己跑一遍。

## A. 端炔与醇的判据（核心）

对池中每条在 3280–3380 有带的谱，核验：

| 谱 | 期望 alcohol | 期望 alkyne |
|---|---|---|
| 1-丁醇 | found | — |
| 对甲酚 | found | — |
| 丙二醇 | found | — |
| 环戊醇 | found（或至少不低于第 2 轮）| — |
| 1-己炔 | **不得 found** | found |
| 1-庚炔 | **不得 found** | found |
| 1-辛炔 | **不得 found** | found |
| 1-戊炔 | **不得 found** | found |
| phenylacetylene | **不得 found** | found |
| 1-丁胺 | — | 不得 found |
| 环己胺 | — | 不得 found |

**关键**：不能只看工具报什么，要看**依据**。端炔的 alkyne 证据里必须包含 2100–2140 的 C≡C 伸缩和 3280–3380 的 ≡C–H，而不能只有弯曲带。

## B. 过度断言

- `tests/sweep_forward_pool.py`：45+ 条池扫描，**过度断言必须为 0**
- `tests/check_round.py round1`：round1 六条谱，**过度断言必须为 0**，且目标类别不退化

## C. 回归

- 43 个脚本退出码全 0
- **pytest 全量**（`python3.12 -m pytest tests/ -q`）：应得 543 passed + 新增测试；唯一已知的 `test_review3_regressions` 那个失败应被 D3 修复

## D. 阈值未改

用 `git show fdda195:data/group_frequencies.json` 与当前版本逐项比对：
- 所有既有 `min_relative` / `partner_min_relative` / `confidence` 必须**逐项相同**
- 只允许**新增**键

## E. D2 的诊断文字（溶剂掩蔽）

- trans-3-己烯（10% CCl₄ / 10% CS₂ 溶液谱）：工具应给出**具体的掩蔽说明**（提到 CCl₄/CS₂ 在该区的吸收），而不是笼统的 `band`
- **反向检查**：不能对**随机缺证据**的谱也说"被溶剂掩蔽"。造一条不含溶剂标记、也不含该区吸收的谱，工具**不得**说掩蔽

## F. D3 空文件

- `web/index.html` 在 `irFile` 为 null 时 `render()` 不得抛异常
- `tests/test_review3_regressions.py::test_web_short_result_replaces_old_content_and_reset_clears_notes` 应转为通过

## G. round2 盲测（新化合物）

agy 备好 round2 后：
- 冻结新 commit，打标签
- 只跑一次 `run_forward_test.py`
- agy 独立分析
- **round2 的化合物不得与 round1 重复**——这是泛化检验的前提

## H. 循环终止判断

到 round2 之后我要回答一个问题：**这个闭环还该继续吗？**
- 如果 round2 显示泛化稳定、过度断言为 0 → 停止迭代，交付
- 如果仍有系统性问题 → 判断是"规则还需改"还是"物理限制无法改"，前者再开一轮，后者记录为限制并停止
