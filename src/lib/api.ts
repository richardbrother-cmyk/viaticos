import { llamar } from "@/lib/gas"

/** Avisos por correo a uno o varios usuarios (sustituye a las notificaciones push). */
export const enviarAvisos = (userIds: string[], title: string, body: string, path: string) =>
  llamar<{ ok: boolean; enviados: number; omitidos?: number; motivos?: string[] }>("avisar", { userIds, title, body, path })

export const validarCfdisSat = (cfdis: unknown[]) =>
  llamar<{ resultados: any[]; total: number }>("validarSat", { cfdis })

export const adminUsuarios = (accion: string, body: unknown) => llamar<any>("adminUsuarios", { accion, body })

export const guardarPreferenciaCorreo = (activo: boolean) => llamar<{ ok: boolean; activo: boolean }>("preferenciaCorreo", { activo })
