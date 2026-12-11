"""Los registros de la landing del webinar: quién se anotó y qué puso en el formulario.

Entran por un endpoint público —la landing no tiene sesión— y se leen desde el panel. Lo
que acá importa cuidar es justamente esa puerta abierta: se valida cada campo, se corta
el largo, se limita cuánto puede mandar una misma IP y un campo trampa descarta a los
robots que llenan todo lo que encuentran.
"""

from __future__ import annotations

import csv
import io
import re
import time
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs

from decouple import config
from fastapi import HTTPException
from pony.orm import db_session, desc

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore[assignment]

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_UTMS = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term")

# Una misma IP puede mandar esto en la ventana. Una oficina entera detrás de un router
# entra holgada; un script que llena la tabla, no.
_LIMITE = 30
_VENTANA_SEG = 600
_envios: dict[str, deque] = defaultdict(deque)


def _zona():
    """La zona en la que se leen los días: la del público de la landing, no la del server."""
    nombre = (config("ZONA_HORARIA", default="America/Santiago") or "America/Santiago").strip()
    try:
        return ZoneInfo(nombre) if ZoneInfo else timezone(timedelta(hours=-3))
    except Exception:  # noqa: BLE001
        return timezone(timedelta(hours=-3))


def _nombre_zona() -> str:
    return (config("ZONA_HORARIA", default="America/Santiago") or "America/Santiago").strip()


def _local(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc).astimezone(_zona())


def _texto(valor, largo: int) -> str:
    return re.sub(r"\s+", " ", str(valor or "")).strip()[:largo]


def _pasa_el_limite(ip: str) -> bool:
    ahora = time.monotonic()
    cola = _envios[ip]
    while cola and ahora - cola[0] > _VENTANA_SEG:
        cola.popleft()
    if len(cola) >= _LIMITE:
        return False
    cola.append(ahora)
    # Que el diccionario no crezca para siempre con IPs que no vuelven.
    if len(_envios) > 5000:
        for k in [k for k, v in _envios.items() if not v or ahora - v[-1] > _VENTANA_SEG]:
            _envios.pop(k, None)
    return True


def olvidar_limites() -> None:
    _envios.clear()


def _utms(raw: dict) -> dict:
    """Los utm pueden venir sueltos o adentro de `utm`, que es el `location.search` entero."""
    query = str(raw.get("utm") or "")
    sueltos = parse_qs(query.lstrip("?"), keep_blank_values=False) if query else {}
    return {k: _texto(raw.get(k) or (sueltos.get(k) or [""])[0], 200) or None for k in _UTMS}


def _fila(r) -> dict:
    return {
        "id": r.id,
        "nombre": r.nombre,
        "email": r.email,
        "whatsapp": r.whatsapp or "",
        "pais": r.pais or "",
        "inversion": r.inversion or "",
        "califica": bool(r.califica),
        "edicion": r.edicion or "",
        "webinarId": r.webinar_id,
        "fuente": r.utm_source or "",
        "medio": r.utm_medium or "",
        "campania": r.utm_campaign or "",
        "contenido": r.utm_content or "",
        "veces": r.veces,
        "creadoAt": r.creado_at.isoformat() + "Z",
    }


class RegistrosServices:
    def registrar(self, raw: dict, ip: str = "") -> dict:
        """Guarda un registro de la landing. Devuelve siempre lo mismo: la landing no
        necesita saber si era nuevo, y un robot tampoco."""
        from src.models import Integracion, Registro, TrackingEvento

        if not isinstance(raw, dict):
            raise HTTPException(status_code=400, detail="Formato inválido.")
        # Campo trampa: en la landing está oculto y nadie lo completa a mano.
        if _texto(raw.get("sitio"), 50):
            return {"ok": True}
        if not _pasa_el_limite(ip or "sin-ip"):
            raise HTTPException(status_code=429, detail="Demasiados envíos. Probá en unos minutos.")

        nombre = _texto(raw.get("nombre"), 120)
        email = _texto(raw.get("email"), 200).lower()
        whatsapp = _texto(raw.get("whatsapp"), 30)
        if not nombre:
            raise HTTPException(status_code=400, detail="Falta el nombre.")
        if not _EMAIL.match(email):
            raise HTTPException(status_code=400, detail="El email no es válido.")
        if len(re.sub(r"\D", "", whatsapp)) < 8:
            raise HTTPException(status_code=400, detail="El WhatsApp no es válido.")

        edicion = _texto(raw.get("webinar") or raw.get("edicion"), 40) or None
        inversion = _texto(raw.get("inversion"), 80) or None
        califica = raw.get("califica")
        califica = True if califica is None else str(califica).lower() not in {"false", "0", "no", ""}
        utms = _utms(raw)
        token = _texto(raw.get("token"), 120)

        with db_session:
            integracion = Integracion.get(token=token) if token else None
            if integracion is not None and integracion.activo is not True:
                integracion = None
            webinar_id = integracion.webinar_id if integracion else None

            existente = Registro.select(lambda r: r.email == email and r.edicion == edicion).first()
            if existente is not None:
                # La misma persona otra vez: vale lo último que puso, y no cuenta doble.
                existente.nombre = nombre
                existente.whatsapp = whatsapp
                existente.pais = _texto(raw.get("pais"), 8) or existente.pais
                existente.inversion = inversion or existente.inversion
                existente.califica = califica
                existente.webinar_id = webinar_id or existente.webinar_id
                existente.veces += 1
                existente.actualizado_at = datetime.utcnow()
                return {"ok": True}

            Registro(
                edicion=edicion,
                webinar_id=webinar_id,
                nombre=nombre,
                email=email,
                whatsapp=whatsapp,
                pais=_texto(raw.get("pais"), 8) or None,
                inversion=inversion,
                califica=califica,
                origen=_texto(raw.get("origen"), 40) or None,
                url=_texto(raw.get("url"), 2000) or None,
                referrer=_texto(raw.get("referrer"), 2000) or None,
                **utms,
            )
            # El registro ES el opt-in del embudo: se anota acá para que el tablero del
            # webinar y esta lista cuenten lo mismo, sin depender de un segundo aviso.
            if integracion is not None:
                TrackingEvento(
                    integracion=integracion,
                    tipo="optin",
                    url=_texto(raw.get("url"), 2000) or None,
                    referrer=_texto(raw.get("referrer"), 2000) or None,
                    session_id=_texto(raw.get("sessionId"), 120) or None,
                )
        return {"ok": True}

    def _filtrados(self, edicion: str | None):
        from src.models import Registro

        filas = list(Registro.select().order_by(lambda r: desc(r.creado_at)))
        if edicion:
            filas = [r for r in filas if (r.edicion or "") == edicion]
        return filas

    def _visitas(self, filas) -> int | None:
        """Las visitas a la landing de los webinars de estos registros, si se trackean."""
        from src.models import Integracion, TrackingEvento

        ids = {r.webinar_id for r in filas if r.webinar_id}
        if not ids:
            return None
        integraciones = [i for i in list(Integracion.select()) if i.webinar_id in ids]
        if not integraciones:
            return None
        total = 0
        for i in integraciones:
            total += len(list(TrackingEvento.select(lambda e: e.integracion == i and e.tipo == "pageview")))
        return total

    def panel(self, edicion: str | None = None) -> dict:
        from src.models import Registro

        with db_session:
            todas = list(Registro.select())
            ediciones = Counter((r.edicion or "") for r in todas)
            filas = self._filtrados(edicion)
            hoy = datetime.now(_zona()).date()

            por_dia: Counter = Counter()
            for r in filas:
                por_dia[_local(r.creado_at).date()] += 1
            dias = []
            if por_dia:
                d = min(por_dia)
                fin = max(max(por_dia), hoy) if (hoy - min(por_dia)).days <= 60 else max(por_dia)
                while d <= fin:
                    dias.append({"dia": d.isoformat(), "registros": por_dia.get(d, 0)})
                    d += timedelta(days=1)

            def reparto(clave) -> list[dict]:
                c = Counter((clave(r) or "") for r in filas)
                return [{"nombre": k, "registros": v} for k, v in c.most_common()]

            total = len(filas)
            califican = sum(1 for r in filas if r.califica)
            visitas = self._visitas(filas)
            return {
                "zona": _nombre_zona(),
                "ediciones": [
                    {"edicion": k, "registros": v}
                    for k, v in sorted(ediciones.items(), key=lambda kv: kv[0], reverse=True)
                ],
                "resumen": {
                    "total": total,
                    "califican": califican,
                    "noCalifican": total - califican,
                    "hoy": por_dia.get(hoy, 0),
                    "visitas": visitas,
                },
                "porDia": dias,
                "porInversion": reparto(lambda r: r.inversion),
                "porPais": reparto(lambda r: r.pais),
                "porFuente": reparto(lambda r: r.utm_source),
                "registros": [_fila(r) for r in filas],
            }

    def csv(self, edicion: str | None = None) -> str:
        with db_session:
            filas = self._filtrados(edicion)
            salida = io.StringIO()
            w = csv.writer(salida)
            w.writerow(["Fecha", "Nombre", "Email", "WhatsApp", "Inversión", "Califica", "Clase",
                        "Fuente", "Medio", "Campaña", "Contenido"])
            for r in filas:
                w.writerow([
                    _local(r.creado_at).strftime("%d/%m/%Y %H:%M"), r.nombre, r.email, r.whatsapp or "",
                    r.inversion or "", "sí" if r.califica else "no", r.edicion or "",
                    r.utm_source or "", r.utm_medium or "", r.utm_campaign or "", r.utm_content or "",
                ])
            return salida.getvalue()

    def borrar(self, registro_id: int) -> dict:
        from src.models import Registro

        with db_session:
            r = Registro.get(id=registro_id)
            if r is None:
                raise HTTPException(status_code=404, detail="Ese registro no existe.")
            r.delete()
        return {"ok": True}
