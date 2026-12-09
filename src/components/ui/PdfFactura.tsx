"use client"
import { useState } from "react"
import { FileCheck2, Paperclip } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { BUCKET_COMPROBANTES } from "@/lib/archivos"
import { esFactura, esPdfSuelto } from "@/lib/pdfDeFactura"
import { huellaDe } from "@/lib/huella"
import type { CfdItem } from "@/types"

interface Props<T extends CfdItem> {
  i: number
  items: T[]
  setItems: (f: (prev: T[]) => T[]) => void
  carpeta?: string
}

/**
 * Debajo del emisor de cada renglón:
 *  - en una factura (XML), si ya tiene su PDF o el botón para adjuntarlo;
 *  - en un PDF que llegó solo, a qué factura pertenece (o aviso de que capture el monto).
 */
export function PdfFactura<T extends CfdItem>({ i, items, setItems, carpeta }: Props<T>) {
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState(false)
  const it = items[i]
  if (!it || it.duplicado) return null

  if (esFactura(it)) {
    const adjuntar = async (file: File | null) => {
      if (!file) return
      setSubiendo(true); setError(false)
      const huella = await huellaDe(file)
      const { data } = await createClient().storage.from(BUCKET_COMPROBANTES).upload(`${carpeta || "tmp"}/${Date.now()}-pdf${i}.pdf`, file, { upsert: true })
      setSubiendo(false)
      if (!data?.path) { setError(true); return }
      setItems(prev => prev.map(x => x.uuid === it.uuid ? { ...x, archivoPdfUrl: data.path, huella } : x))
    }
    const mal = !it.archivoPdfUrl || !!it.pdfRepetidoDe
    return (
      <label style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, fontSize: 11, fontWeight: 600, cursor: "pointer",
        color: mal ? "var(--danger)" : "var(--accent)", whiteSpace: "normal" }} title={it.archivoPdfUrl ? "Cambiar el PDF de esta factura" : "Adjunta el PDF de esta factura"}>
        {!mal ? <FileCheck2 size={12} strokeWidth={2} style={{ flexShrink: 0 }}/> : <Paperclip size={12} strokeWidth={2} style={{ flexShrink: 0 }}/>}
        {subiendo ? "Subiendo…" : error ? "No se pudo subir · reintentar" : it.pdfRepetidoDe ? `Este PDF es el mismo archivo que el de ${it.pdfRepetidoDe} · cambiar` : it.archivoPdfUrl ? "XML y PDF" : "Falta el PDF · adjuntar"}
        <input type="file" accept=".pdf,application/pdf" hidden disabled={subiendo}
          onChange={e => { adjuntar(e.target.files?.[0] || null); e.target.value = "" }}/>
      </label>
    )
  }

  if (!esPdfSuelto(it)) return null
  const facturas = items.map((x, j) => ({ x, j })).filter(({ x }) => esFactura(x) && !x.archivoPdfUrl)
  const vincular = (uuid: string) => setItems(prev => {
    const pdf = prev[i]
    if (!pdf || !uuid) return prev
    return prev.map(x => x.uuid === uuid ? { ...x, archivoPdfUrl: pdf.archivoUrl, huella: pdf.huella || x.huella } : x).filter((_, j) => j !== i)
  })
  return (
    <div style={{ marginTop: 4, fontSize: 11, color: "var(--text-2)", fontWeight: 400 }}>
      {facturas.length > 0 ? (
        <select className="select" aria-label="Factura a la que pertenece este PDF" value="" onChange={e => vincular(e.target.value)}
          style={{ fontSize: 11, padding: "4px 6px", maxWidth: 190 }}>
          <option value="">¿De qué factura es este PDF?</option>
          {facturas.map(({ x }) => <option key={x.uuid} value={x.uuid}>{x.emisor} · ${x.total.toFixed(2)}</option>)}
        </select>
      ) : "Ticket sin factura: captura su monto"}
      {items.some(x => x.duplicado) && <div style={{ marginTop: 3, color: "var(--text-3)" }}>Si es de una factura que quedó fuera (tachada), quita este PDF con la ✕.</div>}
    </div>
  )
}
