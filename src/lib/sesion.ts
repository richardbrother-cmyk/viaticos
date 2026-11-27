import { llamar } from "@/lib/gas"

export interface Sesion {
  email: string
  usuario: (Record<string, any> & { id: string; nombre: string; rol: string; iniciales: string; correo: string }) | null
  /** Por qué no hay usuario: sin_correo, sin_configurar o sin_alta */
  motivo?: string
  appUrl?: string
}

let actual: Sesion | null = null

/** Pregunta al servidor quién está usando la app (la cuenta de Google de la organización). */
export async function iniciarSesion(): Promise<Sesion> {
  actual = await llamar<Sesion>("boot")
  return actual
}

export const sesion = (): Sesion | null => actual
