import { describe, it, expect } from "vitest"
import { estadoDeCuenta, saldoDeAnticipo } from "../src/lib/estadoCuenta"
import { tramosDelFlujo, resumenPorEtapa, resumenPorPersona, fmtDuracion, leerCorreccion, pendientesPorResponsable, leerRechazo } from "../src/lib/reportesFlujo"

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

describe("pendientes por responsable", () => {
  const usuarios = [
    { id: "ana", nombre: "Ana", rol: "usuario", gerente_id: "gema", division: "4105" },
    { id: "luis", nombre: "Luis", rol: "usuario", gerente_id: null, division: "4106" },
    { id: "oscar", nombre: "Óscar", rol: "usuario", gerente_id: "liz", division: "4105", administrado_por: "liz" },
    { id: "baja", nombre: "De baja", rol: "usuario", gerente_id: "exg", division: "4105" },
    { id: "gema", nombre: "Gema", rol: "gerente" }, { id: "liz", nombre: "Liz", rol: "gerente" }, { id: "exg", nombre: "Ex gerente", rol: "gerente", activo: false },
    { id: "adm1", nombre: "Admin 4105", rol: "admin", divisiones_admin: "4105" }, { id: "adm2", nombre: "Admin 4106", rol: "admin", divisiones_admin: "4106,4111" },
    { id: "t1", nombre: "Tere", rol: "tesoreria" }, { id: "t2", nombre: "Tomás", rol: "tesoreria" },
  ]
  const sol = (id: string, status: string, usuario_id: string) => ({ id, tipo: "anticipo", status, monto: 100, usuario_id, fecha: "2026-06-01T00:00:00Z" })
  const ahora = new Date("2026-06-11T00:00:00Z").getTime()
  const r = pendientesPorResponsable([
    sol("S1", "solicitado", "ana"), sol("S2", "solicitado", "luis"), sol("S3", "solicitado", "oscar"), sol("S4", "solicitado", "baja"),
    sol("S5", "autorizado", "ana"), sol("S6", "autorizado", "luis"), sol("S7", "validado", "ana"), sol("S8", "devuelto", "ana"), sol("S9", "devuelto", "oscar"),
    sol("S10", "liberado", "ana"), sol("S11", "rechazado", "ana"),
  ], usuarios, { S5: "2026-06-09T00:00:00Z" }, ahora)
  const de = (id: string) => r.find(x => x.solicitud.id === id)!
  it("asigna cada solicitud detenida a quien le toca moverla", () => {
    expect(r.map(x => x.solicitud.id).sort()).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]) // pagadas y rechazadas no esperan a nadie
    expect(de("S1").responsables).toEqual(["gema"])            // su gerente
    expect(de("S2").responsables).toEqual(["adm2"])            // sin gerente: administración de su división
    expect(de("S3").responsables).toEqual(["adm1"])            // su gerente es quien captura por él: pasa a administración
    expect(de("S4").responsables).toEqual(["adm1"])            // gerente desactivado
    expect(de("S5").responsables).toEqual(["adm1"]); expect(de("S6").responsables).toEqual(["adm2"])
    expect(de("S7").responsables).toEqual(["t1", "t2"])
    expect(de("S8").responsables).toEqual(["ana"]); expect(de("S9").responsables).toEqual(["liz"]) // devuelta: la corrige quien captura
  })
  it("cuenta la espera desde el último movimiento y pone primero la más antigua", () => {
    expect(de("S1").dias).toBe(10); expect(de("S5").dias).toBe(2)
    expect(r.at(-1)!.solicitud.id).toBe("S5")
  })
})

describe("rechazos", () => {
  it("separa el motivo del texto de bitácora", () => {
    const e = (accion: string, detalle: string) => leerRechazo({ solicitud_id: "X", accion, usuario_id: "g", ts: "t", detalle })
    expect(e("rechazado", "Rechazado: Falta el XML de la factura")).toMatchObject({ tipo: "Rechazada", motivo: "Falta el XML de la factura" })
    expect(e("devuelto", "Devuelto para corrección por admin: cuenta equivocada · capturado por Liz")).toMatchObject({ tipo: "Devuelta", motivo: "cuenta equivocada" })
  })
})

import { comparar, excesos, calidad, claseDe, esNoDeducible, ES_GASTO, type LineaGasto } from "../src/lib/gasto"

describe("reportes de gasto", () => {
  const l = (o: Partial<LineaGasto>): LineaGasto => ({ solicitudId: "S", usuarioId: "ana", fecha: "2026-06-10T12:00:00Z", division: "4105", centro: "C1", cuenta: "6101", nombreCuenta: "Alimentos", total: 100, uuid: "A1B2C3D4-0000-4000-8000-000000000001", emisor: "X", satEstado: null, conArchivo: true, ...o })

  it("solo cuenta como gasto lo ya pagado o aplicado, sin los cierres", () => {
    expect(ES_GASTO({ tipo: "comprobacion", status: "liberado" })).toBe(true)
    expect(ES_GASTO({ tipo: "reembolso", status: "comprobado" })).toBe(true)
    expect(ES_GASTO({ tipo: "reembolso", status: "autorizado" })).toBe(false)
    expect(ES_GASTO({ tipo: "anticipo", status: "liberado" })).toBe(false)
    expect(ES_GASTO({ tipo: "comprobacion", status: "liberado", notas: "CIERRE_DEPOSITO · Ref 1" })).toBe(false)
  })

  it("compara dos periodos por cuenta, empleado o división, y no inventa porcentaje sin base", () => {
    const actual = [l({ total: 300 }), l({ total: 200, cuenta: "6102", usuarioId: "luis", division: "4106" }), l({ total: 50, cuenta: "6103" })]
    const anterior = [l({ total: 200 }), l({ total: 400, cuenta: "6104" })]
    expect(comparar(actual, anterior, "cuenta").map(f => [f.clave, f.actual, f.anterior, f.diferencia, f.variacion])).toEqual([
      ["6101", 300, 200, 100, 0.5], ["6102", 200, 0, 200, null], ["6103", 50, 0, 50, null], ["6104", 0, 400, -400, -1]])
    expect(comparar(actual, anterior, "usuario").map(f => [f.clave, f.actual, f.anterior])).toEqual([["ana", 350, 600], ["luis", 200, 0]])
    expect(comparar(actual, anterior, "division").map(f => [f.clave, f.actual])).toEqual([["4105", 350], ["4106", 200]])
  })

  it("detecta excesos por solicitud y por día, respetando cuenta y rol", () => {
    const lineas = [
      l({ solicitudId: "S1", total: 900 }), l({ solicitudId: "S1", total: 700 }),                       // 1,600 en una solicitud
      l({ solicitudId: "S2", total: 1200, fecha: "2026-06-11T09:00:00Z" }), l({ solicitudId: "S3", total: 1400, fecha: "2026-06-11T18:00:00Z" }), // 2,600 el mismo día
      l({ solicitudId: "S4", total: 5000, cuenta: "6102" }),                                            // otra cuenta
      l({ solicitudId: "S5", total: 9000, usuarioId: "jefe" }),                                         // otro rol
    ]
    const limites = [{ id: "1", nombre: "Alimentos", cuenta: "6101", limite_monto: 1500, limite_diario: 2500, aplica_rol: "usuario" }, { id: "2", nombre: "Apagado", cuenta: null, limite_monto: 1, limite_diario: null, aplica_rol: null, activo: false }]
    const r = excesos(lineas, limites, id => (id === "jefe" ? "gerente" : "usuario"))
    expect(r.map(e => [e.tipo, e.referencia, e.gastado, e.permitido, e.exceso])).toEqual([["Por solicitud", "S1", 1600, 1500, 100], ["Por día", "2026-06-11", 2600, 2500, 100]])
    expect(esNoDeducible("Gastos no deducibles")).toBe(true); expect(esNoDeducible("Hospedaje")).toBe(false)
  })

  it("clasifica los comprobantes y resume su validación ante el SAT", () => {
    expect([claseDe({ uuid: "A1B2C3D4-0000-4000-8000-000000000001" }), claseDe({ uuid: "OCR-17" }), claseDe({ uuid: "IMG-17" }), claseDe({ uuid: "PDF-17" }), claseDe({ uuid: "SIN-UUID-1" }), claseDe({ uuid: "" })])
      .toEqual(["Factura (XML)", "Ticket o foto", "Ticket o foto", "PDF sin XML", "Sin folio fiscal", "Sin folio fiscal"])
    const c = calidad([l({ total: 600, satEstado: "Vigente" }), l({ total: 200, satEstado: "Cancelado" }), l({ total: 100 }), l({ total: 100, uuid: "OCR-1", conArchivo: false })])
    expect(c.total).toBe(1000); expect(c.conFactura).toBe(0.9)
    expect(c.porClase.map(x => [x.clase, x.n, x.importe])).toEqual([["Factura (XML)", 3, 900], ["Ticket o foto", 1, 100], ["PDF sin XML", 0, 0], ["Sin folio fiscal", 0, 0]])
    expect(c.sat).toEqual({ vigentes: 1, canceladas: 1, noEncontradas: 0, sinValidar: 1 })
    expect(c.sinArchivo).toBe(1); expect(c.problemas).toHaveLength(1)
  })
})
