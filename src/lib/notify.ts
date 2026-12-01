// Avisa por correo a los usuarios indicados. En la versión original esto era una
// notificación push; aquí el servidor manda un correo con el enlace a la pantalla.
import { enviarAvisos } from "@/lib/api"
import { createClient } from "@/lib/supabase/client"
import { sesion } from "@/lib/sesion"
import { adminsPara } from "../../server/core/negocio"

export async function notifyUsers(userIds: string[], title: string, body: string, path = "/dashboard") {
  if (!userIds.length) return
  try {
    const r = await enviarAvisos(userIds, title, body, path)
    if (r.motivos?.length) console.warn("[Avisos]", r.motivos.join(" · "))
  } catch (err) {
    console.warn("[Avisos] No se pudo enviar el correo:", err)
  }
}

/**
 * Avisa de algo que la persona tiene por atender: lo deja en su sección Notificaciones
 * y además le manda el correo. Así quien desactivó el correo igual se entera en la app.
 */
export async function avisarPendiente(userIds: string[], title: string, body: string, path: string, solicitudId: string, tipo = "aprobacion") {
  const ids = Array.from(new Set(userIds.filter(Boolean)))
  if (!ids.length) return
  const registrar = async () => {
    const { error } = await createClient().from("notificaciones").insert(ids.map(usuario_id => ({
      usuario_id, titulo: title, cuerpo: body, tipo, leida: false, solicitud_id: solicitudId, ref_id: solicitudId,
    })))
    if (error) console.warn("[Avisos] No se pudo registrar la notificación:", error.message)
  }
  // Se lanzan juntas para que viajen al servidor en una sola ida y vuelta
  await Promise.all([registrar(), notifyUsers(ids, title, body, path)])
}

/**
 * A quién le toca autorizar lo que envía una persona: su gerente directo. Si no tiene
 * gerente asignado (o está desactivado), se avisa a los administradores, que ven todas
 * las solicitudes pendientes en "Por aprobar"; así ninguna se queda sin que nadie se entere.
 */
export async function quienAutoriza(gerenteId: string | null | undefined, solicitanteId: string): Promise<string[]> {
  const sb = createClient()
  // Si quien captura es además el gerente de la persona, no puede autorizarle: pasa a administración
  const quienCaptura = sesion()?.real?.id
  if (gerenteId === quienCaptura && quienCaptura !== solicitanteId) gerenteId = null
  if (gerenteId) {
    const { data: g } = await sb.from("usuarios").select("id, activo").eq("id", gerenteId).maybeSingle()
    if (g && g.activo !== false) return [g.id]
  }
  const { data: admins } = await sb.from("usuarios").select("id, divisiones_admin").eq("rol", "admin").eq("activo", true)
  // Solo los administradores que tienen asignada la división del solicitante
  const candidatos = (admins || []).filter((a: any) => a.id !== solicitanteId && a.id !== quienCaptura)
  return adminsPara(candidatos, sesion()?.usuario?.division).map((a: any) => a.id)
}

export interface AvisoPaso { ids: string[]; titulo: string; cuerpo: string; ruta: string; tipo?: string }

/**
 * Deja constancia de un paso del flujo (autorizar, validar, rechazar, liberar): la línea de
 * bitácora y los avisos a cada destinatario, en la app y por correo. Todo sale en una sola
 * ida al servidor, así el registro queda completo aunque la persona cierre la pantalla o
 * bloquee el teléfono justo después de pulsar el botón.
 */
export async function registrarPaso(solicitudId: string, accion: string, detalle: string, avisos: AvisoPaso[]): Promise<void> {
  const bitacora = async () => {
    const { error } = await createClient().from("bitacora").insert({ solicitud_id: solicitudId, accion, detalle, ts: new Date().toISOString() })
    if (error) console.warn("[Bitácora]", error.message)
  }
  await Promise.all([
    bitacora(),
    ...avisos.map(a => avisarPendiente(a.ids, a.titulo, a.cuerpo, a.ruta, solicitudId, a.tipo || "aprobacion")),
  ])
}
