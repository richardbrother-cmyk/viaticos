"use client"
import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { anioDe, excesos, esNoDeducible } from "@/lib/gasto"
import { useGasto, NOTA_GASTO } from "./useGasto"

/** Gasto que rebasó los límites configurados, y cuánto se fue a cuentas no deducibles. */
export function GastoLimites({ anio }: { anio: number }) {
  const router = useRouter()
  const d = useGasto()
  const lineas = useMemo(() => d.lineas.filter(l => anioDe(l) === anio), [d.lineas, anio])
  const activos = d.limites.filter(l => l.activo !== false)
  const lista = useMemo(() => excesos(lineas, d.limites, id => d.usuarios[id]?.rol || "usuario"), [lineas, d.limites, d.usuarios])
  const porLimite = useMemo(() => activos.map(l => {
    const suyos = lista.filter(e => e.limite === l.nombre)
    return { l, n: suyos.length, exceso: suyos.reduce((a, e) => a + e.exceso, 0), personas: new Set(suyos.map(e => e.usuarioId)).size }
  }), [activos, lista])
  const total = lineas.reduce((a, l) => a + l.total, 0)
  const nd = useMemo(() => {
    const m: Record<string, number> = {}
    lineas.filter(l => esNoDeducible(l.nombreCuenta)).forEach(l => { m[l.usuarioId] = (m[l.usuarioId] || 0) + l.total })
    const gasto: Record<string, number> = {}; lineas.forEach(l => { gasto[l.usuarioId] = (gasto[l.usuarioId] || 0) + l.total })
    return Object.entries(m).map(([id, monto]) => ({ id, monto, gasto: gasto[id] || 0 })).sort((a, b) => b.monto - a.monto)
  }, [lineas])
  const totalNd = nd.reduce((a, x) => a + x.monto, 0)

  const exportar = () => descargarCSV(`excesos_de_limite_${anio}.csv`, aCSV([
    ["Límite", "Tipo", "Empleado", "Cuenta", "Solicitud o día", "Gastado", "Permitido", "Exceso"],
    ...lista.map(e => [e.limite, e.tipo, d.usuarios[e.usuarioId]?.nombre || "", e.cuenta, e.referencia, e.gastado.toFixed(2), e.permitido.toFixed(2), e.exceso.toFixed(2)]),
  ]))

  if (d.loading) return <SkeletonTable rows={5} cols={5}/>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: "Límites activos", value: activos.length },
        { label: "Veces que se rebasó un límite", value: lista.length, color: lista.length ? "var(--danger)" : "var(--success)" },
        { label: "Importe por encima del límite", value: fmtMXN(lista.reduce((a, e) => a + e.exceso, 0)), color: lista.length ? "var(--danger)" : undefined },
        { label: "Gasto no deducible", value: fmtMXN(totalNd), color: totalNd ? "var(--warn)" : undefined, hint: total ? `${(totalNd / total * 100).toFixed(1)}% del gasto de ${anio}` : undefined },
      ]}/>

      {activos.length === 0 ? (
        <div className="card" style={{ padding: 30, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>No hay límites de gasto activos. Se configuran en Administración → Límites de gasto.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Cumplimiento por límite</div>
          <table className="t cards" style={{ minWidth: 720 }}>
            <thead><tr><th>Límite</th><th>Cuenta</th><th className="num">Por solicitud</th><th className="num">Por día</th><th className="num">Veces rebasado</th><th className="num">Personas</th><th className="num">Exceso</th></tr></thead>
            <tbody>
              {porLimite.map(x => (
                <tr key={x.l.id}>
                  <td className="cell-title" style={{ fontWeight: 600 }}>{x.l.nombre}{x.l.aplica_rol && <div style={{ fontSize: 11.5, color: "var(--text-3)", fontWeight: 400 }}>Solo rol {x.l.aplica_rol}</div>}</td>
                  <td data-label="Cuenta" style={{ fontSize: 12.5 }}>{x.l.cuenta ? d.cuentas[x.l.cuenta] || x.l.cuenta : "Todas"}</td>
                  <td className="num" data-label="Por solicitud">{x.l.limite_monto ? fmtMXN(x.l.limite_monto) : "—"}</td>
                  <td className="num" data-label="Por día">{x.l.limite_diario ? fmtMXN(x.l.limite_diario) : "—"}</td>
                  <td className="num" data-label="Veces rebasado"><span style={{ fontWeight: 600, color: x.n ? "var(--danger)" : "var(--success)" }}>{x.n}</span></td>
                  <td className="num" data-label="Personas">{x.personas || "—"}</td>
                  <td className="num cell-amount" data-label="Exceso">{x.exceso ? fmtMXN(x.exceso) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lista.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div style={{ padding: "14px 16px 6px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div className="card-title" style={{ margin: 0 }}>Cada vez que se rebasó</div>
            <button className="btn sm" onClick={exportar}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
          </div>
          <table className="t cards" style={{ minWidth: 820 }}>
            <thead><tr><th>Empleado</th><th>Límite</th><th>Solicitud o día</th><th className="num">Gastado</th><th className="num">Permitido</th><th className="num">Exceso</th></tr></thead>
            <tbody>
              {lista.map((e, i) => {
                const porSolicitud = e.tipo === "Por solicitud"
                return (
                  <tr key={e.limite + e.referencia + e.usuarioId + i} style={porSolicitud ? { cursor: "pointer" } : undefined} title={porSolicitud ? "Abrir la solicitud" : undefined}
                    onClick={porSolicitud ? () => router.push(`/solicitudes/${e.referencia}`) : undefined}>
                    <td className="cell-title" style={{ fontWeight: 500 }}>{d.usuarios[e.usuarioId]?.nombre || "—"}</td>
                    <td data-label="Límite" style={{ fontSize: 12.5 }}>{e.limite}<div style={{ fontSize: 11.5, color: "var(--text-3)" }}>{e.tipo}</div></td>
                    <td data-label="Solicitud o día" className={porSolicitud ? "mono" : undefined} style={{ fontSize: 12 }}>{porSolicitud ? e.referencia : fmtFecha(e.fecha)}</td>
                    <td className="num" data-label="Gastado">{fmtMXN(e.gastado)}</td>
                    <td className="num" data-label="Permitido" style={{ color: "var(--text-2)" }}>{fmtMXN(e.permitido)}</td>
                    <td className="num cell-amount" data-label="Exceso" style={{ fontWeight: 600, color: "var(--danger)" }}>{fmtMXN(e.exceso)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {nd.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Quién acumula más gasto no deducible</div>
          <table className="t" >
            <thead><tr><th>Empleado</th><th className="num">No deducible</th><th className="num">Su gasto total</th><th className="num">Proporción</th></tr></thead>
            <tbody>
              {nd.slice(0, 20).map(x => (
                <tr key={x.id}><td style={{ fontWeight: 500 }}>{d.usuarios[x.id]?.nombre || "—"}</td><td className="num" style={{ fontWeight: 600, color: "var(--warn)" }}>{fmtMXN(x.monto)}</td>
                  <td className="num">{fmtMXN(x.gasto)}</td><td className="num">{x.gasto ? `${(x.monto / x.gasto * 100).toFixed(0)}%` : "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 12, color: "var(--text-3)" }}>{NOTA_GASTO} El límite diario se mide por la fecha de la solicitud.</div>
    </div>
  )
}
