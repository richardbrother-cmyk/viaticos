import { describe, it, expect } from "vitest"
import { generarPolizas } from "../src/lib/polizas"

const usuarios: any[] = [
  { id: "uuid-largo-1", numeroEmpleado: "00452", nombre: "Ana Ruiz", centro: "CB-1", division: "4105" },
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
      ["ANT-1", "00452", "Deudor Ana Ruiz", "C", 1000, 0],
      ["CIE-1", "00452", "Deudor Ana Ruiz", "A", 0, 200],
    ])
    expect(JSON.stringify(l)).not.toContain("uuid-largo")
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
    expect(l.map(x => [x.folio, x.cuenta, x.debe, x.haber])).toEqual([["CMP-1", "6121000002", 400, 0], ["CMP-1", "6000000", 0, 400]])
  })
})
