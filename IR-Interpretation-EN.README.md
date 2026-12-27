# IR & Raman Interpretation

Infrared and Raman spectrum interpreter — a single self-contained HTML file.

Tsinghua University, Solar Energy Conversion and Storage Lab

## Use

Open [IR-Raman-Interpretation-EN.html](https://yicy03.github.io/FSCs/IR-Raman-Interpretation-EN.html)
in any modern browser. [IR-Raman-Interpretation.html](https://yicy03.github.io/FSCs/IR-Raman-Interpretation.html)
opens in Chinese. Switch languages on the page to keep your files and annotations. That is the whole
installation: the knowledge base, the analysis engine, the chart and the
interface are all inlined. No server, no build step, no network access, and no
data ever leaves the page.

Choose **IR** or **Raman**. Each workspace retains its own data and notes in
this tab. The old IR download links serve identical copies of the new builds.

## Raman workspace

1. Try **Si shift demo** or **Thin-film demo**. To use measurements, import
   one or more two-column CSV, TXT, TSV, DAT files or JCAMP-DX with XYDATA.
   Use nonnegative Stokes shifts (cm⁻¹) and intensity. For scattered wavelength
   select nm and enter the excitation wavelength before loading files. The
   conversion is 10⁷ × (1/λ_exc − 1/λ_scat) with both wavelengths in nm.
   Append measurements from different lasers separately.
2. Select thin-film PV examples, a specific family, a limited set of molecular
   Raman modes or peak detection alone. Nominal positions are screening aids.
   Check companion lines, especially the shared Te and CdTe line near 141 cm⁻¹.
3. Set prominence, reference tolerance and instrument resolution. Optional
   AsLS background correction uses sample indices. Check broad bands with
   correction on and off. Maxima are sampled positions, widths are measured
   at half prominence. The 150 most prominent peaks are retained. Overlapping
   shoulders are not deconvolved. Verify spikes, flat tops and weak peaks.
4. Select reference and target. Δ = target − reference, with red shifts negative.
   The screening threshold includes both local sampling steps, specified
   resolutions and the selected floor. Check mode identity, temperature,
   power, composition, calibration and disorder. No automatic alignment.
5. Click a peak to zoom. Notes are kept until removal or reset. Export CSV,
   publication figures or printable offline reports. The separate silicon
   calculations require integrated components and calibrated γ (Eq. 14.9)
   or a strain-free reference and appropriate stress geometry (Eq. 14.10).
   Neither calculation runs on automatically paired peaks.

Source for thin-film examples and interpretation: J. Álvarez-García,
V. Izquierdo-Roca and A. Pérez-Rodríguez, *Advanced Characterization Techniques
for Thin Film Solar Cells* (2011), Ch. 14, pp. 365–383. The detection and
matching heuristics are implementation choices. Run `python3 -m pytest -q
tests/test_raman.py` from the source directory with Node.js available.

## IR workspace

Drop an IR spectrum on the page, or press **load a demo spectrum** to try it
immediately. Select **Compare IR files** for an IR batch, or try the three
simulated traces in **Comparison demo**. The second-file selector still
controls the original drop area, including the paired IR/Raman workflow.

Under **Review peak**, select a band and save your annotation. Export the
peak CSV before closing the page to retain notes, candidates, sources, band
widths, input units and processing settings. Use **Minimum IR peak prominence**
to filter weak peaks by a percentage of the processed signal span. The CLI
accepts the same value through `--prominence-percent`.

## Analysis reports

After loading data, choose **Analysis report** to preview your results. **Sample
report** starts with the inspected IR and any paired Raman spectrum. **Comparison
report** starts with just the selected reference and target. Switch scope in the
preview. The whole batch includes hidden IR traces. Only the selected pair is
matched. Turn off **Include selected pair comparison** to report separate results
for unrelated samples.

Add a title, analyst, preparation details and measurement conditions. Review
the processing settings, graphs, structural findings, expected groups, peak
assignments, confidence labels and sources. The plots use the full range and
are independent of the publication figure editor. By default the table lists
all detected peaks and primary candidates. You can include alternatives and a
regional overview. The shorter table keeps the ten highest relative peaks and
all saved annotations. Choose **Save annotation** on the main page first.
Notes whose peak is no longer detected appear separately at the original position.

**Download HTML report** saves a self-contained, script-free document. For a
PDF use **Print / Save PDF** and select the browser's PDF destination, A4 portrait,
with headers and footers off. Closing the dialog clears its form. Check filenames
and notes before sharing. Keep the original files and use the separate peak
and shift CSV exports for numerical work. Check mode identity and experimental
conditions before interpreting any proposed shift mechanism.

## Publication figures

Import your data and select **Publication figure**. The **Plot comparison**
shortcut takes the selected pair, visible layers, scale and zoom from the
comparison view. **Plot this spectrum** opens the inspected trace. A paired
Raman measurement is available in the plot-type menu.

1. Choose single, overlay, stacked or difference. Check the intensity
   direction. **Original signal** keeps the input orientation and expresses
   fractional transmission in percent. **Processed signal** uses the
   analysis settings. Normalization uses each full trace before cropping.
   Difference is target minus reference on the common grid, after scaling.
2. Set the width and height in millimetres and typography in points.
   Presets use [Nature's panel widths](https://research-figure-guide.nature.com/figures/building-and-exporting-figure-panels/)
   of 89 and 183 mm and [Science's layout guide](https://www.science.org/content/page/instructions-preparing-revised-manuscript)
   at 57, 121 and 184 mm. Check the journal, article type and submission stage.
3. Edit legend labels, line styles, colors, axis titles and limits. The
   monochrome option varies dash patterns. Peak labels come from detected
   maxima or minima on the selected trace. Pick strong peaks automatically
   or check individual peaks and edit the text. Overlapping labels are
   suppressed in order of prominence. Inspect any warnings.
4. Export an editable SVG or a vector PDF. PDF embeds Liberation Sans.
   For characters outside the font, use the offered browser print route
   with margins disabled, 100% scale and no headers or footers. Check the
   preview before saving. PNG and uncompressed RGB TIFF support 300, 600
   and 1200 dpi at final size. Pixel counts are rounded to whole pixels.
5. **Plot data CSV** exports points in the selected interval with units,
   segment indices and a processing note. Document instrument settings,
   normalization and sample conditions in your caption. Demo data are
   simulated and intended for testing.

## Compare IR spectra

1. Choose a reference and a target. Swap them to reverse the sign of Δ.
   **+ Add IR** keeps existing annotations. Select **Inspect IR spectrum**
   to review one trace independently of the comparison pair.
2. Overlay or stack the visible traces. Use the region menu, scroll to zoom,
   drag to pan or click a pair in the table. Double-click to fit the data.
   The difference view subtracts the reference from the target. The two
   processed curves are interpolated linearly on the union of their grids
   inside shared coverage. Gaps larger than five median grid steps break the
   lines. The tool leaves the wavenumber axes unchanged.
3. The default 0–1 scale uses each full trace's minimum and maximum.
   Choose **Processed absorbance** for subtraction on a common scale.
   Compare raw heights only if path length, concentration, technique and
   processing are comparable. Check the original trace for clipping.
4. **Match within** limits the candidate separation (default ±40 cm⁻¹).
   Pairing preserves peak order and uses distance, shape width and shared
   assignments. Each maximum is used once. Matches with close competitors,
   weak peaks and conflicting mode assignments need review. A missing
   partner can result from overlap, coverage or a detection threshold.
5. **Flag shifts** sets the minimum magnitude (default 4 cm⁻¹). The local
   limit also accounts for sampling steps and declared resolution.
   These are screening heuristics. Estimate uncertainty with repeat scans
   and a calibration standard. **Export shift CSV** includes all rows
   for the pair, both positions and FWHMs, Δ, limits, flags and hypotheses.

### Reading a shift

For a comparable vibration, Δ = target − reference. At fixed reduced mass,
a weaker effective restoring force lowers the frequency. A red-shifted,
broader X–H envelope together with a red-shifted carbonyl suggests a test
for hydrogen bonding by dilution or changing temperature. Conjugation,
coordination, ring strain, mode coupling and isotope substitution can also
affect positions. If separated bands move by about the same amount, check
calibration first. A change between different compounds does not establish
a perturbation to one molecular vibration. See the
[hydrogen-bond examples](https://chem.libretexts.org/Bookshelves/Inorganic_Chemistry/Chemistry_of_the_Main_Group_Elements_%28Barron%29/02%3A_Hydrogen/2.07%3A_The_Hydrogen_Bond)
and [carbonyl comparison](https://openstax.org/books/organic-chemistry/pages/21-10-spectroscopy-of-carboxylic-acid-derivatives).

## Input formats

* JCAMP-DX  (`.dx`, `.jdx`)
* two-column CSV or whitespace-delimited text (wavenumber, intensity)

For delimited data, prefer explicit headers such as
`wavenumber_cm-1,transmittance_percent` or `Wavenumber,Absorbance`.
The tool estimates direction when no recognized header is present. Check
the result for unusual or truncated spectra. Comparison needs absorbance
or transmission converted to absorbance. Reflectance and dispersion are
excluded. A Raman spectrum of
the same sample may be added as a second file; the tool then cross-checks the
two effects against each other.

## What it does

* assigns functional groups to every detected band, with the source of each
  frequency and the strength of the evidence;
* infers structure from band patterns (ester vs ketone, alkene substitution,
  aromatic substitution pattern, amide type, ...);
* walks the spectrum region by region, from 4000 down to 400 cm-1;
* measures band shape (sharp / blunt / broad);
* identifies the anion family of a mineral spectrum;
* separates reliable assignments from merely possible ones.

## Where the group frequencies come from

The knowledge base was distilled and cross-validated against five independent
sources:

1. Mayo, Miller & Hannah, *Course Notes on the Interpretation of Infrared and
   Raman Spectra*, Wiley 2004
2. Ning, *Interpretation of Organic Spectra*, Wiley 2011, Ch. 5
3. Chukanov et al., *IR Spectra of Minerals and Related Compounds*, Springer
   (965 reference mineral spectra)
4. Lin-Vien et al., *The Handbook of Infrared and Raman Characteristic
   Frequencies of Organic Molecules*, Elsevier 1991, Ch. 18 and Appendix 1
5. Thompson, *Infrared Spectroscopy*, Pan Stanford 2018

The command line tool (`irana`, same knowledge base) lives in the repository
and has a separate automated regression suite.

## Building it

Run these commands in `ir-spectra-tool/` to generate both standalone editions:

```sh
python3 make_browser_build.py    # knowledge base -> JS
python3 assemble_html.py         # JS + template + figure assets -> both pages
```

`assemble_html.py` checks that every inlined script parses before writing, and
`tests/test_js_parity.py` checks that the browser engine and the Python engine
give identical answers on the same spectra.


Figure code lives in `build/figures/`. The vector and raster writers are
adapted from the JV tool in this repository. The bundled font license is
in `build/figures/OFL.txt`. Run `python3 -m pytest -q tests/test_publication_plot.py`
with Node.js installed to check the physical sizes, editable paths, gaps,
layer scaling, preflight warnings and language builds.

Report generation lives in `build/report.js` and `build/report-dialog.js`.
Run `python3 -m pytest -q tests/test_analysis_report.py` with Node.js to check
both editions, annotations, escaped text, Raman data and pair comparisons.
