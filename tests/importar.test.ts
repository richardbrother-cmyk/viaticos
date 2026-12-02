import { describe, it, expect, beforeEach } from "vitest"
import { despachar, soloLectura } from "../server/core/actions"
import { MemoryStore, datosDemo, plataformaDemo } from "../server/mock/memory"
import { aCSV, leerCSV, normalizarEncabezado } from "../src/lib/csv"

let store: MemoryStore, quien = "admin@demo.test"
const importar = (filas: any[], aplicar = false) => {
  const [r] = despachar(plataformaDemo({ store, email: () => quien }), [{ fn: "importarUsuarios", args: { filas, aplicar } }])
  if (r.error) throw new Error(r.error)
  return r.data
}
const u = (numero: string) => store.rows("usuarios").find(x => x.numero_empleado === numero)
beforeEach(() => { store = new MemoryStore(datosDemo()); quien = "admin@demo.test" })

describe("carga masiva de usuarios", () => {
  const lote = [
    { numero_empleado: "0501", nombre: "María Jefa", correo: "Maria.Jefa@zapata.com.mx", rol: "gerente", centro: "cb-100", division: "4105", clabe: "012180001234567895", banco: "BBVA" },
    { numero_empleado: "0502", nombre: "Juan Vendedor", correo: "juan@zapata.com.mx", centro: "CB-100", gerente_numero_empleado: "0501", acceso_polizas: "sí" },
    { numero_empleado: "0503", nombre: "Pedro Chofer", centro: "CB-200", gerente_numero_empleado: "0501", administrado_por_numero_empleado: "0502" },
  ]

  it("la revisión no escribe nada y dice qué pasaría", () => {
    const antes = store.rows("usuarios").length
    expect(importar(lote)).toMatchObject({ ok: true, aplicado: false, total: 3, nuevos: 3, actualizados: 0, errores: [] })
    expect(store.rows("usuarios")).toHaveLength(antes)
    expect(soloLectura([{ fn: "importarUsuarios", args: { filas: lote } }])).toBe(true)
    expect(soloLectura([{ fn: "importarUsuarios", args: { filas: lote, aplicar: true } }])).toBe(false)
  })

  it("crea a todos resolviendo gerente y administrador por número de empleado dentro del mismo archivo", () => {
    expect(importar(lote, true)).toMatchObject({ ok: true, aplicado: true, nuevos: 3 })
    const [maria, juan, pedro] = ["0501", "0502", "0503"].map(u) as any[]
    expect(maria).toMatchObject({ nombre: "María Jefa", correo: "maria.jefa@zapata.com.mx", rol: "gerente", centro_id: "CB-100", clabe: "012180001234567895", iniciales: "MJ", activo: true })
    expect(juan).toMatchObject({ rol: "usuario", gerente_id: maria.id, acceso_polizas: true })
    expect(pedro).toMatchObject({ correo: null, gerente_id: maria.id, administrado_por: juan.id, rol: "usuario" })
    quien = "juan@zapata.com.mx" // ya puede entrar y administra a Pedro
    const [b] = despachar(plataformaDemo({ store, email: () => quien }), [{ fn: "boot" }])
    expect(b.data.administrados.map((a: any) => a.nombre)).toEqual(["Pedro Chofer"])
  })

  it("actualiza por número de empleado, o por correo a quien aún no tiene número, sin duplicar ni borrar lo que no viene", () => {
    const total = store.rows("usuarios").length
    const i = store.rows("usuarios").findIndex(x => x.id === "contador")
    store.update("usuarios", [{ idx: i, fila: { ...store.rows("usuarios")[i], numero_empleado: null } }])
    const r = importar([
      { numero_empleado: "1003", nombre: "Úrsula Usuario Pérez", correo: "usuario@demo.test", centro: "CB-200" }, // existe con 1003
      { numero_empleado: "9001", nombre: "Conrado Contador", correo: "contador@demo.test", rol: "contador", centro: "CB-100" }, // existe sin número
    ], true)
    expect(r).toMatchObject({ aplicado: true, nuevos: 0, actualizados: 2 })
    expect(store.rows("usuarios")).toHaveLength(total)
    expect(u("1003")).toMatchObject({ id: "usuario", nombre: "Úrsula Usuario Pérez", centro_id: "CB-200", clabe: "012180001234567895", gerente_id: "gerente", rol: "usuario" })
    expect(u("9001")).toMatchObject({ id: "contador", rol: "contador" })
  })

  it("una columna de gerente vacía conserva el gerente que ya tenía; un guion lo quita", () => {
    const fila = { numero_empleado: "1003", nombre: "Úrsula Usuario", correo: "usuario@demo.test", centro: "CB-100" }
    importar([fila], true)
    expect(u("1003")!.gerente_id).toBe("gerente") // no venía la columna: se conserva
    importar([{ ...fila, gerente_numero_empleado: "" }], true)
    expect(u("1003")!.gerente_id).toBe("gerente") // vacía: se conserva
    importar([{ ...fila, gerente_numero_empleado: "1001" }], true)
    expect(u("1003")!.gerente_id).toBe("admin")   // con número: se cambia
    importar([{ ...fila, gerente_numero_empleado: "-" }], true)
    expect(u("1003")!.gerente_id).toBeNull()        // guion: se quita
  })

  it("con un solo error no se guarda ninguna fila, y cada problema dice su fila del archivo", () => {
    const antes = JSON.stringify(store.rows("usuarios"))
    const r = importar([
      lote[0],
      { numero_empleado: "0501", nombre: "Repetido", correo: "otro@zapata.com.mx", centro: "CB-100" },
      { numero_empleado: "0600", nombre: "", correo: "no-es-correo", rol: "jefe", centro: "CB-999", gerente_numero_empleado: "7777", clabe: "1.2345E+17", activo: "quizá" },
      { numero_empleado: "0601", nombre: "Sin Correo", centro: "CB-100" },
      { numero_empleado: "0602", nombre: "Correo Ajeno", correo: "gerente@demo.test", centro: "CB-100" },
      { numero_empleado: "0603", nombre: "Mal Administrado", centro: "CB-100", administrado_por_numero_empleado: "1006" }, // 1006 es Óscar, sin correo
    ], true)
    expect(r.ok).toBe(false); expect(r.aplicado).toBe(false)
    expect(JSON.stringify(store.rows("usuarios"))).toBe(antes)
    const de = (fila: number) => r.errores.filter((e: any) => e.fila === fila).map((e: any) => e.mensaje).join(" | ")
    expect(de(3)).toMatch(/0501 está repetido/)
    expect(de(4)).toMatch(/Falta el nombre/); expect(de(4)).toMatch(/no es válido/); expect(de(4)).toMatch(/Rol "jefe"/)
    expect(de(4)).toMatch(/No existe el centro "CB-999"/); expect(de(4)).toMatch(/7777 indicado como gerente/)
    expect(de(4)).toMatch(/notación científica/); expect(de(4)).toMatch(/activo debe ser/)
    expect(de(5)).toMatch(/Falta el correo/)
    expect(de(6)).toMatch(/ya lo usa otra persona/)
    expect(de(7)).toMatch(/debe tener correo/)
  })

  it("solo administración carga, y quien carga no puede quitarse el acceso", () => {
    expect(importar([{ numero_empleado: "1001", nombre: "Andrea Administradora", correo: "admin@demo.test", rol: "usuario", centro: "CB-100" }]).errores[0].mensaje).toMatch(/quitarte el rol admin/)
    quien = "gerente@demo.test"
    expect(() => importar(lote)).toThrow(/Solo administración/)
  })
})

describe("carga de saldos iniciales", () => {
  const saldos = (filas: any[], aplicar = false) => {
    const [r] = despachar(plataformaDemo({ store, email: () => quien }), [{ fn: "importarSaldos", args: { filas, aplicar } }])
    if (r.error) throw new Error(r.error)
    return r.data
  }
  const q = (args: any) => despachar(plataformaDemo({ store, email: () => quien }), [{ fn: "q", args: { filters: [], ...args } }])[0].data

  it("crea anticipos ya liberados con su saldo, bitácora y aviso, sin pasar por autorización", () => {
    const r = saldos([
      { numero_empleado: "1002", saldo_pendiente: "$8,500.00", fecha: "15/10/2026", concepto: "Anticipo viaje a Monterrey", referencia: "ANT-0981" },
      { numero_empleado: "1002", saldo_pendiente: "1200.5", fecha: "2026-11-03", referencia: "ANT-1002" },
      { numero_empleado: "1006", saldo_pendiente: "3000" }, // Óscar, sin correo: lo administra Teresa
    ], true)
    expect(r).toMatchObject({ ok: true, aplicado: true, nuevos: 3 })
    const si = store.rows("solicitudes").filter(s => s.origen === "saldo_inicial")
    expect(si.map(s => s.id)).toEqual(["SI-2026-0001", "SI-2026-0002", "SI-2026-0003"])
    expect(si[0]).toMatchObject({ tipo: "anticipo", status: "liberado", usuario_id: "gerente", monto: 8500, saldo_pendiente: 8500, concepto: "Anticipo viaje a Monterrey", capturado_por: "admin", centro_id: "CB-100" })
    expect(String(si[0].fecha).slice(0, 10)).toBe("2026-10-15")
    expect(si[1]).toMatchObject({ monto: 1200.5, concepto: "Saldo inicial de anticipo" })
    expect(store.rows("bitacora").at(-3)).toMatchObject({ solicitud_id: "SI-2026-0001", accion: "liberado", usuario_id: "admin", detalle: "Saldo inicial cargado por Andrea Administradora · Ref: ANT-0981" })
    expect(store.rows("notificaciones").slice(-3).map(n => [n.usuario_id, n.titulo])).toEqual([
      ["gerente", "Tienes un saldo de anticipo por comprobar"], ["gerente", "Tienes un saldo de anticipo por comprobar"],
      ["tesoreria", "Óscar López: Tienes un saldo de anticipo por comprobar"]])

    // El dueño lo ve listo para comprobar, y no puede pedir otro anticipo hasta hacerlo
    quien = "gerente@demo.test"
    const porComprobar = q({ table: "solicitudes", op: "select", select: "id,saldo_pendiente", filters: [{ col: "usuario_id", op: "eq", val: "gerente" }, { col: "tipo", op: "eq", val: "anticipo" }, { col: "status", op: "in", val: ["liberado", "parcial"] }, { col: "saldo_pendiente", op: "gt", val: 0 }] })
    expect(porComprobar.data).toHaveLength(2)
    expect(q({ table: "solicitudes", op: "insert", values: { id: "ANT-N", tipo: "anticipo", concepto: "x", monto: 1, status: "solicitado", usuario_id: "gerente" } }).error.message).toMatch(/SI-2026-0001, SI-2026-0002 siguen sin comprobar/)
    // una segunda carga continúa el consecutivo
    quien = "admin@demo.test"
    saldos([{ numero_empleado: "1004", saldo_pendiente: "10" }], true)
    expect(store.rows("solicitudes").at(-1)!.id).toBe("SI-2026-0004")
  })

  it("no carga dos veces el mismo saldo y reporta cada problema sin guardar nada", () => {
    saldos([{ numero_empleado: "1002", saldo_pendiente: "500", fecha: "2026-11-01", referencia: "A-1" }, { numero_empleado: "1003", saldo_pendiente: "700", fecha: "2026-11-02" }], true)
    const antes = store.rows("solicitudes").length
    const r = saldos([
      { numero_empleado: "1002", saldo_pendiente: "999", referencia: "a-1" },          // misma referencia
      { numero_empleado: "1003", saldo_pendiente: "700.00", fecha: "02/11/2026" },      // mismo importe y fecha, sin referencia
      { numero_empleado: "9999", saldo_pendiente: "100" },
      { numero_empleado: "1004", saldo_pendiente: "-50", fecha: "31/02/2026" },
      { numero_empleado: "1004", saldo_pendiente: "mil" },
      { numero_empleado: "1004", saldo_pendiente: "100", fecha: "2099-01-01" },
      { numero_empleado: "1004", saldo_pendiente: "100", referencia: "B-1" }, { numero_empleado: "1004", saldo_pendiente: "200", referencia: "B-1" },
    ], true)
    expect(r.ok).toBe(false); expect(store.rows("solicitudes")).toHaveLength(antes)
    const de = (fila: number) => r.errores.filter((e: any) => e.fila === fila).map((e: any) => e.mensaje).join(" | ")
    expect(de(2)).toMatch(/referencia "a-1".*ya está cargado/)
    expect(de(3)).toMatch(/Ya hay un saldo inicial de 1003/)
    expect(de(4)).toMatch(/No existe un usuario con el número de empleado 9999/)
    expect(de(5)).toMatch(/no es un importe válido/); expect(de(5)).toMatch(/fecha "31\/02\/2026" no es válida/)
    expect(de(6)).toMatch(/no es un importe válido/)
    expect(de(7)).toMatch(/no puede ser futura/)
    expect(de(9)).toMatch(/viene repetido/)
    quien = "tesoreria@demo.test"
    expect(() => saldos([{ numero_empleado: "1004", saldo_pendiente: "1" }])).toThrow(/Solo administración/)
  })
})

describe("CSV", () => {
  it("lee comas, punto y coma, comillas, saltos dentro de celdas y celdas forzadas a texto de Excel", () => {
    expect(leerCSV('﻿Número de empleado,Nombre\r\n="0042","Pérez, ""Pepe"""\r\n\r\n7,"dos\nlíneas"\r\n')).toEqual([["Número de empleado", "Nombre"], ["0042", 'Pérez, "Pepe"'], ["7", "dos\nlíneas"]])
    expect(leerCSV("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]])
    expect(normalizarEncabezado(" Número de Empleado ")).toBe("numero_de_empleado")
  })
  it("lo que exporta se vuelve a leer igual, conservando ceros y la CLABE", () => {
    const filas = [["numero_empleado", "nombre", "clabe"], ["0042", 'Ana "La Jefa", S.A.', "012180001234567895"]]
    const csv = aCSV(filas, [0, 2])
    expect(csv).toContain('"=""0042"""')
    expect(leerCSV(csv)).toEqual(filas)
  })
})
