# Forward Blind-Test Setup Notes (Round 2 & Round 3)

## Protocol & Exclusion Discipline

- **Answers written before download**: All expected classes (`classes`) and specific rule-level selection reasons (`why`) were added to `tests/select_forward_set.py` before any spectrum was fetched from NIST WebBook.
- **Dual exclusion (slug + normalized CAS)**: `tests/select_forward_set.py` normalizes CAS registry numbers to digits (matching both `71-36-3` and `C71363` across `.dx` headers, `MANIFEST.tsv`, and `RESULTS.tsv` in `tests/samples/`). All 14 spectra already present in `tests/samples/forward/` and all historical samples in `nist/`, `blind/`, `blind2/`, `blind3/`, `blind4/`, `newblind/`, and root `tests/samples/` are excluded.
- **No contamination**: `tests/run_forward_test.py` and `irana.interpret` were **not** run on any new spectrum. `irana/`, `data/`, `build/`, and `tests/samples/forward/round1/` were left untouched; `tests/make_forward_round.py` remains untouched and functional.
- **Data verification**: Every `.dx` file in `tests/samples/forward/` (50 total: 14 pre-existing + 36 newly fetched) was verified against its JCAMP `##CAS REGISTRY NO`, `##STATE` / `##PATH LENGTH`, `##NPOINTS`, and `irana.peakfind.load_spectrum`.

---

## Round 2 (6 spectra): Validating Round 2 Fixes (D1, D2, D3)

Round 2 directly tests the three defects targeted by the Round 2 code changes:
- **D1**: Over-claims from weak bands grazing tolerance edges in `alkene_substitution` (e.g., trisubstituted `820 ± 20`)
- **D2**: False `alcohol` confirmation when a strong carbonyl is present
- **D3**: Terminal alkyne `≡C–H` (~3330 cm⁻¹) being claimed exclusively by `oh_stretch` / amine rules

| slug | Compound | CAS | Phase (`##STATE`) | Points | Expected | What it probes |
|---|---|---|---|---:|---|---|
| `fb_1_methylcyclohexene` | 1-Methylcyclohexene | 591-49-1 | `gas` | 880 | `alkene` | Real trisubstituted alkene (`R2C=CHR`); verifies the `820 ± 20` wag rule still confirms `alkene` after `min_relative` gating (D1 positive control) |
| `fb_methyl_isobutyrate` | Methyl isobutyrate | 547-63-7 | `gas` | 880 | `ester` | Branched gas-phase ester without `C=C` or `O-H`; negative control for D1 (weak fingerprint bands must not confirm `alkene`) and D2 (strong `C=O` + `C-O` must not confirm `alcohol`) |
| `fb_1_pentyne` | 1-Pentyne | 627-19-0 | `gas` | 825 | `alkyne` | Gas-phase terminal alkyne; tests D3 co-existence so `≡C–H` (~3330 cm⁻¹) stays in `alkyne` evidence without triggering false `alcohol` or `amine` confirmation |
| `fb_1_octyne` | 1-Octyne | 629-05-0 | `SOLUTION (10% CCl4 / CS2)` | 2905 | `alkyne` | Condensed-phase terminal alkyne; tests D3 where `≡C–H` lacks gas P/R splitting and `oh_stretch` competition behaves differently |
| `fb_cyclohexylamine` | Cyclohexylamine | 108-91-8 | `LIQUID (NEAT)` | 3374 | `amine` | Real primary alicyclic amine (`-NH2` doublet + `~1600` scissor); verifies D3 preserves genuine primary amine confirmation |
| `fb_cyclopentanol` | Cyclopentanol | 96-41-3 | `SOLUTION (10% CCl4 / CS2)` | 3348 | `alcohol` | Real secondary cyclic alcohol without carbonyl; verifies D2 carbonyl mutual exclusion preserves genuine alcohol confirmation |

---

## Round 3 (6 spectra): D4 Nitrile Survey & Untested / Weak Classes

Round 3 exercises classes that have either not been tested yet in forward rounds or scored weakly, plus a liquid aliphatic nitrile for the D4 `C≡N` threshold survey:

| slug | Compound | CAS | Phase (`##STATE`) | Points | Expected | What it probes |
|---|---|---|---|---:|---|---|
| `fb_hexanenitrile` | Hexanenitrile | 628-73-9 | `LIQUID` | 2260 | `nitrile` | Liquid unconjugated aliphatic nitrile; probes D4 `C≡N` relative intensity in condensed phase alongside Round 1 gas-phase acrylonitrile |
| `fb_diphenyl_sulfoxide` | Diphenyl sulfoxide | 945-51-7 | `SOLUTION (10% IN CCl4 / CS2)` | 3890 | `sulfur,aromatic` | Aromatic sulfoxide (`S=O ~1045` without `SO2` pair); tests `sulfoxide_pattern` + aromatic ring |
| `fb_1_nitropropane` | 1-Nitropropane | 108-03-2 | `gas` | 825 | `nitro` | Non-aromatic primary nitroalkane; exercises aliphatic `NO2` antisymmetric (~1550) and symmetric (~1380) pair without aromatic overlap |
| `fb_phthalic_anhydride` | Phthalic anhydride | 85-44-9 | `SOLID (SPLIT MULL, FLUOROLUBE / NUJOL)` | 3605 | `anhydride,aromatic` | Cyclic aromatic anhydride in solid mull; exercises `anhydride` coupled `C=O` doublet + ortho aromatic ring without triggering D2 `alcohol` |
| `fb_octanoyl_chloride` | Octanoyl chloride | 111-64-8 | `gas` | 880 | `acid_halide` | Aliphatic acyl chloride; exercises `acid_halide` (`C=O > 1800 cm^-1`) and serves as D1/D2 negative control (no false `ester`, `alkene`, or `alcohol`) |
| `fb_1133_tetramethyldisiloxane` | 1,1,3,3-Tetramethyldisiloxane | 3277-26-7 | `SOLUTION (10% IN CCl4 / 2% CS2)` | 3837 | `silicon` | Hydride-terminated siloxane; exercises `silicon` (`Si-H`, `Si-O-Si`, and `Si-CH3` rules) in one spectrum |

---

## Reserve Pool (24 additional verified new spectra in `tests/samples/forward/`)

In addition to the 12 spectra selected for Round 2 and Round 3, 24 more brand-new NIST spectra were fetched and verified into `tests/samples/forward/` for subsequent rounds (Round 4+) and broader surveys:

- **Additional alkene substitution patterns**: `fb_1_octene` (vinyl terminal, neat liquid), `fb_2_methyl_1_pentene` (vinylidene, CCl4/CS2 solution), `fb_trans_3_hexene` (trans-disubstituted, CCl4/CS2 solution), `fb_cis_cyclooctene` (cis-disubstituted, gas)
- **Additional carbonyls without C=C / O-H**: `fb_cyclopentanone` (strained 5-ring ketone, solution), `fb_2_hexanone` (aliphatic ketone, solution), `fb_butanal` (aliphatic aldehyde, gas)
- **Additional alkynes**: `fb_1_heptyne` (terminal alkyne, gas), `fb_3_hexyne` (symmetric internal alkyne, gas), `fb_propargyl_alcohol` (bifunctional terminal alkyne + primary alcohol, liquid film)
- **Additional alcohols**: `fb_1_pentanol` (primary, gas), `fb_2_methyl_2_butanol` (tertiary, vapor), `fb_p_cresol` (para phenol, solution)
- **Additional amines (primary/secondary/tertiary)**: `fb_butylamine` (primary, gas), `fb_dibutylamine` (secondary, gas), `fb_morpholine` (cyclic secondary + ether, gas), `fb_nn_dimethylaniline` (tertiary aromatic, gas)
- **Additional nitriles (D4 survey)**: `fb_isobutyronitrile` (branched aliphatic, gas), `fb_p_tolunitrile` (conjugated aromatic, solution), `fb_methacrylonitrile` (conjugated vinylidene + nitrile, solution)
- **Additional nitro / sulfone / siloxane**: `fb_m_nitrotoluene` (aromatic nitro, gas), `fb_4_nitroanisole` (aromatic nitro + aryl ether, gas), `fb_diphenyl_sulfone` (aromatic sulfone, solid split mull), `fb_octamethylcyclotetrasiloxane` (cyclic siloxane without Si-H, solution)

---

## Fetch Results & Abandoned Compounds

> **Note on NIST rate limiting vs missing spectra**: NIST WebBook rate limiting can cause HTTP requests to fail empty, which `fetch_nist_spectra.best_spectrum()` previously misreported as `"no IR spectrum"`. `tests/fetch_forward_set.py` distinguishes failed requests (`index requests failed: N`) from genuinely absent spectra, and all rejected new candidates below were verified directly with `curl -sS --max-time 40 "https://webbook.nist.gov/cgi/cbook.cgi?JCAMP=<CAS>&Index=0&Type=IR" | head -3`.

### Newly added candidates summary (41 new compounds attempted across batches)
- **36 fetched & verified (`OK` + `peakfind.load_spectrum` passed)**: 12 assigned to Round 2 / Round 3 + 24 in reserve.
- **6 abandoned / replaced**:
  1. `fb_dipropylamine` (Dipropylamine, CAS `142-84-7`): **abandoned** — NIST WebBook returned `##TITLE=Spectrum not found.` (no IR spectrum); replaced by `fb_dibutylamine` (`111-92-2`) and `fb_morpholine` (`110-91-8`), both fetched `OK`.
  2. `fb_sulfolane` (Sulfolane, CAS `126-33-0`): **abandoned** — NIST WebBook returned `##TITLE=Spectrum not found.` (no IR spectrum); replaced by `fb_diphenyl_sulfone` (`127-63-9`), fetched `OK`.
  3. `fb_succinic_anhydride` (Succinic anhydride, CAS `108-30-5`): **abandoned** — NIST WebBook returned `##TITLE=Spectrum not found.` (no IR spectrum); `fb_phthalic_anhydride` (`85-44-9`) covers `anhydride` (`OK`).
  4. `fb_propionyl_chloride` (Propionyl chloride, CAS `79-03-8`): **abandoned** — NIST WebBook returned `##TITLE=Spectrum not found.` (no IR spectrum); first replacement `fb_butyryl_chloride` (`141-75-3`) also returned `##TITLE=Spectrum not found.` and was abandoned in favor of `fb_octanoyl_chloride` (`111-64-8`), fetched `OK`.
  5. `fb_butyronitrile` (Butyronitrile, CAS `109-74-0`): **abandoned** — NIST Index 0 downloaded with `##NPOINTS=0` and `##DATA PROCESSING=(NO SPECTRUM, ONLY SCANNED IMAGE IS AVAILABLE)` (`cob2557`), failing `peakfind.load_spectrum`; deleted `fb_butyronitrile.dx` and replaced by `fb_hexanenitrile` (`628-73-9`), fetched `OK`.
  6. `fb_p_toluoyl_chloride` (p-Toluoyl chloride, CAS `874-60-2`): **abandoned** — `fetch.resolve("p-Toluoyl chloride")` returned no CAS (NIST WebBook indexes it as `p-Toluyl chloride` without the second `o`); omitted since `fb_octanoyl_chloride` already provides a clean `acid_halide`.

### Pre-existing candidate pool notes (from original 25 in `select_forward_set.py`)
- **14 pre-existing `.dx` files** in `tests/samples/forward/`: excluded from Round 2/3 by `slug_used()`.
- **2 excluded by CAS** (`used_cas`): `fb_benzyl_amine` (`100-46-9`, used in `blind2`) and `fb_trimethyl_phosphate_gas` (`512-56-1`, used in `blind`/`blind2`).
- **9 un-downloaded original entries** (`fb_cinnamonitrile`, `fb_valeronitrile`, `fb_diethylamine`, `fb_isobutyric_acid`, `fb_diisopropyl_ether`, `fb_cyclohexyl_bromide`, `fb_diethyl_oxalate`, `fb_ethyl_lactate`, `fb_tert_butanol`): all returned `no IR spectrum` (`0` failed requests) in `fetch_forward_set.py` (in part due to NIST title/alias mismatches such as `Diisopropyl ether` having alias `propane, 2-ethoxy-` instead of `propane, 2,2'-oxybis-`). Left untouched in the original block of `CANDIDATES`; not used in Round 2 or Round 3.
