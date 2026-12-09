// El PDF de una factura no es un comprobante aparte: acompaña a su XML. Aquí se decide a qué
// renglón pertenece cada PDF que se sube, para que la lista no se llene de renglones en cero.

import type { CfdItem } from "@/types"

type Item = CfdItem & { nombreArchivo?: string }

/** Un comprobante sin XML (escaneo, foto o PDF): su importe no viene de un CFDI. */
export const sinCfdi = (uuid?: string | null) => !uuid || /^(OCR|IMG|PDF|SIN)-/.test(uuid)
export const esFactura = (it: CfdItem) => !sinCfdi(it.uuid) && !it.duplicado
/** PDF recién subido que todavía no es ni el PDF de una factura ni un gasto con importe. */
export const esPdfSuelto = (it: Item) =>
  sinCfdi(it.uuid) && !it.duplicado && !!it.archivoUrl && !(it.total > 0) && /\.pdf$/i.test(it.nombreArchivo || it.emisor || "")

const limpio = (s: string) => s.toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z0-9]/g, "")

/** ¿El nombre del PDF delata que es de esta factura? Por folio fiscal o por llamarse igual que el XML. */
function corresponde(pdf: Item, xml: Item): boolean {
  const p = limpio(pdf.nombreArchivo || pdf.emisor || "")
  if (!p) return false
  if (p.includes(limpio(xml.uuid))) return true
  const x = limpio(xml.nombreArchivo || "")
  if (!x) return false
  return p === x || (x.length >= 6 && p.includes(x)) || (p.length >= 8 && x.includes(p))
}

/** Pasa cada PDF suelto al renglón de su factura cuando el nombre permite reconocerla. */
export function acomodarPdfs<T extends CfdItem>(items: T[]): T[] {
  const lista = items.map(it => ({ ...it })) as (T & Item)[]
  const quitar = new Set<number>()
  lista.forEach((pdf, i) => {
    if (!esPdfSuelto(pdf)) return
    // Primero una factura vigente; si no, una que quedó fuera (duplicada o vencida): su PDF se va con ella
    const xml = lista.find((x, j) => j !== i && esFactura(x) && !x.archivoPdfUrl && corresponde(pdf, x))
      || lista.find((x, j) => j !== i && !sinCfdi(x.uuid) && x.duplicado && !x.archivoPdfUrl && corresponde(pdf, x))
    if (!xml) return
    xml.archivoPdfUrl = pdf.archivoUrl
    if (pdf.huella) xml.huella = pdf.huella
    quitar.add(i)
  })
  return revisarRepetidos(quitar.size ? lista.filter((_, i) => !quitar.has(i)) : items)
}

const pesos = (n: number) => "$" + (n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * El mismo archivo subido dos veces no ampara dos gastos. Con la huella de cada PDF o foto:
 *  - un comprobante sin XML que es copia exacta de otro archivo de la lista queda fuera (no cuenta);
 *  - una factura cuyo PDF es el mismo archivo que el de otra factura queda señalada para corregirlo.
 * Se recalcula completo cada vez, así que al quitar el original la copia vuelve a contar.
 */
export function revisarRepetidos<T extends CfdItem>(items: T[]): T[] {
  // Dueño de cada huella: primero la factura que lo trae como su PDF; si no, el primer renglón que lo subió
  const dueno = new Map<string, number>()
  items.forEach((it, i) => { if (it.huella && !sinCfdi(it.uuid) && !dueno.has(it.huella)) dueno.set(it.huella, i) })
  items.forEach((it, i) => { if (it.huella && sinCfdi(it.uuid) && (!it.duplicado || it.copia) && !dueno.has(it.huella)) dueno.set(it.huella, i) })
  let cambio = false
  const r = items.map((it, i) => {
    const d = it.huella ? dueno.get(it.huella) : undefined
    const orig = d !== undefined && d !== i ? items[d] : null
    if (sinCfdi(it.uuid)) {
      if (it.duplicado && !it.copia) return it // quedó fuera por otra razón
      if (orig) {
        const motivoDup = sinCfdi(orig.uuid)
          ? `es el mismo archivo que ${(orig as Item).nombreArchivo || orig.emisor}, que ya está en la lista`
          : `es el mismo archivo que el PDF de la factura de ${orig.emisor} (${pesos(orig.total)})`
        if (it.copia && it.motivoDup === motivoDup) return it
        cambio = true
        return { ...it, duplicado: true, copia: true, motivoDup }
      }
      if (it.copia) { cambio = true; return { ...it, duplicado: false, copia: false, motivoDup: undefined } }
      return it
    }
    const de = orig && !sinCfdi(orig.uuid) && !it.duplicado ? orig.emisor + " (" + pesos(orig.total) + ")" : null
    if ((it.pdfRepetidoDe || null) === de) return it
    cambio = true
    return { ...it, pdfRepetidoDe: de }
  })
  return cambio ? r : items
}

/** Mensaje que impide enviar mientras falte el PDF de una factura o quede un PDF sin acomodar. */
export function pendientesDePdf(items: CfdItem[]): string | null {
  const sinPdf = items.filter(it => esFactura(it) && !it.archivoPdfUrl).length
  if (sinPdf) return sinPdf === 1 ? "Falta el PDF de una factura: adjúntalo en su renglón" : `Falta el PDF de ${sinPdf} facturas: adjúntalo en cada renglón`
  const repetido = items.find(it => esFactura(it) && it.pdfRepetidoDe)
  if (repetido) return `El PDF de la factura de ${repetido.emisor} (${pesos(repetido.total)}) es el mismo archivo que el de ${repetido.pdfRepetidoDe}: adjunta el PDF correcto`
  const suelto = items.find(esPdfSuelto) as Item | undefined
  if (suelto) return `${suelto.nombreArchivo || suelto.emisor}: indica de qué factura es ese PDF o, si es un ticket sin factura, captura su monto`
  return null
}
