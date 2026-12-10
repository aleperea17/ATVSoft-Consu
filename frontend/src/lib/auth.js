const TOKEN_KEY = 'webinars-token';
const USER_KEY = 'webinars-user';

export const SESION_CAMBIO = 'webinars:sesion';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * Guarda el token que el backend renovó solo. No toca al usuario ni avisa a nadie: es el
 * mismo de siempre con más tiempo.
 */
export function renovarToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
}

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function saveSession({ token, user }) {
  const antes = localStorage.getItem(USER_KEY);
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (antes !== localStorage.getItem(USER_KEY)) {
    try {
      window.dispatchEvent(new Event(SESION_CAMBIO));
    } catch {
      /* fuera del navegador no hay a quién avisar */
    }
  }
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}
