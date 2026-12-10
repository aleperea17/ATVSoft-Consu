"""El sistema andando solo, de punta a punta, sin nada de ATV Ops alrededor.

Es la prueba de que el módulo se despegó: entra el admin, crea un webinar, la landing
manda eventos con su token y el tablero los cuenta; la Fase 3 se carga a mano y calcula.
"""

import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture(scope="module")
def api():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture(scope="module")
def sesion(api):
    r = api.post("/api/auth/login", json={"username": "admin", "password": "admin"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["rol"] == "admin"
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_sin_sesion_no_entra(api):
    assert api.get("/api/webinars").status_code == 401
    assert api.post("/api/auth/login", json={"username": "admin", "password": "mal"}).status_code == 401
    assert api.get("/health").json() == {"status": "ok"}


def test_webinar_con_tracking_de_punta_a_punta(api, sesion):
    r = api.post("/api/webinars", headers=sesion, json={
        "nombre": "Webinar de prueba", "fechaHora": "2031-03-10 19:00",
        "landingUrl": "https://ejemplo.com/webinar", "calendlyUrl": "https://calendly.com/x/y"})
    assert r.status_code == 200, r.text
    w = r.json()
    assert w["estado"] == "configurado" and [f["id"] for f in w["fases"]] == ["registro", "dia", "post"]

    # Al crear el webinar nace su token de tracking.
    integraciones = api.get("/api/integraciones", headers=sesion).json()["integraciones"]
    token = next(i["token"] for i in integraciones if i["webinarId"] == w["id"])

    # La landing manda eventos sin sesión, solo con el token.
    for tipo in ("pageview", "pageview", "pageview", "optin", "thank_you"):
        r = api.post("/api/track/event", json={"token": token, "tipo": tipo, "url": "https://ejemplo.com/webinar"})
        assert r.status_code == 200, r.text
    assert api.post("/api/track/event", json={"token": "no-existe", "tipo": "pageview"}).status_code in (401, 404)
    assert "data-token" in api.get("/api/track/sdk.js").text

    m = api.get(f"/api/webinars/{w['id']}", headers=sesion).json()["metricas"]
    assert m["visitasLanding"] == 3 and m["optins"] == 1 and m["thankYou"] == 1
    # Landing de un paso: sin registros cargados, el opt-in es el registro.
    assert m["registros"] == 1 and m["registrosDerivados"] is True


def test_la_fase_3_se_carga_a_mano(api, sesion):
    w = api.post("/api/webinars", headers=sesion, json={"nombre": "Fase 3 a mano"}).json()
    r = api.patch(f"/api/webinars/{w['id']}", headers=sesion, json={"metricas": {
        "booked": 8, "llamadasAgendadas": 8, "showsLlamadas": 6, "cierres": 2,
        "cashUsd": 5000, "senasUsd": 1000, "pif": 1}})
    assert r.status_code == 200, r.text
    m = api.get(f"/api/webinars/{w['id']}", headers=sesion).json()["metricas"]
    assert m["llamadasAgendadas"] == 8 and m["showsLlamadas"] == 6 and m["cierres"] == 2
    assert m["showRateCalls"] == 75.0 and m["closeRate"] == 33.3
    # El AOV no cuenta las señas: (5000 - 1000) / 2.
    assert m["cashUsd"] == 5000 and m["aov"] == 2000 and m["pifRate"] == 50.0


def test_duplicar_listar_y_borrar(api, sesion):
    w = api.post("/api/webinars", headers=sesion, json={"nombre": "Original", "landingUrl": "https://a.com"}).json()
    copia = api.post(f"/api/webinars/{w['id']}/duplicar", headers=sesion, json={"nombre": "La copia"}).json()
    assert copia["plantillaDeId"] == w["id"] and copia["landingUrl"] == "https://a.com"
    ids = [x["id"] for x in api.get("/api/webinars", headers=sesion).json()["webinars"]]
    assert w["id"] in ids and copia["id"] in ids
    assert api.delete(f"/api/webinars/{copia['id']}", headers=sesion).json()["ok"] is True
    assert copia["id"] not in [x["id"] for x in api.get("/api/webinars", headers=sesion).json()["webinars"]]
    assert api.get(f"/api/webinars/{copia['id']}", headers=sesion).status_code == 404


def test_claves_solo_las_tres_plataformas_y_sin_secretos(api, sesion):
    plataformas = api.get("/api/claves", headers=sesion).json()["plataformas"]
    assert {p["plataforma"] for p in plataformas} == {"meta_ads", "typeform", "zoom"}
    secreto = "EAAB" + "x" * 60
    r = api.put("/api/claves/meta_ads", headers=sesion, json={"access_token": secreto, "ad_account_id": "act_123"})
    assert r.status_code == 200 and secreto not in r.text
    assert api.put("/api/claves/instagram", headers=sesion, json={"x": "1"}).status_code == 400


def test_sin_zoom_ni_typeform_cargados_avisa_en_vez_de_romper(api, sesion):
    w = api.post("/api/webinars", headers=sesion, json={"nombre": "Sin Zoom"}).json()
    r = api.get(f"/api/webinars/{w['id']}/vivo", headers=sesion)
    assert r.status_code == 400 and "Zoom" in r.json()["detail"]
    assert api.get("/api/webinars/agendas", headers=sesion).status_code in (200, 400, 502, 503)
    # No quedó ninguna ruta que dependa del área de Ventas de ATV Ops.
    assert api.get(f"/api/webinars/{w['id']}/llamadas", headers=sesion).status_code in (404, 405)
