"use client"
import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { fmtMXN } from "@/lib/format"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { anioDe, calidad, claseDe } from "@/lib/gasto"
import { useGasto, NOTA_GASTO } from "./useGasto"

const COLOR: Record<string, string> = { "Factura (XML)": "var(--success)", "Ticket o foto": "var(--warn)", "PDF sin XML": "var(--st-orange)", "Sin folio fiscal": "var(--danger)" }

/** Con qué se está comprobando el gasto: facturas con XML, tickets, PDF, y su estado ante el SAT. */
export function CalidadComprobantes({ anio }: { anio: number }) {
  const router = useRouter()
  const d = useGasto()
  const lineas = useMemo(() => d.lineas.filter(l => anioDe(l) === anio), [d.lineas, anio])
  const c = useMemo(() => calidad(lineas), [lineas])
  const porPersona = useMemo(() => {
    const m: Record<string, { total: number; sin: number }> = {}
    lineas.forEach(l => { const x = (m[l.usuarioId] ||= { total: 0, sin: 0 }); x.total += l.total; if (claseDe(l) !== "Factura (XML)") x.sin += l.total })
    return Object.entries(m).filter(([, x]) => x.sin > 0).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.sin - a.sin)
  }, [lineas])

  if (d.loading) return <SkeletonTable rows={5} cols={5}/>
  if (!lineas.length) return <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>Todavía no hay gasto comprobado en {anio}.</div>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: "Gasto con factura (XML)", value: `${(c.conFactura * 100).toFixed(0)}%`, color: c.conFactura >= 0.9 ? "var(--success)" : c.conFactura >= 0.7 ? "var(--warn)" : "var(--danger)", hint: `${fmtMXN(c.porClase[0].importe)} de ${fmtMXN(c.total)}` },
        { label: "Facturas validadas en el SAT", value: c.facturas ? `${c.facturas - c.sat.sinValidar} de ${c.facturas}` : "—", hint: c.sat.sinValidar ? `${c.sat.sinValidar} sin validar` : "todas validadas" },
        { label: "Canceladas o no encontradas", value: c.sat.canceladas + c.sat.noEncontradas, color: c.problemas.length ? "var(--danger)" : "var(--success)" },
        { label: "Comprobantes sin archivo", value: c.sinArchivo, color: c.sinArchivo ? "var(--warn)" : undefined },
      ]}/>

      <div className="card">
        <div className="card-title" style={{ marginBottom: 14 }}>Con qué se comprueba el gasto</div>
        <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", background: "var(--border)", marginBottom: 14 }} role="img" aria-label="Proporción del gasto por tipo de comprobante">
          {c.porClase.filter(x => x.importe > 0).map(x => <div key={x.clase} title={`${x.clase}: ${(x.proporcion * 100).toFixed(0)}%`} style={{ width: `${x.proporcion * 100}%`, background: COLOR[x.clase] }}/>)}
        </div>
        <table className="t">
          <thead><tr><th>Tipo de comprobante</th><th className="num">Comprobantes</th><th className="num">Importe</th><th className="num">% del gasto</th></tr></thead>
          <tbody>
            {c.porClase.map(x => (
              <tr key={x.clase}>
                <td><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: COLOR[x.clase], marginRight: 8 }}/>{x.clase}</td>
                <td className="num">{x.n}</td><td className="num">{fmtMXN(x.importe)}</td><td className="num" style={{ fontWeight: 600 }}>{(x.proporcion * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="field-hint" style={{ marginTop: 10 }}>Solo la factura con XML es deducible. Tickets, fotos y PDF sin XML se leen por OCR o a mano y no llevan folio fiscal.</div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Quién comprueba más sin factura</div>
          {porPersona.length === 0 ? <div style={{ padding: 30, textAlign: "center", color: "var(--success)", fontSize: 13 }}>Todo el gasto trae factura con XML</div> : (
            <table className="t">
              <thead><tr><th>Empleado</th><th className="num">Sin factura</th><th className="num">Su gasto</th><th className="num">Proporción</th></tr></thead>
              <tbody>
                {porPersona.slice(0, 20).map(p => (
                  <tr key={p.id}><td style={{ fontWeight: 500 }}>{d.usuarios[p.id]?.nombre || "—"}</td><td className="num" style={{ fontWeight: 600, color: "var(--warn)" }}>{fmtMXN(p.sin)}</td>
                    <td className="num">{fmtMXN(p.total)}</td><td className="num">{(p.sin / p.total * 100).toFixed(0)}%</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Facturas con problema en el SAT</div>
          {c.problemas.length === 0 ? (
            <div style={{ padding: 30, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
              {c.sat.sinValidar === c.facturas ? "Aún no se ha validado ninguna factura. Se hace en Contabilidad → Validación SAT." : "Ninguna factura validada salió cancelada o no encontrada"}
            </div>
          ) : (
            <table className="t">
              <thead><tr><th>Solicitud</th><th>Emisor</th><th>Estado</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {c.problemas.map((l, i) => (
                  <tr key={l.uuid + i} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${l.solicitudId}`)}>
                    <td className="mono" style={{ fontSize: 11.5 }}>{l.solicitudId}</td><td style={{ fontSize: 12.5 }}>{l.emisor || "—"}<div style={{ fontSize: 11.5, color: "var(--text-3)" }}>{d.usuarios[l.usuarioId]?.nombre}</div></td>
                    <td><span className="badge rechazado">{l.satEstado}</span></td><td className="num" style={{ fontWeight: 600 }}>{fmtMXN(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-3)" }}>{NOTA_GASTO}</div>
    </div>
  )
}
