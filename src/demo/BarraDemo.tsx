import { useEffect, useState } from "react"

/** Selector de usuario del modo demostración. No existe en la versión de Apps Script. */
export function BarraDemo() {
  const [m, setM] = useState<typeof import("./backend") | null>(null)
  useEffect(() => { import("./backend").then(setM) }, [])
  if (!m) return null
  return (
    <div style={{
      position: "fixed", bottom: 76, right: 12, zIndex: 500, display: "flex", gap: 6, alignItems: "center",
      padding: "6px 8px", borderRadius: 12, background: "var(--surface)", border: "1px solid var(--border)",
      boxShadow: "0 6px 24px rgba(0,0,0,.35)", fontSize: 12,
    }}>
      <span style={{ color: "var(--text-3)" }}>Demo</span>
      <select aria-label="Usuario de demostración" value={m.usuarioDemo()} onChange={e => m.cambiarUsuarioDemo(e.target.value)}
        style={{ background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 8, padding: "4px 6px", fontSize: 12 }}>
        {m.usuariosDemo().map(u => <option key={u.correo} value={u.correo}>{u.nombre} · {u.rol}</option>)}
      </select>
      <button onClick={m.reiniciarDemo} title="Restaurar los datos de ejemplo"
        style={{ background: "transparent", color: "var(--text-2)", border: "1px solid var(--border)", borderRadius: 8, padding: "4px 8px", fontSize: 12, cursor: "pointer" }}>
        Reiniciar
      </button>
    </div>
  )
}
