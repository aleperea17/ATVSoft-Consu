import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getAuthConfig, login, loginGoogle } from '../data/api.js';
import { clearSession, getStoredUser, getToken, saveSession } from '../lib/auth.js';
import { MARCA } from '../lib/marca.js';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Llega así desde cualquier pantalla cuando el token se venció: sin decirlo, el que
  // estaba trabajando aparece en el login sin saber por qué.
  const [error, setError] = useState(
    new URLSearchParams(location.search).has('vencida') ? 'Se venció tu sesión. Entrá de nuevo.' : '',
  );
  const [loading, setLoading] = useState(false);

  if (getToken() && getStoredUser()) {
    return <Navigate to="/webinars" replace />;
  }

  const from = location.state?.from?.pathname ?? null;

  function entrar(session) {
    saveSession(session);
    navigate(from && from !== '/login' ? from : '/webinars', { replace: true });
  }

  async function onGoogle(credencial) {
    setError('');
    setLoading(true);
    clearSession();
    try {
      entrar(await loginGoogle(credencial));
    } catch (err) {
      setError(err.message || 'No se pudo entrar con Google.');
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    clearSession();
    try {
      entrar(await login(username.trim(), password));
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <div className="login-stack">
        <div className="login-marca">
          <span className="brand-mark" aria-hidden="true">{MARCA.nombre.slice(0, 1).toUpperCase()}</span>
          <div>
            <div className="brand-name">{MARCA.nombre}</div>
            <div className="brand-sub">{MARCA.sub}</div>
          </div>
        </div>

        <form className="login-card" onSubmit={onSubmit}>
          <h1 className="login-title">Iniciar sesión</h1>

          <label className="login-field">
            <span>Usuario</span>
            <input
              autoComplete="username"
              placeholder="tu_usuario"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>

          <label className="login-field">
            <span>Contraseña</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {error ? <p className="login-error">{error}</p> : null}

          <button
            className="login-submit"
            disabled={loading || !username || !password}
            type="submit"
          >
            {loading ? 'Entrando…' : 'Iniciar sesión'}
          </button>

          <BotonGoogle onCredencial={onGoogle} />
        </form>
      </div>
    </div>
  );
}

/**
 * El botón oficial de Google Identity Services. Solo aparece si el sistema tiene un
 * GOOGLE_CLIENT_ID configurado: sin eso se entra con usuario y contraseña y no se muestra
 * un botón que no va a funcionar.
 */
function BotonGoogle({ onCredencial }) {
  const ref = useRef(null);
  const cb = useRef(onCredencial);
  useEffect(() => { cb.current = onCredencial; }, [onCredencial]);
  const [estado, setEstado] = useState('cargando');

  useEffect(() => {
    let vivo = true;
    getAuthConfig()
      .then(({ google_client_id: cid }) => {
        if (!vivo) return;
        if (!cid) { setEstado('sin-config'); return; }
        const pintar = () => {
          if (!vivo || !ref.current || !window.google?.accounts?.id) return;
          window.google.accounts.id.initialize({
            client_id: cid,
            callback: (r) => cb.current(r.credential),
          });
          window.google.accounts.id.renderButton(ref.current, {
            theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular',
            width: ref.current.offsetWidth || 320, locale: 'es',
          });
          setEstado('listo');
        };
        setEstado('pintando');
        if (window.google?.accounts?.id) { pintar(); return; }
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = pintar;
        s.onerror = () => vivo && setEstado('error');
        document.head.appendChild(s);
      })
      .catch(() => vivo && setEstado('sin-config'));
    return () => { vivo = false; };
  }, []);

  if (estado === 'cargando' || estado === 'sin-config') return null;
  return (
    <>
      <div className="login-o"><span>o con Google</span></div>
      <div className="login-google">
        <div ref={ref} />
        {estado === 'error' && <p className="dim">No se pudo cargar el botón de Google.</p>}
      </div>
    </>
  );
}
