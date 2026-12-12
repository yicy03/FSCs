# IR-Interpretation

Infrared and Raman spectrum interpreter — a single self-contained HTML file.

Tsinghua University, Solar Energy Conversion and Storage Lab

## Use

Open `IR-Interpretation.html` in any modern browser. That is the whole
installation: the knowledge base, the analysis engine, the chart and the
interface are all inlined. No server, no build step, no network access, and no
data ever leaves the page.

Drop an IR spectrum on the page, or press **load a demo spectrum** to try it
immediately. For a batch of IR files, set **second file is** to **compare
IR spectra** before loading them. The overlay scales each curve independently.
Use the sample selector for individual spectra and peak assignments.

Under **Review peak**, select a band and save your annotation. Export the
peak CSV before closing the page to retain notes, candidates, sources, band
widths, input units and processing settings. Use **Minimum IR peak prominence**
to filter weak peaks by a percentage of the processed signal span. The CLI
accepts the same value through `--prominence-percent`.

## Input formats

* JCAMP-DX  (`.dx`, `.jdx`)
* two-column CSV or whitespace-delimited text (wavenumber, intensity)

Absorbance and %T conventions are detected automatically. A Raman spectrum of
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
and is verified against those sources by 535 automated checks.

## Building it

The HTML file is generated, so the sources are kept rather than the output:

```sh
python3 make_browser_build.py    # knowledge base -> JS
python3 assemble_html.py         # JS + template -> IR-Interpretation.html
```

`assemble_html.py` checks that every inlined script parses before writing, and
`tests/test_js_parity.py` checks that the browser engine and the Python engine
give identical answers on the same spectra.
