"""Audit structural wording (substitution pattern, nitro attachment, hybridisation)
separately from class-level recall using an evaluation-side structural table.
"""
import argparse
import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from irana import interpret, peakfind  # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"
AUDIT_TSV = SAMPLES / "STRUCTURAL-AUDIT.tsv"

SUBSTITUTION_PATTERNS = (
    ("monosubstituted", "monosubstituted"),
    ("1,2-disubstituted", "ortho"),
    ("1,3-disubstituted", "meta"),
    ("1,4-disubstituted", "para"),
    ("1,2,3-trisubstituted", "1,2,3-trisubstituted"),
    ("1,2,4-trisubstituted", "1,2,4-trisubstituted"),
    ("1,3,5-trisubstituted", "1,3,5-trisubstituted"),
)

# Known remaining substitution mismatches at Round 9 freeze (must not grow).
KNOWN_SUBSTITUTION_MISMATCHES = {
    ("forward", "fb_1_chloronaphthalene"),
    ("forward", "fb_4_nitrobenzoic_acid"),
    ("forward", "fb_4_nitrotoluene"),
    ("forward", "fb_benzyl_chloride"),
    ("forward", "fb_m_nitrotoluene"),
    ("forward", "fb_naphthalic_anhydride"),
    ("forward", "fb_o_tolunitrile"),
    ("dev", "fb_p_toluoyl_chloride"),
    ("dev", "fb_3_nitrophthalic_anhydride"),
}


def parse_substitution(conclusion):
    low = conclusion.lower()
    for phrase, label in SUBSTITUTION_PATTERNS:
        if phrase in low:
            return label
    return None


def parse_nitro_attachment(conclusion):
    low = conclusion.lower()
    if "aliphatic nitro" in low:
        return "aliphatic"
    if "aromatic nitro" in low:
        return "aromatic"
    return None


def audit_row(row):
    slug = row["slug"]
    scope = row["scope"]
    dx = (SAMPLES / "dev" / f"{slug}.dx") if scope == "dev" else (SAMPLES / f"{slug}.dx")
    res = interpret.analyze(*peakfind.load_spectrum(dx), tol=6.0)
    findings = res.get("findings") or []

    mismatches = []
    sub_claimed = []
    nitro_claimed = []
    sat_checked = row["has_unsaturated_ch"] == "no"
    hyb_high = False
    for f in findings:
        if f["topic"] == "aromatic substitution":
            got = parse_substitution(f["conclusion"])
            sub_claimed.append(got or f["conclusion"])
            if got and got != row["ring_substitution"]:
                mismatches.append({
                    "dimension": "substitution",
                    "expected": row["ring_substitution"],
                    "got": got,
                    "confidence": f["confidence"],
                })
        elif f["topic"] == "nitrogen oxygen":
            got = parse_nitro_attachment(f["conclusion"])
            if got:
                nitro_claimed.append(got)
            if got and got != row["nitro_attachment"]:
                mismatches.append({
                    "dimension": "nitro_attachment",
                    "expected": row["nitro_attachment"],
                    "got": got,
                    "confidence": f["confidence"],
                })
        elif f["topic"] == "hybridisation" and f["confidence"] == "high":
            hyb_high = True
            if sat_checked:
                mismatches.append({
                    "dimension": "hybridisation",
                    "expected": "no high sp2/sp C-H",
                    "got": "high",
                    "confidence": f["confidence"],
                })

    return {
        "slug": slug,
        "scope": scope,
        "ring_substitution": row["ring_substitution"],
        "nitro_attachment": row["nitro_attachment"],
        "has_unsaturated_ch": row["has_unsaturated_ch"],
        "substitution_claimed": sub_claimed,
        "nitro_claimed": nitro_claimed,
        "saturated_checked": sat_checked,
        "high_hybridisation": hyb_high,
        "mismatches": mismatches,
    }


def scan_structural_wording(audit_path=AUDIT_TSV):
    rows = list(csv.DictReader(audit_path.open(encoding="utf-8"), delimiter="\t"))
    # The audit table names spectra; a published tree ships a subset of
    # them. A row whose spectrum is not present is skipped, because there
    # is nothing to audit and a missing file is not a wording failure.
    out = []
    missing = 0
    for row in rows:
        scope = row["scope"]
        dx = ((SAMPLES / "dev" / f"{row['slug']}.dx") if scope == "dev"
              else (SAMPLES / f"{row['slug']}.dx"))
        if not dx.exists():
            missing += 1
            continue
        out.append(audit_row(row))
    if missing:
        print("  %d audited spectra are not present in this tree; skipped" % missing)
    return out


def summarize_wording(results):
    contradictions = [r for r in results if r["mismatches"]]
    by_dim = {"substitution": 0, "nitro_attachment": 0, "hybridisation": 0}
    sub_claimed = nitro_claimed = sat_checked = 0
    for r in results:
        sub_claimed += len([s for s in r["substitution_claimed"] if s in
                            {label for _, label in SUBSTITUTION_PATTERNS}])
        nitro_claimed += len(r["nitro_claimed"])
        sat_checked += int(r["saturated_checked"])
        for m in r["mismatches"]:
            by_dim[m["dimension"]] += 1

    final_slugs = {
        r["slug"]
        for r in csv.DictReader((SAMPLES / "final" / "CANDIDATES.tsv").open(encoding="utf-8"), delimiter="\t")
    }
    regressions = []
    for r in contradictions:
        for m in r["mismatches"]:
            if m["dimension"] in ("nitro_attachment", "hybridisation"):
                regressions.append((r["scope"], r["slug"], m["dimension"], m["expected"], m["got"]))
            elif m["dimension"] == "substitution" and (
                r["slug"] in final_slugs or (r["scope"], r["slug"]) not in KNOWN_SUBSTITUTION_MISMATCHES
            ):
                regressions.append((r["scope"], r["slug"], m["dimension"], m["expected"], m["got"]))
    return {
        "total": len(results),
        "contradictions": contradictions,
        "by_dim": by_dim,
        "sub_claimed": sub_claimed,
        "sub_correct": sub_claimed - by_dim["substitution"],
        "nitro_claimed": nitro_claimed,
        "nitro_correct": nitro_claimed - by_dim["nitro_attachment"],
        "sat_checked": sat_checked,
        "sat_clean": sat_checked - by_dim["hybridisation"],
        "regressions": regressions,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any wording mismatch is found.")
    args = ap.parse_args()

    results = scan_structural_wording()
    summary = summarize_wording(results)
    contradictions = summary["contradictions"]
    by_dim = summary["by_dim"]

    print("=== structural wording audit ===")
    print(f"  spectra audited                : {summary['total']}")
    print(f"  spectra with wording mismatch  : {len(contradictions)}")
    print(f"  substitution wording           : {summary['sub_correct']} / {summary['sub_claimed']} correct ({by_dim['substitution']} mismatches)")
    print(f"  nitro attachment wording       : {summary['nitro_correct']} / {summary['nitro_claimed']} correct ({by_dim['nitro_attachment']} mismatches)")
    print(f"  hybridisation (saturated)      : {summary['sat_clean']} / {summary['sat_checked']} clean ({by_dim['hybridisation']} false high)")
    print(f"  regressions vs R9 baseline     : {len(summary['regressions'])}")
    for r in contradictions:
        desc = "; ".join(f"{m['dimension']}: expected {m['expected']} got {m['got']} [{m['confidence']}]"
                         for m in r["mismatches"])
        print(f"  MISMATCH {r['scope']:7s} {r['slug']:32s} {desc}")

    out = SAMPLES / "structural-wording-audit.json"
    out.write_text(json.dumps({"rows": results, "contradictions": contradictions, "by_dimension": by_dim,
                               "summary": {k: v for k, v in summary.items() if k != "contradictions"}},
                              indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"  written: {out}")
    if args.strict:
        return int(bool(contradictions))
    return int(bool(summary["regressions"]))


if __name__ == "__main__":
    raise SystemExit(main())
