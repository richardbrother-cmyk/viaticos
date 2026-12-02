"use client"
import { useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Download, TrendingUp, TrendingDown } from "lucide-react"
import { fmtMXN } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { anioDe, mesDe, comparar, type Dimension, type FilaComparativa } from "@/lib/gasto"
import { useGasto, NOTA_GASTO, type DatosGasto } from "./useGasto"

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]
const DIMS: [Dimension, string][] = [["division", "División"], ["centro", "Área (centro)"], ["cuenta", "Cuenta contable"], ["usuario", "Empleado"]]

function Variacion({ f }: { f: FilaComparativa }) {
  if (f.variacion === null) return <span style={{ color: "var(--text-3)" }}>{f.actual ? "nuevo" : "—"}</span>
  const sube = f.variacion > 0.0005, baja = f.variacion < -0.0005
  const Icono = sube ? TrendingUp : TrendingDown
  return (
    <span style={{ fontWeight: 600, color: sube ? "var(--danger)" : baja ? "var(--success)" : "var(--text-2)", whiteSpace: "nowrap" }}>
      {(sube || baja) && <Icono size={13} strokeWidth={2} style={{ verticalAlign: "-2px", marginRight: 3 }}/>}
      {sube ? "+" : ""}{(f.variacion * 100).toFixed(0)}%
    </span>
  )
}

export function nombrador(d: DatosGasto) {
  return (dim: Dimension, clave: string): { titulo: string; sub: string } => {
    if (dim === "usuario") return { titulo: d.usuarios[clave]?.nombre || "—", sub: d.usuarios[clave]?.numero ? `No. ${d.usuarios[clave].numero}` : "" }
    if (dim === "cuenta") return { titulo: d.cuentas[clave] || clave, sub: d.cuentas[clave] ? clave : "" }
    if (dim === "division") return { titulo: d.divisiones[clave] || `División ${clave}`, sub: d.divisiones[clave] ? clave : "" }
    return { titulo: d.centros[clave] || clave, sub: d.centros[clave] ? clave : "" }
  }
}

/**
 * Gasto del periodo contra el periodo de comparación, por la dimensión que se elija.
 * `fija` deja una sola dimensión (el reporte "Por división" es este mismo con la división fija).
 */
export function GastoComparativo({ anio, fija }: { anio: number; fija?: Dimension }) {
  const d = useGasto()
  const [dim, setDim] = useState<Dimension>(fija || "cuenta")
  const [mes, setMes] = useState("todos")
  const [contra, setContra] = useState<"anio" | "mes">("anio")
  const [abierta, setAbierta] = useState<string | null>(null)
  const nombre = useMemo(() => nombrador(d), [d])
  // Al desplegar una fila se cruza con otra dimensión: quién gastó en esa cuenta, o en qué gastó esa persona
  const cruce: Dimension = dim === "usuario" ? "cuenta" : dim === "cuenta" ? "usuario" : dim === "division" ? "centro" : "usuario"

  const { actual, anterior, etiquetaActual, etiquetaAnterior } = useMemo(() => {
    const m = mes === "todos" ? null : parseInt(mes)
    const en = (a: number, mm: number | null) => d.lineas.filter(l => anioDe(l) === a && (mm === null || mesDe(l) === mm))
    if (m === null) return { actual: en(anio, null), anterior: en(anio - 1, null), etiquetaActual: String(anio), etiquetaAnterior: String(anio - 1) }
    if (contra === "mes") {
      const pa = m === 0 ? anio - 1 : anio, pm = m === 0 ? 11 : m - 1
      return { actual: en(anio, m), anterior: en(pa, pm), etiquetaActual: `${MESES[m]} ${anio}`, etiquetaAnterior: `${MESES[pm]} ${pa}` }
    }
    return { actual: en(anio, m), anterior: en(anio - 1, m), etiquetaActual: `${MESES[m]} ${anio}`, etiquetaAnterior: `${MESES[m]} ${anio - 1}` }
  }, [d.lineas, anio, mes, contra])

  const filas = useMemo(() => comparar(actual, anterior, dim), [actual, anterior, dim])
  const tA = filas.reduce((a, f) => a + f.actual, 0), tB = filas.reduce((a, f) => a + f.anterior, 0)
  const totalFila: FilaComparativa = { clave: "", actual: tA, anterior: tB, diferencia: tA - tB, variacion: tB ? (tA - tB) / tB : null, n: actual.length }
  const titulo = DIMS.find(x => x[0] === dim)![1]

  const exportar = () => descargarCSV(`gasto_por_${dim}_${etiquetaActual.replace(/\s+/g, "_")}.csv`, aCSV([
    [titulo, "Clave", etiquetaActual, etiquetaAnterior, "Diferencia", "Variación %", "Comprobantes"],
    ...filas.map(f => { const n = nombre(dim, f.clave); return [n.titulo, n.sub.replace(/^No\. /, "") || f.clave, f.actual.toFixed(2), f.anterior.toFixed(2), f.diferencia.toFixed(2), f.variacion === null ? "" : (f.variacion * 100).toFixed(1), f.n] }),
  ], [1]))

  if (d.loading) return <SkeletonTable rows={6} cols={5}/>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card" style={{ padding: 12, display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        {!fija && (
          <div>
            <label style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Ver por</label>
            <div className="segmented" role="group" aria-label="Ver por">
              {DIMS.map(([id, et]) => <button key={id} type="button" aria-pressed={dim === id} onClick={() => { setDim(id); setAbierta(null) }}>{et}</button>)}
            </div>
          </div>
        )}
        <div>
          <label htmlFor="gc-mes" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Periodo</label>
          <select id="gc-mes" className="select" value={mes} onChange={e => setMes(e.target.value)} style={{ width: 170 }}>
            <option value="todos">Todo {anio}</option>
            {MESES.map((m, i) => <option key={m} value={String(i)}>{m} {anio}</option>)}
          </select>
        </div>
        {mes !== "todos" && (
          <div>
            <label htmlFor="gc-contra" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Comparar contra</label>
            <select id="gc-contra" className="select" value={contra} onChange={e => setContra(e.target.value as any)} style={{ width: 200 }}>
              <option value="anio">El mismo mes del año anterior</option>
              <option value="mes">El mes anterior</option>
            </select>
          </div>
        )}
        <div style={{ flex: 1 }}/>
        <button className="btn sm" onClick={exportar} disabled={!filas.length}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
      </div>

      <StatCards items={[
        { label: `Gasto ${etiquetaActual}`, value: fmtMXN(tA), hint: `${actual.length} comprobantes` },
        { label: `Gasto ${etiquetaAnterior}`, value: fmtMXN(tB) },
        { label: "Diferencia", value: `${tA - tB >= 0 ? "+" : "−"}${fmtMXN(Math.abs(tA - tB))}`, color: tA > tB ? "var(--danger)" : tA < tB ? "var(--success)" : undefined },
        { label: "Variación", value: <Variacion f={totalFila}/> },
      ]}/>

      {filas.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>Sin gasto registrado en {etiquetaActual} ni en {etiquetaAnterior}.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <table className="t cards" style={{ minWidth: 760 }}>
            <thead><tr><th>{titulo}</th><th className="num">{etiquetaActual}</th><th className="num">{etiquetaAnterior}</th><th className="num">Diferencia</th><th className="num">Variación</th><th className="num">% del total</th></tr></thead>
            <tbody>
              {filas.map(f => {
                const n = nombre(dim, f.clave), ab = abierta === f.clave
                const detalle = ab ? comparar(actual.filter(l => (dim === "usuario" ? l.usuarioId : dim === "cuenta" ? l.cuenta || "(sin cuenta)" : dim === "division" ? l.division || "(sin división)" : l.centro || "(sin centro)") === f.clave),
                  anterior.filter(l => (dim === "usuario" ? l.usuarioId : dim === "cuenta" ? l.cuenta || "(sin cuenta)" : dim === "division" ? l.division || "(sin división)" : l.centro || "(sin centro)") === f.clave), cruce) : []
                return [
                  <tr key={f.clave} style={{ cursor: "pointer" }} aria-expanded={ab} title="Ver el desglose" onClick={() => setAbierta(ab ? null : f.clave)}>
                    <td className="cell-title">
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {ab ? <ChevronDown size={14} strokeWidth={2}/> : <ChevronRight size={14} strokeWidth={2}/>}
                        <div><div style={{ fontWeight: 600 }}>{n.titulo}</div>{n.sub && <div className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{n.sub}</div>}</div>
                      </div>
                    </td>
                    <td className="num cell-amount" data-label={etiquetaActual} style={{ fontWeight: 600 }}>{fmtMXN(f.actual)}</td>
                    <td className="num" data-label={etiquetaAnterior} style={{ color: "var(--text-2)" }}>{f.anterior ? fmtMXN(f.anterior) : "—"}</td>
                    <td className="num" data-label="Diferencia">{f.diferencia >= 0 ? "+" : "−"}{fmtMXN(Math.abs(f.diferencia))}</td>
                    <td className="num" data-label="Variación"><Variacion f={f}/></td>
                    <td className="num" data-label="% del total" style={{ color: "var(--text-2)" }}>{tA ? `${(f.actual / tA * 100).toFixed(0)}%` : "—"}</td>
                  </tr>,
                  ab && (
                    <tr key={f.clave + "-d"}>
                      <td colSpan={6} style={{ padding: 0, overflowX: "auto" }}>
                        <table className="t" style={{ fontSize: 12.5, background: "var(--surface-2)" }}>
                          <thead><tr><th>{DIMS.find(x => x[0] === cruce)![1]}</th><th className="num">{etiquetaActual}</th><th className="num">{etiquetaAnterior}</th><th className="num">Variación</th></tr></thead>
                          <tbody>
                            {detalle.map(x => { const nn = nombre(cruce, x.clave); return (
                              <tr key={x.clave}><td>{nn.titulo}{nn.sub && <span className="mono" style={{ fontSize: 11, color: "var(--text-3)", marginLeft: 8 }}>{nn.sub}</span>}</td>
                                <td className="num">{fmtMXN(x.actual)}</td><td className="num" style={{ color: "var(--text-2)" }}>{x.anterior ? fmtMXN(x.anterior) : "—"}</td><td className="num"><Variacion f={x}/></td></tr>
                            ) })}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: "2px solid var(--border)" }}>
                <td style={{ padding: "10px 12px" }}>Total</td><td className="num">{fmtMXN(tA)}</td><td className="num">{fmtMXN(tB)}</td>
                <td className="num">{tA - tB >= 0 ? "+" : "−"}{fmtMXN(Math.abs(tA - tB))}</td><td className="num"><Variacion f={totalFila}/></td><td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div style={{ fontSize: 12, color: "var(--text-3)" }}>{NOTA_GASTO} La división y el área son las del empleado.</div>
    </div>
  )
}
