"use client"
import { useEffect, useState, useCallback } from "react"
import { createPortal } from "react-dom"
import { X, ChevronLeft, ChevronRight, ExternalLink, FileWarning, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { urlsFirmadas } from "@/lib/archivos"

export interface ArchivoVisor {
  /** Referencia guardada en comprobantes_cfdi.archivo_url */
  ref: string
  titulo: string
  detalle?: string
}

type Contenido =
  | { tipo: "marco"; src: string }      // vista previa de Drive, o un PDF
  | { tipo: "imagen"; src: string }
  | { tipo: "texto"; texto: string }
  | { tipo: "error"; mensaje: string }

/** Decide cómo mostrar el archivo a partir de su enlace. */
async function preparar(url: string | undefined): Promise<Contenido> {
  if (!url) return { tipo: "error", mensaje: "No se pudo obtener el archivo. Puede que ya no exista o que no tengas permiso para verlo." }
  // Archivo en Drive: se usa su propia vista previa, que muestra PDF, imágenes y XML
  const drive = url.match(/^https:\/\/drive\.google\.com\/file\/d\/([^/]+)/)
  if (drive) return { tipo: "marco", src: `https://drive.google.com/file/d/${drive[1]}/preview` }
  if (!url.startsWith("blob:")) return { tipo: "marco", src: url }
  // Modo demostración: el archivo viene completo en el navegador
  const blob = await (await fetch(url)).blob()
  if (blob.type.startsWith("image/")) return { tipo: "imagen", src: url }
  if (blob.type === "application/pdf") return { tipo: "marco", src: url }
  return { tipo: "texto", texto: (await blob.text()).slice(0, 200_000) }
}

/**
 * Panel lateral con la vista previa de los archivos de una solicitud. Se abre a la derecha
 * sin tapar toda la pantalla y permite pasar de un archivo a otro sin cerrarlo.
 */
export function VisorArchivos({ archivos, inicial, onClose }: { archivos: ArchivoVisor[]; inicial: number; onClose: () => void }) {
  const [i, setI] = useState(Math.min(Math.max(inicial, 0), archivos.length - 1))
  const [urls, setUrls] = useState<Map<string, string> | null>(null)
  const [contenido, setContenido] = useState<Contenido | null>(null)
  const actual = archivos[i]

  useEffect(() => { setI(Math.min(Math.max(inicial, 0), archivos.length - 1)) }, [inicial, archivos.length])

  // Los enlaces de todos los archivos se piden una sola vez
  const refs = archivos.map(a => a.ref).join("|")
  useEffect(() => {
    let vigente = true
    setUrls(null)
    urlsFirmadas(createClient(), refs.split("|")).then(m => { if (vigente) setUrls(m) })
    return () => { vigente = false }
  }, [refs])

  useEffect(() => {
    if (!urls || !actual) return
    let vigente = true
    setContenido(null)
    preparar(urls.get(actual.ref)).then(c => { if (vigente) setContenido(c) }, () => { if (vigente) setContenido({ tipo: "error", mensaje: "No se pudo cargar la vista previa." }) })
    return () => { vigente = false }
  }, [urls, actual])

  const mover = useCallback((d: number) => setI(n => (n + d + archivos.length) % archivos.length), [archivos.length])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      else if (e.key === "ArrowLeft" && archivos.length > 1) mover(-1)
      else if (e.key === "ArrowRight" && archivos.length > 1) mover(1)
    }
    document.addEventListener("keydown", tecla)
    return () => document.removeEventListener("keydown", tecla)
  }, [onClose, mover, archivos.length])

  useEffect(() => {
    document.body.classList.add("con-visor")
    return () => document.body.classList.remove("con-visor")
  }, [])

  if (!actual || typeof document === "undefined") return null
  const url = urls?.get(actual.ref)

  return createPortal(
    <aside className="visor" role="dialog" aria-label="Vista previa de comprobantes">
      <header className="visor-cab">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="visor-titulo">{actual.titulo}</div>
          <div className="visor-detalle">
            {archivos.length > 1 && <span>Archivo {i + 1} de {archivos.length}</span>}
            {archivos.length > 1 && actual.detalle && " · "}{actual.detalle}
          </div>
        </div>
        {archivos.length > 1 && (
          <>
            <button className="icon-btn" onClick={() => mover(-1)} title="Anterior (←)" aria-label="Archivo anterior"><ChevronLeft size={17} strokeWidth={2}/></button>
            <button className="icon-btn" onClick={() => mover(1)} title="Siguiente (→)" aria-label="Archivo siguiente"><ChevronRight size={17} strokeWidth={2}/></button>
          </>
        )}
        {url && (
          <a className="icon-btn" href={url} target="_blank" rel="noopener" title="Abrir en una pestaña nueva" aria-label="Abrir en una pestaña nueva">
            <ExternalLink size={15} strokeWidth={2}/>
          </a>
        )}
        <button className="icon-btn" onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar vista previa"><X size={17} strokeWidth={2}/></button>
      </header>

      {archivos.length > 1 && (
        <nav className="visor-lista" aria-label="Archivos de la solicitud">
          {archivos.map((a, n) => (
            <button key={a.ref + n} className={n === i ? "activo" : ""} aria-current={n === i ? "true" : undefined} onClick={() => setI(n)} title={a.titulo}>
              <span className="n">{n + 1}</span> {a.titulo}
            </button>
          ))}
        </nav>
      )}

      <div className="visor-cuerpo">
        {!contenido ? (
          <div className="visor-estado"><Loader2 size={22} strokeWidth={1.75} className="spin"/> Cargando vista previa…</div>
        ) : contenido.tipo === "marco" ? (
          <iframe key={contenido.src} src={contenido.src} title={actual.titulo} allow="autoplay"/>
        ) : contenido.tipo === "imagen" ? (
          <div className="visor-imagen"><img src={contenido.src} alt={actual.titulo}/></div>
        ) : contenido.tipo === "texto" ? (
          <pre>{contenido.texto}</pre>
        ) : (
          <div className="visor-estado"><FileWarning size={24} strokeWidth={1.75}/> {contenido.mensaje}</div>
        )}
      </div>
    </aside>,
    document.body,
  )
}
