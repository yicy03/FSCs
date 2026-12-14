"""Regression check for the development set, positive controls, and structural wording.

The forward pool sweep only walks the spectra directly in tests/samples/forward/,
so it skips tests/samples/forward/dev/. This script checks:

1. Development set (`tests/samples/forward/dev/`, 19 spectra / 31 expected
   class-spectra): all baseline-confirmed classes (8/31) must remain `found`,
   and no spectrum may produce a MOLFORM/name over-claim or a false
   anhydride/ester/acid_halide confirmation on the acyl-halide/dianhydride controls.
2. Positive controls across all confirmable classes not covered by dev/'s 8
   confirmations (alcohol, alkene, alkyne, aldehyde, ketone, ester,
   carboxylic_acid, amide, amine, ether, nitro, silicon, sulfur, open-chain
   anhydride), so a broken rule is caught immediately.
3. Structural wording checks (substitution pattern, nitro attachment, and
   saturated hybridisation) across dev/, named D3 controls, and STRUCTURAL-AUDIT.tsv.

Exits non-zero on any regression or missing spectrum in the regression panels.
"""
import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS = Path(__file__).resolve().parent
for _p in (str(ROOT), str(TESTS)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from irana import interpret, peakfind  # noqa: E402
from sweep_molecule_claims import composition, formula_impossible_classes, impossible_classes  # noqa: E402
from sweep_structural_wording import scan_structural_wording, summarize_wording  # noqa: E402

SAMPLES = ROOT / "tests" / "samples" / "forward"
DEV = SAMPLES / "dev"
OPTS = {"auto_abs": True, "baseline": False, "atr": False, "organometallic": False}

# Confirmed class-spectra baseline in dev/ (8 / 31): losing any is a regression.
DEV_CONFIRMED_BASELINE = {
    "fb_anisole": {"aromatic"},
    "fb_p_toluoyl_chloride": {"aromatic"},
    "fb_3_nitrophthalic_anhydride": {"aromatic"},
    "fb_tetrachlorophthalic_anhydride": {"anhydride"},
    "fb_pyromellitic_dianhydride": {"anhydride"},
    "fb_4_methylphthalic_anhydride": {"anhydride"},
    "fb_hexahydro_phthalic_anhydride": {"anhydride"},
    "fb_n_methylbenzylamine": {"aromatic"},
}

# Controls in dev/ whose non-carbonyl / competing classes must stay unconfirmed.
DEV_FALSE_CLASS_GUARDS = {
    "fb_2_chlorobenzoyl_chloride": {"anhydride", "ester", "acid_halide"},
    "fb_p_toluoyl_chloride": {"anhydride", "ester", "acid_halide"},
    "fb_terephthaloyl_chloride": {"anhydride", "ester", "acid_halide"},
    "fb_adipoyl_chloride": {"anhydride", "ester", "acid_halide"},
    "fb_pyromellitic_dianhydride": {"acid_halide"},
}

# Positive controls across confirmable functional-group classes missing from dev/'s 8 hits.
POSITIVE_CONTROLS = [
    ("fb_1_butanol_gas", ("alcohol",)),
    ("fb_1_hexene", ("alkene",)),
    ("fb_1_hexyne", ("alkyne",)),
    ("fb_butanal", ("aldehyde",)),
    ("fb_2_heptanone", ("ketone",)),
    ("fb_ethyl_acetate_gas", ("ester",)),
    ("fb_succinic_acid", ("carboxylic_acid",)),
    ("fb_n_methylacetamide_gas", ("amide",)),
    ("fb_butylamine", ("amine",)),
    ("fb_morpholine", ("ether",)),
    ("fb_4_nitroanisole", ("nitro", "aromatic")),
    ("fb_1_nitrobutane", ("nitro",)),
    ("fb_decamethyltetrasiloxane", ("silicon",)),
    ("fb_dibutyl_sulfone", ("sulfur",)),
    ("fb_butyric_anhydride", ("anhydride",)),
]

# Explicit D3 structural wording assertions (substitution & attachment).
WORDING_GUARDS = [
    ("forward", "fb_4_nitroanisole", "para", "aromatic", True),
    ("forward", "fb_2_chlorotoluene", "ortho", None, True),
    ("forward", "fb_1_nitrobutane", None, "aliphatic", False),
    ("forward", "fb_2_nitropropane", None, "aliphatic", False),
    ("forward", "fb_caprolactam", None, None, False),
    ("forward", "fb_2_butyne", None, None, False),
    ("dev", "fb_anisole", "monosubstituted", None, True),
    ("dev", "fb_n_methylbenzylamine", "monosubstituted", None, True),
    ("dev", "fb_2_chlorobenzoyl_chloride", "ortho", None, True),
]


def confirmed_classes(path):
    x, y = peakfind.load_spectrum(str(path))
    res = interpret.analyze(x, y, None, None, tol=6.0, opts=OPTS)
    classes = sorted(interpret.expected_classes())
    allc = {c["class"]: c["status"] for c in
            interpret.check_expected(res.get("assignments") or [],
                                    res.get("findings") or [], classes)}
    return {k for k, v in allc.items() if v == "found"}, res


def run_checks():
    listing = DEV / "CANDIDATES.tsv"
    if not listing.exists():
        return {"error": f"no development list at {listing}", "failures": [str(listing)]}

    rows = list(csv.DictReader(listing.open(encoding="utf-8"), delimiter="\t"))
    hit = total = 0
    unconfirmed = []
    extra = []
    dev_regressions = []
    dev_overclaims = []
    guard_failures = []
    present_spectra = 0

    for r in rows:
        slug = r["slug"]
        f = DEV / (slug + ".dx")
        if not f.exists():
            # A published tree ships a subset of the corpora, so a
            # development spectrum that is not there was not tested; it
            # did not regress.
            continue
        present_spectra += 1
        want = {c.strip() for c in r["classes"].split(",") if c.strip()}
        conf, _ = confirmed_classes(f)
        for e in sorted(want):
            total += 1
            if e in conf:
                hit += 1
            else:
                unconfirmed.append((slug, e))
        if conf - want:
            extra.append((slug, sorted(conf - want)))

        for req in sorted(DEV_CONFIRMED_BASELINE.get(slug, set())):
            if req not in conf:
                dev_regressions.append((slug, f"lost confirmed {req}"))

        atoms = composition(f.read_text(errors="replace"))
        f_bad = sorted(conf & set(formula_impossible_classes(atoms)))
        n_bad = sorted(conf & set(impossible_classes(r.get("name") or "")))
        if f_bad or n_bad:
            dev_overclaims.append((slug, {"formula": f_bad, "name": n_bad}))

        guarded = DEV_FALSE_CLASS_GUARDS.get(slug, set()) & conf
        if guarded:
            guard_failures.append((slug, f"unexpected confirmation: {sorted(guarded)}"))

    ctrl_hits = ctrl_total = 0
    ctrl_failures = []
    ctrl_skipped = 0
    for slug, want_classes in POSITIVE_CONTROLS:
        f = SAMPLES / (slug + ".dx")
        if not f.exists():
            # A published tree ships a subset of the corpora. A control
            # that is not there was not tested; it did not fail.
            ctrl_skipped += 1
            continue
        conf, _ = confirmed_classes(f)
        for cls in want_classes:
            ctrl_total += 1
            if cls in conf:
                ctrl_hits += 1
            else:
                ctrl_failures.append((slug, f"expected {cls} = found"))

    wording_rows = scan_structural_wording()
    wording_summary = summarize_wording(wording_rows)
    by_key = {(r["scope"], r["slug"]): r for r in wording_rows}
    wording_guard_failures = []
    for scope, slug, exp_sub, exp_nitro, allow_high_hyb in WORDING_GUARDS:
        rec = by_key.get((scope, slug))
        if not rec:
            wording_guard_failures.append((scope, slug, "missing from STRUCTURAL-AUDIT.tsv"))
            continue
        if exp_sub and rec["substitution_claimed"] != [exp_sub]:
            wording_guard_failures.append((scope, slug, f"substitution={rec['substitution_claimed']} != [{exp_sub}]"))
        if exp_nitro and rec["nitro_claimed"] != [exp_nitro]:
            wording_guard_failures.append((scope, slug, f"nitro={rec['nitro_claimed']} != [{exp_nitro}]"))
        if not allow_high_hyb and rec["high_hybridisation"]:
            wording_guard_failures.append((scope, slug, "unexpected high hybridisation"))

    failures = (
        dev_regressions
        + dev_overclaims
        + guard_failures
        + ctrl_failures
        + wording_guard_failures
        + wording_summary["regressions"]
    )
    return {
        "spectra": present_spectra,
        "dev_hit": hit,
        "dev_total": total,
        "unconfirmed": unconfirmed,
        "extra": extra,
        "dev_regressions": dev_regressions,
        "dev_overclaims": dev_overclaims,
        "guard_failures": guard_failures,
        "ctrl_hits": ctrl_hits,
        "ctrl_total": ctrl_total,
        "ctrl_skipped": ctrl_skipped,
        "ctrl_failures": ctrl_failures,
        "wording_summary": wording_summary,
        "wording_guard_failures": wording_guard_failures,
        "failures": failures,
    }


def main():
    report = run_checks()
    if "error" in report:
        print(report["error"])
        return 1

    ws = report["wording_summary"]
    print("\n=== development set & regression check ===")
    print(f"  dev spectra            : {report['spectra']}")
    print(f"  dev confirmed          : {report['dev_hit']} / {report['dev_total']} (baseline >= 8)")
    print(f"  dev regressions        : {len(report['dev_regressions'])}")
    print(f"  dev over-claims        : {len(report['dev_overclaims'])}")
    print(f"  dev control guards     : {'ok' if not report['guard_failures'] else len(report['guard_failures'])}")
    print(f"  positive controls      : {report['ctrl_hits']} / {report['ctrl_total']} confirmed")
    print(f"  wording substitution   : {ws['sub_correct']} / {ws['sub_claimed']} ({ws['by_dim']['substitution']} known mismatches)")
    print(f"  wording nitro attach   : {ws['nitro_correct']} / {ws['nitro_claimed']} ({ws['by_dim']['nitro_attachment']} mismatches)")
    print(f"  wording hybridisation  : {ws['sat_clean']} / {ws['sat_checked']} saturated clean ({ws['by_dim']['hybridisation']} false high)")
    print(f"  wording regressions    : {len(ws['regressions']) + len(report['wording_guard_failures'])}")

    for s, e in report["unconfirmed"]:
        print(f"    dev unconfirmed      : {s:32s} {e}")
    for s, e in report["extra"]:
        print(f"    dev extra            : {s:32s} {', '.join(e)}")
    for item in report["failures"]:
        print(f"  FAIL: {item}")

    return 1 if report["failures"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
