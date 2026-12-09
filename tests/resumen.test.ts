import { describe, it, expect } from "vitest"
import { resumenGasto, alertasDeLimite, diasDeViaje } from "../src/lib/resumenGasto"

const l = (cuenta: string, nombreCuenta: string, total: number, extra: any = {}) => ({ cuenta, nombreCuenta, total, ...extra })

describe("resumen para quien autoriza", () => {
  it("suma por concepto y cuenta los días del viaje, incluyendo salida y regreso", () => {
    const r = resumenGasto([l("H", "Hospedaje", 4000), l("A", "Alimentos", 900, { comensales: 3 }), l("A", "Alimentos", 1100, { comensales: 2 })], { salida: "2026-12-01", regreso: "2026-12-03" })
    expect([r.dias, r.origen, r.total]).toEqual([3, "viaje", 6000])
    expect(r.conceptos.map(c => [c.nombre, c.total, c.n, c.porPersona, c.comensales])).toEqual([["Hospedaje", 4000, 1, null, null], ["Alimentos", 2000, 2, 850, 3]])
  })
  it("sin fechas de viaje estima los días con la primera y la última factura", () => {
    expect(diasDeViaje(null, null, [l("A", "", 1, { fechaEmision: "2026-12-05T10:00:00" }), l("A", "", 1, { fechaEmision: "2026-12-02T08:00:00" })])).toMatchObject({ dias: 4, origen: "facturas" })
    expect(diasDeViaje(null, null, [l("A", "", 1)]).dias).toBeNull()
  })
  it("un límite diario por persona se multiplica por los comensales", () => {
    const lim = [{ nombre: "Comidas", cuenta: "A", limite_monto: null, limite_diario: 500, aplica_rol: null, por_persona: true }]
    const tres = [l("A", "Alimentos", 1500, { comensales: 3, fechaEmision: "2026-12-01T14:00:00" })]
    expect(alertasDeLimite(tres, lim, "usuario", 1)).toEqual([])                                  // 1,500 entre 3 = 500
    const solo = [l("A", "Alimentos", 1500, { comensales: 1, fechaEmision: "2026-12-01T14:00:00" })]
    expect(alertasDeLimite(solo, lim, "usuario", 1)).toMatchObject([{ tipo: "dia", gastado: 1500, permitido: 500, porPersona: true, fecha: "2026-12-01" }])
    // sin la marca "por persona" el mismo límite sí se rebasa con tres comensales
    expect(alertasDeLimite(tres, [{ ...lim[0], por_persona: false }], "usuario", 1)).toHaveLength(1)
    // dos comidas el mismo día se suman; en días distintos no
    const dos = (f2: string) => [l("A", "Alimentos", 300, { fechaEmision: "2026-12-01T09:00:00" }), l("A", "Alimentos", 300, { fechaEmision: f2 })]
    expect(alertasDeLimite(dos("2026-12-01T20:00:00"), lim, "usuario", 2)).toHaveLength(1)
    expect(alertasDeLimite(dos("2026-12-02T20:00:00"), lim, "usuario", 2)).toHaveLength(0)
    // un ticket sin fecha se reparte entre los días del viaje; y el límite de otro rol no aplica
    expect(alertasDeLimite([l("A", "Alimentos", 900)], lim, "usuario", 2)).toHaveLength(0)
    expect(alertasDeLimite(solo, [{ ...lim[0], aplica_rol: "gerente" }], "usuario", 1)).toEqual([])
  })
})
