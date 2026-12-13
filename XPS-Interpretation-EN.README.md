# XPS Interpretation — English edition, 11.4.1

Tsinghua University, Solar Energy Conversion and Storage Lab

Open [XPS Interpretation](XPS-Interpretation-EN.html) in a modern browser. The page includes the reference library, fitting engine, plots and report generator. No installation, server or network connection is required. Imported data stay in the page. Save a project JSON before closing it.

## Read a spectrum

1. Choose **Import spectra**. Import a measured spectrum as a new sample, or load the simulated sample to explore. Keep controls separate; group complementary regions only when they belong to the same sample. The import dialog documents the supported text, VAMAS, XI/MRS and XLSX variants.
2. Check the energy axis, photon energy and any recorded correction. Inspect the original trace, background and endpoints before fitting. A fit preset is not an independent orbital assignment.
3. Use **Peak attribution** to distinguish the measured main peak, position-only matches and constrained model branches. Use **Peak fitting** for component fits or **Joint fit** to compare physical constraints across narrow spectra.
4. Save individual lines under **Watched peaks**, or compare samples using **Series comparison**. Mineral comparison needs independent lines; elemental quantification requires comparable measurements and appropriate response factors. The valence band panel includes VBM extrapolation, work function and heterojunction offsets.
5. Preview the **Analysis report**, download a script-free HTML report or print to PDF. **Export results** also offers CSV, SVG and a restorable project JSON. Sample names, annotations and filenames remain as supplied by the user.

## What the evidence grades mean

`confirmed`, `pending`, `structural`, `spacing-only` and `broad-region` refer to **orbital screening evidence**, not definitive chemical-state or mineral identification. An `unassigned` window has no recommended first candidate. A constrained doublet partner is not independent evidence. Energy-scale trials are hypotheses: the axis is not shifted; the original window is kept. Only for spectrum reading; not a basis for fitting or quantification.

## Origin and terminology

This edition localizes the Chinese XPS Workbench **11.4.1**, not the infrared analysis engine. Its page header, purple palette and card styling follow this repository’s [IR tool](IR-Interpretation.html). The Chinese edition is independent and was not edited. Library anchors, numeric constraints and reference locations are inherited from XPS; **Method & reference library** explains the reference abbreviations and the scope of the examples.

- The source labels the KCl template *potassium salt* and gives KCl. The English label is **Potassium chloride (KCl)**; it does not independently establish a mineral phase.
- The Al(OH)₃ template is labeled **Aluminum hydroxide**. The upstream label and formula do not establish a particular polymorph; the translation does not assume gibbsite, bayerite or nordstrandite.
- **Argentite** translates the upstream mineral name for the Ag₂S entry, not an XPS distinction between Ag₂S polymorphs. **PHI Kr · cross-check 9.1** preserves the upstream locator without interpreting what “9.1” refers to. Reference labels such as M xx retain their printed-page notation.

## Rebuild and verify

From the repository root, run `python3 xps-interpretation-tool/build.py` with Node.js on the path. It assembles the English sources, syntax-checks all three inline scripts separately and together, and rejects residual Han characters before writing the page. See the [source and validation instructions](xps-interpretation-tool/README.md) for dictionary replay and browser testing.

The unchanged headless driver ran on both the rebuilt Chinese page and the English release using the same 42 spectra. Counts are **correct / wrong / no qualifying first candidate**. A confirmed score requires the first candidate itself to be confirmed; lower-ranked entries are not promoted.

| Context | First candidate | Confirmed first candidate |
|---|---:|---:|
| Single anonymous window | 34 / 0 / 8 | 0 / 0 / 42 |
| Full file | 36 / 0 / 6 | 21 / 0 / 21 |

All 84 ordered orbital lists and first-candidate grades agreed. All 41 available unrounded R² values agreed exactly; the remaining spectrum had no fit in either edition. Offline Chrome testing covered import, fit, all eight analysis panels, a watched peak, downloadable report, four CSV exports and reopening a saved project. No page errors, visible `undefined`/`NaN`, or Han characters in the tested English exports were found.

**The single-window confirmed count of 0/42 is not a fault.** A single anonymous window carries one column of data and no other region from the same acquisition to corroborate it, and the absolute energy scale has not been independently calibrated. A confirmed verdict needs independent support, so under this input the confirmed count is necessarily zero - the 34 first candidates are still the right orbital assignments, they simply sit one grade lower. For a confirmed verdict, import the whole acquisition (its other regions corroborate each other) and record the real photon energy and an independent energy-scale reference.
