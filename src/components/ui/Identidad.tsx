"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { UserRoundCog, Undo2 } from "lucide-react"
import { sesion, cambiarIdentidad, esDelegado } from "@/lib/sesion"

/** Cambia a nombre de quién se captura y vuelve al inicio. */
function useCambio() {
  const router = useRouter()
  const [ocupado, setOcupado] = useState(false)
  const cambiar = async (id: string | null) => {
    if (ocupado) return
    setOcupado(true)
    try { router.push("/dashboard"); await cambiarIdentidad(id) } finally { setOcupado(false) }
  }
  return { cambiar, ocupado }
}

/**
 * Selector "Capturar a nombre de": aparece solo si quien entró administra los
 * viáticos de algún usuario sin correo.
 */
export function SelectorIdentidad({ compacto = false }: { compacto?: boolean }) {
  const s = sesion()
  const { cambiar, ocupado } = useCambio()
  if (!s?.real || !s.administrados?.length) return null
  return (
    <label style={{ display: "block", padding: compacto ? "0 6px 8px" : "0 4px 12px" }}>
      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-3)", marginBottom: 5 }}>
        <UserRoundCog size={13} strokeWidth={2}/> Capturar a nombre de
      </span>
      <select className="select" value={s.usuario?.id || s.real.id} disabled={ocupado}
        onChange={e => cambiar(e.target.value === s.real!.id ? null : e.target.value)}
        style={{ width: "100%", fontSize: 13 }}>
        <option value={s.real.id}>{s.real.nombre} (yo)</option>
        {s.administrados.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
      </select>
    </label>
  )
}

/** Franja que recuerda, en todas las pantallas, que se está capturando por otra persona. */
export function AvisoDelegado() {
  const s = sesion()
  const { cambiar, ocupado } = useCambio()
  if (!esDelegado() || !s?.usuario || !s.real) return null
  return (
    <div className="demo-strip" role="note" style={{ flexWrap: "wrap" }}>
      <UserRoundCog size={14} strokeWidth={2}/>
      <span style={{ flex: 1, minWidth: 180 }}>
        Estás capturando a nombre de <b>{s.usuario.nombre}</b>. Lo que envíes queda como suyo, con registro de que lo capturaste tú.
      </span>
      <button className="btn sm" onClick={() => cambiar(null)} disabled={ocupado}>
        <Undo2 size={14} strokeWidth={2}/> Volver a mi cuenta
      </button>
    </div>
  )
}
