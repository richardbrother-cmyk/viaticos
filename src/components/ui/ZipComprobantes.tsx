"use client"
import { useState } from "react"
import { FolderArchive, Loader2 } from "lucide-react"
import { zipComprobantes } from "@/lib/api"

/** Descarga en un solo ZIP todos los archivos adjuntos de una solicitud. */
export function ZipComprobantes({ solicitudId, className = "btn sm", etiqueta = "Descargar todos (.zip)" }: { solicitudId: string; className?: string; etiqueta?: string }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const descargar = async () => {
    if (ocupado) return
    setOcupado(true); setError(null)
    // La pestaña se abre antes de esperar al servidor para que el navegador no la bloquee
    const ventana = window.open("", "_blank")
    if (ventana) { ventana.opener = null; ventana.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Preparando el archivo ZIP…</p>' }
    try {
      const { url, nombre } = await zipComprobantes(solicitudId)
      if (url.startsWith("data:")) {
        // Modo demostración: el ZIP llega en la propia respuesta
        ventana?.close()
        const a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove()
      } else if (ventana) ventana.location.href = url
      else window.open(url, "_blank", "noopener")
    } catch (e) {
      ventana?.close()
      setError((e as Error).message)
    }
    setOcupado(false)
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <button type="button" className={className} onClick={e => { e.stopPropagation(); descargar() }} disabled={ocupado}>
        {ocupado ? <Loader2 size={14} strokeWidth={2} className="spin"/> : <FolderArchive size={14} strokeWidth={2}/>} {ocupado ? "Preparando…" : etiqueta}
      </button>
      {error && <span role="alert" style={{ fontSize: 12, color: "var(--danger)" }}>{error}</span>}
    </span>
  )
}
