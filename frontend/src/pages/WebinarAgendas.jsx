import { useEffect, useMemo, useState } from 'react';
import Card from '../components/ui/Card.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Pill from '../components/ui/Pill.jsx';
import { ErrorState, SkeletonBlock } from '../components/ui/Loading.jsx';
import { getAgendasWebinar } from '../data/api.js';

/**
 * Quién completó el formulario del CTA del webinar y qué contestó.
 *
 * Completar el formulario es levantar la mano; reservar la llamada es el paso que
 * factura. En ATV Ops esta pantalla cruza las dos cosas contra el calendario de Ventas.
 * Ese registro no forma parte de este sistema: acá se ve quién levantó la mano, que es la
 * lista con la que se sale a llamar, y cuántos reservaron se carga en la ficha del webinar.
 */

const fechaYhora = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/** El encabezado corto. La pregunta entera queda en el title, al pasar el mouse. */
const corto = (p) => {
  const limpio = p.replace(/[¿?]/g, '').trim();
  return limpio.length > 24 ? `${limpio.slice(0, 24)}…` : limpio;
};

export default function WebinarAgendas() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { getAgendasWebinar().then(setDatos).catch(setError); }, []);

  const filas = datos?.agendas ?? [];
  const preguntas = datos?.preguntas ?? [];

  // Nombre y mail ya tienen su columna: repetirlos como respuesta es ruido.
  const extras = useMemo(() => preguntas.filter((p) => !/nombre|mail|email/i.test(p)), [preguntas]);

  const columnas = useMemo(() => {
    const valor = (a, pregunta) =>
      (a.respuestas.find((r) => r.pregunta === pregunta)?.valor || '').trim();
    return [
      { key: 'nombre', label: 'Quién', render: (a) => <span className="strong">{a.nombre}</span> },
      { key: 'email', label: 'Email', render: (a) => <span className="dim">{a.email || '—'}</span> },
      ...extras.map((p) => ({
        key: p,
        label: corto(p),
        value: (a) => valor(a, p),
        render: (a) => <span className="dim" title={`${p}: ${valor(a, p)}`}>{valor(a, p) || '—'}</span>,
      })),
      {
        key: 'agendoAt',
        label: 'Cuándo',
        value: (a) => a.agendoAt || '',
        render: (a) => <span className="dim">{fechaYhora(a.agendoAt)}</span>,
      },
    ];
  }, [extras]);

  if (error) return <div className="page"><ErrorState error={error} /></div>;

  return (
    <div className="page page-ancha">
      <PageHeader
        title="Agendas"
        actions={datos ? <Pill tone="plain">se actualiza solo</Pill> : null}
      />

      {!datos ? <SkeletonBlock height={320} /> : null}

      {datos ? (
        <Card
          title="Qué contestó cada uno"
          sub={`${filas.length} completaron el formulario del CTA`}
          flush
          foot="Ordenable por cualquier columna. Lo que dijeron sobre presupuesto y urgencia es lo que decide a quién llamar primero."
        >
          <DataTable columns={columnas} rows={filas} rowKey={(a) => a.id} porPagina={20} />
        </Card>
      ) : null}
    </div>
  );
}
