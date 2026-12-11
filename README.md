# Webinars — Consu Rocío

El módulo de webinars de ATV Ops, andando como sistema aparte. Es una copia: ATV Ops no
se tocó y este código no depende de él.

## Qué trae

| Pantalla | Qué hace |
|---|---|
| **Webinars → Embudo** | Las tres fases de cada webinar (Registro, Día, Post) con su semáforo |
| **Webinars → Listado** | Crear, duplicar, configurar y borrar webinars |
| **Webinars → En vivo** | Cuánta gente hay conectada, pico y retención al pitch, por los webhooks de Zoom |
| **Webinars → Agendas** | Quién completó el formulario del CTA (Typeform) y qué contestó |
| **Integraciones** | El script de tracking para pegar en la landing y en la thank you |
| **Claves API** | Las credenciales de Meta Ads, Zoom y Typeform |

## Qué cambió respecto de ATV Ops

- **La Fase 3 se carga a mano.** En Ops, llamadas agendadas, shows, cierres y cash salen
  del registro de llamadas de Ventas. Ese registro no viajó. Acá se escriben en
  **Configurar → Fase 3** y las tasas (show rate, close rate, AOV, PIF) se calculan solas.
- **"Agendaron la llamada" también es a mano**, mirando el Calendly. Lleva lápiz en la Fase 2.
- **Agendas** muestra quién completó el formulario; ya no cruza contra un calendario.
- **Login propio**: un usuario admin que se define en el `.env`.
- El script de tracking es el mismo de Ops (`window.AtvOps.track(...)`): una landing que
  ya lo tenía pegado solo necesita el dominio y el token nuevos.

## Correrlo en una compu

Backend (puerto 8020):

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # en Mac/Linux: .venv/bin/python
.venv/Scripts/python -m uvicorn main:app --port 8020
```

Frontend (puerto 5190):

```bash
cd frontend
npm install
npm run dev
```

Sin `.env`, usa SQLite en `backend/data/webinars.db` y crea el usuario de desarrollo que
figura en `.env.template`. Con un `.env` en la raíz, el backend lo lee también sin Docker.

Tests:

```bash
cd backend
.venv/Scripts/python -m pip install pytest httpx
.venv/Scripts/python -m pytest -q
```

Corren siempre contra una base temporal (`tests/conftest.py`), nunca contra la del `.env`.

## Deploy

1. Copiar la carpeta al servidor (o clonarla de su repo).
2. `cp .env.template .env` y completar `SECRET_KEY`, `ADMIN_PASSWORD` y `DB_PASS`.
3. `docker compose up -d --build`
4. Apuntar el dominio con `deploy/nginx-host.conf` y pedir el certificado.

Quedan tres contenedores:

| Contenedor | Dónde escucha |
|---|---|
| `consu-webinars-frontend` | `127.0.0.1:8091`, el que publica el nginx del servidor |
| `consu-webinars-backend` | `127.0.0.1:8021` |
| `consu-webinars-db` | Postgres 16, sin puerto hacia afuera: solo le habla el backend |

Los puertos se cambian con `FRONTEND_PORT` y `BACKEND_PORT`.

### La base

Postgres corre en el mismo servidor, en su contenedor. La primera vez que arranca crea la
base y el usuario con `DB_NAME`, `DB_USER` y `DB_PASS`; el backend crea el esquema
`webinars` y las tablas. Los datos quedan en `./pgdata/`, fuera del contenedor.

**`DB_PASS` se elige antes del primer arranque.** Cambiarlo después en el `.env` no cambia
la clave de una base que ya existe: el backend deja de poder entrar.

Copia de seguridad:

```bash
docker exec consu-webinars-db pg_dump -U webinars webinars > respaldo-$(date +%F).sql
```

Restaurar en una base vacía:

```bash
docker exec -i consu-webinars-db psql -U webinars webinars < respaldo-AAAA-MM-DD.sql
```

## Después del deploy

1. Entrar con el admin y cargar **Claves API**: Meta Ads, Zoom y Typeform.
2. En la app de Zoom (Server-to-Server OAuth), poner como URL de webhooks
   `https://<dominio>/api/track/zoom` y suscribir entradas y salidas de webinar.
3. Crear el webinar. En **Integraciones** aparece su script: va en la landing y en la
   thank you page.

## La landing del webinar y los registros

`landing/` es la landing de la clase (HTML estático, sin build). El formulario manda cada
registro a dos lados: a `POST /api/track/registro` de este sistema —se ve en **Webinars →
Registros**, con exportación a CSV— y a la planilla de Google que ya tenía, que es la que
dispara los emails.

Todo lo que cambia de una clase a otra está en `landing/assets/vsl/config.js`: fecha, grupo
de WhatsApp, y el `token` del webinar (sale de Integraciones) para que las visitas y los
registros se sumen a su embudo. Sin token, los registros se guardan igual.

- En el servidor: `deploy/nginx-landing.conf` (archivos estáticos + `/api/track/` al sistema).
- En la compu: `python deploy/landing-local.py` → http://localhost:5191, con el backend en
  el 8020. En local el formulario no llama a la planilla de Google.
