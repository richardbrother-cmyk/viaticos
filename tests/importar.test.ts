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
    expect(u("1003")).toMatchObject({ id: "usuario", nombre: "Úrsula Usuario Pérez", centro_id: "CB-200", clabe: "012180001234567895", gerente_id: null, rol: "usuario" })
    expect(u("9001")).toMatchObject({ id: "contador", rol: "contador" })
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
