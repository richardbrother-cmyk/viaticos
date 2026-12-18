// Impuestos de un CFDI a partir del texto del XML. Sin DOM, para que sirva igual en el
// navegador (al cargar la factura) y en el servidor (al releer las que ya están guardadas).

const r2 = (n: number) => Math.round(n * 100) / 100
const attr = (tag: string, nombre: string) => (tag.match(new RegExp(`\\s${nombre}="([^"]*)"`, "i")) || [])[1] || ""
const num = (tag: string, nombre: string) => parseFloat(attr(tag, nombre)) || 0
const esIva = (tag: string) => { const i = attr(tag, "Impuesto").toUpperCase(); return i === "002" || i === "IVA" }
/** Etiquetas de apertura `<x:Nombre ...>` dentro de un texto. */
const etiquetas = (texto: string, nombre: string) => texto.match(new RegExp(`<(?:\\w+:)?${nombre}\\b[^>]*>`, "gi")) || []
/** Los traslados de un bloque, sin las retenciones. */
function traslados(bloque: string): string[] {
  const t = bloque.match(/<(?:\w+:)?Traslados\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Traslados>/i)
  return t ? etiquetas(t[1], "Traslado") : []
}

export interface ImpuestosCfdi {
  iva: number
  /** IEPS, impuestos locales (hospedaje) y el IEPS que los combustibles traen dentro del precio */
  otros: number
}

export function impuestosDeCfdi(xml: string): ImpuestosCfdi | null {
  if (!/<(?:\w+:)?Comprobante\b/i.test(xml || "")) return null
  const conceptos = xml.match(/<(?:\w+:)?Concepto\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?Concepto>)/gi) || []

  // El resumen de impuestos del comprobante viene después de los conceptos. Los mismos traslados
  // se repiten dentro de cada concepto: sumar todos contaría el IVA dos veces.
  const fin = xml.search(/<\/(?:\w+:)?Conceptos>/i)
  const resto = fin >= 0 ? xml.slice(fin) : ""
  const resumen = resto.match(/<(?:\w+:)?Impuestos\b[^>]*>[\s\S]*?<\/(?:\w+:)?Impuestos>/i)
  let lista = resumen ? traslados(resumen[0]) : []
  if (!lista.length) lista = conceptos.flatMap(c => traslados(c))
  let iva = 0, otros = 0
  lista.forEach(t => { if (esIva(t)) iva += num(t, "Importe"); else otros += num(t, "Importe") })

  // Impuestos locales (p. ej. el impuesto sobre hospedaje) van en su propio complemento
  const locales = etiquetas(xml, "ImpuestosLocales")[0]
  if (locales) otros += num(locales, "TotaldeTraslados")

  // Combustibles: el IEPS va dentro del precio y no se desglosa. Es la parte del importe
  // sobre la que no se calculó IVA (importe del concepto menos la base del IVA).
  const conHidrocarburos = /HidroYPetro/i.test(xml)
  conceptos.forEach(c => {
    const cab = c.match(/^<[^>]*>/)![0]
    if (!conHidrocarburos && !/^1510/.test(attr(cab, "ClaveProdServ"))) return
    const base = traslados(c).filter(esIva).reduce((a, t) => a + num(t, "Base"), 0)
    const dif = num(cab, "Importe") - num(cab, "Descuento") - base
    if (base > 0 && dif > 0.005) otros += dif
  })
  return { iva: r2(iva), otros: r2(otros) }
}
