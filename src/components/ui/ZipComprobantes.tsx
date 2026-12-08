"use client"
import { useState } from "react"
import { FolderArchive, Loader2 } from "lucide-react"
import { zipComprobantes } from "@/lib/api"

/** Descarga en un solo ZIP todos los archivos adjuntos de una solicitud. */
export function ZipComprobantes({ solicitudId, className = "btn sm", etiqueta = "Descargar todos (.zip)" }: { solicitudId: string; className?: string; etiqueta?: string }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enDrive, setEnDrive] = useState<string | null>(null)

  const descargar = async () => {
    if (ocupado) return
    setOcupado(true); setError(null); setEnDrive(null)
    try {
      const { url, nombre, datos } = await zipComprobantes(solicitudId)
      // El ZIP llega en la propia respuesta y se guarda desde el navegador, sin pasar por Drive
      const base64 = datos || (url.startsWith("data:") ? url.slice(url.indexOf(",") + 1) : "")
      if (base64) {
        const bin = atob(base64), bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const liga = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }))
        const a = document.createElement("a"); a.href = liga; a.download = nombre; document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(liga), 60_000)
        // Respaldo por si el navegador bloquea la descarga
        setEnDrive(url.startsWith("https://") ? url : null)
      } else {
        // Demasiado grande para la respuesta: se abre en Drive
        setEnDrive(url)
        window.open(url, "_blank", "noopener")
      }
    } catch (e) {
      setError((e as Error).message)
    }
    setOcupado(false)
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <button type="button" className={className} onClick={e => { e.stopPropagation(); descargar() }} disabled={ocupado}>
        {ocupado ? <Loader2 size={14} strokeWidth={2} className="spin"/> : <FolderArchive size={14} strokeWidth={2}/>} {ocupado ? "Preparando…" : etiqueta}
      </button>
      {enDrive && <a href={enDrive} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ fontSize: 12, color: "var(--text-3)" }}>¿No se descargó? Abrir en Drive</a>}
      {error && <span role="alert" style={{ fontSize: 12, color: "var(--danger)" }}>{error}</span>}
    </span>
  )
}
