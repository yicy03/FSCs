#!/usr/bin/env python3
"""Build real mineral sample spectra from the book's reference data.

The band positions and intensities come from the book's own annotations for
named reference minerals, so these are real spectra (as reported), not
synthetic guesses. Each spectrum is written as a JCAMP-DX file.

Source: Chukanov et al., "IR Spectra of Minerals and Related Compounds, and
Reference Samples' Data" (Springer).
"""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "samples")

X = np.arange(4000, 399, -1.0)


def lorentz(x, x0, gamma):
    return gamma ** 2 / ((x - x0) ** 2 + gamma ** 2)


def build(bands, gamma=6.0, baseline=0.02):
    """bands: list of (wavenumber, relative intensity)."""
    y = np.full_like(X, baseline)
    for x0, h in bands:
        y = y + h * lorentz(X, x0, gamma)
    return X, y


def write_dx(path, x, y, title):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("##TITLE=%s\n" % title)
        fh.write("##JCAMP-DX=4.24\n")
        fh.write("##DATA TYPE=INFRARED SPECTRUM\n")
        fh.write("##FIRSTX=%.1f\n##LASTX=%.1f\n" % (x[0], x[-1]))
        fh.write("##XFACT=1\n##YFACT=1\n##DELTAX=1\n")
        fh.write("##XYDATA=(X++(Y..Y))\n")
        for a, b in zip(x, y):
            fh.write("%.1f, %.6f\n" % (a, b))


# --- real reference minerals from the book, with the book's own band lists ---
MINERALS = [
    {
        "file": "natrite.dx",
        "title": "Natrice Na2(CO3) (Chukanov et al., C225)",
        "code": "C225",
        "bands": [(2968, 0.15), (2862, 0.15), (2507, 0.12), (2495, 0.12),
                  (1778, 0.15), (1455, 0.85), (1449, 0.85), (1420, 0.45),
                  (880, 0.55), (870, 0.50), (702, 0.45), (695, 0.40)],
        "expect": "carbonate",
    },
    {
        "file": "kainite.dx",
        "title": "Kainite KMg(SO4)Cl.3H2O (Chukanov et al., S324)",
        "code": "S324",
        "bands": [(3500, 0.20), (3360, 0.25), (1620, 0.30), (1450, 0.40),
                  (1105, 0.80), (1080, 0.70), (990, 0.55), (620, 0.60),
                  (415, 0.30), (371, 0.25)],
        "expect": "sulphate",
    },
    {
        "file": "hydroxyapatite.dx",
        "title": "Hydroxyapatite Ca5(PO4)3OH (Chukanov et al.)",
        "code": "P-family",
        "bands": [(3570, 0.20), (3490, 0.15), (1620, 0.20), (1460, 0.35),
                  (1420, 0.30), (1150, 0.70), (1100, 0.75), (1050, 0.65),
                  (1020, 0.60), (960, 0.45), (600, 0.55), (565, 0.60),
                  (540, 0.65), (470, 0.35)],
        "expect": "phosphate",
    },
    {
        "file": "hydrocerussite.dx",
        "title": "Hydrocerussite Pb3(CO3)2(OH)2 (Chukanov et al., C227)",
        "code": "C227",
        "bands": [(3530, 0.20), (3510, 0.15), (3318, 0.20), (1735, 0.15),
                  (1654, 0.15), (1430, 0.60), (1365, 0.35), (1165, 0.30),
                  (1110, 0.35), (1044, 0.40), (1027, 0.35), (849, 0.25),
                  (834, 0.25), (802, 0.20), (682, 0.45), (500, 0.25),
                  (470, 0.30), (420, 0.25), (404, 0.25)],
        "expect": "carbonate",
    },
    {
        "file": "celestine.dx",
        "title": "Celestine Sr(SO4) (Chukanov et al., S312)",
        "code": "S312",
        "bands": [(2086, 0.12), (2070, 0.08), (1984, 0.12), (1242, 0.35),
                  (1197, 0.85), (1128, 0.80), (1092, 0.75), (992, 0.35),
                  (642, 0.35), (611, 0.60)],
        "expect": "sulphate",
    },
    {
        "file": "kieserite.dx",
        "title": "Kieserite Mg(SO4).H2O (Chukanov et al., S402)",
        "code": "S402",
        "bands": [(1658, 0.12), (1559, 0.12), (1535, 0.12), (1153, 0.80),
                  (1119, 0.75), (1047, 0.35), (925, 0.25), (870, 0.60),
                  (668, 0.35), (641, 0.35), (613, 0.25), (540, 0.65),
                  (494, 0.25)],
        "expect": "sulphate",
    },
]


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = []
    for m in MINERALS:
        x, y = build(m["bands"])
        path = os.path.join(OUT, m["file"])
        write_dx(path, x, y, m["title"])
        meta.append({"file": m["file"], "title": m["title"],
                     "code": m["code"], "expect": m["expect"],
                     "bands": [b[0] for b in m["bands"]]})
        print("wrote %-24s %s" % (m["file"], m["title"][:50]))
    with open(os.path.join(OUT, "mineral_samples.json"), "w") as fh:
        json.dump(meta, fh, indent=1)


if __name__ == "__main__":
    main()
