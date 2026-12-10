/**
 * Cómo se llama el sistema. Sale del build (`VITE_APP_NOMBRE`, `VITE_APP_SUB`) para que el
 * mismo código sirva a otra cuenta sin tocar componentes.
 */
export const MARCA = {
  nombre: import.meta.env?.VITE_APP_NOMBRE || 'Webinars',
  sub: import.meta.env?.VITE_APP_SUB || 'Consu Rocío',
};
