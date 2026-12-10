from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str


# --------------------------------------------------------------------- auth


class LoginRequest(BaseModel):
    username: str
    password: str


class UsuarioResponse(BaseModel):
    id: int
    username: str
    nombre: str | None = None
    rol: str = "operaciones"
    foto_url: str | None = None


class GoogleLoginRequest(BaseModel):
    credencial: str


class LoginResponse(BaseModel):
    token: str
    user: UsuarioResponse


# ---------------------------------------------------------------- webinars


class WebinarCampania(BaseModel):
    id: str
    nombre: str = ""


class WebinarCreate(BaseModel):
    nombre: str
    fechaHora: str | None = None
    tema: str | None = None
    ctaTipo: str = "call_funnel"
    zoomWebinarId: str | None = None
    precioUsd: float = 0
    landingUrl: str | None = None
    thankYouUrl: str | None = None
    calendlyUrl: str | None = None
    whatsappGrupo: str | None = None
    campaniasAds: list[WebinarCampania] = []
    benchmarks: dict | None = None
    estado: str | None = None
    notas: str | None = None
    plantillaDeId: int | None = None


class WebinarUpdate(BaseModel):
    nombre: str | None = None
    fechaHora: str | None = None
    tema: str | None = None
    ctaTipo: str | None = None
    zoomWebinarId: str | None = None
    precioUsd: float | None = None
    landingUrl: str | None = None
    thankYouUrl: str | None = None
    calendlyUrl: str | None = None
    whatsappGrupo: str | None = None
    campaniasAds: list[WebinarCampania] | None = None
    benchmarks: dict | None = None
    metricas: dict | None = None
    estado: str | None = None
    notas: str | None = None


class WebinarDuplicar(BaseModel):
    nombre: str | None = None
    fechaHora: str | None = None
    tema: str | None = None
    calendlyUrl: str | None = None
    campaniasAds: list[WebinarCampania] | None = None


class IntegracionCreate(BaseModel):
    nombre: str | None = None
    tipo: str = "landing"
    webinarId: int


class IntegracionUpdate(BaseModel):
    nombre: str | None = None
    webinarId: int | None = None
    activo: bool | None = None
    # True = desvincular webinar aunque webinarId venga None
    quitarWebinar: bool = False


class TrackPageview(BaseModel):
    token: str
    url: str | None = None
    referrer: str | None = None
    sessionId: str | None = None
