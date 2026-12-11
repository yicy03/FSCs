#!/usr/bin/env python3
"""Exercise the local web server end to end.

Starts irana/server.py on a free port, uploads a %T spectrum, and checks
that the preprocessing switches, the peak list and the plotted curve all
come back consistent.

Usage: python3.12 tests/test_web_server.py
"""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PY = sys.executable

FAILS = []
CHECKS = 0


def check(ok, label, detail=""):
    global CHECKS
    CHECKS += 1
    if ok:
        print("  PASS  %s" % label)
    else:
        print("  FAIL  %s %s" % (label, detail))
        FAILS.append(label)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def spectrum_text():
    """A %T spectrum with a band at 1710 and a broad band at 2950."""
    rows = []
    for w in range(4000, 399, -1):
        t = 100.0
        t -= 40.0 * pow(2.718281828, -((w - 1710) ** 2) / 64.0)
        t -= 20.0 * pow(2.718281828, -((w - 2950) ** 2) / 1600.0)
        rows.append("%d,%.4f" % (w, t))
    return "\n".join(rows)


def upload(port, text, **switches):
    boundary = "----IRANATEST"
    body = b""
    body += ("--%s\r\nContent-Disposition: form-data; name=\"spectrum\"; "
             "filename=\"spectrum.csv\"\r\nContent-Type: text/csv\r\n\r\n"
             % boundary).encode()
    body += text.encode() + b"\r\n"
    for name, value in switches.items():
        body += ("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                 % (boundary, name, value)).encode()
    body += ("--%s--\r\n" % boundary).encode()
    request = urllib.request.Request(
        "http://127.0.0.1:%d/api/analyze" % port, data=body,
        headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read())


def main():
    port = free_port()
    server = subprocess.Popen([PY, os.path.join(ROOT, "irana", "cli.py"),
                                "serve", "--port", str(port)],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        # wait for the port to answer
        for _ in range(60):
            try:
                urllib.request.urlopen("http://127.0.0.1:%d/" % port, timeout=1).read()
                break
            except Exception:
                time.sleep(0.25)
        else:
            print("the server did not start")
            return 1

        text = spectrum_text()

        print("\n1. THE %T SPECTRUM IS CONVERTED TO ABSORBANCE")
        result = upload(port, text, tolerance="6", auto_abs="1", baseline="0",
                        atr="0", organometallic="0")
        check(result.get("orientation") == "absorbance",
              "the server converts %T to absorbance",
              "(got %s)" % result.get("orientation"))
        check(any("absorbance" in n for n in result.get("prep_notes", [])),
              "the conversion is reported", "(got %s)" % result.get("prep_notes"))
        check(result["n_peaks"] >= 1, "the bands are found",
              "(got %d)" % result["n_peaks"])

        print("\n2. THE PLOTTED CURVE IS THE PROCESSED ONE")
        curve = result["spectrum"]
        check(len(curve) > 100, "the curve is returned", "(got %d points)" % len(curve))
        values = [p[1] for p in curve]
        # the deepest band reaches 60 %T, so its absorbance is
        # -log10(0.6) = 0.22: the plotted values must be ABSORBANCES, and
        # must NOT be the percent transmittance (which would be >= 40 here)
        check(max(values) < 1.0 and max(values) > 0.1,
              "the plotted values are ABSORBANCES, not percent transmittance",
              "(max %s)" % max(values))
        check(min(values) < 0.05,
              "the plotted baseline is near zero absorbance, not near 100 %T",
              "(min %s)" % min(values))

        print("\n3. THE SWITCHES REACH THE SERVER")
        raw = upload(port, text, tolerance="6", auto_abs="0", baseline="0",
                     atr="0", organometallic="0")
        check(raw.get("orientation") == "transmittance",
              "with the conversion off the spectrum stays %T",
              "(got %s)" % raw.get("orientation"))
        check(not any("absorbance" in n for n in raw.get("prep_notes", [])),
              "no conversion is reported", "(got %s)" % raw.get("prep_notes"))

        base = upload(port, text, tolerance="6", auto_abs="1", baseline="1",
                      atr="0", organometallic="0")
        check(any("rubberband" in n for n in base.get("prep_notes", [])),
              "the rubberband baseline is applied", "(got %s)" % base.get("prep_notes"))

        atr = upload(port, text, tolerance="6", auto_abs="1", baseline="0",
                     atr="1", organometallic="0")
        check(any("ATR" in n for n in atr.get("prep_notes", [])),
              "the ATR correction is applied", "(got %s)" % atr.get("prep_notes"))

        print("\n4. EVERY PEAK CARRIES ITS INDEX")
        check(all("index" in p for p in result["peaks"]),
              "every peak has the index of its point in the curve")
        for peak in result["peaks"]:
            index = peak["index"]
            if 0 <= index < len(curve):
                step = max(1, 3601 // len(curve))
                if abs(curve[index // step][0] - peak["wavenumber"]) > 3:
                    check(False, "the peak index points at its own wavenumber",
                          "(%s vs %s)" % (curve[index // step][0], peak["wavenumber"]))
                    break
        else:
            check(True, "the peak index points at its own wavenumber")
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()

    print("\n" + "=" * 70)
    print("%d checks, %d failures" % (CHECKS, len(FAILS)))
    if FAILS:
        for f in FAILS:
            print("  FAILED: %s" % f)
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
