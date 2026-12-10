"""
Las credenciales de las plataformas que el sistema consulta: Meta Ads, Zoom y Typeform.

Viven en la base y se cargan desde la pantalla de Claves. Es el mismo servicio de ATV Ops,
sin las plataformas que acá no se usan (Instagram, ManyChat, YouTube, Calendar, Fathom).
"""

from __future__ import annotations

import json
import logging
import threading
from datetime import datetime

logger = logging.getLogger("webinars.conexiones")

# Con qué marca queda una credencial guardada desde la pantalla. Los servicios preguntan
# por esto (`editada_aca`) para decidir si le gana al valor del `.env`.
ORIGEN_PANEL = "panel"

# Qué campos tiene cada plataforma y cuáles son secretos. Es la fuente única: la pantalla
# dibuja el formulario con esto y el guardado rechaza cualquier campo que no esté acá, así
# no se llena la credencial de basura tipeada.
CAMPOS = {
    "meta_ads": [
        {"clave": "access_token", "label": "Access token", "secreto": True,
         "ayuda": "Token del Ads Manager. Vence a los ~60 días."},
        {"clave": "ad_account_id", "label": "Ad account ID", "secreto": False,
         "ayuda": "Con el prefijo act_ si lo lleva."},
    ],
    # El formulario donde se agenda la llamada: es el CTA del webinar.
    "typeform": [
        {"clave": "access_token", "label": "Personal token", "secreto": True,
         "ayuda": "De typeform.com → Account → Personal tokens, con permiso de lectura."},
        {"clave": "form_id", "label": "ID del formulario", "secreto": False,
         "ayuda": "El código de la URL: form.typeform.com/to/XXXXXXXX"},
    ],
    # App "Server-to-Server OAuth" de Zoom. No vence: el token se pide en cada llamada
    # con estas tres claves, así que no hay que renovarlo a mano como el de Meta.
    "zoom": [
        {"clave": "account_id", "label": "Account ID", "secreto": False,
         "ayuda": "De la app Server-to-Server OAuth, no el número de cuenta de la factura."},
        {"clave": "client_id", "label": "Client ID", "secreto": False},
        {"clave": "client_secret", "label": "Client secret", "secreto": True},
        {"clave": "secret_token", "label": "Secret token (webhooks)", "secreto": True,
         "ayuda": "De la solapa Feature. Con esto se verifica que el aviso del vivo lo mandó Zoom."},
    ],
}

ETIQUETAS = {
    "meta_ads": "Meta Ads Manager",
    "typeform": "Typeform · agendas",
    "zoom": "Zoom Webinars",
}

_cache: dict = {}
_lock = threading.Lock()
CACHE_SEGUNDOS = 300


def obtener(plataforma: str) -> dict:
    """Las credenciales de una plataforma. Vacío si todavía no se cargaron."""
    from pony.orm import db_session

    from src.models import ConexionApi

    with _lock:
        guardado = _cache.get(plataforma)
        if guardado and (datetime.utcnow() - guardado["at"]).total_seconds() < CACHE_SEGUNDOS:
            return guardado["data"]
    datos: dict = {}
    try:
        with db_session:
            fila = ConexionApi.get(plataforma=plataforma)
            if fila is not None:
                datos = json.loads(fila.credenciales or "{}")
    except Exception as e:  # noqa: BLE001
        logger.warning("No se pudieron leer las credenciales de %s: %s", plataforma, str(e)[:160])
    with _lock:
        _cache[plataforma] = {"at": datetime.utcnow(), "data": datos}
    return datos if isinstance(datos, dict) else {}


def editada_aca(plataforma: str) -> bool:
    """Si esa credencial se guardó desde la pantalla de Claves.

    Algunos servicios aceptan el valor también por `.env`: lo que alguien escribió en la
    pantalla a propósito le gana.
    """
    from pony.orm import db_session

    from src.models import ConexionApi

    try:
        with db_session:
            fila = ConexionApi.get(plataforma=plataforma)
            return fila is not None and (fila.origen or "") == ORIGEN_PANEL
    except Exception:  # noqa: BLE001
        return False


def guardar(plataforma: str, credenciales: dict, quien: str = "") -> None:
    """Actualiza una credencial (por ejemplo, un token que venció)."""
    from pony.orm import db_session

    from src.models import ConexionApi

    with db_session:
        fila = ConexionApi.get(plataforma=plataforma)
        if fila is None:
            ConexionApi(plataforma=plataforma, credenciales=json.dumps(credenciales),
                        origen=ORIGEN_PANEL, actualizado_por=quien[:80])
        else:
            fila.credenciales = json.dumps(credenciales)
            fila.origen = ORIGEN_PANEL
            fila.actualizado_por = quien[:80]
            fila.actualizado_at = datetime.utcnow()
    with _lock:
        _cache.pop(plataforma, None)
    # Lo que ya trajo Meta con la credencial vieja queda guardado diez minutos: si no se
    # tira, cambiar la cuenta o el token no se nota hasta que vence el caché y parece que
    # guardar no hizo nada.
    if plataforma == "meta_ads":
        try:
            from src.services import meta_services

            meta_services.olvidar_cache()
        except Exception as e:  # noqa: BLE001
            logger.warning("No se pudo limpiar el caché de Meta: %s", str(e)[:120])


def enmascarar(valor) -> str:
    """Nunca el valor entero.

    Los últimos cuatro alcanzan para la única pregunta que se hace mirando la pantalla:
    "¿esta es la que renové o la que venció?". Con el valor completo la pantalla pasa a
    ser un lugar de donde copiar tokens.
    """
    texto = str(valor)
    if len(texto) <= 8:
        return texto
    return f"…{texto[-4:]} · {len(texto)} caracteres"


def estado() -> list[dict]:
    """Qué credenciales hay cargadas, sin mostrar ningún secreto."""
    from pony.orm import db_session

    from src.models import ConexionApi

    try:
        with db_session:
            return [{
                "plataforma": c.plataforma,
                "origen": c.origen or "",
                "actualizadoAt": c.actualizado_at.isoformat() if c.actualizado_at else None,
                "campos": {k: enmascarar(v) for k, v in json.loads(c.credenciales or "{}").items()
                           if not isinstance(v, (list, dict))},
                # En Python 3.13 el decompilador de Pony se rompe con `select(c for c in …)`:
                # la lista sale de la entidad y se ordena acá.
            } for c in sorted(list(ConexionApi.select()), key=lambda x: x.plataforma)]
    except Exception as e:  # noqa: BLE001
        logger.warning("No se pudo leer el estado de las conexiones: %s", str(e)[:160])
        return []


def para_la_vista() -> list[dict]:
    """Las plataformas con sus campos, el valor enmascarado y cuándo se tocó.

    Devuelve todas las de CAMPOS, tenga o no fila en la base: una plataforma sin cargar
    tiene que verse como un formulario vacío, no desaparecer de la pantalla.
    """
    guardado = {c["plataforma"]: c for c in estado()}
    salida = []
    for plataforma, campos in CAMPOS.items():
        fila = guardado.get(plataforma) or {}
        valores = fila.get("campos") or {}
        salida.append({
            "plataforma": plataforma,
            "etiqueta": ETIQUETAS.get(plataforma, plataforma),
            "origen": fila.get("origen") or "",
            "actualizadoAt": fila.get("actualizadoAt"),
            "campos": [{**c, "valor": valores.get(c["clave"], "")} for c in campos],
            "cargada": bool(valores),
        })
    return salida


def actualizar(plataforma: str, cambios: dict, quien: str = "") -> dict:
    """Pisa solo los campos que vinieron con algo.

    Un campo vacío significa "no lo toques", no "borralo": el formulario muestra los
    secretos enmascarados, así que si guardara lo que ve en pantalla los borraría todos.
    Para vaciar uno a propósito se manda la palabra BORRAR.
    """
    if plataforma not in CAMPOS:
        raise ValueError(f"Plataforma desconocida: {plataforma}")
    permitidos = {c["clave"] for c in CAMPOS[plataforma]}
    desconocidos = set(cambios) - permitidos
    if desconocidos:
        raise ValueError(f"Campos que no existen en {plataforma}: {', '.join(sorted(desconocidos))}")

    actuales = dict(obtener(plataforma))
    tocados = []
    for clave, valor in cambios.items():
        texto = str(valor or "").strip()
        if not texto:
            continue
        actuales[clave] = "" if texto == "BORRAR" else texto
        tocados.append(clave)
    if not tocados:
        return {"ok": True, "cambiados": []}

    guardar(plataforma, actuales, quien)
    return {"ok": True, "cambiados": tocados}
