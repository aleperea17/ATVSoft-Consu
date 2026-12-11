import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { clearSession, getStoredUser } from '../../lib/auth.js';
import { MARCA } from '../../lib/marca.js';
import Icon from '../ui/Icon.jsx';

const ROL_LABEL = { admin: 'Admin', founder: 'Founder', operaciones: 'Operaciones', ventas: 'Ventas' };

/* Los dos ítems del menú de ATV Ops que son de este módulo, tal cual están allá: mismos
 * grupos, mismos nombres y mismas subpantallas. Al listado se llega desde la pantalla de
 * Webinars, igual que en Ops. `roles` deja afuera a quien el backend le contestaría 403. */
const ORDEN_GRUPOS = ['Áreas', 'Sistema'];

const NAV = [
  {
    to: '/webinars',
    icon: 'webinars',
    label: 'Webinars',
    grupo: 'Áreas',
    roles: ['admin', 'founder', 'operaciones', 'ventas'],
    sub: [
      // El CTA del webinar es un Typeform: quién lo completó y qué contestó.
      { to: '/webinars/agendas', label: 'Agendas' },
      // Quién se anotó en la landing: la lista con WhatsApp y lo que puede invertir.
      { to: '/webinars/registros', label: 'Registros' },
    ],
  },
  {
    to: '/integraciones',
    icon: 'integraciones',
    label: 'Integraciones',
    grupo: 'Sistema',
    roles: ['admin', 'founder', 'operaciones'],
    sub: [
      { to: '/integraciones', label: 'Integraciones', end: true },
      { to: '/claves', label: 'Claves API' },
    ],
  },
];

/** Si la pantalla actual es de este ítem: su sección o cualquiera de sus subpantallas. */
function dentroDe(item, pathname) {
  const rutas = [item.to, ...(item.sub ?? []).map((s) => s.to)];
  return rutas.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export default function Sidebar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = getStoredUser();
  const rol = user?.rol ?? 'operaciones';
  const nav = NAV.filter((i) => !i.roles || i.roles.includes(rol));
  const grupos = ORDEN_GRUPOS
    .map((nombre) => ({ nombre, items: nav.filter((i) => i.grupo === nombre) }))
    .filter((g) => g.items.length);

  function salir() {
    clearSession();
    navigate('/login', { replace: true });
  }

  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/webinars" title="Ir al inicio">
        <img className="brand-logo" src="/logo.svg" alt={MARCA.nombre} width={34} height={34} />
        <div>
          <div className="brand-name">{MARCA.nombre}</div>
          <div className="brand-sub">{MARCA.sub}</div>
        </div>
      </NavLink>

      <nav className="nav">
        {grupos.map((g) => (
          <div key={g.nombre} className="nav-seccion">
            <div className="nav-group eyebrow">{g.nombre}</div>
            {g.items.map((item) => (
              <div key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item${
                    isActive || dentroDe(item, pathname) ? ' active' : ''}`}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </NavLink>

                {item.sub && dentroDe(item, pathname) && (
                  <div className="subnav">
                    {item.sub.map((s) => (
                      <NavLink
                        key={s.to}
                        to={s.to}
                        end={s.end}
                        className={({ isActive }) => `subnav-item${isActive ? ' active' : ''}`}
                      >
                        {s.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="sidebar-quien">
          <span className="sidebar-account-name" title={user?.username}>
            {user?.username ?? '—'}
          </span>
          <span className="sidebar-rol">{ROL_LABEL[rol] ?? rol}</span>
        </div>
        <div className="sidebar-acciones">
          <button type="button" className="sidebar-salir" onClick={salir}>
            Salir
          </button>
        </div>
      </div>
    </aside>
  );
}
