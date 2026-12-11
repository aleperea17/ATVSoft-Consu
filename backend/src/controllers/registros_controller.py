"""Registros de la landing: la puerta pública por la que entran y el panel que los lee."""

import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

from src.controllers.auth_controller import get_current_user
from src.services.registros_services import RegistrosServices

router = APIRouter()    # /api/registros — con sesión
publico = APIRouter()   # /api/track — sin sesión, lo llama la landing
service = RegistrosServices()

ROLES = frozenset({"admin", "founder", "operaciones", "ventas"})
ROLES_BORRAR = frozenset({"admin", "founder", "operaciones"})
_MAX_BODY = 8 * 1024


def _puede(user: dict = Depends(get_current_user)) -> dict:
    if user.get("rol") not in ROLES:
        raise HTTPException(status_code=403, detail="No tenés acceso a los registros.")
    return user


def _ip(request: Request) -> str:
    # Hay dos nginx adelante: el primer valor de la cadena es quien llamó de verdad.
    cadena = request.headers.get("x-forwarded-for") or ""
    return cadena.split(",")[0].strip() or (request.client.host if request.client else "")


@publico.post("/registro")
async def registrar(request: Request):
    """El formulario de la landing. Llega como text/plain para no pedir preflight, igual
    que los eventos del SDK; el cuerpo es JSON."""
    cuerpo = await request.body()
    if len(cuerpo) > _MAX_BODY:
        return JSONResponse({"detail": "Demasiado grande."}, status_code=413)
    try:
        raw = json.loads(cuerpo or b"{}")
    except Exception:  # noqa: BLE001
        return JSONResponse({"detail": "Formato inválido."}, status_code=400)
    try:
        return JSONResponse(await run_in_threadpool(service.registrar, raw, _ip(request)))
    except HTTPException as e:
        return JSONResponse({"detail": e.detail}, status_code=e.status_code)


@router.get("")
def panel(edicion: str | None = Query(default=None), user: dict = Depends(_puede)):
    return service.panel(edicion or None)


@router.get("/exportar")
def exportar(edicion: str | None = Query(default=None), user: dict = Depends(_puede)):
    # El BOM es para Excel: sin él abre los acentos rotos.
    contenido = "﻿" + service.csv(edicion or None)
    return Response(
        content=contenido,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="registros-webinar.csv"'},
    )


@router.delete("/{registro_id}")
def borrar(registro_id: int, user: dict = Depends(_puede)):
    if user.get("rol") not in ROLES_BORRAR:
        raise HTTPException(status_code=403, detail="No podés borrar registros.")
    return service.borrar(registro_id)
