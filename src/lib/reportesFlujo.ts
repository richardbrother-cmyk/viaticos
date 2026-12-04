import { adminsPara } from "../../server/core/negocio"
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

// ── Pendientes por responsable ───────────────────────────────────────────────

export interface UsuarioMin { id: string; nombre: string; rol: string; activo?: boolean; gerente_id?: string | null; division?: string | null; divisiones_admin?: string | null; administrado_por?: string | null }
export interface SolicitudMinP { id: string; tipo: string; status: string; monto: number; usuario_id: string; fecha: string; concepto?: string | null }
export interface PendienteResp {
  solicitud: SolicitudMinP; paso: string; responsables: string[]; desde: string; dias: number
}

const PASO: Record<string, string> = {
  solicitado: "Autorizar (gerente)", autorizado: "Validar (administración)", validado: "Pagar (tesorería)", devuelto: "Corregir y reenviar (solicitante)",
}

/**
 * Para cada solicitud detenida, a quién le toca moverla y desde cuándo espera.
 * Sigue las mismas reglas que los avisos: gerente directo; si no tiene (o es quien
 * capturó), administración de su división; después administración y tesorería.
 */
export function pendientesPorResponsable(solicitudes: SolicitudMinP[], usuarios: UsuarioMin[], ultimoEvento: Record<string, string>, ahora = Date.now()): PendienteResp[] {
  const porId = new Map(usuarios.map(u => [u.id, u]))
  const activos = usuarios.filter(u => u.activo !== false)
  const admins = activos.filter(u => u.rol === "admin"), tesoreria = activos.filter(u => u.rol === "tesoreria")
  return solicitudes.filter(s => PASO[s.status]).map(s => {
    const dueno = porId.get(s.usuario_id)
    let responsables: string[]
    if (s.status === "devuelto") responsables = [dueno?.administrado_por || s.usuario_id]
    else if (s.status === "validado") responsables = adminsPara(tesoreria, dueno?.division).map(u => u.id)
    else {
      const adminsDiv = adminsPara(admins, dueno?.division).map(u => u.id)
      const g = dueno?.gerente_id ? porId.get(dueno.gerente_id) : undefined
      const gerenteValido = g && g.activo !== false && g.id !== dueno?.administrado_por
      responsables = s.status === "solicitado" && gerenteValido ? [g!.id] : adminsDiv.filter(id => id !== s.usuario_id)
    }
    const desde = ultimoEvento[s.id] || s.fecha
    return { solicitud: s, paso: PASO[s.status], responsables, desde, dias: Math.max(0, (ahora - new Date(desde).getTime()) / DIA) }
  }).sort((a, b) => b.dias - a.dias)
}

// ── Rechazos y devoluciones ──────────────────────────────────────────────────
export interface Rechazo { solicitudId: string; ts: string; por: string; tipo: "Rechazada" | "Devuelta"; motivo: string }

export function leerRechazo(e: EventoBit): Rechazo {
  const d = String(e.detalle || "").replace(/\s*·\s*capturado por.*$/, "")
  const i = d.indexOf(":")
  return { solicitudId: e.solicitud_id, ts: e.ts, por: e.usuario_id, tipo: e.accion === "devuelto" ? "Devuelta" : "Rechazada", motivo: (i >= 0 ? d.slice(i + 1) : d).trim() }
}
