# XPS Workbench · English 13.0 sources

The checked-in English files in `src/` build [XPS-Interpretation-EN.html](../XPS-Interpretation-EN.html). Use Python 3 and Node.js 20 or later. The resulting HTML runs offline without those dependencies.

## Build

Run the following commands from this directory.

```sh
python3 build.py
```

Keep the shared [figure sources](../xps-figures/README.md) alongside the English source directory. The builder assembles the scripts, including `compare12.js`, checks the JavaScript both separately and together, and rejects untranslated Han characters. The static page includes the reference library and report renderer. The [user guide](../XPS-Interpretation-EN.README.md) explains the comparison modes and the limits on interpretation.

## Run the bundled tests

Install optional test dependencies outside the checkout. The four Node tests use synthetic data and the assembled page. They require no research files.

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" linkedom@0.18.12 acorn@8 playwright-core
export NODE_PATH="$deps/node_modules${NODE_PATH:+:$NODE_PATH}"
node tests/comparison.cjs
node tests/guards.cjs
node tests/axis-joint.cjs
node ../xps-figures/test.cjs ../XPS-Interpretation-EN.html
```

- `comparison.cjs` covers interpolation, normalization, subtraction sign, ambiguity, energy limits, mechanism text, report generation, CSV, SVG and JSON restoration.
- `guards.cjs` covers peak-shift thresholds, reference anchoring, width changes, stale selection, source metadata, project categories and duplicate filenames.
- `axis-joint.cjs` checks that shifted traces cannot use votes from unshifted regions. It verifies joint-fit draft validation and the CSV representation of a failed sensitivity check.

## Optional translation replay

The English build can run directly from the checked-in translation. To regenerate the translation from the matching Chinese sources, run these commands in this directory.

```sh
python3 translate.py ../xps-interpretation-tool-cn/src
python3 build.py
```

`tokenize.cjs` uses Acorn to identify JavaScript strings, comments and regular expressions. HTML text and attributes are scanned separately. Missing translations abort the replay. The English stylesheet stays independent. Escaped input aliases preserve recognition of Chinese column headers and material, conductivity and treatment choices in imported projects. User-entered text remains unchanged.

## Optional external checks

The 42-file plan, raw spectra and archived benchmark driver are separate inputs. Set `DRIVER`, `PLAN` and `RAW_DIR` to their paths. Use the same driver and files for both language editions.

```sh
out=$(mktemp -d)
node "$DRIVER" ../XPS-Interpretation.html "$PLAN" "$RAW_DIR" "$out/zh.json"
node "$DRIVER" ../XPS-Interpretation-EN.html "$PLAN" "$RAW_DIR" "$out/en.json"
python3 tests/compare.py "$out/zh.json" "$out/en.json"
CHROMIUM_PATH="/path/to/chrome" node tests/browser.cjs "$RAW_DIR/1A.vms"
```

The comparison checks driver and plan hashes, point counts, candidate lists, first grades, fit R², negative-area percentages, backgrounds and axis preservation. The optional browser script requires an environment that permits launching Chromium.

For a quick visual check, open **Compare spectra → Try three spectra**, switch through all three plot modes and swap the reference and target. The first pair changes from +0.380 to −0.380 eV. Reconfirm comparability after changing the reference.
