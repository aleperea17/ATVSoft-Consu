import { useCallback, useEffect, useMemo, useState } from 'react';
import Bars from '../components/charts/Bars.jsx';
import Card from '../components/ui/Card.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Pill from '../components/ui/Pill.jsx';
import { ErrorState, SkeletonBlock, SkeletonKpis } from '../components/ui/Loading.jsx';
import { borrarRegistro, descargarRegistrosCsv, getRegistros } from '../data/api.js';
import { getStoredUser } from '../lib/auth.js';

/**
 * Quién se anotó en la landing del webinar.
 *
 * El tablero del webinar dice cuántos; acá está la lista, con el WhatsApp y lo que
 * contestaron sobre cuánto pueden invertir, que es lo que ordena a quién escribirle.
 */

const PUEDEN_BORRAR = new Set(['admin', 'founder', 'operaciones']);
const pct = (n, total) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '—');

const PAISES = { '+56': 'Chile', '+54': 'Argentina', '+51': 'Perú', '+57': 'Colombia', '+52': 'México', '+593': 'Ecuador', '+1': 'Estados Unidos', '+34': 'España' };
const conPais = (filas) => filas.map((f) => ({ ...f, nombre: PAISES[f.nombre] ? `${PAISES[f.nombre]} (${f.nombre})` : f.nombre }));

// Las opciones del formulario, de la que más puede a la que menos: ese orden se lee mejor
// que el de cuántos eligieron cada una.
const ORDEN_INVERSION = [/^más de/i, /^\$1\.000\.000/, /^\$500\.000/, /^menos/i];
const enOrden = (filas) => {
  const puesto = (f) => { const i = ORDEN_INVERSION.findIndex((re) => re.test(f.nombre)); return i === -1 ? 99 : i; };
  return [...filas].sort((x, y) => puesto(x) - puesto(y));
};

/** La clase viene como la fecha ISO que tiene la landing: se muestra como fecha. */
function nombreClase(edicion) {
  if (!edicion) return 'Sin clase';
  const d = new Date(edicion);
  if (Number.isNaN(d.getTime())) return edicion;
  return d.toLocaleString('es-CL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function Reparto({ filas, total, vacio = 'Sin dato', apagar }) {
  const max = Math.max(...filas.map((f) => f.registros), 1);
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {filas.map((f) => (
        <div key={f.nombre || vacio} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 170px) minmax(0, 1fr) 76px', alignItems: 'center', gap: 12 }}>
          <span className="barra-label" style={{ textAlign: 'left' }} title={f.nombre || vacio}>{f.nombre || vacio}</span>
          <span className="barra-pista">
            <span
              className="barra-relleno"
              style={{ width: `${(f.registros / max) * 100}%`, background: apagar?.(f) ? 'var(--text-3)' : 'var(--brand)' }}
            />
          </span>
          <span className="barra-valor num">
            {f.registros} <span className="dim" style={{ fontWeight: 400, fontSize: 12 }}>{pct(f.registros, total)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export default function WebinarRegistros() {
  const [edicion, setEdicion] = useState(null);   // null = todavía no se eligió
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [exportando, setExportando] = useState(false);
  const puedeBorrar = PUEDEN_BORRAR.has(getStoredUser()?.rol);

  const cargar = useCallback((cual, opciones) => {
    getRegistros(cual ?? '', opciones).then(setDatos).catch(setError);
  }, []);

  useEffect(() => { cargar(edicion); }, [cargar, edicion]);
  // La lista crece sola mientras corre la campaña: se relee cada minuto.
  useEffect(() => {
    const t = setInterval(() => cargar(edicion, { refrescar: true }), 60_000);
    return () => clearInterval(t);
  }, [cargar, edicion]);

  const zona = datos?.zona;
  const cuando = useCallback((iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-CL', { timeZone: zona, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }, [zona]);

  const filas = useMemo(() => {
    const todas = datos?.registros ?? [];
    const q = buscar.trim().toLowerCase();
    if (!q) return todas;
    return todas.filter((r) => `${r.nombre} ${r.email} ${r.whatsapp} ${r.fuente} ${r.campania}`.toLowerCase().includes(q));
  }, [datos, buscar]);

  const columnas = useMemo(() => {
    const cols = [
      { key: 'creadoAt', label: 'Cuándo', value: (r) => r.creadoAt, render: (r) => <span className="dim">{cuando(r.creadoAt)}</span> },
      { key: 'nombre', label: 'Quién', render: (r) => <span className="strong">{r.nombre}</span> },
      {
        key: 'whatsapp',
        label: 'WhatsApp',
        render: (r) => (
          <a href={`https://wa.me/${r.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{r.whatsapp}</a>
        ),
      },
      { key: 'email', label: 'Email', render: (r) => <span className="dim">{r.email}</span> },
      { key: 'inversion', label: 'Puede invertir', render: (r) => r.inversion || <span className="dim">—</span> },
      {
        key: 'califica',
        label: 'Califica',
        value: (r) => (r.califica ? 1 : 0),
        render: (r) => <Pill tone={r.califica ? 'ok' : 'off'}>{r.califica ? 'Sí' : 'No'}</Pill>,
      },
      { key: 'fuente', label: 'Fuente', render: (r) => <span className="dim" title={r.campania}>{r.fuente || '—'}</span> },
    ];
    if (puedeBorrar) {
      cols.push({
        key: 'acciones',
        label: '',
        render: (r) => (
          <button
            type="button"
            className="btn-mini"
            onClick={() => {
              if (!window.confirm(`¿Borrar el registro de ${r.nombre}? No se puede deshacer.`)) return;
              borrarRegistro(r.id).then(() => cargar(edicion, { refrescar: true })).catch(setError);
            }}
          >
            Borrar
          </button>
        ),
      });
    }
    return cols;
  }, [cuando, puedeBorrar, cargar, edicion]);

  if (error) return <div className="page"><ErrorState error={error} /></div>;

  const r = datos?.resumen;
  const dias = (datos?.porDia ?? []).map((d) => ({
    ...d,
    etiqueta: new Date(`${d.dia}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }),
  }));

  async function exportar() {
    setExportando(true);
    try { await descargarRegistrosCsv(edicion ?? ''); } catch (e) { setError(e); } finally { setExportando(false); }
  }

  return (
    <div className="page page-ancha">
      <PageHeader
        title="Registros"
        actions={datos ? (
          <>
            <select className="select sm" value={edicion ?? ''} onChange={(e) => setEdicion(e.target.value)} aria-label="Clase">
              <option value="">Todas las clases</option>
              {datos.ediciones.map((e) => (
                <option key={e.edicion} value={e.edicion}>{nombreClase(e.edicion)} · {e.registros}</option>
              ))}
            </select>
            <button type="button" className="btn" onClick={exportar} disabled={exportando || !r?.total}>
              {exportando ? 'Exportando…' : 'Exportar CSV'}
            </button>
          </>
        ) : null}
      />

      {!datos ? <><SkeletonKpis n={4} /><SkeletonBlock height={320} /></> : null}

      {datos ? (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-label">Registrados</div>
              <div className="kpi-value-row"><span className="kpi-value num">{r.total}</span></div>
              <div className="kpi-nota">{r.hoy} hoy</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Califican</div>
              <div className="kpi-value-row"><span className="kpi-value num">{r.califican}</span></div>
              <div className="kpi-nota">{pct(r.califican, r.total)} de los registrados</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">No califican</div>
              <div className="kpi-value-row"><span className="kpi-value num">{r.noCalifican}</span></div>
              <div className="kpi-nota">{pct(r.noCalifican, r.total)} de los registrados</div>
            </div>
            {r.visitas != null ? (
              <div className="kpi">
                <div className="kpi-label">Visitas a la landing</div>
                <div className="kpi-value-row"><span className="kpi-value num">{r.visitas}</span></div>
                <div className="kpi-nota">{pct(r.total, r.visitas)} se registra</div>
              </div>
            ) : null}
          </div>

          <div className="dos-cards" style={{ marginTop: 'var(--space-4)' }}>
            <Card title="Registros por día">
              <Bars data={dias} x={(d) => d.etiqueta} y={(d) => d.registros} format="count" label="Registros" color={() => 'var(--brand)'} height={220} />
            </Card>
            <Card title="Cuánto pueden invertir">
              {datos.porInversion.length
                ? <Reparto filas={enOrden(datos.porInversion)} total={r.total} apagar={(f) => /^menos/i.test(f.nombre)} />
                : <div className="empty">Sin datos.</div>}
            </Card>
          </div>

          <div className="dos-cards" style={{ marginTop: 'var(--space-4)' }}>
            <Card title="De dónde llegaron">
              {datos.porFuente.length
                ? <Reparto filas={datos.porFuente} total={r.total} vacio="Directo / sin etiqueta" />
                : <div className="empty">Sin datos.</div>}
            </Card>
            <Card title="País">
              {datos.porPais.length
                ? <Reparto filas={conPais(datos.porPais)} total={r.total} />
                : <div className="empty">Sin datos.</div>}
            </Card>
          </div>

          <Card
            title="Quiénes"
            sub={buscar ? `${filas.length} de ${r.total}` : `${r.total} registrados`}
            actions={(
              <label className="buscador">
                <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre, mail o WhatsApp" aria-label="Buscar" />
              </label>
            )}
            flush
            style={{ marginTop: 'var(--space-4)' }}
          >
            <DataTable
              columns={columnas}
              rows={filas}
              rowKey={(x) => x.id}
              porPagina={25}
              initialSort={{ key: 'creadoAt', dir: 'desc' }}
              empty={buscar ? 'Nadie coincide con esa búsqueda.' : 'Todavía no se registró nadie.'}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}
