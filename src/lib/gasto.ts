// Cálculos de los reportes de gasto. Trabajan sobre "líneas de gasto": un renglón por
// comprobante de una comprobación o reembolso ya aceptado. Sin dependencias de pantalla.

export interface LineaGasto {
  solicitudId: string; usuarioId: string; fecha: string
  division: string; centro: string; cuenta: string; nombreCuenta: string
  total: number; uuid: string; emisor: string
  satEstado: string | null; conArchivo: boolean
  /** Personas que comieron con ese comprobante (alimentos) */
  comensales?: number | null
}

/** Solo cuenta como gasto lo que ya se pagó o aplicó; lo que sigue en revisión puede cambiar. */
export const ES_GASTO = (s: { tipo: string; status: string; notas?: string | null }) =>
  (s.tipo === "comprobacion" || s.tipo === "reembolso") && ["liberado", "comprobado"].includes(s.status)
  && !(s.notas && s.notas.includes("CIERRE_DEPOSITO"))

const r2 = (n: number) => Math.round(n * 100) / 100
export const anioDe = (l: LineaGasto) => new Date(l.fecha).getFullYear()
export const mesDe = (l: LineaGasto) => new Date(l.fecha).getMonth()

// ── Comparativo entre dos periodos ───────────────────────────────────────────
export type Dimension = "cuenta" | "usuario" | "division" | "centro"
export const claveDe: Record<Dimension, (l: LineaGasto) => string> = {
  cuenta: l => l.cuenta || "(sin cuenta)", usuario: l => l.usuarioId, division: l => l.division || "(sin división)", centro: l => l.centro || "(sin centro)",
}
export interface FilaComparativa { clave: string; actual: number; anterior: number; diferencia: number; variacion: number | null; n: number }

/** Suma por la dimensión elegida en el periodo actual y en el de comparación. */
export function comparar(actual: LineaGasto[], anterior: LineaGasto[], dim: Dimension): FilaComparativa[] {
  const m: Record<string, { a: number; b: number; n: number }> = {}
  actual.forEach(l => { const x = (m[claveDe[dim](l)] ||= { a: 0, b: 0, n: 0 }); x.a += l.total; x.n++ })
  anterior.forEach(l => { (m[claveDe[dim](l)] ||= { a: 0, b: 0, n: 0 }).b += l.total })
  return Object.entries(m).map(([clave, x]) => ({
    clave, actual: r2(x.a), anterior: r2(x.b), diferencia: r2(x.a - x.b), n: x.n,
    variacion: x.b ? (x.a - x.b) / x.b : null, // sin base de comparación no hay porcentaje
  })).sort((p, q) => q.actual - p.actual || q.anterior - p.anterior)
}

// ── Límites de gasto ─────────────────────────────────────────────────────────
export interface Limite { id: string; nombre: string; cuenta: string | null; limite_monto: number | null; limite_diario: number | null; aplica_rol: string | null; por_persona?: boolean | null; activo?: boolean }
export interface Exceso {
  limite: string; tipo: "Por solicitud" | "Por día"; usuarioId: string; cuenta: string
  /** Folio de la solicitud, o la fecha cuando el límite es diario */
  referencia: string; fecha: string; gastado: number; permitido: number; exceso: number
}

/** Solicitudes y días en que alguien rebasó un límite configurado. */
export function excesos(lineas: LineaGasto[], limites: Limite[], rolDe: (usuarioId: string) => string): Exceso[] {
  const out: Exceso[] = []
  for (const lim of limites.filter(l => l.activo !== false)) {
    const aplica = lineas.filter(l => (!lim.cuenta || l.cuenta === lim.cuenta) && (!lim.aplica_rol || rolDe(l.usuarioId) === lim.aplica_rol))
    const agrupar = (clave: (l: LineaGasto) => string) => {
      const m: Record<string, { total: number; l: LineaGasto }> = {}
      aplica.forEach(l => { const x = (m[clave(l)] ||= { total: 0, l }); x.total += lim.por_persona ? l.total / Math.max(1, Math.floor(Number(l.comensales) || 1)) : l.total })
      return Object.values(m)
    }
    const cuenta = lim.cuenta || "Todas las cuentas"
    if (lim.limite_monto) agrupar(l => l.solicitudId).filter(x => x.total > lim.limite_monto! + 0.005).forEach(x => out.push({
      limite: lim.nombre, tipo: "Por solicitud", usuarioId: x.l.usuarioId, cuenta, referencia: x.l.solicitudId, fecha: x.l.fecha,
      gastado: r2(x.total), permitido: lim.limite_monto!, exceso: r2(x.total - lim.limite_monto!),
    }))
    if (lim.limite_diario) agrupar(l => l.usuarioId + "|" + String(l.fecha).slice(0, 10)).filter(x => x.total > lim.limite_diario! + 0.005).forEach(x => out.push({
      limite: lim.nombre, tipo: "Por día", usuarioId: x.l.usuarioId, cuenta, referencia: String(x.l.fecha).slice(0, 10), fecha: x.l.fecha,
      gastado: r2(x.total), permitido: lim.limite_diario!, exceso: r2(x.total - lim.limite_diario!),
    }))
  }
  return out.sort((a, b) => b.exceso - a.exceso)
}

export const esNoDeducible = (nombreCuenta: string) => /no deducible|\bnd\b/i.test(nombreCuenta || "")

// ── Calidad de los comprobantes ──────────────────────────────────────────────
export type ClaseComprobante = "Factura (XML)" | "Ticket o foto" | "PDF sin XML" | "Sin folio fiscal"
const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i

export function claseDe(l: Pick<LineaGasto, "uuid">): ClaseComprobante {
  const u = (l.uuid || "").trim()
  if (UUID.test(u)) return "Factura (XML)"
  if (/^(OCR|IMG)-/i.test(u)) return "Ticket o foto"
  if (/^PDF-/i.test(u)) return "PDF sin XML"
  return "Sin folio fiscal"
}

export function calidad(lineas: LineaGasto[]) {
  const clases: ClaseComprobante[] = ["Factura (XML)", "Ticket o foto", "PDF sin XML", "Sin folio fiscal"]
  const total = lineas.reduce((a, l) => a + l.total, 0)
  const porClase = clases.map(clase => {
    const x = lineas.filter(l => claseDe(l) === clase)
    const importe = r2(x.reduce((a, l) => a + l.total, 0))
    return { clase, n: x.length, importe, proporcion: total ? importe / total : 0 }
  })
  const facturas = lineas.filter(l => claseDe(l) === "Factura (XML)")
  const sat = { vigentes: 0, canceladas: 0, noEncontradas: 0, sinValidar: 0 }
  facturas.forEach(l => {
    const e = (l.satEstado || "").toLowerCase()
    if (e === "vigente") sat.vigentes++; else if (e === "cancelado") sat.canceladas++; else if (e) sat.noEncontradas++; else sat.sinValidar++
  })
  return {
    total: r2(total), porClase, sat, facturas: facturas.length,
    conFactura: total ? porClase[0].importe / total : 0,
    sinArchivo: lineas.filter(l => !l.conArchivo).length,
    problemas: facturas.filter(l => l.satEstado && l.satEstado.toLowerCase() !== "vigente"),
  }
}
