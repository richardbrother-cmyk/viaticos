import { createClient } from "@/lib/supabase/client"
import { saldoDeAnticipo } from "@/lib/estadoCuenta"

/**
 * Vuelve a calcular el saldo de un anticipo a partir de sus comprobaciones vigentes.
 * Hace falta al rechazar una comprobación: al enviarla, su importe ya se había
 * descontado del anticipo, y si no se devuelve el empleado quedaría debiendo de menos.
 */
export async function recalcularAnticipo(anticipoId: string): Promise<void> {
  const sb = createClient()
  const [{ data: ant }, { data: comps }] = await Promise.all([
    sb.from("solicitudes").select("id,monto,status").eq("id", anticipoId).maybeSingle(),
    sb.from("solicitudes").select("monto,status").eq("anticipo_ref", anticipoId).eq("tipo", "comprobacion"),
  ])
  if (!ant || !["liberado", "parcial", "comprobado"].includes(ant.status)) return
  const r = saldoDeAnticipo(parseFloat(ant.monto) || 0, (comps || []).map((c: any) => ({ monto: parseFloat(c.monto) || 0, status: c.status })))
  const { error } = await sb.from("solicitudes").update({ saldo_pendiente: r.saldo, status: r.status }).eq("id", anticipoId)
  if (error) console.warn("[Anticipo] No se pudo recalcular el saldo:", error.message)
}
