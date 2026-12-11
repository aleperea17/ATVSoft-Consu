import { useLocation } from 'react-router-dom';
import { useMes } from '../../lib/MesContext.jsx';

const TITULOS = {
  '/webinars': 'Webinars',
  '/webinars/listado': 'Webinars · Listado',
  '/webinars/nuevo': 'Webinars · Nuevo',
  '/webinars/agendas': 'Webinars · Agendas',
  '/webinars/registros': 'Webinars · Registros',
  '/integraciones': 'Integraciones',
  '/claves': 'Claves API',
};

function tituloDe(pathname) {
  if (TITULOS[pathname]) return TITULOS[pathname];
  if (pathname.match(/^\/webinars\/\d+\/fase\//)) return 'Webinars · Fase';
  if (pathname.match(/^\/webinars\/\d+\/vivo$/)) return 'Webinars · En vivo';
  // Solo /webinars/<id> es la config. Las otras subpantallas tienen su nombre arriba,
  // que es por donde uno se ubica cuando entra desde un link.
  if (pathname.match(/^\/webinars\/\d+$/)) return 'Webinars · Config';
  return 'Webinars';
}

/* El mes elige de qué mes se leen las campañas de Meta al vincularlas a un webinar. */
export default function Topbar() {
  const { pathname } = useLocation();
  const { mes, setMes, opciones } = useMes();

  return (
    <header className="topbar">
      <span className="topbar-title">{tituloDe(pathname)}</span>
      <label className="topbar-mes">
        <span className="dim">Mes</span>
        <select value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes de las campañas">
          {opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </header>
  );
}
