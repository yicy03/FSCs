# IRANA R4：确认需要什么证据

基线 `b4e022c212d147ccf70bc06907d14eae042a3175`。任务书实际在 `tests/IMPROVE-R4-SPEC.md`，不在根目录。以下是同字节开发集回放，不是新的前瞻盲测。未使用文件名、分子式、期望标签或 round 编号作判据。

**最终结果：冻结 54 条池，从 4 条有 EXTRA 降到 0；正确确认多 4 个，没有丢失任何原本正确的确认。**

| 固定输入 | 目标 found 前 → 后 | 有 EXTRA 的谱数前 → 后 |
|---|---:|---:|
| round1（6 谱，8 目标） | 6/8 → 6/8 | 0 → 0 |
| round2（6 谱，6 目标） | 5/6 → 5/6 | 0 → 0 |
| round3（6 谱，8 目标） | 1/8 → 4/8 | 2 → 0 |
| 全池（54 谱，74 目标） | 36/74 → 40/74 | **4 → 0** |

round1/2 各自的所有期望类别状态保持原值。全池新增四个正确确认：四甲基二硅氧烷和环四硅氧烷的硅、1-硝基丙烷的硝基、邻苯二甲酸酐的酸酐。先跑全部脚本，再跑 `PYTHONPATH=. python3.12 -m pytest tests/ -q`：**594 passed，1 xfailed，246 subtests passed，退出 0**。唯一原有预期失败是 `test_acid_halide_found_gap`。之后四次同输入回放均退出 0；上表统计的是 JSON 的实际确认与 EXTRA，不是进程退出码。

## D1：为什么不拟合四个峰高

`relative` 是相对于本谱总跨度的高度，不是摩尔吸光系数；换掉最强带、改变组分或带宽，都能改变这个数而不改变键。Mayo 的 weak/strong 也不是 `.037` 或 `.045` 的标定。逐条查冻结版：**全部 71 条顶层诊断已有主带下限**；问题在候选以外的整谱确认、以及有效伙伴窗（含 `support` / `require_c_c`），不是有 71 个新的数要填。新增的分类门槛如下。既有数值用作工程刻度时与物理依据分开列出。

| 类别/路径 | 新的必要证据 | 量、出处及取舍 |
|---|---|---|
| 烯基：六条 wag 路径与整谱弱 C=C 汇总 | 在 `.03` 及原汇总 `.04` 等旧条件以外，弱伸缩须通过本谱噪声检查；1630–1680 核心窗之外、只靠容差入窗的弱伸缩，另须独立的 3010–3110 不饱和 C–H。可用的 wag 也不能是已测为噪声的峰。 | Mayo Ch. 3 II–III 的伸缩、弯曲是不同振动；容差不是一次新观测。`above_noise` 来自已有 prominence ≥ 8×本谱噪声，不是池内峰高分界。保留已有手工峰表接口：未提供噪声标志的峰表不是实测 S/N。 |
| 芳环：骨架与指纹取代型 | 强骨架分支保留；弱分支须有过噪声的不饱和 C–H，另有两个不同骨架模态。用已有 `arom_ring` v8a（1600±12）、v8b（1580±12）、v19a（1485±25）任二，峰心相距须大于匹配容差。五条有伙伴的取代型对未设下限的伙伴，接受过噪声的弱带或原强度分级至少 medium 的峰。 | Mayo Ch. 5 II.B/III、Tables 5.2–5.4；Ning §5.3.1.3。不能强求一定有 1500 峰；二苯砜的 1609.7/1582.6 是独立见证，保留 `found`。硝基苯 690 的中等强度峰可与相邻峰共用基线，低 prominence 不等于所有强度的峰都不存在。 |
| 酰胺、甲基硅 | 四条酰胺规则中未另设高度下限的 N–H 伙伴仍须正确归属，实测为噪声者不得作证；甲基硅的可选低频 rocking 还须满足原宽度关系和噪声检查。 | Mayo Ch. 8 I.B、Ch. 9 III.B；有限 FWHM、归属及高于噪声是不同条件。可选带不因新增要求变为必需。 |
| 酸酐 | 饱和开链双带旧规则不动。把有漏洞的 C–O 旁路用于**共轭开链**的高/低羰基 1770–1780 / 1715–1725，加 1035–1060 的 C–O。另设**环状**高/低羰基 1840–1870 / 1760–1800，加 1200–1300 环状 C–O，且低频羰基更强。两个新组合均须过噪声。 | Smith，*The C=O Bond, Part IV: Acid Anhydrides*，Figs. 4–5、Tables I–II；Yang & Wang，*Infrared Spectroscopy Studies of Cyclic Anhydrides… IV*，Table I；C–O 亦见 KB `anhydride_co`。独立文献实测戊酸酐 1819/1752、马来酸酐 1853/1780；六元环、共轭与环张力不应共享一个下窗。沿用旧双羰基 `.50/.15` 强、弱刻度，不把它叫物理常数；频率用既有匹配容差。确认的是族，不由此鉴定环大小。 |
| 硅：二甲基硅氧单元、氢封端 | 二甲基单元：窄 Si–Me、较宽 Si–O–Si、约 800 rocking、甲基 C–H 四证；氢封端模式：2120–2170 Si–H、约 900/830 双标志、Si–O–Si、Si–Me 五证。全过噪声。 | Launer & Arkles，*Infrared Analysis of Organosilicon Compounds*（Gelest, 2013），Si–CH₃ 的 M/D 单元表；*The Infrared Spectra of Methylhydropolysiloxanes*, BCSJ 31, 67 (1958)。复用旧硅规则的 `.25/.15/.10`、`.50` 及 22 cm⁻¹ 形状刻度。氢封端四个伙伴用实测噪声而非谱顶百分比；不声称识别所有硅化合物。 |
| 硝基：额外的脂肪族组合 | 反对称/对称 NO₂、600–650 的独立 NO₂ 变形、烷基 C–H；对称带须有 `nitro_sym` 归属，排除酰胺 I 窗，全部过噪声。 | Mayo Ch. 9 III.B；*Spectra–Structure Correlations in the Mid- and Far-infrared*, Handbook of Vibrational Spectroscopy；另见小分子实测 *Vibrational Spectra, Assignment, Conformational Stability … for 1-Nitropropane*。原两条强带的 `.60/.60` 不动；新四带组合复用 `.60`、单带库 `.25` 和烷基 C–H `.10`。变形的下限是噪声。 |

**反例的真实触发链。** 己腈：1629.68 虽过噪声，却只在容差内，且没有不饱和 C–H；旧汇总绕过多个互相竞争的取代型。碘苯：886/.039 并未越过 `.08` wag 门槛，实际是 **730 + 1630/.032（未过噪声）**。环硅氧烷：1554.6 不属于 1490–1510 的第二骨架窗；旧确认是 1609.6 弱骨架 + 3049 的泛 C–H 许可了 807/690 指纹对。不是给三条谱各造一个阈值。

**阳性边界。** 环己烯 `1652.49/.0622` 仍 `found`；实测马来酸酐 `1634.81/.0374` 仍参与取代型见证，烯基仍是冻结版要求的 `possible`（多个竞争 wag），酸酐本身为 `found`。相同 `.0374` 的受控谱可 `found`：换成未过噪声，或把伸缩移出核心且移除独立 C–H，才不再确认。没有把第二条实谱的歧义当作“已确认”。更换仪器、混合物或缺失见证仍可能损失召回；这些是可重新测量的筛查条件，不是对下一批谱的准确率保证。

## D2：逐项核对文字与有效窗口

规格只给了一个规则名，没有附七条扫描的谓词/清单。单看 `len(bands)` 会把强制 `support`、`require_c_c`、`count` 和嵌套的 `corroborated` 算错。对所有顶层规则及其强化路径检查后，按能复核的规则键列出相关项，包含不应改为强制伙伴的条目：

| 冻结版规则（索引从 0 起） | 原来实查什么；本轮处理 |
|---|---|
| `carbonyl_type[9]` | 查一个高羰基 **和必需的 C–O**，不是单峰，却没有第二个羰基。`record` 按两条见证给高置信；只改措辞救不了。删除这个确认旁路，使用上表的构型配对。辛酰氯 1810/1130 不再是酸酐。 |
| `carbonyl_type[10]` | 单高羰基只够候选。原来“有 1000–1150 的任意峰即排除酰卤”也不成立；保留倍频/第二羰基竞争检查，去掉泛指纹否决，文字说明不能确认卤素。单个候选仍低置信。 |
| `nitrile_type[0]` | 查孤立、窄、过噪声的弱带；“check Raman”是复核建议，不是已测证据。只改文字，不强求每个腈都产生第二个 IR 峰。 |
| `nitrile_type[1]` | 同为单带候选，但另有真正要求两种 C≡N 环境的 `corroborated`；只改父规则文字以区分，双带条件未放宽。 |
| `carbonyl_type[2/3/5/8]` | 酯/酮共享窗父规则只陈述重叠，去掉可能误读为已见 C–O 的表述；强化酮/醛另有伙伴。酸二聚签名是对酮的**否决**；无 Amide II 是否定观察，非独立阳性见证。 |
| `alkyne_type[3]`、`strength_and_shape[0/1]` | 炔只说“端 C–H 窗未检出”，不是证明没有该键。弱羰基是提示；C–F 是同窗多峰计数且无元素断言，“独立确认”不是本规则做了元素分析。 |
| `carboxylate_nitro[0/1]`、烯基 wag 规则 | 虽然 `bands` 长度为 1，前者另有强制 `support`，后者有 `require_c_c`；保留伙伴要求。 |

## D3：类别覆盖判断

| 类别 | 判断及冻结谱结论（前 → 后） |
|---|---|
| silicon | **缺少结构子型**，不是 IR 无能。既有 SiMe₃/烷基 Si–H 的窗不能代表 Me₂SiO 或 HSiMe₂O。补两套有文献的组合。四甲基二硅氧烷 `overlapped → found`（2120、904、831、1055、1254）。环四硅氧烷也以正确族确认。 |
| nitro | **缺少多振动路径**。1-硝基丙烷 1574/1382 的低频伙伴 `.296` 不满足原两带规则 `.60`；不降低它。598（在变形窗容差内、过噪声）与 2982 另行佐证，`band → found`。 |
| sulfur（芳基亚砜） | **本谱证据覆盖不足，不是整个 sulfur 无规则**。1052 的候选与已接受的醚 C–O 重合，695.8 同时是环折曲，缺少独立的第二条 C–S–C 见证；芳基的面内 C–H 同样落在 1100–1000。没有根据新造两个“芳基硫指纹”。当 S=O 只与可靠 C–O 竞争且无独立证据时 `overlapped → indeterminate`；在 `needs` 说明 IR 单独不足。原亚砜、SO₂、磺酰胺完整签名仍可确认。参见 NBS Technical Note 1096（有机硫表）；Syntyhaki 等，DOI `10.1155/2020/8876082` 的芳基模型谱表。 |
| acid_halide | **单个共用羰基不能确证酰卤；另有错误否决**。去掉泛指纹否决后辛酰氯 `band → possible`；缺少候选规则时不再把普通羰基的 `band` 当酰卤线索，`indeterminate`；仍展示实测证据和所需独立检查。未改旧 `expectedFailure` 来制造 `found`。 |
| nitrile | **已有套路，此谱缺少第二个独立见证**。己腈 2212.4（FWHM 约 21）确有单峰候选，但不在 2240–2260 的非共轭签名窗，`band → band`。不能从真值倒推峰应在 2250，不能让单腈必须给出两个 C≡N；留单带证据、建议 Raman，而非全类 `indeterminate`。 |
| anhydride | **缺少环状/共轭窗口，且有错误旁路**。邻苯二甲酸酐 `overlapped → found`：1866、1806（1800+既有 6 cm⁻¹ 容差）、1254；在此多证组合中低频强峰不是仅凭 910 的倍频就否决。实际冻结 DX 是气相，不按 round3 MANIFEST 的另一索引解释。 |
| aromatic（邻苯二甲酸酐） | **规则已覆盖，当前气相谱无足够环骨架证据**；1510/.016 未过噪声，1558 不是 1600 骨架峰。`band → band`。同批二苯亚砜的芳环仍 `found`。 |

## D4：低光通量不等于已经掩蔽

冻结的 `fb_1_methylcyclohexene.dx` 是 NIST/EPA 880 点 **gas / ABSORBANCE**，与 round2 MANIFEST 一致。窗内 `A=0.005450655–0.010454535`，若按 `T=10^-A` 换算约 **97.6–98.8%**，不是实测 0.545% T。新增提示只说明 798 的指纹带不专一、C=C 未分辨、原因未定；仍 `band`。trans-3-己烯保留已有的实测 T 范围，不据溶剂标签声称掩蔽。

对声明透射率的原始谱，在全窗覆盖、至少三点且所有 T 非负时，若**最高 T 也 ≤1%**（A≥2，入射光至少衰减百倍），提示低通量限制弱带灵敏度；这是操作提醒，不是某台仪器的饱和限。保留 R3 `1e-5` 转换底线；不把平顶当作 C=C，但也不因低通量删除仍有对比度的实峰。无需 `STATE` 或 trans wag 才能给低通量提示。单点低 T、低吸光度、全窗正常 T 均不能触发；水归因仍须另有水信息且实测到底。

## 冻结纪律和红灯

对冻结 JSON 按对应规则递归比较：所有已有 `min_relative`、`partner_min_relative`、`confidence` 值不变（含嵌套项）。烯基 `.03/.04/.08/.25`、芳环 `.08/.10`、腈 `.03/.58/.49`、硝基两带 `.60/.60`、羰基 `.50/.15`、硅甲基 `.50/.50`、原置信度分级、噪声 `8×` 和转换底线不变。`known_limits.py` 及已有 round 文件未动。两个旧测试只把“最后一条/仅此一条”改为选中原特征规则，原断言均保留。

生产代码改动前的首批新测试 **10 failed, 5 passed，退出 1**；将最终版 26 项原样放入冻结快照再跑，**16 failed, 10 passed，退出 1**。红灯包括四例 EXTRA、气相邻苯二甲酸酐/固态马来酸酐未确认、硅氢/硝基缺签名、芳基亚砜未提现有证据边界、两种缺窗、同高度换噪声/删见证、共轭开链对照。详细可复现：`git archive b4e022c irana data tests/samples | tar -x -C "$TMP"`，复制 `tests/test_forward_r4.py` 到快照的 `tests/`，在该目录运行 `PYTHONPATH=. python3.12 -m pytest -q tests/test_forward_r4.py`。

## 交付验收：真实进程退出码

从仓库根目录枚举 `tests/test_*.py`，对每个文件启动 `PYTHONPATH=. python3.12 tests/test_<name>.py`，记录 `subprocess.run(...).returncode`，没有从 stdout 猜通过。原 43 个、已加入的 R2/R3 各一个及本轮一个，**46/46 均退出 0**。

```text
acetophenone 0                against_book 0                 appendix1 0
blind4_regressions 0          blind_spectra 0                boundary_followup_regressions 0
class_coverage 0              demo 0                         engine_regressions 0
expected 0                    figure412 0                    final_review_regressions 0
functional_evidence 0         ground_truth 0                 js_parity 0
kb_endpoints 0                kb_semantics 0                 kb_wording 0
mineral_audit 0               minerals 0                     nakamoto 0
newblind_regressions 0        nist_expanded 0                nist_spectra 0
oh_nh_regression 0            orientation 0                  preprocessing_and_shape 0
published_spectra 0           reference 0                    review3_regressions 0
review4_regressions 0         round3 0                       round4 0
round5 0                      round6 0                       round7 0
round8 0                      rule_floors 0                  sadtler 0
server_expect 0               shape_baselines 0              web_page 0
web_server 0                  forward_r2 0                   forward_r3 0
forward_r4 0
```

原 43 中的 8 个文件没有 `__main__`，加上 R3/R4 共 10 个；进程退出 0 不代表断言执行。新测试单独 pytest **26 passed**。另外将 13 条实谱交给 Python 和 Node 的离线浏览器引擎，比较 8 个相关类的完整核查对象（不仅是 `status`），**104/104 一致**。

复现回放：先用 `git archive b4e022c irana data tests/samples/forward tests/check_round.py tests/sweep_forward_pool.py` 建临时基线。另建只有相同 `tests/` 输入和原脚本、**没有** `irana/` 或 `data/` 的临时目录，`PYTHONPATH` 指向修复版仓库；在两个目录分别运行 `check_round.py round1`、`round2`、`round3` 及 `sweep_forward_pool.py`。因此脚本只回写临时 JSON。两版 54/54 有标签，74 个目标；按文件名排序，对 `sha256␠␠文件名\n` 拼接再哈希，输入摘要为 `7469c4eaf54e4847ad018241ae5dc493effd57587869477a43183201223f918c`。并行下载的新谱和新标签没有混入分母，未运行 round4 盲测。
