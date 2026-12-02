// Cálculos de los reportes que salen de la bitácora: tiempos del flujo y
// correcciones de cuenta contable. Sin dependencias de pantalla.

export interface EventoBit { solicitud_id: string; accion: string; usuario_id: string; detalle?: string | null; ts: string }

const DIA = 86400000
export const dias = (desde: string, hasta: string) => Math.max(0, (new Date(hasta).getTime() - new Date(desde).getTime()) / DIA)
const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const mediana = (xs: number[]) => { if (!xs.length) return 0; const o = [...xs].sort((a, b) => a - b), m = Math.floor(o.length / 2); return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2 }

export interface TramoFlujo { solicitudId: string; etapa: "gerente" | "administracion" | "tesoreria"; dias: number; quien: string; fin: string }
export interface ResumenEtapa { etapa: TramoFlujo["etapa"]; nombre: string; n: number; promedio: number; mediana: number; maximo: number }

export const ETAPAS: Record<TramoFlujo["etapa"], string> = {
  gerente: "Autorización del gerente", administracion: "Validación de administración", tesoreria: "Pago de tesorería",
}

/**
 * Tramos recorridos por cada solicitud: de enviada a autorizada, de autorizada a
 * validada y de validada a pagada. Si una solicitud se devolvió y se reenvió, cuenta
 * la última vuelta. Los saldos iniciales no pasan por el flujo y no generan tramos.
 */
export function tramosDelFlujo(bitacora: EventoBit[]): TramoFlujo[] {
  const porSol: Record<string, EventoBit[]> = {}
  bitacora.forEach(e => { (porSol[e.solicitud_id] ||= []).push(e) })
  const out: TramoFlujo[] = []
  for (const [id, evs] of Object.entries(porSol)) {
    evs.sort((a, b) => (a.ts < b.ts ? -1 : 1))
    const ultimo = (pred: (e: EventoBit) => boolean, antesDe?: string) =>
      [...evs].reverse().find(e => pred(e) && (!antesDe || e.ts <= antesDe))
    const pago = ultimo(e => String(e.detalle || "").startsWith("Liberado por tesorería"))
    const val = ultimo(e => e.accion === "validado", pago?.ts)
    const aut = ultimo(e => e.accion === "autorizado", val?.ts || pago?.ts)
    const env = ultimo(e => e.accion === "solicitado", aut?.ts || val?.ts || pago?.ts)
    if (env && aut) out.push({ solicitudId: id, etapa: "gerente", dias: dias(env.ts, aut.ts), quien: aut.usuario_id, fin: aut.ts })
    if (aut && val) out.push({ solicitudId: id, etapa: "administracion", dias: dias(aut.ts, val.ts), quien: val.usuario_id, fin: val.ts })
    if (val && pago) out.push({ solicitudId: id, etapa: "tesoreria", dias: dias(val.ts, pago.ts), quien: pago.usuario_id, fin: pago.ts })
  }
  return out
}

export function resumenPorEtapa(tramos: TramoFlujo[]): ResumenEtapa[] {
  return (Object.keys(ETAPAS) as TramoFlujo["etapa"][]).map(etapa => {
    const ds = tramos.filter(t => t.etapa === etapa).map(t => t.dias)
    return { etapa, nombre: ETAPAS[etapa], n: ds.length, promedio: prom(ds), mediana: mediana(ds), maximo: ds.length ? Math.max(...ds) : 0 }
  })
}

export function resumenPorPersona(tramos: TramoFlujo[]) {
  const map: Record<string, { quien: string; etapa: TramoFlujo["etapa"]; ds: number[] }> = {}
  tramos.forEach(t => { (map[t.quien + "|" + t.etapa] ||= { quien: t.quien, etapa: t.etapa, ds: [] }).ds.push(t.dias) })
  return Object.values(map).map(x => ({ quien: x.quien, etapa: x.etapa, n: x.ds.length, promedio: prom(x.ds), maximo: Math.max(...x.ds) }))
    .sort((a, b) => b.promedio - a.promedio)
}

/** "1.5 d", "6 h" o "20 min": los tiempos cortos se leen mejor en horas. */
export function fmtDuracion(d: number): string {
  if (d >= 1) return `${d.toFixed(d >= 10 ? 0 : 1)} d`
  const h = d * 24
  return h >= 1 ? `${h.toFixed(h >= 10 ? 0 : 1)} h` : `${Math.max(1, Math.round(h * 60))} min`
}

// ── Correcciones de cuenta contable ──────────────────────────────────────────
export interface Correccion { solicitudId: string; ts: string; por: string; emisor: string; de: string; a: string; detalle: string }

/** Interpreta la línea de bitácora "Emisor ($1,240.50): de 6121… Alimentos a 6121… Hospedaje". */
export function leerCorreccion(e: EventoBit): Correccion {
  const d = String(e.detalle || "")
  const m = d.match(/^(.*?)\s*\(\$[\d,.]+\):\s*de\s+(\S+)\s*(.*?)\s+a\s+(\S+)\s*(.*)$/)
  const base = { solicitudId: e.solicitud_id, ts: e.ts, por: e.usuario_id, detalle: d }
  if (!m) return { ...base, emisor: "", de: "", a: "" }
  const limpia = (cuenta: string, nombre: string) => `${cuenta}${nombre ? " " + nombre.replace(/\s*·\s*capturado por.*$/, "").trim() : ""}`.trim()
  return { ...base, emisor: m[1].trim(), de: limpia(m[2], m[3]), a: limpia(m[4], m[5]) }
}
