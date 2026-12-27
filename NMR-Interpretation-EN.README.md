# NMR Interpretation Workbench (v2.1)

**Tsinghua University, Solar Energy Conversion and Storage Lab**

Self-contained, offline single-file HTML workbench for 1D/2D NMR interpretation, structure-based ¹H/¹³C/DEPT-135 prediction, multi-spectrum mechanistic comparison, and **Nature / Science publication-ready figure export**. Zero external dependencies or CDN calls.

- English standalone file: [NMR-Interpretation-EN.html](NMR-Interpretation-EN.html)
- Chinese standalone file: [NMR-Interpretation.html](NMR-Interpretation.html) · [中文说明](NMR-Interpretation.README.md)
- Source & automated verification suite: [nmr-interpretation-tool/](nmr-interpretation-tool/) (`node nmr-interpretation-tool/tests/verify_nmr_suite.mjs` reproduces all 63 regression & benchmark checks)

---

## Core Research Capabilities

1. **1D NMR Spectrum Interpretation (JCAMP-DX 4.24–6.0 / Bruker TopSpin NTUPLES `.dx` / `.jdx` / CSV)**
   - Strict AFFN scientific-notation and ASDF (SQZ/DIF/DUP) tokenizer with cross-line DIF checkpoint validation, multi-block isolation, explicit time-domain FID rejection, and DUP resource caps.
   - Asymmetric baseline flattening, strongest-peak TMS/solvent auto-referencing (preventing silicone-grease `0.07 ppm` or sideband mis-referencing), and nucleus isolation (`13C{1H}` decoupled spectra never emit spurious proton counts or fake `J` splittings).
   - Non-overlapping valley-clipped integration, full-resolution cumulative integral curves, shift-anchored per-peak integral calibration, unique-peak Fulmer (2010) laboratory impurity screening, validated qNMR molar ratio & internal-standard purity, and ACS / RSC / Wiley publication string formatting.
2. **2D Structure Sketcher, ¹H / ¹³C / DEPT-135 Predictor & Experimental Verification**
   - Strict SMILES parser (rejecting unclosed rings/branches, preserving ring-start bond orders, bracket formal charges & explicit H, valence-aware heterocycle Kekulization, and alkene E/Z stereo).
   - Fixed-point Morgan symmetry partitioning, order-independent symmetric coupling matrix, and empirical shift prediction.
   - **Integral-capacity-constrained** experimental-vs-predicted verification reporting uncapped weighted `MAE (ppm)`, predicted proton coverage, and experimental integral explanation rate.
3. **Multi-Spectrum Comparison & Mechanistic Hypotheses (Stacked / Overlay / Difference)**
   - Ordered batch upload, global closest-first peak matching, 3,200-point difference traces (`Target − Ref`), and hypothesis-oriented peak-change analysis (dynamic exchange, D₂O exchange, pH protonation, referencing drift, reaction conversion, emergent impurity signals).
4. **Nature / Science Publication Figure Studio (aligned with `JV-Interpretation` & `xps-figures`)**
   - **Exact journal column presets**: Nature 1-col (`89 mm`) & 2-col (`183 mm`); Science 1-col (`57 mm`), 2-col (`121 mm`), & 3-col (`184 mm`); plus custom mm sizing (`45–250 mm`).
   - **5 NMR publication modes**: Single 1D NMR (with optional magnified **Zoom Inset**, integral step curve, collision-avoiding auto/manual δ labels, solvent `*` marks), Stacked Multi-Spectrum, Overlay Multi-Spectrum, Difference (`Target − Ref`), and Experimental vs. Predicted dual panel.
   - **Compliance alerts & offline exports**: Point-exact editable vector **PDF 1.7** (embedded Liberation Sans TTF supporting `¹H`, `¹³C`, `δ`, `CDCl₃`, `DMSO-d₆`, with browser Save-as-PDF fallback for CJK), editable **SVG**, **300 / 600 / 1200 dpi** uncompressed RGB **TIFF** & lossless RGB **PNG**, and **Source Data CSV**.
5. **2D Correlation Assignment (COSY / DQF-COSY / TOCSY / HSQC / HMBC / NOESY / ROESY)**
   - Interactive contour plots with orthogonal guides and cross-peak assignment inspection.

---

## Reproducible Bruker Experimental Benchmark (`verify_nmr_suite.mjs`)

Evaluated on 8 real Bruker spectra under fixed settings (asymmetric baseline on, 3.0% peak threshold, solvent exclusion on, one auto-referencing pass, valley-clipped integration, capacity-constrained matching, uncapped proton-weighted MAE):

| Experimental Sample | Declared / Decoded Pts | Auto-Ref Δδ (ppm) | Uncapped MAE (ppm) | Pred. Coverage | Exp. Integral Explained |
|---|---:|---:|---:|---:|---:|
| Geraniol (`500 MHz, CD₃OD`) | 65,536 / 65,536 | −0.022 (CD₃OD) | **0.040** | 100.0% | 65.1% |
| L-Menthol (`500 MHz, CDCl₃`) | 32,768 / 32,768 | −0.024 (CDCl₃) | **0.053** | 100.0% | 77.3% |
| L-Isoleucine (`600 MHz, D₂O`) | 65,536 / 65,536 | −0.000 (TMS) | **0.077** | 100.0% | 87.5% |
| Methyl anthranilate (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.030 (CDCl₃) | **0.043** | 100.0% | 72.9% |
| Ethyl acetoacetate (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.029 (CDCl₃) | **0.022** | 100.0% | 97.6% |
| Benzaldehyde dimethyl acetal (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.029 (CDCl₃) | **0.050** | 100.0% | 99.2% |
| 2-Nitrotoluene (`400 MHz, CDCl₃`) | 16,384 / 16,384 | −0.006 (CDCl₃) | **0.045** | 100.0% | 85.7% |
| Artemisinin (`500 MHz, CDCl₃`) | 65,536 / 65,536 | Point-count check | — | — | — |
| **Mean across 7 structure benchmarks** | **8/8 full point recovery** | — | **0.047 ppm** | **100.0%** | **83.6%** |

> **Scope note**: Empirical additivity models assist routine small-molecule assignment and screening; complex polycyclic/stereochemical systems, formal structure confirmation, and publication qNMR purity must be verified independently with 2D NMR and manual inspection.

---

## Build & Verification

```bash
python3 nmr-interpretation-tool/build_standalone.py
node nmr-interpretation-tool/tests/verify_nmr_suite.mjs
```

- The offline vector PDF / TIFF / PNG writer and Liberation Sans fonts are adapted from `JV-Interpretation-EN.html` / `xps-figures/` in this repository under MIT and SIL OFL 1.1 licenses (see [PUBLICATION-FIGURES-LICENSE.txt](nmr-interpretation-tool/PUBLICATION-FIGURES-LICENSE.txt)).
