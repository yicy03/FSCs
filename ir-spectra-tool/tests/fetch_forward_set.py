"""Fetch the forward blind-test spectra from NIST.

The answers (CANDIDATES.tsv) were written before this ran. The tool will
only ever see the file bytes and a class list, never the compound name.

Two problems had to be solved to make this reliable:

  - NIST rate-limits. A request that comes back empty is a FAILED request,
    not a missing spectrum. The repository's best_spectrum() treats both
    the same, so a rate-limited compound is silently reported as "no IR
    spectrum". This version distinguishes them and retries.
  - best_spectrum() walks up to 32 indices, one round trip each. Walking
    them in parallel is what triggers the rate limit, so this version keeps
    the walk sequential but parallelises ACROSS compounds only, and only
    three at a time.
"""
import csv
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT))

import fetch_nist_spectra as fetch   # noqa: E402

OUT = ROOT / "tests" / "samples" / "forward"
OUT.mkdir(parents=True, exist_ok=True)


def parse_args():
    """--out DIR   write the spectra to DIR (used for the hold-out, which
                  must live outside the repository)
       --list FILE read the candidate list from this file
       (both default to the repository's forward directory)
    """
    dest, src = OUT, OUT / "CANDIDATES.tsv"
    argv = sys.argv[1:]
    i = 0
    while i < len(argv):
        if argv[i] == "--out" and i + 1 < len(argv):
            dest = Path(argv[i + 1]).expanduser()
            i += 2
        elif argv[i] == "--list" and i + 1 < len(argv):
            src = Path(argv[i + 1]).expanduser()
            i += 2
        else:
            i += 1
    dest.mkdir(parents=True, exist_ok=True)
    return dest, src


def target_dir():
    """Where to write the spectra."""
    return parse_args()[0]

# How many index probes to try per compound. NIST lists at most a handful of
# phases per CAS; the first few carry the best data.
INDEXES = list(range(0, 12))
WORKERS = 1
RETRIES = 4


def fetch_text(cas, index):
    """Return (text, ok, not_found). ok=False means the request failed or was
    rate-limited, not that the spectrum is absent."""
    url = "%s?JCAMP=%s&Index=%d&Type=IR" % (fetch.BASE, cas, index)
    for attempt in range(RETRIES):
        time.sleep(0.35)
        text = fetch.curl(url)
        if text and "##TITLE=" in text:
            if "rate limit" in text.lower():
                time.sleep(15.0 * (attempt + 1))
                continue
            m = fetch.TITLE_RE.search(text)
            if m and "not found" in m.group(1).lower():
                return text, True, True
            return text, True, False
        time.sleep(2.0 * (attempt + 1))
    return "", False, False


def one(row):
    slug, name = row["slug"], row["name"]
    aliases = [a for a in row["aliases"].split("|") if a]
    time.sleep(0.35)
    cas = fetch.resolve(name)
    if not cas:
        return slug, name, None, "no CAS resolved", None, 0
    best = None
    failed = 0
    for index in INDEXES:
        text, ok, not_found = fetch_text(cas, index)
        if not ok:
            failed += 1
            continue
        if not_found:
            break
        m = fetch.TITLE_RE.search(text)
        if not m:
            continue
        title = m.group(1).strip()
        m2 = fetch.CASFILE_RE.search(text)
        cas_in_file = m2.group(1).strip() if m2 else ""
        digits = lambda s: __import__("re").sub(r"[^0-9]", "", s)
        if digits(cas_in_file) != digits(cas):
            continue
        if not fetch.title_matches(title, aliases):
            continue
        m3 = fetch.NPTS_RE.search(text)
        npts = int(m3.group(1)) if m3 else 0
        m4 = fetch.STATE_RE.search(text)
        state = m4.group(1).strip() if m4 else ""
        # A JCAMP entry can carry a full header and no data section: NIST
        # lists the sample and its collection but never digitised the
        # spectrum. The header alone would pass every other check and be
        # written out as if it were a usable file.
        if npts <= 0 or "##XYDATA=" not in text and "##XYPOINTS=" not in text:
            continue
        if best is None or npts > best[0]:
            best = (npts, text, title, state, index)
    if best is None:
        if failed and failed == len(INDEXES):
            reason = "request failed (%d index requests failed)" % failed
        elif failed:
            reason = "request failed (%d index requests failed)" % failed
        else:
            reason = "no IR spectrum"
        return slug, name, cas, reason, None, failed
    npts, text, title, state, index = best
    (target_dir() / (slug + ".dx")).write_text(text, encoding="utf-8")
    return slug, name, cas, state, (npts, title, state, index), failed


def main():
    dest, src = parse_args()
    cand = list(csv.DictReader(open(src, encoding="utf-8"), delimiter="\t"))
    existing = {}
    man_path = dest / "MANIFEST.tsv"
    if man_path.exists():
        for r in csv.DictReader(open(man_path, encoding="utf-8"), delimiter="\t"):
            if r.get("slug") and (dest / (r["slug"] + ".dx")).exists():
                existing[r["slug"]] = r

    rows_by_slug = dict(existing)
    fetched_ok = 0
    rejected_no_ir, rejected_req_fail = [], []
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        jobs = {pool.submit(one, c): c for c in cand}
        for job in as_completed(jobs):
            slug, name, cas, state, info, failed = job.result()
            if info is None:
                print("REJECT  %-26s %s (%s)" % (slug, name, state), flush=True)
                if "request failed" in (state or "") or "no CAS resolved" in (state or ""):
                    rejected_req_fail.append((slug, name, state))
                else:
                    rejected_no_ir.append((slug, name, state))
                continue
            npts, title, st, index = info
            fetched_ok += 1
            print("OK      %-26s %-11s idx=%-3s npts=%-6s %-26s %s"
                  % (slug, cas, index, npts, title[:26], st[:22]), flush=True)
            rows_by_slug[slug] = {"slug": slug, "name": name, "cas": cas, "index": index,
                                  "npoints": npts, "state": st, "title": title}
    rows = sorted(rows_by_slug.values(), key=lambda r: r["slug"])
    with open(man_path, "w", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["slug", "name", "cas", "index", "npoints", "state", "title"],
                           delimiter="\t", lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print("\n%d fetched ok (%d total in MANIFEST), %d no IR spectrum, %d request failed"
          % (fetched_ok, len(rows), len(rejected_no_ir), len(rejected_req_fail)))
    for r in rejected_no_ir:
        print("   no IR spectrum : %s (%s) - %s" % r)
    for r in rejected_req_fail:
        print("   request failed : %s (%s) - %s" % r)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
