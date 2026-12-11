"""Read IR/Raman spectra files and find peaks.

Supported inputs:
  * JCAMP-DX (.dx, .jdx)   -- the standard instrument interchange format
  * CSV / whitespace-delimited two-column text (wavenumber, absorbance or %T)

Band orientation
----------------
Absorbance bands point UP; %T bands point DOWN. The reader detects which
convention a file uses (see `detect_orientation`) and normalises everything so
that peaks are always local maxima, so the rest of the tool never has to care.
"""
import os
import re

import numpy as np

try:
    from scipy.signal import find_peaks as _scipy_find_peaks
except ImportError:                                  # pragma: no cover
    _scipy_find_peaks = None


# --------------------------------------------------------------------- input
def _read_jcamp(path):
    x, y = [], []
    mode = None
    data_re = re.compile(r"^\s*([^,\s]+)\s*,\s*([^,\s]+)\s*$")
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            s = line.strip()
            if not s:
                continue
            if s.startswith("##"):
                head = s[2:].strip().upper()
                if head.startswith("XYDATA") or head.startswith("XY"):
                    mode = "xy"
                elif head.startswith("Y(") or head.startswith("Y "):
                    mode = "y"
                continue
            if s.startswith("$$"):
                break
            if mode in ("xy", "y"):
                m = data_re.match(s)
                if not m:
                    continue
                try:
                    a, b = float(m.group(1)), float(m.group(2))
                except ValueError:
                    continue
                if mode == "xy":
                    x.append(a)
                    y.append(b)
                else:
                    y.append(a)
    if not x and y:
        x = list(range(len(y)))
    return np.asarray(x, float), np.asarray(y, float)


def _read_delimited(path):
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        text = fh.read()
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = re.split(r"[,\s;]+", line)
        nums = []
        ok = True
        for p in parts:
            try:
                nums.append(float(p))
            except ValueError:
                ok = False
                break
        if ok and len(nums) >= 2:
            rows.append(nums)
    if not rows:
        raise ValueError("no two-column numeric data found in %s" % path)
    width = min(len(r) for r in rows)
    arr = np.asarray([r[:width] for r in rows], float)
    if arr.shape[1] >= 2:
        x, y = arr[:, 0], arr[:, 1]
    else:
        x, y = np.arange(arr.shape[0], dtype=float), arr[:, 0]
    return x, y


def load_spectrum(path):
    """Return (wavenumbers, intensities) sorted by decreasing wavenumber."""
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    ext = os.path.splitext(path)[1].lower()
    if ext in (".dx", ".jdx", ".jcm"):
        x, y = _read_jcamp(path)
    else:
        head = open(path, "rb").read(4000)
        if b"##XY" in head or b"##XYDATA" in head or b"##TITLE" in head:
            x, y = _read_jcamp(path)
        else:
            x, y = _read_delimited(path)
    if len(x) == 0:
        raise ValueError("empty spectrum: %s" % path)
    order = np.argsort(x)[::-1]
    return x[order], y[order]


# ---------------------------------------------------------------- orientation
def detect_orientation(y):
    """Return 'absorbance' if bands point up, 'transmittance' if they point down.

    Bands occupy a narrow part of the intensity scale; the baseline occupies the
    rest. Whichever side of the midpoint holds fewer points holds the bands.
    """
    y = np.asarray(y, float)
    if len(y) < 10:
        return "absorbance"
    lo, hi = np.percentile(y, 5), np.percentile(y, 95)
    if hi <= lo:
        return "absorbance"
    mid = lo + 0.5 * (hi - lo)
    above = int(np.sum(y > mid))
    below = int(np.sum(y <= mid))
    return "absorbance" if above <= below else "transmittance"


def _as_peaks_up(y, orientation):
    y = np.asarray(y, float)
    return -y if orientation == "transmittance" else y


# -------------------------------------------------------------------- peaks
def _estimate_noise(y):
    if len(y) < 10:
        return 0.0
    mad = np.median(np.abs(np.diff(y)))
    return float(mad * 1.4826) if mad > 0 else 0.0


def find_peaks(x, y, orientation=None, min_intensity=None, prominence=None,
               min_distance=3.0, max_peaks=150):
    """Locate absorption bands.

    Returns a list of dicts: wavenumber, intensity, relative height, index.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    if orientation is None:
        orientation = detect_orientation(y)
    yp = _as_peaks_up(y, orientation)

    span = float(np.max(yp) - np.min(yp)) or 1.0
    noise = _estimate_noise(yp)

    if min_intensity is None:
        min_intensity = max(2.5 * noise, 0.015 * span)
    if prominence is None:
        prominence = max(2.0 * noise, 0.02 * span)

    # wavenumber spacing, for converting min_distance (cm^-1) to points
    step = float(np.median(np.abs(np.diff(x)))) if len(x) > 1 else 1.0
    dist_pts = max(1, int(round(min_distance / (step or 1.0))))

    if _scipy_find_peaks is not None:
        idx, props = _scipy_find_peaks(yp, height=min_intensity,
                                      prominence=prominence, distance=dist_pts)
        if len(idx) == 0:
            # nothing clears the thresholds; fall back to the strongest features
            idx, props = _scipy_find_peaks(yp, distance=dist_pts)
    else:
        idx, props = [], {}

    if len(idx) == 0:
        return []

    peaks = []
    lo = float(np.min(yp))
    for k, i in enumerate(idx):
        i = int(i)
        peaks.append({
            "wavenumber": round(float(x[i]), 2),
            "intensity": round(float(yp[i]), 6),
            "relative": round(float((yp[i] - lo) / span), 4),
            "index": i,
            "prominence": (round(float(props["prominences"][k]), 6)
                           if "prominences" in props else None),
        })

    if len(peaks) > max_peaks:
        peaks.sort(key=lambda p: -p["intensity"])
        peaks = peaks[:max_peaks]
    peaks.sort(key=lambda p: -p["wavenumber"])
    return peaks


def load_and_find(path, **kw):
    """Convenience: load a spectrum and return (x, y, peaks, orientation)."""
    x, y = load_spectrum(path)
    orientation = kw.pop("orientation", None) or detect_orientation(y)
    peaks = find_peaks(x, y, orientation=orientation, **kw)
    return x, y, peaks, orientation
