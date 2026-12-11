"""Sirve la landing en la compu para probarla, con /api apuntando al backend local.

En el servidor esto lo hace nginx (ver nginx-landing.conf). Acá alcanza con la librería
estándar:  python deploy/landing-local.py  →  http://localhost:5191
"""

import os
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent / "landing"
BACKEND = os.environ.get("BACKEND", "http://localhost:8020")
PUERTO = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else 5191))


class Landing(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(RAIZ), **kw)

    def _proxy(self):
        largo = int(self.headers.get("Content-Length") or 0)
        cuerpo = self.rfile.read(largo) if largo else None
        pedido = urllib.request.Request(BACKEND + self.path, data=cuerpo, method=self.command)
        for h in ("Content-Type", "Origin"):
            if self.headers.get(h):
                pedido.add_header(h, self.headers[h])
        try:
            r = urllib.request.urlopen(pedido, timeout=30)
        except urllib.error.HTTPError as e:
            r = e
        datos = r.read()
        self.send_response(r.status if hasattr(r, "status") else r.code)
        self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def do_GET(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        limpio = self.path.split("?")[0]
        if limpio == "/":
            self.path = "/webinar.html"
        elif "." not in limpio.rsplit("/", 1)[-1] and (RAIZ / (limpio.strip("/") + ".html")).exists():
            self.path = limpio + ".html"   # /privacidad → privacidad.html, como en nginx
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        self.send_error(404)


if __name__ == "__main__":
    print(f"Landing en http://localhost:{PUERTO}  (API → {BACKEND})")
    ThreadingHTTPServer(("127.0.0.1", PUERTO), Landing).serve_forever()
