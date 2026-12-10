"""Login del sistema de webinars.

Es el de ATV Ops recortado: usuario y contraseña, sesión de 7 días que se renueva sola,
y —si se configura GOOGLE_CLIENT_ID— ingreso con Google para los mails cargados.
El equipo, el organigrama y el "entrar como" de Ops no viajan.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
from decouple import config
from fastapi import HTTPException
from pony.orm import db_session

from src.models import Usuario

logger = logging.getLogger("webinars.auth")

_PBKDF2_ROUNDS = 120_000
# Sesiones validadas en memoria por este tiempo antes de volver a consultar la base.
_CACHE_SESION_SEGUNDOS = 300
_CACHE_SESION: dict[int, tuple[float, dict]] = {}

_TOKEN_DIAS = 7
# Cuando al token le queda menos que esto, la request siguiente se vuelve con uno nuevo.
_TOKEN_RENOVAR_DIAS = 3

ROLES_VALIDOS = frozenset({"admin", "founder", "operaciones", "ventas"})

# La clave de desarrollo solo vale con SQLite local. En el server (Postgres) el admin se
# crea únicamente si ADMIN_PASSWORD viene en el .env.
_ADMIN_DEV = ("admin", "admin")


def olvidar_sesiones() -> None:
    _CACHE_SESION.clear()


def _secret() -> str:
    return config("SECRET_KEY", default="webinars-local-dev")


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), _PBKDF2_ROUNDS)
    return f"{salt}${digest.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
    except ValueError:
        return False
    check = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), _PBKDF2_ROUNDS)
    return secrets.compare_digest(check.hex(), digest)


def _to_response(usuario: Usuario) -> dict:
    rol = getattr(usuario, "rol", None) or "operaciones"
    if rol not in ROLES_VALIDOS:
        rol = "operaciones"
    return {
        "id": usuario.id,
        "username": usuario.username,
        "nombre": usuario.nombre,
        "rol": rol,
        "foto_url": getattr(usuario, "foto_url", None),
    }


def _emitir_token(usuario: Usuario) -> dict:
    claims = {
        "sub": str(usuario.id),
        "username": usuario.username,
        "rol": getattr(usuario, "rol", None) or "operaciones",
        "exp": datetime.now(timezone.utc) + timedelta(days=_TOKEN_DIAS),
    }
    token = jwt.encode(claims, _secret(), algorithm="HS256")
    return {"token": token, "user": _to_response(usuario)}


def renovar_token(token: str) -> str | None:
    """El mismo token con el reloj a cero, si ya le queda poco. `None` si le sobra tiempo.

    Cada request que llega con un token por vencerse se vuelve con uno nuevo: mientras
    alguien usa el sistema la sesión no se le corta. El que no entra en una semana sí
    tiene que poner la clave de nuevo.
    """
    try:
        payload = jwt.decode(token, _secret(), algorithms=["HS256"])
        vence = datetime.fromtimestamp(payload["exp"], timezone.utc)
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError, OSError):
        return None
    if vence - datetime.now(timezone.utc) > timedelta(days=_TOKEN_RENOVAR_DIAS):
        return None
    claims = {k: v for k, v in payload.items() if k != "exp"}
    claims["exp"] = datetime.now(timezone.utc) + timedelta(days=_TOKEN_DIAS)
    return jwt.encode(claims, _secret(), algorithm="HS256")


def google_client_id() -> str:
    return (config("GOOGLE_CLIENT_ID", default="") or "").strip()


def _verificar_google(credencial: str) -> dict:
    """El navegador trae un ID token de Google Identity Services. Se valida firma, emisor,
    audiencia (nuestro client id) y que el mail esté verificado."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    cid = google_client_id()
    if not cid:
        raise HTTPException(status_code=503, detail="El ingreso con Google todavía no está configurado.")
    try:
        datos = id_token.verify_oauth2_token(credencial, google_requests.Request(), cid, clock_skew_in_seconds=10)
    except ValueError:
        raise HTTPException(status_code=401, detail="No pudimos validar tu cuenta de Google. Probá de nuevo.")
    if not datos.get("email_verified") or not datos.get("email"):
        raise HTTPException(status_code=401, detail="Tu cuenta de Google no tiene el mail verificado.")
    return {"sub": str(datos["sub"]), "email": str(datos["email"]).strip().lower(), "foto": datos.get("picture")}


def _emails(usuario: Usuario) -> list[str]:
    return [e.strip().lower() for e in (usuario.emails or "").replace(",", "\n").splitlines() if e.strip()]


def _con_acceso(usuario: Usuario) -> None:
    if usuario.baja is not None:
        raise HTTPException(status_code=403, detail="Esa cuenta ya no tiene acceso.")


class AuthServices:
    def ensure_admin(self) -> None:
        """Crea el admin si no existe. La clave del .env manda: si cambió, se actualiza."""
        from src.db import ES_POSTGRES

        username = (config("ADMIN_USERNAME", default=_ADMIN_DEV[0]) or _ADMIN_DEV[0]).strip()
        nombre = (config("ADMIN_NOMBRE", default="") or "").strip() or username.capitalize()
        emails = (config("ADMIN_EMAILS", default="") or "").strip()
        password = (config("ADMIN_PASSWORD", default="") or "").strip()
        with db_session:
            existente = Usuario.get(username=username)
            if existente is None:
                if not password:
                    if ES_POSTGRES:
                        logger.warning("Admin no creado: falta ADMIN_PASSWORD en el .env.")
                        return
                    password = _ADMIN_DEV[1]
                Usuario(username=username, password_hash=_hash_password(password), nombre=nombre,
                        rol="admin", emails=emails.replace(",", "\n") or None)
                logger.info("Usuario admin creado: %s", username)
                return
            existente.rol = "admin"
            if emails and not existente.emails:
                existente.emails = emails.replace(",", "\n")
            if password and not _verify_password(password, existente.password_hash):
                existente.password_hash = _hash_password(password)
                logger.info("Clave de %s actualizada desde ADMIN_PASSWORD.", username)

    def login(self, username: str, password: str) -> dict:
        with db_session:
            usuario = Usuario.get(username=username.strip())
            if usuario is None or not _verify_password(password, usuario.password_hash):
                raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")
            _con_acceso(usuario)
            return _emitir_token(usuario)

    def login_google(self, credencial: str) -> dict:
        """Entra quien tenga ese mail cargado. El primer ingreso ata la cuenta."""
        datos = _verificar_google(credencial)
        with db_session:
            usuario = next((u for u in list(Usuario.select()) if datos["email"] in _emails(u)), None)
            if usuario is None:
                raise HTTPException(status_code=403, detail=f"{datos['email']} no tiene acceso a este sistema.")
            if usuario.google_sub and usuario.google_sub != datos["sub"]:
                raise HTTPException(status_code=403, detail="Esa cuenta de Google no coincide con la registrada.")
            _con_acceso(usuario)
            usuario.google_sub = datos["sub"]
            if datos.get("foto"):
                usuario.foto_url = datos["foto"]
            _CACHE_SESION.pop(usuario.id, None)
            return _emitir_token(usuario)

    def usuario_desde_token(self, token: str) -> dict:
        try:
            payload = jwt.decode(token, _secret(), algorithms=["HS256"])
            user_id = int(payload["sub"])
        except (jwt.InvalidTokenError, KeyError, ValueError, TypeError):
            raise HTTPException(status_code=401, detail="Sesión inválida o vencida.")

        # El vivo del webinar relee cada pocos segundos y cada request valida la sesión.
        ahora = time.monotonic()
        cacheado = _CACHE_SESION.get(user_id)
        if cacheado and ahora - cacheado[0] < _CACHE_SESION_SEGUNDOS:
            return dict(cacheado[1])

        with db_session:
            usuario = Usuario.get(id=user_id)
            if usuario is None or usuario.baja is not None:
                _CACHE_SESION.pop(user_id, None)
                raise HTTPException(status_code=401, detail="Sesión inválida o vencida.")
            datos = _to_response(usuario)
        _CACHE_SESION[user_id] = (ahora, datos)
        return dict(datos)
