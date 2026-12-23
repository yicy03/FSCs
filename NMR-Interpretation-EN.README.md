# NMR Interpretation — English edition, v2.0

Tsinghua University, Solar Energy Conversion and Storage Lab

Open [NMR Interpretation](NMR-Interpretation-EN.html) directly in any modern browser (Chinese edition: [NMR 解析台](NMR-Interpretation.html)). The JCAMP-DX/CSV parser, baseline/referencing tools, 2D structure sketcher, ¹H/¹³C/DEPT-135 predictor, multi-spectrum comparator, Fulmer (2010) impurity library, and 8 real Bruker experimental spectra are bundled inside a single HTML file. **No installation, server, or network connection is required.**

## Workspaces

1. **1D Interpretation**: Drag and drop native Bruker TopSpin `.dx` (JCAMP-DX 6.0 NTUPLES + `##.SHIFT REFERENCE`), MestReNova `.jdx`, or 2-column `.csv`/`.tsv` spectra. Includes non-destructive asymmetric **Baseline Correction**, one-click **Auto-Referencing** (TMS / residual solvent), noise-adaptive peak picking and integration, click-to-zoom range highlighting, per-peak integral calibration, interactive **J-Ruler**, **Fulmer (2010) laboratory solvent/grease screening**, **qNMR molar ratio & internal-standard purity**, **ACS / RSC / Wiley publication strings**, Karplus & substituted-benzene estimators, and vector **SVG export**.
2. **Structure & Predictor**: Interactive 2D chemical structure sketcher and SMILES parser for real-time **¹H / ¹³C / DEPT-135** NMR prediction (`CDCl₃`, `DMSO-d₆`, `CD₃OD`, `D₂O` solvent selection) with bidirectional atom↔peak highlighting and quantitative **Predicted vs. Experimental overlay verification** (MAE & proton coverage).
3. **Multi-Spectrum Diff**: Load multiple `.jdx`/`.csv` files or pull in active 1D/predicted spectra to compare in **Stacked**, **Overlay**, or **Difference (Target − Ref)** modes with per-layer scaling and ppm zero-point alignment, plus automated mechanistic diagnosis of peak changes (reaction conversion, D₂O exchange, acid-catalyzed collapse, pH protonation, VT-NMR coalescence, field-strength effects, and batch impurities).
4. **2D Correlation**: Interactive COSY, DQF-COSY, TOCSY, HSQC (diastereotopic $\text{CH}_2$ flagging), HMBC (direct $^1J_\text{CH}$ breakthrough artifact alerts), NOESY, and ROESY cross-peak explorer.

## Experimental Validation Benchmark

All 8 embedded Bruker spectra decode with 100% bit-exact point counts. Across the 7 experimental ¹H spectra with SMILES structures, predicted-vs-experimental overlay scores are summarized below (zero Fulmer lab-impurity false positives):

| Experimental Sample | Conditions | Decoded Points | Auto-Ref | Pred vs. Exp MAE | Proton Coverage |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Geraniol | 500 MHz CD₃OD | 65,536 / 65,536 | CD₃OD −0.022 | **0.029 ppm** | 100.0% |
| L-Menthol | 500 MHz CDCl₃ | 32,768 / 32,768 | CDCl₃ −0.024 | **0.044 ppm** | 100.0% |
| L-Isoleucine | 600 MHz D₂O | 65,536 / 65,536 | TMS −0.006 | **0.053 ppm** | 100.0% |
| Methyl anthranilate | 400 MHz CDCl₃ | 16,384 / 16,384 | CDCl₃ −0.030 | **0.077 ppm** | 100.0% |
| Ethyl acetoacetate | 400 MHz CDCl₃ | 16,384 / 16,384 | CDCl₃ −0.029 | **0.022 ppm** | 100.0% |
| Benzaldehyde dimethyl acetal | 400 MHz CDCl₃ | 16,384 / 16,384 | CDCl₃ −0.029 | **0.050 ppm** | 100.0% |
| 2-Nitrotoluene | 400 MHz CDCl₃ | 16,384 / 16,384 | CDCl₃ −0.006 | **0.042 ppm** | 100.0% |
| **7-Compound Mean** | — | **100% exact** | **7 / 7** | **0.045 ppm** | **100.0%** |

## Rebuild and Verify

Sources live in `nmr-interpretation-tool/`. With Python 3 and Node.js installed:

```sh
cd nmr-interpretation-tool
python3 build_standalone.py
cp NMR-Interpretation.html NMR-Interpretation-EN.html ..
```

`build_standalone.py` syntax-checks every inlined script with `node --check` and rejects any residual Han characters in the English build before writing `NMR-Interpretation-EN.html`.
