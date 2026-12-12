#!/usr/bin/env python3
"""Choose the peak-finder's floors by MEASUREMENT, not by taste.

The floors are currently

    min_intensity = yp.min() + max(3*noise, 0.012*span)
    prominence    =              max(3*noise, 0.015*span)

The span term says: a band must be this big compared with the
spectrum's STRONGEST band.  For the NIST benzene vapour that is fatal:
its 673.9 cm^-1 band is at 1.43e-2 and the aromatic ring bands near
1500 are at 1.07e-4 - a hundredth of the span - so the whole ring
disappears and the tool cannot see an aromatic ring in benzene at all.

This measures, for each candidate floor, how many of the bands the
COMPOUND'S CHEMISTRY requires are found, and how many extra bands
appear in the spectra where extra bands are junk.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import numpy as np                       # noqa: E402
from scipy.signal import find_peaks as sp   # noqa: E402
from irana import peakfind               # noqa: E402

SAMPLES = os.path.join(ROOT, "tests", "samples", "nist")

# the bands the chemistry REQUIRES, and the ones that are junk
REQUIRED = {
    "benzene": [(1580, 1620), (1480, 1520), (1440, 1470)],
    "toluene": [(1580, 1620), (1480, 1520)],
    "pyridine": [(1580, 1620), (1470, 1500), (1430, 1450)],
    "acetonitrile": [(2230, 2310), (1420, 1470)],
    "benzonitrile": [(2200, 2260), (1580, 1620)],
    "acetone": [(1700, 1730)],
    "chloroform": [(660, 690), (750, 790), (2990, 3050)],
    "benzaldehyde": [(1680, 1720), (2690, 2850)],
    "methylamine": [(3300, 3420)],
    "formic_acid": [(1690, 1730)],
    "phenol": [(3600, 3660), (1500, 1600)],
    "ethanol": [(3300, 3500)],
    "acetanilide": [(1620, 1660), (1530, 1580)],
}
JUNK = ["natrite", "celestine", "kainite", "hydroxyapatite", "natrite"]


def analyse(path, min_noise, min_frac, prom_noise, prom_frac):
    x, y = peakfind.load_spectrum(path)
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    o = peakfind.detect_orientation(y)
    yp = peakfind._as_peaks_up(y, o)
    noise = peakfind._estimate_noise(yp)
    span = float(np.max(yp) - np.min(yp)) or 1.0
    mi = float(yp.min()) + max(min_noise * noise, min_frac * span)
    prom = max(prom_noise * noise, prom_frac * span)
    idx, props = sp(yp, height=mi, prominence=(None, None))
    return [(float(x[i]), float(props["prominences"][k]))
            for k, i in enumerate(idx) if props["prominences"][k] >= prom]


def main():
    print("%-36s %-7s %-8s %-7s" % ("floor", "found", "missed", "junk"))
    for min_noise, min_frac, prom_noise, prom_frac in [
            (3.0, 0.012, 3.0, 0.015),
            (3.0, 0.012, 3.0, 0.004),
            (4.0, 0.004, 4.0, 0.004),
            (5.0, 0.002, 5.0, 0.002),
            (6.0, 0.001, 6.0, 0.001),
            (8.0, 0.0005, 8.0, 0.0005),
    ]:
        found = missed = junk = 0
        for slug, windows in REQUIRED.items():
            path = os.path.join(SAMPLES, slug + ".dx")
            if not os.path.exists(path):
                continue
            peaks = analyse(path, min_noise, min_frac, prom_noise, prom_frac)
            for lo, hi in windows:
                if any(lo <= w <= hi for w, _p in peaks):
                    found += 1
                else:
                    missed += 1
        for slug in set(JUNK):
            path = os.path.join(SAMPLES, slug + ".dx")
            if not os.path.exists(path):
                continue
            junk += len(analyse(path, min_noise, min_frac, prom_noise, prom_frac))
        print("min=%s*noise %s*span prom=%s*noise %s*span   %-7d %-8d %-7d"
              % (min_noise, min_frac, prom_noise, prom_frac, found, missed, junk))


if __name__ == "__main__":
    main()
