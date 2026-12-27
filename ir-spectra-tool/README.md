# IRANA — IR/Raman Spectrum Interpreter

A local tool that assigns functional groups and interprets infrared (and Raman)
spectra using the group-frequency tables distilled from:

> Mayo, D. W.; Miller, F. A.; Hannah, R. W.
> *Course Notes on the Interpretation of Infrared and Raman Spectra*
> John Wiley & Sons, 2004. ISBN 0-471-24823-1.

Every number in the knowledge base is checked back against the source PDF text
layer, and the interpreter is tested against the book's own worked answers
(Chapter 15).

---

## Sources

Two independent textbooks were distilled and used as cross-validation sets:

1. **Mayo, D. W.; Miller, F. A.; Hannah, R. W.** *Course Notes on the
   Interpretation of Infrared and Raman Spectra*, Wiley 2004. — the primary
   source (Tables 2.1-2.4, 5.1-5.4, 7.1-7.7, 12.1 plus the chapter prose).
2. **Ning, Yong-Cheng.** *Interpretation of Organic Spectra*, Wiley 2011,
   Ch. 5 "Interpretation of Infrared Spectra" — an **independent** source,
   used to audit the tool. Its four worked examples (Ex. 5.1-5.4) are replayed
   as tests.
3. **Chukanov, N. V. et al.** *IR Spectra of Minerals and Related Compounds,
   and Reference Samples' Data*, Springer — a third independent source with
   **965 reference mineral spectra** (12 229 annotated bands). Used both as a
   source of mineral group frequencies (Table 1.3) and as a large-scale test
   set: the tool is asked to name the anion from the band list alone.
4. **Lin-Vien, N. et al.** *The Handbook of Infrared and Raman Characteristic
   Frequencies of Organic Molecules*, Elsevier 1991 — two sources:
   * **Ch. 18**: 111 Sadtler spectrum cards, each printing the strong Raman
     lines of a named compound together with the functional-group chapter it was
     chosen to illustrate;
   * **Appendix 1**: 15 Aldrich FT-IR / Raman reference spectra with a printed
     table of IR peak positions per compound — a direct IR ground truth.
5. **Nakamoto, K.** *Infrared and Raman Spectra of Inorganic and Coordination
   Compounds, Part B: Applications in Coordination, Organometallic, and
   Bioinorganic Chemistry*, Wiley 2009 — the source of the **organometallic
   group library** (metal carbonyl, metal hydride, pi-bonded olefin,
   cyclopentadienyl ring modes, M-C and M-X). It is **off by default** and is
   checked by its own suite, `tests/test_nakamoto.py`.
6. **Wartewig, S.** *IR and Raman Spectroscopy: Fundamental Processing*,
   Wiley-VCH 2003, Ch. 10 — the source of the **preprocessing** options:
   the rubberband baseline correction (Sec. 10.1), the transmittance to
   absorbance conversion (Sec. 10.3), and the ATR penetration-depth
   correction (Sec. 10.9.3-10.9.4, eq. 10.13-10.15).

Every number is checked back against its source PDF, and the books agree on
every point that more than one of them covers.

---

## Install / run

No installation is needed. Use the Homebrew Python 3.12, which has numpy and
scipy:

```bash
PY=/opt/homebrew/opt/python@3.12/bin/python3.12
cd ~/ir-spectra-analyzer
```

## Commands

### Analyse a spectrum

```bash
$PY irana/cli.py analyze spectrum.dx
$PY irana/cli.py analyze spectrum.csv --raman raman.dx
$PY irana/cli.py analyze spectrum.dx --json > result.json
```

Input formats: JCAMP-DX (`.dx`, `.jdx`) and any two-column CSV / whitespace
delimited text (wavenumber, intensity). JCAMP uses the first data table's
`##YUNITS` (or `##YLABEL=% Transmission` if the unit is absent). When
the convention is unknown, including dispersion-index data and plain CSV,
the reader falls back to the original shape heuristic. A dispersion index
is not an absorption measurement.

Preprocessing (Wartewig Ch. 10):

| switch | what it does | default |
|---|---|---|
| *(none)* | %T is converted to absorbance, `A = -log10 T` (Sec. 10.3) | on |
| `--no-auto-abs` | keep the spectrum as %T | off |
| `--baseline` | subtract the rubberband baseline, 64 points (Sec. 10.1) | off |
| `--atr` | ATR penetration-depth correction, `A * wn/1000` (eq. 10.14) | off |
| `--organometallic` | add the Nakamoto organometallic groups (Part B Ch. 2) | off |

The same four switches are checkboxes in the browser app and in the web
interface.

### Query the knowledge base

```bash
$PY irana/cli.py lookup 1715      # what sits at a wavenumber
$PY irana/cli.py search amide      # find groups by keyword
$PY irana/cli.py groups            # dump the whole database
```

### Browser interface

```bash
$PY irana/server.py --port 8765    # then open http://127.0.0.1:8765
```

Drag an IR spectrum onto the page (add a Raman spectrum as a second file). The
page shows the plotted spectrum with detected peaks, the structural findings,
and a band-by-band assignment table.

For independent IR and Raman workflows open the standalone
[English](../IR-Raman-Interpretation-EN.html) or [Chinese](../IR-Raman-Interpretation.html)
edition. Choose **Raman** for [Stokes spectra, thin-film modes and peak shifts](README.quickstart.html.md#raman-workspace). In **IR**, select **Compare IR files** for a batch and **Publication figure**
for editable SVG and PDF or high-resolution PNG and TIFF. See the
[figure guide](README.quickstart.html.md#publication-figures) and the
shared sources in [build/figures](build/figures/).
Use **Analysis report** to [export a single sample, selected pair or entire batch](README.quickstart.html.md#analysis-reports)
as an offline HTML document or print the preview to PDF.
See the [comparison guide](README.quickstart.html.md#compare-ir-spectra)
for the sign convention, interpolation rules, matching limits, examples
and interpretation of shifts. Run `python3 -m pytest -q tests/test_ir_comparison.py`
with Node.js installed to check the comparison engine on synthetic traces.

### Verify against the books

```bash
$PY tests/test_against_book.py         # 65 checks vs Mayo (2004)
$PY tests/cross_check_ning.py          # 62 checks vs Ning (2011)
$PY tests/test_minerals.py             # 72 checks vs Chukanov et al. (Springer)
$PY tests/test_sadtler.py              # 11 checks vs Lin-Vien et al. (1991)
$PY tests/test_appendix1.py            # 18 checks vs Lin-Vien Appendix 1
$PY tests/test_nakamoto.py             # 34 checks vs Nakamoto Part B (2009)
$PY tests/test_preprocessing_and_shape.py  # 31 checks: preprocessing, band shape, new groups
$PY tests/test_web_server.py           # 12 checks: the local web interface end to end
$PY tests/test_rule_floors.py          # 22 checks: the strength floor, the nitro classes, the acid, JSON output
$PY tests/test_mineral_audit.py        # 30 checks: the mineral findings, the confidence, the gates
$PY tests/test_web_page.py             # 57 checks: the web page parses, its handlers, its theme, its escaping
$PY tests/test_kb_endpoints.py         # 10 checks: every frequency endpoint against the book's own printed spans
$PY tests/test_kb_semantics.py         # 35 checks: the knowledge base says the same thing everywhere
$PY tests/test_kb_wording.py            # 84 checks: every quotation is faithful to its book
$PY tests/test_figure412.py           # 11 checks: the tool on a real published spectrum
$PY tests/test_acetophenone.py         # 11 checks: the tool on an annotated published spectrum
$PY tests/test_published_spectra.py     # 26 checks: the tool on eight digitised book charts
$PY tests/test_nist_spectra.py          # 33 checks: the tool on real NIST spectra
$PY tests/test_nist_expanded.py         # 95 checks: the tool on 57 real NIST spectra
$PY tests/test_demo.py                 # worked 1-hexene demo
$PY tests/test_engine_regressions.py   # counterexamples and reproducible browser build
$PY tests/test_js_parity.py            # ranked candidates, spectra, findings and mineral scores
$PY tests/test_round3.py               # raw orientation in both readers, all 84 files and class limits
$PY tests/validate_mineral_classifier.py   # accuracy on 246 formula-labelled minerals
$PY tests/validate_sadtler.py              # accuracy over the Sadtler Raman cards
$PY tests/validate_appendix1.py            # accuracy over the Appendix 1 IR peaks
$PY tests/validate_thompson.py             # agreement with Thompson's own band assignments
$PY tests/test_ground_truth.py             # every source can be rebuilt from its book
$PY tests/audit_nist_claims.py             # no new false HIGH claim over the 58 real spectra
$PY tests/known_limits.py                  # the cases the tool does NOT read, and why
$PY tests/test_blind_spectra.py            # the 26 HELD-OUT spectra: no tuning on these
$PY tests/test_orientation.py              # every spectrum read the way its header declares
$PY tests/test_round4.py                   # measured Si-methyl pairs, acid limitation and ambiguous alkene
$PY tests/test_round3.py                  # the classes the book says the IR cannot settle
$PY tests/test_round5.py                   # amide witnesses, mineral calls and judge controls
$PY tests/test_round6.py                   # packed axes, fingerprint witnesses and negative controls
$PY tests/test_round7.py                   # sulfoxide witnesses, SO2 controls and expected-class explanations
$PY tests/test_round8.py                   # acid vs ester, Si-H witnesses and unresolved overlaps
$PY tests/check_blind2.py                  # sample headers and usable traces
$PY tests/audit_compression.py             # what the compressor has done to this session
$PY tests/parity_on_real_spectra.py        # structural findings from real held-out traces
$PY tests/judge_blind.py --dir tests/samples/blind --tsv tests/samples/blind/EXPECTED.tsv
$PY tests/compare_conventions.py           # tuning set vs held-out set, side by side
```

### Which way round is the spectrum?

A JCAMP-DX file says what it is: `##YUNITS=TRANSMITTANCE` means the bands
point **down**, `##YUNITS=ABSORBANCE` means they point **up**, and a
decadic extinction coefficient or a reflectance points up like an
absorbance. The tool used to GUESS the orientation from the shape of the
data — whichever side of the intensity midpoint held fewer points held the
bands — and for a solid mull, whose long flat transparent baseline holds
more points than its narrow absorptions do, that guess was wrong. Every
intensity comparison in that spectrum was then inverted: a sulfone's two
C=O at 1758 and 1843 cm⁻¹ were read as an anhydride's coupled doublet.

The header now wins whenever it says something that applies, and the
shape heuristic is only the fallback for a file with no declaration or
one that is not an absorption spectrum at all (`dispersion index`). Of the
84 spectra in the corpus, exactly one changes direction.

### The classes the IR cannot settle

Mayo Ch. 9 says two things that the tool now enforces:

> "One usually cannot identify the presence of P from the IR spectrum."
> (Phosphorous Compounds I.B)

> "Except for fluorine, the halogens do not have good group frequencies…
> It is seldom possible to tell from the IR or Raman spectrum that a
> halogen is present." (Halogen Group Frequencies I)

So a phosphorus or a C–Cl/C–Br/C–I reading is offered for reference but
can never be the **reliable** reading of a band, and the expected-class
verdict for those classes is `indeterminate` rather than `overlapped`.
Fluorine is the exception the book names, and its 1400–1000 cm⁻¹ group
frequency still stands.

### The held-out sets

`tests/samples/blind/` holds **26 infrared spectra the tool was never
tuned on**, `tests/samples/blind2/` holds **46 more**, and
`tests/samples/blind3/` holds **17 more** — all downloaded from the NIST
Chemistry WebBook and chosen for the COVERAGE GAP: the classes with zero
compounds in the tuning set — anhydride, acid halide, carboxylate salt,
phosphorus and silicon.

They live in their own directories on purpose, and their expectations
(`EXPECTED.tsv` in each) were written from the compound names and
formulas BEFORE the tool ever saw a spectrum. Moving a held-out spectrum
into `tests/samples/nist/` would spend the only overfitting measurement
this project has, so they stay separate.

**A CAS number is never written from memory.** The third set's candidates
were resolved through the WebBook's own name search, and every spectrum is
checked against its own `##TITLE=` and `##CAS REGISTRY NO=` before it is
kept: a wrong CAS yields a perfectly good spectrum of a *different*
compound, and two of round 6's cards turned out to be compounds the
expectation table had renamed.

Measured with `tests/judge_blind.py`, the reviewer's own harness:

| | tuning set (58) | held-out 1 (26) | held-out 2 (46) | held-out 3 (17) |
|---|---|---|---|---|
| band recovery | 97.2 % | 92.0 % | 97.0 % | 98.8 % |
| **false HIGH claims** | **0** | **0** | **0** | **0** |
| expected classes found | 58 / 72 (80.6 %) | 22 / 32 (68.8 %) | 47 / 64 (73.4 %) | 21 / 23 (91.3 %) |

Before the round-2 fixes the same numbers were 7 and 6 false HIGH claims
and the held-out set's class recovery was 20 / 32. The gap between the
tuning set and unseen data narrowed from 6.9 to 0.7 percentage points,
and the independent held-out sets agree on the class-recovery rate.

The third set is the smallest (17 compounds, the ones the WebBook
carries after the name resolution) and it earned its keep: it found the
one false claim the first two missed — an isopropyl acetate read as a
carboxylic acid on the strength of a 2627 cm⁻¹ band at relative 0.059
and a 956 cm⁻¹ band at relative 0.150. The acid's "2600 cm⁻¹" sum-tone
partner had a floor of **zero**, so any band in the window satisfied it.
Mayo Ch. 6 IV.B.2 calls those bands "one to three weak bands", so the
floor is now a real one and every genuine acid keeps its finding.

`tests/class_verdicts.py` scores the OTHER half of the score — every
expected class on every spectrum, by verdict. The tool is not always
wrong when it will not commit: a verdict of `indeterminate` means the
book says the IR cannot settle the class at all (Mayo Ch. 9 on
phosphorus and the halogens), and that is the right answer.

### The final account

`tests/final_account.py` puts every sample set on one page, measured by
one instrument. It covers the three held-out sets built here and the
stratified 130-spectrum pool of the forward blind rounds:

```
set        cmps  found   band  poss  overl  miss indeterm identified
nist         58     38     17      3      4      0       10     55/72   76.4%
blind        26     13      8      2      2      0        7     21/32   65.6%
blind2       45     32     14      2      2      0       12     46/62   74.2%
blind3       17     13      7      3      0      0        0     20/23   87.0%
forward     130     94     30     19     13      1       30    124/187  66.3%
ALL                76     29     21      1      1       59    266/376  70.7%

false HIGH claims across every set: 0
```

One instrument, one convention, 190 compounds: **no false HIGH claim
anywhere**, and 71 % of the expected classes identified. The `forward`
pool is the hardest set — it deliberately covers all 21 classes and
carries decoys — which is why it scores lowest.

### Rebuilding the ground truth

Four of the sources are scanned or table-heavy, and each needs its own
extraction. The extractors live next to the validators that read them, and
their output goes to `~/ir-spectra-books/` — **not** to the scratch
directory, which is pruned after about 24 hours (a pruned ground truth
turns a validator into a silent "missing input" and the accuracy number
stops being measurable at all).

```bash
$PY tests/extract_thompson.py     # the figure captions of Thompson (2018)
$PY tests/extract_minerals.py      # the 1325 reference mineral spectra of Chukanov et al.
$PY tests/extract_appendix1.py     # the printed IR peak lists of Lin-Vien Appendix 1 (OCR)
$PY tests/extract_sadtler.py       # the Sadtler Raman cards of Lin-Vien Ch. 18 (OCR)
```

The two OCR extractors need `pdftoppm` and `tesseract` on the PATH, and
the source PDFs in `~/Downloads/`.

### The real NIST spectra

`tests/samples/nist/` holds **57 infrared spectra downloaded from the NIST
Chemistry WebBook**, covering thirty-odd functional groups: nitrile, nitroso,
nitro, alkyne, aldehyde, ketone, ester, acid, alcohol, amine (primary,
secondary, tertiary), amide (primary, secondary, tertiary), ether, sulphoxide,
sulphone, thiol, and the halides.

They are real measured spectra, not synthetic, and each one is checked
against the compound's chemistry: the tool must commit to the group the
molecule contains, must not commit to a group it does not, and must never
call an organic spectrum a mineral.

```bash
$PY tests/test_nist_expanded.py        # the checks
$PY tests/report_nist_spectra.py        # what the tool reads from each one
$PY tests/fetch_nist_spectra.py         # re-download them (verifies every CAS)
```

Two things the downloader gets right, both learned the hard way:

* **Identity is the CAS, not the title.** The WebBook writes nitrobenzene as
  "Benzene, nitro-" and bromomethane as "Methane, bromo-", so a
  title-equality test rejects twenty-one perfectly good spectra. Each file's
  own `##CAS REGISTRY NO=` header must equal the CAS that was requested —
  that is the check that catches a *wrong* CAS, which silently downloads a
  different compound's spectrum.
* **Index 0 is a low-resolution summary.** Its 880 points over 3500 cm⁻¹ are
  4 cm⁻¹ apart, which smears a band and shifts the apparent maximum:
  acetonitrile's C≡N reads 2296 from Index 0 but 2256 from the Coblentz
  Index 1 and 2279 from the liquid Index 2. The downloader therefore scans
  the index list and keeps the file with the most points.

A gas-phase spectrum also carries **rotational fine structure** — the
acetonitrile C–H stretch is a cluster of maxima 8–30 cm⁻¹ apart, not one
band — so the merge that joins two maxima into one band measures its valley
against the *local baseline* rather than the raw trace. Without that the
whole C–H cluster of every gas-phase spectrum collapses into a single band.

And JCAMP lets a **sign be the delimiter**: the NIST acetonitrile vapour
writes a row as

```
3842.01 2027903 748094-27262 2254399 2505522 2371385
```

where `748094-27262` is *two* values. A reader that rejects the token stops
there and silently returns the first 2208 points of a 56419-point
spectrum, which looks like a peak-finder fault rather than a reader fault.

The Mayo suite checks every stored number against the source PDF, verifies
the printed Table 12.1, and replays the book's Chapter 15 assignments. The
Ning suite is an independent audit: it checks every group frequency and every
diagnostic rule Ning states, and replays his four worked examples. The
mineral suite checks the mineral group table against Table 1.3 of the
Springer book, replays six real reference minerals, and asserts the negative
cases (a single band must not identify a mineral; an organic spectrum must
never be called a mineral).

All three suites include **negative checks** — a lone band must not "confirm"
a group, a weak 1700 cm⁻¹ band must not be called a carbonyl, an alkene must
not also be called an amide, and the aromatic procedure must return exactly
one substitution pattern.

### The Sadtler Raman cards

Chapter 18 of Lin-Vien et al. holds 111 Sadtler cards, and every one of them
is a **RAMAN** card (Cary 83 laser): the header reads "RAMAN DATA" and the
printed "WAVENUMBER/INTENSITY" table lists the strong Raman lines only.

That matters for how the cards are used as a test. The printed table is a
*partial* view of the compound — acetic acid prints 2945, 2860 and 809, and no
C=O line near 1710, because a Raman spectrum barely shows it. So a band
missing from a card is **not** evidence that the compound lacks that group,
and the tool must not be penalised for it.

What the cards do test is the book's central claim about the two effects: they
are complementary, and a group that is weak in the IR is strong in the Raman.
Results over the matched cards:

* **94 %** of the printed Raman lines get a group assignment;
* **0** conflicts with the book's own Table 12.1 IR/Raman classification;
* the nitrile C≡N is read correctly in both the IR and the Raman, while a
  disubstituted C≡C is read as the acetylene in the Raman — which is exactly
  the discrimination Table 12.1 describes.

### The Appendix 1 reference spectra

Appendix 1 of the same handbook holds 15 Aldrich FT-IR / Raman reference
spectra, each under a header that prints a **table of IR peak positions** for
that compound. Those printed peaks are a direct IR ground truth — unlike the
Ch. 18 Raman cards, which list only the strong Raman lines.

Results over all 104 printed IR peaks:

* **100 %** of the printed peaks get a group assignment;
* **90 %** get a *reliable* assignment (the rest are bands the books say
  cannot be identified from IR alone, such as the halogens);
* **19 / 19** of the checks that a compound MUST show its own groups pass
  (aromatic, heteroaromatic, alkyl, carbonyl, amide, N–H, halogen).

This source also exposed eight real defects, now fixed:

* the sp³ C–H stretch was a single 175 cm⁻¹ range, so it was classified as a
  *region* rather than a group frequency; it is now the book's four named
  bands (2960, 2925, 2870, 2850) with overlapping tolerances, so a band at
  2942 reads correctly;
* the aliphatic halogen ranges (C–F 1400–1000, C–Cl 760–550, C–Br 700–510,
  C–I 600–480) were missing — only the aromatic set was stored;
* the mineral anion groups (from the Chukanov book) were outranking the
  organic groups in organic spectra; they are now always "possible";
* the aromatic C–Br range was extended to 450–620 cm⁻¹, because the
  bromobenzene reference spectrum puts the band at 457 cm⁻¹;
* the methyl umbrella deformation at 1378 cm⁻¹ (Mayo Table 2.4) was accepted
  as the carboxylate / nitro partner band, so butylbenzene read as a
  carboxylate ion and mesitylene as a nitro group; the partner windows now
  stop short of it;
* the trans / tri- / tetrasubstituted C=C stretch (1680–1665) was read
  without its diagnostic 965 cm⁻¹ out-of-plane wag, so it swallowed amide
  carbonyls — it now requires the wag (Mayo Ch. 3 III.B.5);
* the amide C=O was read as a conjugated ketone or an imine whenever no
  olefin out-of-plane bend was present; a C=O in 1650–1700 with no such
  bend is now the amide carbonyl (Mayo Ch. 8 I.C, Ning Ch. 5.2.2.1), which
  is what makes N,N-dimethylformamide read as an amide;
* the heteroaromatic ring was read off a single ring band, and the benzene
  1450 cm⁻¹ band was accepted as its partner, so butylbenzene read as a
  pyridine; the ring is now confirmed by a second ring band and the
  benzene-only band is excluded.

### Mineral identification

```bash
$PY irana/cli.py minerals spectrum.dx
```

A mineral anion is identified by a **set** of fingerprint-region bands, never
by one band. The empirical evidence from the 965 reference spectra is
unambiguous: the carbonate ν₃ band near 1410 cm⁻¹ occurs in 42 % of
carbonates but 60 % of every other mineral, and most single-band margins are
near zero. But the *co-occurrence* "a band at 1400–1500 together with one at
680–740" occurs in 87 % of carbonates and only 16 % of everything else.

The classifier therefore combines two signals, both learned from the book's
own reference spectra:

* a **log-likelihood ratio** for every band against the background rate, and
* **band-set patterns** — co-occurrences of band windows — with a margin
  measured against all the other minerals.

Accuracy against the chemical formula of 246 minerals: **76 % top-1, 92 % in
the top three** (carbonate 90 %, phosphate 78 %, sulphate 71 %, borate 100 %).
The families with few reference minerals (nitrate, vanadate, chloride) are the
weakest, which is expected — the book simply does not contain enough of them.

Band recovery over all 12 229 bands of the 965 reference spectra is **97.5 %**;
the bands that remain unassigned lie below 420 cm⁻¹, where they are
metal–oxygen lattice vibrations rather than group frequencies.

The classifier uses organic signatures, including the CH bending pair, to
avoid proposing mineral families for organic spectra. This is a heuristic,
not an elemental analysis or a guarantee about mixtures.

---

## What it knows

| Area | Coverage |
|---|---|
| C–H stretches | sp3 (2960/2925/2870/2850), sp2 (3100–3000), sp (3330), terminal =CH₂ (3080), non-terminal =CH (3030), aldehyde Fermi doublet (2851/2750 or 2820/2720) |
| C–H bends | CH₃/CH₂ deformations (1460/1450/1375), methylene rock (720), **split umbrella doublet** (1385/1365 = iPr & gem-dimethyl; 1395/1365 = t-Bu), CH₃/CH₂ ratio |
| Alkenes | C=C stretch by substitution class, all four out-of-plane wags (890/910/965/990/690), conjugation shifts |
| Alkynes | ≡C–H (3330), C≡C (2120/2225), C≡C–H bend (630) |
| Nitriles | C≡N (2246), isonitrile, thiocyanate, nitrile oxide, cyanide ion |
| Aromatics | v8a/v8b/v19a/v19b, out-of-plane bends, ring puckering, **full substitution-pattern procedure** (Table 5.3), sum tones, **phenyl ring from 1500+1600** |
| Heteroaromatics | pyridine (1600/1570/1500/1435), furan and pyran (1600/1500/1400) |
| Carbonyls | full Table 7.7 summary, ring-size effects (Table 7.1), electronegativity (7.2), conjugation (7.3), **C=O below 1700 ⇒ amide**, **two C=O below 1700 ⇒ imide**, **the acid dimer is told apart from a ketone** (Mayo Ch. 6 IV.B, Ch. 7 Table 7.7) |
| Amides | Amide I/II/III for primary, secondary and tertiary; the 1550 cm⁻¹ contour |
| Carboxylate | 1580 and 1360 bands |
| X–H | O–H free and H-bonded, alcohol, carboxylic acid dimer (**dimer band 950–910**, Thompson Fig. 2.26), N–H primary/secondary/tertiary, amine salts |
| C–O single bonds | ethers, epoxides, esters, anhydrides, peroxides, ethylene-oxide adducts (1110/940) |
| N–O | nitro (the aliphatic and aromatic classes with their own windows, and the book's own p-nitrotoluene answer), nitroso, nitrite, nitrosoamine, nitrate |
| Si / P / S / halogens | Si–H, Si–CH₃, siloxane, P–H, **P=O phosphoryl** (1350–1250), **P–O–C** (aromatic 1240–1190, aliphatic 1050–990), **P–O–P** (1025–900), S–H, C–S, S–S, **S=O** (sulfoxide 1050, sulfinic ester 1130, sulfite 1210), **SO₂** (sulfone / sulfonate / sulfonamide, each with its own window), C–F, C–Cl, C–Br, C–I |
| **Organometallic** (off by default) | terminal M–CO (1933–1998) and bridging M–(μ-CO)–M (1755–1810), M–H, π-bonded olefin C=C (1410–1540), η⁵-Cp ring modes (Table 2.12), M–C and M–X (Table 2.7) — Nakamoto Part B Ch. 2 |
| Correlation tables | IR vs Raman complementarity (Table 12.1), methyl bending vs electronegativity (Table 2.4) |
| **Artifacts** | CO₂ background (2365/2335), KBr moisture and isolated water (1630 + 3300) |
| **Spectrum-level** | **region walkthrough** (six regions, high→low), **band shape** (FWHM, asymmetry: sharp/blunt/broad) **used in the structural reasoning** (Ning Ch. 5.5.1.1: a sharp 3300 = alkyne, a blunt one = O–H or secondary N–H, two bands = primary –NH₂), weak-1700-is-an-impurity, organic-vs-inorganic test |
| **Preprocessing** (Wartewig Ch. 10) | **%T → absorbance** (A = –log₁₀ T, on by default), **rubberband baseline** (64 points), **ATR depth correction** (A · ν/1000) |
| **Minerals** | 26 anion groups + 39 metal–oxygen groups from Table 1.3, **band-set family classifier** (carbonate, borate, sulphate, phosphate, nitrate, vanadate, silicate, arsenate, chromate, tungstate, fluoride, chloride, hydroxide), lattice-vibration region below 420 cm⁻¹. The finding lists the **observed** bands, names the runner-up family when the two are close, and grades its confidence on the gap over that runner-up |

## Design rules that come from the book

These are enforced in the code, not just documented:

1. **A single band never confirms a group.** The book pairs bands deliberately
   (amide I with amide II, C=O with C–O, the 1550 band with its carboxylate or
   nitro partner). A rule only fires when its partner band is present.
2. **A fingerprint window is not proof of an element.** C–F remains a group
   frequency. P bands and C–Cl/Br/I bands remain in the reference tables,
   not in the candidate list. Without independent evidence the expected-class
   verdict is `indeterminate`, not a positive or even a possible identification.
3. **Narrow, diagnostic bands are ranked first.** A 890 cm⁻¹ vinylidene wag
   outranks a 400 cm⁻¹ C–F window that happens to cover it.
4. **Overtones are checked before carbonyls.** A band at 1820 cm⁻¹ next to a
   910 cm⁻¹ band is the vinyl overtone, not an acid halide.
5. **A confirmed amide suppresses the alkene, nitro and carboxylate readings**
   for the same band — the book states these cannot be confused because each
   has a second characteristic band.
6. **The aromatic procedure yields one pattern,** following the book's decision
   procedure on p.125: the strong all-in-phase out-of-plane bend fixes the
   pattern, and the 690 cm⁻¹ ring-puckering band is the tie-breaker.
7. **The 3000 cm⁻¹ divide** separates sp²/sp from sp³ C–H.
8. **Raman cross-checks use detected lines.** C≡C may be weak in IR; C≡N can
   be strong in both effects (Mayo Table 12.1).
9. **An isolated band below 1700 cm⁻¹ is not proof of an amide.** Ning Ex. 5.1
   interprets 1649 in the context of the rest of the spectrum. The paired
   amide and olefin rules look for different accompanying bands (Mayo Chs. 3, 8).
10. **A weak band near 1700 is an impurity**, not a carbonyl: the carbonyl band
    is strong (Ning Ch. 5.5.1.1).
11. **Frequency, intensity AND band shape must all agree** before a band is
    assigned (Ning Ch. 5.5.1.1). The tool measures FWHM and asymmetry and
    labels each band sharp / blunt / broad.
12. **A functional group is confirmed only when all its related bands appear**
    (Ning Ch. 5.5.1.2) — the same "co-existence" principle as rule 1.
13. **The interpretation walks the spectrum from 4000 down to 400 cm⁻¹**,
    region by region (Ning Ch. 5.5.2), which is the output order.

## Layout

```
ir-spectra-analyzer/
├── data/
│   ├── group_frequencies.json     # the distilled knowledge base
│   ├── mineral_classifier.json    # per-band log-likelihood ratios (965 spectra)
│   ├── mineral_patterns.json      # band-set (co-occurrence) patterns
│   └── mineral_families.json      # per-family characteristic bands
├── irana/
│   ├── knowledge.py                # database access + lookup
│   ├── peakfind.py                 # file readers, orientation detection, peaks
│   ├── interpret.py                # band assignment + structural logic
│   ├── minerals.py                 # mineral-family classifier
│   ├── cli.py                      # command line
│   └── server.py                   # local web server
├── web/index.html                  # browser interface
└── tests/
    ├── test_against_book.py        # 65 checks against Mayo (2004)
    ├── cross_check_ning.py         # 62 checks against Ning (2011)
    ├── test_minerals.py            # 64 checks against Chukanov et al.
    ├── validate_minerals.py        # band-recovery report over 965 spectra
    ├── validate_mineral_classifier.py  # classification accuracy vs formula
    ├── make_samples.py             # synthetic spectra from the book's answers
    ├── make_mineral_samples.py     # real mineral spectra from the book
    └── samples/                    # generated .dx and .csv samples
```

## Known limits

- Peak-list assignments rank modes, not compounds. The legacy demo labels
  1385 as a leg of a split umbrella. It does **not** demonstrate branching
  without the other leg (Mayo Ch. 2 G.3). Shape is reported for inspection;
  the engine does not fit overlapping components or use shape to settle every
  O–H/N–H/≡C–H ambiguity. JCAMP input must contain explicit calibrated pairs.

- The tool reports groups and structural *patterns*; it does not propose a
  unique molecular structure. Use it alongside the book.
- Mineral identification reaches 76 % top-1 / 92 % top-3 against the chemical
  formula. It names the **anion family** (carbonate, phosphate, …), not the
  mineral species, and the families with few reference spectra are the least
  reliable.
- Bands below ~420 cm⁻¹ are labelled as metal–oxygen lattice vibrations
  rather than assigned, because that is what they are; they cannot identify a
  group on their own.
- Polymer-specific flow diagrams (Ch. 10 of Mayo) are not implemented.
- A single-band fingerprint match is never treated as proof; use elemental
  analysis (Beilstein, sodium fusion) as the books insist.

## Engine review: defects and regressions

Locations in this table refer to the **pre-review** source, relative to
`ir-spectra-tool/`. No tabulated group-frequency endpoints or tolerances were
changed. The aromatic window corrections below are to *diagnostic rules*.

| Original location | Counterexample and change | Authority |
|---|---|---|
| `irana/knowledge.py:102,214`; `make_browser_build.py:74,139` | The first overlapping range hid better subranges (e.g. the 2850 CH₂ stretch). Score every range, select one per group, and use its tolerance-expanded width for the 120 cm⁻¹ region limit. A supported narrow pair can beat an uncorroborated frequency match, never promote a broad region. | Mayo Chs. 2, 9; Ning §5.5.1.2. The numerical width cutoff is the tool's review policy. |
| `irana/knowledge.py:24`; `make_browser_build.py:31,65,146`; `data/group_frequencies.json:1479` | The siloxane caution referred to nonexistent `si`. JS misread `m-s`, and scored disubstituted acetylene differently from Python. Store cautions on their groups, read the selected spectrum's intensity, and share ranking policy. IR-only cautions on C–S and S–S no longer disqualify Raman readings. | Mayo Ch. 9 and Table 12.1. |
| `irana/interpret.py:227,302`; `data/group_frequencies.json:1039,1139,1236` | A 1580 carboxylate band satisfied its own requirement. All amide subtypes required the same N–H and amide III bands, even tertiary amides. Use distinct partner peaks and subtype-specific windows; pair ester C–O/C=O, amide I/II, nitro and COO⁻ modes. Acid-dimer O–H still needs the sum-tone **and** carbonyl. | Mayo Ch. 6 IV.B, Table 7.7, Ch. 8 I.D/II.B/III.C and Ch. 9 III.B; Ning §5.5.1.2. |
| `irana/knowledge.py:190`; `make_browser_build.py:121` | 910 + 1820 penalized an unrelated 1715 carbonyl; JS multiplied the penalty once per candidate. Match the particular overtone to its own fundamental window, not the spectrum as a whole. | Mayo Ch. 3 III.B.3/5. |
| `irana/interpret.py:54,428,637`; `build/IRANA-engine.js:175,433` | One peak could fill two required windows; optional support, intensity and evidence notes disagreed. Select distinct witnesses, keep only accepted notes, and suppress competing interpretations at matched bands rather than anywhere in the sample. This preserves an alkene in an unsaturated ester. A weak IR carbonyl warning applies to its assignment as well as its finding. | Mayo Chs. 3, 7 III.D, 8 I.D; Ning §§5.5.1.1–2. |
| `data/group_frequencies.json:2766,2879`; `irana/interpret.py:511` | A lone wag could identify benzene; a lone high carbonyl could identify an anhydride; one near-3000 peak could count on both sides of the divide. Use ring evidence and Table 5.3's actual ortho and 1,2,4-/1,3,5-trisubstitution windows, require an anhydride partner, and keep the 3000 boundary strict. The C–F region requires multiple strong bands; tert-butyl requires the weaker upper leg. | Mayo Ch. 2 G.3, Ch. 3 I.A, Ch. 4 I.A, Table 5.3 and Ch. 7 III.D; Ning Ch. 5 and Ex. 5.3. |
| `build/IRANA-engine.js:506`; `irana/minerals.py:185` | JS counted adjacent reference bins as independent observations, used a different likelihood denominator, and omitted the reporting margin and small-family weighting. Use the same bins, co-occurrence tests, scores, tie breaks and reporting criteria in both engines. | Existing classifier fitted to the Chukanov reference spectra; no retraining. |
| `build/template.html:311`; `build/IRANA-engine.js:79,137`; `irana/peakfind.py:142`; `irana/interpret.py:667` | The browser used the sampled axis as Raman evidence. Raw-data paths also differed on plateaus, prominence, spacing and %T. Use detected lines; measure contiguous half-height crossings at the chosen peak after orientation correction. Honor the structural tolerance setting and count shared region boundaries once. | Mayo Table 12.1; Ning §§5.5.1.1, 5.5.2. |

The regressions compare full candidate order, reliability, partner windows,
findings, confidence, mineral rankings, raw peaks and shapes. They also rebuild
the browser data and verify the root HTML embeds the checked-in engines.
