// Estado de cuenta de anticipos de un empleado: lo que se le entregó, lo que ha
// comprobado o reintegrado, y lo que sigue debiendo. Sin dependencias de pantalla
// para poder probarlo y reutilizarlo en el PDF.

export interface SolicitudEC {
  id: string; tipo: string; status: string; monto: number; saldo_pendiente: number; fecha: string
  concepto?: string | null; anticipo_ref?: string | null; notas?: string | null; origen?: string | null
}
export interface MovimientoEC {
  fecha: string; folio: string; anticipo: string
  tipo: "Anticipo" | "Saldo inicial" | "Comprobación" | "Reintegro"
  concepto: string; estado: string
  cargo: number; abono: number; saldo: number
}
export interface EstadoCuenta {
  movimientos: MovimientoEC[]
  entregado: number; comprobado: number; reintegrado: number; enRevision: number
  /** Saldo que resulta de los movimientos */
  saldo: number
  /** Saldo que el sistema tiene registrado en los anticipos; debería coincidir */
  saldoSistema: number
  reembolsos: { n: number; monto: number }
}

const PAGADO = ["liberado", "parcial", "comprobado"]
const EN_REVISION = ["solicitado", "autorizado", "validado", "devuelto"]
const ESTADO: Record<string, string> = {
  solicitado: "En revisión (gerente)", autorizado: "En revisión (administración)", validado: "Por pagar", devuelto: "Devuelta para corrección",
  liberado: "Aplicada", comprobado: "Aplicada", parcial: "Aplicada",
}
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * @param solicitudes todas las solicitudes del empleado
 * @param fechaPago fecha en que tesorería liberó cada solicitud (folio → ISO), si se conoce
 */
export function estadoDeCuenta(solicitudes: SolicitudEC[], fechaPago: Record<string, string> = {}): EstadoCuenta {
  const anticipos = solicitudes.filter(s => s.tipo === "anticipo" && PAGADO.includes(s.status))
  const ids = new Set(anticipos.map(a => a.id))
  const movs: Omit<MovimientoEC, "saldo">[] = []
  for (const a of anticipos) {
    const inicial = a.origen === "saldo_inicial"
    movs.push({
      fecha: fechaPago[a.id] && !inicial ? fechaPago[a.id] : a.fecha, folio: a.id, anticipo: a.id,
      tipo: inicial ? "Saldo inicial" : "Anticipo", concepto: a.concepto || "", estado: "Entregado", cargo: a.monto, abono: 0,
    })
  }
  for (const c of solicitudes) {
    if (c.tipo !== "comprobacion" || !c.anticipo_ref || !ids.has(c.anticipo_ref) || c.status === "rechazado" || c.status === "borrador") continue
    const cierre = !!(c.notas && c.notas.includes("CIERRE_DEPOSITO"))
    movs.push({
      fecha: c.fecha, folio: c.id, anticipo: c.anticipo_ref, tipo: cierre ? "Reintegro" : "Comprobación",
      concepto: c.concepto || "", estado: ESTADO[c.status] || c.status, cargo: 0, abono: c.monto,
    })
  }
  movs.sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : x.cargo ? -1 : 1))
  let saldo = 0
  const movimientos = movs.map(m => ({ ...m, saldo: (saldo = r2(saldo + m.cargo - m.abono)) }))
  const suma = (f: (m: MovimientoEC) => boolean) => r2(movimientos.filter(f).reduce((a, m) => a + m.abono, 0))
  const enRev = (m: MovimientoEC) => !m.estado.startsWith("Aplicada") && m.abono > 0
  const reemb = solicitudes.filter(s => s.tipo === "reembolso" && ["liberado", "comprobado"].includes(s.status))
  return {
    movimientos,
    entregado: r2(movimientos.reduce((a, m) => a + m.cargo, 0)),
    comprobado: suma(m => m.tipo === "Comprobación" && !enRev(m)),
    reintegrado: suma(m => m.tipo === "Reintegro" && !enRev(m)),
    enRevision: suma(enRev),
    saldo,
    saldoSistema: r2(anticipos.filter(a => a.status !== "comprobado").reduce((a, s) => a + (s.saldo_pendiente || 0), 0)),
    reembolsos: { n: reemb.length, monto: r2(reemb.reduce((a, s) => a + s.monto, 0)) },
  }
}

/** Saldo y estado que le corresponden a un anticipo según sus comprobaciones no rechazadas. */
export function saldoDeAnticipo(monto: number, comprobaciones: { monto: number; status: string }[]): { saldo: number; status: "liberado" | "parcial" | "comprobado" } {
  const aplicado = r2(comprobaciones.filter(c => c.status !== "rechazado" && c.status !== "borrador").reduce((a, c) => a + c.monto, 0))
  const saldo = Math.max(0, r2(monto - aplicado))
  return { saldo, status: saldo <= 0 ? "comprobado" : aplicado > 0 ? "parcial" : "liberado" }
}
