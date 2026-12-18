import { llamar } from "@/lib/gas"

/** Avisos por correo a uno o varios usuarios (sustituye a las notificaciones push). */
export const enviarAvisos = (userIds: string[], title: string, body: string, path: string) =>
  llamar<{ ok: boolean; enviados: number; omitidos?: number; motivos?: string[] }>("avisar", { userIds, title, body, path })

export const validarCfdisSat = (cfdis: unknown[]) =>
  llamar<{ resultados: any[]; total: number }>("validarSat", { cfdis })

export const adminUsuarios = (accion: string, body: unknown) => llamar<any>("adminUsuarios", { accion, body })

export const guardarPreferenciaCorreo = (activo: boolean) => llamar<{ ok: boolean; activo: boolean }>("preferenciaCorreo", { activo })

export interface ResultadoImportacion {
  ok: boolean; aplicado: boolean; total: number; nuevos: number; actualizados: number
  errores: { fila: number; mensaje: string }[]
}
/** Carga masiva de usuarios. Sin `aplicar` solo revisa el archivo y dice qué pasaría. */
export const importarUsuarios = (filas: Record<string, string>[], aplicar: boolean) =>
  llamar<ResultadoImportacion>("importarUsuarios", { filas, aplicar }, true)

/** Carga de saldos iniciales de anticipos. Sin `aplicar` solo revisa el archivo. */
export const importarSaldos = (filas: Record<string, string>[], aplicar: boolean) =>
  llamar<ResultadoImportacion>("importarSaldos", { filas, aplicar }, true)

/** Junta en un ZIP todos los archivos de una solicitud y devuelve la dirección para descargarlo. */
export const zipComprobantes = (solicitudId: string) =>
  llamar<{ url: string; nombre: string; archivos: number; datos?: string }>("zipComprobantes", { solicitudId }, true)

/** Marca (o desmarca) la póliza de una solicitud como capturada en SAP, con su número de documento. */
export const marcarPoliza = (solicitudId: string, capturada: boolean, documento = "") =>
  llamar<{ poliza_sap: string | null; poliza_capturada_por: string | null; poliza_capturada_at: string | null; por: string | null }>("marcarPoliza", { solicitudId, capturada, documento })

/** Cambia el número de una cuenta contable en el catálogo y en todo lo que la usa; si el número ya existe, las une. */
export const cambiarCuenta = (de: string, a: string, nombre: string, grupo: string) =>
  llamar<{ de: string; a: string; nombre: string; unida: boolean; comprobantes: number; partidas: number; limites: number }>("cambiarCuenta", { de, a, nombre, grupo }, true)

/** Vuelve a leer del XML el IVA y los otros impuestos de las facturas de esas solicitudes (máx. 40 por llamada). */
export const releerImpuestos = (solicitudIds: string[]) =>
  llamar<{ leidas: number; corregidas: number; sinXml: number }>("releerImpuestos", { solicitudIds })
