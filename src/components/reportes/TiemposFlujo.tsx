"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { ETAPAS, fmtDuracion, resumenPorEtapa, resumenPorPersona, tramosDelFlujo, type EventoBit } from "@/lib/reportesFlujo"

const colorDe = (d: number) => d > 5 ? "var(--danger)" : d > 2 ? "var(--warn)" : "var(--success)"

/** Cuánto tarda cada paso del flujo y quién tarda más, para el año elegido. */
export function TiemposFlujo({ anio }: { anio: number }) {
  const router = useRouter()
  const [bitacora, setBitacora] = useState<EventoBit[]>([])
  const [usuarios, setUsuarios] = useState<Record<string, string>>({})
  const [tipos, setTipos] = useState<Record<string, string>>({})
  const [tipo, setTipo] = useState("todos")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("bitacora").select("solicitud_id,accion,usuario_id,detalle,ts").in("accion", ["solicitado", "autorizado", "validado", "liberado", "comprobado"]),
      sb.from("usuarios").select("id,nombre"),
      sb.from("solicitudes").select("id,tipo,origen"),
    ]).then(([b, u, s]) => {
      const tm: Record<string, string> = {}
      ;(s.data || []).forEach((x: any) => { if (x.origen !== "saldo_inicial") tm[x.id] = x.tipo })
      setTipos(tm)
      setBitacora((b.data || []).filter((e: any) => tm[e.solicitud_id]))
      const um: Record<string, string> = {}; (u.data || []).forEach((x: any) => { um[x.id] = x.nombre }); setUsuarios(um)
      setLoading(false)
    })
  }, [])

  const tramos = useMemo(() => tramosDelFlujo(bitacora).filter(t =>
    new Date(t.fin).getFullYear() === anio && (tipo === "todos" || tipos[t.solicitudId] === tipo)), [bitacora, anio, tipo, tipos])
  const etapas = useMemo(() => resumenPorEtapa(tramos), [tramos])
  const personas = useMemo(() => resumenPorPersona(tramos), [tramos])
  const lentos = useMemo(() => [...tramos].sort((a, b) => b.dias - a.dias).slice(0, 10), [tramos])
  const total = etapas.reduce((a, e) => a + e.promedio, 0)

  if (loading) return <SkeletonTable rows={5} cols={5}/>
  if (!tramos.length && tipo === "todos") return (
    <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
      Aún no hay solicitudes de {anio} que hayan avanzado en el flujo. Este reporte se llena conforme se autorizan, validan y pagan.
    </div>
  )

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card" style={{ padding: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <label htmlFor="tf-tipo" style={{ fontSize: 12, color: "var(--text-3)", fontWeight: 600 }}>Tipo:</label>
        <select id="tf-tipo" className="select" value={tipo} onChange={e => setTipo(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="todos">Todas las solicitudes</option>
          <option value="anticipo">Anticipos</option><option value="comprobacion">Comprobaciones</option><option value="reembolso">Reembolsos</option>
        </select>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--text-3)" }}>Días naturales, incluyendo fines de semana</span>
      </div>

      <StatCards items={[
        ...etapas.map(e => ({ label: e.nombre, value: e.n ? fmtDuracion(e.promedio) : "—", hint: e.n ? `${e.n} ${e.n === 1 ? "solicitud" : "solicitudes"} · máx. ${fmtDuracion(e.maximo)}` : "sin datos", color: e.n ? colorDe(e.promedio) : undefined })),
        { label: "De envío a pago", value: total ? fmtDuracion(total) : "—", hint: "suma de los promedios" },
      ]}/>

      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div className="card-title" style={{ padding: "14px 16px 6px" }}>Quién tarda más en su paso</div>
        <table className="t cards" style={{ minWidth: 620 }}>
          <thead><tr><th>Persona</th><th>Paso</th><th className="num">Solicitudes</th><th className="num">Promedio</th><th className="num">Máximo</th></tr></thead>
          <tbody>
            {personas.map(p => (
              <tr key={p.quien + p.etapa}>
                <td className="cell-title" style={{ fontWeight: 500 }}>{usuarios[p.quien] || "—"}</td>
                <td data-label="Paso" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{ETAPAS[p.etapa]}</td>
                <td className="num" data-label="Solicitudes">{p.n}</td>
                <td className="num" data-label="Promedio"><span style={{ fontWeight: 600, color: colorDe(p.promedio) }}>{fmtDuracion(p.promedio)}</span></td>
                <td className="num" data-label="Máximo">{fmtDuracion(p.maximo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div className="card-title" style={{ padding: "14px 16px 6px" }}>Las esperas más largas</div>
        <table className="t cards" style={{ minWidth: 620 }}>
          <thead><tr><th>Solicitud</th><th>Paso</th><th>Lo atendió</th><th className="num">Espera</th></tr></thead>
          <tbody>
            {lentos.map(t => (
              <tr key={t.solicitudId + t.etapa} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${t.solicitudId}`)}>
                <td className="mono cell-title" style={{ fontSize: 12 }}>{t.solicitudId}</td>
                <td data-label="Paso" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{ETAPAS[t.etapa]}</td>
                <td data-label="Lo atendió">{usuarios[t.quien] || "—"}</td>
                <td className="num" data-label="Espera"><span style={{ fontWeight: 600, color: colorDe(t.dias) }}>{fmtDuracion(t.dias)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
