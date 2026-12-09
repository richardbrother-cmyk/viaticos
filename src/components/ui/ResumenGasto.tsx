"use client"
import { useEffect, useState } from "react"
import { AlertTriangle, CalendarDays, Hand } from "lucide-react"
import { sinCfdi } from "@/lib/pdfDeFactura"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN } from "@/lib/format"
import { useCatalogos } from "@/hooks/useCatalogos"
import { resumenGasto, alertasDeLimite, type LineaResumen, type LimiteResumen, type AlertaLimite } from "@/lib/resumenGasto"

/** Renglones de comprobantes tal como vienen de la base → líneas del resumen (sin el cierre por depósito). */
export const lineasDe = (cfdi: any[] | null | undefined): LineaResumen[] =>
  (cfdi || []).filter(c => !String(c.uuid || "").startsWith("CIERRE")).map(c => ({
    cuenta: c.cuenta || "", nombreCuenta: c.nombre_cuenta, total: parseFloat(c.total) || 0,
    comensales: c.comensales ? Number(c.comensales) : null, fechaEmision: c.fecha_emision,
    manual: esImporteManual(c),
  }))

/** Renglón sin XML con importe: el monto lo tecleó quien comprueba, no viene de una factura. */
export const esImporteManual = (c: { uuid?: string | null; total?: any }) => sinCfdi(c.uuid) && (parseFloat(c.total) || 0) > 0

let cacheLimites: Promise<LimiteResumen[]> | null = null
/** Límites de gasto activos; se piden una sola vez por visita. */
export function useLimites(): LimiteResumen[] {
  const [l, setL] = useState<LimiteResumen[]>([])
  useEffect(() => {
    cacheLimites ||= Promise.resolve(createClient().from("limites_gasto").select("*").eq("activo", true)).then(({ data }: any) =>
      (data || []).map((x: any) => ({ ...x, limite_monto: x.limite_monto ? parseFloat(x.limite_monto) : null, limite_diario: x.limite_diario ? parseFloat(x.limite_diario) : null, por_persona: x.por_persona === true })))
    let vigente = true
    cacheLimites.then(x => { if (vigente) setL(x) })
    return () => { vigente = false }
  }, [])
  return l
}

export interface DatosResumen { lineas: LineaResumen[]; salida: string | null; regreso: string | null }
/** Comprobantes y fechas de viaje de varias solicitudes a la vez, para las bandejas de autorización. */
export function useResumenes(ids: string[]): Record<string, DatosResumen> {
  const [m, setM] = useState<Record<string, DatosResumen>>({})
  const clave = ids.join("|")
  useEffect(() => {
    if (!clave) { setM({}); return }
    let vigente = true
    const lista = clave.split("|"), sb = createClient()
    Promise.all([
      sb.from("solicitudes").select("id,fecha_salida,fecha_regreso").in("id", lista),
      sb.from("comprobantes_cfdi").select("solicitud_id,uuid,cuenta,nombre_cuenta,total,comensales,fecha_emision").in("solicitud_id", lista),
    ]).then(([s, c]: any[]) => {
      if (!vigente) return
      const out: Record<string, DatosResumen> = {}
      ;(s.data || []).forEach((x: any) => { out[x.id] = { lineas: [], salida: x.fecha_salida || null, regreso: x.fecha_regreso || null } })
      ;(c.data || []).forEach((x: any) => { if (out[x.solicitud_id]) out[x.solicitud_id].lineas.push(...lineasDe([x])) })
      setM(out)
    })
    return () => { vigente = false }
  }, [clave])
  return m
}

const fechaCorta = (f: string) => new Date(f + "T12:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" })
const textoAlerta = (a: AlertaLimite) =>
  `${a.concepto}: ${fmtMXN(a.gastado)}${a.porPersona ? " por persona" : ""}${a.tipo === "dia" ? (a.fecha ? ` el ${fechaCorta(a.fecha)}` : " por día en promedio") : " en la solicitud"} · límite ${fmtMXN(a.permitido)}${a.porPersona ? " por persona" : ""}${a.tipo === "dia" ? " al día" : ""}`

/**
 * Cómo está integrada una comprobación o reembolso: días del viaje, importe por concepto y
 * avisos cuando algo rebasa un límite de gasto. `compacto` es la versión de una línea para las bandejas.
 */
export function ResumenGasto({ datos, rol, compacto = false }: { datos?: DatosResumen | null; rol: string; compacto?: boolean }) {
  const limites = useLimites()
  const { catalogoGastos } = useCatalogos()
  if (!datos || (!datos.lineas.length && !datos.salida)) return null
  // El concepto se muestra con el nombre de la cuenta, nunca con su número
  const lineas = datos.lineas.map(l => ({ ...l, nombreCuenta: catalogoGastos.find(g => g.cuenta === l.cuenta)?.nombre || l.nombreCuenta || "Otros gastos" }))
  const r = resumenGasto(lineas, { salida: datos.salida, regreso: datos.regreso })
  const alertas = alertasDeLimite(lineas, limites, rol, r.dias)
  const manuales = lineas.filter(l => l.manual)
  const totalManual = manuales.reduce((a, l) => a + l.total, 0)
  const textoManual = manuales.length === 1 ? "1 importe capturado a mano" : `${manuales.length} importes capturados a mano`
  const dias = r.dias === null ? null : `${r.dias === 1 ? "1 día" : `${r.dias} días`}${r.origen === "facturas" ? " según facturas" : " de viaje"}`
  const rango = r.desde && r.hasta ? (r.desde === r.hasta ? fechaCorta(r.desde) : `${fechaCorta(r.desde)} – ${fechaCorta(r.hasta)}`) : ""
  const detalle = (c: (typeof r.conceptos)[number]) => {
    const partes: string[] = []
    if (c.porPersona !== null && c.comensales && c.comensales > 1) partes.push(`${fmtMXN(c.porPersona)} por persona`)
    if (r.dias && r.dias > 1) partes.push(`${fmtMXN((c.porPersona ?? c.total) / r.dias)} al día${c.porPersona !== null && c.comensales && c.comensales > 1 ? " por persona" : ""}`)
    return partes.join(" · ")
  }

  if (compacto) return (
    <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }} onClick={e => e.stopPropagation()}>
      {dias && <span title={rango} style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: "var(--accent-soft)", color: "var(--accent)", display: "inline-flex", gap: 4, alignItems: "center" }}><CalendarDays size={11} strokeWidth={2.25}/> {dias}</span>}
      {r.conceptos.map(c => (
        <span key={c.cuenta} title={detalle(c)} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: "var(--surface-2)", color: "var(--text-2)" }}>
          {c.nombre} <b style={{ fontVariantNumeric: "tabular-nums", color: "var(--text)" }}>{fmtMXN(c.total)}</b>
        </span>
      ))}
      {manuales.length > 0 && <span title="Renglones sin XML: el importe lo tecleó quien comprueba. Revísalos contra su archivo." style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: "var(--warn-soft)", color: "var(--warn)", display: "inline-flex", gap: 4, alignItems: "center" }}><Hand size={11} strokeWidth={2.25}/> {textoManual} · {fmtMXN(totalManual)}</span>}
      {alertas.length > 0 && <span title={alertas.map(textoAlerta).join("\n")} style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: "var(--danger-soft)", color: "var(--danger)", display: "inline-flex", gap: 4, alignItems: "center" }}><AlertTriangle size={11} strokeWidth={2.25}/> {alertas.length === 1 ? "Rebasa un límite" : `Rebasa ${alertas.length} límites`}</span>}
    </div>
  )

  return (
    <div className="card">
      <div className="spread" style={{ alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div className="card-title">Resumen del gasto</div>
        {dias && <div style={{ fontSize: 13, color: "var(--text-2)" }}><CalendarDays size={14} strokeWidth={2} style={{ verticalAlign: "-0.15em", marginRight: 5 }}/><b>{dias}</b>{rango && ` · ${rango}`}</div>}
      </div>
      {r.conceptos.length > 0 && (
        <table className="t" style={{ width: "100%" }}>
          <tbody>
            {r.conceptos.map(c => (
              <tr key={c.cuenta}>
                <td style={{ fontSize: 13 }}>{c.nombre}<div style={{ fontSize: 11.5, color: "var(--text-3)" }}>{c.n === 1 ? "1 comprobante" : `${c.n} comprobantes`}{c.comensales ? ` · hasta ${c.comensales} ${c.comensales === 1 ? "comensal" : "comensales"}` : ""}</div></td>
                <td style={{ fontSize: 11.5, color: "var(--text-3)", textAlign: "right" }}>{detalle(c)}</td>
                <td className="num" style={{ fontWeight: 600, width: 120 }}>{fmtMXN(c.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.origen === "facturas" && <div className="field-hint" style={{ marginTop: 8 }}>Esta solicitud no trae fechas de viaje: los días se estiman con la primera y la última factura.</div>}
      {manuales.length > 0 && (
        <div className="notice warn" role="alert" style={{ marginTop: 12 }}>
          <Hand size={16} strokeWidth={2}/>
          <div><b>Contiene {textoManual} por {fmtMXN(totalManual)}.</b>
            <div style={{ marginTop: 4 }}>No vienen de un XML: el monto lo tecleó quien comprueba. Están marcados abajo con <Hand size={12} strokeWidth={2.25} style={{ verticalAlign: "-0.1em" }}/> <b>A mano</b>; abre cada archivo y confirma que ampara ese importe.</div>
          </div>
        </div>
      )}
      {alertas.length > 0 && (
        <div className="notice warn" role="alert" style={{ marginTop: 12 }}>
          <AlertTriangle size={16} strokeWidth={2}/>
          <div><b>{alertas.length === 1 ? "Rebasa un límite de gasto." : `Rebasa ${alertas.length} límites de gasto.`}</b>
            {alertas.map((a, i) => <div key={i} style={{ marginTop: 4 }}>{textoAlerta(a)}</div>)}
          </div>
        </div>
      )}
    </div>
  )
}
