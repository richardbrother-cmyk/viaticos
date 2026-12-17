// Esquema de la base de datos. Cada tabla es una hoja del libro de Google Sheets;
// la primera fila son los encabezados y cada fila siguiente es un registro.
//
// Tipos: "s" texto, "n" número, "b" booleano. Todo se guarda como texto plano en la
// hoja (así no se pierden ceros a la izquierda ni los 18 dígitos de una CLABE) y se
// convierte al leer. Una columna que no esté aquí se trata como texto y se agrega
// sola a la hoja la primera vez que la app la escribe.

export type ColType = "s" | "n" | "b"

export interface TableDef {
  /** Columna que identifica la fila (llave primaria). */
  pk: string
  cols: Record<string, ColType>
  /** Valores que se rellenan al insertar si no vienen. */
  defaults?: Record<string, "uuid" | "now" | string | number | boolean>
}

export const SCHEMA: Record<string, TableDef> = {
  usuarios: {
    pk: "id",
    cols: {
      id: "s", numero_empleado: "s", nombre: "s", iniciales: "s", correo: "s", rol: "s", centro_id: "s", gerente_id: "s",
      division: "s", clabe: "s", banco: "s", activo: "b", notif_correo: "b", administrado_por: "s", acceso_polizas: "b", ver_todo: "b", ver_arbol: "b", divisiones_admin: "s",
      suplente_id: "s", suplente_desde: "s", suplente_hasta: "s", created_at: "s",
    },
    defaults: { id: "uuid", activo: true, notif_correo: true, acceso_polizas: false, ver_todo: false, ver_arbol: false, created_at: "now" },
  },
  centros: {
    pk: "id",
    cols: { id: "s", nombre: "s", depto: "s", division: "s", ceco: "s", activo: "b" },
    defaults: { activo: true },
  },
  divisiones: {
    pk: "codigo",
    cols: { codigo: "s", nombre: "s", descripcion: "s", activo: "b" },
    defaults: { activo: true },
  },
  cuentas_contables: {
    pk: "cuenta",
    cols: { cuenta: "s", nombre: "s", grupo: "s", activo: "b" },
    defaults: { activo: true },
  },
  limites_gasto: {
    pk: "id",
    cols: { id: "s", nombre: "s", cuenta: "s", limite_monto: "n", limite_diario: "n", aplica_rol: "s", por_persona: "b", activo: "b", created_at: "s" },
    defaults: { id: "uuid", activo: true, created_at: "now" },
  },
  ajustes: {
    pk: "clave",
    cols: { clave: "s", valor: "s", descripcion: "s", updated_at: "s" },
    defaults: { updated_at: "now" },
  },
  solicitudes: {
    pk: "id",
    cols: {
      id: "s", tipo: "s", concepto: "s", usuario_id: "s", monto: "n", status: "s", saldo_pendiente: "n",
      anticipo_ref: "s", motivo_rechazo: "s", notas: "s", comprobantes: "n", centro_id: "s", division: "s", capturado_por: "s", origen: "s", anticipo_ref_externo: "s",
      poliza_sap: "s", poliza_capturada_por: "s", poliza_capturada_at: "s",
      excedente_a_favor: "n", excedente_no_reconocido: "n", excedente_de: "s",
      alerta_1_at: "s", alerta_2_at: "s", alerta_pend_at: "s", fecha_salida: "s", fecha_regreso: "s",
      fecha: "s", created_at: "s",
    },
    defaults: { saldo_pendiente: 0, comprobantes: 0, fecha: "now", created_at: "now" },
  },
  solicitud_items: {
    pk: "id",
    cols: { id: "s", solicitud_id: "s", cuenta: "s", descripcion: "s", monto: "n", orden: "n" },
    defaults: { id: "uuid" },
  },
  comprobantes_cfdi: {
    pk: "id",
    cols: {
      id: "s", solicitud_id: "s", uuid: "s", emisor: "s", concepto: "s", subtotal: "n", iva: "n", otros_impuestos: "n", total: "n",
      cuenta: "s", nombre_cuenta: "s", confianza: "n", archivo_url: "s", archivo_pdf_url: "s", archivo_xml_url: "s",
      rfc_emisor: "s", rfc_receptor: "s", sat_estado: "s", sat_validado_at: "s", observaciones: "s", comensales: "n", huella: "s",
      fecha_emision: "s", created_at: "s",
    },
    defaults: { id: "uuid", created_at: "now" },
  },
  notificaciones: {
    pk: "id",
    cols: {
      id: "s", usuario_id: "s", titulo: "s", cuerpo: "s", mensaje: "s", tipo: "s", leida: "b",
      solicitud_id: "s", ref_id: "s", created_at: "s",
    },
    defaults: { id: "uuid", leida: false, created_at: "now" },
  },
  bitacora: {
    pk: "id",
    cols: { id: "s", solicitud_id: "s", accion: "s", usuario_id: "s", detalle: "s", ts: "s" },
    defaults: { id: "uuid", ts: "now" },
  },
  // Registro de archivos subidos a Drive. Solo lo usa el servidor; la app no lo consulta.
  archivos: {
    pk: "id",
    cols: { id: "s", ruta: "s", nombre: "s", usuario_id: "s", created_at: "s" },
    defaults: { created_at: "now" },
  },
}

/** Tablas que la app puede consultar desde el navegador. */
export const TABLAS_PUBLICAS = Object.keys(SCHEMA).filter(t => t !== "archivos")

/**
 * Relaciones entre tablas para las consultas anidadas, p. ej. `cfdi:comprobantes_cfdi(*)`.
 * "many": la tabla hija apunta a esta con `fk`. "one": esta tabla apunta a la otra con `fk`.
 */
export interface Rel { kind: "one" | "many"; fk: string }

export const RELS: Record<string, Record<string, Rel[]>> = {
  solicitudes: {
    comprobantes_cfdi: [{ kind: "many", fk: "solicitud_id" }],
    solicitud_items: [{ kind: "many", fk: "solicitud_id" }],
    bitacora: [{ kind: "many", fk: "solicitud_id" }],
    usuarios: [{ kind: "one", fk: "usuario_id" }],
    centros: [{ kind: "one", fk: "centro_id" }],
  },
  comprobantes_cfdi: { solicitudes: [{ kind: "one", fk: "solicitud_id" }] },
  solicitud_items: { solicitudes: [{ kind: "one", fk: "solicitud_id" }] },
  usuarios: {
    centros: [{ kind: "one", fk: "centro_id" }],
    usuarios: [{ kind: "one", fk: "gerente_id" }, { kind: "one", fk: "suplente_id" }],
    solicitudes: [{ kind: "many", fk: "usuario_id" }],
  },
  bitacora: {
    usuarios: [{ kind: "one", fk: "usuario_id" }],
    solicitudes: [{ kind: "one", fk: "solicitud_id" }],
  },
  notificaciones: {
    usuarios: [{ kind: "one", fk: "usuario_id" }],
    solicitudes: [{ kind: "one", fk: "solicitud_id" }],
  },
}

export type Row = Record<string, any>

/** Convierte el valor crudo de una celda al tipo de la columna. Celda vacía = null. */
export function leerCelda(tabla: string, col: string, v: any): any {
  if (v === "" || v === null || v === undefined) return null
  if (v instanceof Date) v = v.toISOString()
  const t = SCHEMA[tabla]?.cols[col]
  if (t === "n") { const n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, "")); return Number.isFinite(n) ? n : null }
  if (t === "b") return v === true || /^(true|verdadero|sí|si|1)$/i.test(String(v).trim())
  let s = String(v)
  if (s.startsWith("'=")) s = s.slice(1)
  // Columnas fuera del esquema: solo se reconocen los booleanos
  if (!t && (s === "true" || s === "false")) return s === "true"
  return s
}

/** Convierte un valor a texto para guardarlo en la celda. */
export function escribirCelda(v: any): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "boolean") return v ? "true" : "false"
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : ""
  if (v instanceof Date) return v.toISOString()
  const s = typeof v === "object" ? JSON.stringify(v) : String(v)
  // Un texto que empieza con "=" se guardaría como fórmula: se neutraliza con un apóstrofo.
  return s.startsWith("=") ? "'" + s : s
}
