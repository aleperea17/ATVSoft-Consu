/**
 * La única frontera con el backend. Es la parte de `api.js` de ATV Ops que usa el módulo
 * de webinars: el pedido con caché y renovación de sesión, y las funciones de webinars,
 * tracking, claves y login.
 */
import { clearSession, getToken, renovarToken } from '../lib/auth.js';

/** Base del backend. En producción va vacía: el front y la API comparten origen. */
export const API_BASE = import.meta.env?.VITE_API_URL ?? 'http://localhost:8020';

/**
 * La URL absoluta del sistema, para los snippets que se pegan en OTRO dominio.
 *
 * `API_BASE` va vacío en producción a propósito: el frontend y la API comparten origen y
 * nginx resuelve `/api`. Pero un script de tracking pegado en una landing de otro dominio
 * con `src="/api/track/sdk.js"` lo busca en esa landing, no acá —da 404 y no se trackea
 * nada—. Para eso hay que decirle dónde vive el sistema, y `window.location.origin` lo
 * sabe: quien está mirando el panel lo está mirando desde este dominio.
 */
export function urlPublica() {
  if (API_BASE) return API_BASE.replace(/\/+$/, '');
  return typeof window !== 'undefined' ? window.location.origin : '';
}

/**
 * Lo que ya se pidió, para no volver a pedirlo.
 *
 * `_enVuelo` junta los pedidos simultáneos en uno solo. `_cache` guarda la respuesta unos
 * segundos, que es el tiempo en el que uno navega y vuelve.
 */
const _enVuelo = new Map();
const _cache = new Map();
const CACHE_MS = 60_000;

// Cada vez que se tira lo leído sube la generación. Una respuesta que salió antes no se
// guarda al llegar: si no, metía lo de antes en el caché por otro minuto.
let _generacion = 0;

/** Al escribir algo, lo leído deja de valer. */
export function invalidarCache() {
  _cache.clear();
  // Los pedidos en vuelo también: uno que salió antes de guardar trae lo de antes.
  _enVuelo.clear();
  _generacion += 1;
}

/** Un guardado en una pestaña avisa a las otras del mismo navegador. */
export const DATOS_CAMBIARON = 'webinars:datos-cambiaron';
let _canal = null;
try {
  _canal = new BroadcastChannel('webinars');
  _canal.onmessage = (e) => {
    if (e.data !== 'escritura') return;
    invalidarCache();
    window.dispatchEvent(new Event(DATOS_CAMBIARON));
  };
} catch {
  /* sin BroadcastChannel cada pestaña se entera en su próximo refresco */
}

/** El botón "Actualizar" manda `refrescar=true`: es el mismo recurso, traído a la fuerza. */
const esRefresco = (path) => /[?&]refrescar=true/.test(path);
// La clave lleva la sesión: después de "Salir" y entrar con otra cuenta en la misma pestaña,
// lo guardado de la anterior no se le puede mostrar a la nueva.
const claveDe = (path) => `${getToken() ?? ''}|${path.replace(/([?&])refrescar=true&?/, '$1').replace(/[?&]$/, '')}`;

async function pedir(path, options = {}) {
  const metodo = (options.method ?? 'GET').toUpperCase();
  if (metodo === 'GET') {
    const clave = claveDe(path);
    if (!esRefresco(path)) {
      const guardado = _cache.get(clave);
      if (guardado && Date.now() - guardado.at < CACHE_MS) return guardado.data;
      const enVuelo = _enVuelo.get(clave);
      if (enVuelo) return enVuelo;
    }
    const generacion = _generacion;
    const promesa = pedirDeVerdad(path, options)
      .then((data) => {
        if (generacion === _generacion) _cache.set(clave, { at: Date.now(), data });
        return data;
      })
      .finally(() => {
        if (_enVuelo.get(clave) === promesa) _enVuelo.delete(clave);
      });
    if (!esRefresco(path)) _enVuelo.set(clave, promesa);
    return promesa;
  }
  // Escribir invalida lo leído: si no, la vista muestra lo de antes del guardado.
  const r = await pedirDeVerdad(path, options);
  invalidarCache();
  _canal?.postMessage('escritura');
  return r;
}

/**
 * El `detail` de FastAPI no siempre es un string: una validación fallida manda una lista
 * de objetos, y tirarla dentro de `new Error` la convierte en "[object Object]".
 */
function comoTexto(detalle) {
  if (!detalle) return '';
  if (typeof detalle === 'string') return detalle;
  if (Array.isArray(detalle)) {
    return detalle
      .map((d) => (typeof d === 'string' ? d : d?.msg || JSON.stringify(d)))
      .join(' · ');
  }
  return detalle.msg || JSON.stringify(detalle);
}

async function pedirDeVerdad(path, options = {}) {
  const token = getToken();
  let respuesta;
  try {
    respuesta = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.headers ?? {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    throw new Error(
      `No se pudo hablar con el backend (${API_BASE || 'este dominio'}). ¿Está levantado?`,
    );
  }
  // El backend renueva la sesión sola cuando al token le queda poco.
  const renovado = respuesta.headers.get('X-Token-Nuevo');
  if (renovado) renovarToken(renovado);
  if (!respuesta.ok) {
    if (respuesta.status === 401 && !ES_LOGIN.test(path)) sesionVencida();
    const detalle = await respuesta.json().catch(() => null);
    throw new Error(comoTexto(detalle?.detail) || `El backend respondió ${respuesta.status}`);
  }
  return respuesta.json();
}

// Entrar con la clave mal también contesta 401: ahí no hay sesión que cerrar.
const ES_LOGIN = /^\/api\/auth\/(login|google)/;

/** Se venció el token (o la cuenta dejó de tener acceso): se borra y se va al login. */
let yendoAlLogin = false;
function sesionVencida() {
  if (yendoAlLogin || typeof window === 'undefined') return;
  yendoAlLogin = true;
  clearSession();
  invalidarCache();
  if (!window.location.pathname.startsWith('/login')) {
    window.location.assign('/login?vencida=1');
  }
}

const conJson = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
});

/* -------------------------------------------------------------------- login */

export async function login(username, password) {
  return pedir('/api/auth/login', conJson('POST', { username, password }));
}

export async function getMe() {
  return pedir('/api/auth/me');
}

/** Lo público del login: el client id de Google. */
export async function getAuthConfig() {
  return pedir('/api/auth/config');
}

/** Ingreso con la cuenta de Google: `credencial` es el ID token que da Google. */
export async function loginGoogle(credencial) {
  return pedir('/api/auth/google', conJson('POST', { credencial }));
}

/* ----------------------------------------------------------------- webinars */

export async function getWebinars() {
  const d = await pedir('/api/webinars');
  return d.webinars ?? [];
}

export async function getWebinar(id) {
  return pedir(`/api/webinars/${id}`);
}

export async function crearWebinar(payload) {
  return pedir('/api/webinars', conJson('POST', payload));
}

export async function actualizarWebinar(id, payload) {
  return pedir(`/api/webinars/${id}`, conJson('PATCH', payload));
}

export async function duplicarWebinar(id, payload = {}) {
  return pedir(`/api/webinars/${id}/duplicar`, conJson('POST', payload));
}

export async function borrarWebinar(id) {
  return pedir(`/api/webinars/${id}`, { method: 'DELETE' });
}

/** Quién completó el formulario del CTA (Typeform) y qué contestó. */
export async function getAgendasWebinar() {
  return pedir('/api/webinars/agendas');
}

export async function getZoomDisponibles() {
  return pedir('/api/webinars/zoom/disponibles');
}

export async function getWebinarVivo(webinarId) {
  return pedir(`/api/webinars/${webinarId}/vivo`);
}

export async function traerAgendas(webinarId) {
  return pedir(`/api/webinars/${webinarId}/traer-agendas`, { method: 'POST' });
}

export async function sincronizarZoom(webinarId) {
  return pedir(`/api/webinars/${webinarId}/sincronizar-zoom`, { method: 'POST' });
}

/**
 * Campañas para elegir cuáles alimentan un webinar. Pide también las que todavía no
 * gastaron: una campaña se vincula antes de largarla, no después.
 */
export async function getCampaniasMeta(mes) {
  const q = mes ? `?month=${encodeURIComponent(mes)}&todas=1` : '?todas=1';
  const d = await pedir(`/api/meta/ads${q}`);
  return d.campanias ?? [];
}

/* ------------------------------------------------------------ integraciones */

export async function getIntegracionesPanel() {
  return pedir('/api/integraciones/panel');
}

export async function getIntegraciones() {
  const d = await pedir('/api/integraciones');
  return d.integraciones ?? [];
}

export async function asegurarTrackingWebinar(webinarId) {
  return pedir(`/api/integraciones/asegurar/${webinarId}`, { method: 'POST' });
}

/** Deja los contadores de tracking en cero. El token y los scripts pegados no se tocan. */
export async function reiniciarTracking(integracionId) {
  return pedir(`/api/integraciones/${integracionId}/reiniciar`, { method: 'POST' });
}

/** Deja en cero lo que el script cuenta para ese webinar. Lo cargado a mano no se toca. */
export async function reiniciarTrackingWebinar(webinarId) {
  return pedir(`/api/integraciones/webinar/${webinarId}/reiniciar`, { method: 'POST' });
}

export async function crearIntegracion(payload) {
  return pedir('/api/integraciones', conJson('POST', payload));
}

export async function actualizarIntegracion(id, patch) {
  return pedir(`/api/integraciones/${id}`, conJson('PATCH', patch));
}

export async function borrarIntegracion(id) {
  return pedir(`/api/integraciones/${id}`, { method: 'DELETE' });
}

/* ------------------------------------------------------------------- claves */
// El servidor nunca devuelve un secreto entero: solo los últimos caracteres y el largo.

export async function getClaves() {
  return pedir('/api/claves');
}

/** Solo los campos con algo se pisan; los vacíos quedan como estaban. */
export async function guardarClave(plataforma, campos) {
  return pedir(`/api/claves/${plataforma}`, conJson('PUT', campos));
}

export async function probarClave(plataforma) {
  return pedir(`/api/claves/${plataforma}/probar`, { method: 'POST' });
}

/* ---------------------------------------------------------------- registros */

/** Quién se anotó en la landing. `edicion` es la clase (la fecha que trae la landing). */
export async function getRegistros(edicion = '', { refrescar = false } = {}) {
  const q = new URLSearchParams();
  if (edicion) q.set('edicion', edicion);
  if (refrescar) q.set('refrescar', 'true');
  const qs = q.toString();
  return pedir(`/api/registros${qs ? `?${qs}` : ''}`);
}

export async function borrarRegistro(id) {
  return pedir(`/api/registros/${id}`, { method: 'DELETE' });
}

/** El CSV va con la sesión en el header, así que no sirve un link: se baja y se guarda. */
export async function descargarRegistrosCsv(edicion = '') {
  const token = getToken();
  const qs = edicion ? `?edicion=${encodeURIComponent(edicion)}` : '';
  const r = await fetch(`${API_BASE}/api/registros/exportar${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!r.ok) throw new Error(`No se pudo exportar (${r.status}).`);
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'registros-webinar.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
