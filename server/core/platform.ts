import type { Row } from "./schema"

/**
 * Almacén de tablas. La implementación real usa Google Sheets (server/gas/sheets.ts);
 * la de demostración guarda todo en memoria (server/mock/memory.ts).
 * Las filas se identifican por su posición en el arreglo que devuelve rows().
 */
export interface Store {
  rows(tabla: string): Row[]
  insert(tabla: string, filas: Row[]): void
  update(tabla: string, cambios: { idx: number; fila: Row }[]): void
  remove(tabla: string, idxs: number[]): void
}

export interface HttpReq { url: string; method: "post" | "get"; headers?: Record<string, string>; contentType?: string; body?: string }
export interface HttpRes { status: number; text: string }

/** Todo lo que el servidor necesita del entorno donde corre. */
export interface Platform {
  store: Store
  /** Correo de la cuenta de Google que está usando la app. Vacío si no se pudo identificar. */
  email(): string
  uuid(): string
  now(): Date
  /** URL pública de la app web, para los enlaces de los correos. */
  appUrl(): string
  sendMail(m: { to: string; subject: string; html: string; text: string }): void
  mailQuota(): number
  fetchAll(reqs: HttpReq[]): HttpRes[]
  /** Guarda un archivo y devuelve su referencia (la que se guarda en archivo_url). */
  saveFile(f: { ruta: string; nombre: string; mime: string; base64: string }): string
  /** URL para abrir un archivo guardado, dando acceso al correo indicado si hace falta. */
  fileUrl(ref: string, email: string): string | null
  removeFile(ref: string): void
  /** Texto de un archivo guardado (los XML de las facturas). `null` si no se puede leer. */
  readFile(ref: string): string | null
  /**
   * Junta varios archivos guardados en un solo ZIP y devuelve su referencia y la dirección
   * para descargarlo. Sustituye al ZIP anterior con el mismo nombre.
   */
  zipFiles(archivos: { ref: string; nombre: string }[], nombreZip: string, email: string): { ref: string; url: string; /** el ZIP en base64, cuando cabe en la respuesta */ datos?: string }
  log(...a: any[]): void
}
