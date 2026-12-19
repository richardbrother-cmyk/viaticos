import { describe, it, expect } from "vitest"
import { claveProveedor, generarPolizas } from "../src/lib/polizas"

const usuarios: any[] = [
  { id: "uuid-largo-1", numeroEmpleado: "Z00452", nombre: "Ana Ruiz", centro: "CB-1", division: "4105" },
  { id: "uuid-largo-2", numeroEmpleado: null, nombre: "Sin Número", centro: "CB-1", division: "4105" },
]
const centros: any[] = [{ id: "CB-1", nombre: "Ventas" }]
const filtros = { desde: new Date("2026-01-01"), hasta: new Date("2026-12-31"), centro: "todos" }
const sol = (o: any) => ({ concepto: "x", fecha: new Date("2026-06-01"), saldoPendiente: 0, cfdi: [], items: [], ...o })

describe("pólizas: cuenta del deudor", () => {
  it("usa el número de empleado en el anticipo y en el cierre, conservando ceros a la izquierda", () => {
    const l = generarPolizas([
      sol({ id: "ANT-1", tipo: "anticipo", usuario: "uuid-largo-1", monto: 1000, status: "liberado" }),
      sol({ id: "CIE-1", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 200, status: "liberado", esCierre: true, anticipoRef: "ANT-1" }),
    ] as any, usuarios, centros, [], filtros)
    const deudor = l.filter(x => x.nombreCuenta.startsWith("Deudor"))
    expect(deudor.map(x => [x.folio, x.cuenta, x.nombreCuenta, x.tipo, x.debe, x.haber])).toEqual([
      ["ANT-1", "Z00452", "Deudor Ana Ruiz", "C", 1000, 0],
      ["CIE-1", "Z00452", "Deudor Ana Ruiz", "A", 0, 200],
    ])
    expect(JSON.stringify(l)).not.toContain("uuid-largo")
    // Clave de proveedor: Z + número de empleado a 5 dígitos, en todos los movimientos
    expect(new Set(l.map(x => x.claveProveedor))).toEqual(new Set(["Z00452"]))
    expect([claveProveedor("3062"), claveProveedor("03062"), claveProveedor(" 7 "), claveProveedor(""), claveProveedor(null)]).toEqual(["Z03062", "Z03062", "Z00007", "", ""])
  })
  it("marca SIN-NUMERO cuando al usuario le falta el número de empleado", () => {
    const l = generarPolizas([sol({ id: "ANT-2", tipo: "anticipo", usuario: "uuid-largo-2", monto: 500, status: "liberado" })] as any, usuarios, centros, [], filtros)
    expect(l[0].cuenta).toBe("SIN-NUMERO")
  })
  it("un saldo inicial no genera póliza de dispersión, pero su comprobación sí genera la de gasto", () => {
    const l = generarPolizas([
      sol({ id: "SI-2026-0001", tipo: "anticipo", usuario: "uuid-largo-1", monto: 1000, status: "liberado", saldoInicial: true }),
      sol({ id: "CMP-1", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 400, status: "liberado", anticipoRef: "SI-2026-0001",
        cfdi: [{ uuid: "U1", emisor: "Hotel", concepto: "Hospedaje", total: 400, cuenta: "6121000002" }] }),
    ] as any, usuarios, centros, [{ cuenta: "6121000002", nombre: "Hospedaje", grupo: "Viáticos", activo: true }], filtros)
    expect(l.map(x => [x.folio, x.cuenta, x.debe, x.haber])).toEqual([["CMP-1", "6121000002", 400, 0], ["CMP-1", "Z00452", 0, 400]])
  })
  it("separa en dos grupos: anticipos (con sus cierres) y comprobaciones con reembolsos", () => {
    const todas = [
      sol({ id: "ANT-1", tipo: "anticipo", usuario: "uuid-largo-1", monto: 1000, status: "liberado" }),
      sol({ id: "CIE-1", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 200, status: "liberado", esCierre: true, anticipoRef: "ANT-1" }),
      sol({ id: "CMP-1", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 400, status: "liberado", anticipoRef: "ANT-1", cfdi: [{ uuid: "U1", emisor: "Hotel", total: 400, cuenta: "6121000002" }] }),
      sol({ id: "REM-1", tipo: "reembolso", usuario: "uuid-largo-1", monto: 90, status: "comprobado", cfdi: [{ uuid: "U2", emisor: "Taxi", total: 90, cuenta: "6121000004" }] }),
    ] as any
    const folios = (grupo?: any) => Array.from(new Set(generarPolizas(todas, usuarios, centros, [], { ...filtros, grupo }).map(l => l.folio)))
    expect(folios("anticipos")).toEqual(["ANT-1", "CIE-1"])
    expect(folios("gastos")).toEqual(["CMP-1", "REM-1"])
    expect(folios()).toHaveLength(4) // sin grupo, todas
    // en "gastos" el abono va contra el deudor y no hay línea de Bancos; en "anticipos" ninguna de gasto
    const cuentas = (grupo: any) => generarPolizas(todas, usuarios, centros, [], { ...filtros, grupo }).map(l => l.nombreCuenta)
    expect(cuentas("gastos").some(n => /Bancos|Proveedor único/.test(n))).toBe(false)
    expect(cuentas("gastos").some(n => /Deudor/.test(n))).toBe(false)
    expect(cuentas("gastos")).toContain("Ana Ruiz") // la descripción es solo el nombre
    expect(cuentas("anticipos").every(n => /Deudor|Bancos/.test(n))).toBe(true)
    // la numeración empieza en 1 dentro de cada grupo
    expect(generarPolizas(todas, usuarios, centros, [], { ...filtros, grupo: "gastos" })[0].poliza).toBe("POL-0001")
  })
})

describe("pólizas: excedente y división", () => {
  const us: any[] = [...usuarios, { id: "u3", numeroEmpleado: "900", nombre: "Otra División", centro: "CB-1", division: "4106" }]
  it("resta del gasto lo que rebasó la tolerancia y la póliza sigue cuadrada", () => {
    const l = generarPolizas([sol({ id: "CMP-1", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 1000, status: "validado", anticipoRef: "ANT-1",
      excedenteNoReconocido: 150, cfdi: [{ cuenta: "6001", total: 900, concepto: "Hotel" }, { cuenta: "6002", total: 350, concepto: "Comida" }] })] as any, us, centros, [], filtros)
    expect(l.map(x => [x.cuenta, x.debe, x.haber])).toEqual([["6001", 900, 0], ["6002", 350, 0], ["6001", 0, 150], ["Z00452", 0, 1100]])
    expect(l.reduce((a, x) => a + x.debe - x.haber, 0)).toBe(0)
  })
  it("suma en un solo renglón las facturas de la misma cuenta", () => {
    const l = generarPolizas([sol({ id: "CMP-2", tipo: "comprobacion", usuario: "uuid-largo-1", monto: 500, status: "validado", anticipoRef: "ANT-1",
      cfdi: [{ cuenta: "6006", total: 38, concepto: "Caseta 1" }, { cuenta: "6001", total: 300.1, concepto: "Hotel" }, { cuenta: "6006", total: 58, concepto: "Caseta 2" },
        { cuenta: "6006", total: 64.2, concepto: "Caseta 3" }, { cuenta: "6006", total: 0, concepto: "PDF adjunto" }] })] as any, us, centros, [{ cuenta: "6006", nombre: "Peajes" }] as any, filtros)
    expect(l.map(x => [x.cuenta, x.debe, x.haber])).toEqual([["6006", 160.2, 0], ["6001", 300.1, 0], ["Z00452", 0, 460.3]])
    expect(l[0].concepto).toBe("Peajes · 3 comprobantes · " + l[2].concepto)
    expect(l[1].concepto).toBe("Hotel")
  })
  it("cuadra los centavos de diferencia contra el anticipo en la cuenta de mayor gasto", () => {
    const comp = (o: any) => generarPolizas([sol({ id: "CMP-3", tipo: "comprobacion", usuario: "uuid-largo-1", status: "validado", anticipoRef: "ANT-1",
      cfdi: [{ cuenta: "6001", total: 8000.21, concepto: "Hotel" }, { cuenta: "6002", total: 471, concepto: "Comida" }], ...o })] as any, us, centros, [], filtros)
      .map(x => [x.cuenta, x.tipo, x.debe, x.haber, x.concepto === "Ajuste por redondeo de centavos"])
    // Facturas 8,471.21 contra anticipo de 8,471.20: sobra un centavo
    expect(comp({ monto: 8471.20 })).toEqual([["6001", "C", 8000.21, 0, false], ["6002", "C", 471, 0, false], ["6001", "A", 0, 0.01, true], ["Z00452", "A", 0, 8471.20, false]])
    // Una comprobación anterior que guardó el centavo como excedente a favor se cuadra igual
    expect(comp({ monto: 8471.20, excedenteAFavor: 0.01 }).slice(-2)).toEqual([["6001", "A", 0, 0.01, true], ["Z00452", "A", 0, 8471.20, false]])
    // Faltan 5 centavos: cargo de ajuste y el deudor se cancela completo
    expect(comp({ monto: 8471.26 }).slice(-2)).toEqual([["6001", "C", 0.05, 0, true], ["Z00452", "A", 0, 8471.26, false]])
    // Una comprobación parcial o con excedente real no se toca
    expect(comp({ monto: 8471.21 }).some(x => x[4])).toBe(false)
    expect(comp({ monto: 8000, excedenteAFavor: 471.21 }).slice(-1)).toEqual([["Z00452", "A", 0, 8471.21, false]])
  })
  it("el reembolso por excedente no genera póliza propia", () => {
    expect(generarPolizas([sol({ id: "REE-9X", tipo: "reembolso", usuario: "uuid-largo-1", monto: 100, status: "comprobado", excedenteDe: "CMP-1" })] as any, us, centros, [], filtros)).toEqual([])
  })
  it("filtra por la división de la persona", () => {
    const todas = [
      sol({ id: "ANT-A", tipo: "anticipo", usuario: "uuid-largo-1", monto: 100, status: "liberado" }),
      sol({ id: "ANT-B", tipo: "anticipo", usuario: "u3", monto: 200, status: "liberado" }),
    ] as any
    const folios = (division?: string) => [...new Set(generarPolizas(todas, us, centros, [], { ...filtros, division }).map(x => x.folio))]
    expect(folios()).toEqual(["ANT-A", "ANT-B"]); expect(folios("todas")).toEqual(["ANT-A", "ANT-B"])
    expect(folios("4106")).toEqual(["ANT-B"]); expect(folios("4105")).toEqual(["ANT-A"])
  })
})

describe("centro de costo", () => {
  it("lleva la división del empleado dentro del código", async () => {
    const { centroDeCosto } = await import("../src/lib/polizas")
    expect(centroDeCosto({ id: "X", ceco: "1141050601" }, "4105")).toBe("1141050601")
    expect(centroDeCosto({ id: "X", ceco: "1141050601" }, "4106")).toBe("1141060601")
    expect(centroDeCosto({ id: "X", ceco: "1141050601" }, "4111")).toBe("1141110601")
    expect(centroDeCosto({ id: "100030001" }, "4113")).toBe("1141130501") // tabla de respaldo por clave
    expect(centroDeCosto({ id: "OTRO" }, "4105")).toBe("")
  })
  it("va en las cuentas de gasto y no en el deudor", () => {
    const l = generarPolizas([sol({ id: "REE-CC", tipo: "reembolso", usuario: "u3", monto: 100, status: "comprobado",
      cfdi: [{ cuenta: "6001", total: 100, concepto: "Hotel" }] })] as any,
      [{ id: "u3", numeroEmpleado: "900", nombre: "Otra División", centro: "CB-1", division: "4106" }] as any,
      [{ id: "CB-1", nombre: "Admin", ceco: "1141050601" }] as any, [], filtros)
    expect(l.map(x => [x.cuenta, x.ceco])).toEqual([["6001", "1141060601"], ["Z00900", ""]])
  })
})

describe("impuestos de las facturas", () => {
  const U1 = "C22A155D-EB6D-4984-B44A-A4760F6EFD6B", U2 = "5283D4F8-4BCA-451A-BFFF-8347880B9D4D", U3 = "DABF14DE-6508-4022-8016-E8968F3E6444"
  const cat: any[] = [{ cuenta: "6001", nombre: "Hospedaje", grupo: "Hospedaje" }, { cuenta: "6002", nombre: "Alimentos", grupo: "Alimentos" },
    { cuenta: "6999", nombre: "Gastos no deducibles", grupo: "No deducibles" }]
  it("separa el IVA y los otros impuestos, y cuadra contra el deudor", () => {
    const l = generarPolizas([sol({ id: "REE-IVA", tipo: "reembolso", usuario: "uuid-largo-1", monto: 5174.2, status: "comprobado", cfdi: [
      { uuid: U1, cuenta: "6002", subtotal: 701.72, iva: 112.28, otrosImpuestos: 0, total: 814, concepto: "Comida" },
      { uuid: U2, cuenta: "6001", subtotal: 2980, iva: 476.8, otrosImpuestos: 89.4, total: 3546.2, concepto: "Hotel" },
      { uuid: U3, cuenta: "6999", subtotal: 250, iva: 40, otrosImpuestos: 0, total: 290, concepto: "Sin requisitos" }, // no deducible: completo
      { uuid: "OCR-1", cuenta: "6002", subtotal: 452.07, iva: 72.33, total: 524, concepto: "Ticket" },                    // sin XML: completo
    ] })] as any, usuarios, centros, cat, filtros)
    expect(l.map(x => [x.cuenta, x.debe || -x.haber])).toEqual([
      ["6002", 1225.72], ["1142000002", 589.08], ["6001", 2980], ["6122700001", 89.4], ["6999", 290], ["Z00452", -5174.2]])
    expect(l.find(x => x.cuenta === "1142000002")!.ceco).toBe("")
    expect(l.map(x => x.uuids || "")).toEqual([U1, `${U1}, ${U2}`, U2, U2, U3, ""]) // el ticket sin folio fiscal no aparece
  })
  it("corrige el IVA guardado al doble en facturas anteriores", async () => {
    const { desgloseImpuestos } = await import("../src/lib/polizas")
    expect(desgloseImpuestos({ subtotal: 701.72, iva: 224.56, total: 814 })).toEqual({ gasto: 701.72, iva: 112.28, otros: 0 })
    expect(desgloseImpuestos({ subtotal: 623.36, iva: 199.48, total: 741.8 })).toEqual({ gasto: 623.36, iva: 99.74, otros: 18.7 })
    expect(desgloseImpuestos({ subtotal: 96.58, iva: 5.8, total: 104 })).toEqual({ gasto: 96.58, iva: 2.9, otros: 4.52 })
    // con descuento el gasto es lo pagado menos impuestos
    expect(desgloseImpuestos({ subtotal: 1000, iva: 144, otrosImpuestos: 0, total: 1044 })).toEqual({ gasto: 900, iva: 144, otros: 0 })
  })
})

describe("clave del deudor", () => {
  it("usa 5 posiciones hasta 4 dígitos y 6 cuando el número ya es de 5", async () => {
    const { claveProveedor } = await import("../src/lib/polizas")
    expect(claveProveedor("3062")).toBe("Z03062")
    expect(claveProveedor("03062")).toBe("Z03062")
    expect(claveProveedor("452")).toBe("Z00452")
    expect(claveProveedor("10281")).toBe("Z010281")
    expect(claveProveedor("010281")).toBe("Z010281")
    expect(claveProveedor("")).toBe("")
  })
})

describe("impuestos leídos del XML", () => {
  const cab = '<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" SubTotal="432.78" Total="500" Version="4.0">'
  it("gasolina: el IEPS dentro del precio va a otros impuestos", async () => {
    const { impuestosDeCfdi } = await import("../server/core/cfdiImpuestos")
    const { desgloseImpuestos } = await import("../src/lib/polizas")
    const xml = `${cab}<cfdi:Conceptos><cfdi:Concepto Cantidad="17.55" ClaveProdServ="15101515" Descripcion="PREMIUM" Importe="432.781266" ObjetoImp="02"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="420.117086" Importe="67.218734" Impuesto="002" TasaOCuota="0.160000" TipoFactor="Tasa"/></cfdi:Traslados></cfdi:Impuestos><cfdi:ComplementoConcepto><h:HidroYPetro ClaveHYP="15101515"/></cfdi:ComplementoConcepto></cfdi:Concepto></cfdi:Conceptos><cfdi:Impuestos TotalImpuestosTrasladados="67.22"><cfdi:Traslados><cfdi:Traslado Base="420.12" Importe="67.22" Impuesto="002" TasaOCuota="0.160000" TipoFactor="Tasa"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Comprobante>`
    const imp = impuestosDeCfdi(xml)!
    expect(imp).toEqual({ iva: 67.22, otros: 12.66 })
    expect(desgloseImpuestos({ subtotal: 432.78, iva: imp.iva, otrosImpuestos: imp.otros, total: 500 })).toEqual({ gasto: 420.12, iva: 67.22, otros: 12.66 })
  })
  it("una factura normal no cuenta el IVA dos veces ni inventa otros impuestos", async () => {
    const { impuestosDeCfdi } = await import("../server/core/cfdiImpuestos")
    const xml = `${cab}<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="90101501" Importe="100" ObjetoImp="02"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="100" Importe="16" Impuesto="002"/></cfdi:Traslados><cfdi:Retenciones><cfdi:Retencion Base="100" Importe="10" Impuesto="001"/></cfdi:Retenciones></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos><cfdi:Impuestos TotalImpuestosTrasladados="16"><cfdi:Retenciones><cfdi:Retencion Importe="10" Impuesto="001"/></cfdi:Retenciones><cfdi:Traslados><cfdi:Traslado Base="100" Importe="16" Impuesto="002"/><cfdi:Traslado Base="100" Importe="8" Impuesto="003"/></cfdi:Traslados></cfdi:Impuestos><cfdi:Complemento><implocal:ImpuestosLocales TotaldeTraslados="3.00" TotaldeRetenciones="0"/></cfdi:Complemento></cfdi:Comprobante>`
    expect(impuestosDeCfdi(xml)).toEqual({ iva: 16, otros: 11 })
    expect(impuestosDeCfdi("no es xml")).toBeNull()
  })
})
