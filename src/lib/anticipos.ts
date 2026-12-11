import { CUADRE_CENTAVOS } from "../../server/core/negocio"
import { createClient } from "@/lib/supabase/client"
import { saldoDeAnticipo } from "@/lib/estadoCuenta"
import { fmtMXN } from "@/lib/format"
import { registrarPaso } from "@/lib/notify"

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

/**
 * Al validar una comprobación que rebasó el anticipo, genera el reembolso de la diferencia
 * a favor del colaborador: nace validado y aparece de inmediato en Liberar pagos.
 * No hace nada si la comprobación no tiene excedente o si el reembolso ya existe.
 */
export async function generarReembolsoExcedente(comprobacionId: string): Promise<string | null> {
  const sb = createClient()
  const { data: comp } = await sb.from("solicitudes")
    .select("id,tipo,usuario_id,anticipo_ref,excedente_a_favor,centro_id,division").eq("id", comprobacionId).maybeSingle()
  const aFavor = parseFloat(comp?.excedente_a_favor) || 0
  // Una diferencia de centavos no genera reembolso: se cuadra en la póliza
  if (!comp || comp.tipo !== "comprobacion" || aFavor <= CUADRE_CENTAVOS) return null
  const { data: ya } = await sb.from("solicitudes").select("id").eq("excedente_de", comprobacionId).limit(1)
  if (ya && ya.length) return ya[0].id
  const id = "REE-" + new Date().getFullYear() + "-" + String(Date.now()).slice(-4) + "X"
  const { error } = await sb.from("solicitudes").insert({
    id, tipo: "reembolso", concepto: `Excedente de la comprobación ${comprobacionId}${comp.anticipo_ref ? ` (anticipo ${comp.anticipo_ref})` : ""}`,
    usuario_id: comp.usuario_id, monto: aFavor, status: "validado", origen: "excedente", excedente_de: comprobacionId,
    centro_id: comp.centro_id ?? null, division: comp.division ?? null, saldo_pendiente: 0, comprobantes: 0,
    fecha: new Date().toISOString(),
  })
  if (error) { console.warn("[Excedente] No se pudo generar el reembolso:", error.message); return null }
  await registrarPaso(id, "validado", `Reembolso generado por el excedente de ${comprobacionId} · ${fmtMXN(aFavor)}`, [
    { ids: [comp.usuario_id], titulo: "Reembolso a tu favor", ruta: `/solicitudes/${id}`, tipo: "liberacion",
      cuerpo: `Tu comprobación ${comprobacionId} rebasó el anticipo. Se generó un reembolso de ${fmtMXN(aFavor)} que Tesorería te depositará.` },
  ])
  return id
}

/** Saldo de un anticipo sin contar una comprobación (la que se está corrigiendo). */
export async function saldoSinContar(anticipoId: string, comprobacionId: string): Promise<{ monto: number; saldo: number } | null> {
  const sb = createClient()
  const [{ data: ant }, { data: comps }] = await Promise.all([
    sb.from("solicitudes").select("monto").eq("id", anticipoId).maybeSingle(),
    sb.from("solicitudes").select("id,monto,status").eq("anticipo_ref", anticipoId).eq("tipo", "comprobacion"),
  ])
  if (!ant) return null
  const monto = parseFloat(ant.monto) || 0
  const r = saldoDeAnticipo(monto, (comps || []).filter((c: any) => c.id !== comprobacionId).map((c: any) => ({ monto: parseFloat(c.monto) || 0, status: c.status })))
  return { monto, saldo: r.saldo }
}
