"use client"
import { BUCKET_COMPROBANTES } from "@/lib/archivos"
import { useRef, useCallback, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { parseCFDIXml } from "@/lib/cfdi"
import { normalizaCuentaAsync } from "@/lib/normalizaCuenta"
import { getDiasMaxFactura } from "@/lib/ajustes"
import { huellaDe, archivoYaUsado } from "@/lib/huella"
import type { CfdItem } from "@/types"
import { UploadCloud, Loader2 } from "lucide-react"

const CUENTA_PATTERNS: [RegExp, string][] = [
  [/(peaje|caseta|autopista|telepeaje|iave)/i,          "__peaje__"],
  [/(estacionamiento|parking|parquímetro)/i,            "__estacionamiento__"],
  [/(gasolina|combustible|magna|premium|diésel|pemex)/i,"__gasolina__"],
  [/(taxi|uber|didi|cabify|transporte)/i,               "__taxi__"],
  [/(hotel|hospedaje|alojamiento)/i,                    "__hospedaje__"],
  [/(restaurante|alimentos|comida|cenar|comer)/i,       "__alimentos__"],
  [/(aéreo|vuelo|boleto|avión)/i,                       "__aereo__"],
]

function guessCuentaFromText(text: string): string {
  for (const [re, cuenta] of CUENTA_PATTERNS) {
    if (re.test(text)) return cuenta
  }
  return "__nd__"
}

function parseTotalFromOCR(text: string): number {
  // Look for total patterns like "Total: $1,234.56" or "TOTAL 1234.56"
  const patterns = [
    /total\s*[:$]?\s*\$?\s*([\d,]+\.?\d*)/i,
    /importe\s*[:$]?\s*\$?\s*([\d,]+\.?\d*)/i,
    /\$\s*([\d,]+\.\d{2})\s*$/m,
  ]
  for (const p of patterns) {
    const m = text.match(p)
    if (m) {
      const val = parseFloat(m[1].replace(/,/g, ""))
      if (val > 0 && val < 1000000) return val
    }
  }
  // Last number that looks like a price
  const nums = [...text.matchAll(/\$?\s*([\d,]+\.\d{2})/g)]
    .map(m => parseFloat(m[1].replace(/,/g,"")))
    .filter(v => v > 0 && v < 1000000)
  return nums.length ? Math.max(...nums) : 0
}

let tesseractLoaded = false

async function loadTesseract(): Promise<void> {
  if (tesseractLoaded || (window as any).Tesseract) { tesseractLoaded = true; return }
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script")
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"
    s.onload = () => { tesseractLoaded = true; resolve() }
    s.onerror = reject
    document.head.appendChild(s)
  })
}

async function runOCR(file: File): Promise<{ text: string; total: number; cuenta: string }> {
  await loadTesseract()
  const Tesseract = (window as any).Tesseract
  if (!Tesseract) throw new Error("Tesseract not available")

  const url = URL.createObjectURL(file)
  const { data: { text } } = await Tesseract.recognize(url, "spa", { logger: () => {} })
  URL.revokeObjectURL(url)

  const total  = parseTotalFromOCR(text)
  const cuenta = guessCuentaFromText(text)
  return { text, total, cuenta }
}

interface Props {
  solicitudId?: string
  /** Solicitud que se está corrigiendo: sus propias facturas no cuentan como repetidas. */
  propia?: string
  catalogoGastos: Array<{ cuenta: string; nombre: string }>
  onAdd: (items: CfdItem[]) => void
}

export function CompUploader({ solicitudId, propia, catalogoGastos, onAdd }: Props) {
  const [uploading, setUploading] = useState(false)
  const [ocrProgress, setOcrProgress] = useState<string | null>(null)
  const [avance, setAvance] = useState<string | null>(null)
  const [sinSubir, setSinSubir] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const checkDuplicate = async (uuid: string): Promise<string | null> => {
    if (!uuid || uuid.startsWith("SIN-")) return null
    const sb = createClient()
    // Una solicitud rechazada ya no cuenta: sus facturas se pueden volver a presentar
    const { data } = await sb.from("comprobantes_cfdi")
      .select("solicitud_id, solicitudes!inner(status)")
      .eq("uuid", uuid)
      .not("solicitudes.status", "eq", "rechazado")
    const otra = (data || []).find((d: any) => d.solicitud_id !== propia) as any
    return otra ? `ya está en la solicitud ${otra.solicitud_id}` : null
  }

  const processFiles = useCallback(async (files: FileList | null) => {
    if (!files || !files.length) return
    setUploading(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { setUploading(false); return }
    setSinSubir([])
    const fallidos: string[] = []
    const porSubir = Array.from(files).filter(f => /\.(xml|pdf)$/i.test(f.name) || f.type.startsWith("image/")).length
    let subidos = 0
    setAvance(porSubir > 1 ? `Subiendo archivos: 0 de ${porSubir}…` : null)

    // Cada archivo se procesa al mismo tiempo que los demás, y dentro de cada uno la
    // subida a Drive corre a la par de las consultas (catálogo, duplicado, antigüedad):
    // con Apps Script cada ida al servidor tarda, así que hacerlas en fila multiplica la espera.
    const procesar = async (file: File, n: number): Promise<CfdItem | null> => {
      const isXml = file.name.toLowerCase().endsWith(".xml")
      const isPdf = file.name.toLowerCase().endsWith(".pdf")
      const isImg = file.type.startsWith("image/")
      if (!isXml && !isPdf && !isImg) return null

      const ext = file.name.split(".").pop()
      const path = `${solicitudId || "tmp"}/${Date.now()}-${n}.${ext}`
      // ruta del archivo en Drive; el enlace se pide al mostrarlo
      // Un comprobante sin su archivo no sirve para validar: si no se pudo guardar, no se agrega
      const subida: Promise<string> = sb.storage.from(BUCKET_COMPROBANTES).upload(path, file, { upsert: true }).then(({ data }) => {
        subidos++
        if (porSubir > 1) setAvance(`Subiendo archivos: ${subidos} de ${porSubir}…`)
        if (!data?.path) { fallidos.push(file.name); throw new Error("sin archivo") }
        return data.path
      })
      subida.catch(() => null) // el fallo se atiende donde se espera la subida

      if (isXml) {
        const parsed = parseCFDIXml(await file.text())
        if (!parsed) { await subida.catch(() => null); return null }
        const [archivoUrl, cuenta, motivoDup, diasMax] = await Promise.all([
          subida,
          normalizaCuentaAsync(parsed.cuenta, catalogoGastos), // marcador (__alimentos__) → cuenta real del catálogo
          checkDuplicate(parsed.uuid),
          parsed.fechaEmision ? getDiasMaxFactura() : Promise.resolve(0),
        ])
        parsed.archivoUrl = archivoUrl
        parsed.cuenta = cuenta
        parsed.nombreArchivo = file.name

        // Factura vencida si es más antigua que el máximo configurado
        let vencida = false
        let motivoVencida: string | undefined
        if (parsed.fechaEmision) {
          const diff = Math.floor((Date.now() - new Date(parsed.fechaEmision).getTime()) / 86400000)
          if (diff > diasMax) { vencida = true; motivoVencida = `Factura de hace ${diff} días (máx ${diasMax})` }
        }
        return {
          ...parsed,
          duplicado: !!motivoDup || vencida,
          motivoDup: motivoDup || motivoVencida || undefined,
          ...(vencida ? { vencida: true, motivoVencida } as any : {}),
        }
      }

      // Tickets, fotos y PDF: su huella delata el mismo archivo presentado dos veces
      const huella = await huellaDe(file)
      const usado = await archivoYaUsado(huella, propia).catch(() => null)
      if (usado) {
        return {
          uuid: `${isPdf ? "PDF" : "IMG"}-${Date.now()}-${n}`,
          emisor: file.name, concepto: isPdf ? "PDF sin XML" : "Imagen sin factura", nombreArchivo: file.name,
          subtotal: 0, iva: 0, total: 0, cuenta: await normalizaCuentaAsync("__nd__", catalogoGastos), confianza: 0.3,
          archivoUrl: await subida, huella, duplicado: true, motivoDup: usado,
        } as unknown as CfdItem
      }

      if (isImg) {
        // OCR de tickets y recibos, en el propio teléfono o computadora
        setOcrProgress(`Leyendo ticket: ${file.name}…`)
        try {
          const [{ text, total, cuenta }, archivoUrl] = await Promise.all([runOCR(file), subida])
          const iva = total > 0 ? Math.round(total * 16 / 116 * 100) / 100 : 0
          const subtotal = Math.round((total - iva) * 100) / 100
          const cuentaNorm = await normalizaCuentaAsync(cuenta, catalogoGastos)
          return {
            uuid: `OCR-${Date.now()}-${n}`,
            emisor: file.name.replace(/\.[^.]+$/, ""),
            concepto: text.slice(0, 60).replace(/\n/g, " ").trim() || "Ticket sin factura",
            subtotal, iva, total,
            cuenta: cuentaNorm, confianza: total > 0 ? 0.7 : 0.3,
            archivoUrl, huella, duplicado: false,
            ocrLeido: true,
          } as unknown as CfdItem
        } catch {
          // Sin OCR: se agrega para capturar el monto a mano
          return {
            uuid: `IMG-${Date.now()}-${n}`,
            emisor: file.name, concepto: "Imagen sin factura",
            subtotal: 0, iva: 0, total: 0,
            cuenta: await normalizaCuentaAsync("__nd__", catalogoGastos), confianza: 0.3,
            archivoUrl: await subida, huella, duplicado: false,
          } as unknown as CfdItem
        }
      }

      // PDF (escaneo o representación impresa): el monto se captura a mano en la lista
      const [archivoPdf, cuentaPdf] = await Promise.all([subida, normalizaCuentaAsync("__nd__", catalogoGastos)])
      return {
        uuid: `PDF-${Date.now()}-${n}`,
        emisor: file.name, concepto: "PDF sin XML", nombreArchivo: file.name,
        subtotal: 0, iva: 0, total: 0,
        cuenta: cuentaPdf, confianza: 0.3,
        archivoUrl: archivoPdf, huella, duplicado: false,
      } as unknown as CfdItem
    }

    const resultados = await Promise.all(Array.from(files).map((f, n) => procesar(f, n).catch(() => null)))
    // El mismo XML elegido dos veces en una sola tanda también cuenta como repetido
    const vistos = new Set<string>()
    const newItems = resultados.filter((x): x is CfdItem => !!x).map(it => {
      const esCfdi = !!it.uuid && !/^(OCR|IMG|PDF|SIN)-/.test(it.uuid)
      if (esCfdi && !it.duplicado && vistos.has(it.uuid)) return { ...it, duplicado: true, motivoDup: "Repetido en esta carga" }
      if (esCfdi) vistos.add(it.uuid)
      return it
    })

    if (newItems.length > 0) onAdd(newItems)
    if (fileRef.current) fileRef.current.value = ""
    setUploading(false)
    setOcrProgress(null)
    setAvance(null)
    setSinSubir(fallidos)
  }, [solicitudId, propia, onAdd])

  return (
    <div className="card form-section">
      <div className="form-section-head">
        <div className="card-title">Comprobantes</div>
        <div className="form-section-desc">Sube el XML y el PDF de cada factura: el PDF se acomoda solo junto a su XML. Los tickets sin factura (escaneo o foto) quedan en su propio renglón para que captures el monto.</div>
      </div>
      <div className="dropzone" role="button" tabIndex={0} aria-busy={uploading}
        style={{ cursor: uploading ? "default" : "pointer" }}
        onClick={() => !uploading && fileRef.current?.click()}
        onKeyDown={e => { if (!uploading && (e.key==="Enter"||e.key===" ")) { e.preventDefault(); fileRef.current?.click() } }}
        onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add("over") }}
        onDragLeave={e => { e.currentTarget.classList.remove("over") }}
        onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove("over"); processFiles(e.dataTransfer.files) }}>
        <div className="dropzone-icon">{uploading ? <Loader2 size={22} strokeWidth={1.75} className="spin"/> : <UploadCloud size={22} strokeWidth={1.75}/>}</div>
        <div className="dropzone-title">
          {avance ? avance : ocrProgress ? ocrProgress : uploading ? "Procesando…" : "Arrastra archivos aquí o toca para elegir"}
        </div>
        <div className="dropzone-text">XML y PDF de cada factura · foto o escaneo de tickets sin factura</div>
        <input ref={fileRef} type="file" accept=".xml,.pdf,image/*" multiple hidden
          onChange={e => processFiles(e.target.files)} />
      </div>
      {sinSubir.length > 0 && (
        <div className="notice warn" role="alert" style={{ marginTop: 12 }}>
          <div>
            <b>{sinSubir.length === 1 ? "Un archivo no se pudo guardar y no se agregó" : `${sinSubir.length} archivos no se pudieron guardar y no se agregaron`}.</b>{" "}
            Vuelve a elegirlos para subirlos de nuevo: {sinSubir.join(", ")}
          </div>
        </div>
      )}
    </div>
  )
}


