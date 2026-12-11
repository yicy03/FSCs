# IR-Interpretation

Infrared and Raman spectrum interpreter — a single self-contained HTML file.

Tsinghua University, Solar Energy Conversion and Storage Lab

## Use

Open `IR-Interpretation.html` in any modern browser. That is the whole
installation: the knowledge base, the analysis engine, the chart and the
interface are all inlined. No server, no build step, no network access, and no
data ever leaves the page.

Drop an IR spectrum on the page, or press **load a demo spectrum** to try it
immediately.

## Input formats

* JCAMP-DX with one explicit numeric X,Y pair per line. The reader applies
  XFACTOR and YFACTOR, and accepts wavenumbers (cm⁻¹) or IR wavelengths
  (µm or nm). Export packed or compressed spectra as X,Y pairs first.
* Two-column CSV or text, with wavenumber in cm⁻¹ and intensity.

For IR the file's absorbance/transmittance header takes priority over the
peak-direction estimate. Use **IR ordinate** to override it. Relative heights
and widths use the supplied ordinate. For comparisons on an absorbance scale,
export absorbance from the instrument.

Select both files together for IR + Raman (IR first, Raman shift in cm⁻¹
and upward intensity peaks second). For two IR spectra choose **another IR
spectrum** and use **show IR file** to switch between their results.

## What it does

* assigns functional groups to every detected band, with the source of each
  frequency and the strength of the evidence;
* infers structure from band patterns (ester vs ketone, alkene substitution,
  aromatic substitution pattern, amide type, ...);
* walks the spectrum region by region, from 4000 down to 400 cm-1;
* measures apparent width at half prominence and flags a broad envelope
  that conflicts with a sharp terminal alkyne C–H assignment;
* identifies the anion family of a mineral spectrum;
* reports primary candidates, alternatives and the measured bands supporting structural findings.

## Where the group frequencies come from

The interpretation rules draw on the following sources.

1. Mayo, Miller & Hannah, *Course Notes on the Interpretation of Infrared and
   Raman Spectra*, Wiley 2004
2. Ning, *Interpretation of Organic Spectra*, Wiley 2011, Ch. 5
3. Chukanov et al., *IR Spectra of Minerals and Related Compounds*, Springer
   (965 reference mineral spectra)
4. Lin-Vien et al., *The Handbook of Infrared and Raman Characteristic
   Frequencies of Organic Molecules*, Elsevier 1991, Ch. 18 and Appendix 1
5. Thompson, *Infrared Spectroscopy*, Pan Stanford 2018, especially Fig. 2.18.
6. Nakamoto, *Infrared and Raman Spectra of Inorganic and Coordination
   Compounds*, Part B, 2009, §2.7.1, pp. 309–310.

Aldehyde recognition uses the carbonyl and lower aldehydic C–H component.
Alkyl C–H can mask the upper component. For metal-carbonyl samples the tool
compares bands with terminal/bridging CO examples in Fe₂(Cp)₂(CO)₄.
Metal identity and geometry need independent evidence. Primary candidates
and confidence labels are qualitative.

## Building it

Run these commands from `ir-spectra-tool/` to rebuild the repository's HTML.

```sh
python3 make_browser_build.py    # knowledge base -> JS
python3 assemble_html.py         # JS + template -> IR-Interpretation.html
```

`assemble_html.py` checks that every inlined script parses before writing, and
`tests/test_js_parity.py` checks that the browser engine and the Python engine
give identical answers on the same spectra.
