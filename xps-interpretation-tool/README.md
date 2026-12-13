# XPS Workbench source — English 11.4.1

`src/` is the English copy of the 11.4.1 source modules. The published HTML lives one directory above this one. To **build**, run `python3 build.py` in this directory; only Python 3 and Node.js are needed. To use the resulting page, open it directly in a browser.

## Replay the translation (optional)

The checked-in English sources are sufficient for a build. To reproduce them from the original Chinese `src/`, supply that directory separately. Do not use the assembled HTML or the English directory as input. `translate.py` reads the upstream directory and writes only the English copy. It keeps the independently maintained IR-style `src/style.css`.

```sh
# Install optional maintainer dependencies outside the checkout.
deps=$(mktemp -d)
npm install --prefix "$deps" acorn@8 linkedom playwright-core
export NODE_PATH="$deps/node_modules${NODE_PATH:+:$NODE_PATH}"
python3 translate.py /path/to/chinese-11.4.1/src
python3 build.py
```

`tokenize.cjs` identifies JavaScript strings, comments and regular expressions without confusing markup, quotes or division operators. HTML text and attributes are scanned separately. `i18n/zh_en.json` maps **complete original tokens**, including punctuation, whitespace and embedded markup. Missing keys are reported before any source is written. Manifest: **2,150 distinct keys / 2,473 occurrences**, including 2,123 distinct keys containing Han characters; the rest cover punctuation tokens. Release build: **0 unmatched; 0 residual Han characters**. Input-only Chinese header aliases remain recognized via Unicode escapes; user text is never translated. JSON/CSV machine field names are retained. Exported evidence labels use the same English glossary as the interface.

## Repeat validation

The upstream test plan and raw research spectra are external inputs, not redistributed here. Run the same unmodified `bench_headless.cjs` twice with the same plan and raw directory. Rebuild the Chinese page **outside** its source directory so a stale HTML file cannot become the baseline. The validated upstream HTML SHA-256 is `405ada2b4bc0e5fb6811dacdbfa3ba6223e601736816dc5d2e88865d05c4d053`.

```sh
out=$(mktemp -d)
driver="$HOME/.hermes/skills/research/xps-interpretation/scripts/bench_headless.cjs"
python3 "$ZH_ROOT/build.py" "$out/zh.html"
node "$driver" "$out/zh.html" "$PLAN" "$RAW_DIR" "$out/zh.json"
node "$driver" ../XPS-Interpretation-EN.html "$PLAN" "$RAW_DIR" "$out/en.json"
python3 tests/compare.py "$out/zh.json" "$out/en.json"
CHROMIUM_PATH="/path/to/chrome" node tests/browser.cjs "$RAW_DIR/1A.vms"
```

Set `ZH_ROOT` to the Chinese tool directory containing `src/` and `build.py`; set `PLAN` and `RAW_DIR` to the frozen 42-spectrum plan and raw directory. The comparison verifies input and driver hashes, ordered orbital candidates, first grades, fit R², point counts, negative-area percentages, backgrounds and the driver's axis-unchanged checks. Browser checks use a real, offline Chromium session and reopen the downloaded report and project. The browser test prints its temporary output directory for inspection.
