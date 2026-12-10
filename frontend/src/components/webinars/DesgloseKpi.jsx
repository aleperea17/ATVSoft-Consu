import { formatValue } from '../../lib/format.js';
import { FUENTE, QUE_ES, formulaDe } from '../../lib/webinarDesglose.js';

/**
 * De dónde sale un número del webinar.
 *
 * Varios se cargan a mano, así que el desglose no puede ser solo "la fórmula": tiene que
 * decir también de qué sistema vino el dato. Un número de Meta se audita; uno que tipeó
 * alguien un martes, no, y eso hay que poder verlo.
 *
 * En ATV Ops la Fase 3 lista además las llamadas del closer que hay detrás de cada
 * número. Ese registro no forma parte de este sistema: acá la Fase 3 se carga a mano y
 * el desglose lo dice.
 */

const fmt = (v, formato) => {
  if (v == null) return '—';
  if (formato === 'usd') return formatValue(v, 'usd');
  if (formato === 'pct') return `${v}%`;
  return formatValue(v, 'count');
};

export default function DesgloseKpi({ metrica, metricas, onCerrar }) {
  const formula = formulaDe(metrica.key, metricas);
  const fuente = FUENTE[metrica.key];
  const queEs = QUE_ES[metrica.key];

  return (
    <div className="modal-backdrop" onClick={onCerrar} role="presentation">
      <div className="modal-card wb-desglose" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-label={`De dónde sale ${metrica.label}`}>
        <header>
          <div>
            <h3>{metrica.label}</h3>
            {queEs ? <p className="dim">{queEs}</p> : null}
          </div>
          <button type="button" className="btn ghost" onClick={onCerrar}>Cerrar</button>
        </header>

        <div className="wb-desglose-valor">
          <span className="num">{fmt(metrica.valor, metrica.formato)}</span>
          {formula ? <span className="dim">{formula.texto}</span> : null}
        </div>

        {formula ? (
          <div className="wb-desglose-partes">
            {formula.partes.map((p) => (
              <div key={p.label}>
                <span className="dim">{p.label}</span>
                <b>{p.usd ? formatValue(p.valor, 'usd') : formatValue(p.valor, 'count')}</b>
              </div>
            ))}
          </div>
        ) : null}

        {fuente ? (
          <p className="wb-desglose-fuente">
            <span className="dim">De dónde sale</span> {fuente}
          </p>
        ) : null}
      </div>
    </div>
  );
}
