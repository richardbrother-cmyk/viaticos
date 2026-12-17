// Reporte de liberaciones de tesorería en PDF. Se arma en el navegador y se guarda
// en la carpeta de Drive de la app, desde donde se abre o se comparte.
import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { BRAND } from "@/lib/brand"
import { fmtMXN } from "@/lib/format"
import logoUrl from "@/assets/logo.png"

export interface FilaLiberacion {
  folio: string
  tipo: string
  anticipoRef: string | null
  solicitante: string
  numeroEmpleado: string
  /** Fecha en que tesorería liberó el pago */
  fecha: Date
  autorizo: string
  libero: string
  concepto: string
  monto: number
}

const TIPO: Record<string, string> = { anticipo: "Anticipo", reembolso: "Reembolso", comprobacion: "Comprobación" }
const dia = (d: Date) => d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" })

async function comoDataUrl(url: string): Promise<string | null> {
  if (url.startsWith("data:")) return url
  try {
    const blob = await (await fetch(url)).blob()
    return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.onerror = () => r(null); fr.readAsDataURL(blob) })
  } catch { return null }
}

/** Con `pendientes` el reporte es de pagos por liberar: la fecha es la de la solicitud y el rango es opcional. */
export async function generarReporteLiberaciones(o: { filas: FilaLiberacion[]; desde: string; hasta: string; generadoPor: string; pendientes?: boolean }): Promise<File> {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" })
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight(), margen = 36
  const total = o.filas.reduce((a, f) => a + f.monto, 0)
  const d = (iso: string) => dia(new Date(iso + "T12:00:00"))
  const rango = o.desde && o.hasta ? `del ${d(o.desde)} al ${d(o.hasta)}` : o.desde ? `desde el ${d(o.desde)}` : o.hasta ? `hasta el ${d(o.hasta)}` : ""
  const P = !!o.pendientes
  const generado = `Generado el ${dia(new Date())} por ${o.generadoPor}`

  const logo = await comoDataUrl(logoUrl)
  if (logo) { try { doc.addImage(logo, "PNG", margen, 22, 62, 62) } catch { /* sin logotipo */ } }
  const x = logo ? margen + 76 : margen
  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(20)
  doc.text(P ? "Reporte de pagos por liberar" : "Reporte de liberaciones de tesorería", x, 46)
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(90)
  doc.text(P ? `${BRAND.producto} · Pagos pendientes de liberar${rango ? `, solicitados ${rango}` : ""}` : `${BRAND.producto} · Pagos liberados ${rango}`, x, 62)
  doc.text(generado, x, 76)
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(20)
  doc.text(`${o.filas.length} ${P ? (o.filas.length === 1 ? "pago por liberar" : "pagos por liberar") : (o.filas.length === 1 ? "liberación" : "liberaciones")} · ${fmtMXN(total)}`, ancho - margen, 46, { align: "right" })

  autoTable(doc, {
    startY: 96,
    margin: { left: margen, right: margen, bottom: 40 },
    head: [["No. de solicitud", "Tipo", "Solicitante", "No. empl.", P ? "Fecha de solicitud" : "Fecha de liberación", "Autorizó", "Concepto del gasto", "Monto"]],
    body: o.filas.map(f => [
      f.anticipoRef ? `${f.folio}\nde ${f.anticipoRef}` : f.folio,
      TIPO[f.tipo] || f.tipo, f.solicitante, f.numeroEmpleado || "—", dia(f.fecha), f.autorizo || "—", f.concepto, fmtMXN(f.monto),
    ]),
    foot: [[{ content: "Total", colSpan: 7, styles: { halign: "right" } }, { content: fmtMXN(total), styles: { halign: "right" } }]],
    showFoot: "lastPage",
    rowPageBreak: "avoid", // una fila no se parte entre dos páginas
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5, textColor: 30, lineColor: 215, lineWidth: 0.5, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [24, 28, 34], textColor: 255, fontStyle: "bold", fontSize: 8.5 },
    footStyles: { fillColor: [240, 240, 242], textColor: 20, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 248, 250] },
    columnStyles: { 0: { cellWidth: 108 }, 1: { cellWidth: 72 }, 2: { cellWidth: 108 }, 3: { cellWidth: 44 }, 4: { cellWidth: 64 }, 5: { cellWidth: 100 }, 7: { cellWidth: 70, halign: "right" } },
    didDrawPage: () => {
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(130)
      doc.text(`${BRAND.producto} · ${P ? "Pagos por liberar" : "Liberaciones"} ${rango}`.trim(), margen, alto - 20)
      doc.text(`Página ${doc.getNumberOfPages()}`, ancho - margen, alto - 20, { align: "right" })
    },
  })

  const hoy = new Date(), sello = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`
  const nombre = P ? `por_liberar_${sello}${o.desde || o.hasta ? `_${o.desde || "inicio"}_a_${o.hasta || "hoy"}` : ""}.pdf` : `liberaciones_${o.desde}_a_${o.hasta}.pdf`
  return new File([doc.output("blob")], nombre, { type: "application/pdf" })
}
