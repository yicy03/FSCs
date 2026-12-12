#!/usr/bin/env python3
"""Build a self-contained, portable IRANA package.

The result is a single .tar.gz that unpacks to a folder holding the tool, the
knowledge base, the web interface and a launcher, plus a README. It runs on any
machine with Python 3.9+ and numpy; peak detection also needs scipy.

Usage: python3 make_release.py [--outdir DIR]
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

VERSION = "1.0.0"
NAME = "irana"

# ------------------------------------------------------------------ files
INCLUDE = [
    ("irana/__init__.py", "irana/__init__.py"),
    ("irana/knowledge.py", "irana/knowledge.py"),
    ("irana/peakfind.py", "irana/peakfind.py"),
    ("irana/preprocess.py", "irana/preprocess.py"),
    ("irana/interpret.py", "irana/interpret.py"),
    ("irana/minerals.py", "irana/minerals.py"),
    ("irana/cli.py", "irana/cli.py"),
    ("irana/server.py", "irana/server.py"),
    ("data/group_frequencies.json", "data/group_frequencies.json"),
    ("data/mineral_classifier.json", "data/mineral_classifier.json"),
    ("data/mineral_families.json", "data/mineral_families.json"),
    ("data/mineral_patterns.json", "data/mineral_patterns.json"),
    ("web/index.html", "web/index.html"),
    ("tests/test_against_book.py", "tests/test_against_book.py"),
    ("tests/test_nakamoto.py", "tests/test_nakamoto.py"),
    ("tests/test_preprocessing_and_shape.py", "tests/test_preprocessing_and_shape.py"),
    ("tests/test_rule_floors.py", "tests/test_rule_floors.py"),
    ("tests/test_mineral_audit.py", "tests/test_mineral_audit.py"),
    ("tests/test_web_page.py", "tests/test_web_page.py"),
    ("tests/test_kb_endpoints.py", "tests/test_kb_endpoints.py"),
    ("tests/test_kb_semantics.py", "tests/test_kb_semantics.py"),
    ("tests/test_kb_wording.py", "tests/test_kb_wording.py"),
    ("tests/test_figure412.py", "tests/test_figure412.py"),
    ("tests/test_acetophenone.py", "tests/test_acetophenone.py"),
    ("tests/test_web_server.py", "tests/test_web_server.py"),
    ("tests/cross_check_ning.py", "tests/cross_check_ning.py"),
    ("tests/test_minerals.py", "tests/test_minerals.py"),
    ("tests/test_sadtler.py", "tests/test_sadtler.py"),
    ("tests/test_appendix1.py", "tests/test_appendix1.py"),
    ("tests/validate_minerals.py", "tests/validate_minerals.py"),
    ("tests/validate_mineral_classifier.py", "tests/validate_mineral_classifier.py"),
    ("tests/validate_sadtler.py", "tests/validate_sadtler.py"),
    ("tests/validate_appendix1.py", "tests/validate_appendix1.py"),
    ("tests/validate_thompson.py", "tests/validate_thompson.py"),
    ("tests/make_samples.py", "tests/make_samples.py"),
    ("tests/make_mineral_samples.py", "tests/make_mineral_samples.py"),
    ("tests/samples/1-hexene.dx", "tests/samples/1-hexene.dx"),
    ("tests/samples/fig412_butanoic_acid.csv", "tests/samples/fig412_butanoic_acid.csv"),
    ("tests/samples/acetophenone.csv", "tests/samples/acetophenone.csv"),
    ("tests/samples/alpha-methylstyrene.dx", "tests/samples/alpha-methylstyrene.dx"),
    ("tests/samples/hexyl-acetate.csv", "tests/samples/hexyl-acetate.csv"),
    ("tests/samples/n-methylhexanamide.dx", "tests/samples/n-methylhexanamide.dx"),
    ("tests/samples/p-nitrotoluene.dx", "tests/samples/p-nitrotoluene.dx"),
    ("tests/samples/natrite.dx", "tests/samples/natrite.dx"),
    ("tests/samples/kainite.dx", "tests/samples/kainite.dx"),
    ("tests/samples/kieserite.dx", "tests/samples/kieserite.dx"),
    ("tests/samples/celestine.dx", "tests/samples/celestine.dx"),
    ("tests/samples/hydroxyapatite.dx", "tests/samples/hydroxyapatite.dx"),
    ("tests/samples/hydrocerussite.dx", "tests/samples/hydrocerussite.dx"),
    ("tests/samples/mineral_samples.json", "tests/samples/mineral_samples.json"),
    ("README.md", "README.md"),
]

LAUNCHER = '''#!/bin/sh
# IRANA launcher - runs the command line tool, or the web interface.
#
#   ./irana.sh                     command line help
#   ./irana.sh analyze spectrum.dx  interpret a spectrum
#   ./irana.sh web                  start the browser interface on port 8765
set -e
DIR=$(cd "$(dirname "$0")" && pwd)

# find a suitable python
PY=""
for c in python3.12 python3.11 python3.10 python3 python; do
    if command -v "$c" >/dev/null 2>&1; then
        if "$c" -c "import numpy" >/dev/null 2>&1; then PY="$c"; break; fi
        [ -z "$PY" ] && PY="$c"
    fi
done
if [ -z "$PY" ]; then
    echo "No python3 found on PATH. Install Python 3.9 or newer." >&2
    exit 1
fi

case "$1" in
    web|serve)
        PORT="${2:-8765}"
        echo "IRANA web interface: http://127.0.0.1:$PORT"
        exec "$PY" "$DIR/irana/cli.py" serve --port "$PORT"
        ;;
    "")
        exec "$PY" "$DIR/irana/cli.py" --help
        ;;
    *)
        exec "$PY" "$DIR/irana/cli.py" "$@"
        ;;
esac
'''

SETUP_PY = '''"""One-time setup check for IRANA.

Verifies that the interpreter can import the package and that the knowledge
base loads, and reports what is missing if not.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

ok = True
print("IRANA " + __import__("irana").__version__)
print("python: " + sys.version.split()[0])

try:
    import numpy
    print("numpy : " + numpy.__version__)
except ImportError:
    print("numpy : MISSING  ->  pip install numpy")
    ok = False

try:
    import scipy
    print("scipy : " + scipy.__version__ + "  (for peak detection)")
except ImportError:
    print("scipy : not installed  (required for peak detection)")

from irana import knowledge as kb
print("groups: %d group frequencies loaded" % len(kb.GROUPS))

try:
    from irana import minerals
    print("minerals: %d families" % len(minerals.FAMILIES))
except Exception as exc:
    print("minerals: FAILED - " + str(exc))
    ok = False

sys.exit(0 if ok else 1)
'''

RELEASE_README = '''# IRANA {version}

Infrared and Raman spectrum interpreter.

Tsinghua University, Solar Energy Conversion and Storage Lab

## Quick start

```sh
./irana.sh                       # command line help
./irana.sh analyze spectrum.dx    # interpret a spectrum
./irana.sh web                    # browser interface on http://127.0.0.1:8765
```

Or with Python directly:

```sh
python3 irana/cli.py analyze spectrum.dx
python3 irana/cli.py web
```

## Requirements

* Python 3.9 or newer
* numpy  (required)
* scipy  (required for peak detection)

Check your install:

```sh
python3 setup_check.py
```

## Input formats

* JCAMP-DX  (`.dx`, `.jdx`)
* two-column CSV or whitespace-delimited text (wavenumber, intensity)

Absorbance and %T conventions are detected automatically.

## What it does

* assigns functional groups to every detected band, with the source of each
  frequency and the strength of the evidence;
* infers structure from band patterns (ester vs ketone, alkene substitution,
  aromatic substitution pattern, amide type, ...);
* walks the spectrum region by region, from 4000 down to 400 cm^-1;
* measures band shape (sharp / blunt / broad);
* identifies the anion family of a mineral spectrum;
* cross-checks IR against Raman, using the complementarity of the two effects.

## Layout

```
irana/        the package
data/         the group-frequency knowledge base
web/          the browser interface
tests/        the verification suites
```

## Verification

```sh
python3 tests/test_against_book.py     # 65 checks
python3 tests/cross_check_ning.py      # 62 checks
python3 tests/test_minerals.py        # 72 checks
python3 tests/test_sadtler.py         # 11 checks
python3 tests/test_appendix1.py       # 18 checks
```

The knowledge base was distilled and cross-validated against five independent
sources; see README.md in this package for the full list and the accuracy
figures.
'''


def build(outdir):
    stamp = time.strftime("%Y%m%d")
    pkg = "%s-%s" % (NAME, VERSION)
    stage = os.path.join(outdir, pkg)
    if os.path.exists(stage):
        shutil.rmtree(stage)
    os.makedirs(stage)

    missing = []
    for src, dst in INCLUDE:
        s = os.path.join(HERE, src)
        if not os.path.exists(s):
            missing.append(src)
            continue
        d = os.path.join(stage, dst)
        os.makedirs(os.path.dirname(d), exist_ok=True)
        shutil.copy2(s, d)
    if missing:
        print("WARNING: missing files skipped: %s" % ", ".join(missing))

    # the launcher
    lp = os.path.join(stage, "irana.sh")
    with open(lp, "w", encoding="utf-8") as fh:
        fh.write(LAUNCHER)
    os.chmod(lp, 0o755)

    # the setup check
    with open(os.path.join(stage, "setup_check.py"), "w", encoding="utf-8") as fh:
        fh.write(SETUP_PY)

    # the release README
    with open(os.path.join(stage, "README.quickstart.md"), "w", encoding="utf-8") as fh:
        fh.write(RELEASE_README.format(version=VERSION))

    # a MANIFEST
    manifest = {"name": NAME, "version": VERSION, "built": stamp,
                "files": sorted(os.path.relpath(os.path.join(r, f), stage)
                               for r, _, fs in os.walk(stage) for f in fs)}
    with open(os.path.join(stage, "MANIFEST.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=1)

    # the tarball
    tarpath = os.path.join(outdir, "%s-%s.tar.gz" % (pkg, stamp))
    with tarfile.open(tarpath, "w:gz") as tf:
        tf.add(stage, arcname=pkg)
    shutil.rmtree(stage)
    return tarpath


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", default=os.path.expanduser("~/Downloads"))
    args = ap.parse_args()
    outdir = args.outdir
    os.makedirs(outdir, exist_ok=True)
    path = build(outdir)
    size = os.path.getsize(path)
    print("built: %s" % path)
    print("size : %.1f KB" % (size / 1024.0))
    # list the contents
    with tarfile.open(path) as tf:
        names = tf.getnames()
    print("contents: %d entries" % len(names))
    for n in sorted(names):
        print("   ", n)


if __name__ == "__main__":
    main()
