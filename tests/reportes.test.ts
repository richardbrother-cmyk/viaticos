import { describe, it, expect } from "vitest"
import { estadoDeCuenta, saldoDeAnticipo } from "../src/lib/estadoCuenta"
import { tramosDelFlujo, resumenPorEtapa, resumenPorPersona, fmtDuracion, leerCorreccion } from "../src/lib/reportesFlujo"

const s = (o: any) => ({ saldo_pendiente: 0, concepto: "", ...o })

describe("estado de cuenta de un empleado", () => {
  const sols = [
    s({ id: "SI-1", tipo: "anticipo", status: "liberado", monto: 5000, saldo_pendiente: 5000, fecha: "2026-01-10", origen: "saldo_inicial" }),
    s({ id: "ANT-1", tipo: "anticipo", status: "parcial", monto: 10000, saldo_pendiente: 3500, fecha: "2026-03-01" }),
    s({ id: "CMP-1", tipo: "comprobacion", status: "liberado", monto: 4000, fecha: "2026-03-20", anticipo_ref: "ANT-1" }),
    s({ id: "CMP-2", tipo: "comprobacion", status: "solicitado", monto: 1500, fecha: "2026-04-02", anticipo_ref: "ANT-1" }),
    s({ id: "CMP-3", tipo: "comprobacion", status: "rechazado", monto: 900, fecha: "2026-04-03", anticipo_ref: "ANT-1" }),
    s({ id: "CIE-1", tipo: "comprobacion", status: "liberado", monto: 1000, fecha: "2026-04-10", anticipo_ref: "ANT-1", notas: "CIERRE_DEPOSITO · Ref 1" }),
    s({ id: "ANT-2", tipo: "anticipo", status: "autorizado", monto: 7000, saldo_pendiente: 7000, fecha: "2026-05-01" }), // aún no se paga
    s({ id: "REM-1", tipo: "reembolso", status: "comprobado", monto: 320, fecha: "2026-02-01" }),
  ]
  it("ordena los movimientos, lleva el saldo y separa comprobado, reintegrado y en revisión", () => {
    const ec = estadoDeCuenta(sols, { "ANT-1": "2026-03-05T12:00:00Z" })
    expect(ec.movimientos.map(m => [m.folio, m.tipo, m.cargo, m.abono, m.saldo])).toEqual([
      ["SI-1", "Saldo inicial", 5000, 0, 5000],
      ["ANT-1", "Anticipo", 10000, 0, 15000],
      ["CMP-1", "Comprobación", 0, 4000, 11000],
      ["CMP-2", "Comprobación", 0, 1500, 9500],
      ["CIE-1", "Reintegro", 0, 1000, 8500],
    ])
    expect(ec.movimientos[1].fecha).toBe("2026-03-05T12:00:00Z") // fecha en que tesorería lo pagó
    expect(ec).toMatchObject({ entregado: 15000, comprobado: 4000, reintegrado: 1000, enRevision: 1500, saldo: 8500, saldoSistema: 8500 })
    expect(ec.movimientos.find(m => m.folio === "CMP-2")!.estado).toBe("En revisión (gerente)")
    expect(ec.reembolsos).toEqual({ n: 1, monto: 320 })
  })
  it("sin anticipos pagados no hay movimientos", () => {
    expect(estadoDeCuenta([sols[6], sols[7]])).toMatchObject({ movimientos: [], saldo: 0, entregado: 0 })
  })
  it("el saldo de un anticipo se recalcula con sus comprobaciones no rechazadas", () => {
    expect(saldoDeAnticipo(10000, [{ monto: 4000, status: "liberado" }, { monto: 900, status: "rechazado" }])).toEqual({ saldo: 6000, status: "parcial" })
    expect(saldoDeAnticipo(10000, [{ monto: 900, status: "rechazado" }])).toEqual({ saldo: 10000, status: "liberado" })
    expect(saldoDeAnticipo(10000, [{ monto: 6000, status: "solicitado" }, { monto: 4000.004, status: "validado" }])).toEqual({ saldo: 0, status: "comprobado" })
  })
})

describe("tiempos del flujo", () => {
  const e = (solicitud_id: string, accion: string, usuario_id: string, ts: string, detalle = "") => ({ solicitud_id, accion, usuario_id, ts, detalle })
  const bit = [
    e("A", "solicitado", "ana", "2026-06-01T10:00:00Z"), e("A", "autorizado", "gema", "2026-06-02T10:00:00Z"),
    e("A", "validado", "adm", "2026-06-05T10:00:00Z"), e("A", "liberado", "tere", "2026-06-05T16:00:00Z", "Liberado por tesorería"),
    // B se devolvió y se reenvió: cuenta la última vuelta
    e("B", "solicitado", "luis", "2026-06-01T00:00:00Z"), e("B", "devuelto", "gema", "2026-06-03T00:00:00Z"),
    e("B", "solicitado", "luis", "2026-06-10T00:00:00Z"), e("B", "autorizado", "gema", "2026-06-13T00:00:00Z"),
    // C: saldo inicial, sin flujo
    e("C", "liberado", "adm", "2026-06-01T00:00:00Z", "Saldo inicial cargado por Admin"),
  ]
  it("mide cada tramo con la última vuelta y no cuenta los saldos iniciales", () => {
    const t = tramosDelFlujo(bit)
    expect(t.map(x => [x.solicitudId, x.etapa, x.dias, x.quien])).toEqual([
      ["A", "gerente", 1, "gema"], ["A", "administracion", 3, "adm"], ["A", "tesoreria", 0.25, "tere"], ["B", "gerente", 3, "gema"],
    ])
    expect(resumenPorEtapa(t).map(r => [r.etapa, r.n, r.promedio, r.maximo])).toEqual([["gerente", 2, 2, 3], ["administracion", 1, 3, 3], ["tesoreria", 1, 0.25, 0.25]])
    expect(resumenPorPersona(t)[0]).toMatchObject({ quien: "adm", promedio: 3 })
  })
  it("muestra los tiempos cortos en horas o minutos", () => {
    expect([fmtDuracion(12.4), fmtDuracion(1.5), fmtDuracion(0.25), fmtDuracion(0.01)]).toEqual(["12 d", "1.5 d", "6.0 h", "14 min"])
  })
})

describe("correcciones de cuenta", () => {
  it("separa comprobante, cuenta original y cuenta corregida de la línea de bitácora", () => {
    const c = leerCorreccion({ solicitud_id: "REE-1", accion: "cuenta_corregida", usuario_id: "adm", ts: "2026-06-01T00:00:00Z",
      detalle: "Restaurante La Hacienda SA de CV ($1,240.50): de 6121000001 Alimentos y consumos en viaje a 6121000002 Hospedaje" })
    expect(c).toMatchObject({ emisor: "Restaurante La Hacienda SA de CV", de: "6121000001 Alimentos y consumos en viaje", a: "6121000002 Hospedaje", por: "adm" })
    expect(leerCorreccion({ solicitud_id: "X", accion: "cuenta_corregida", usuario_id: "a", ts: "t", detalle: "texto libre" })).toMatchObject({ de: "", a: "", detalle: "texto libre" })
  })
})
