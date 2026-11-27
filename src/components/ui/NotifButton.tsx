"use client"
import { useState } from "react"
import { Mail, MailX, Send } from "lucide-react"
import { useUsuario } from "@/lib/UsuarioContext"
import { Toast } from "@/components/ui/Toast"
import { enviarAvisos, guardarPreferenciaCorreo } from "@/lib/api"

/**
 * Avisos por correo de este usuario: los activa o desactiva y permite enviarse uno
 * de prueba. Sustituye al botón de notificaciones push de la versión original.
 */
export function NotifButton({ inicial = true, correo }: { inicial?: boolean; correo?: string }) {
  const [activo, setActivo] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const usuario = useUsuario()

  const mostrar = (m: string) => { setAviso(m); setTimeout(() => setAviso(null), 8000) }

  const cambiar = async () => {
    if (ocupado) return
    setOcupado(true)
    try {
      const r = await guardarPreferenciaCorreo(!activo)
      setActivo(r.activo)
      mostrar(r.activo ? "✓ Recibirás los avisos por correo" : "Avisos por correo desactivados")
    } catch (e) { mostrar(`⚠ ${(e as Error).message}`) }
    setOcupado(false)
  }

  const enviarPrueba = async () => {
    if (!usuario.id || ocupado) return
    setOcupado(true)
    try {
      const r = await enviarAvisos([usuario.id], "Aviso de prueba", "Si lees esto, los avisos por correo funcionan para tu cuenta.", "/perfil")
      mostrar(r.enviados ? "✓ Enviado. Revisa tu bandeja de entrada en unos segundos." : `⚠ No se envió: ${(r.motivos || []).join(" · ") || "tus avisos están desactivados"}`)
    } catch (e) { mostrar(`⚠ ${(e as Error).message}`) }
    setOcupado(false)
  }

  const Icon = activo ? Mail : MailX
  return (
    <div className="spread" style={{ gap: 12, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        <span style={{ width: 36, height: 36, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0,
          background: activo ? "var(--success-soft)" : "var(--surface-2)", color: activo ? "var(--success)" : "var(--text-3)" }}>
          <Icon size={17} strokeWidth={1.75}/>
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{activo ? "Activados" : "Desactivados"}</div>
          <div style={{ fontSize: 13, color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis" }}>
            {activo ? `Llegan a ${correo || "tu correo"} al autorizar, liberar o devolver una solicitud.` : "Solo verás los avisos dentro de la app, en Notificaciones."}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {activo && <button onClick={enviarPrueba} className="btn primary sm" disabled={ocupado}><Send size={14} strokeWidth={2}/> Enviar prueba</button>}
        <button onClick={cambiar} className="btn sm" disabled={ocupado}>{activo ? "Desactivar" : "Activar"}</button>
      </div>
      {aviso && <Toast message={aviso}/>}
    </div>
  )
}
