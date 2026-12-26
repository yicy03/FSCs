"""A JCAMP-DX reader that follows the format instead of a subset of it.

Four things the previous reader got wrong, each of which makes a REAL
published spectrum unreadable or mis-read:

1. PACKED DATA.  The compact form `##XYDATA=(X++(Y..Y))` stores one X value
   per line followed by SEVERAL Y values.  The reader used to raise
   "packed data are not supported" - and packed data are what NIST, most
   instruments and every Coblentz card use.

2. THE X FACTORS.  `##XFACTOR` scales the STORED X values, while
   `##FIRSTX` and `##DELTAX` are already in the final units.  Without them
   the axis is wrong by orders of magnitude.

3. THE X UNIT.  A file whose `##XUNITS` is MICROMETERS stores WAVELENGTH.
   Wavenumbers are 10000/lambda, so the axis must be converted, not read
   as if it were already cm^-1.

4. AN IRREGULAR PACKED AXIS.  In the packed form the X printed on a line
   belongs to the FIRST Y of that line, and the remaining Y values step by
   DELTAX.  A card digitised from hard copy (every Coblentz card) has a
   printed axis that drifts away from that rule, so the printed X cannot be
   trusted; the header's FIRSTX/DELTAX/NPOINTS can be.

The reader returns plain Python lists so no caller can hit the numpy
serialisation trap.
"""
import math
import re

_NUM = re.compile(r"^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$")
# JCAMP lets a sign act as the DELIMITER between two values, with no
# space around it: the NIST acetonitrile vapour (56419 points) writes a
# row as
#     3842.01 2027903 748094-27262 2254399 2505522 2371385
# where "748094-27262" is TWO values, 748094 and -27262.  The reader
# used to stop at that row and silently returned the first 2208 points
# of a 56419-point spectrum.
_NUM_ANYWHERE = re.compile(r"[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?")


def _numbers(line):
    out = []
    for token in re.split(r"[,;\s]+", line.strip()):
        if not token:
            continue
        if _NUM.match(token):
            out.append(float(token))
            continue
        # a sign with no delimiter before it: the token holds TWO
        # values, and the sign belongs to the second one.
        parts = _NUM_ANYWHERE.findall(token)
        if (len(parts) >= 2 and "".join(parts) == token
                and all(p[0] in "+-" for p in parts[1:])):
            out.append(float(parts[0]))
            out.extend(float(p) for p in parts[1:])
            continue
        raise ValueError("not a number: %r" % token)
    if not all(math.isfinite(v) for v in out):
        raise ValueError("non-finite JCAMP data")
    return out


def _header(text):
    """The JCAMP header fields this reader needs."""
    head = {}
    for line in text.splitlines():
        line = line.partition("$$")[0].strip()
        if line.upper().startswith("##XYDATA="):
            break
        if not line.startswith("##"):
            continue
        if "=" not in line:
            continue
        key, value = line[2:].split("=", 1)
        key = key.strip().upper()
        head[key] = value.strip()
    return head


class Intensities(list):
    """Raw JCAMP ordinates, still JSON lists for existing (x, y) callers."""


def _declared_orientation(head):
    # Mayo Ch. 1 IX.A.1: “log10(1/T) = A = εcl”; low T means high A.
    unit = head.get("YUNITS", "").partition("$$")[0].strip().lower()
    if (unit or head.get("YLABEL", "").partition("$$")[0].strip().lower()) in (
            "transmittance", "transmission", "%t", "% t", "% transmission", "% transmittance"):
        return "transmittance"
    if unit in ("absorbance", "(micromol/mol)-1m-1 (base 10)", "reflectance"):
        return "absorbance"
    return None


def _float(head, *names):
    for name in names:
        if name in head:
            raw = head[name].partition("$$")[0].strip()
            if not raw.isascii() or not _NUM.fullmatch(raw):
                continue
            try:
                value = float(raw)
                if math.isfinite(value):
                    return value
            except ValueError:
                continue
    return None


def _table_rows(text):
    """The data rows of the ##XYDATA table, as lists of numbers."""
    rows = []
    active = False
    for lineno, line in enumerate(text.splitlines(), 1):
        line = line.partition("$$")[0].strip()
        if not active:
            active = line.upper().startswith("##XYDATA=")
            continue
        if not line:
            continue
        if line.startswith("##"):
            break
        try:
            row = _numbers(line)
            if len(row) < 1:
                raise ValueError("empty data row")
            rows.append(row)
        except ValueError as exc:
            raise ValueError("invalid JCAMP data at line %d (SQZ/DIF not supported): %s"
                             % (lineno, exc)) from exc
    return rows


def read_jcamp_text(path):
    """Return (wavenumbers, intensities) as plain lists, X descending."""
    with open(path, encoding="utf-8", errors="replace") as source:
        text = source.read()

    head = _header(text)
    xfactor = _float(head, "XFACTOR", "XFACT") or 1.0
    yfactor = _float(head, "YFACTOR", "YFACT")
    if yfactor is None:
        yfactor = 1.0
    xunits = (head.get("XUNITS") or "1/CM").upper()

    deltax = _float(head, "DELTAX")
    firstx = _float(head, "FIRSTX")
    lastx = _float(head, "LASTX")
    npoints = _float(head, "NPOINTS")

    rows = _table_rows(text)
    match = re.search(r"^\s*##XYDATA=([^\r\n]*)", text, re.I | re.M)
    table = match.group(1).partition("$$")[0].upper() if match else ""
    packed = bool(re.search(r"\(\s*X\s*\+\+\s*\(", table))
    pairs = bool(re.search(r"\(\s*X\s*\.\.\s*Y", table))
    yonly = bool(re.search(r"\(\s*\.\.\s*Y", table))

    xs, ys = [], []

    if packed:
        # one X per line, then the Y values that go with it
        printed, values = [], []
        for row in rows:
            if not row:
                continue
            printed.append(row[0])
            values.extend(row[1:])
        n = len(values)
        if n == 0:
            raise ValueError("no Y values in %s" % path)

        if deltax is None and firstx is not None and lastx is not None and npoints == n and n > 1:
            deltax = (lastx - firstx) / (n - 1)
        elif deltax is not None and firstx is not None and lastx is not None and (lastx - firstx) * deltax < 0:
            # Some JCAMP writers store an unsigned step; the endpoints set direction.
            deltax = -deltax

        # candidate A: the printed X, stepped by DELTAX within each line
        cand_a = []
        i = 0
        for row in rows:
            if not row:
                continue
            per = len(row) - 1
            step = deltax if deltax else 0.0
            for j in range(per):
                cand_a.append(row[0] * xfactor + j * step)
            i += per

        # candidate B: uniform, from the header
        cand_b = None
        if firstx is not None and deltax:
            cand_b = [firstx + i * deltax for i in range(n)]

        if cand_b is not None and firstx is not None and lastx is not None:
            # the header must be self-consistent before it is trusted
            span_ok = abs((lastx - firstx) - deltax * (n - 1)) <= abs(deltax) * 2
            if npoints is None or abs(npoints - n) <= 2:
                if span_ok:
                    drift = max(abs(a - b) for a, b in zip(cand_a, cand_b))
                    xs = cand_b if drift > abs(deltax) else cand_a
                else:
                    xs = cand_a
            else:
                xs = cand_a
        elif cand_b is not None:
            xs = cand_b
        else:
            xs = cand_a
        ys = values

    elif yonly:
        if deltax is None:
            raise ValueError("Y-only JCAMP data need ##DELTAX")
        if firstx is not None and lastx is not None and (lastx - firstx) * deltax < 0:
            deltax = -deltax
        for row in rows:
            ys.extend(row)
        # FIRSTX and DELTAX are already in the final units
        first = firstx if firstx is not None else 0.0
        xs = [first + i * deltax for i in range(len(ys))]
        xfactor = 1.0

    else:
        # explicit (X,Y) pairs
        for row in rows:
            if len(row) >= 2:
                xs.append(row[0])
                ys.append(row[1])
        if not xs:
            raise ValueError("no numeric data found in %s" % path)

    if not xs or not ys:
        raise ValueError("no numeric data found in %s" % path)

    # ---- apply the factors ----------------------------------------------
    if not packed and not yonly:
        xs = [v * xfactor for v in xs]
    ys = [v * yfactor for v in ys]

    # ---- a wavelength axis becomes a wavenumber axis --------------------
    if "MICRO" in xunits or "WAVELENGTH" in xunits:
        if any(not v > 0 for v in xs):
            raise ValueError("wavelength values must be positive")
        xs = [10000.0 / v for v in xs]

    # ---- sort by decreasing wavenumber ----------------------------------
    order = sorted(range(len(xs)), key=lambda i: -xs[i])
    values = Intensities(ys[i] for i in order)
    values.state = head.get('STATE', '')
    values.phase = "gas" if re.match(r"(?:gas|vapou?r)\b", head.get("STATE", ""), re.I) else None
    values.resolution = _float(head, "RESOLUTION") if xunits == "1/CM" else None
    unit = head.get("YUNITS", "").partition("$$")[0].strip().lower()
    label = head.get("YLABEL", "").partition("$$")[0].strip().lower()
    values.percent_t = (unit or label).startswith("%")
    values.dispersion = unit == 'dispersion index'
    values.reflectance = unit == 'reflectance'
    values.declared_orientation = _declared_orientation(head)
    return [xs[i] for i in order], values


def read_jcamp(path):
    """Alias kept for callers that want the file-based entry point."""
    return read_jcamp_text(path)
