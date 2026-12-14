#!/usr/bin/env python3
"""Local web server for the IRANA browser interface.

Usage: python3.12 irana/server.py [--port 8765]
"""
import argparse
import json
import math
import numpy as np
import os
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from irana import peakfind   # noqa: E402
from irana import interpret  # noqa: E402

WEB = os.path.join(ROOT, "web")
MAX_UPLOAD = 64 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    server_version = "IRANA/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s\n" % (fmt % args))

    # ------------------------------------------------------------ helpers
    def _send(self, code, body, ctype="application/json"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False), "application/json; charset=utf-8")

    # ------------------------------------------------------------ routes
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path in ("/", "/index.html"):
            with open(os.path.join(WEB, "index.html"), encoding="utf-8") as fh:
                return self._send(200, fh.read(), "text/html; charset=utf-8")
        if path == "/api/health":
            return self._json({"status": "ok", "groups": len(__import__("irana").knowledge.GROUPS)})
        if path == "/api/classes":
            return self._json({key: {"label": spec["label"], "needs": spec["needs"]}
                               for key, spec in interpret.expected_classes().items()})
        return self._send(404, "not found", "text/plain")

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path != "/api/analyze":
            return self._send(404, "not found", "text/plain")

        ctype = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in ctype:
            return self._json({"error": "expected multipart/form-data"}, 400)

        # Reject unbounded/negative reads before touching the request body.
        try:
            content_length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return self._json({"error": "invalid Content-Length"}, 400)
        if not 0 < content_length <= MAX_UPLOAD:
            return self._json({"error": "invalid upload size"},
                              413 if content_length > MAX_UPLOAD else 400)

        paths, temporary_paths = {}, []
        try:
            from email.parser import BytesParser
            from email.policy import default
            raw = self.rfile.read(content_length)
            if len(raw) != content_length:
                raise ValueError("incomplete upload")
            msg = BytesParser(policy=default).parsebytes(
                b"Content-Type: " + ctype.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + raw)
            if not msg.is_multipart() or msg.defects:
                raise ValueError("invalid multipart upload")
            tol = 6.0
            opts = {"auto_abs": True, "baseline": False, "atr": False,
                    "organometallic": False}
            for part in msg.iter_parts():
                name = part.get_param("name", header="content-disposition")
                filename = part.get_filename()
                if filename is not None:
                    if name not in ("spectrum", "raman") or name in paths:
                        raise ValueError("unknown or repeated file field")
                    suffix = os.path.splitext(filename)[1].lower()
                    if suffix not in (".dx", ".jdx", ".jcm", ".csv", ".txt", ".dat"):
                        raise ValueError("unsupported file suffix")
                    fd, path = tempfile.mkstemp(suffix=suffix)
                    temporary_paths.append(path)
                    with os.fdopen(fd, "wb") as fh:
                        fh.write(part.get_payload(decode=True) or b"")
                    paths[name] = path
                elif name == "tolerance":
                    tol = float((part.get_payload(decode=True) or b"").decode("utf-8"))
                elif name == "expect":
                    if "expect" in opts:
                        raise ValueError("repeated expect field; use a comma-separated list")
                    text = (part.get_payload(decode=True) or b"").decode("utf-8").strip()
                    keys = [key.strip() for key in text.split(",")] if text else []
                    known = interpret.expected_classes()
                    for key in keys:
                        if key not in known:
                            raise ValueError(f"unknown expect class: {key!r}")
                    opts["expect"] = list(dict.fromkeys(keys))
                elif name in opts:
                    opts[name] = (part.get_payload(decode=True) or b"").decode("utf-8").strip().lower() in ("1", "true", "on", "yes")
                else:
                    raise ValueError("unknown form field")
            if not math.isfinite(tol) or not 0 < tol <= 30:
                raise ValueError("tolerance must be finite and in (0, 30]")
            spec = paths.get("spectrum")
            if not spec:
                return self._json({"error": "no spectrum file uploaded"}, 400)
            x, y = peakfind.load_spectrum(spec)
            rx = ry = None
            if "raman" in paths:
                rx, ry = peakfind.load_spectrum(paths["raman"])
            res = interpret.analyze(x, y, rx, ry, tol=tol, opts=opts)

            # downsample the plotted curve so the browser stays responsive.
            # The PLOTTED curve must be the PROCESSED one, or the chart and
            # the peak positions would not agree.
            px = res.pop("spectrum_x", x)
            py = res.pop("spectrum_y", y)
            step = max(1, len(px) // 4000)
            curve = [[float(a), float(b)] for a, b in zip(px[::step], py[::step])]

            # Exact band coordinates are independent of curve decimation.
            # Merged bands use their centroid, interpolated on the full trace.
            order = np.argsort(px)
            sx, sy = np.asarray(px)[order], np.asarray(py)[order]
            for peak in res["peaks"]:
                peak["plot_x"] = peak["wavenumber"]
                peak["plot_y"] = float(np.interp(peak["wavenumber"], sx, sy))
            if step > 1:
                curve = sorted(curve + [[p["plot_x"], p["plot_y"]] for p in res["peaks"]],
                           key=lambda point: -point[0])
            res["total_points"] = len(px)
            res["spectrum"] = curve
            res["raman_points"] = len(rx) if rx is not None else None
            return self._json(res)
        except (ValueError, UnicodeError) as exc:
            # Reader errors can contain private temporary paths.
            message = str(exc)
            for temporary in temporary_paths:
                message = message.replace(temporary, "uploaded spectrum")
            return self._json({"error": message}, 400)
        except Exception:
            self.log_error("internal analysis failure")
            return self._json({"error": "internal analysis failure"}, 500)
        finally:
            for p in temporary_paths:
                try:
                    os.unlink(p)
                except OSError:
                    pass


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args(argv)
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print("IRANA web interface: http://%s:%d" % (args.host, args.port))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")


if __name__ == "__main__":
    main()
