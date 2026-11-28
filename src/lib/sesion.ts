import { llamar, fijarComo, actuandoComo } from "@/lib/gas"
import { catalogos } from "@/store/catalogos"

interface Persona { id: string; nombre: string; iniciales: string }

export interface Sesion {
  email: string
  /** A nombre de quién se trabaja. Es quien entró, salvo que esté capturando por un usuario administrado. */
  usuario: (Record<string, any> & { id: string; nombre: string; rol: string; iniciales: string; correo: string }) | null
  /** Por qué no hay usuario: sin_correo, sin_configurar o sin_alta */
  motivo?: string
  appUrl?: string
  /** Quien entró con su cuenta de Google */
  real?: Persona
  /** Usuarios sin correo cuyos viáticos captura quien entró */
  administrados?: Persona[]
}

let actual: Sesion | null = null
const oyentes = new Set<() => void>()

/** Pregunta al servidor quién está usando la app (la cuenta de Google de la organización). */
export async function iniciarSesion(): Promise<Sesion> {
  actual = await llamar<Sesion>("boot")
  // Si lo guardado ya no es válido (dejó de administrarlo), el servidor entra con la cuenta propia
  if (actual.usuario && actuandoComo() && actual.usuario.id !== actuandoComo()) fijarComo(null)
  oyentes.forEach(f => f())
  return actual
}

export const sesion = (): Sesion | null => actual
export const suscribirSesion = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }

/** true si quien entró está capturando a nombre de otra persona */
export const esDelegado = () => !!actual?.usuario && !!actual.real && actual.usuario.id !== actual.real.id

/** Cambia a nombre de quién se trabaja (null = mi propia cuenta) y recarga la sesión. */
export async function cambiarIdentidad(id: string | null): Promise<void> {
  fijarComo(id && id !== actual?.real?.id ? id : null)
  catalogos.dbLoaded = false // lo que se ve de otros usuarios depende de a nombre de quién se trabaja
  await iniciarSesion()
}
