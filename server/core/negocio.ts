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

// ── Comprobación que rebasa el anticipo ──────────────────────────────────────
// Si las facturas suman más que el saldo del anticipo, la empresa reembolsa la diferencia
// hasta una tolerancia (un porcentaje del anticipo). Lo que pase de ahí no se reconoce:
// lo absorbe el colaborador.

export const TOLERANCIA_PCT_DEFECTO = 10
const r2 = (n: number) => Math.round(n * 100) / 100

export function leerToleranciaPct(valor: unknown): number {
  const n = parseFloat(String(valor ?? ""))
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : TOLERANCIA_PCT_DEFECTO
}

export interface Excedente {
  /** Lo que se aplica al saldo del anticipo. */ aplicado: number
  /** Lo que rebasa el saldo. */ excedente: number
  /** Tope reembolsable: el porcentaje de tolerancia sobre el monto del anticipo. */ tope: number
  /** Parte del excedente que se reembolsa al colaborador. */ aFavor: number
  /** Parte del excedente que no se reconoce. */ noReconocido: number
  /** Gasto que la empresa reconoce: aplicado + aFavor. */ reconocido: number
  /** Centavos que se cuadraron contra el saldo (facturas − saldo); 0 si no hubo ajuste. */ ajuste: number
}

/** Diferencia máxima, en pesos, que se cuadra a cero entre las facturas y el saldo del anticipo. */
export const CUADRE_CENTAVOS = 0.10

export function calcularExcedente(totalFacturas: number, saldoAnticipo: number, montoAnticipo: number, pct: number): Excedente {
  const total = Math.max(0, r2(totalFacturas)), saldo = Math.max(0, r2(saldoAnticipo))
  // Una diferencia de centavos (hasta 10) contra el saldo se cuadra a cero: el anticipo queda
  // comprobado completo, sin reembolso ni saldo de centavos por un redondeo de las facturas
  if (saldo > 0 && total !== saldo && Math.abs(r2(total - saldo)) <= CUADRE_CENTAVOS)
    return { aplicado: saldo, excedente: 0, tope: r2(Math.max(0, montoAnticipo) * pct / 100), aFavor: 0, noReconocido: 0, reconocido: saldo, ajuste: r2(total - saldo) }
  const aplicado = Math.min(total, saldo), excedente = r2(total - aplicado)
  const tope = r2(Math.max(0, montoAnticipo) * pct / 100)
  const aFavor = Math.min(excedente, tope), noReconocido = r2(excedente - aFavor)
  return { aplicado, excedente, tope, aFavor, noReconocido, reconocido: r2(aplicado + aFavor), ajuste: 0 }
}

// ── Ajustes del sistema ──────────────────────────────────────────────────────
// Los que la app conoce: con qué valor arrancan y entre qué límites se pueden mover.
// Administración los cambia en Ajustes del sistema; si la fila no existe se usa `defecto`.

export interface DefAjuste { defecto: string; etiqueta: string; unidad: string; min: number; max: number; descripcion: string }

export const AJUSTES: Record<"tolerancia_comprobacion_pct" | "alerta_anticipo_dias_1" | "alerta_anticipo_dias_2" | "alerta_autorizacion_dias" | "dias_max_factura", DefAjuste> = {
  tolerancia_comprobacion_pct: {
    defecto: String(TOLERANCIA_PCT_DEFECTO), etiqueta: "Tolerancia al comprobar de más", unidad: "%", min: 0, max: 100,
    descripcion: "Porcentaje del anticipo que se reembolsa cuando la comprobación lo rebasa. Lo que pase de ahí corre por cuenta del colaborador. Con 0 no se reembolsa ningún excedente",
  },
  alerta_anticipo_dias_1: {
    defecto: "7", etiqueta: "Primer aviso de anticipo sin comprobar", unidad: "días", min: 0, max: 365,
    descripcion: "Días después de liberado el anticipo en que se manda el primer correo de recordatorio. Con 0 no se manda",
  },
  alerta_anticipo_dias_2: {
    defecto: "20", etiqueta: "Segundo aviso de anticipo sin comprobar", unidad: "días", min: 0, max: 365,
    descripcion: "Días después de liberado el anticipo en que se manda el segundo correo de recordatorio. Con 0 no se manda",
  },
  alerta_autorizacion_dias: {
    defecto: "5", etiqueta: "Aviso de solicitudes detenidas", unidad: "días", min: 0, max: 365,
    descripcion: "Días que una solicitud puede esperar a que la autoricen, validen o paguen antes de mandarle un recordatorio a quien le toca. Se repite cada tantos días mientras siga detenida. Con 0 no se manda",
  },
  dias_max_factura: {
    defecto: "30", etiqueta: "Antigüedad máxima de una factura", unidad: "días", min: 1, max: 365,
    descripcion: "Antigüedad máxima (en días) de una factura para aceptarla en una comprobación",
  },
}

/** Mensaje de error si el valor no sirve para ese ajuste; null si es válido o el ajuste no es de los conocidos. */
export function errorDeAjuste(clave: string, valor: unknown): string | null {
  const def = (AJUSTES as Record<string, DefAjuste>)[clave]
  if (!def) return null
  const txt = String(valor ?? "").trim(), n = Number(txt)
  if (!txt || !Number.isFinite(n) || n < def.min || n > def.max || (def.unidad === "días" && !Number.isInteger(n)))
    return `${def.etiqueta}: escribe un número${def.unidad === "días" ? " entero" : ""} entre ${def.min} y ${def.max}`
  return null
}

/** Días para un aviso de anticipo sin comprobar. 0 = desactivado. */
export function leerDiasAlerta(valor: unknown, defecto: string): number {
  const n = parseInt(String(valor ?? ""), 10)
  return Number.isFinite(n) && n >= 0 && n <= 365 ? n : parseInt(defecto, 10)
}

/**
 * Personas que están debajo de alguien en el organigrama, a cualquier nivel: sus reportes directos,
 * los de ellos, y así hacia abajo. Tolera ciclos en los datos (A reporta a B y B a A).
 */
export function subordinados(usuarios: { id: string; gerente_id?: string | null }[], jefeId: string): Set<string> {
  const porJefe = new Map<string, string[]>()
  usuarios.forEach(u => { if (u.gerente_id) porJefe.set(String(u.gerente_id), [...(porJefe.get(String(u.gerente_id)) || []), String(u.id)]) })
  const vistos = new Set<string>(), cola = [String(jefeId)]
  while (cola.length) {
    for (const id of porJefe.get(cola.pop() as string) || []) {
      if (id === String(jefeId) || vistos.has(id)) continue
      vistos.add(id); cola.push(id)
    }
  }
  return vistos
}
