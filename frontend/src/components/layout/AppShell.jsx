import { Outlet } from 'react-router-dom';
import { MesProvider } from '../../lib/MesContext.jsx';
import AvisoVersion from './AvisoVersion.jsx';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';

export default function AppShell() {
  return (
    <MesProvider>
      <div className="shell">
        <Sidebar />
        <div className="main">
          <Topbar />
          <Outlet />
        </div>
        <AvisoVersion />
      </div>
    </MesProvider>
  );
}
