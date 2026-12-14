"""Run the forward blind test: the tool sees file bytes and a class list,
never a compound name.

Discipline:
  - the rules are frozen at the commit that was current when CANDIDATES.tsv
    was written
  - the expected classes were written down BEFORE any of these spectra were
    downloaded (CANDIDATES.tsv), so the answers are not a function of what
    the tool said
  - this script runs the tool once over the set and writes RESULTS.tsv

The tool is called without any expect hint, so it must decide on its own
what the spectrum contains. The expected class is used only to score.
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from irana import interpret, peakfind   # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"


def main():
    # A round directory (round1, round2, ...) holds its own CANDIDATES.tsv
    # and RESULTS.tsv, so several rounds can be kept side by side.
    rounds = sorted(d for d in SAMPLES.iterdir()
                    if d.is_dir() and (d / "CANDIDATES.tsv").exists())
    if not rounds:
        rounds = [SAMPLES]
    for base in rounds:
        run_round(base)
    return 0


def run_round(base):
    print("\n=== round: %s ===" % base.name)
    cand = {r["slug"]: r for r in
            csv.DictReader(open(base / "CANDIDATES.tsv", encoding="utf-8"), delimiter="\t")}
    man = {}
    manf = base / "MANIFEST.tsv"
    if not manf.exists():
        manf = SAMPLES / "MANIFEST.tsv"
    if manf.exists():
        man = {r["slug"]: r for r in
               csv.DictReader(open(manf, encoding="utf-8"), delimiter="\t")}

    rows = []
    for slug, c in sorted(cand.items()):
        dx = base / (slug + ".dx")
        if not dx.exists():
            dx = SAMPLES / (slug + ".dx")
        if not dx.exists():
            continue
        expect = [k.strip() for k in c["classes"].split(",") if k.strip()]
        x, y = peakfind.load_spectrum(str(dx))
        # No expect here: the tool must decide for itself.
        res = interpret.analyze(x, y, None, None, tol=6.0,
                                opts={"auto_abs": True, "baseline": False,
                                      "atr": False, "organometallic": False})
        findings = res.get("findings") or []
        assignments = res.get("assignments") or []
        # Score: for each expected class, what does the tool say when asked
        # about that class? (the expectation never changes what the spectrum
        # says - check_expected only reads the evidence)
        checks = interpret.check_expected(assignments, findings, expect)
        verdicts = {c_["class"]: c_["status"] for c_ in checks}
        topics = sorted({f.get("topic", "") for f in findings})
        rows.append({
            "slug": slug,
            "name": c["name"],
            "cas": man.get(slug, {}).get("cas", ""),
            "expected": ",".join(expect),
            "verdicts": json.dumps(verdicts, ensure_ascii=False),
            "n_peaks": res.get("n_peaks"),
            "n_assign": len(assignments),
            "n_find": len(findings),
            "topics": "|".join(topics),
            "top_finding": (findings[0].get("conclusion", "")[:90] if findings else ""),
        })
        print("%-26s expect=%-22s -> %s" % (slug, ",".join(expect), verdicts))

    out = base / "RESULTS.tsv"
    with open(out, "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()) if rows else ["slug"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print("\nresults written: %s" % out)

    # --- score ------------------------------------------------------------
    rank = {"found": 4, "possible": 3, "band": 2, "overlapped": 1,
            "missing": 0, "indeterminate": 0}
    tally = {}
    n_found = n_possible = n_band = n_none = 0
    total = 0
    for r in rows:
        for cls, st in json.loads(r["verdicts"]).items():
            total += 1
            tally[st] = tally.get(st, 0) + 1
            if st == "found":
                n_found += 1
            elif st == "possible":
                n_possible += 1
            elif st in ("band", "overlapped"):
                n_band += 1
            else:
                n_none += 1
    print("\n=== FORWARD BLIND RESULT (n=%d class-spectra) ===" % total)
    for k in ("found", "possible", "band", "overlapped", "missing", "indeterminate"):
        if k in tally:
            print("  %-14s %d  (%.0f%%)" % (k, tally[k], 100.0 * tally[k] / total))
    print("  confirmed or plausible: %d/%d (%.0f%%)"
          % (n_found + n_possible, total, 100.0 * (n_found + n_possible) / total))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
