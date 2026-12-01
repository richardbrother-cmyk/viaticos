// Reglas de negocio que comparten el servidor (que las hace cumplir) y las pantallas
// (que las explican antes de que la persona llene el formulario).

export interface SolicitudMin {
  id: string; tipo: string; status: string
  saldo_pendiente?: number | string | null; anticipo_ref?: string | null
}

/** Una comprobación (o cierre) cuenta como "en proceso" mientras recorre el flujo de autorización. */
const EN_PROCESO = ["solicitado", "autorizado", "validado"]

/**
 * Anticipos de una persona que le impiden pedir otro: ya se le pagaron, todavía
 * tienen saldo por comprobar y no hay ninguna comprobación suya en proceso.
 * Recibe todas las solicitudes de esa persona.
 */
export function anticiposSinComprobar<T extends SolicitudMin>(solicitudes: T[]): T[] {
  const conComprobacionEnProceso = new Set(
    solicitudes.filter(s => s.tipo === "comprobacion" && s.anticipo_ref && EN_PROCESO.includes(s.status)).map(s => s.anticipo_ref as string))
  return solicitudes.filter(s =>
    s.tipo === "anticipo" && ["liberado", "parcial"].includes(s.status)
    && (parseFloat(String(s.saldo_pendiente ?? 0)) || 0) > 0
    && !conComprobacionEnProceso.has(s.id))
}

export function mensajeAnticipoBloqueado(pendientes: SolicitudMin[]): string {
  const folios = pendientes.map(s => s.id).join(", ")
  return pendientes.length === 1
    ? `No puedes solicitar otro anticipo: el anticipo ${folios} sigue sin comprobar. Sube su comprobación y podrás pedir uno nuevo en cuanto esté en proceso.`
    : `No puedes solicitar otro anticipo: los anticipos ${folios} siguen sin comprobar. Sube sus comprobaciones y podrás pedir uno nuevo en cuanto estén en proceso.`
}

// ── Alcance de un administrador por división ─────────────────────────────────
// En usuarios.divisiones_admin se guardan, separados por coma, los códigos de las
// divisiones que ese administrador autoriza y valida. Vacío = todas.

export function divisionesDe(u: { divisiones_admin?: unknown } | null | undefined): string[] {
  return String(u?.divisiones_admin ?? "").split(/[,;|\s]+/).map(x => x.trim()).filter(Boolean)
}
/** ¿Este administrador atiende las solicitudes de la división indicada? */
export function adminCubre(admin: { divisiones_admin?: unknown } | null | undefined, division: unknown): boolean {
  const alcance = divisionesDe(admin)
  return alcance.length === 0 || alcance.includes(String(division ?? "").trim())
}
/**
 * De una lista de administradores, los que deben atender una solicitud de esa división.
 * Si ninguno la tiene asignada se devuelven todos, para que la solicitud no se quede sin avisar a nadie.
 */
export function adminsPara<T extends { divisiones_admin?: unknown }>(admins: T[], division: unknown): T[] {
  const cubren = admins.filter(a => adminCubre(a, division))
  return cubren.length ? cubren : admins
}
