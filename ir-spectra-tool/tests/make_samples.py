#!/usr/bin/env python3
"""Build synthetic test spectra that mimic the book's worked examples.

Each spectrum is generated as a sum of Gaussian bands at the positions the book
gives in its Chapter 15 answer key, with the stated relative intensities.
"""
import os

import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples")
os.makedirs(OUT, exist_ok=True)

X = np.arange(4000, 399, -1.0)


def lorentz(x, x0, gamma):
    return gamma ** 2 / ((x - x0) ** 2 + gamma ** 2)


def spectrum(bands, baseline=0.02, gamma=6.0):
    """bands: list of (wavenumber, relative height)."""
    y = np.full_like(X, baseline)
    for x0, h in bands:
        y = y + h * lorentz(X, x0, gamma)
    return X, y


def write_dx(path, x, y, title="synthetic"):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("##TITLE=%s\n" % title)
        fh.write("##JCAMP-DX=4.24\n")
        fh.write("##DATA TYPE=INFRARED SPECTRUM\n")
        fh.write("##FIRSTX=%.1f\n" % x[0])
        fh.write("##LASTX=%.1f\n" % x[-1])
        fh.write("##XFACT=1\n##YFACT=1\n##DELTAX=1\n")
        fh.write("##XYDATA=(X++(Y..Y))\n")
        for a, b in zip(x, y):
            fh.write("%.1f, %.6f\n" % (a, b))


def write_csv(path, x, y):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("wavenumber,absorbance\n")
        for a, b in zip(x, y):
            fh.write("%.1f,%.6f\n" % (a, b))


# 1-hexene (Ch. 15 Exercise 1, curve 9C): vinyl group + sp3 chain
hexene = [
    (3084, 0.45), (3000, 0.20), (1825, 0.10), (1647, 0.70),
    (1463, 0.85), (1443, 0.60), (1385, 0.45), (994, 0.75), (910, 0.80),
]
x, y = spectrum(hexene)
write_dx(os.path.join(OUT, "1-hexene.dx"), x, y, "1-hexene (Ch.15 Ex.1 curve 9C)")

# N-methylhexanamide (Ch. 15 Exercise 17): secondary amide
amide = [
    (3300, 0.55), (1650, 0.80), (1570, 0.75), (1465, 0.60),
    (1375, 0.45), (1270, 0.25),
]
x, y = spectrum(amide)
write_dx(os.path.join(OUT, "n-methylhexanamide.dx"), x, y,
         "N-methylhexanamide (Ch.15 Ex.17 curve 7-A)")

# n-hexyl acetate: aliphatic ester
ester = [
    (2960, 0.70), (2875, 0.65), (1740, 0.95), (1242, 0.90),
    (1044, 0.55), (1370, 0.40),
]
x, y = spectrum(ester)
write_csv(os.path.join(OUT, "hexyl-acetate.csv"), x, y)

# p-nitrotoluene (Ch. 9): aromatic nitro
nitro = [
    (3100, 0.15), (2940, 0.45), (2870, 0.42), (1600, 0.55),
    (1515, 0.85), (1300, 0.80), (840, 0.50),
]
x, y = spectrum(nitro)
write_dx(os.path.join(OUT, "p-nitrotoluene.dx"), x, y, "p-nitrotoluene (Ch.9 example)")

# alpha-methylstyrene (Ch. 15 answer to Fig. 5.30): vinylidene + monosubstituted arene
ams = [
    (3070, 0.35), (2970, 0.40), (1630, 0.70), (1600, 0.55), (1575, 0.40),
    (1495, 0.45), (1445, 0.60), (1378, 0.45), (995, 0.50), (895, 0.85),
    (765, 0.80), (705, 0.70),
]
x, y = spectrum(ams)
write_dx(os.path.join(OUT, "alpha-methylstyrene.dx"), x, y,
         "alpha-methylstyrene (Ch.15 answer to Fig. 5.30)")

print("wrote samples to", OUT)
for f in sorted(os.listdir(OUT)):
    print("   ", f, os.path.getsize(os.path.join(OUT, f)), "bytes")
