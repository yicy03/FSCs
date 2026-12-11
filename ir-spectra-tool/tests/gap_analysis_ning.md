# Gap analysis — IRANA vs Ning (2011) Ch. 5

Independent source: Ning, Yong-Cheng. *Interpretation of Organic Spectra*,
Wiley 2011, Ch. 5 "Interpretation of Infrared Spectra".

Checked by `tests/cross_check_ning.py`. Baseline: **62 checks, 29 passed, 33 failed**.

## A. Real gaps in the IRANA knowledge base (must fix)

| # | Gap | Ning (source of truth) | Mayo (cross-check) | Action |
|---|---|---|---|---|
| A1 | Aldehyde C–H doublet | 2820 and 2720 cm⁻¹ | 2851 and 2750 cm⁻¹ (Ch. 2 Ex.); 2740 cm⁻¹ (Ch. 12) | add `aldehyde_CH` group, both legs |
| A2 | CO₂ background | 2365 and 2335 cm⁻¹ | not in Mayo | add `co2_background` group, marked as artifact |
| A3 | Imine C=N | 1690–1630 cm⁻¹, medium intensity | "C=N" appears in Table 12.1 only | add `imine` group |
| A4 | Heteroaromatic rings | pyridine 1600/1570/1500/1435; furan 1600/1500/1400 | Ch. 5 §V (pyridine 1600,1570,1500,1435) | add `heteroaromatic` groups |
| A5 | Methyl branching rule | a **split** 1380 band ⇒ gem-dimethyl / isopropyl / t-Bu | **split 1385/1365 for iPr & gem-dimethyl; t-Bu 1395/1365** (Ch. 2 §G.3) | add branching rule (Mayo is more precise) |
| A6 | CH₃/CH₂ ratio | intensities of 2960/2870 vs 2920/2850 | Ch. 2 §G.1 (linear intensity relationship) | add note + rule |
| A7 | Weak band near 1700 = impurity, not a carbonyl | "a weak band at about 1700 does not reveal the existence of a carbonyl" | — | add rule |
| A8 | Phenyl ring from 1500 **or** 1600 alone | band at 1500 or 1600 ⇒ benzene ring | — | add rule |
| A9 | Water / KBr moisture artifact | 3300 and 1630 cm⁻¹ | — | add artifact group |
| A10 | Region framework | 4000–2500 / 2500–2000 / 2000–1500 / 1500–1300 / 1300–910 / <910 | — | add region map |
| A11 | Band **shape** matters | alkyne = sharp, OH = blunt, NH₂ = blunt + branched | — | add shape to assignment output |
| A12 | Strongly polar substituents defeat the ring-substitution test | — | Mayo Ch. 5: "the assignment remains ambiguous" | add caution |
| A13 | Organic vs inorganic via bands near 3000 | bands at 3000 present ⇒ organic | — | add rule |

## B. Real gaps in the interpreter (must fix)

| # | Gap | Evidence |
|---|---|---|
| B1 | A carbonyl at **1649** was reported as a C=C, not an amide | Ex. 5.1: 1649 is "less than 1700 by a considerable amount" ⇒ amide. IRANA said "cis c-h wag" + alkene. The ketone window 1725–1700 and ester window 1755–1735 both exclude 1649, so no carbonyl rule fired. **Fix: add an amide/ketone discrimination rule — any C=O below 1700 is an amide or conjugated carbonyl.** |
| B2 | Two carbonyls sharing one nitrogen (imide) | Ex. 5.2: 1693 + 1658, both below 1700 ⇒ two amide carbonyls. **Fix: a rule for "two C=O bands below 1700" ⇒ imide / two amide groups.** |
| B3 | The 721 cm⁻¹ methylene rock was not reported | Ex. 5.1: 721 confirms four or more connected CH₂. IRANA had `ch2_rock` as a group but no rule ever fired it. **Fix: add the rule.** |
| B4 | The 1593/1512 phenyl bands were not reported as a ring | Ex. 5.2. The aromatic rule only looked at out-of-plane bands. **Fix: add a "phenyl ring from 1500/1580/1600" rule.** |
| B5 | C–F not reported from strong 1000–1400 bands | Ex. 5.3: strong bands over 1000–1400 come from the strongly polar C–F. IRANA marked C–F as "broad, not proof", so nothing was said. **Fix: add a "strong bands across 1000–1400 ⇒ C–F or C–O" rule.** |
| B6 | The CH₂-rich 2924/2853 vs weak methyl bands was not used | Ex. 5.1. **Fix: add the CH₃/CH₂ ratio rule.** |

## C. Test-harness artifacts (fix the harness, not the tool)

- "methyl group 1380 / 1460", "methylene group 1470" — IRANA names these
  "sp3 C-H deformation"; the harness looked for the literal string "CH3".
  → match on the group *note* text too, or search the notes.
- "normal alkyl chain 720" — IRANA names it "methylene rocking (all-in-phase)".
  → same fix.
- "isolated ring H 875" — matches the vinylidene wag at 890 ± 5; the aromatic
  1H window (900–860) exists in the aromatic table but not as a standalone
  group. → add a standalone `arom_1H` group (Ch. 5 Table 5.4 lists it).
- The "rules" section searched only `groups` and `structural_diagnostics`.
  Rules that live as *notes* on a range (methyl branching, CH₃/CH₂ ratio) were
  invisible. → search notes as well.

## D. Confirmed agreements (no action)

- All 13 X-H / C-H frequencies agree.
- Carbonyl, alkene, benzene skeleton, nitro pair, carboxylate C–O–C,
  hydroxyl C–O, ethylene-oxide adduct, monosubstituted benzene agree.
- Organic-vs-inorganic via 3000 cm⁻¹ already implemented.
- The 3000 cm⁻¹ sp²/sp³ divide agrees exactly with both books.
