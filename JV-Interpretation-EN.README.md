# JV Studio 2.0.0

[Open online](https://yicy03.github.io/FSCs/JV-Interpretation-EN.html) · [Offline HTML](JV-Interpretation-EN.html) · [中文说明](JV-Interpretation.README.md)

Download the HTML file and open it locally for offline use. Both languages read the same project files. Choose Single junction or Tandem for series-connected two-terminal (2T) devices. Each workspace starts with simulated data. Switching preserves both workspaces in memory. Save each as a separate .jvstudio project before closing. Legacy projects open in Single junction.

## Compare three simulated devices

1. Choose Tandem or open the [example project](jv-examples/DEMO_JV_2T.jvstudio). Each device has a forward and reverse scan. The three reverse scans are selected initially. Compare scans acquired at the same irradiance and in the same direction.
2. Choose the reference in Focus scan. Select Compare devices for Voc, Jsc, FF, PCE, maximum power and subcell data. Saving the project preserves this reference.
3. Select Tandem figures for [paired J–V and P–V panels](jv-examples/DEMO_JV_2T-both.pdf), either panel alone, current matching, [PCE contributions](jv-examples/DEMO_JV_2T-change.pdf) or the [series estimate](jv-examples/DEMO_JV_2T-series.pdf). Open circles on the paired panels indicate maximum power. The series plot uses the focus scan and its own references.
4. Adjust dimensions, type size, line width, labels and colors. Export vector PDF or SVG, or PNG and TIFF at 300, 600 or 1,200 dpi. Use SVG for Chinese labels. ZIP includes vector figures, plotted data, metrics and settings. Simulated figures carry a DEMO label.

## Use measured data

- Import whole-device voltage and current density columns as in the [simulated CSV](jv-examples/DEMO_JV_2T.csv). Use your own filenames for measurements. Check the simulation flag, scan direction, sign and input power density. Enter the corresponding area for current data. Forward and reverse scans are separate. Statistics and advanced analysis refer to the whole device.
- For each focus scan, select Link subcell data. Enter the integrated top and bottom EQE current densities, or import the device matching CSV or extracted summary.csv from the all-pairs report in [EQE Studio](EQE-Interpretation-EN.README.md). Choose the correct device. Check sample identity, area, spectrum, integration coverage, bias, temperature and irradiance before confirming comparability. Recheck after changing irradiance.
- Enter two reference Voc values if available. To construct a series curve, import two calibrated reference scans in Single junction, then link them from Tandem. Use equivalent spectral filtering for the bottom reference. Copies of linked curves are included in the tandem project.
- Whole-device J–V alone supports curve overlays, power analysis and PCE comparisons. Diode fit parameters describe the combined device. One scan cannot uniquely determine the two subcell curves.

## Interpretation

- ΔJ = Jtop − Jbottom. Matching = 100% × lower / higher integrated EQE current density. Adjust the default 0.2 mA/cm² tolerance to the measurement uncertainty. Relative Jsc deviation uses the lower EQE value as denominator. A lower current is a screening observation and cannot establish a limiting junction or a defect. See [tandem subcell EQE measurements](https://onlinelibrary.wiley.com/doi/full/10.1002/solr.202400517).
- ΔVoc = Voc,top reference + Voc,bottom reference − Voc,device. Differences in measurement conditions can contribute to this gap. It cannot isolate interconnect losses. The ideal series estimate adds voltages at equal current density by interpolation within the shared generating range of two monotonic curves. It never extrapolates into reverse bias. See [tandem photovoltaic architectures](https://iopscience.iop.org/article/10.1088/2631-8695/aec0fb).
- At fixed input power density, the tool replaces the baseline Voc, Jsc and FF values with the target values in all six orders. Each contribution averages the corresponding incremental change in efficiency. The three terms sum to the PCE change in percentage points. This numerical decomposition alone cannot establish causality.
