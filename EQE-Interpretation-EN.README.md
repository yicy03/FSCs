# EQE Studio 1.10.0

[Open in English](https://yicy03.github.io/FSCs/EQE-Interpretation-EN.html) · [中文使用说明](EQE-Interpretation.README.md) · [Single-junction CSV](DEMO_EQE_template.csv) · [Tandem CSV](DEMO_EQE_2T.csv)

EQE Studio analyzes solar-cell external quantum efficiency. Download [EQE-Interpretation-EN.html](EQE-Interpretation-EN.html) with the **Download raw file** button on GitHub and open it in a recent browser. The reference spectrum, workbook reader, analysis and figure exporters run locally. No installation or server is needed.

## Analysis report

Select spectra or devices and click **Analysis report**. Edit the title, author, conditions and notes alongside the preview. Each project stores its own report fields. Older projects open with empty fields.

- **Single junction** includes integrated current, J–V checks where available, peak EQE, apparent band edge, band contributions and group statistics. The report withholds pooled current means for unequal coverage.
- **Tandem** adds subcell matching, current mismatch, screening thresholds, bias conditions and device J–V checks when both subcells are selected. A top-only or bottom-only report covers that subcell alone.
- **Single junction vs. subcell** has its own report in the comparison panel. All selected spectra share an integration domain. Edge estimation uses full scans. Return to the panel to change targets and export before closing it. These notes last only for this comparison session.
- **Comparison settings** control the report reference and screening thresholds. Difference plots and CSV files use that same reference without changing the workspace. Confirm comparable conditions before considering possible mechanisms. Screening thresholds are not significance tests.
- Choose main plots, all plots, the current view or no plots. Save offline HTML or use **Print / Save PDF** and select the browser’s PDF destination. ZIP includes the report, settings and CSV tables for the selection. Hiding detailed tables in the report does not remove numeric data from the ZIP. Use the publication figure tools for separate journal artwork.

Example reports with simulated data　[Single junction](eqe-examples/DEMO_EQE_single-analysis-report-EN.pdf) · [Tandem](eqe-examples/DEMO_EQE_2T-analysis-report-EN.pdf) · [Cross-comparison](eqe-examples/DEMO_EQE_SJ-vs-top-analysis-report-EN.pdf)

## Getting started

1. Choose **Single junction** for independent samples or **Tandem** for two-terminal, two-subcell devices. The examples are simulated. Importing data replaces the initial examples. Later imports append to the active workspace.
2. Use **Import data**, paste a table or drop files on the workspace. Choose Y columns and check the X column, units, starting row and simulation flag for each sheet.
3. Select samples or devices, adjust **Range** and check the warnings before comparing results. Use **Plot settings** for dimensions, colors, limits and line widths.
4. Save each workspace separately with **Project → Save project** or Ctrl/⌘ + S. Both workspaces stay in memory while switching cell types. Refreshing or closing the page clears that memory. The Chinese and English editions share the same `.eqestudio` project format. User names, notes and source records are kept as entered.

## Import checklist

- Supported inputs include XLSX, XLSM, common XLS, CSV, TSV, TXT and DAT. Use one continuous table per sheet with a single header row. Use numeric cells or saved formula results. Split files above 64 MB.
- Use shared or separate wavelength columns. The X unit may be nm, µm, eV or meV. For a response of 80%, enter 80 in percent mode or 0.8 in fraction mode. The reader also accepts A/W and mA/W. Check inferred units, especially for low EQE.
- Separate repeated scans into different columns. The program sorts wavelengths and averages duplicates within a trace. It retains values beyond 0–100% for review. The measured-points CSV preserves separate sample and group identities when reimported in either language. Use the project file to restore settings and pairing.
- Replace the template values with measurements before removing DEMO from the filename and clearing the simulated-data flag.

## Single junctions

**EQE curves** shows EQE and optional integrated current. **Responsivity** includes responsivity, cumulative current and spectral current density. **Band edge** estimates the apparent gap from a derivative peak. **Difference** subtracts the reference from each target on continuous shared wavelengths, in percentage points. **Compare spectra** gives numerical changes and hypotheses to test. Review the reference, calibration and measurement conditions before enabling interpretation.

Click a sample to inspect its coverage, edit its name or record measured J–V current density. Match illuminated area, incident spectrum and measurement conditions. Asterisks identify incomplete coverage or deviations based on partial integration. Group statistics use selected valid observations. Sample standard deviation requires at least two values. Currents over unequal intervals are not pooled.

## Two-terminal tandems

Use subcell spectra measured on the complete device and calibrated against incident photons on the same side. Do not construct a tandem from two independent single-junction scans or multiply a measured bottom-cell EQE by top-cell transmission again.

1. Name columns `A Top EQE (%)` and `A Bottom EQE (%)` with a common device prefix. Check assignments in **2T matching** or pair curves manually. Record bias light and voltage for each subcell. Verify isolation and sufficient coverage before interpreting the limiting cell.
2. The matching panel gives top and bottom currents, their signed difference (top minus bottom), the lower current and a matching ratio (lower divided by higher). The lower current is an ideal series estimate. Enter the measured whole-device J–V value separately.
3. The screening threshold is the larger of the chosen tolerance and the sum of the two absolute error bounds. If no bounds are provided, only the tolerance applies. No limiting side is assigned within the threshold. The summed EQE is a consistency check over the overlap. A crossing requires a reversal in order with both responses at least 5%.
4. On the device chart use both cells, top only or bottom only. A device shares a color across subcells. Solid EQE lines denote the top cell and long dashes denote the bottom cell. Differences and statistics compare like subcells. Use **Interpret** to review hypotheses. **All pairs ZIP** archives device reports and tables.

## Single junction vs. tandem subcells

Load both workspaces. Open **Compare single vs. tandem** from either workspace or the start screen. Choose one single-junction reference, one subcell type and one or more devices.

- Δ means subcell minus single junction. Current, peak EQE and differences use the intersection of the continuous measured intervals of all selected curves. Changing the selection may change that intersection. Relative ΔJ requires a positive reference current. Band edges use individual full scans.
- Check material, illumination direction, calibration and bias. For bottom cells, consider filtering by the upper stack before assigning a collection loss. A change in EQE alone cannot isolate electrical and optical effects. Simulated and measured data are kept separate.
- Comparison limits and derivative settings apply only inside this panel. Export the CSV, report or publication bundle before closing it. The original workspaces remain independent.

## Calculation and figure export

The embedded [ASTM G173-03 AM1.5G global tilted spectrum](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.spectrum.get_reference_spectra.html) spans 280–4000 nm. For wavelength λ in nm, responsivity in A/W is (EQE/100) × λ / 1239.842. Current density in mA/cm² is 0.1 times the integral of responsivity times spectral irradiance over wavelength. Integration uses linear interpolation on the combined wavelength grid and Simpson quadrature. No extrapolation is applied. Gaps above the selected limit are skipped. Axis zoom does not change current.

The [apparent edge estimate](https://doi.org/10.1021/acsenergylett.4c03065) uses local linear fits on an increasing photon-energy axis and a derivative peak within the rising edge. Check sensitivity to sampling, fit window, interference and noise. Confirm any proposed material bandgap shift independently.

**Publication figures** offers a live preview, editable legend, physical size, font, line width and color. Choose an overlay or triptych. The tandem view also allows horizontal or vertical subcell panels. Check final dimensions and resolution against your journal’s requirements.

- PDF preserves vector lines and embeds Liberation Sans. For unsupported characters, use Latin figure labels, SVG or a raster image. The standard chart PDF workflow also offers browser printing with system fonts.
- SVG keeps editable paths and text. PNG and TIFF support 300, 600 and 1200 dpi.
- The publication ZIP includes PDF, SVG, plotted points and settings. Cross-workspace exports add a comparison table. The standard chart ZIP also stores the project. DEMO and CHECK indicate simulated data and results requiring review.
- [Single-junction example](eqe-examples/DEMO_EQE_single.pdf) · [Tandem panels](eqe-examples/DEMO_EQE_2T-multi-split.pdf) · [Top-cell comparison](eqe-examples/DEMO_EQE_SJ-top.pdf) · [Bottom-cell difference](eqe-examples/DEMO_EQE_SJ-bottom.pdf)

Tsinghua University, Solar Energy Conversion and Storage Lab

The interface follows the FSCs J–V tool. See **Guide → Sources and software licenses** for bundled components, font licenses and source acknowledgments.
