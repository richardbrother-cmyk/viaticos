"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronDown, ChevronRight, Download } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { TipoBadge } from "@/components/ui/StatusBadge"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { fmtDuracion, pendientesPorResponsable, type PendienteResp } from "@/lib/reportesFlujo"

const colorDe = (d: number) => d > 5 ? "var(--danger)" : d > 2 ? "var(--warn)" : "var(--success)"

/** Qué solicitudes están detenidas, a quién le toca moverlas y desde cuándo. */
export function PendientesResponsable() {
  const router = useRouter()
  const [items, setItems] = useState<PendienteResp[]>([])
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [abierto, setAbierto] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("solicitudes").select("id,tipo,status,monto,usuario_id,fecha,concepto").in("status", ["solicitado", "autorizado", "validado", "devuelto"]),
      sb.from("usuarios").select("id,nombre,rol,activo,gerente_id,division,divisiones_admin,administrado_por"),
      sb.from("bitacora").select("solicitud_id,ts").in("accion", ["solicitado", "autorizado", "validado", "devuelto"]).order("ts", { ascending: true }),
    ]).then(([s, u, b]) => {
      const ultimo: Record<string, string> = {}
      ;(b.data || []).forEach((x: any) => { ultimo[x.solicitud_id] = x.ts })
      const sols = (s.data || []).map((x: any) => ({ ...x, monto: parseFloat(x.monto) || 0 }))
      setItems(pendientesPorResponsable(sols, u.data || [], ultimo))
      const n: Record<string, string> = {}; (u.data || []).forEach((x: any) => { n[x.id] = x.nombre }); setNombres(n)
      setLoading(false)
    })
  }, [])

  // Un grupo por responsable; cuando le toca a varias personas (administración, tesorería), se agrupan juntas
  const grupos = useMemo(() => {
    const m: Record<string, { clave: string; quienes: string[]; paso: string; items: PendienteResp[] }> = {}
    items.forEach(p => {
      const quienes = p.responsables.length ? p.responsables : ["sin-responsable"]
      const clave = quienes.slice().sort().join("|") + "|" + p.paso
      ;(m[clave] ||= { clave, quienes, paso: p.paso, items: [] }).items.push(p)
    })
    return Object.values(m).map(g => ({ ...g, monto: g.items.reduce((a, p) => a + p.solicitud.monto, 0), maxDias: Math.max(...g.items.map(p => p.dias)) }))
      .sort((a, b) => b.maxDias - a.maxDias)
  }, [items])
  const etiqueta = (ids: string[]) => ids[0] === "sin-responsable" ? "Sin responsable asignado" : ids.map(id => nombres[id] || "—").join(" / ")

  const exportar = () => descargarCSV(`pendientes_por_responsable_${new Date().toISOString().slice(0, 10)}.csv`, aCSV([
    ["Responsable", "Paso pendiente", "Solicitud", "Tipo", "Solicitante", "Concepto", "Monto", "Espera desde", "Días esperando"],
    ...items.map(p => [etiqueta(p.responsables.length ? p.responsables : ["sin-responsable"]), p.paso, p.solicitud.id, p.solicitud.tipo, nombres[p.solicitud.usuario_id] || "", p.solicitud.concepto || "", p.solicitud.monto.toFixed(2), String(p.desde).slice(0, 10), p.dias.toFixed(1)]),
  ]))

  if (loading) return <SkeletonTable rows={5} cols={5}/>
  if (!items.length) return <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>No hay solicitudes detenidas: todo está al día.</div>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: "Solicitudes detenidas", value: items.length },
        { label: "Importe detenido", value: fmtMXN(items.reduce((a, p) => a + p.solicitud.monto, 0)) },
        { label: "La que más lleva", value: fmtDuracion(items[0].dias), color: colorDe(items[0].dias), hint: items[0].solicitud.id },
        { label: "Con más de 5 días", value: items.filter(p => p.dias > 5).length, color: items.some(p => p.dias > 5) ? "var(--danger)" : undefined },
      ]}/>
      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div style={{ padding: "14px 16px 6px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="card-title" style={{ margin: 0 }}>A quién le toca, al día de hoy</div>
          <button className="btn sm" onClick={exportar}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
        </div>
        <table className="t cards" style={{ minWidth: 720 }}>
          <thead><tr><th>Responsable</th><th>Le toca</th><th className="num">Solicitudes</th><th className="num">Importe</th><th className="num">Espera máx.</th></tr></thead>
          <tbody>
            {grupos.map(g => {
              const ab = abierto === g.clave
              return [
                <tr key={g.clave} style={{ cursor: "pointer" }} aria-expanded={ab} title="Ver las solicitudes" onClick={() => setAbierto(ab ? null : g.clave)}>
                  <td className="cell-title">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, color: g.quienes[0] === "sin-responsable" ? "var(--danger)" : undefined }}>
                      {ab ? <ChevronDown size={14} strokeWidth={2}/> : <ChevronRight size={14} strokeWidth={2}/>} {etiqueta(g.quienes)}
                    </div>
                  </td>
                  <td data-label="Le toca" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{g.paso}</td>
                  <td className="num" data-label="Solicitudes">{g.items.length}</td>
                  <td className="num" data-label="Importe">{fmtMXN(g.monto)}</td>
                  <td className="num" data-label="Espera máx."><span style={{ fontWeight: 600, color: colorDe(g.maxDias) }}>{fmtDuracion(g.maxDias)}</span></td>
                </tr>,
                ab && (
                  <tr key={g.clave + "-d"}>
                    <td colSpan={5} style={{ padding: 0, overflowX: "auto" }}>
                      <table className="t" style={{ fontSize: 12.5, background: "var(--surface-2)" }}>
                        <thead><tr><th>Solicitud</th><th>Solicitante</th><th>Concepto</th><th>Espera desde</th><th className="num">Esperando</th><th className="num">Monto</th></tr></thead>
                        <tbody>
                          {g.items.map(p => (
                            <tr key={p.solicitud.id} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${p.solicitud.id}`)}>
                              <td className="mono" style={{ whiteSpace: "nowrap" }}><TipoBadge tipo={p.solicitud.tipo as any}/> {p.solicitud.id}</td>
                              <td>{nombres[p.solicitud.usuario_id] || "—"}</td>
                              <td style={{ maxWidth: 260 }}>{p.solicitud.concepto || "—"}</td>
                              <td style={{ whiteSpace: "nowrap" }}>{fmtFecha(p.desde)}</td>
                              <td className="num"><span style={{ fontWeight: 600, color: colorDe(p.dias) }}>{fmtDuracion(p.dias)}</span></td>
                              <td className="num">{fmtMXN(p.solicitud.monto)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                ),
              ]
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
