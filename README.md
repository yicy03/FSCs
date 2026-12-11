# FSCs

Solar cells

## Interactive tools

| Tool | What it does |
|---|---|
| [IR-Interpretation.html](IR-Interpretation.html) | Infrared and Raman spectrum interpreter — assigns functional groups, ranks structural candidates from companion bands (including aldehydes and selected metal carbonyls), walks the measured range region by region, and identifies the anion family of a mineral. Runs entirely in the browser; no server, no build step, no network. See [its notes](IR-Interpretation.README.md). |
| [index.html](index.html) | Photovoltaic physics and energy analysis |
| [Advanced Characterization.html](Advanced%20Characterization.html) | Thin-film solar cell characterisation |
| [PSCs-Fabrication.html](PSCs-Fabrication.html) | Perovskite solar cell fabrication |
| [perovskite_solar_cell_virtual_lab.html](perovskite_solar_cell_virtual_lab.html) | Virtual perovskite solar cell laboratory |
| [perovskite_solar_cell_virtual_fabrication.html](perovskite_solar_cell_virtual_fabrication.html) | Virtual perovskite solar cell fabrication |
| [Me-Se-Compare-EN.html](Me-Se-Compare-EN.html) | Metal chalcogenide selenide comparison |
| [3D-perovskite.html](3D-perovskite.html) | 3D perovskite |
| [PbI2-Perovskite-Conversion-Reaction.html](PbI2-Perovskite-Conversion-Reaction.html) | PbI2 to perovskite conversion |
| [Perovskite-bandgap-tuning.html](Perovskite-bandgap-tuning.html) | Perovskite band gap tuning |
| [Perovskite-crystallization.html](Perovskite-crystallization.html) | Perovskite crystallisation |
| [Tolerance-factor.html](Tolerance-factor.html) | Goldschmidt tolerance factor |
| [built-in-field.html](built-in-field.html) | Built-in field |
| [light2e.html](light2e.html) | Photon energy |

## IR-Interpretation source

The HTML file is generated from the sources in `ir-spectra-tool/`:

```sh
cd ir-spectra-tool
python3 make_browser_build.py    # knowledge base -> JavaScript
python3 assemble_html.py         # JavaScript + template -> IR-Interpretation.html
```

`assemble_html.py` verifies that every inlined script parses before writing, and
`tests/test_js_parity.py` verifies that the browser engine and the Python
command line engine give identical answers on the same spectra.
