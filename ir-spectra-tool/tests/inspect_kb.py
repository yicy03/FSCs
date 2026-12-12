#!/usr/bin/env python3
"""One diagnostic tool for the IRANA knowledge base and engine.

Everything the KB work needs to answer "why did the tool read that
band the way it did", in one place:

    python3.12 tests/inspect_kb.py groups <group> [<group> ...]
        the ranges of a group: window, tolerance, partner, strength
        floor, shape rule, exclusion

    python3.12 tests/inspect_kb.py band <spectrum> <wavenumber> [group]
        every candidate for a band, with the score, the rank key and
        whether it is supported - and WHY

    python3.12 tests/inspect_kb.py group <spectrum> <wavenumber> <group>
        trace one group at one band: the partner windows, the floors
        and the exclusions, and what each one found

    python3.12 tests/inspect_kb.py read <spectrum> [lo] [hi]
        what the tool commits for a spectrum, band by band

    python3.12 tests/inspect_kb.py limits
        for every case the expanded NIST suite checks, the band's
        measured height, how far it stands above the noise, and how
        many bands the spectrum has - so a LIMIT can be told from a
        DEFECT

The spectrum is a name in tests/samples/nist/ (a .dx file) or in
tests/samples/ (a .csv file).
"""
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from irana import interpret, knowledge as kb, peakfind      # noqa: E402

SAMPLES = os.path.join(ROOT, "tests", "samples")
NIST = os.path.join(SAMPLES, "nist")


def find_sample(slug):
    for path in (os.path.join(NIST, slug + ".dx"),
                 os.path.join(SAMPLES, slug + ".dx"),
                 os.path.join(SAMPLES, slug + ".csv")):
        if os.path.exists(path):
            return path
    return None


def load(slug):
    path = find_sample(slug)
    if path is None:
        raise SystemExit("no sample named %s" % slug)
    x, y = peakfind.load_spectrum(path)
    return x, y, path


def show_groups(names):
    for name in names:
        for group in kb.GROUPS:
            if group["id"] != name:
                continue
            print("### %s | %s | commonness %s"
                  % (group["id"], group["name"], group.get("commonness")))
            for i, r in enumerate(group["ranges"]):
                bits = []
                if r.get("requires"):
                    bits.append("partner %s" % r["requires"])
                if r.get("requires_min_relative"):
                    bits.append("partner>=%s" % r["requires_min_relative"])
                if r.get("min_relative"):
                    bits.append("band>=%s" % r["min_relative"])
                if r.get("max_relative"):
                    bits.append("band<=%s" % r["max_relative"])
                if r.get("max_width"):
                    bits.append("width<=%s" % r["max_width"])
                if r.get("require_shape"):
                    bits.append("shape=%s" % r["require_shape"])
                if r.get("region"):
                    bits.append("REGION")
                if r.get("tentative"):
                    bits.append("tentative")
                ex = r.get("exclude_signature")
                if ex:
                    bits.append("excluded by %s %s"
                                % (ex.get("name"), ex.get("bands")))
                print("  [%d] %d-%d tol=%s int=%s  %s"
                      % (i, r["lo"], r["hi"], r.get("tolerance"),
                         r.get("intensity"), "; ".join(bits)))
                if r.get("note"):
                    print("      %s" % r["note"][:150])


def show_band(slug, wn, want=None):
    x, y, path = load(slug)
    pk = peakfind.find_peaks(x, y)
    rels = {p["wavenumber"]: p.get("relative", 1.0) for p in pk}
    wns = [p["wavenumber"] for p in pk]
    print("=== %s at %.1f cm^-1 (rel %s) ==="
          % (slug, wn, rels.get(wn)))
    for hit in kb.lookup(wn, spectrum="ir", wavenumbers=wns, relatives=rels):
        gid = hit["group"]["id"]
        if gid.startswith("anion_") or (want and gid != want):
            continue
        r = hit["range"]
        strength = kb.intensity_rank(r.get("ir", r.get("intensity")))
        paired = hit["supported"] and bool(r.get("requires"))
        key = (hit["broad"], not paired, hit["score"], hit["distance"],
               -(strength if strength is not None else -1))
        print("   %-22s score %9.1f broad=%-5s supported=%-5s "
              "range %d-%d tol=%s"
              % (gid, hit["score"], hit["broad"], hit["supported"],
                 r["lo"], r["hi"], r.get("tolerance")))
        print("      rank key %s" % (key,))


def show_group(slug, wn, group):
    x, y, path = load(slug)
    pk = peakfind.find_peaks(x, y)
    rels = {p["wavenumber"]: p.get("relative", 1.0) for p in pk}
    others = [p["wavenumber"] for p in pk if p["wavenumber"] != wn]
    for g in kb.GROUPS:
        if g["id"] != group:
            continue
        for i, band in enumerate(g["ranges"]):
            lo, hi = sorted((band["lo"], band["hi"]))
            tol = band.get("tolerance", 0)
            if not lo - tol <= wn <= hi + tol:
                continue
            print("range %d: %d-%d tol=%s" % (i, band["lo"], band["hi"], tol))
            windows = band.get("requires") or []
            usable = [[v for v in others if min(p) <= v <= max(p)]
                      for p in windows]
            print("   partner windows %s -> usable %s"
                  % (windows, usable))
            floor = band.get("requires_min_relative")
            if floor:
                filtered = [[v for v in row
                             if (rels.get(v) is None or rels.get(v) >= floor)]
                            for row in usable]
                print("   partner floor %s -> %s -> distinct %s"
                      % (floor, filtered, kb.distinct_matches(filtered)))
            print("   distinct(usable) = %s" % kb.distinct_matches(usable))
            for label, ex in (("range", band.get("exclude_signature")),
                              ("group", g.get("exclude_signature"))):
                if not ex:
                    continue
                for w in ex.get("bands", []):
                    lo2, hi2 = min(w), max(w)
                    hits = [v for v in others if lo2 - 12 <= v <= hi2 + 12]
                    print("   %s exclusion %s (%s) hits %s"
                          % (label, w, ex.get("min_relative"), hits))


def show_read(slug, lo, hi):
    x, y, path = load(slug)
    res = interpret.analyze(x, y)
    print("=== %s (%s) ===" % (slug, os.path.basename(path)))
    for a in res["assignments"]:
        if not (lo <= a["wavenumber"] <= hi):
            continue
        names = [c["group_id"] for c in a["candidates"]
                 if not c["group_id"].startswith("anion_")]
        rel = [c["group_id"] for c in a["candidates"]
               if not c["broad"] and not c["group_id"].startswith("anion_")]
        print("   %8.1f rel %5.3f  %-52s committed %s"
              % (a["wavenumber"], a["relative"], ", ".join(names[:5]), rel))


def show_limits():
    cases = [
        ("acetonitrile", "isocyanate", 2200, 2350),
        ("acrylic_acid", "carbonyl", 1650, 1780),
        ("benzonitrile", "nitrile", 2180, 2280),
        ("cyclohexanol", "oh_stretch", 3550, 3700),
        ("dimethylamine", "nh_stretch", 3200, 3450),
        ("dimethylformamide", "amide_I", 1650, 1730),
        ("hexanal", "aldehyde_CH", 2700, 2870),
        ("methyl_benzoate", "ester_co", 1150, 1300),
        ("methylamine", "nh_stretch", 3300, 3420),
        ("nitromethane", "nitro_asym", 1500, 1620),
        ("thiophene", "arom_ring", 1400, 1620),
    ]
    print("%-20s %-14s %8s %7s %8s %6s" % (
        "compound", "want", "band", "rel", "noise_x", "bands"))
    for slug, want, lo, hi in cases:
        path = find_sample(slug)
        if path is None:
            print("%-20s MISSING" % slug)
            continue
        x, y = peakfind.load_spectrum(path)
        pk = peakfind.find_peaks(x, y)
        res = interpret.analyze(x, y)
        best = None
        for a in res["assignments"]:
            if not (lo <= a["wavenumber"] <= hi):
                continue
            for c in a["candidates"]:
                if c["group_id"] == want:
                    if best is None or a["relative"] > best[1]:
                        best = (a["wavenumber"], a["relative"],
                                a.get("noise_multiple"))
        if best is None:
            print("%-20s %-14s   (no band in %d-%d)" % (slug, want, lo, hi))
            continue
        print("%-20s %-14s %8.1f %7.3f %8s %6d" % (
            slug, want, best[0], best[1],
            ("%.0f" % best[2]) if best[2] else "-", len(pk)))


def show_shape(slug, lo, hi):
    """The measured shape of every band in a window."""
    x, y, path = load(slug)
    res = interpret.analyze(x, y)
    print("=== %s %d-%d ===" % (slug, lo, hi))
    for a in res["assignments"]:
        if not (lo <= a["wavenumber"] <= hi):
            continue
        shape = a.get("shape") or {}
        print("   %8.1f rel %5.3f  width %-7s %-6s  noise_x %s"
              % (a["wavenumber"], a["relative"], shape.get("width"),
                 shape.get("shape"), a.get("noise_multiple")))


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return
    command = sys.argv[1]
    args = sys.argv[2:]
    if command == "groups":
        show_groups(args)
    elif command == "band":
        want = args[2] if len(args) > 2 else None
        show_band(args[0], float(args[1]), want)
    elif command == "group":
        show_group(args[0], float(args[1]), args[2])
    elif command == "read":
        lo = float(args[1]) if len(args) > 1 else 0
        hi = float(args[2]) if len(args) > 2 else 9999
        show_read(args[0], lo, hi)
    elif command == "limits":
        show_limits()
    elif command == "shape":
        show_shape(args[0], float(args[1]), float(args[2]))
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
