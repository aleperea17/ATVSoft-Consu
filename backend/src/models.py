"""Las entidades del sistema de webinars.

Son las mismas de ATV Ops, sin tocar un campo: `Webinar`, `ZoomEvento`, `Integracion`,
`TrackingEvento` y `ConexionApi`. `Usuario` viene recortado a lo que hace falta para
entrar; lo demás de Ops (equipo, daily, organigrama) no viaja.
"""

from datetime import datetime

from pony.orm import LongStr, Optional, PrimaryKey, Required, Set

from src.db import DB_SCHEMA, ES_POSTGRES, db


def _tabla(postgres: str, sqlite: str):
    """En Postgres cada tabla vive en el esquema del sistema; en SQLite local se usa el
    nombre de la entidad."""
    return (DB_SCHEMA, postgres) if ES_POSTGRES else sqlite


class Usuario(db.Entity):
    _table_ = _tabla("usuarios", "Usuario")

    id = PrimaryKey(int, auto=True)
    username = Required(str, unique=True)
    password_hash = Required(str)
    nombre = Optional(str)
    # admin | operaciones | ventas
    rol = Required(str, default="operaciones")
    creado_at = Required(datetime, default=datetime.utcnow)
    # Los mails de Google con los que puede entrar (uno por línea) y el `sub` que queda
    # atado en el primer ingreso. Solo se usa si se configura GOOGLE_CLIENT_ID.
    emails = Optional(str, nullable=True)
    google_sub = Optional(str, nullable=True)
    foto_url = Optional(str, nullable=True)
    # Quien ya no tiene acceso. No se borra: queda el rastro de quién cargó qué.
    baja = Optional(datetime, nullable=True)


class ConexionApi(db.Entity):
    """Las credenciales de las plataformas que el sistema consulta: Meta Ads, Zoom y
    Typeform. Se cargan desde la pantalla de Claves."""

    _table_ = _tabla("conexiones_api", "ConexionApi")

    id = PrimaryKey(int, auto=True)
    plataforma = Required(str, unique=True)
    credenciales = Required(str, default="{}")   # JSON
    origen = Optional(str)                       # de dónde salieron
    actualizado_por = Optional(str)
    actualizado_at = Required(datetime, default=datetime.utcnow)


class Webinar(db.Entity):
    """Un webinar como entidad propia: configuración, ads y métricas por evento.

    Cada uno es independiente. Duplicar uno anterior hereda landing, Calendly, CTA y
    benchmarks; solo cambia fecha, tema y campañas. Así se escala sin hardcodear.
    """

    _table_ = _tabla("webinars", "Webinar")

    id = PrimaryKey(int, auto=True)
    nombre = Required(str)
    # borrador | configurado | en_vivo | finalizado
    estado = Required(str, default="borrador", index=True)
    fecha_hora = Optional(datetime, index=True, nullable=True)
    tema = Optional(str, nullable=True)              # ángulo / tema del pitch
    # call_funnel | checkout | formulario
    cta_tipo = Required(str, default="call_funnel")
    precio_usd = Required(float, default=0.0)
    landing_url = Optional(str, nullable=True)
    thank_you_url = Optional(str, nullable=True)
    calendly_url = Optional(str, nullable=True)
    whatsapp_grupo = Optional(str, nullable=True)
    # Id numérico del webinar en Zoom. Es lo que ata este evento con su reporte de
    # asistencia: sin esto no se puede traer quién entró ni cuánto se quedó.
    zoom_webinar_id = Optional(str, nullable=True)
    # JSON: [{id, nombre}] campañas Meta que mandan tráfico a este webinar
    campanias_ads = Required(str, default="[]")
    # JSON: benchmarks / metas del funnel de este evento
    benchmarks = Required(str, default="{}")
    # JSON: métricas cargadas o sincronizadas (registros, shows, etc.)
    metricas = Required(str, default="{}")
    plantilla_de_id = Optional(int, nullable=True)  # id del webinar del que se duplicó
    notas = Optional(LongStr, nullable=True)
    creado_por = Optional(str, nullable=True)
    actualizado_por = Optional(str, nullable=True)
    creado_at = Required(datetime, default=datetime.utcnow)
    actualizado_at = Required(datetime, default=datetime.utcnow)
    borrado_at = Optional(datetime, nullable=True)


class ZoomEvento(db.Entity):
    """Cada entrada y salida de un webinar, como la avisa Zoom en el momento.

    Es la otra puerta al tiempo real. La API de métricas en vivo de Zoom pide plan
    Business; los webhooks los manda igual y cuentan lo mismo: quién está adentro ahora,
    cuánto fue el pico y a qué hora arrancó.

    Se guarda el evento crudo y no un contador. Un contador en memoria se pierde cuando
    el contenedor se reinicia en medio del webinar, que es justo cuando no se puede
    perder; con los eventos, el estado se vuelve a armar leyendo la tabla.
    """

    _table_ = _tabla("zoom_eventos", "ZoomEvento")

    id = PrimaryKey(int, auto=True)
    webinar_zoom_id = Required(str, index=True)
    # Id que Zoom le da a la persona en ESA conexión. Quien se cae y vuelve entra con
    # otro, por eso el cruce fino se hace por email cuando hay. Va opcional porque el
    # inicio y el fin del webinar no son de nadie.
    participante_id = Optional(str)
    email = Optional(str, nullable=True)
    nombre = Optional(str, nullable=True)
    tipo = Required(str)  # entra | sale | inicio | fin
    at = Required(datetime, index=True)
    recibido_at = Required(datetime, default=datetime.utcnow)


class Integracion(db.Entity):
    """Conector público para que una landing mande eventos acá.

    Cada integración tiene un token: el script o el pixel lo usa sin sesión de usuario.
    """

    _table_ = _tabla("integraciones", "Integracion")

    id = PrimaryKey(int, auto=True)
    nombre = Required(str)
    tipo = Required(str, default="landing", index=True)
    token = Required(str, unique=True, index=True)
    webinar_id = Optional(int, nullable=True, index=True)
    activo = Required(bool, default=True)
    # El piso desde el que cuenta el script, como JSON {"pageview": 290, "optin": 11, …}.
    #
    # Existe porque una landing suele venir midiendo con su propio contador antes de que
    # le peguen el script. Sin esto, la única forma de reflejar lo que ya pasó sería
    # escribir a mano los números —y el primer evento nuevo los pisa— o inventar filas de
    # eventos que nadie recibió. El piso se suma a lo contado: lo de antes queda dicho,
    # lo nuevo se apila encima, y las dos cosas siguen siendo distinguibles.
    base = Optional(str, nullable=True)
    creado_por = Optional(str, nullable=True)
    creado_at = Required(datetime, default=datetime.utcnow)
    actualizado_at = Required(datetime, default=datetime.utcnow)
    eventos = Set("TrackingEvento")


class TrackingEvento(db.Entity):
    """Un hit recibido por una integración (pageview de landing, etc.)."""

    _table_ = _tabla("tracking_eventos", "TrackingEvento")

    id = PrimaryKey(int, auto=True)
    integracion = Required(Integracion)
    tipo = Required(str, default="pageview", index=True)
    url = Optional(str, nullable=True)
    referrer = Optional(str, nullable=True)
    session_id = Optional(str, nullable=True, index=True)
    creado_at = Required(datetime, default=datetime.utcnow, index=True)


class Registro(db.Entity):
    """Una persona que se anotó en la landing del webinar, con lo que puso en el formulario.

    El tracking de landings cuenta cuántos se anotaron; esto guarda quiénes. Es la lista
    con la que se sale a escribir y a llamar, y lo que antes solo quedaba en una planilla.
    """

    _table_ = _tabla("registros", "Registro")

    id = PrimaryKey(int, auto=True)
    # A qué clase se anotó: la fecha de inicio que trae la landing (ISO). La misma landing
    # sirve para la clase siguiente cambiándole la fecha, y los registros no se mezclan.
    edicion = Optional(str, nullable=True, index=True)
    # El webinar del sistema, cuando la landing manda el token de su tracking.
    webinar_id = Optional(int, nullable=True, index=True)
    nombre = Required(str)
    email = Required(str, index=True)
    whatsapp = Optional(str, nullable=True)
    pais = Optional(str, nullable=True)        # el prefijo elegido: +56, +54…
    inversion = Optional(str, nullable=True)   # la respuesta textual del formulario
    # Lo decide la landing: quien puede invertir menos del piso va a otro camino.
    califica = Required(bool, default=True)
    origen = Optional(str, nullable=True)
    utm_source = Optional(str, nullable=True)
    utm_medium = Optional(str, nullable=True)
    utm_campaign = Optional(str, nullable=True)
    utm_content = Optional(str, nullable=True)
    utm_term = Optional(str, nullable=True)
    url = Optional(str, nullable=True)
    referrer = Optional(str, nullable=True)
    # Quien manda el formulario dos veces es una sola persona: se actualiza y se cuenta.
    veces = Required(int, default=1)
    creado_at = Required(datetime, default=datetime.utcnow, index=True)
    actualizado_at = Required(datetime, default=datetime.utcnow)
