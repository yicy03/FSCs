# XPS Interpretation · English edition 13.0

Tsinghua University, Solar Energy Conversion and Storage Lab

Download [XPS Interpretation](XPS-Interpretation-EN.html) and open the HTML file in a modern browser. Spectra, fits, plots and reports stay on your device. Save a project JSON before closing the page.

## Publication figure

Import a spectrum and check its energy scale and analysis window. Run a fit to include components and residuals. Open **Publication figure** from the plot, comparison, joint fit or export dialog. In difference mode the second trace is the target and the first is the reference. All selected scans contribute to the common window.

Set the final dimensions, lettering, line widths, colors and annotations. Export vector PDF or SVG, a 300/600/1200 dpi PNG or TIFF, or the underlying plot data as CSV. Use **Save layout in project** before exporting project JSON. After opening that project, select **Recall saved layout**. See [figure methods and limits](xps-figures/README.md).

## Compare spectra

Select **Compare spectra → Try three spectra** to explore the simulated O 1s example without changing the open project. One treatment shifts both peaks by about +0.38 eV. The other moves the two peaks in different directions. Switch to **Difference** and select **Swap reference and target** to reverse the subtraction.

1. Select **Add spectra**, or use the spectra already in the workspace. Choose 2–12 scans of the same region. Automatic selection uses energy overlap. Check the orbital and spin–orbit branch yourself.
2. Choose a **Reference spectrum** and a **Target**. **Stacked** and **Overlay** show the selection. **Difference** shows target minus reference, with positive values in green and negative values in red. The peak tables compare each remaining scan to the reference.
3. Choose raw or net intensity. Compare peak heights, normalize by positive area or select **No scaling**. A change to the selection can change the common measured range. The tool interpolates curves within this range without shifting peak maxima. Normalized intensities alone cannot establish concentration changes.
4. Set **Match radius** to bound the search for corresponding peaks. A pair requires a unique candidate in both directions. The separate **Peak shift threshold** should reflect calibration uncertainty and replicate measurements. Check the conditions, confirm comparability and select **Apply settings**.
5. Select **Include in analysis report** to save this view in a report. **Curves CSV** retains the common grid, **Peak table CSV** includes paired and unmatched peaks, and **Export SVG** saves the displayed plot. Project JSON preserves the comparison settings. The English reader accepts the Chinese edition’s material, conductivity and treatment choices. Free text, filenames and existing notes keep their original language. Save an English copy separately if you need the original in the Chinese edition.

### How to read changes

- ΔBE is the target peak maximum minus the reference maximum. A pure peak shift can produce opposite lobes in a difference spectrum. Verify peak correspondence before proposing formation or loss of a species.
- A shift must exceed the larger sampling step and the review threshold before the program suggests directional mechanisms. A peak used for energy referencing cannot establish its own shift. If quality checks pass, its width remains available for review.
- **W** measures width at half prominence on each original net spectrum. Fitted centers and FWHM are separate outputs. The width screen uses the greater of two sampling steps and 10% of the reference width. These are review criteria, not statistical significance tests.
- If peaks move together, check referencing, charging and bias. To compare independent core levels, group regions by sample in **Series comparison**. For unequal movements, check unresolved components and differential charging before considering coordination, charge redistribution or final-state screening. A single shift cannot establish oxidation state. See [Baer et al. on charge neutralization and referencing](https://mmrc.caltech.edu/XPS%20Info/Practical%20Guides%20to%20XPS/XPS%20guide%20charge%20neutralization.pdf).

## Analyze individual spectra and series

Use **Import spectra** for text, VAMAS, XI/MRS or XLSX data. Keep controls separate. Inspect the energy scale, photon energy, background and endpoints before fitting. Check **Peak attribution** for measured peaks and competing explanations. Use **Peak fitting** for components, **Joint fit** for constraints across narrow scans and **Watched peaks** for specific lines. Use suitable sensitivity factors and comparable acquisitions for quantification.

Open **Analysis report** to preview, save script-free HTML or print to PDF. **Export results** includes CSV, SVG and a restorable project JSON.

## Evidence grades and terminology

The labels `confirmed`, `pending`, `structural`, `spacing-only` and `broad-region` describe orbital screening evidence. An `unassigned` window has no recommended first candidate. A constrained doublet partner does not supply independent evidence. Energy-scale trials preserve the measured window and do not automatically shift the input.

This edition follows the [Chinese 13.0 page](XPS-Interpretation.html). The heading and color scheme follow the [IR tool](IR-Interpretation.html). **Method & reference library** documents the reference abbreviations and examples.

- The KCl entry is labeled **Potassium chloride (KCl)**. The label alone does not establish a mineral phase.
- **Aluminum hydroxide** describes Al(OH)₃ without assuming a particular polymorph. **Argentite** retains the upstream Ag₂S mineral name. The name does not distinguish polymorphs by XPS.
- **PHI Kr · cross-check 9.1** and references such as M xx retain the source locators.

## Verification

The 13.0 regression against 12.0 preserved 84 ordered candidate lists and first grades, and all 41 comparable fit R² values. A separate check covered 1,502 narrow regions in 308 archived files. These are repeat checks on historical inputs.

The same driver processed 42 historical spectra through both language editions. Counts below give **correct / wrong / no qualifying first candidate**. The stricter measure requires the first candidate itself to be confirmed. A lower-ranked candidate cannot replace it.

| Input | First candidate | Confirmed first candidate |
|---|---:|---:|
| Single anonymous window | 34 / 0 / 8 | 0 / 0 / 42 |
| Full file | 36 / 0 / 6 | 21 / 0 / 21 |

The anonymous windows in this set lacked independent energy-scale evidence. All 84 ordered candidate lists and first-candidate grades matched between editions. All 41 available fit R² values matched exactly. One window had nonpositive net area and remained unfitted in both. An additional comparison of 308 historical files covering 1,502 narrow regions found identical peak positions, candidate order, grades and energy-scale status. These checks test consistency on archived data. They do not measure chemical-state accuracy on new samples.

For the [measured Cu(111) series](https://github.com/surfaceanalytics/xpsdeeplearning/blob/316df462330f7d858032ea68e7254d0097288a83/src/xpsdeeplearning/data/measured/Cu%28111%29%20oxidation.vms), the English and Chinese exports agreed on six Cu 2p peak pairs and three unmatched target peaks. The final scan showed a +0.642 eV shift and a +1.906 eV width change for the lower-BE peak relative to vacuum metal. The report flags acquisition and background issues before any chemical attribution.

See [build and test instructions](xps-interpretation-tool/README.md) for the source, translation and validation workflow.
