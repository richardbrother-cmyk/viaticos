// Estado de cuenta de un empleado en PDF.
import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { BRAND } from "@/lib/brand"
import { fmtMXN } from "@/lib/format"
import logoUrl from "@/assets/logo.png"
import type { EstadoCuenta } from "@/lib/estadoCuenta"

const dia = (d: string | Date) => new Date(d).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" })

async function comoDataUrl(url: string): Promise<string | null> {
  if (url.startsWith("data:")) return url
  try {
    const blob = await (await fetch(url)).blob()
    return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.onerror = () => r(null); fr.readAsDataURL(blob) })
  } catch { return null }
}

export async function generarEstadoCuentaPdf(o: { ec: EstadoCuenta; empleado: { nombre: string; numero: string; area: string }; generadoPor: string }): Promise<File> {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter" })
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight(), margen = 40
  const { ec, empleado } = o
  const logo = await comoDataUrl(logoUrl)
  if (logo) { try { doc.addImage(logo, "PNG", margen, 26, 58, 58) } catch { /* sin logotipo */ } }
  const x = logo ? margen + 72 : margen
  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(20).text("Estado de cuenta de anticipos", x, 46)
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(60)
  doc.text(`${empleado.nombre}${empleado.numero ? " · No. de empleado " + empleado.numero : ""}`, x, 62)
  doc.setTextColor(110).text(`${empleado.area ? empleado.area + " · " : ""}Al ${dia(new Date())} · Generado por ${o.generadoPor}`, x, 76)

  // Resumen
  const cajas: [string, string][] = [
    ["Entregado", fmtMXN(ec.entregado)], ["Comprobado", fmtMXN(ec.comprobado)], ["Reintegrado", fmtMXN(ec.reintegrado)],
    ["En revisión", fmtMXN(ec.enRevision)], ["Saldo por comprobar", fmtMXN(ec.saldo)],
  ]
  const w = (ancho - margen * 2 - 8 * (cajas.length - 1)) / cajas.length
  cajas.forEach(([t, v], i) => {
    const cx = margen + i * (w + 8), ultima = i === cajas.length - 1
    doc.setFillColor(ultima ? 255 : 246, ultima ? 243 : 246, ultima ? 224 : 248).roundedRect(cx, 100, w, 44, 5, 5, "F")
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100).text(t, cx + 8, 115)
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(20).text(v, cx + 8, 133)
  })

  autoTable(doc, {
    startY: 160,
    margin: { left: margen, right: margen, bottom: 46 },
    head: [["Fecha", "Folio", "Movimiento", "Concepto", "Cargo", "Abono", "Saldo"]],
    body: ec.movimientos.map(m => [
      dia(m.fecha), m.folio + (m.folio !== m.anticipo ? `\nde ${m.anticipo}` : ""),
      m.tipo + (m.abono > 0 ? `\n${m.estado}` : ""), m.concepto,
      m.cargo ? fmtMXN(m.cargo) : "", m.abono ? fmtMXN(m.abono) : "", fmtMXN(m.saldo),
    ]),
    foot: [[{ content: "Totales", colSpan: 4, styles: { halign: "right" } },
      { content: fmtMXN(ec.entregado), styles: { halign: "right" } },
      { content: fmtMXN(ec.movimientos.reduce((a, m) => a + m.abono, 0)), styles: { halign: "right" } },
      { content: fmtMXN(ec.saldo), styles: { halign: "right" } }]],
    showFoot: "lastPage", rowPageBreak: "avoid",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5, textColor: 30, lineColor: 215, lineWidth: 0.5, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [24, 28, 34], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [240, 240, 242], textColor: 20, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 248, 250] },
    columnStyles: { 0: { cellWidth: 58 }, 1: { cellWidth: 86 }, 2: { cellWidth: 86 }, 4: { cellWidth: 62, halign: "right" }, 5: { cellWidth: 62, halign: "right" }, 6: { cellWidth: 66, halign: "right" } },
    didDrawPage: () => {
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(130)
      doc.text(`${BRAND.producto} · Estado de cuenta de ${empleado.nombre}`, margen, alto - 22)
      doc.text(`Página ${doc.getNumberOfPages()}`, ancho - margen, alto - 22, { align: "right" })
    },
  })
  const y = Math.min(((doc as any).lastAutoTable?.finalY || 200) + 22, alto - 60)
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90)
  doc.text("Las comprobaciones en revisión ya están descontadas del saldo; si alguna se rechaza, el saldo vuelve a subir.", margen, y, { maxWidth: ancho - margen * 2 })
  const nombre = empleado.nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)
  return new File([doc.output("blob")], `estado_de_cuenta_${empleado.numero || nombre}_${new Date().toISOString().slice(0, 10)}.pdf`, { type: "application/pdf" })
}
