"""Los registros de la landing: entran sin sesión, se leen con sesión.

La puerta es pública, así que lo que se prueba primero es lo que no tiene que pasar:
datos inválidos, robots, el mismo formulario mandado dos veces y una IP que insiste.
"""

import json

import pytest
from fastapi.testclient import TestClient

import main
from src.services import registros_services

EDICION = "2026-12-14T19:00:00-03:00"


@pytest.fixture(scope="module")
def api():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture(scope="module")
def sesion(api):
    r = api.post("/api/auth/login", json={"username": "admin", "password": "admin"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(autouse=True)
def _sin_limite():
    registros_services.olvidar_limites()


def mandar(api, **datos):
    base = {"nombre": "Ana Prueba", "email": "ana@ejemplo.com", "whatsapp": "+56 9 1234 5678",
            "pais": "+56", "inversion": "$500.000 a $1.000.000", "califica": True,
            "origen": "webinar", "webinar": EDICION, "utm": "?utm_source=ig&utm_campaign=reel-1"}
    base.update(datos)
    # Igual que la landing: text/plain con el JSON adentro.
    return api.post("/api/track/registro", content=json.dumps(base),
                    headers={"Content-Type": "text/plain;charset=utf-8"})


def test_el_panel_pide_sesion(api):
    assert api.get("/api/registros").status_code == 401
    assert api.get("/api/registros/exportar").status_code == 401


def test_entra_un_registro_y_se_ve_en_el_panel(api, sesion):
    assert mandar(api).json() == {"ok": True}
    p = api.get("/api/registros", headers=sesion).json()
    assert p["resumen"]["total"] == 1 and p["resumen"]["califican"] == 1
    r = p["registros"][0]
    assert (r["nombre"], r["email"], r["fuente"], r["campania"]) == ("Ana Prueba", "ana@ejemplo.com", "ig", "reel-1")
    assert p["ediciones"] == [{"edicion": EDICION, "registros": 1}]
    assert p["porInversion"] == [{"nombre": "$500.000 a $1.000.000", "registros": 1}]
    assert sum(d["registros"] for d in p["porDia"]) == 1


def test_el_mismo_mail_dos_veces_es_una_persona(api, sesion):
    mandar(api, email="ANA@ejemplo.com", inversion="Menos de $500.000", califica=False)
    p = api.get("/api/registros", headers=sesion).json()
    assert p["resumen"]["total"] == 1
    assert p["registros"][0]["veces"] == 2 and p["registros"][0]["califica"] is False
    assert p["resumen"]["noCalifican"] == 1


def test_datos_invalidos_no_entran(api, sesion):
    assert mandar(api, email="sin-arroba").status_code == 400
    assert mandar(api, nombre="  ").status_code == 400
    assert mandar(api, whatsapp="123").status_code == 400
    assert api.post("/api/track/registro", content="no es json").status_code == 400
    assert api.post("/api/track/registro", content="x" * 9000).status_code == 413
    assert api.get("/api/registros", headers=sesion).json()["resumen"]["total"] == 1


def test_el_robot_que_llena_el_campo_trampa_no_se_guarda(api, sesion):
    assert mandar(api, email="robot@ejemplo.com", sitio="http://spam").json() == {"ok": True}
    assert api.get("/api/registros", headers=sesion).json()["resumen"]["total"] == 1


def test_una_ip_que_insiste_se_frena(api):
    codigos = [mandar(api, email=f"p{i}@ejemplo.com", webinar="otra-clase").status_code for i in range(32)]
    assert codigos[:30] == [200] * 30 and codigos[30:] == [429, 429]


def test_se_filtra_por_clase_y_se_exporta(api, sesion):
    p = api.get("/api/registros", headers=sesion, params={"edicion": EDICION}).json()
    assert p["resumen"]["total"] == 1 and len(p["ediciones"]) == 2
    csv = api.get("/api/registros/exportar", headers=sesion, params={"edicion": EDICION})
    assert csv.status_code == 200 and csv.headers["content-type"].startswith("text/csv")
    lineas = csv.text.lstrip("﻿").strip().splitlines()
    assert lineas[0].startswith("Fecha,Nombre,Email,WhatsApp") and len(lineas) == 2
    assert "ana@ejemplo.com" in lineas[1]


def test_con_el_token_del_webinar_el_registro_cuenta_como_optin(api, sesion):
    w = api.post("/api/webinars", headers=sesion, json={"nombre": "Clase con landing"}).json()
    token = api.post(f"/api/integraciones/asegurar/{w['id']}", headers=sesion).json()["token"]
    api.post("/api/track/event", content=json.dumps({"token": token, "tipo": "pageview"}))
    mandar(api, email="con-token@ejemplo.com", webinar="clase-token", token=token)
    mandar(api, email="con-token@ejemplo.com", webinar="clase-token", token=token)  # repetido: no suma
    p = api.get("/api/registros", headers=sesion, params={"edicion": "clase-token"}).json()
    assert p["registros"][0]["webinarId"] == w["id"] and p["resumen"]["visitas"] == 1
    panel = api.get("/api/integraciones/panel", headers=sesion).json()
    assert json.dumps(panel).count('"optin": 1') >= 1


def test_borrar_un_registro(api, sesion):
    p = api.get("/api/registros", headers=sesion, params={"edicion": "clase-token"}).json()
    rid = p["registros"][0]["id"]
    assert api.delete(f"/api/registros/{rid}", headers=sesion).json() == {"ok": True}
    assert api.delete(f"/api/registros/{rid}", headers=sesion).status_code == 404


def test_inventar_el_encabezado_no_saltea_el_limite(api):
    """Detrás de los dos nginx, la IP que cuenta es la que anotó el del servidor."""
    def enviar(i):
        cadena = f"10.9.{i}.1, 200.50.60.70, 172.18.0.1"   # inventada, real, contenedor
        return api.post("/api/track/registro", headers={"X-Forwarded-For": cadena}, content=json.dumps({
            "nombre": "Insistente", "email": f"x{i}@ejemplo.com", "whatsapp": "+56 9 1111 2222",
            "webinar": "clase-encabezado"})).status_code
    codigos = [enviar(i) for i in range(32)]
    assert codigos[:30] == [200] * 30 and codigos[30:] == [429, 429]
    # Otra persona, desde otra IP real, entra sin problema.
    otra = api.post("/api/track/registro", headers={"X-Forwarded-For": "200.50.60.99, 172.18.0.1"},
                    content=json.dumps({"nombre": "Otra", "email": "otra@ejemplo.com",
                                        "whatsapp": "+56 9 3333 4444", "webinar": "clase-encabezado"}))
    assert otra.status_code == 200
