// Avisa por correo a los usuarios indicados. En la versión original esto era una
// notificación push; aquí el servidor manda un correo con el enlace a la pantalla.
import { enviarAvisos } from "@/lib/api"

export async function notifyUsers(userIds: string[], title: string, body: string, path = "/dashboard") {
  if (!userIds.length) return
  try {
    const r = await enviarAvisos(userIds, title, body, path)
    if (r.motivos?.length) console.warn("[Avisos]", r.motivos.join(" · "))
  } catch (err) {
    console.warn("[Avisos] No se pudo enviar el correo:", err)
  }
}
