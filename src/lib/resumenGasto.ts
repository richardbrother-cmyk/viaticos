// Resumen de una comprobación o reembolso para quien autoriza: cuánto se gastó en cada concepto,
// cuántos días duró el viaje y si algo rebasa un límite de gasto. Sin dependencias de pantalla.

export interface LineaResumen { cuenta: string; nombreCuenta?: string | null; total: number; comensales?: number | null; fechaEmision?: string | null
  /** El importe no viene de un XML: lo capturó la persona (ticket, foto o PDF) */
  manual?: boolean }
export interface LimiteResumen { nombre: string; cuenta: string | null; limite_monto: number | null; limite_diario: number | null; aplica_rol: string | null; por_persona?: boolean | null; activo?: boolean }
export interface ConceptoResumen {
  cuenta: string; nombre: string; total: number; n: number
  /** Solo cuando algún comprobante trae comensales: lo gastado dividido entre quienes comieron */
  porPersona: number | null
  /** Mayor número de comensales en un comprobante de este concepto */
  comensales: number | null
}
export interface Resumen {
  dias: number | null
  /** De dónde salió la duración: las fechas del viaje capturadas, o la primera y última factura */
  origen: "viaje" | "facturas" | null
  desde: string | null; hasta: string | null
  total: number; conceptos: ConceptoResumen[]
}

const r2 = (n: number) => Math.round(n * 100) / 100
const dia = (f?: string | null) => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? f.slice(0, 10) : null)
const entre = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000) + 1
export const personas = (l: LineaResumen) => Math.max(1, Math.floor(Number(l.comensales) || 1))

/** Días del viaje, contando el de salida y el de regreso. Sin fechas capturadas se estima con las facturas. */
export function diasDeViaje(salida: string | null | undefined, regreso: string | null | undefined, lineas: LineaResumen[]): Pick<Resumen, "dias" | "origen" | "desde" | "hasta"> {
  const a = dia(salida), b = dia(regreso) || a
  if (a && b && b >= a) return { dias: entre(a, b), origen: "viaje", desde: a, hasta: b }
  const fechas = lineas.map(l => dia(l.fechaEmision)).filter(Boolean).sort() as string[]
  if (!fechas.length) return { dias: null, origen: null, desde: null, hasta: null }
  return { dias: entre(fechas[0], fechas[fechas.length - 1]), origen: "facturas", desde: fechas[0], hasta: fechas[fechas.length - 1] }
}

export function resumenGasto(lineas: LineaResumen[], viaje: { salida?: string | null; regreso?: string | null } = {}): Resumen {
  const m = new Map<string, ConceptoResumen & { conComensales: boolean }>()
  for (const l of lineas) {
    const total = Number(l.total) || 0
    const c = m.get(l.cuenta) || { cuenta: l.cuenta, nombre: l.nombreCuenta || l.cuenta || "Sin cuenta", total: 0, n: 0, porPersona: 0, comensales: null, conComensales: false }
    c.total += total; c.n++
    c.porPersona = (c.porPersona || 0) + total / personas(l)
    if (Number(l.comensales) > 0) { c.conComensales = true; c.comensales = Math.max(c.comensales || 0, personas(l)) }
    m.set(l.cuenta, c)
  }
  const conceptos = [...m.values()].map(({ conComensales, ...c }) => ({ ...c, total: r2(c.total), porPersona: conComensales ? r2(c.porPersona || 0) : null }))
    .sort((a, b) => b.total - a.total)
  return { ...diasDeViaje(viaje.salida, viaje.regreso, lineas), total: r2(conceptos.reduce((a, c) => a + c.total, 0)), conceptos }
}

export interface AlertaLimite { limite: string; concepto: string; tipo: "solicitud" | "dia"; gastado: number; permitido: number; porPersona: boolean; fecha?: string }

/**
 * Límites que esta solicitud rebasa. Un límite "por persona" compara lo gastado entre los
 * comensales de cada comprobante: una comida de $1,500 para 3 personas cuenta $500.
 * El límite diario se revisa por fecha de factura; lo que no trae fecha se reparte entre los días del viaje.
 */
export function alertasDeLimite(lineas: LineaResumen[], limites: LimiteResumen[], rol: string, dias: number | null): AlertaLimite[] {
  const out: AlertaLimite[] = []
  for (const lim of limites.filter(l => l.activo !== false && (!l.aplica_rol || l.aplica_rol === rol))) {
    const aplica = lineas.filter(l => !lim.cuenta || l.cuenta === lim.cuenta)
    if (!aplica.length) continue
    const pp = lim.por_persona === true
    const valor = (l: LineaResumen) => (Number(l.total) || 0) / (pp ? personas(l) : 1)
    const concepto = lim.cuenta ? (aplica[0].nombreCuenta || lim.cuenta) : "Total"
    const suma = aplica.reduce((a, l) => a + valor(l), 0)
    if (lim.limite_monto && suma > lim.limite_monto + 0.005)
      out.push({ limite: lim.nombre, concepto, tipo: "solicitud", gastado: r2(suma), permitido: lim.limite_monto, porPersona: pp })
    if (lim.limite_diario) {
      const porDia = new Map<string, number>()
      aplica.forEach(l => { const d = dia(l.fechaEmision) || ""; porDia.set(d, (porDia.get(d) || 0) + valor(l)) })
      for (const [d, v] of porDia) {
        const gastado = d ? v : v / Math.max(1, dias || 1) // sin fecha: promedio por día de viaje
        if (gastado > lim.limite_diario + 0.005)
          out.push({ limite: lim.nombre, concepto, tipo: "dia", gastado: r2(gastado), permitido: lim.limite_diario, porPersona: pp, fecha: d || undefined })
      }
    }
  }
  return out
}
