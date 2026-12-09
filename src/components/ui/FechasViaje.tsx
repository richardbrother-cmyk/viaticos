import { diasDeViaje } from "@/lib/resumenGasto"

export interface Viaje { salida: string; regreso: string }

/** Mensaje si faltan las fechas del viaje o están al revés; null si están bien. */
export function errorDeViaje(v: Viaje): string | null {
  if (!v.salida || !v.regreso) return "Indica las fechas de salida y regreso del viaje"
  if (v.regreso < v.salida) return "La fecha de regreso no puede ser anterior a la de salida"
  return null
}

/** Fechas del viaje: con ellas quien autoriza ve cuántos días duró y si los gastos corresponden. */
export function FechasViaje({ valor, onChange }: { valor: Viaje; onChange: (v: Viaje) => void }) {
  const dias = errorDeViaje(valor) ? null : diasDeViaje(valor.salida, valor.regreso, []).dias
  return (
    <div className="card form-section">
      <div className="form-section-head">
        <div className="card-title">Fechas del viaje</div>
        <div className="form-section-desc">Quien autoriza las usa para revisar que los gastos correspondan a los días del viaje. Si fue un gasto de un solo día, pon la misma fecha en las dos.</div>
      </div>
      <div className="form-grid cols-2">
        <div className="field">
          <label htmlFor="viaje-salida">Salida<span className="req">*</span></label>
          <input id="viaje-salida" className="input" type="date" value={valor.salida} max={valor.regreso || undefined}
            onChange={e => onChange({ ...valor, salida: e.target.value })}/>
        </div>
        <div className="field">
          <label htmlFor="viaje-regreso">Regreso<span className="req">*</span></label>
          <input id="viaje-regreso" className="input" type="date" value={valor.regreso} min={valor.salida || undefined}
            onChange={e => onChange({ ...valor, regreso: e.target.value })}/>
        </div>
      </div>
      {dias !== null && <div className="field-hint" style={{ marginTop: 8 }}>{dias === 1 ? "1 día" : `${dias} días`} de viaje.</div>}
    </div>
  )
}
