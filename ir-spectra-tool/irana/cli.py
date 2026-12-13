#!/usr/bin/env python3
"""Command line interface for the IR/Raman spectrum analyzer."""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from irana import knowledge as kb          # noqa: E402
from irana import peakfind                 # noqa: E402
from irana import preprocess
from irana import interpret                # noqa: E402

BANNER = ("IRANA - IR/Raman spectrum interpreter\n"
          "Tsinghua University, Solar Energy Conversion and Storage Lab\n")


def cmd_analyze(args):
    x, y = peakfind.load_spectrum(args.spectrum)
    rx = ry = None
    if args.raman:
        rx, ry = peakfind.load_spectrum(args.raman)
    opts = {"auto_abs": not args.no_auto_abs,
            "baseline": args.baseline,
            "prominence_percent": args.prominence_percent,
            "atr": args.atr,
            "organometallic": args.organometallic,
            "expect": [name.strip() for name in (args.expect or "").split(",") if name.strip()]}
    res = interpret.analyze(x, y, rx, ry, tol=args.tolerance,
                            prominence=args.prominence, opts=opts)

    if args.json:
        print(json.dumps(res, indent=2))
        return 0

    print(BANNER)
    print("file: %s" % args.spectrum)
    if args.raman:
        print("raman: %s" % args.raman)
    print("points: %d   peaks found: %d" % (len(x), res["n_peaks"]))
    if res.get("prep_notes"):
        for note in res["prep_notes"]:
            print("preprocessing: %s" % note)
    print()

    print("=" * 78)
    print("BAND ASSIGNMENTS")
    print("=" * 78)
    for a in res["assignments"]:
        if not a["candidates"]:
            print("%8.1f cm^-1  (rel %4.2f)  -- no group frequency matches" %
                  (a["wavenumber"], a["relative"]))
            for note in a["structure_notes"]:
                print("%19s%s" % ("", note["then"]))
            continue
        primary = [c for c in a["candidates"] if not c["broad"]]
        broad = [c for c in a["candidates"] if c["broad"]]
        print("%8.1f cm^-1  (rel %4.2f)" % (a["wavenumber"], a["relative"]))
        for c in primary:
            print("      -> %-46s %s cm^-1  [%s, %s]" %
                  (c["name"][:46], c["range"], c["stated_intensity"], c["measured"]))
            if c.get("note"):
                print("         note: %s" % c["note"])
            if c.get("caution"):
                print("         CAUTION: %s" % c["caution"])
        shape = a.get("shape", {})
        if shape.get("shape") and shape["shape"] != "unknown":
            print("         shape: %s (FWHM %s cm^-1, asymmetry %s)" %
                  (shape["shape"], shape.get("width"), shape.get("asymmetry")))
        if broad:
            print("         also possible (broad ranges, not proof on their own):")
            for c in broad:
                print("           - %-44s %s cm^-1" % (c["name"][:44], c["range"]))
                if c.get("caution"):
                    print("             CAUTION: %s" % c["caution"])
        for note in a["structure_notes"]:
            print("      => %s" % note["then"])
    print()

    print("=" * 78)
    print("REGION WALKTHROUGH (high wavenumber -> low)")
    print("=" * 78)
    for r in res.get("walkthrough", []):
        print("%s  [%s]" % (r["region"], r["name"]))
        print("   %s" % r["content"])
        print("   read: %s" % r["read"])
        print("   -> %s" % r["summary"])
        for b in r["bands"]:
            names = ", ".join(b["assignments"][:3]) if b["assignments"] else "unassigned"
            print("      %8.1f cm^-1  rel %4.2f  %-9s  %s"
                  % (b["wavenumber"], b["relative"], b["shape"], names))
        print()

    print("=" * 78)
    print("STRUCTURAL FINDINGS")
    print("=" * 78)
    if not res["findings"]:
        print("(none)")
    for f in res["findings"]:
        mark = ""
        if f.get("expected") is True:
            mark = "  [expected]"
        elif f.get("expected") is False:
            mark = "  [NOT expected - please review]"
        print("[%s] (%s confidence)%s" % (f["topic"].upper(), f["confidence"], mark))
        print("    %s" % f["conclusion"])
        print()
    if res.get("expected_check"):
        print("=" * 78)
        print("EXPECTED FUNCTIONAL GROUPS (checked against the evidence)")
        print("=" * 78)
        for c in res["expected_check"]:
            print("%-34s %s" % (c["label"], c["status"].upper()))
            if c.get("conclusion"):
                print("    %s" % c["conclusion"])
            print("    needs: %s" % c["needs"])
            for text in c["findings"]:
                print("    finding: %s" % text)
            for e in c["evidence"]:
                print("    band read as this class: %8.1f cm^-1  %s"
                      % (e["wavenumber"], e["name"]))
            if c["status"] not in ("found", "possible"):
                for e in c["overlapped"]:
                    print("    frequency match only, not reliably assigned: %8.1f cm^-1  %s"
                          % (e["wavenumber"], e["name"]))
            if c["missing"]:
                print("    partner band still needed: %s cm^-1" % ", ".join(c["missing"]))
            for text in c["competing"]:
                print("    the spectrum supports instead: %s" % text)
            print()
    for n in res["raman_notes"]:
        print("[RAMAN] %s" % n)
    return 0


def cmd_lookup(args):
    hits = kb.lookup(args.wavenumber)
    # show the structured diagnostic rules whose primary band covers this position
    diags = kb.diagnostic_hits(args.wavenumber)
    if args.json:
        print(json.dumps({"hits": [{"group": h["group"]["name"],
                                    "category": h["group"].get("category"),
                                    "range": "%d-%d" % (h["range"]["lo"], h["range"]["hi"]),
                                    "intensity": h["range"].get("intensity"),
                                    "note": h["range"].get("note", ""),
                                    "source": h["group"].get("source", "")}
                                   for h in hits],
                           "diagnostics": [d["then"] for d in diags]}, indent=2))
        return 0
    print(BANNER)
    print("Bands near %d cm^-1:\n" % args.wavenumber)
    for h in hits:
        g, r = h["group"], h["range"]
        print("  %-46s %d-%d cm^-1  [%s]" % (g["name"], r["lo"], r["hi"], r.get("intensity", "")))
        if r.get("note"):
            print("      %s" % r["note"])
        if r.get("source"):
            print("      source: %s" % r["source"])
    for d in diags:
        print("  DIAGNOSTIC: %s" % d["then"])
    if not hits and not diags:
        print("  (no group frequency at this position)")
    return 0


def cmd_search(args):
    hits = kb.search(args.term)
    if args.json:
        print(json.dumps([{"id": g["id"], "name": g["name"],
                           "category": g.get("category"),
                           "ranges": ["%d-%d" % (r["lo"], r["hi"]) for r in g["ranges"]],
                           "source": g.get("source", "")} for g in hits], indent=2))
        return 0
    print(BANNER)
    if not hits:
        print("no match for %r" % args.term)
        return 1
    for g in hits:
        print("%s  [%s]  %s" % (g["name"], g.get("category", ""), g.get("source", "")))
        for r in g["ranges"]:
            print("    %d-%d cm^-1  [%s]  %s" % (r["lo"], r["hi"],
                                                  r.get("intensity", ""), r.get("note", "")))
        for rule in g.get("rules", []):
            print("    rule: %s" % rule)
        print()
    return 0


def cmd_minerals(args):
    """Identify the mineral anion family of a spectrum."""
    from irana import minerals as mineral_mod

    x, y = peakfind.load_spectrum(args.spectrum)
    processed = preprocess.preprocess(x, y)
    x, y = processed["x"], processed["y"]
    peaks = peakfind.find_peaks(x, y, orientation=processed["orientation"])
    res = mineral_mod.identify(peaks, limit=args.limit)
    print(BANNER)
    print("file: %s" % args.spectrum)
    print("peaks: %d\n" % len(peaks))
    if not res:
        print("No mineral family matched. A mineral anion is identified by a SET of")
        print("fingerprint-region bands, so a single band is never enough.")
        print("\nReference signatures:")
        for fam in sorted(mineral_mod.CLASSIFIER):
            sig = mineral_mod.signature_bands(fam, 4)
            print("  %-11s %s" % (fam, ", ".join("%d cm^-1" % b["wn"] for b in sig)))
        return 1
    print("%-14s %8s %10s  %s" % ("FAMILY", "logL", "margin", "supporting bands"))
    for r in res:
        print("%-14s %+8.2f %10.2f  %s"
              % (r["family"], r["llr"], r["pattern_margin"],
                 ", ".join(str(int(h["wn"])) for h in r["hits"][:6])))
    print()
    best = res[0]
    print("Most likely: %s" % best["name"])
    print("Reference signature for this family:")
    for b in mineral_mod.signature_bands(best["family"], 6):
        print("   %5d cm^-1  in %3.0f%% of the family  (llr %+.2f)"
              % (b["wn"], 100 * b["fraction"], b["llr"]))
    return 0


def cmd_groups(args):
    print(BANNER)
    print(kb.summary())
    return 0


def cmd_reference(args):
    """The quick-reference table: one row per band, high wavenumber first."""
    rows = kb.reference_table(args.spectrum)
    if args.json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
        return 0
    print(BANNER)
    print("%-44s %-22s %-20s %-4s %s"
          % ("group", "vibration", "range cm^-1", "key", "source"))
    print("-" * 118)
    for row in rows:
        for i, r in enumerate(row["ranges"]):
            print("%-44s %-22s %-20s %-4s %s"
                  % (row["name"][:44] if i == 0 else "",
                     row["vibration"] if i == 0 else "",
                     r["text"] + (" (region)" if r["region"] else ""),
                     r["key"] or "-",
                     r["source"]))
    print()
    print("key: S strong, M medium, W weak, B broad. A range wider than %d cm^-1 is a "
          "REGION, not a band, and cannot establish a group on its own."
          % kb.MAX_GROUP_WIDTH)
    print()
    print(kb.KB["regions"]["principle"])
    print()
    print(kb.KB["regions"]["boundary_note"])
    return 0


def cmd_serve(args):
    """Start the web interface.

    This uses irana/server.py, which serves BOTH the page and the
    /api/analyze endpoint. A plain static file server would show the page
    but every upload would fail.
    """
    from irana import server
    try:
        server.main(["--port", str(args.port), "--host", args.host])
    except KeyboardInterrupt:
        pass
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="irana", description=BANNER)
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("analyze", help="interpret a spectrum file")
    a.add_argument("spectrum")
    a.add_argument("--raman", help="optional Raman spectrum file")
    a.add_argument("--tolerance", type=float, default=6.0,
                   help="wavenumber matching tolerance in cm^-1 (default 6)")
    a.add_argument("--prominence-percent", type=float, default=0,
                   help="additional IR prominence floor, percent of processed signal span (0-100)")
    a.add_argument("--prominence", type=float, default=None,
                   help="minimum prominence above the local baseline")
    a.add_argument("--json", action="store_true")
    a.add_argument("--no-auto-abs", action="store_true",
                   help="do not convert a %%T spectrum to absorbance "
                        "(Wartewig Sec. 10.3; on by default)")
    a.add_argument("--baseline", action="store_true",
                   help="subtract the rubberband baseline "
                        "(Wartewig Sec. 10.1)")
    a.add_argument("--atr", action="store_true",
                   help="apply the ATR penetration-depth correction "
                        "(Wartewig eq. 10.14)")
    a.add_argument("--organometallic", action="store_true",
                   help="include the metal-carbonyl, M-H, pi-olefin, Cp, M-C "
                        "and M-X groups (Nakamoto Part B Ch. 2; off by default)")
    a.add_argument("--expect", default="",
                   help="comma-separated functional-group classes the sample is "
                        "said to contain, e.g. alcohol,aromatic; the tool checks "
                        "them against the evidence instead of assuming them")
    a.set_defaults(func=cmd_analyze)

    a = sub.add_parser("lookup", help="what group frequencies sit at a wavenumber")
    a.add_argument("wavenumber", type=float)
    a.add_argument("--json", action="store_true")
    a.set_defaults(func=cmd_lookup)

    a = sub.add_parser("search", help="search the group frequency database")
    a.add_argument("term")
    a.add_argument("--json", action="store_true")
    a.set_defaults(func=cmd_search)

    a = sub.add_parser("groups", help="list the whole knowledge base")
    a.set_defaults(func=cmd_groups)

    a = sub.add_parser("minerals", help="identify the mineral anion family")
    a.add_argument("spectrum")
    a.add_argument("--limit", type=int, default=4)
    a.set_defaults(func=cmd_minerals)

    a = sub.add_parser("reference", help="quick-reference table of every band range")
    a.add_argument("--spectrum", default="ir", choices=["ir", "raman"])
    a.add_argument("--json", action="store_true")
    a.set_defaults(func=cmd_reference)

    a = sub.add_parser("serve", help="serve the browser interface")
    a.add_argument("--port", type=int, default=8765)
    a.add_argument("--host", default="127.0.0.1")
    a.set_defaults(func=cmd_serve)

    args = p.parse_args(argv)
    if hasattr(args, "tolerance") and not 0 < args.tolerance <= 30:
        p.error("tolerance must be finite and in (0, 30]")
    if getattr(args, "prominence", None) is not None and not (0 <= args.prominence < float("inf")):
        p.error("prominence must be finite and nonnegative")
    if hasattr(args, "prominence_percent") and not 0 <= args.prominence_percent <= 100:
        p.error("prominence_percent must be finite and in [0, 100]")
    if hasattr(args, "limit") and args.limit <= 0:
        p.error("limit must be a positive integer")
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
