// Modo demostración: la misma lógica del servidor corriendo dentro del navegador,
// con las tablas en memoria (y en localStorage para que sobrevivan a una recarga).
// Sirve para desarrollar y probar sin Google; nunca se incluye en lo que se sube
// a Apps Script.

import type { Platform, Store, HttpReq } from "../core/platform"
import { SCHEMA, leerCelda, escribirCelda, type Row } from "../core/schema"
import { SEMILLA } from "../core/seed"

export class MemoryStore implements Store {
  constructor(public tablas: Record<string, Row[]> = {}, private alCambiar: () => void = () => {}) {}
  /** Pasa cada valor por el mismo ida y vuelta de texto que hace la hoja de cálculo. */
  private norm(tabla: string, f: Row): Row {
    const r: Row = {}
    const cols = new Set([...Object.keys(SCHEMA[tabla]?.cols || {}), ...Object.keys(f)])
    cols.forEach(col => { r[col] = leerCelda(tabla, col, escribirCelda(f[col])) })
    return r
  }
  rows(t: string) { return this.tablas[t] || (this.tablas[t] = []) }
  insert(t: string, filas: Row[]) { this.rows(t).push(...filas.map(f => this.norm(t, f))); this.alCambiar() }
  update(t: string, cambios: { idx: number; fila: Row }[]) { cambios.forEach(c => { this.rows(t)[c.idx] = this.norm(t, c.fila) }); this.alCambiar() }
  remove(t: string, idxs: number[]) { const s = new Set(idxs); this.tablas[t] = this.rows(t).filter((_, i) => !s.has(i)); this.alCambiar() }
}

const dias = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

/** Datos de ejemplo: un usuario por rol y solicitudes en cada etapa del flujo. */
export function datosDemo(): Record<string, Row[]> {
  let n_emp = 1
  const u = (id: string, nombre: string, rol: string, extra: Row = {}): Row => ({
    id, nombre, iniciales: nombre.split(" ").map(p => p[0]).slice(0, 2).join("").toUpperCase(),
    numero_empleado: String(1000 + (n_emp++)), correo: `${id}@demo.test`, rol, centro_id: "CB-100", gerente_id: null, division: "4105",
    clabe: null, banco: null, activo: true, notif_correo: true, created_at: dias(90), ...extra,
  })
  const s = (id: string, tipo: string, concepto: string, usuario_id: string, monto: number, status: string, d: number, extra: Row = {}): Row => ({
    id, tipo, concepto, usuario_id, monto, status, saldo_pendiente: 0, comprobantes: 0, centro_id: "CB-100", fecha: dias(d), created_at: dias(d), ...extra,
  })
  const b = (solicitud_id: string, accion: string, usuario_id: string, detalle: string, d: number): Row => ({
    id: `b-${solicitud_id}-${accion}`, solicitud_id, accion, usuario_id, detalle, ts: dias(d),
  })
  const cf = (id: string, solicitud_id: string, emisor: string, total: number, cuenta: string, nombre_cuenta: string, uuid: string): Row => ({
    id, solicitud_id, uuid, emisor, concepto: nombre_cuenta, subtotal: Math.round(total / 1.16 * 100) / 100,
    iva: Math.round((total - total / 1.16) * 100) / 100, total, cuenta, nombre_cuenta, confianza: 0.98,
    rfc_emisor: "AAA010101AAA", rfc_receptor: "EMP010101AB1", created_at: dias(5),
  })
  return {
    ...JSON.parse(JSON.stringify(SEMILLA)),
    centros: [
      { id: "CB-100", nombre: "Ventas Centro", depto: "Comercial", division: "4105", activo: true },
      { id: "CB-200", nombre: "Operaciones Norte", depto: "Operaciones", division: "4106", activo: true },
    ],
    limites_gasto: [
      { id: "lim-1", nombre: "Alimentos por solicitud", cuenta: "6121000001", limite_monto: 1500, limite_diario: 2500, aplica_rol: null, activo: true },
    ],
    usuarios: [
      u("admin", "Andrea Administradora", "admin"),
      u("gerente", "Gerardo Gerente", "gerente"),
      u("usuario", "Úrsula Usuario", "usuario", { gerente_id: "gerente", clabe: "012180001234567895", banco: "BBVA" }),
      u("colaborador", "Carlos Colaborador", "usuario", { gerente_id: "gerente", centro_id: "CB-200", division: "4106", clabe: "002180700123456784", banco: "Banamex" }),
      u("tesoreria", "Teresa Tesorería", "tesoreria"),
      // Sin correo: sus viáticos los captura Teresa
      u("oscar", "Óscar López", "usuario", { correo: null, gerente_id: "gerente", administrado_por: "tesoreria", centro_id: "CB-200", clabe: "014180655012345678", banco: "Santander" }),
      u("contador", "Conrado Contador", "contador"),
      u("auditor", "Aurora Auditora", "auditor"),
      u("auditor", "Aurora Auditora", "auditor"),
    ],
    solicitudes: [
      s("ANT-2026-1001", "anticipo", "Visita a clientes en Monterrey", "usuario", 8500, "solicitado", 1, { saldo_pendiente: 8500 }),
      s("REE-2026-1002", "reembolso", "Comida con proveedor", "colaborador", 1240.5, "solicitado", 2, { comprobantes: 1 }),
      s("ANT-2026-1003", "anticipo", "Feria industrial en Guadalajara", "colaborador", 12000, "autorizado", 4, { saldo_pendiente: 12000 }),
      s("ANT-2026-1004", "anticipo", "Capacitación en CDMX", "usuario", 6000, "validado", 6, { saldo_pendiente: 6000 }),
      s("ANT-2026-1005", "anticipo", "Auditoría de planta en Saltillo", "usuario", 9000, "liberado", 12, { saldo_pendiente: 9000 }),
      s("ANT-2026-1006", "anticipo", "Instalación con cliente en Puebla", "colaborador", 7000, "parcial", 25, { saldo_pendiente: 2360, comprobantes: 1 }),
      s("COM-2026-1007", "comprobacion", "Comprobación de ANT-2026-1006", "colaborador", 4640, "liberado", 18, { anticipo_ref: "ANT-2026-1006", comprobantes: 2 }),
      s("REE-2026-1008", "reembolso", "Taxis al aeropuerto", "usuario", 780, "rechazado", 9, { motivo_rechazo: "[Gerente] Falta el XML de la factura", comprobantes: 1 }),
    ],
    solicitud_items: [
      { id: "it-1", solicitud_id: "ANT-2026-1001", cuenta: "6121000002", descripcion: "2 noches", monto: 4200, orden: 0 },
      { id: "it-2", solicitud_id: "ANT-2026-1001", cuenta: "6121000003", descripcion: "Vuelo redondo", monto: 4300, orden: 1 },
    ],
    comprobantes_cfdi: [
      cf("cf-1", "REE-2026-1002", "Restaurante La Hacienda SA de CV", 1240.5, "6121000001", "Alimentos y consumos en viaje", "A1B2C3D4-0000-4000-8000-000000000001"),
      cf("cf-2", "COM-2026-1007", "Hotel Colonial Puebla", 3480, "6121000002", "Hospedaje", "A1B2C3D4-0000-4000-8000-000000000002"),
      cf("cf-3", "COM-2026-1007", "Gasolinera del Centro", 1160, "6121000005", "Gasolina y combustibles", "A1B2C3D4-0000-4000-8000-000000000003"),
      cf("cf-4", "REE-2026-1008", "Taxi sin factura", 780, "6121200001", "Gastos no deducibles", "SIN-UUID-demo"),
    ],
    bitacora: [
      b("ANT-2026-1001", "solicitado", "usuario", "Anticipo creado por $8,500.00", 1),
      b("REE-2026-1002", "solicitado", "colaborador", "Reembolso $1,240.50 · 1 comprobante(s)", 2),
      b("ANT-2026-1003", "solicitado", "colaborador", "Anticipo creado por $12,000.00", 4),
      b("ANT-2026-1003", "autorizado", "gerente", "Aprobado por gerente", 3),
      b("ANT-2026-1004", "solicitado", "usuario", "Anticipo creado por $6,000.00", 6),
      b("ANT-2026-1004", "autorizado", "gerente", "Aprobado por gerente", 5),
      b("ANT-2026-1004", "validado", "admin", "Validado por administrador — listo para tesorería", 4),
      b("ANT-2026-1005", "solicitado", "usuario", "Anticipo creado por $9,000.00", 12),
      b("ANT-2026-1005", "autorizado", "gerente", "Aprobado por gerente", 11),
      b("ANT-2026-1005", "validado", "admin", "Validado por administrador — listo para tesorería", 10),
      b("ANT-2026-1005", "liberado", "tesoreria", "Liberado por tesorería", 9),
      b("ANT-2026-1006", "solicitado", "colaborador", "Anticipo creado por $7,000.00", 25),
      b("ANT-2026-1006", "liberado", "tesoreria", "Liberado por tesorería", 22),
      b("COM-2026-1007", "solicitado", "colaborador", "Comprobación $4,640.00 del anticipo ANT-2026-1006", 18),
      b("COM-2026-1007", "liberado", "tesoreria", "Liberado por tesorería", 15),
      b("REE-2026-1008", "solicitado", "usuario", "Reembolso $780.00 · 1 comprobante(s)", 9),
      b("REE-2026-1008", "rechazado", "gerente", "Rechazado: Falta el XML de la factura", 8),
    ],
    notificaciones: [
      { id: "n-1", usuario_id: "usuario", titulo: "Pago liberado", cuerpo: "Tesorería liberó el pago de tu anticipo de $9,000.00.", tipo: "liberacion", leida: false, solicitud_id: "ANT-2026-1005", created_at: dias(9) },
      { id: "n-2", usuario_id: "usuario", titulo: "Solicitud rechazada", cuerpo: "Tu reembolso de $780.00 fue rechazado: falta el XML de la factura.", tipo: "rechazo", leida: true, solicitud_id: "REE-2026-1008", created_at: dias(8) },
    ],
    archivos: [],
  }
}

// ── ZIP mínimo (sin compresión) para el modo demostración ────────────────────
const TABLA_CRC = (() => { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const deBase64 = (s: string) => Uint8Array.from(atob(s), ch => ch.charCodeAt(0))
const aBase64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }

export function zipSinComprimir(archivos: { nombre: string; datos: Uint8Array }[]): Uint8Array {
  const partes: Uint8Array[] = [], central: Uint8Array[] = []
  let pos = 0
  for (const a of archivos) {
    const nombre = new TextEncoder().encode(a.nombre), crc = crc32(a.datos), n = a.datos.length
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true) // nombres en UTF-8
    local.setUint32(14, crc, true); local.setUint32(18, n, true); local.setUint32(22, n, true); local.setUint16(26, nombre.length, true)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true)
    cen.setUint32(16, crc, true); cen.setUint32(20, n, true); cen.setUint32(24, n, true); cen.setUint16(28, nombre.length, true); cen.setUint32(42, pos, true)
    partes.push(new Uint8Array(local.buffer), nombre, a.datos)
    central.push(new Uint8Array(cen.buffer), nombre)
    pos += 30 + nombre.length + n
  }
  const tamCentral = central.reduce((x, p) => x + p.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true)
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]
  const out = new Uint8Array(todo.reduce((x, p) => x + p.length, 0))
  let o = 0; for (const p of todo) { out.set(p, o); o += p.length }
  return out
}

export interface Correo { to: string; subject: string; text: string; html: string; ts: string }

/** Plataforma simulada. `opciones` permite inyectar estado en las pruebas. */
export function plataformaDemo(o: {
  store: Store; email: () => string; correos?: Correo[]; archivos?: Record<string, { mime: string; base64: string; nombre: string }>
  fetchAll?: (r: HttpReq[]) => { status: number; text: string }[]
}): Platform {
  let n = 0
  const archivos = o.archivos || {}
  return {
    store: o.store,
    email: o.email,
    uuid: () => `${Date.now().toString(36)}-${(n++).toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    now: () => new Date(),
    appUrl: () => (typeof location !== "undefined" ? location.origin + location.pathname : "https://demo.test/app"),
    sendMail: m => { (o.correos || []).push({ ...m, ts: new Date().toISOString() }); console.info("[correo simulado]", m.to, "·", m.subject) },
    mailQuota: () => 100,
    fetchAll: o.fetchAll || (reqs => reqs.map(() => ({
      status: 200,
      text: "<s:Envelope><s:Body><ConsultaResponse><ConsultaResult><a:CodigoEstatus>S - Comprobante obtenido satisfactoriamente (simulado)</a:CodigoEstatus><a:Estado>Vigente</a:Estado></ConsultaResult></ConsultaResponse></s:Body></s:Envelope>",
    }))),
    saveFile: f => { const ref = `demo:${Date.now().toString(36)}-${n++}-${Math.random().toString(36).slice(2, 7)}`; archivos[ref] = { mime: f.mime, base64: f.base64, nombre: f.nombre }; return ref },
    fileUrl: ref => {
      if (/^https:\/\//i.test(ref)) return ref
      const f = archivos[ref]
      return f ? `data:${f.mime};base64,${f.base64}` : null
    },
    zipFiles: (lista, nombreZip) => {
      const zip = zipSinComprimir(lista.map(a => ({ nombre: a.nombre, datos: deBase64(archivos[a.ref]?.base64 || "") })))
      const ref = `demo:zip-${Date.now().toString(36)}-${n++}`
      archivos[ref] = { mime: "application/zip", base64: aBase64(zip), nombre: nombreZip }
      return { ref, url: `data:application/zip;base64,${archivos[ref].base64}` }
    },
    removeFile: ref => { delete archivos[ref] },
    readFile: ref => { const f = archivos[ref]; return f ? new TextDecoder().decode(deBase64(f.base64)) : null },
    log: (...a) => console.error(...a),
  }
}
