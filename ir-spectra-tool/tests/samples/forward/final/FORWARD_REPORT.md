# IRANA final forward evaluation: 12 of 22 expected labels confirmed

14 December 2026 · Codex, independent tester/reviewer · agy, round 8 implementer

## Executive summary

On 17 spectra, IRANA confirmed **12/22 positive labels (54.5%)**; 10/17 spectra had at least one expected class confirmed, and 7/17 had all of them confirmed. The historical baseline, weighted to the final class mix, predicts **50.0%**; the frozen R8 pool at that mix gives **52.2%**. No aggregate drop is visible on this panel. **Performance on unseen spectra remains unknown:** all 17 spectra and all 22 positive labels were already in the measured baseline, and some were explicit implementation tests. This is a useful regression and evidence audit, not an independent estimate of generalisation.

**Zero formula-impossible confirmations in the 17; one in the full 130:** 4-hydroxybenzaldehyde → `sulfur`. The reference formula contains no sulfur. The error is real even though the two peaks are real. There are also wrong structural descriptions on spectra whose class scores are correct; neither class-level counter measures those errors.

## Freeze and custody

Before opening any results, working-tree evidence was:

```console
$ git rev-parse HEAD
e8f7f6cc50421f6a7117460f7992636875fc2c67
$ git status --short
 M make_browser_build.py
$ git rev-parse 'forward-blind-r8-2026-12-14^{}'
189db8a9d285b94634bbbbbe56eb3579cb2d2732
```

The tag is **not** at HEAD. The only committed difference is `tests/FINAL-BLIND-TASK.md`. The pre-existing browser-build-script edit was neither used nor touched. The final directory contained only `CANDIDATES.tsv` and `MANIFEST.tsv`; the three pool JSONs and historical round results already existed. No rule, reference answer, old round, or existing result was rewritten.

At the closing check, the live branch had advanced independently to `91bb47e43f70f7077640ea0f169d1c1b4779e184`. The sole committed difference from the start was addition of `tests/FORWARD-EIGHT-ROUND-LEDGER.md`. The execution archive remained at the starting commit; a direct diff against that commit confirmed no changes in `irana/`, `data/`, `build/`, the numbered round directories, or the five entry points. The ledger was not used as evidence.

I ran the five requested entry points with `/opt/homebrew/opt/python@3.12/bin/python3.12` in a disposable `git archive HEAD`. For the one call to `tests/run_forward_test.py`, only `final` was visible to directory discovery: the unmodified script opens **every** discovered round’s results in write mode. Historical round inputs were restored in the copy before `tests/check_round.py final --against round4` and the three sweeps. The final TSV/acceptance JSON were copied back as **new** files. I read the existing pool JSONs and compared fresh scratch outputs: `pool-scan.json`, `molecule-claims.json`, `high-confidence-suspects.json` were each byte-identical. Measurements below are read-only analyses of the traces, not repeat blind trials. The analyzer received spectral arrays with acquisition metadata, no name, formula or target class; scoring happened afterwards.

**Provenance check.** No slug or JCAMP CAS from this panel matched the four numbered forward candidate lists. That narrower claim holds. But `select_final_blind.py` requires an already downloaded pool file and selects by slug; the later `final/CANDIDATES.tsv` commit (`4b45dc9`) precedes the R8 implementation (`189db8a`), not the pool downloads. Earlier pool labels exist; Git cannot establish their wall-clock order relative to downloading. The final set is not a pre-download holdout. All 17 appear by slug in historical baseline detail. R8 tests explicitly exercise caprolactam and 1-hexene; earlier tests also use cyclopentanone, dibutyl sulfone, diphenyl sulfone and octamethyltrisiloxane. R8’s archived class-scan results even contain the final files. Blindness to names at inference and a holdout from development are different requirements.

## Verdicts and coverage

Unit: one **preregistered class × spectrum**. Four multi-label spectra contribute nine labels; the other thirteen contribute one each. Count raw `check_expected.status`, not the first finding or the acceptance script’s prose.

| Evidence level | Count / 22 | Share | Reading |
|---|---:|---:|---|
| `found` | 12 | 54.5% | Class confirmed by the frozen rules |
| `possible` | 4 | 18.2% | Tentative class finding |
| `band` | 3 | 13.6% | Assigned band, not a class confirmation |
| `overlapped` | 2 | 9.1% | Compatible but shared/unsupported assignment |
| `missing` / `indeterminate` | 0 / 1 | 4.5% combined | No `missing`; the one `indeterminate` is the halide boundary |

`found + possible` is **16/22 (72.7%)**, not 19. The checker counts `band` in its printed “found or plausible” and excludes it from its “band/overlapped/miss” subtotal. `--against round4` compares only common slugs under the same current code: there were none. “0 improved, 0 regressed” is **zero paired observations**, not evidence of stability.

**Sample inventory.** Phase from the first data table’s `##STATE`, point count from the loaded arrays (checked against `##NPOINTS`), CAS from the raw headers rather than the blank final manifest field. The 22 labels cover **15 classes, not 16**; the acquisition mix is **9 gas, 6 solution, 2 solid split mulls, 0 neat liquid**, i.e. three phases, not four. Their label-level confirmations are 6/12, 3/7 and 3/3, respectively; the solid result is two records, not a phase-performance estimate.

| Sample | CAS | Phase | Points | Expected class → frozen status |
|---|---|---|---:|---|
| Caprolactam | 105-60-2 | solution | 4230 | amide → possible |
| Butanal | 123-72-8 | gas | 880 | aldehyde → found |
| Cyclopentanone | 120-92-3 | solution | 3539 | ketone → possible |
| 2-Butyne | 503-17-3 | gas | 825 | alkyne → overlapped |
| 1-Hexene | 592-41-6 | gas | 3310 | alkene → found |
| 4-Nitroanisole | 100-17-4 | gas | 880 | nitro → found; ether → band; aromatic → found |
| Ethyl butyrate | 105-54-4 | gas | 880 | ester → found |
| Benzyl benzoate | 120-51-4 | solution | 3373 | ester → band; aromatic → found |
| Diisopropyl ether | 108-20-3 | gas | 880 | ether → possible |
| Succinic acid | 110-15-6 | solid | 3975 | carboxylic_acid → found |
| Dibutyl sulfone | 598-04-9 | solution | 3347 | sulfur → found |
| Diphenyl sulfone | 127-63-9 | solid | 3821 | sulfur → found; aromatic → found |
| Butyric anhydride | 106-31-0 | gas | 825 | anhydride → band |
| Isobutyryl chloride | 79-30-1 | gas | 908 | acid_halide → possible |
| Decamethyltetrasiloxane | 141-62-8 | solution | 3811 | silicon → found |
| Octamethyltrisiloxane | 107-51-7 | solution | 3769 | silicon → overlapped |
| 2-Chlorotoluene | 95-49-8 | gas | 880 | alkyl_halide → indeterminate; aromatic → found |

## Comparison at the same class mix

Counts, not rounded baseline percentages. For each class the comparator is all reference positives for that class. Historical counts and same-file statuses were re-tabulated from `STRATIFIED-BASELINE.json`; I also reproduced both historical baseline files byte-for-byte with `tests/build_baseline.py` and the rules at `ccad709` in a disposable archive. The current column is independently grouped from the fresh R8 pool sweep. The last column removes all 17 files from its denominator; this does **not** undo prior exposure of the tested 17.

| Class | Final found / labels | Historical found / labels | R8 pool | R8 other 113 files |
|---|---:|---:|---:|---:|
| `acid_halide` | 0/1 | 0/4 | 0/4 | 0/3 |
| `aldehyde` | 1/1 | 0/8 | 3/8 | 2/7 |
| `alkene` | 1/1 | 6/11 | 6/11 | 5/10 |
| `alkyl_halide` | 0/1 | 0/14 | 0/14 | 0/13 |
| `alkyne` | 0/1 | 5/9 | 5/9 | 5/8 |
| `amide` | 0/1 | 4/9 | 5/9 | 5/8 |
| `anhydride` | 0/1 | 2/4 | 2/4 | 2/3 |
| `aromatic` | 4/4 | 32/40 | 32/40 | 28/36 |
| `carboxylic_acid` | 1/1 | 1/5 | 1/5 | 0/4 |
| `ester` | 1/2 | 5/8 | 5/8 | 4/6 |
| `ether` | 0/2 | 1/4 | 1/4 | 1/2 |
| `ketone` | 0/1 | 3/5 | 3/5 | 3/4 |
| `nitro` | 1/1 | 7/9 | 7/9 | 6/8 |
| `silicon` | 1/2 | 5/7 | 5/7 | 4/5 |
| `sulfur` | 2/2 | 2/4 | 2/4 | 0/2 |

The historical all-class micro-average is 90/185 (48.6%); R8 is 94/185 (50.8%). Neither uses the final class mix. Direct standardisation, `Σ(final label count for class × reference found/n) / 22`, gives **50.0% historical**, **52.2% R8**, **51.1% R8 excluding these files**. The observed 54.5% is +4.5, +2.3 and +3.4 percentage points respectively (rounded). The paired comparison is more informative for regression: historical scores on these **same** files were 11/22 found. Butanal moved `band → found`, caprolactam `band → possible`; the other 20 labels were unchanged. No deterioration on those labels; no claim of statistical non-inferiority or out-of-sample gain.

Seven historical strata have fewer than five positives: acid halide, alkane, anhydride, carboxylate, ether, phosphorus and sulfur. Six classes were not asked here: alcohol, amine, alkane, nitrile, carboxylate and phosphorus. Aromatic has four final labels and violates the protocol’s intended maximum of two; sulfur’s two final positives are **both** of its reference confirmations. The set is broad enough to diagnose failure modes, not balanced enough to rank classes. For scale only, under independent random sampling, 10/17 with any confirmation would have a 95% Wilson interval of 36.0–78.4%; for 7/17 complete spectra it is 21.6–64.0%. Those are different endpoints from 12/22. The 22 labels cluster within 17 selected spectra: an ordinary binomial interval treating the labels as independent would be misleading. No interval fixes reuse.

## Over-claim audit

| Scope and test | Measured result | What it does not establish |
|---|---|---|
| Final: all queryable classes, then compare to registered positives | 0 unlisted `found`; 0 formula contradictions / 17 | Does not validate every sentence in the findings |
| Pool: any unlisted `found` | 1 class on 1/130 files | An omitted true group would also surface here |
| Pool: reference-name exclusion ∩ `found` | 0; 74/130 names give exclusions, 56 give none | A nonmatch is not a structural negative |
| Pool: formula impossibility ∩ `found` | **1 class on 1/130**, 130/130 formulas parsed | Elements and, where applicable, DBE rule things out, not in; no connectivity is available |
| Pool: unclassified `high` findings | 146; 145 assessed, 1 unassessed; 0 automatic contradictions, 0 input errors | Separate scan of narrative claims; its checks do not adjudicate ring substitution or all hybridisation assignments |

**Complete list of formula hits:** `fb_4_hydroxybenzaldehyde` → `sulfur`, **tool wrong, not an incomplete expectation list**. This is outside the final 17. The split-mull trace has 1160.38/0.6999 and 1315.02/0.6669 (cm⁻¹/relative height), both above the prominence/noise floor. Their paired medium `sulfonyl pair` finding gives a `found` class, but `##MOLFORM=C7 H6 O2` has no S. Competing fingerprint absorptions are a plausible explanation; their identities are not established here. Registered: aldehyde, alcohol, aromatic; confirmed: aromatic, sulfur. No case requires adding a missing true label to clear a formula hit. In particular a `band` is not an over-claim.

Name patterns can encode a known skeleton but depend on spelling and an exclusion list; this name has **no matching exclusion**. Formula coverage is complete on these files, not a complete truth test: isomers have the same formula, and the DBE check abstains for unsupported valences/elements. Both sweeps exit successfully even with this formula hit; read the records, not the exit code. The unassessed unclassified high was `fb_cyclohexylamine` / `alkyl composition`. Manual review below identifies narrative problems that the automated counters cannot see; do not add them to the one formula hit.

## Trace-by-trace evidence

Each entry gives the raw sampling medium, grid spacing (not resolution), header resolution where declared, and the complete picked-band list in descending cm⁻¹. I reloaded each JCAMP with `irana.peakfind.load_spectrum` and ran `irana.interpret.analyze` with tolerance 6, `auto_abs=True`, no baseline correction, ATR, organometallic option, Raman or expected-class hint. Counts/statuses were checked against the saved one-pass output. Heights are the frozen picker’s dimensionless `(signal − min) / span` after preprocessing, not raw transmittance, local prominence or cross-sample concentrations. The noise estimate is `max(1.4826 × median(|Δsignal|), 0.7413 × Q75(|Δsignal|))`; the default prominence floor is `max(4 × noise, 0.004 × span)`. A dagger marks a retained peak that **does not** pass the stricter 8 × noise prominence check. This is an operational noise estimate, not a separately recorded blank. Clipping, solvent changes and shared bands can limit interpretation even when prominence passes. A nondetection means “not picked here,” not proof a vibration is absent.

The `text` blocks reproduce **all** findings in original order, `[confidence] topic: conclusion`, with the conclusion verbatim, including advisories. These are tool statements, not reviewer endorsements. Class verdicts come from the evidence checker and may not follow the wording of any single statement.

### 1. Caprolactam

**Measured acquisition:** SOLUTION (10% IN CCl4 FOR 4000-1350 CM^-^1, 10% IN CS2 FOR 1350-600 CM^-^1); 4230 samples, median grid 0.808 cm⁻¹, resolution 4 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.002914, 8× prominence floor 0.023308 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `amide` **possible**; 4/9; `band`.

**Reviewer interpretation:** Mixed acquisition/rule boundary. The N–H-region peaks at 3300.81 and 3215.17 and the 1551.59 partner are resolved; the 1667.93 maximum is the midpoint of a zero-transmission plateau (19 samples, 1660.66–1675.20), not a precisely measurable apex. It is outside the narrow 1640–1650 secondary-amide anchor even with tolerance 6. The tentative amide and absence of a confirmed alkene are defensible; the evidence is not simply missing. The high hybridisation wording is unsafe: this lactam has no sp/sp² C–H. The identity of the 3088 feature is not established by its position alone.

**Picked bands (30), cm⁻¹/relative height:**
```text
3436.55/0.0364  3300.81/0.1017  3215.17/0.1867  3088.32/0.1236  2920.26/0.4506  2847.55/0.1599
1667.93/1.0000  1551.59/0.0819  1486.95/0.1774  1437.66/0.3083  1415.04/0.1529  1364.14/0.1823
1352.83/0.1619  1334.25/0.1291  1309.20/0.0763  1283.34/0.0830  1255.87/0.1000  1229.21/0.0675
1196.09/0.1454  1158.92/0.0278  1123.37/0.1084  1082.97/0.0653  1015.10/0.0087  978.75/0.0711
956.12/0.0448  887.45/0.0406  866.44/0.0689  839.78/0.0526  816.35/0.0980  649.10/0.0309
```

**Tool findings (8), verbatim conclusions:**

```text
[low] carbonyl below 1700: Possible amide carbonyl: a strong C=O well below 1700 cm^-1 (1630-1690) with no olefin out-of-plane bend present (Mayo Ch. 8; Ning Ex. 5.1).
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2847.55, 2920.26, 3088.32 cm^-1)
[medium] 3300 cm^-1 band shape: A single broad band at 3215.17 cm^-1 (FWHM 66.8 cm^-1) points to an associated O-H (confirm with the C-O band in 1050-1250 cm^-1) or to a secondary N-H (Ning Ch. 5.5.1.1, Ch. 5.4.1.1).
[high] hybridisation: Bands above 3000 (3088.32 cm^-1) and below 3000 (2920.26, 2847.55 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1364 cm^-1 is consistent with a methyl on C (alpha-C=O) (CH3-X near 1355), Cl (CH3-X near 1355) (Table 2.4).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1352 cm^-1 is consistent with a methyl on C (alpha-C=O) (CH3-X near 1355), Cl (CH3-X near 1355) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 2. Butanal

**Measured acquisition:** gas; 880 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.002704, 8× prominence floor 0.021632 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `aldehyde` **found**; 0/8; `band`.

**Reviewer interpretation:** Supported positive. The gas carbonyl is at 1750, not the selection note’s approximate 1730. Two separately resolved partners at 2714 and 2810 distinguish the aldehyde from a generic carbonyl even on this 4 cm⁻¹ grid. This is a known R7 test, not a new aldehyde discovery.

**Picked bands (15), cm⁻¹/relative height:**
```text
3578.00/0.0146†  3466.00/0.0253  2970.00/0.6490  2898.00/0.3539  2810.00/0.2866  2714.00/0.4003
1750.00/1.0000  1462.00/0.1012†  1402.00/0.1106  1274.00/0.0350†  1130.00/0.0804  986.00/0.0574
782.00/0.0589  670.00/0.0275†  526.00/0.0419
```

**Tool findings (5), verbatim conclusions:**

```text
[low] carbonyl type: Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7). This band does not distinguish those subtypes.
[medium] carbonyl type: Aldehyde: carbonyl with both members of the aldehydic C-H Fermi doublet in the gas phase.  (bands at 1750, 2714, 2810 cm^-1)
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2810, 2898, 2970 cm^-1)
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 3. Cyclopentanone

**Measured acquisition:** SOLUTION (10% CCl4 FOR 4000-1330, 10% CS2 FOR 1330-450 CM^-^1) VS SOLVENT; 3539 samples, median grid 1.000 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.000855, 8× prominence floor 0.006839 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `ketone` **possible**; 3/5; `possible`.

**Reviewer interpretation:** Conservative rule boundary, not absent signal. The strong 1750 carbonyl with 2964 C–H fits the strained-ring case, but the 1150 band (0.649) also meets the saturated-ketone rule’s ester-like exclusion (1150–1300 at ≥0.55). The solution is explicitly measured versus solvent; no evidence attributes that peak to solvent. A carbonyl plus an ambiguous fingerprint partner is not a unique ketone test.

**Picked bands (24), cm⁻¹/relative height:**
```text
3472.00/0.0269  2964.00/0.3743  2922.00/0.0974  2883.00/0.1999  1989.00/0.0206  1750.00/1.0000
1621.00/0.0309  1471.00/0.0611  1453.00/0.1136  1411.00/0.2514  1313.00/0.0800  1279.00/0.1088
1262.00/0.1027  1231.00/0.0590  1150.00/0.6493  1021.00/0.0228  960.00/0.2119  913.00/0.0265
832.00/0.1410  804.00/0.0363  712.00/0.0069  655.00/0.0109  581.00/0.0739  472.00/0.1616
```

**Tool findings (5), verbatim conclusions:**

```text
[low] carbonyl type: Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7). This band does not distinguish those subtypes.
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2883, 2922, 2964 cm^-1)
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Trans wag at 960 cm^-1; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (10% CCl4 FOR 4000-1330, 10% CS2 FOR 1330-450 CM^-^1) VS SOLVENT. Raw transmission in window: 83.27%-85.81%. No cause established.
```

### 4. 2-Butyne

**Measured acquisition:** gas; 825 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.000053, 8× prominence floor 0.000427 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `alkyne` **overlapped**; 5/9; `overlapped`.

**Reviewer interpretation:** Physical limit of this symmetric internal alkyne. No terminal ≡C–H exists; the symmetric triple-bond stretch need not generate an IR dipole change. The weak 2050 line is not independent proof. The checker’s overlapped assignment is a 654 bend below the 8× floor, not a detected triple bond. All hydrogens in 2-butyne are on methyl groups, so the high hybridisation interpretation of 3034/3006 as evidence for unsaturated C–H is misleading even though the alkyne verdict is conservative. Raman or orthogonal structure information would address a different question.

**Picked bands (22), cm⁻¹/relative height:**
```text
3034.00/0.2235  3006.00/0.2990  2978.00/0.3281  2946.00/1.0000  2926.00/0.9915  2882.00/0.4397
2758.00/0.0724  2510.00/0.0204†  2050.00/0.0207  1538.00/0.1102†  1498.00/0.1467†  1462.63/0.1702
1438.00/0.1560  1422.00/0.1913  1410.00/0.1456  1384.77/0.1610  1338.00/0.0805  1294.00/0.0383†
1038.00/0.0171†  878.00/0.0144†  654.00/0.0115†  568.23/0.0778
```

**Tool findings (5), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2882, 2926, 2946, 2978, 3006, 3034 cm^-1)
[high] hybridisation: Bands above 3000 (3034, 3006 cm^-1) and below 3000 (2978, 2946, 2926, 2882 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1384 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 5. 1-Hexene

**Measured acquisition:** GAS (100 mmHg, N2 ADDED, TOTAL PRESSURE 600 mmHg); 3310 samples, median grid 1.000 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.001150, 8× prominence floor 0.009200 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `alkene` **found**; 6/11; `found`.

**Reviewer interpretation:** Supported positive. The gas trace has a weak 1652 stretch plus 3082 and terminal-wag bands 916/993; the stronger 916 fundamental is also paired with a weak 1827 overtone. N₂ is the stated diluent, not a liquid solvent. Saturation in the alkyl envelope affects relative heights, but these separate diagnostic peaks are resolved. No need to promote a lone 1652 band. This file is an explicit R8 preservation test.

**Picked bands (16), cm⁻¹/relative height:**
```text
3082.00/0.1165  2950.00/1.0000  2937.00/1.0000  2872.00/0.2702  1827.00/0.0197  1747.00/0.0107
1652.00/0.0784  1458.00/0.0908  1380.00/0.0521  1080.00/0.0158  993.00/0.0767  916.00/0.1837
706.00/0.0224  689.00/0.0222  632.00/0.0299  553.00/0.0120
```

**Tool findings (8), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2872, 2937, 2950, 3082 cm^-1)
[medium] alkene substitution: =CH2 wag of a vinyl R-CH=CH2 (Ch. 3 III.B.5)  (bands at 916, 1652 cm^-1)
[high] hybridisation: Bands above 3000 (3082 cm^-1) and below 3000 (2950, 2937, 2872 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[high] overtone check: Band at 1827 cm^-1: the overtone of the terminal =CH2 wag of a vinyl: 2 x 910 = 1820 cm^-1 (Ch. 3 III.B.5)
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1380 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[medium] alkene: Possible C=C stretch at 1652 cm^-1. A weak stretch alone does not resolve substitution (Ch. 3 II.A).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 6. 4-Nitroanisole

**Measured acquisition:** gas; 880 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.002934, 8× prominence floor 0.023472 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `nitro` **found**; 7/9; `found`; `ether` **band**; 1/4; `band`; `aromatic` **found**; 32/40; `found`.

**Reviewer interpretation:** Mixed: ring and nitro classes supported, aryl ether only a band. Resolved 1538/1350 and 1598/1502 are consistent with nitro and ring evidence; 1598 is actually reused by the tool. The 1262 maximum and lower 1114/1034 fingerprint give an ether hypothesis, not an independent confirmation under the frozen rules. This is a mixed-function rule-coverage issue, not a noise-floor loss. Two narrative defects survive the class score: the NO₂ is ring-bound, not aliphatic, and para nitro/methoxy substitution is 1,4-disubstitution, not the reported high 1,3,5-trisubstitution.

**Picked bands (18), cm⁻¹/relative height:**
```text
3090.00/0.0372†  3018.00/0.0779  2958.00/0.1035  2854.00/0.0743  1598.00/0.6434  1538.00/0.5890
1502.00/0.5513  1350.00/0.7739  1298.00/0.1895  1262.00/1.0000  1174.00/0.2214  1114.00/0.2040
1034.00/0.2363  858.00/0.3076  754.00/0.0829  686.00/0.0552  622.00/0.1200  466.00/0.0395†
```

**Tool findings (11), verbatim conclusions:**

```text
[medium] nitrogen oxygen: Aliphatic nitro candidate: both NO2 stretches with an independent NO2 deformation and alkyl C-H (Mayo Ch. 9 III.B; Handbook of Vibrational Spectroscopy, Spectra-Structure Correlations).  (bands at 622, 1350, 1598, 2958 cm^-1)
[high] nitrogen oxygen: aliphatic nitro group: the antisymmetric NO2 stretch at 1601-1531 cm-1 (vs) together with the symmetric NO2 stretch at 1381-1310 cm^-1 (s) (Mayo Ch. 9 III.B). BOTH bands are strong and both are required: the symmetric band at this strength is what separates a nitro group from an alkyl methyl umbrella at 1378.  (bands at 1350, 1598 cm^-1)
[high] aromatic ring skeleton: bands near 1600 and 1500 cm^-1 together confirm a phenyl or heteroaromatic ring (Ning Ch. 5.3.1.3). Ning notes these three bands need not all appear, but a band at about 1500 or 1600 alone is enough to postulate the ring; the 1450 band alone is not, because it is close to the CH2 and CH3 bands.  (bands at 1502, 1598 cm^-1)
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2854, 2958, 3018, 3090 cm^-1)
[medium] family evidence: Aromatic ring candidate: aromatic C-H stretch, ring vibration and out-of-plane C-H bending together (Mayo Ch. 5). Confirm substitution separately.  (bands at 858, 1502, 3018 cm^-1)
[high] aromatic substitution: 1,3,5-trisubstituted benzene (Table 5.3)  (bands at 686, 858 cm^-1)
[high] hybridisation: Bands above 3000 (3090, 3018 cm^-1) and below 3000 (2958, 2854 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1350 cm^-1 is consistent with a methyl on C (alpha-C=O) (CH3-X near 1355), Cl (CH3-X near 1355) (Table 2.4).
[medium] 1550 cm^-1 discrimination: A band near 1550 with a second band near 1360 is a carboxylate ion; with a second band near 1350 it is a nitro group; the secondary amide needs Amide I near 1650 (Ch. 8 I.D.2b).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 7. Ethyl butyrate

**Measured acquisition:** gas; 880 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.001914, 8× prominence floor 0.015311 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `ester` **found**; 5/8; `found`.

**Reviewer interpretation:** Supported positive. The strong 1754 carbonyl, 1182 acyl-region band and separated 1102 partner all clear the noise check. This gas ester confirms without relying on a carbonyl alone. It is the aliphatic control for benzyl benzoate, not proof the rule covers aromatic esters.

**Picked bands (14), cm⁻¹/relative height:**
```text
3490.00/0.0126†  2982.00/0.5428  2890.00/0.1730  1754.00/0.9703  1466.00/0.1247  1378.00/0.2087
1302.00/0.2227  1254.00/0.3731  1182.00/1.0000  1102.00/0.3245  1038.00/0.1942  930.00/0.0513
858.00/0.0321†  594.00/0.0171†
```

**Tool findings (6), verbatim conclusions:**

```text
[high] carbonyl type: Ester candidate: carbonyl and two separated C-O regions (Mayo Ch. 7 Table 7.7, Ch. 8 III.C).  (bands at 1102, 1182, 1754 cm^-1)
[low] carbonyl type: Possible interpretation: Carbonyl in the ester / ketone overlap (Table 7.7). This band does not distinguish those subtypes.
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2890, 2982 cm^-1)
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1378 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 8. Benzyl benzoate

**Measured acquisition:** SOLUTION (10% CCl4 FOR 3800-1330, 10% CS2 FOR 1330-450 CM^-^1); 3373 samples, median grid 1.000 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.002020, 8× prominence floor 0.016159 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `ester` **band**; 5/8; `band`; `aromatic` **found**; 32/40; `found`.

**Reviewer interpretation:** Ring supported; plausible conjugated-ester rule gap. The 1719 carbonyl and 1267/1106 fingerprint peaks are resolved but 1719 is outside the aliphatic ester anchor (1735–1755); 1267 lies high for its acyl partner and 1247 is only 0.2261. The 712 maximum has zero raw transmission, so normalisation compresses other bands. Split solvent segments limit interpreting ratios across the join. Ring bends at 698/750 are independent of the carbonyl. A conjugated-ester witness needs negative controls, not a wider generic carbonyl window.

**Picked bands (40), cm⁻¹/relative height:**
```text
3102.00/0.0397  3074.00/0.0586  3042.00/0.0669  2956.00/0.0352  2889.00/0.0232  1961.00/0.0170
1905.00/0.0152  1719.00/0.4141  1600.00/0.0700  1583.00/0.0557  1537.00/0.0299  1495.00/0.0674
1450.00/0.1847  1413.00/0.0202  1373.00/0.0933  1313.00/0.1416  1267.00/0.4280  1247.00/0.2261
1211.00/0.0396  1174.00/0.1632  1106.00/0.3440  1094.00/0.2812  1068.00/0.2301  1026.00/0.3057
1000.00/0.0315  962.00/0.0395  932.00/0.0347  909.00/0.0399  802.00/0.0231  750.00/0.1047
732.00/0.1027  712.00/1.0000  709.00/0.6584  698.00/0.2632  685.00/0.0920  676.00/0.0422
618.00/0.0095  600.00/0.0271  586.00/0.0219  528.00/0.0209
```

**Tool findings (9), verbatim conclusions:**

```text
[low] carbonyl type: Possible aldehyde (Table 7.7)
[low] alkyl composition: Possible interpretation: A band near 720 cm^-1 is consistent with rocking of four or more connected methylene groups (Mayo Ch. 2; Ning Ch. 5.4.1.1).
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2956, 3042, 3074, 3102 cm^-1)
[high] aromatic substitution: monosubstituted benzene: the all-in-phase out-of-plane bend of 5 adjacent C-H at 770-730, plus the ring-puckering band near 690 (Table 5.2, 5.3)  (bands at 698, 750 cm^-1)
[high] hybridisation: Bands above 3000 (3074, 3042 cm^-1) and below 3000 (2956, 2889 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1373 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (10% CCl4 FOR 3800-1330, 10% CS2 FOR 1330-450 CM^-^1). Raw transmission in window: 59.96%-81.77%. No cause established.
```

### 9. Diisopropyl ether

**Measured acquisition:** gas; 880 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.003193, 8× prominence floor 0.025548 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `ether` **possible**; 1/4; `possible`.

**Reviewer interpretation:** Specificity boundary. Strong resolved 1126 with 1166/1018 and alkyl C–H supports the low ether finding; there is no picked corroborating 2815–2860 C–H in this gas record (nearest on the high side: 2886). The tiny 1750 peak is not a substantial carbonyl. Nothing establishes that better point density alone would supply the missing witness. Retain possible unless an alternative independent mode is validated.

**Picked bands (15), cm⁻¹/relative height:**
```text
2982.00/1.0000  2942.00/0.2955  2886.00/0.2981  2634.00/0.0210†  1750.00/0.0344  1470.00/0.1015
1378.00/0.3630  1330.00/0.2759  1166.00/0.4366  1126.00/0.5106  1018.00/0.3462  906.00/0.0460
798.00/0.0332†  514.00/0.0212  478.00/0.0165†
```

**Tool findings (5), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2886, 2942, 2982 cm^-1)
[low] family evidence: Ether candidate: C-O-C region and aliphatic C-H without a substantial carbonyl or O-H stretch. Fingerprint overlap with other groups limits specificity (Mayo Ch. 8 III.B).  (bands at 1126, 2982 cm^-1)
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1378 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 10. Succinic acid

**Measured acquisition:** SOLID (SPLIT MULL, FLUOROLUBE FOR 3800-1330 AND NUJOL FOR 1330-400 CM ^-^1); 3975 samples, median grid 0.853 cm⁻¹, resolution 4 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.001425, 8× prominence floor 0.011403 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `carboxylic_acid` **found**; 1/5; `found`.

**Reviewer interpretation:** Supported positive for the acid family, not a count of acid groups. The broad stretch region with structure at approximately 2757/2647/2545, a 1702.22 carbonyl and 930.89 dimer-region band coexist. The middle and low-frequency bands are from different split-mull segments; do not use a mull hydrocarbon band alone as evidence. The one historical acid confirmation is this very file.

**Picked bands (17), cm⁻¹/relative height:**
```text
2937.72/0.4105  2756.83/0.3001  2646.76/0.3257  2545.23/0.3063  1702.22/1.0000  1423.21/0.7142
1314.85/0.3875  1208.19/0.5632  1180.04/0.2033  930.89/0.2105  900.17/0.1454†  806.31/0.1137
726.11/0.0503  641.64/0.2801  587.88/0.0786  549.49/0.0683  441.98/0.1040
```

**Tool findings (5), verbatim conclusions:**

```text
[low] carbonyl type: Possible conjugated ketone (Table 7.7)
[high] alcohol type: carboxylic acid: the broad O-H envelope near 3000, the carbonyl and the dimer band near 950 cm^-1 (Mayo Ch. 6 IV.B).  (bands at 930.89, 1702.22 cm^-1)
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. Raw transmission in window: 6.00%-39.50%. No cause established.
```

### 11. Dibutyl sulfone

**Measured acquisition:** SOLUTION (10% CCl4 FOR 3800-1340, 10% CS2 FOR 1340-450 CM^-^1); 3347 samples, median grid 1.000 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.001745, 8× prominence floor 0.013958 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `sulfur` **found**; 2/4; `found`.

**Reviewer interpretation:** Supported family-level positive. 1323 and 1133 are distinct, strong and above noise, both in the CS₂ portion of the split acquisition. This supports a coupled SO₂ pattern in this known sulfone, not elemental proof or a unique sulfone subtype in an unknown. A historical positive control; compare the sulfur-free phenolic aldehyde before changing the rule.

**Picked bands (32), cm⁻¹/relative height:**
```text
2962.00/0.6928  2935.00/0.4267  2878.00/0.3854  1554.00/0.0658  1470.00/0.3078  1409.00/0.1280
1383.00/0.1100  1350.00/0.0983  1323.00/0.7389  1304.00/0.4818†  1297.00/0.5187  1281.00/0.2971†
1273.00/0.4288  1235.00/0.1245  1181.00/0.0700  1133.00/1.0000  1098.00/0.1802  1075.00/0.1007
1002.00/0.0331  967.00/0.0481  910.00/0.0964  894.00/0.0521†  871.00/0.0459  807.00/0.1367
757.00/0.0900  729.00/0.1107  696.00/0.0735  654.00/0.0478  588.00/0.0803  547.00/0.1391
514.00/0.1954  491.00/0.1294
```

**Tool findings (7), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2878, 2935, 2962 cm^-1)
[medium] sulfonyl pair: Distinct strong upper and lower bands support coupled SO2 stretches; the pair alone does not distinguish a sulfone from other sulfur derivatives.  (bands at 1133, 1323 cm^-1)
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1383 cm^-1 is consistent with a methyl on C (CH3-X near 1378) (Table 2.4).
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1350 cm^-1 is consistent with a methyl on C (alpha-C=O) (CH3-X near 1355), Cl (CH3-X near 1355) (Table 2.4).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (10% CCl4 FOR 3800-1340, 10% CS2 FOR 1340-450 CM^-^1). Raw transmission in window: 86.75%-87.62%. No cause established.
```

### 12. Diphenyl sulfone

**Measured acquisition:** SOLID (SPLIT MULL, FLUOROLUBE FOR 3800-1333 AND NUJOL FOR 1333-450 CM ^-^1); 3821 samples, median grid 0.875 cm⁻¹, resolution 4 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.000672, 8× prominence floor 0.005377 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `sulfur` **found**; 2/4; `found`; `aromatic` **found**; 32/40; `found`.

**Reviewer interpretation:** Both expected families supported: 1311.26/1155.48 for SO₂, and separate 3066.80, 1582.6 and 728.41/689.91 ring-region bands. Both SO₂ peaks lie in the Nujol segment; do not infer sample alkyl chains from shared mull bands. These two sulfone files exhaust the baseline’s two sulfur confirmations; 2/2 here is not a 100% sensitivity estimate.

**Picked bands (37), cm⁻¹/relative height:**
```text
3079.05/0.2002  3066.80/0.2160  3005.54/0.1682  2686.11/0.1097  2331.68/0.0908  1976.79/0.0521
1899.36/0.0465  1818.84/0.0401  1768.96/0.0347†  1691.95/0.0263  1609.68/0.0250  1582.56/0.0757
1477.54/0.0521  1450.41/0.7120  1393.52/0.0361  1320.01/0.4586  1311.26/0.8663  1298.13/0.5288
1182.61/0.1524  1155.48/1.0000  1105.60/0.3629  1067.09/0.1928  1025.09/0.0673  999.71/0.2575
973.45/0.0401  934.07/0.0461  920.95/0.0401  845.68/0.0180  760.79/0.5334  728.41/0.7318
700.41/0.3374  689.91/0.5334  682.03/0.3441  616.39/0.0188  593.64/0.6176  588.39/0.8009
565.64/0.7048
```

**Tool findings (6), verbatim conclusions:**

```text
[low] alkyl composition: Possible interpretation: A band near 720 cm^-1 is consistent with rocking of four or more connected methylene groups (Mayo Ch. 2; Ning Ch. 5.4.1.1).
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 3005.54, 3066.8, 3079.05 cm^-1)
[medium] sulfonyl pair: Distinct strong upper and lower bands support coupled SO2 stretches; the pair alone does not distinguish a sulfone from other sulfur derivatives.  (bands at 1155.48, 1311.26 cm^-1)
[high] aromatic substitution: monosubstituted benzene: the all-in-phase out-of-plane bend of 5 adjacent C-H at 770-730, plus the ring-puckering band near 690 (Table 5.2, 5.3)  (bands at 689.91, 728.41 cm^-1)
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 13. Butyric anhydride

**Measured acquisition:** gas; 825 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.000628, 8× prominence floor 0.005023 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `anhydride` **band**; 2/4; `band`.

**Reviewer interpretation:** Concrete rule limitation. The gas doublet is present and separated by 56 cm⁻¹ (1822/0.4945, 1766/0.4054); both peaks clear 8× noise and the dominant 1026 fingerprint sets the normalisation. The high component falls just below the 0.50 primary height requirement, despite strong local prominence. The score is band, not found. A direct counterexample to “the instrument did not resolve two carbonyls”; not a reason to tune the cutoff to 0.4945.

**Picked bands (11), cm⁻¹/relative height:**
```text
2978.00/0.3302  2890.00/0.1251  2126.00/0.0275  1822.00/0.4945  1766.00/0.4054  1462.00/0.0662†
1358.00/0.1107  1238.00/0.0986  1118.00/0.3114  1026.00/1.0000  922.00/0.2020
```

**Tool findings (3), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2890, 2978 cm^-1)
[medium] methyl position: The CH3 symmetric (umbrella) deformation at 1358 cm^-1 is consistent with a methyl on C (alpha-C=O) (CH3-X near 1355), Cl (CH3-X near 1355) (Table 2.4).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 14. Isobutyryl chloride

**Measured acquisition:** gas; 908 samples, median grid 3.858 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.000782, 8× prominence floor 0.006257 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `acid_halide` **possible**; 0/4; `possible`.

**Reviewer interpretation:** Physical specificity / labelled ceiling. A single prominent 1813.2 carbonyl with 945.2/844.9 and lower 686.7/563.3 bands is compatible with an acyl chloride; there is no second resolved carbonyl of the anhydride kind. Neither a high carbonyl nor those fingerprint bands establish chlorine independently. `Possible` is appropriate; the formula is evaluation evidence only.

**Picked bands (11), cm⁻¹/relative height:**
```text
3584.04/0.0179†  2989.92/0.3362  2121.88/0.0188†  1813.24/1.0000  1466.02/0.1210  1388.86/0.0756
1130.38/0.0683  945.20/0.8638  844.89/0.4813  686.72/0.2612  563.26/0.1225
```

**Tool findings (3), verbatim conclusions:**

```text
[low] carbonyl type: Possible acid halide: a high-frequency carbonyl alone does not identify the halogen (Mayo Table 7.7).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
```

### 15. Decamethyltetrasiloxane

**Measured acquisition:** SOLUTION (5% IN CCl4 FOR 3800-1300, 2% IN CS2 FOR 1300-600, AND 5% IN CCl4 FOR 600-210 CM^-^1); 3811 samples, median grid 0.937 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.000474, 8× prominence floor 0.003789 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `silicon` **found**; 5/7; `found`.

**Reviewer interpretation:** Supported positive. The 1255.77 deformation, broad stretch region 1036.44/1067.4, 797.42/840.54 rocking and 2961.69 methyl region support silicon without alleging fluorine. The measurement uses three solvent segments at two concentrations; secondary evidence within the fingerprint is preferable to inferring elemental identity from one 1000–1100 line.

**Picked bands (23), cm⁻¹/relative height:**
```text
3699.36/0.0109  2961.69/0.7719  2897.95/0.1269  1936.26/0.0340  1539.78/0.0519  1437.61/0.1014
1410.43/0.1604  1255.77/0.9699  1067.37/0.8155  1036.44/1.0000  840.54/0.9616  815.23/0.4817
797.42/0.7673  751.49/0.2028  684.94/0.1014  633.39/0.0519  589.34/0.0845  538.72/0.0901
504.04/0.0857  478.73/0.0808  379.38/0.5727  344.70/0.2478  288.46/0.1540
```

**Tool findings (6), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2897.95, 2961.69 cm^-1)
[high] silicon methyl: Methyl groups on silicon: a sharp Si-CH3 deformation with a broader rocking band and a methyl C-H stretch (Mayo Ch. 9 III.B).  (bands at 840.54, 1255.77, 2961.69 cm^-1)
[medium] siloxane type: Dimethylsiloxane unit candidate: sharp Si-Me deformation, broader Si-O-Si stretch and rocking near 800, with methyl C-H (Launer and Arkles, Infrared Analysis of Organosilicon Compounds).  (bands at 797.42, 1036.44, 1255.77, 2961.69 cm^-1)
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (5% IN CCl4 FOR 3800-1300, 2% IN CS2 FOR 1300-600, AND 5% IN CCl4 FOR 600-210 CM^-^1). Raw transmission in window: 84.30%-85.00%. No cause established.
```

### 16. Octamethyltrisiloxane

**Measured acquisition:** SOLUTION (5% IN CCl4 FOR 3800-1275, 2% IN CS2 FOR 1275-608, AND 5% IN CCl4 FOR 608-220 CM^-^1); 3769 samples, median grid 0.936 cm⁻¹, resolution 2 cm⁻¹. TRANSMITTANCE; converted to absorbance; estimated noise 0.000774, 8× prominence floor 0.006191 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `silicon` **overlapped**; 5/7; `overlapped`.

**Reviewer interpretation:** Acquisition plus intensity-rule limitation. The 1253.83 band clips (five zero-transmission points there; another thirteen at the low-frequency edge). Partners at 1043.18/0.2368 and 793.21/0.106 are real but below the dimethylsiloxane route’s 0.25/0.15 floors; 841.90/0.2989 is below the silicon-methyl route’s 0.50 rocking floor. These are not unresolved noise peaks. Position, shape, clipping and changing concentration complicate whole-trace height ratios. The borate suggestion is low and explicitly qualified; it is not a confirmed class or a high-confidence fluorine claim.

**Picked bands (17), cm⁻¹/relative height:**
```text
2962.43/0.1646  2898.77/0.0286  1544.06/0.0150  1408.31/0.0324  1253.83/1.0000  1074.08/0.1609
1043.18/0.2368  841.90/0.2989  806.32/0.1055  793.21/0.1058  752.96/0.0531  690.23/0.0198
571.33/0.0202  509.54/0.0134  370.04/0.1332  300.76/0.0547  220.25/1.0000
```

**Tool findings (4), verbatim conclusions:**

```text
[low] mineral family: The observed bands at 220, 301, 370, 510, 571, 690, 753, 793 cm^-1 match the borate anion signature (log-likelihood +5.92, 10 of the family's characteristic bands present). An mineral anion is identified by a SET of fingerprint-region bands, never by a single band: the carbonate nu3 near 1410 cm^-1, for instance, occurs in 42 % of carbonates but 60 % of all other minerals (Chukanov et al., 'IR Spectra of Minerals and Related Compounds'). The fingerprint also overlaps the methylsiloxane deformation, Si-O-Si stretch and rocking pattern; check elemental composition.
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. JCAMP STATE: SOLUTION (5% IN CCl4 FOR 3800-1275, 2% IN CS2 FOR 1275-608, AND 5% IN CCl4 FOR 608-220 CM^-^1). Raw transmission in window: 81.90%-83.30%. No cause established.
```

### 17. 2-Chlorotoluene

**Measured acquisition:** gas; 880 samples, median grid 4.000 cm⁻¹, resolution not declared. ABSORBANCE; absorbance input; estimated noise 0.003420, 8× prominence floor 0.027357 (processed absorbance units).

**Frozen status; historical class baseline; historical status on this same file:** `alkyl_halide` **indeterminate**; 0/14; `indeterminate`; `aromatic` **found**; 32/40; `found`.

**Reviewer interpretation:** Ring supported (3078, 1582/1478 and 746); high monosubstitution wording is wrong for the known ortho-disubstituted ring. The 746/678 region is shared with ring bending, not independent C–Cl evidence. The registered `alkyl_halide` is a taxonomy boundary: chlorine is bonded to an aryl carbon here, and the frozen C–X query has no confirming assertion. Preserve `indeterminate` in the score; distinguish aryl/alkyl labels prospectively. This is not a formula over-claim.

**Picked bands (20), cm⁻¹/relative height:**
```text
3078.00/0.2702  3034.00/0.1299  2977.93/0.1223  2938.00/0.1468  2874.00/0.0577†  1902.00/0.0271
1782.00/0.0244†  1718.00/0.0229†  1582.00/0.1252  1478.00/0.4255  1394.00/0.0551  1278.00/0.0239†
1206.00/0.0225†  1134.00/0.0933  1058.00/0.5776  938.00/0.0288†  802.00/0.0673  746.00/1.0000
678.00/0.1859  554.00/0.0354
```

**Tool findings (8), verbatim conclusions:**

```text
[high] organic vs inorganic: Multiple bands near 3000 cm^-1 are consistent with an organic C-H envelope; this region alone does not exclude inorganic material (Ning Ch. 5.4.1.1).  (bands at 2874, 2938, 2977.93, 3034, 3078 cm^-1)
[medium] family evidence: Aromatic ring candidate: aromatic C-H stretch, ring vibration and out-of-plane C-H bending together (Mayo Ch. 5). Confirm substitution separately.  (bands at 746, 1478, 3078 cm^-1)
[low] family evidence: Ether candidate: C-O-C region and aliphatic C-H without a substantial carbonyl or O-H stretch. Fingerprint overlap with other groups limits specificity (Mayo Ch. 8 III.B).  (bands at 1058, 2938 cm^-1)
[high] aromatic substitution: monosubstituted benzene: the all-in-phase out-of-plane bend of 5 adjacent C-H at 770-730, plus the ring-puckering band near 690 (Table 5.2, 5.3)  (bands at 678, 746 cm^-1)
[high] hybridisation: Bands above 3000 (3078, 3034 cm^-1) and below 3000 (2977.93, 2938, 2874 cm^-1) are consistent with both sp2/sp and sp3 C-H; 3000 cm^-1 is the dividing line (Ch. 2, Ch. 3 I.A).
[advisory] assignment limit: C-F is the exception in its bond intensity. Even a strong shared fingerprint band alone cannot establish Cl, Br or I; independent halogen evidence is needed (Mayo Ch. 9, Halogen I).
[advisory] assignment limit: Independent evidence of phosphorus is needed before assigning P-containing bands. IR alone cannot establish P (Mayo Ch. 9, Phosphorous Compounds I.B).
[advisory] missing C=C stretch: Band in the 795-840 cm^-1 wag region is not specific; C=C stretch at 1630-1680 cm^-1 not resolved. No cause established.
```

See `REVIEW.md` for the capability boundaries, priorities, stopping recommendation, and what must remain unchanged.
