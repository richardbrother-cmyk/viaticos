/**
 * Cuántas personas comieron con una factura de alimentos. Con ese número los límites de gasto
 * "por persona" se comparan contra lo que le tocó a cada quien.
 */
export function Comensales({ valor, onChange }: { valor?: number | null; onChange: (n: number | null) => void }) {
  const falta = !(Number(valor) > 0)
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: falta ? "var(--danger)" : "var(--text-2)", marginBottom: 4 }}>
      Comensales
      <input className="input" type="number" min={1} max={99} step={1} inputMode="numeric" aria-label="Número de comensales"
        value={valor || ""} placeholder="¿Cuántos?"
        onChange={e => { const n = Math.floor(Number(e.target.value)); onChange(n > 0 ? Math.min(n, 99) : null) }}
        style={{ width: 86, fontSize: 11, padding: "5px 6px", borderColor: falta ? "var(--danger)" : "var(--border)", background: falta ? "var(--danger-soft)" : "var(--surface)" }}/>
    </label>
  )
}
