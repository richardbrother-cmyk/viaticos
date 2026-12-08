import { describe, it, expect } from "vitest"
import { acomodarPdfs, pendientesDePdf } from "../src/lib/pdfDeFactura"

const xml = (uuid: string, nombreArchivo: string, extra: any = {}) => ({ uuid, emisor: "Emisor", concepto: "", subtotal: 100, iva: 16, total: 116, cuenta: "6001", confianza: 1, archivoUrl: "x:" + uuid, nombreArchivo, ...extra })
const pdf = (nombre: string, extra: any = {}) => ({ uuid: "PDF-" + nombre, emisor: nombre, concepto: "PDF sin XML", subtotal: 0, iva: 0, total: 0, cuenta: "nd", confianza: 0.3, archivoUrl: "p:" + nombre, nombreArchivo: nombre, ...extra })
const U1 = "58A73032-CB10-43CD-9B8E-320DB56B8065", U2 = "8B9F687E-114D-5EF7-B07E-86E1E97EF78F"

describe("PDF de una factura", () => {
  it("se acomoda junto a su XML por folio fiscal o por nombre de archivo, y deja aparte el ticket sin factura", () => {
    const r = acomodarPdfs([xml(U1, "J3491.xml"), pdf(`J3491_${U1}.pdf`), pdf("Factura_4572082.pdf"), xml(U2, "Factura_4572082.xml"), pdf("ticket caseta.pdf")] as any)
    expect(r.map(x => [x.uuid.slice(0, 8), x.archivoPdfUrl || null])).toEqual([
      ["58A73032", `p:J3491_${U1}.pdf`], ["8B9F687E", "p:Factura_4572082.pdf"], ["PDF-tick", null]])
    expect(pendientesDePdf(r as any)).toMatch(/ticket caseta\.pdf: indica de qué factura/)
    expect(pendientesDePdf(r.map(x => x.uuid.startsWith("PDF-") ? { ...x, total: 64 } : x) as any)).toBeNull()
  })
  it("no toca un PDF que ya tiene monto ni una factura que ya tiene PDF, y exige el PDF de cada factura", () => {
    const lista = [xml(U1, "a.xml", { archivoPdfUrl: "ya" }), pdf("a.pdf"), pdf(`${U2}.pdf`, { total: 50 }), xml(U2, "otra.xml")]
    const r = acomodarPdfs(lista as any)
    expect(r).toHaveLength(4)
    expect(pendientesDePdf(r as any)).toBe("Falta el PDF de una factura: adjúntalo en su renglón")
  })
  it("el PDF de una factura que quedó fuera (vencida o duplicada) se va con ella y no bloquea el envío", () => {
    const r = acomodarPdfs([xml(U1, "consumo.xml", { duplicado: true, vencida: true }), pdf("consumo.pdf"), xml(U2, "hotel.xml", { archivoPdfUrl: "ya" })] as any)
    expect(r).toHaveLength(2)
    expect(r[0].archivoPdfUrl).toBe("p:consumo.pdf")
    expect(pendientesDePdf(r.filter(x => !x.duplicado) as any)).toBeNull()
  })
})
