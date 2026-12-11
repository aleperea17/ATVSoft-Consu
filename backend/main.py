"""Sistema de webinars: el módulo de ATV Ops, andando solo.

Trae lo que el módulo necesita para funcionar —webinars, tracking de landings, Zoom,
Meta Ads, Typeform, claves y login— y nada más. No arranca ninguna tarea en segundo
plano: todo se lee cuando alguien abre la pantalla o cuando llega un aviso de afuera.
"""

from contextlib import asynccontextmanager
import logging
import time

from decouple import config
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from starlette.middleware.base import BaseHTTPMiddleware

from src.controllers.auth_controller import router as auth_router
from src.controllers.claves_controller import router as claves_router
from src.controllers.integraciones_controller import router as integraciones_router
from src.controllers.meta_controller import router as meta_router
from src.controllers.registros_controller import publico as registro_publico_router
from src.controllers.registros_controller import router as registros_router
from src.controllers.track_controller import router as track_router
from src.controllers.webinars_controller import router as webinars_router
from src.db import init_db
from src.gzip_json import GZipJson
from src.services.auth_services import AuthServices

_log = logging.getLogger("webinars")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    AuthServices().ensure_admin()
    yield


app = FastAPI(title=config("APP_NOMBRE", default="Webinars"), lifespan=lifespan)
app.add_middleware(GZipJson)


class TrackCorsMiddleware(BaseHTTPMiddleware):
    """CORS abierto solo para /api/track: las landings viven en cualquier dominio.

    Se devuelve el origen que pidió en vez de "*" porque navigator.sendBeacon —el
    transporte del SDK— manda en modo credenciales, y ahí el navegador rechaza el
    comodín y ni siquiera despacha el pedido. Abierto sigue siendo abierto: lo que
    autoriza a escribir es el token de la integración, no el dominio.

    Este middleware es el único dueño del CORS de /api/track: pisa lo que haya puesto
    el controlador. Si hay que tocar una cabecera, se toca acá.
    """

    async def dispatch(self, request, call_next):
        if not request.url.path.startswith("/api/track"):
            return await call_next(request)
        origen = request.headers.get("origin")
        headers = {
            "Access-Control-Allow-Origin": origen or "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Max-Age": "86400",
        }
        if origen:
            headers["Access-Control-Allow-Credentials"] = "true"
            headers["Vary"] = "Origin"
        if request.method == "OPTIONS":
            return Response(status_code=204, headers=headers)
        response = await call_next(request)
        for k, v in headers.items():
            response.headers[k] = v
        return response


origins = [
    origin.strip()
    for origin in config(
        "CORS_ORIGINS",
        default="http://localhost:5173,http://localhost:5190",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # El token renovado viaja en este header. Sin exponerlo, el navegador no deja leerlo
    # cuando el front corre en otro puerto (desarrollo) y la sesión se vencería igual.
    expose_headers=["X-Token-Nuevo"],
)
# Después del CORS general: en Starlette el último middleware entra primero.
app.add_middleware(TrackCorsMiddleware)


class TiempoMiddleware(BaseHTTPMiddleware):
    """Anota en el log cada pedido que tardó más de lo tolerable."""

    UMBRAL_MS = 1500

    async def dispatch(self, request, call_next):
        t = time.perf_counter()
        response = await call_next(request)
        ms = int((time.perf_counter() - t) * 1000)
        if ms >= self.UMBRAL_MS:
            _log.warning("Lento: %s %s → %d ms", request.method, request.url.path, ms)
        response.headers["Server-Timing"] = f"app;dur={ms}"
        return response


app.add_middleware(TiempoMiddleware)

app.include_router(auth_router, prefix="/api/auth", tags=["auth"])
app.include_router(webinars_router, prefix="/api/webinars", tags=["webinars"])
app.include_router(integraciones_router, prefix="/api/integraciones", tags=["integraciones"])
# Las credenciales de las plataformas. Nunca devuelve un secreto entero.
app.include_router(claves_router, prefix="/api/claves", tags=["claves"])
# Sin sesión: el script de la landing se autentica con el token de la integración, y
# Zoom con la firma de su secret token.
app.include_router(track_router, prefix="/api/track", tags=["track"])
app.include_router(registro_publico_router, prefix="/api/track", tags=["track"])
app.include_router(registros_router, prefix="/api/registros", tags=["registros"])
app.include_router(meta_router, prefix="/api/meta", tags=["meta"])


@app.get("/health")
def health():
    return {"status": "ok"}
