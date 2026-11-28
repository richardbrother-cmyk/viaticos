// Avisa por correo a los usuarios indicados. En la versión original esto era una
// notificación push; aquí el servidor manda un correo con el enlace a la pantalla.
import { enviarAvisos } from "@/lib/api"
import { createClient } from "@/lib/supabase/client"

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
