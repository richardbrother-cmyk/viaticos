"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { fmtFecha } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { leerRechazo, type Rechazo } from "@/lib/reportesFlujo"

/** Solicitudes rechazadas o devueltas: cuántas, a quién, por quién y por qué. */
export function Rechazos({ anio }: { anio: number }) {
  const router = useRouter()
  const [rechazos, setRechazos] = useState<Rechazo[]>([])
  const [sols, setSols] = useState<Record<string, { usuario_id: string; tipo: string }>>({})
  const [enviadas, setEnviadas] = useState<Record<string, number>>({})
  const [usuarios, setUsuarios] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("bitacora").select("solicitud_id,accion,usuario_id,detalle,ts").in("accion", ["rechazado", "devuelto"]).order("ts", { ascending: false }),
      sb.from("solicitudes").select("id,usuario_id,tipo,fecha,origen"),
      sb.from("usuarios").select("id,nombre"),
    ]).then(([b, s, u]) => {
      setRechazos((b.data || []).map(leerRechazo))
      const sm: Record<string, { usuario_id: string; tipo: string }> = {}, env: Record<string, number> = {}
      ;(s.data || []).forEach((x: any) => {
        sm[x.id] = { usuario_id: x.usuario_id, tipo: x.tipo }
        if (x.origen !== "saldo_inicial" && new Date(x.fecha).getFullYear() === anio) env[x.usuario_id] = (env[x.usuario_id] || 0) + 1
      })
      setSols(sm); setEnviadas(env)
      const um: Record<string, string> = {}; (u.data || []).forEach((x: any) => { um[x.id] = x.nombre }); setUsuarios(um)
      setLoading(false)
    })
  }, [anio])

  const delAnio = useMemo(() => rechazos.filter(r => new Date(r.ts).getFullYear() === anio && sols[r.solicitudId]), [rechazos, anio, sols])
  const porSolicitante = useMemo(() => {
    const m: Record<string, { rech: number; dev: number }> = {}
    delAnio.forEach(r => { const d = sols[r.solicitudId].usuario_id; const x = (m[d] ||= { rech: 0, dev: 0 }); r.tipo === "Devuelta" ? x.dev++ : x.rech++ })
    return Object.entries(m).map(([id, x]) => ({ id, ...x, total: x.rech + x.dev, enviadas: enviadas[id] || 0 })).sort((a, b) => b.total - a.total)
  }, [delAnio, sols, enviadas])
  const porQuien = useMemo(() => {
    const m: Record<string, number> = {}
    delAnio.forEach(r => { m[r.por] = (m[r.por] || 0) + 1 })
    return Object.entries(m).map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n)
  }, [delAnio])
  const totalEnviadas = Object.values(enviadas).reduce((a, b) => a + b, 0)
  const nRech = delAnio.filter(r => r.tipo === "Rechazada").length

  const exportar = () => descargarCSV(`rechazos_y_devoluciones_${anio}.csv`, aCSV([
    ["Fecha", "Solicitud", "Tipo de solicitud", "Solicitante", "Resultado", "Motivo", "Quién"],
    ...delAnio.map(r => [String(r.ts).slice(0, 10), r.solicitudId, sols[r.solicitudId].tipo, usuarios[sols[r.solicitudId].usuario_id] || "", r.tipo, r.motivo, usuarios[r.por] || ""]),
  ]))

  if (loading) return <SkeletonTable rows={5} cols={5}/>
  if (!delAnio.length) return <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>En {anio} no se ha rechazado ni devuelto ninguna solicitud.</div>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: "Rechazadas", value: nRech, color: nRech ? "var(--danger)" : undefined },
        { label: "Devueltas para corrección", value: delAnio.length - nRech, color: delAnio.length - nRech ? "var(--warn)" : undefined },
        { label: "De las solicitudes enviadas", value: totalEnviadas ? `${(delAnio.length / totalEnviadas * 100).toFixed(1)}%` : "—", hint: totalEnviadas ? `${totalEnviadas} solicitudes en ${anio}` : undefined },
        { label: "Personas afectadas", value: porSolicitante.length },
      ]}/>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>A quién se le rechaza o devuelve más</div>
          <table className="t">
            <thead><tr><th>Solicitante</th><th className="num">Rechazadas</th><th className="num">Devueltas</th><th className="num">Enviadas</th><th className="num">Proporción</th></tr></thead>
            <tbody>
              {porSolicitante.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 500 }}>{usuarios[p.id] || "—"}</td>
                  <td className="num">{p.rech || "—"}</td><td className="num">{p.dev || "—"}</td><td className="num">{p.enviadas || "—"}</td>
                  <td className="num">{p.enviadas ? <span style={{ fontWeight: 600, color: p.total / p.enviadas > 0.3 ? "var(--danger)" : p.total / p.enviadas > 0.1 ? "var(--warn)" : "var(--text-2)" }}>{Math.min(100, p.total / p.enviadas * 100).toFixed(0)}%</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Quién rechaza o devuelve</div>
          <table className="t">
            <thead><tr><th>Persona</th><th className="num">Veces</th></tr></thead>
            <tbody>{porQuien.map(p => <tr key={p.id}><td style={{ fontWeight: 500 }}>{usuarios[p.id] || "—"}</td><td className="num" style={{ fontWeight: 600 }}>{p.n}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div style={{ padding: "14px 16px 6px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="card-title" style={{ margin: 0 }}>Detalle y motivos</div>
          <button className="btn sm" onClick={exportar}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
        </div>
        <table className="t cards" style={{ minWidth: 820 }}>
          <thead><tr><th>Fecha</th><th>Solicitud</th><th>Solicitante</th><th>Resultado</th><th>Motivo</th><th>Quién</th></tr></thead>
          <tbody>
            {delAnio.map((r, i) => (
              <tr key={r.solicitudId + r.ts + i} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${r.solicitudId}`)}>
                <td className="cell-sub" style={{ whiteSpace: "nowrap", fontSize: 12 }}>{fmtFecha(r.ts)}</td>
                <td className="mono cell-sub" style={{ fontSize: 11 }}>{r.solicitudId}</td>
                <td className="cell-title">{usuarios[sols[r.solicitudId].usuario_id] || "—"}</td>
                <td data-label="Resultado"><span className={`badge ${r.tipo === "Devuelta" ? "solicitado" : "rechazado"}`}>{r.tipo}</span></td>
                <td data-label="Motivo" style={{ fontSize: 12.5, maxWidth: 340 }}>{r.motivo || "—"}</td>
                <td data-label="Quién" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{usuarios[r.por] || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
