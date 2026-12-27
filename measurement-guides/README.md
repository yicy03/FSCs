# Animated measurement guides

Each public HTML file includes a complete guide. Choose **测试导读 / Measurement guide** in the tool or append `#guide` to its URL. The guide is a full-page dialog in a shadow root. Closing it returns to the same workspace. No media server or additional libraries are required. The plots are conceptual illustrations and do not use sample data.

## Coverage

| Workspace | Methods |
| --- | --- |
| J–V, EQE, J–V + EQE | Single-junction and two-terminal tandem versions of each measurement or cross-check |
| XRD | Conventional, grazing-incidence and energy-dispersive diffraction |
| GIWAXS | Radial and azimuthal profiles |
| PL–EL | Steady-state PL, TRPL, EL and PLQY |
| XPS | Survey and core-level scans |
| IR / Raman | Infrared absorption and Raman scattering, also in both legacy IR files |
| NMR | 1D, quantitative and 2D experiments |

## Authoring and testing

* Each line of `zh.txt` and `en.txt` holds an ID, tab name, question, principle, strength, sample, limitation, check, source label, signal label, axis and inset text. Use a vertical bar between fields. Content is trusted source text. Avoid HTML markup.
* `scene.js` draws the conceptual instrument and signal using inline SVG. `guide.js` handles navigation, animation controls, reduced motion and the IR language switch. `guide.css` applies only to this view.
* From the repository root, run `python3 measurement-guides/build.py` after editing. It replaces only the marked guide block in existing tools. The IR, NMR and both XPS builders also include the guide automatically.
* With Playwright and Chromium installed, run `node measurement-guides/test.cjs`, then `WIDTH=360 node measurement-guides/test.cjs`. Set `PW_BROWSER` to use an alternate Chromium executable. Tests open local HTML files and check published link targets, topic switching, playback, seeking, reduced motion, return navigation and workspace controls.

## Further reading

* [Tandem EQE and measurement conditions](https://onlinelibrary.wiley.com/doi/full/10.1002/solr.202400517)
* [GIWAXS in thin-film photovoltaics](https://advanced.onlinelibrary.wiley.com/doi/full/10.1002/aenm.202300760)
* [Photoluminescence characterization](https://publikationen.bibliothek.kit.edu/1000199681/197554849#page=48)
* [XPS of perovskite materials](https://www.sciencedirect.com/science/article/abs/pii/S0167577X19306330)
