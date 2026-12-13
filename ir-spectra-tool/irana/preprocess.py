"""Spectral preprocessing, following Wartewig Ch. 10 (2003).

Three operations, each of which the book specifies exactly:

* **%T -> absorbance.** Wartewig Sec. 10.3 (p. 83) gives the conversion and
  notes that "Transmittance values below 10^-5 are set to 5 absorbance units".
  The tool therefore floors the transmittance at 1e-5 before taking the log.

* **Rubberband baseline correction.** Wartewig Sec. 10.1 (p. 76): "the
  spectrum is divided into n ranges (n being the number of baseline points)
  of equal size. In the case of absorbance spectra the minimum y-value of each
  range is determined. Connecting the minima with straight lines creates the
  baseline. Starting from 'below', a rubber band is stretched over this
  curve. The rubber band is the baseline. The baseline points that do not lie
  on the rubber band are discarded." The book defaults to 64 baseline points.

* **ATR depth-of-penetration correction.** Wartewig Sec. 10.9.3-10.9.4
  (pp. 93-94) gives the depth of penetration d_p (eq. 10.13), notes that "the
  depth of penetration is inversely proportional to the wavenumber", and
  gives the conversions "ATR = AB x/1000" (eq. 10.14) and
  "AB = ATR 1000/x" (eq. 10.15), where x is the wavenumber in cm^-1.

The processing order matters and follows the book: the spectrum is converted
to absorbance FIRST (so the baseline is fitted to an absorbance spectrum, as
Sec. 10.1 prescribes), then the baseline is subtracted, then the ATR
correction is applied to what is left.
"""
import numpy as np

from .peakfind import detect_orientation

# Wartewig Sec. 10.3: transmittance below 1e-5 is set to 5 absorbance units,
# i.e. -log10(1e-5) = 5.
MIN_TRANSMITTANCE = 1e-5


def to_absorbance(y, scale=None):
    """Convert transmittance to absorbance: A = -log10(T).

    `scale` is the transmittance in percent (100) or as a fraction (1). It is
    detected when not given.
    """
    y = np.asarray(y, float)
    if scale is None:
        scale = 100.0 if float(np.max(y)) > 2.0 else 1.0
    t = np.clip(y / scale, MIN_TRANSMITTANCE, None)
    return -np.log10(t)


def rubberband_baseline(x, y, n_points=64):
    """The lower convex hull of the band minima - the rubberband baseline.

    Wartewig Sec. 10.1: split the spectrum into `n_points` equal ranges, take
    the minimum of each, join the minima with straight lines, and stretch a
    rubber band under them. The band that touches is the baseline.

    The hull is computed in index space, which is valid here because the
    wavenumber axis is monotonic (the reader sorts it), so a hull edge in
    index space is a straight line in wavenumber space too.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    n = len(x)
    if n < 10:
        return y.copy()

    # the minima of the equal ranges (Wartewig: "the minimum y-value of each
    # range is determined")
    step = max(1, n // int(n_points))
    points = []
    for start in range(0, n, step):
        stop = min(n, start + step)
        if stop <= start:
            continue
        idx = start + int(np.argmin(y[start:stop]))
        points.append((idx, float(y[idx])))
    if not points or points[-1][0] != n - 1:
        points.append((n - 1, float(y[n - 1])))

    # lower convex hull: pop while the turn is not counter-clockwise
    hull = []
    for idx, val in points:
        while len(hull) >= 2:
            (ax, ay), (bx, by) = hull[-2], hull[-1]
            cross = (bx - ax) * (val - ay) - (by - ay) * (idx - ax)
            if cross <= 0:
                hull.pop()
            else:
                break
        hull.append((idx, val))

    # the baseline under every point
    baseline = np.empty(n, float)
    h = 0
    for i in range(n):
        while h + 1 < len(hull) - 1 and hull[h + 1][0] < i:
            h += 1
        (ax, ay) = hull[h]
        (bx, by) = hull[min(h + 1, len(hull) - 1)]
        if bx == ax:
            baseline[i] = ay
        else:
            baseline[i] = ay + (by - ay) * (i - ax) / (bx - ax)
    return baseline


def correct_baseline(x, y, n_points=64):
    """Subtract the rubberband baseline. Returns the corrected spectrum."""
    y = np.asarray(y, float)
    return y - rubberband_baseline(x, y, n_points)


def correct_atr(x, y):
    """ATR penetration-depth correction.

    Wartewig eq. 10.14: ATR = AB * x/1000, where x is the wavenumber in
    cm^-1. The depth of penetration is inversely proportional to the
    wavenumber, so the absorbance measured at low wavenumber sampled a deeper
    layer and must be scaled down; the correction multiplies the absorbance
    by the wavenumber in units of 1000 cm^-1.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    return y * (x / 1000.0)


def preprocess(x, y, opts=None):
    """Apply the enabled preprocessing steps and report what was done.

    Returns {"x", "y", "orientation", "notes"}.
    """
    opts = opts or {}
    orientation = detect_orientation(y)
    dispersion = getattr(y, "dispersion", False)
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    notes = []

    if dispersion:
        if opts.get("auto_abs", True):
            y = np.max(y) - y if orientation == "transmittance" else y - np.min(y)
            orientation = "absorbance"
        notes.append("First table is dispersion index, not absorption. No transmittance or ATR conversion applied. Band positions and assignments are provisional; use an absorption trace to confirm them.")
        return {"x": x, "y": y, "orientation": orientation, "notes": notes}

    # 1. transmittance -> absorbance (Wartewig Sec. 10.3)
    if orientation == "transmittance" and opts.get("auto_abs", True):
        y = to_absorbance(y)
        orientation = "absorbance"
        notes.append("converted %T to absorbance (A = -log10 T, Wartewig Sec. 10.3)")

    # 2. rubberband baseline (Wartewig Sec. 10.1)
    if opts.get("baseline") and orientation == "absorbance":
        y = correct_baseline(x, y, opts.get("baseline_points", 64))
        notes.append("rubberband baseline subtracted (64 baseline points, Wartewig Sec. 10.1)")

    # 3. ATR penetration depth (Wartewig Sec. 10.9.3-10.9.4)
    if opts.get("atr") and orientation == "absorbance":
        y = correct_atr(x, y)
        notes.append("ATR penetration-depth corrected (A * wn/1000, Wartewig eq. 10.14)")

    return {"x": x, "y": y, "orientation": orientation, "notes": notes}
