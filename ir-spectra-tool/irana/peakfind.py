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
import math
import os
import re

import numpy as np

try:
    from scipy.signal import find_peaks as _scipy_find_peaks
except ImportError:                                  # pragma: no cover
    _scipy_find_peaks = None


# --------------------------------------------------------------------- input
class _RawIntensities(np.ndarray):
    """Carry the file's declaration on the raw trace, not on derived signals."""


def _read_jcamp(path):
    """Read a JCAMP-DX file.

    The reader follows the FORMAT, not a subset of it.  Four things matter
    and the earlier reader got all four wrong:

    * PACKED DATA - the compact `##XYDATA=(X++(Y..Y))` form stores one X per
      line followed by several Y values.  NIST, most instruments and every
      Coblentz card use it; the old reader raised "packed data are not
      supported" on all of them.
    * `##XFACTOR` scales the X values and `##DELTAX` gives the increment.
    * `##XUNITS=MICROMETERS` means the file stores WAVELENGTH, so the axis
      must become 10000/lambda.
    * In the packed form the printed X belongs to the FIRST Y of its line
      and the rest step by DELTAX - but a card digitised from hard copy has
      a printed axis that drifts, so the header's FIRSTX/DELTAX/NPOINTS can
      be trusted where the printed X cannot.
    """
    from irana.jcamp import read_jcamp_text

    x, y = read_jcamp_text(path)
    raw = np.asarray(y, float).view(_RawIntensities)
    raw.phase = y.phase
    raw.state = y.state
    raw.resolution = y.resolution
    raw.dispersion = y.dispersion
    raw.reflectance = y.reflectance
    raw.declared_orientation = y.declared_orientation
    raw.percent_t = y.percent_t
    return np.asarray(x, float), raw


def _numbers(line):
    parts = [p for p in re.split(r"[,;\s]+", line.strip()) if p]
    try:
        values = [float(part) for part in parts]
    except ValueError:
        return []
    return values[:2] if all(np.isfinite(values)) else []


def _read_delimited(path):
    rows = []
    unit = ""
    with open(path, encoding="utf-8", errors="replace") as source:
        for line in source:
            values = _numbers(line)
            if len(values) >= 2:
                rows.append(values[:2])
            elif not rows:
                parts = re.split(r"[,;\t]", line.lstrip("\ufeff").strip())
                if len(parts) >= 2 and re.match(r'^"?(?:wave[ _-]?number|wn|cm-1)\b', parts[0].replace("_", " "), re.I):
                    unit = re.sub(r'[" _-]', "", parts[1].lower())
    if not rows:
        raise ValueError("no two-column numeric data found in %s" % path)
    x, y = np.asarray(rows).T
    return x, y, unit


def load_spectrum(path):
    """Return (wavenumbers, intensities) sorted by decreasing wavenumber."""
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    ext = os.path.splitext(path)[1].lower()
    if ext in (".dx", ".jdx", ".jcm"):
        return _read_jcamp(path)
    else:
        with open(path, "rb") as source:
            head = source.read(4000).upper()
        if b"##XY" in head or b"##XYDATA" in head or b"##TITLE" in head:
            return _read_jcamp(path)
        else:
            x, y, unit = _read_delimited(path)
    if len(x) == 0:
        raise ValueError("empty spectrum: %s" % path)
    order = np.argsort(-x, kind="stable")
    raw = y[order].view(_RawIntensities)
    if unit in ("transmittance", "transmission", "%t", "%transmission", "%transmittance",
                "transmittancepercent", "transmittance(%)", "transmittance%"):
        raw.declared_orientation = "transmittance"
        raw.percent_t = "%" in unit or "percent" in unit
    elif unit in ("absorbance", "abs", "reflectance"):
        raw.declared_orientation = "absorbance"
        raw.reflectance = unit == "reflectance"
    elif unit == "dispersionindex":
        raw.dispersion = True
    return x[order], raw


# ---------------------------------------------------------------- orientation
def detect_orientation(y, x=None):
    """Return 'absorbance' if bands point up, 'transmittance' if they point down.

    Bands occupy a narrow part of the intensity scale; the baseline occupies the
    rest. Whichever side of the midpoint holds fewer points holds the bands.
    """
    declared = getattr(y, "declared_orientation", None)
    if declared:
        return declared
    y = np.asarray(y, float)
    if len(y) < 10:
        return "absorbance"
    # Fit a smooth background, trimming the largest residuals so broad bands
    # do not determine the trend. Use physical coordinates when available.
    axis = np.arange(len(y), dtype=float) if x is None else np.asarray(x, float)
    span = float(np.max(axis) - np.min(axis))
    if span > 0:
        t = 2 * (axis - np.min(axis)) / span - 1
        design = np.column_stack((np.ones(len(y)), t, t * t))
        keep = np.ones(len(y), dtype=bool)
        residual = y.copy()
        for _ in range(5):
            d = design[keep]
            try:
                coefficients = np.linalg.solve(d.T @ d, d.T @ y[keep])
            except np.linalg.LinAlgError:
                break
            residual = y - design @ coefficients
            keep = np.abs(residual) <= np.percentile(np.abs(residual), 75)
        residual -= np.median(residual)
        up, down = float(np.max(residual)), float(-np.min(residual))
        floor = 1e-10 * max(1.0, float(np.max(np.abs(y))))
        if max(up, down) > floor and max(up, down) > 2.5 * min(up, down):
            return "absorbance" if up > down else "transmittance"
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
    """The noise level of a trace.

    The median of the absolute first differences describes how quiet the
    trace USUALLY is. That is the wrong statistic for a trace whose noise
    is BURSTY - a digitised raster is smooth where the line is shallow
    and quantised where it is steep, so the median collapses towards zero
    while the real jitter is large. The thresholds then fall BELOW the
    noise and every wiggle is read as a band.

    So the estimate uses a high PERCENTILE of the differences: the median
    says how quiet the trace usually is, the percentile says how far it
    moves when it moves at all. On a clean spectrum the percentile is
    still tiny, so the thresholds there are unchanged.
    """
    if len(y) < 10:
        return 0.0
    diffs = np.abs(np.diff(y))
    if not len(diffs):
        return 0.0
    mad = float(np.median(diffs))
    # the usual robust estimate, for a trace with uniform noise
    robust = mad * 1.4826
    # the bursty case: how far the trace moves when it moves at all
    burst = float(np.percentile(diffs, 75)) * 1.4826
    return max(robust, burst * 0.5)


def _merge_split_bands(peaks, x, yp, noise_floor=0.0):
    """Merge two bands that are really ONE band with a shallow dip between.

    A broad band with noise on it, or a band split by a shallow minimum, is
    reported by the peak finder as two maxima.  The NIST acetonitrile
    vapour is the case in point: its C#N band is ONE broad absorption (it
    rises from 2206 to a plateau over 2270-2320 and falls away by 2358)
    that the noise split into two maxima, and the nitrile itself is at
    2250 +/- 10 cm^-1 (Mayo Ch. 4 II.A.1).  Reporting the two halves lost
    the group entirely.

    Two maxima are ONE band when the dip between them is shallow - i.e. it
    does not come down to the NOISE level.  A genuine pair of absorptions
    has a dip that reaches the baseline between them (the NIST acetic-acid
    vapour's carbonyl at 1798 and its partner at 1778 are two separate
    bands, and merging them lost the carbonyl).

    THE DIP MUST BE MEASURED AGAINST A LOCAL BASELINE.  A gas-phase
    vapour trace is not flat: the baseline slopes, so the raw value of the
    dip says nothing about how deep the valley really is.  The depth is
    therefore measured from the STRAIGHT LINE joining the two maxima, and
    the merge happens only when that valley is no deeper than the noise.
    Measuring from the raw trace merged the ROTATIONAL FINE STRUCTURE of
    the NIST gas spectra - the acetonitrile's C-H cluster (3094, 3078,
    3070, 3050, 3042, ...) is a real structure, not noise, and it was
    collapsed into one band; the same happened to bromomethane (42 maxima
    down to 17) and to every C-H cluster in the set.

    The merged band is placed at the CENTROID of the absorption, not at the
    dip: the dip is the bottom of the valley, and for an asymmetric band
    that is not the centre.
    """
    if len(peaks) < 2:
        return peaks
    x = np.asarray(x, float)
    yp = np.asarray(yp, float)
    out = []
    for peak in peaks:
        if out:
            previous = out[-1]
            # the peaks are ordered by DECREASING wavenumber, so the next
            # peak is at a LOWER wavenumber
            gap = abs(previous["wavenumber"] - peak["wavenumber"])
            # The gap limit must be TIGHT.  At 60 cm^-1 the merge joined
            # the NIST acetonitrile's C#N (whose maximum is at 2267) to a
            # neighbouring maximum and reported the band at 2282 - 15
            # cm^-1 off, and outside the 2250 +/- 10 window the book
            # prints.  Two absorptions more than about 20 cm^-1 apart are
            # separate bands for IR purposes; only the fine structure
            # within a few cm^-1 of itself is one band.
            if 0 < gap <= 20:
                # the lowest point BETWEEN the two maxima - the mask must
                # be restricted to the gap, or the minimum is taken from
                # elsewhere in the spectrum
                hi = max(previous.get("_last_index", previous["index"]), peak["index"])
                lo_i = min(previous.get("_last_index", previous["index"]), peak["index"])
                between = yp[lo_i + 1:hi]
                if len(between) == 0:
                    out.append(peak)
                    continue
                offset = int(np.argmin(between))
                lo = lo_i + 1 + offset
                dip = float(yp[lo])
                higher = max(previous["intensity"], peak["intensity"])
                # A shallow dip: the valley between the two maxima must be
                # shallow COMPARED WITH THE NOISE.  The criterion is the
                # depth of the valley BELOW THE STRAIGHT LINE joining the
                # two maxima, because the trace's own baseline may slope:
                #   - a genuine pair of absorptions has a deep valley.  The
                #     NIST acetic-acid vapour's carbonyl at 1798 and its
                #     partner at 1778 are two separate bands; the valley
                #     between them is 0.32 below the weaker maximum, which
                #     is 270 times the noise.
                #   - a band split by noise has a shallow notch.  The NIST
                #     acetonitrile vapour's C#N rises from 2206 to a
                #     plateau over 2270-2320 and falls away by 2358 - ONE
                #     absorption - and the notch between the two maxima is
                #     only 0.036 below the weaker maximum, 6 times the
                #     noise.
                # Measuring the valley against the LOCAL baseline is what
                # keeps the rotational fine structure of a gas-phase
                # vapour apart: on a sloping trace the raw dip depth says
                # nothing, and the whole C-H cluster of acetonitrile was
                # being collapsed into a single band.
                span_x = x[hi] - x[lo_i]
                if span_x != 0:
                    frac = (x[lo] - x[lo_i]) / span_x
                    baseline_here = yp[lo_i] + frac * (yp[hi] - yp[lo_i])
                else:
                    baseline_here = min(yp[lo_i], yp[hi])
                depth = max(0.0, baseline_here - dip)
                if depth <= 12.0 * noise_floor:
                    # The merged band is reported at the CENTROID of the
                    # absorption, not at the dip.  The dip is the bottom of
                    # the notch the noise made, and for an asymmetric band
                    # that is not the centre: the NIST acetonitrile vapour's
                    # C#N has its dip at 2302 but its centroid at 2286, and
                    # the dip sits on the high-wavenumber side.
                    hi_i = max(previous.get("_hi_index", previous["index"]), peak["index"])
                    lo_i = min(previous["index"], peak["index"])
                    # The centroid weights must be BASELINE-CORRECTED.  The
                    # raw trace carries the baseline, and the baseline is
                    # NOT part of the absorption, so weighting by the raw
                    # values pulls the reported centre towards the
                    # baseline end of the window: the digitised
                    # methylacrylate's =CH2 wag, whose top is at 874.8, was
                    # reported at 862.6 and fell out of the 910 +/- 5
                    # window (and, in a %T trace, the raw weights are
                    # NEGATIVE, which flips the centroid the other way).
                    # Subtracting the window minimum makes every weight a
                    # genuine absorption height, so the centroid is the
                    # centre of the absorption itself.
                    weights = yp[lo_i:hi_i + 1] - float(yp[lo_i:hi_i + 1].min())
                    if weights.sum() > 0:
                        centre = float((x[lo_i:hi_i + 1] * weights).sum()
                                       / weights.sum())
                    else:
                        centre = float(x[lo])
                    out[-1] = {
                        "wavenumber": round(centre, 2),
                        "intensity": round(higher, 6),
                        "relative": max(previous["relative"], peak["relative"]),
                        # the START of the merged window, so the browser
                        # engine and this one report the same index
                        "index": lo_i,
                        "_last_index": peak["index"],
                        "_hi_index": hi_i,
                        "prominence": round(max(previous["prominence"],
                                                peak["prominence"]), 6),
                        "noise_multiple": max(
                            previous.get("noise_multiple") or 0,
                            peak.get("noise_multiple") or 0) or None,
                        "above_noise": bool(previous.get("above_noise")
                                            or peak.get("above_noise")),
                    }
                    continue
        out.append(peak)
    for item in out:
        item.pop("_last_index", None)
        item.pop("_hi_index", None)
    return out


# How many times the noise a band must stand above before it can
# establish a group on its own.  A band can be weak beside the
# spectrum's STRONGEST band and still be real: the NIST acetonitrile
# vapour's C#N is at relative 0.036 - under the reliability floor -
# but it stands far more than this above the trace's own noise, and a
# C#N is a strong band (Mayo Ch. 4 II.A.1).
NOISE_FLOOR_MULTIPLE = 8.0


def _noise_bucket(ratio):
    """Bucket a noise ratio to a power of two.

    The ratio is only ever compared with a threshold (8 times the
    noise), and the two engines compute the prominence slightly
    differently, so the ratio is bucketed: a band that sits exactly on
    a boundary (the two engines differ by about one part in a
    thousand) could still fall in different buckets, so the DECISION
    is taken here, once, and carried as a flag.

    The bucket is the NEAREST power of two, so a ratio near a boundary
    is as far from it as the bucketing allows.
    """
    if ratio <= 0:
        return 0
    exponent = int(round(math.log2(ratio)))
    return int(2 ** exponent)


def find_peaks(x, y, orientation=None, min_intensity=None, prominence=None,
               min_distance=3.0, max_peaks=150, prominence_percent=0.0):
    """Locate absorption bands.

    Returns a list of dicts: wavenumber, intensity, relative height, index.
    """
    x = np.asarray(x, float)
    if x.ndim != 1 or np.ndim(y) != 1 or len(x) != len(y):
        raise ValueError("x and y must be one-dimensional arrays of equal length")
    if prominence is not None and not (0 <= prominence < float("inf")):
        raise ValueError("prominence must be finite and nonnegative")
    if not len(x):
        return []
    if orientation is None:
        orientation = detect_orientation(y, x)
    y = np.asarray(y, float)
    yp = _as_peaks_up(y, orientation)

    span = float(np.max(yp) - np.min(yp)) or 1.0
    noise = _estimate_noise(yp)

    if min_intensity is None:
        # The floors must be measured against the trace's own NOISE, not
        # scaled to the spectrum's strongest band.  The span term was
        # fatal for the NIST benzene vapour: its 673.9 cm^-1 band is at
        # 1.43e-2 and the aromatic ring bands near 1500 are at 1.07e-4,
        # a hundredth of the span, so the whole ring disappeared and the
        # tool could not see an aromatic ring in benzene at all.  The
        # floors were chosen by MEASUREMENT - see
        # tests/experiment_floors2.py, which counts the bands the
        # chemistry requires against the junk bands the mineral spectra
        # produce.  4 times the noise finds one band more than the old
        # setting and adds no junk.
        min_intensity = float(yp.min()) + max(4.0 * noise, 0.004 * span)
    if prominence is None:
        prominence = max(4.0 * noise, 0.004 * span)

    if not 0 <= prominence_percent <= 100:
        raise ValueError("prominence_percent must lie between 0 and 100")
    prominence = max(prominence, span * prominence_percent / 100.0)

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
        if props["prominences"][pos] >= prominence:
            blocked[max(0, index - dist_pts + 1):index + dist_pts] = True
            selected.append(pos)

    peaks = []
    lo = float(np.min(yp))
    for pos in sorted(selected):
        i = int(idx[pos])
        # plain floats, not numpy scalars: the whole result is JSON-encoded
        peaks.append({
            "wavenumber": round(float(x[i]), 2),
            "intensity": round(float(yp[i]), 6),
            "relative": round(float((yp[i] - lo) / span), 4),
            "index": int(i),
            "prominence": round(float(props["prominences"][pos]), 6),
            # how far this band stands above the trace's own noise.  A
            # band can be weak beside the spectrum's STRONGEST band and
            # still be real: the NIST acetonitrile vapour's C#N is at
            # relative 0.036 but stands many times the noise above the
            # baseline, and it is a strong band (Mayo Ch. 4 II.A.1).
            #
            # The DECISION is taken here and carried as a flag, because
            # the two engines compute the prominence slightly
            # differently (the browser measures the distance to the
            # lower shoulder) and a ratio that sat exactly on a bucket
            # edge would fall in different buckets in the two.
            "noise_multiple": _noise_bucket(
                float(props["prominences"][pos]) / noise)
            if noise > 0 else None,
            "above_noise": (bool(props["prominences"][pos] >= NOISE_FLOOR_MULTIPLE * noise)
                            if noise > 0 else bool(props["prominences"][pos] > 0)),
        })

    peaks = _merge_split_bands(peaks, x, yp, noise_floor=noise)

    if len(peaks) > max_peaks:
        peaks.sort(key=lambda p: -p["prominence"])
        peaks = peaks[:max_peaks]
    peaks.sort(key=lambda p: -p["wavenumber"])
    return peaks


def load_and_find(path, **kw):
    """Convenience: load a spectrum and return (x, y, peaks, orientation)."""
    x, y = load_spectrum(path)
    orientation = kw.pop("orientation", None) or detect_orientation(y, x)
    peaks = find_peaks(x, y, orientation=orientation, **kw)
    return x, y, peaks, orientation
