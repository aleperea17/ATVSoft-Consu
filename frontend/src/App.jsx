import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from './components/auth/RequireAuth.jsx';
import AppShell from './components/layout/AppShell.jsx';
import ClavesApi from './pages/ClavesApi.jsx';
import Integraciones from './pages/Integraciones.jsx';
import Login from './pages/Login.jsx';
import WebinarAgendas from './pages/WebinarAgendas.jsx';
import WebinarDetalle from './pages/WebinarDetalle.jsx';
import WebinarFaseDetalle from './pages/WebinarFaseDetalle.jsx';
import WebinarRegistros from './pages/WebinarRegistros.jsx';
import WebinarVivo from './pages/WebinarVivo.jsx';
import Webinars from './pages/Webinars.jsx';
import WebinarsListado from './pages/WebinarsListado.jsx';

/**
 * Las rutas del módulo de webinars, con las mismas direcciones que tiene en ATV Ops:
 * un link guardado allá a /webinars/12/fase/dia sirve acá igual.
 */
export default function App() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/webinars" replace />} />
          <Route path="webinars">
            <Route index element={<Webinars />} />
            <Route path="listado" element={<WebinarsListado />} />
            <Route path="agendas" element={<WebinarAgendas />} />
            <Route path="registros" element={<WebinarRegistros />} />
            <Route path="nuevo" element={<WebinarDetalle modo="nuevo" />} />
            <Route path=":id/vivo" element={<WebinarVivo />} />
            <Route path=":id/fase/:faseId" element={<WebinarFaseDetalle />} />
            <Route path=":id" element={<WebinarDetalle />} />
          </Route>
          <Route path="integraciones" element={<Integraciones />} />
          <Route path="claves" element={<ClavesApi />} />
          <Route path="*" element={<Navigate to="/webinars" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
