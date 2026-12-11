#!/usr/bin/env python3
"""Local web server for the IRANA browser interface.

Usage: python3.12 irana/server.py [--port 8765]
"""
import argparse
import json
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
        return self._send(404, "not found", "text/plain")

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path != "/api/analyze":
            return self._send(404, "not found", "text/plain")

        ctype = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in ctype:
            return self._json({"error": "expected multipart/form-data"}, 400)

        try:
            from email.parser import BytesParser
            from email.policy import default
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if len(raw) > MAX_UPLOAD:
                return self._json({"error": "file too large"}, 413)
            msg = BytesParser(policy=default).parsebytes(
                b"Content-Type: " + ctype.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + raw)
        except Exception as exc:
            return self._json({"error": "could not parse upload: %s" % exc}, 400)

        paths = {}
        for part in msg.iter_parts():
            name = part.get_param("name", header="content-disposition")
            filename = part.get_filename()
            if not filename:
                continue
            data = part.get_payload(decode=True) or b""
            suffix = os.path.splitext(filename)[1] or ".txt"
            fd, path = tempfile.mkstemp(suffix=suffix)
            with os.fdopen(fd, "wb") as fh:
                fh.write(data)
            paths[name] = path
            tol = None

        tol = 6.0
        opts = {"auto_abs": True, "baseline": False, "atr": False,
                "organometallic": False}
        for part in msg.iter_parts():
            name = part.get_param("name", header="content-disposition")
            if name == "tolerance" and not part.get_filename():
                try:
                    tol = float(part.get_content())
                except (TypeError, ValueError):
                    tol = 6.0
            elif name in opts and not part.get_filename():
                value = (part.get_content() or "").strip().lower()
                opts[name] = value in ("1", "true", "on", "yes")

        try:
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

            # Each peak carries the coordinates of the POINT THAT WAS
            # PLOTTED. The curve is downsampled, so a peak's index into the
            # FULL spectrum does not index the plotted curve; sending the
            # plotted coordinates means the browser cannot place a marker on
            # the wrong point. The intensity is the ORIGINAL one, which is
            # not on the plotted axis after a %T -> absorbance conversion or
            # a baseline subtraction.
            for peak in res["peaks"]:
                i = peak.get("index")
                plotted = i // step if isinstance(i, int) and 0 <= i < len(px) else None
                if plotted is not None and plotted < len(curve):
                    peak["plot_x"] = curve[plotted][0]
                    peak["plot_y"] = curve[plotted][1]
                else:
                    peak["plot_x"] = peak["wavenumber"]
                    peak["plot_y"] = peak.get("intensity", 0.0)
            res["spectrum"] = curve
            res["raman_points"] = len(rx) if rx is not None else None
            return self._json(res)
        except Exception as exc:
            return self._json({"error": "%s: %s" % (type(exc).__name__, exc)}, 400)
        finally:
            for p in paths.values():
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
