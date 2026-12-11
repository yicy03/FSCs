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
def _read_jcamp(path, raman=False):
    x, y = [], []
    in_xy = False
    metadata = {}
    seen_table = False
    with open(path, encoding="utf-8", errors="replace") as source:
        for line in source:
            line = line.partition("$$")[0].strip()
            if not line:
                continue
            if line.startswith("##"):
                key, _, value = line[2:].partition("=")
                key = key.strip().upper()
                in_xy = key in ("XYDATA", "XYPOINTS")
                if in_xy and seen_table:
                    raise ValueError("expected one sampled spectrum per file")
                seen_table |= in_xy
                if key in ("XFACTOR", "YFACTOR", "XUNITS", "YUNITS"):
                    metadata[key] = value.strip().upper()
                continue
            if in_xy:
                pair = _numbers(line)
                if len(pair) != 2:
                    raise ValueError("expected explicit JCAMP X,Y pairs; packed data are not supported")
                x.append(pair[0])
                y.append(pair[1])
    def factor(key):
        value = float(metadata.get(key, 1))
        if not np.isfinite(value) or value <= 0:
            raise ValueError("invalid JCAMP " + key)
        return value

    x = np.asarray(x, float) * factor("XFACTOR")
    y = np.asarray(y, float) * factor("YFACTOR")
    units = metadata.get("XUNITS", "1/CM")
    wavelengths = {"MICROMETERS": 1e4, "MICROMETRES": 1e4, "MICRONS": 1e4,
                   "UM": 1e4, "ΜM": 1e4, "NANOMETERS": 1e7, "NANOMETRES": 1e7, "NM": 1e7}
    if units in wavelengths:
        if raman:
            raise ValueError("supply Raman shift in cm^-1 instead of an absolute wavelength")
        if np.any(x <= 0):
            raise ValueError("wavelength must be positive")
        x = wavelengths[units] / x
    elif units not in ("1/CM", "CM-1", "CM^-1", "CM⁻¹", "WAVENUMBERS"):
        raise ValueError("unsupported JCAMP XUNITS: " + units)
    ordinate = metadata.get("YUNITS", "")
    if ordinate in ("TRANSMITTANCE", "%TRANSMITTANCE", "PERCENT TRANSMITTANCE", "%T"):
        orientation = "transmittance"
    elif ordinate in ("ABSORBANCE", "OPTICAL DENSITY"):
        orientation = "absorbance"
    elif ordinate in ("", "A.U.", "ARBITRARY UNITS", "INTENSITY", "RELATIVE INTENSITY",
                      "COUNTS", "RAMAN INTENSITY"):
        orientation = None
    else:
        raise ValueError("unsupported JCAMP YUNITS: " + ordinate)
    if not np.all(np.isfinite(x)) or not np.all(np.isfinite(y)):
        raise ValueError("non-finite calibrated JCAMP data")
    return x, y, orientation


def _numbers(line):
    parts = re.split(r"[,;\s]+", line.strip())
    try:
        values = [float(part) for part in parts]
    except ValueError:
        return []
    return values if all(np.isfinite(values)) else []


def _read_delimited(path):
    rows = []
    with open(path, encoding="utf-8", errors="replace") as source:
        for line in source:
            values = _numbers(line)
            if len(values) >= 2:
                rows.append(values[:2])
    if not rows:
        raise ValueError("no two-column numeric data found in %s" % path)
    return np.asarray(rows).T


def load_spectrum(path, *, with_orientation=False, raman=False):
    """Return (wavenumbers, intensities) sorted by decreasing wavenumber."""
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    orientation = None
    ext = os.path.splitext(path)[1].lower()
    if ext in (".dx", ".jdx", ".jcm"):
        x, y, orientation = _read_jcamp(path, raman=raman)
    else:
        with open(path, "rb") as source:
            head = source.read(4000).upper()
        if b"##XY" in head or b"##XYDATA" in head or b"##TITLE" in head:
            x, y, orientation = _read_jcamp(path, raman=raman)
        else:
            x, y = _read_delimited(path)
    if len(x) == 0:
        raise ValueError("empty spectrum: %s" % path)
    order = np.argsort(-x, kind="stable")
    data = (x[order], y[order])
    return (*data, orientation) if with_orientation else data


# ---------------------------------------------------------------- orientation
def detect_orientation(y):
    """Return 'absorbance' if bands point up, 'transmittance' if they point down.

    Bands occupy a narrow part of the intensity scale; the baseline occupies the
    rest. Whichever side of the midpoint holds fewer points holds the bands.
    """
    y = np.asarray(y, float)
    if len(y) < 10:
        return "absorbance"
    lo, hi = np.percentile(y, [5, 95])
    if hi <= lo:
        lo, hi = y.min(), y.max()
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

    intensity uses the peaks-up signal. ordinate retains the measured value for plotting.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    if orientation is None:
        orientation = detect_orientation(y)
    yp = _as_peaks_up(y, orientation)

    span = float(np.max(yp) - np.min(yp)) or 1.0
    noise = _estimate_noise(yp)

    if min_intensity is None:
        min_intensity = float(yp.min()) + max(2.5 * noise, 0.015 * span)
    if prominence is None:
        prominence = max(2.0 * noise, 0.02 * span)

    # wavenumber spacing, for converting min_distance (cm^-1) to points
    step = float(np.median(np.abs(np.diff(x)))) if len(x) > 1 else 1.0
    dist_pts = max(1, int(round(min_distance / (step or 1.0))))

    if _scipy_find_peaks is None:
        raise ImportError("scipy is required to detect peaks in a sampled spectrum")
    idx, props = _scipy_find_peaks(yp, height=min_intensity, prominence=(None, None))
    blocked = np.zeros(len(yp), dtype=bool)
    selected = []
    for pos in sorted(range(len(idx)), key=lambda pos: (yp[idx[pos]], idx[pos]), reverse=True):
        index = int(idx[pos])
        if blocked[index]:
            continue
        blocked[max(0, index - dist_pts + 1):index + dist_pts] = True
        if props["prominences"][pos] >= prominence:
            selected.append(pos)

    peaks = []
    lo = float(np.min(yp))
    for pos in sorted(selected):
        i = int(idx[pos])
        peaks.append({
            "wavenumber": round(float(x[i]), 2),
            "intensity": round(float(yp[i]), 6),
            "relative": round(float((yp[i] - lo) / span), 4),
            "index": i,
            "ordinate": float(y[i]),
            "prominence": round(float(props["prominences"][pos]), 6),
        })

    if len(peaks) > max_peaks:
        peaks.sort(key=lambda p: -p["intensity"])
        peaks = peaks[:max_peaks]
    peaks.sort(key=lambda p: -p["wavenumber"])
    return peaks


def load_and_find(path, **kw):
    """Convenience: load a spectrum and return (x, y, peaks, orientation)."""
    x, y, declared = load_spectrum(path, with_orientation=True)
    orientation = kw.pop("orientation", None) or declared or detect_orientation(y)
    peaks = find_peaks(x, y, orientation=orientation, **kw)
    return x, y, peaks, orientation
