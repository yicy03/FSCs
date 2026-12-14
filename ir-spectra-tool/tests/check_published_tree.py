"""Check that the published tree still passes its verification suites.

publish.sh strips the working spectra before it pushes. If a suite needs
a spectrum that was stripped, the published repository would fail its own
tests - which is worse than not publishing at all, because the failure
would appear to somebody who only wanted to use the tool.

This runs the same list of suites publish.sh runs, against a copy of the
tree with the spectra stripped, and reports which ones break.

    PYTHONPATH=. python3.12 tests/check_published_tree.py
"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = "/opt/homebrew/opt/python@3.12/bin/python3.12"

# the same list publish.sh verifies
SUITES = [
    "test_js_parity.py", "test_against_book.py", "cross_check_ning.py",
    "test_minerals.py", "test_sadtler.py", "test_appendix1.py",
    "test_demo.py", "test_engine_regressions.py", "test_nakamoto.py",
    "test_preprocessing_and_shape.py", "test_web_server.py",
    "test_rule_floors.py", "test_mineral_audit.py",
    "test_web_page.py", "test_kb_endpoints.py",
    "test_kb_semantics.py", "test_kb_wording.py",
    "test_ground_truth.py",
    "test_forward_r9.py",
    "test_blind_spectra.py",
    "test_orientation.py",
    "test_round3.py",
    "test_figure412.py", "test_acetophenone.py",
    "test_published_spectra.py", "test_nist_spectra.py",
    "test_nist_expanded.py", "test_expected.py",
    "test_functional_evidence.py", "test_reference.py",
]


def read_keep_list():
    """The list of spectra publish.sh keeps, read from the script itself."""
    text = (ROOT / "publish.sh").read_text(encoding="utf-8")
    start = text.find('KEEP_SPECTRA="')
    if start < 0:
        raise SystemExit("publish.sh has no KEEP_SPECTRA list")
    start += len('KEEP_SPECTRA="')
    end = text.find('"', start)
    return {line.strip() for line in text[start:end].splitlines() if line.strip()}


def main():
    keep = read_keep_list()
    work = Path(tempfile.mkdtemp(prefix="pubtree-"))
    try:
        tree = work / "ir-spectra-tool"
        tree.mkdir(parents=True)
        for item in ("README.md", "README.quickstart.html.md", "assemble_html.py",
                     "make_browser_build.py", "make_release.py", "data", "irana",
                     "build", "tests", "web"):
            src = ROOT / item
            if not src.exists():
                continue
            if src.is_dir():
                shutil.copytree(src, tree / item,
                                ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
            else:
                shutil.copy2(src, tree / item)
        samples = tree / "tests" / "samples"
        removed = 0
        for f in list(samples.rglob("*")):
            if f.is_file() and f.suffix in (".dx", ".csv"):
                rel = str(f.relative_to(tree / "tests"))
                if rel not in keep:
                    f.unlink()
                    removed += 1
        for d in sorted(samples.rglob("*"), reverse=True):
            if d.is_dir() and not any(d.iterdir()):
                d.rmdir()
        size = sum(f.stat().st_size for f in samples.rglob("*") if f.is_file())
        print("stripped %d spectra; %s of data left\n" % (removed, "%.1f KB" % (size / 1024)))

        bad = []
        for s in SUITES:
            p = tree / "tests" / s
            if not p.exists():
                print("  MISSING %s" % s)
                bad.append((s, "missing"))
                continue
            r = subprocess.run([PY, str(p)], cwd=str(tree),
                               env={"PYTHONPATH": str(tree),
                                    "PATH": os.environ.get("PATH", "/usr/bin:/bin:/usr/local/bin")},
                               capture_output=True, text=True, timeout=900)
            ok = r.returncode == 0
            print("  %-34s %s" % (s, "ok" if ok else "FAIL"))
            if not ok:
                tail = (r.stdout or "")[-400:] + (r.stderr or "")[-400:]
                print("     " + tail.replace("\n", "\n     ")[:700])
                bad.append((s, "failed"))
        print("\n%d suites, %d broken" % (len(SUITES), len(bad)))
        for s, why in bad:
            print("   %s (%s)" % (s, why))
        return 1 if bad else 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
