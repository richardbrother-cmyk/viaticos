// ─── Core domain types ────────────────────────────────────────────────────────

export type Rol = "usuario" | "gerente" | "tesoreria" | "contador" | "admin"

export type SolicitudStatus = "solicitado" | "autorizado" | "validado" | "liberado" | "comprobado" | "rechazado" | "parcial" | "devuelto" | "borrador"

export type SolicitudTipo = "anticipo" | "reembolso" | "comprobacion"

export interface Usuario {
  id: string
  numeroEmpleado?: string | null
  nombre: string
  correo: string
  rol: Rol
  iniciales: string
  centro: string | null
  gerente: string | null
  division: "4105" | "4106" | string
  clabe: string | null
  banco: string | null
  suplanteId: string | null
  suplantaDesde: string | null
  suplantaHasta: string | null
}

export interface Centro {
  id: string
  nombre: string
  depto: string
  division: string
  /** Centro de costo SAP del área, tal como es en la división 4105 */
  ceco?: string | null
}

export interface CuentaContable {
  cuenta: string
  nombre: string
  grupo: string
  activo: boolean
}

export interface CfdItem {
  fechaEmision?: string  // ISO date from CFDI
  id?: string
  uuid: string
  emisor: string
  concepto: string
  subtotal: number
  iva: number
  /** Impuestos trasladados distintos del IVA (IEPS, hospedaje y otros locales). Sin dato en facturas cargadas antes de guardarlo. */
  otrosImpuestos?: number | null
  total: number
  cuenta: string
  confianza: number
  archivoUrl: string | null
  archivoPdfUrl?: string | null
  /** Nombre original del archivo subido; sirve para reconocer el PDF de una factura. */
  nombreArchivo?: string
  archivoXmlUrl?: string | null
  rfcEmisor?: string | null
  rfcReceptor?: string | null
  satEstado?: string | null
  /** Personas que comieron con esta factura (solo en consumo de alimentos) */
  comensales?: number | null
  /** Huella (SHA-256) del PDF o la foto del renglón: delata el mismo archivo subido dos veces */
  huella?: string | null
  /** Es copia exacta de otro archivo de la lista: no cuenta */
  copia?: boolean
  /** El PDF de esta factura es el mismo archivo que el de otra (emisor de la otra) */
  pdfRepetidoDe?: string | null
  duplicado?: boolean
  motivoDup?: string
  ocrLeido?: boolean
  ocrPendiente?: boolean
}

export interface Solicitud {
  id: string
  tipo: SolicitudTipo
  concepto: string
  usuario: string
  monto: number
  fecha: Date
  status: SolicitudStatus
  saldoPendiente: number
  division?: string
  anticipoRef?: string | null
  motivoRechazo?: string | null
  notas?: string | null
  esCierre?: boolean
  /** Anticipo entregado antes de usar el sistema: su dispersión ya está contabilizada fuera */
  saldoInicial?: boolean
  /** Reembolso generado por el excedente de esta comprobación (folio de la comprobación). */
  excedenteDe?: string | null
  excedenteAFavor?: number
  excedenteNoReconocido?: number
  comprobantes?: number
  centroId?: string | null
  cfdi?: CfdItem[]
  items?: Array<{ cuenta: string; desc: string; monto: number }>
}

export interface BitacoraEntry {
  id: string
  solicitudId: string
  accion: string
  usuarioId: string
  detalle?: string
  ts: string
}

export interface PolizaLinea {
  poliza: string
  folio: string
  fecha: string
  centro: string
  area: string
  /** Centro de costo SAP ya con la división del empleado; vacío en el renglón del deudor */
  ceco: string
  division: string
  cuenta: string
  nombreCuenta: string
  tipo: "C" | "A"  // Cargo / Abono
  debe: number
  haber: number
  concepto: string
  proveedor: string
  /** Clave del empleado como proveedor en SAP: Z + número de empleado a 5 dígitos (Z03062) */
  claveProveedor: string
  /** Folios fiscales de las facturas que suman en este renglón, separados por comas */
  uuids?: string
  usuario: string
  ref: string
  _archivos?: Array<{ nombre: string; url: string | null; uuid: string | null; emisor?: string | null; total?: number }>
}


