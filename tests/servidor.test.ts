import { describe, it, expect, beforeEach } from "vitest"
import { despachar, soloLectura, type Peticion } from "../server/core/actions"
import { parseSelect } from "../server/core/engine"
import { MemoryStore, datosDemo, plataformaDemo, type Correo } from "../server/mock/memory"
import { SheetsStore } from "../server/gas/sheets"
import { recordatoriosAnticipos, recordatoriosPendientes, recordatoriosPolizas, tocaAvisoPolizas } from "../server/core/recordatorios"
import { LibroFalso } from "./hoja-falsa"

let store: MemoryStore, correos: Correo[], quien: string, archivos: Record<string, any>
const como = (id: string) => { quien = id ? `${id}@demo.test` : "" }
const llamar = (fn: string, args?: any) => {
  const [r] = despachar(plataformaDemo({ store, email: () => quien, correos, archivos }), [{ fn, args }])
  if (r.error) throw new Error(r.error)
  return r.data
}
const q = (c: any) => llamar("q", { filters: [], ...c })
const eq = (col: string, val: any) => ({ col, op: "eq", val })

beforeEach(() => { store = new MemoryStore(datosDemo()); correos = []; archivos = {}; como("usuario") })

describe("sesión", () => {
  it("identifica al usuario por su correo de Google", () => {
    expect(llamar("boot").usuario.nombre).toBe("Úrsula Usuario")
    quien = "USUARIO@Demo.Test"
    expect(llamar("boot").usuario.id).toBe("usuario")
  })
  it("no deja entrar a quien no está dado de alta, está inactivo o no trae correo", () => {
    quien = "extraño@otro.com"
    expect(llamar("boot")).toMatchObject({ usuario: null, motivo: "sin_alta" })
    expect(q({ table: "solicitudes", op: "select" }).error.message).toMatch(/Sesión/)
    quien = ""
    expect(llamar("boot").motivo).toBe("sin_correo")
    como("admin"); q({ table: "usuarios", op: "update", values: { activo: false }, filters: [eq("id", "usuario")] })
    como("usuario"); expect(llamar("boot").usuario).toBeNull()
  })
})

describe("consultas", () => {
  it("interpreta select con tablas anidadas, alias y pistas", () => {
    const s = parseSelect("*, cfdi:comprobantes_cfdi(id, uuid), actor:usuarios!usuario_id(nombre), solicitudes!inner(status)")
    expect(s.cols).toBe("*")
    expect(s.embeds.map(e => [e.nombre, e.tabla, e.fk, e.inner])).toEqual([
      ["cfdi", "comprobantes_cfdi", undefined, false], ["actor", "usuarios", "usuario_id", false], ["solicitudes", "solicitudes", undefined, true]])
  })
  it("anida hijos y padres, filtra, ordena y limita", () => {
    como("admin")
    const r = q({ table: "solicitudes", op: "select", select: "id, monto, cfdi:comprobantes_cfdi(uuid,total), quien:usuarios!usuario_id(nombre)",
      filters: [{ col: "status", op: "in", val: ["liberado", "parcial"] }, { col: "monto", op: "gt", val: 5000 }], order: [{ col: "monto", asc: false }] })
    expect(r.error).toBeNull()
    expect(r.data.map((x: any) => x.id)).toEqual(["ANT-2026-1005", "ANT-2026-1006"])
    expect(r.data[0]).toEqual({ id: "ANT-2026-1005", monto: 9000, cfdi: [], quien: { nombre: "Úrsula Usuario" } })
    const una = q({ table: "solicitudes", op: "select", select: "*, cfdi:comprobantes_cfdi(*)", filters: [eq("id", "COM-2026-1007")], single: "single" })
    expect(una.data.cfdi).toHaveLength(2)
    expect(q({ table: "solicitudes", op: "select", filters: [eq("id", "NO-EXISTE")], single: "single" }).error.code).toBe("PGRST116")
    expect(q({ table: "solicitudes", op: "select", filters: [eq("id", "NO-EXISTE")], single: "maybe" })).toEqual({ data: null, error: null })
    expect(q({ table: "solicitudes", op: "select", limit: 2 }).data).toHaveLength(2)
  })
  it("soporta not, like e !inner con filtro sobre la tabla anidada", () => {
    como("admin")
    const sinExcluidas = q({ table: "solicitudes", op: "select", select: "id", filters: [{ col: "status", op: "in", val: '("solicitado","rechazado")', neg: true }] })
    expect(sinExcluidas.data.map((x: any) => x.id)).not.toContain("ANT-2026-1001")
    const conUuid = q({ table: "comprobantes_cfdi", op: "select", select: "uuid", filters: [{ col: "uuid", op: "like", val: "SIN-UUID%", neg: true }] })
    expect(conUuid.data).toHaveLength(3)
    const vivas = q({ table: "comprobantes_cfdi", op: "select", select: "uuid, solicitudes!inner(status)", filters: [{ col: "solicitudes.status", op: "eq", val: "rechazado", neg: true }] })
    expect(vivas.data.map((x: any) => x.solicitudes.status)).not.toContain("rechazado")
    expect(vivas.data).toHaveLength(3)
  })
  it("rechaza tablas internas o inexistentes", () => {
    como("admin")
    expect(q({ table: "archivos", op: "select" }).error).toBeTruthy()
    expect(q({ table: "otra", op: "select" }).error).toBeTruthy()
  })
})

describe("reglas de acceso (equivalentes al RLS original)", () => {
  const ids = () => q({ table: "solicitudes", op: "select", select: "id" }).data.map((x: any) => x.id)
  it("cada rol ve solo las solicitudes que le tocan", () => {
    expect(ids().sort()).toEqual(["ANT-2026-1001", "ANT-2026-1004", "ANT-2026-1005", "REE-2026-1008"])
    como("gerente"); expect(ids()).toHaveLength(8) // todo su equipo
    como("tesoreria"); expect(ids()).toHaveLength(8)
    como("contador"); expect(ids()).toHaveLength(8)
  })
  it("comprobantes, bitácora y notificaciones siguen a la solicitud o al dueño", () => {
    expect(q({ table: "comprobantes_cfdi", op: "select" }).data.map((x: any) => x.id)).toEqual(["cf-4"])
    expect(q({ table: "bitacora", op: "select", filters: [eq("solicitud_id", "ANT-2026-1003")] }).data).toEqual([])
    expect(q({ table: "notificaciones", op: "select" }).data).toHaveLength(2)
    como("colaborador"); expect(q({ table: "notificaciones", op: "select" }).data).toHaveLength(0)
  })
  it("oculta banco y CLABE de otras personas a quien no paga ni contabiliza", () => {
    como("colaborador")
    const u = q({ table: "usuarios", op: "select", filters: [eq("id", "usuario")], single: "single" }).data
    expect(u.nombre).toBe("Úrsula Usuario"); expect(u.clabe).toBeNull()
    expect(q({ table: "usuarios", op: "select", filters: [eq("id", "colaborador")], single: "single" }).data.clabe).toBe("002180700123456784")
    como("tesoreria")
    expect(q({ table: "usuarios", op: "select", filters: [eq("id", "usuario")], single: "single" }).data.clabe).toBe("012180001234567895")
  })
  it("solo se crean solicitudes propias y en estado solicitado", () => {
    const base = { id: "ANT-X", tipo: "reembolso", concepto: "x", monto: 100, status: "solicitado", usuario_id: "usuario" }
    expect(q({ table: "solicitudes", op: "insert", values: base }).error).toBeNull()
    expect(q({ table: "solicitudes", op: "insert", values: base }).error.message).toMatch(/duplicate/)
    expect(q({ table: "solicitudes", op: "insert", values: { ...base, id: "ANT-Y", usuario_id: "colaborador" } }).error).toBeTruthy()
    expect(q({ table: "solicitudes", op: "insert", values: { ...base, id: "ANT-Z", status: "liberado" } }).error).toBeTruthy()
  })
  it("el solicitante no puede aprobarse ni tocar solicitudes ajenas; el gerente sí autoriza a su equipo", () => {
    const aprobar = (id: string) => q({ table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", id)], returning: true })
    expect(aprobar("ANT-2026-1001").error).toBeTruthy()
    como("colaborador"); expect(aprobar("ANT-2026-1001").data).toEqual([]) // ni la ve
    como("contador"); expect(aprobar("ANT-2026-1001").data).toEqual([])   // solo lectura
    como("gerente"); expect(aprobar("ANT-2026-1001").data[0].status).toBe("autorizado")
    como("usuario") // sí puede corregir y reenviar lo suyo
    expect(q({ table: "solicitudes", op: "update", values: { status: "solicitado", motivo_rechazo: null }, filters: [eq("id", "REE-2026-1008")], returning: true }).data[0].status).toBe("solicitado")
  })
  it("un rechazo definitivo se puede reabrir: vuelve a corrección y su dueño ya puede editar los comprobantes", () => {
    const tocar = () => q({ table: "comprobantes_cfdi", op: "update", values: { observaciones: "corregido" }, filters: [eq("solicitud_id", "REE-2026-1008")], returning: true })
    expect(tocar().data || []).toEqual([]) // rechazada: cerrada para su dueño
    como("admin")
    expect(q({ table: "solicitudes", op: "update", values: { status: "devuelto" }, filters: [eq("id", "REE-2026-1008")], returning: true }).data[0].status).toBe("devuelto")
    como("usuario")
    expect(tocar().data[0].observaciones).toBe("corregido")
  })
  it("catálogos: escribe administración, borra solo admin; demo no asciende a nadie", () => {
    const nueva = { cuenta: "999", nombre: "Prueba", grupo: "X" }
    expect(q({ table: "cuentas_contables", op: "insert", values: nueva }).error).toBeTruthy()
    como("admin")
    expect(q({ table: "cuentas_contables", op: "insert", values: nueva }).error).toBeNull()
    expect(q({ table: "ajustes", op: "upsert", values: { clave: "dias_max_factura", valor: "45" } }).error).toBeNull()
    expect(q({ table: "ajustes", op: "upsert", values: { clave: "nuevo", valor: "1" } }).error).toBeNull()
    expect(store.rows("ajustes").map(a => a.valor)).toEqual(["10", "7", "20", "5", "45", "1"])
    q({ table: "usuarios", op: "update", values: { rol: "demo" }, filters: [eq("id", "contador")] })
    como("contador")
    expect(q({ table: "usuarios", op: "update", values: { rol: "admin" }, filters: [eq("id", "usuario")] }).error).toBeTruthy()
    expect(q({ table: "cuentas_contables", op: "delete", filters: [eq("cuenta", "999")], returning: true }).data).toEqual([])
    como("admin")
    expect(q({ table: "cuentas_contables", op: "delete", filters: [eq("cuenta", "999")], returning: true }).data).toHaveLength(1)
  })
  it("la bitácora queda a nombre de quien actúa y no se edita", () => {
    q({ table: "bitacora", op: "insert", values: { solicitud_id: "ANT-2026-1001", accion: "nota", usuario_id: "admin", detalle: "x" } })
    const b = store.rows("bitacora").at(-1)!
    expect(b.usuario_id).toBe("usuario"); expect(b.id).toBeTruthy(); expect(b.ts).toBeTruthy()
    como("admin")
    expect(q({ table: "bitacora", op: "update", values: { detalle: "y" }, filters: [eq("id", b.id)], returning: true }).data).toEqual([])
    expect(q({ table: "solicitudes", op: "update", values: { status: "x" } }).error.message).toMatch(/filtro/)
  })
})

describe("regla: no se pide otro anticipo con uno pagado sin comprobar", () => {
  const pedir = (id: string) => q({ table: "solicitudes", op: "insert", values: { id, tipo: "anticipo", concepto: "x", monto: 100, status: "solicitado", usuario_id: quien.split("@")[0] } })
  const comprobar = (id: string, ant: string, status = "solicitado") => store.insert("solicitudes", [{ id, tipo: "comprobacion", concepto: "c", usuario_id: "usuario", monto: 1, status, anticipo_ref: ant }])

  it("bloquea mientras el anticipo liberado no tenga comprobación en proceso, y lo dice con el folio", () => {
    const r = pedir("ANT-N1") // Úrsula tiene ANT-2026-1005 liberado con saldo
    expect(r.error.message).toMatch(/ANT-2026-1005 sigue sin comprobar/)
    expect(store.rows("solicitudes").some(s => s.id === "ANT-N1")).toBe(false)
    // un reembolso no se bloquea
    expect(q({ table: "solicitudes", op: "insert", values: { id: "REE-N1", tipo: "reembolso", concepto: "x", monto: 5, status: "solicitado", usuario_id: "usuario" } }).error).toBeNull()
  })
  it("deja pedirlo con la comprobación en proceso y vuelve a bloquear si queda saldo al terminar", () => {
    comprobar("CMP-1", "ANT-2026-1005")
    expect(pedir("ANT-N2").error).toBeNull()
    const i = store.rows("solicitudes").findIndex(s => s.id === "CMP-1")
    store.update("solicitudes", [{ idx: i, fila: { ...store.rows("solicitudes")[i], status: "liberado" } }])
    expect(pedir("ANT-N3").error.message).toMatch(/ANT-2026-1005/) // comprobación terminada, pero el anticipo sigue con saldo
  })
  it("una comprobación rechazada no cuenta; un anticipo ya comprobado o aún sin pagar no bloquea", () => {
    comprobar("CMP-2", "ANT-2026-1005", "rechazado")
    expect(pedir("ANT-N4").error).toBeTruthy()
    const i = store.rows("solicitudes").findIndex(s => s.id === "ANT-2026-1005")
    store.update("solicitudes", [{ idx: i, fila: { ...store.rows("solicitudes")[i], status: "comprobado", saldo_pendiente: 0 } }])
    expect(pedir("ANT-N5").error).toBeNull() // le quedan ANT-1001 (solicitado) y ANT-1004 (validado): aún no pagados
  })
  it("el anticipo de otra persona no me bloquea, y a ella la bloquea el suyo", () => {
    como("gerente"); expect(pedir("ANT-N6").error).toBeNull()
    como("colaborador"); expect(pedir("ANT-N7").error.message).toMatch(/ANT-2026-1006/) // parcial con saldo; su comprobación ya se liberó
  })
})

describe("usuarios sin correo administrados por otra persona", () => {
  // En los datos de ejemplo, Teresa (tesorería) captura los viáticos de Óscar, que no tiene correo
  const como_ = (fn: string, args: any, comoId?: string) => {
    const [r] = despachar(plataformaDemo({ store, email: () => quien, correos, archivos }), [{ fn, args, como: comoId }])
    if (r.error) throw new Error(r.error)
    return r.data
  }
  const qComo = (comoId: string | undefined, c: any) => como_("q", { filters: [], ...c }, comoId)
  const anticipo = (id: string) => ({ table: "solicitudes", op: "insert", values: { id, tipo: "anticipo", concepto: "Ruta foránea", monto: 900, status: "solicitado", usuario_id: "oscar", saldo_pendiente: 900 } })

  it("quien no tiene correo no puede entrar; su administradora lo ve en su sesión", () => {
    como("tesoreria")
    const b = llamar("boot")
    expect(b.real.id).toBe("tesoreria"); expect(b.usuario.id).toBe("tesoreria")
    expect(b.administrados).toEqual([{ id: "oscar", nombre: "Óscar López", iniciales: "ÓL" }])
    expect(como_("boot", {}, "oscar").usuario).toMatchObject({ id: "oscar", rol: "usuario" })
    como("usuario"); expect(llamar("boot").administrados).toEqual([])
  })
  it("solo quien lo administra puede actuar a su nombre", () => {
    como("usuario")
    expect(() => qComo("oscar", { table: "solicitudes", op: "select" })).toThrow(/No administras/)
    expect(como_("boot", {}, "oscar").usuario.id).toBe("usuario") // al arrancar se ignora y entra con su cuenta
    como("tesoreria")
    expect(() => qComo("gerente", { table: "solicitudes", op: "select" })).toThrow(/No administras/) // tiene correo: no es administrable
  })
  it("lo capturado queda a nombre del administrado, con registro de quién lo capturó", () => {
    como("tesoreria")
    expect(qComo("oscar", anticipo("ANT-OSC-1")).error).toBeNull()
    expect(qComo(undefined, anticipo("ANT-OSC-2")).error).toBeTruthy() // sin actuar como él no puede crearle solicitudes
    qComo("oscar", { table: "bitacora", op: "insert", values: { solicitud_id: "ANT-OSC-1", accion: "solicitado", detalle: "Anticipo creado" } })
    expect(store.rows("solicitudes").find(s => s.id === "ANT-OSC-1")).toMatchObject({ usuario_id: "oscar", capturado_por: "tesoreria" })
    expect(store.rows("bitacora").at(-1)).toMatchObject({ usuario_id: "oscar", detalle: "Anticipo creado · capturado por Teresa Tesorería" })
    // actuando como él ve solo lo suyo, con rol de usuario
    expect(qComo("oscar", { table: "solicitudes", op: "select", select: "id" }).data).toEqual([{ id: "ANT-OSC-1" }])
    expect(() => como_("adminUsuarios", { accion: "createUser", body: {} }, "oscar")).toThrow(/No autorizado/)
  })
  it("quien captura no puede autorizar ni validar esas solicitudes, aunque su rol se lo permitiera", () => {
    como("tesoreria"); qComo("oscar", anticipo("ANT-OSC-3"))
    const poner = (status: string) => q({ table: "solicitudes", op: "update", values: { status }, filters: [eq("id", "ANT-OSC-3")], returning: true })
    // la administradora pasa a ser además su gerente y administradora del sistema
    const i = store.rows("usuarios").findIndex(u => u.id === "oscar")
    store.update("usuarios", [{ idx: i, fila: { ...store.rows("usuarios")[i], gerente_id: "tesoreria" } }])
    const j = store.rows("usuarios").findIndex(u => u.id === "tesoreria")
    store.update("usuarios", [{ idx: j, fila: { ...store.rows("usuarios")[j], rol: "admin" } }])
    expect(poner("autorizado").error).toBeTruthy()
    expect(poner("validado").error).toBeTruthy()
    como("admin") // otra persona sí
    expect(poner("autorizado").data[0].status).toBe("autorizado")
  })
  it("sus avisos llegan a quien lo administra, en la app y por correo", () => {
    como("gerente")
    q({ table: "notificaciones", op: "insert", values: { usuario_id: "oscar", titulo: "Solicitud autorizada", cuerpo: "x", tipo: "aprobacion" } })
    expect(store.rows("notificaciones").at(-1)).toMatchObject({ usuario_id: "tesoreria", titulo: "Óscar López: Solicitud autorizada" })
    expect(llamar("avisar", { userIds: ["oscar"], title: "Pago liberado", body: "x" }).enviados).toBe(1)
    expect(correos[0]).toMatchObject({ to: "tesoreria@demo.test", subject: "Viáticos Zapata · Óscar López: Pago liberado" })
  })
  it("alta: sin correo exige administrador con correo; no se repite correo ni se administra a quien sí tiene", () => {
    como("admin")
    const alta = (body: any) => llamar("adminUsuarios", { accion: "createUser", body })
    expect(() => alta({ numero_empleado: "A4", nombre: "Sin Nada", rol: "usuario" })).toThrow(/indica quién administra/)
    expect(() => alta({ numero_empleado: "A5", nombre: "Mal", rol: "usuario", administrado_por: "oscar" })).toThrow(/activo con correo/)
    expect(() => alta({ numero_empleado: "A6", nombre: "Mal", email: "x@demo.test", administrado_por: "usuario" })).toThrow(/no lleva correo/)
    const { userId } = alta({ numero_empleado: "A7", nombre: "Pedro Chofer", rol: "gerente", administrado_por: "usuario", centro: "CB-100" })
    expect(store.rows("usuarios").find(u => u.id === userId)).toMatchObject({ correo: null, rol: "usuario", administrado_por: "usuario" })
    expect(alta({ numero_empleado: "A8", nombre: "Otro Chofer", administrado_por: "usuario" }).success).toBe(true) // varios sin correo no chocan entre sí
    expect(() => llamar("adminUsuarios", { accion: "deleteUser", body: { userId: "tesoreria" } })).toThrow(/administra los viáticos/)
    // número de empleado: obligatorio y sin repetir, al dar de alta y al editar
    expect(() => llamar("adminUsuarios", { accion: "createUser", body: { nombre: "Sin Número", email: "sn@demo.test", rol: "usuario" } })).toThrow(/número de empleado/)
    expect(() => llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "1001", nombre: "Repetido", email: "rep@demo.test", rol: "usuario" } })).toThrow(/Ya existe un usuario con el número de empleado 1001/)
    expect(q({ table: "usuarios", op: "update", values: { numero_empleado: "1001" }, filters: [eq("id", "usuario")] }).error.message).toMatch(/número de empleado 1001/)
    expect(q({ table: "usuarios", op: "update", values: { numero_empleado: "7777" }, filters: [eq("id", "usuario")] }).error).toBeNull()
    // editar: no se le puede poner administrador a quien tiene correo
    expect(q({ table: "usuarios", op: "update", values: { administrado_por: "admin" }, filters: [eq("id", "usuario")] }).error).toBeTruthy()
    expect(q({ table: "usuarios", op: "update", values: { administrado_por: "gerente" }, filters: [eq("id", "oscar")] }).error).toBeNull()
  })
})

describe("permiso de acceso a pólizas", () => {
  it("deja consultar todas las solicitudes y sus comprobantes, pero no modificar ni ver datos bancarios", () => {
    como("colaborador")
    expect(q({ table: "solicitudes", op: "select", select: "id" }).data).toHaveLength(4) // solo las suyas
    como("admin")
    expect(q({ table: "usuarios", op: "update", values: { acceso_polizas: true }, filters: [eq("id", "colaborador")] }).error).toBeNull()
    como("colaborador")
    expect(llamar("boot").usuario.acceso_polizas).toBe(true)
    expect(q({ table: "solicitudes", op: "select", select: "id" }).data).toHaveLength(8)
    expect(q({ table: "comprobantes_cfdi", op: "select", select: "id" }).data).toHaveLength(4)
    // sigue sin poder autorizar, editar catálogos ni ver la CLABE de otra persona
    expect(q({ table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", "ANT-2026-1001")], returning: true }).data).toEqual([])
    expect(q({ table: "cuentas_contables", op: "insert", values: { cuenta: "1", nombre: "x" } }).error).toBeTruthy()
    expect(q({ table: "usuarios", op: "select", filters: [eq("id", "usuario")], single: "single" }).data.clabe).toBeNull()
    // nadie se lo asigna a sí mismo
    expect(q({ table: "usuarios", op: "update", values: { acceso_polizas: true }, filters: [eq("id", "usuario")], returning: true }).data).toEqual([])
  })
})

describe("corrección de la cuenta contable de un comprobante", () => {
  const cambiar = (id: string, cuenta: string) => q({ table: "comprobantes_cfdi", op: "update", values: { cuenta, nombre_cuenta: "x" }, filters: [eq("id", id)], returning: true })
  it("administración la cambia antes de validar; después ya no, y solo a cuentas activas del catálogo", () => {
    como("admin") // cf-1 es de REE-2026-1002, en estado solicitado
    expect(cambiar("cf-1", "6121000002").data[0].cuenta).toBe("6121000002")
    expect(cambiar("cf-1", "0000").error.message).toMatch(/no existe en el catálogo/)
    q({ table: "cuentas_contables", op: "update", values: { activo: false }, filters: [eq("cuenta", "6121000003")] })
    expect(cambiar("cf-1", "6121000003").error.message).toMatch(/inactiva/)
    // cf-2 es de COM-2026-1007, ya liberada
    expect(cambiar("cf-2", "6121000001").error.message).toMatch(/ya fue validada/)
    expect(store.rows("comprobantes_cfdi").find(c => c.id === "cf-2")!.cuenta).toBe("6121000002")
  })
  it("gerente, tesorería y contabilidad no cambian cuentas; contabilidad sí registra el estado SAT", () => {
    como("gerente"); expect(cambiar("cf-1", "6121000002").data).toEqual([])
    como("tesoreria"); expect(cambiar("cf-1", "6121000002").data).toEqual([])
    como("contador"); expect(cambiar("cf-1", "6121000002").error).toBeTruthy()
    expect(q({ table: "comprobantes_cfdi", op: "update", values: { sat_estado: "Vigente" }, filters: [eq("id", "cf-2")], returning: true }).data[0].sat_estado).toBe("Vigente")
  })
  it("el solicitante ya no puede modificar sus comprobantes una vez pagada la solicitud", () => {
    como("colaborador")
    expect(cambiar("cf-1", "6121000002").data[0].cuenta).toBe("6121000002") // la suya sigue en revisión
    expect(q({ table: "comprobantes_cfdi", op: "update", values: { total: 1 }, filters: [eq("id", "cf-2")] }).error).toBeTruthy()
  })
})

describe("equipo completo (gerente de gerentes)", () => {
  it("sin el permiso solo ve a sus directos; con él ve hacia abajo, pero no autoriza por ellos", () => {
    // Dora es jefa de Gerardo, y Gerardo es gerente de Úrsula y Carlos
    como("admin")
    const { userId: dora } = llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "D2", nombre: "Dora Directora", email: "dora@demo.test", rol: "gerente", centro: "CB-100" } })
    q({ table: "usuarios", op: "update", values: { gerente_id: dora }, filters: [eq("id", "gerente")] })
    const deUrsula = () => q({ table: "solicitudes", op: "select", select: "id", filters: [eq("usuario_id", "usuario")] }).data.length
    quien = "dora@demo.test"
    expect(deUrsula()).toBe(0)
    como("admin")
    q({ table: "usuarios", op: "update", values: { ver_arbol: true }, filters: [eq("id", dora)] })
    quien = "dora@demo.test"
    expect(deUrsula()).toBeGreaterThan(0)
    // ve los comprobantes de esas solicitudes, pero nada de quien no está debajo de ella
    const todas = q({ table: "solicitudes", op: "select", select: "id,usuario_id" }).data
    const debajo = new Set(["gerente", ...store.rows("usuarios").filter(u => u.gerente_id === "gerente").map(u => u.id)])
    expect(todas.every((s: any) => debajo.has(s.usuario_id))).toBe(true)
    // sigue sin autorizar lo que no es de un reporte directo
    const r = q({ table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", "ANT-2026-1001")], returning: true })
    expect(r.data).toEqual([])
    expect(store.rows("solicitudes").find(x => x.id === "ANT-2026-1001")!.status).toBe("solicitado")
  })
})

describe("consulta general (director)", () => {
  it("un gerente con el permiso ve todo, pero solo autoriza a su equipo directo", () => {
    // Gerardo es gerente de Úrsula y Carlos. Se agrega Dora como directora: jefa de Gerardo.
    como("admin")
    const { userId: dora } = llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "D1", nombre: "Dora Directora", email: "dora@demo.test", rol: "gerente", centro: "CB-100", ver_todo: true } })
    q({ table: "usuarios", op: "update", values: { gerente_id: dora }, filters: [eq("id", "gerente")] })
    quien = "dora@demo.test"
    expect(llamar("boot").usuario).toMatchObject({ rol: "gerente", ver_todo: true })
    expect(q({ table: "solicitudes", op: "select", select: "id" }).data).toHaveLength(8)            // ve las de todos
    expect(q({ table: "comprobantes_cfdi", op: "select", select: "id" }).data).toHaveLength(4)
    const poner = (id: string) => q({ table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", id)], returning: true })
    expect(poner("ANT-2026-1001").data).toEqual([])                                                    // de Úrsula: no es su equipo directo
    expect(store.rows("solicitudes").find(x => x.id === "ANT-2026-1001")!.status).toBe("solicitado")
    // una solicitud de su gerente directo sí la autoriza
    quien = "gerente@demo.test"
    expect(q({ table: "solicitudes", op: "insert", values: { id: "REE-G1", tipo: "reembolso", concepto: "x", monto: 50, status: "solicitado", usuario_id: "gerente" } }).error).toBeNull()
    quien = "dora@demo.test"
    expect(poner("REE-G1").data[0].status).toBe("autorizado")
    // sigue sin permisos de administración ni datos bancarios ajenos
    expect(q({ table: "cuentas_contables", op: "insert", values: { cuenta: "1", nombre: "x" } }).error).toBeTruthy()
    expect(q({ table: "usuarios", op: "select", filters: [eq("id", "usuario")], single: "single" }).data.clabe).toBeNull()
    expect(() => llamar("marcarPoliza", { solicitudId: "ANT-2026-1005", capturada: true, documento: "1" })).toThrow(/No tienes acceso/)
  })
  it("sin el permiso, ese mismo gerente solo ve a su equipo directo", () => {
    como("admin")
    const { userId: dora } = llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "D1", nombre: "Dora Directora", email: "dora@demo.test", rol: "gerente", centro: "CB-100" } })
    q({ table: "usuarios", op: "update", values: { gerente_id: dora }, filters: [eq("id", "gerente")] })
    quien = "dora@demo.test"
    expect(q({ table: "solicitudes", op: "select", select: "id" }).data).toEqual([]) // Gerardo no tiene solicitudes propias
  })
})

describe("alcance de un administrador por división", () => {
  // Úrsula es de la división 4105 y Carlos de la 4106
  const poner = (id: string, status: string) => q({ table: "solicitudes", op: "update", values: { status }, filters: [eq("id", id)], returning: true })
  const asignar = (divs: string | null) => q({ table: "usuarios", op: "update", values: { divisiones_admin: divs }, filters: [eq("id", "admin")], returning: true })

  it("con divisiones asignadas solo autoriza y valida las de esas divisiones", () => {
    como("admin")
    expect(asignar("4106").data[0].divisiones_admin).toBe("4106")
    expect(poner("ANT-2026-1003", "validado").data[0].status).toBe("validado")   // Carlos, 4106
    expect(poner("ANT-2026-1001", "autorizado").error.message).toMatch(/división 4105, que no tienes asignada \(4106\)/) // Úrsula, 4105
    expect(store.rows("solicitudes").find(x => x.id === "ANT-2026-1001")!.status).toBe("solicitado")
    expect(q({ table: "solicitudes", op: "select", select: "id" }).data).toHaveLength(8) // consultar, sigue viendo todo
    asignar("4105,4106"); expect(poner("ANT-2026-1001", "autorizado").error).toBeNull()
    asignar(null); expect(poner("ANT-2026-1004", "liberado").error).toBeNull() // sin asignar atiende todas
  })
  it("solo se asignan divisiones que existen, y solo a administradores", () => {
    como("admin")
    expect(asignar("4105, 9999").error.message).toMatch(/No existe la división 9999/)
    expect(q({ table: "usuarios", op: "update", values: { divisiones_admin: "4105" }, filters: [eq("id", "gerente")] }).error).toBeTruthy()
  })
})

describe("pólizas capturadas en SAP", () => {
  const marcar = (solicitudId: string, capturada: boolean, documento = "") => llamar("marcarPoliza", { solicitudId, capturada, documento })
  it("contabilidad marca la póliza con su documento, lo corrige y lo desmarca; todo queda en bitácora", () => {
    como("contador")
    expect(() => marcar("ANT-2026-1005", true)).toThrow(/número de documento/)
    expect(marcar("ANT-2026-1005", true, " 5100001234 ")).toMatchObject({ poliza_sap: "5100001234", poliza_capturada_por: "contador", por: "Conrado Contador" })
    expect(store.rows("solicitudes").find(x => x.id === "ANT-2026-1005")).toMatchObject({ poliza_sap: "5100001234", status: "liberado", saldo_pendiente: 9000 })
    marcar("ANT-2026-1005", true, "5100009999")
    expect(store.rows("bitacora").at(-1)).toMatchObject({ accion: "poliza_capturada", usuario_id: "contador", detalle: "Póliza capturada en SAP · documento 5100009999 (antes 5100001234)" })
    expect(marcar("ANT-2026-1005", false).poliza_sap).toBeNull()
    expect(store.rows("solicitudes").find(x => x.id === "ANT-2026-1005")!.poliza_capturada_por).toBeNull()
    expect(store.rows("bitacora").at(-1)!.accion).toBe("poliza_desmarcada")
  })
  it("solo quien tiene acceso a pólizas puede marcar, y nadie altera la marca por otra vía", () => {
    como("usuario"); expect(() => marcar("ANT-2026-1005", true, "1")).toThrow(/No tienes acceso a pólizas/)
    expect(q({ table: "solicitudes", op: "update", values: { poliza_sap: "999" }, filters: [eq("id", "ANT-2026-1005")] }).error).toBeTruthy()
    como("gerente"); expect(() => marcar("ANT-2026-1005", true, "1")).toThrow(/No tienes acceso/)
    como("admin"); q({ table: "usuarios", op: "update", values: { acceso_polizas: true }, filters: [eq("id", "colaborador")] })
    como("colaborador"); expect(marcar("ANT-2026-1005", true, "77").poliza_sap).toBe("77") // con el permiso individual sí
    como("tesoreria"); expect(q({ table: "solicitudes", op: "update", values: { poliza_sap: "0" }, filters: [eq("id", "ANT-2026-1005")] }).error).toBeTruthy()
  })
})

describe("acciones", () => {
  it("alta y baja de usuarios solo para administración", () => {
    expect(() => llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "E1", nombre: "N", email: "n@demo.test", rol: "usuario" } })).toThrow(/No autorizado/)
    como("admin")
    const { userId } = llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "E2", nombre: "Nora Nueva", email: "Nora@Demo.Test", rol: "usuario", centro: "CB-100" } })
    expect(store.rows("usuarios").find(u => u.id === userId)).toMatchObject({ correo: "nora@demo.test", iniciales: "NN", centro_id: "CB-100", activo: true })
    expect(() => llamar("adminUsuarios", { accion: "createUser", body: { numero_empleado: "E3", nombre: "Otra", email: "nora@demo.test", rol: "usuario" } })).toThrow(/Ya existe/)
    expect(() => llamar("adminUsuarios", { accion: "deleteUser", body: { userId: "usuario" } })).toThrow(/solicitudes/)
    expect(llamar("adminUsuarios", { accion: "deleteUser", body: { userId } })).toEqual({ success: true })
    quien = "nora@demo.test"; expect(llamar("boot").usuario).toBeNull()
  })
  it("avisa por correo respetando la preferencia de cada quien", () => {
    const r = llamar("avisar", { userIds: ["gerente", "admin", "no-existe"], title: "Nuevo <anticipo>", body: "Úrsula solicitó $100", path: "/solicitudes/ANT-2026-1001" })
    expect(r.enviados).toBe(2)
    expect(correos[0]).toMatchObject({ to: "gerente@demo.test", subject: "Viáticos Zapata · Nuevo <anticipo>" })
    expect(correos[0].html).toContain("Nuevo &lt;anticipo&gt;")
    expect(correos[0].text).toContain("?p=%2Fsolicitudes%2FANT-2026-1001")
    como("gerente"); llamar("preferenciaCorreo", { activo: false })
    como("usuario"); expect(llamar("avisar", { userIds: ["gerente"], title: "t", body: "b" }).enviados).toBe(0)
  })
  it("archivos: solo los abre quien los subió o quien puede ver la solicitud", () => {
    const { path } = llamar("subir", { ruta: "REE-2026-1008/1.pdf", nombre: "ticket.pdf", mime: "application/pdf", base64: "QUJD" })
    como("admin"); q({ table: "comprobantes_cfdi", op: "update", values: { archivo_url: path }, filters: [eq("id", "cf-4")] }); como("usuario")
    const url = (ref: string) => llamar("urlsDeArchivos", { refs: [ref] }).urls[ref]
    expect(url(path)).toContain("base64,QUJD")
    expect(url("drive:cualquier-otro-id")).toBeNull() // no registrado por la app
    como("colaborador"); expect(url(path)).toBeNull()
    como("gerente"); expect(url(path)).toBeTruthy()
    como("usuario")
    expect(() => llamar("subir", { ruta: "x", nombre: "malo.exe", mime: "x", base64: "QQ==" })).toThrow(/no permitido/)
  })
  it("ZIP de comprobantes: junta los archivos de la solicitud, con nombres ordenados, solo para quien puede verla", () => {
    const subir = (nombre: string, contenido: string) => llamar("subir", { ruta: "REE-2026-1008/x", nombre, mime: "text/xml", base64: btoa(contenido) }).path
    const xml = subir("factura taxi.xml", "<a/>"), pdf = subir("factura taxi.pdf", "PDF")
    como("admin"); q({ table: "comprobantes_cfdi", op: "update", values: { archivo_url: xml, archivo_pdf_url: pdf }, filters: [eq("id", "cf-4")] }); como("usuario")
    const r = llamar("zipComprobantes", { solicitudId: "REE-2026-1008" })
    expect(r).toMatchObject({ nombre: "comprobantes_REE-2026-1008.zip", archivos: 2 })
    const bytes = Uint8Array.from(atob(r.url.split(",")[1]), ch => ch.charCodeAt(0))
    const texto = new TextDecoder("latin1").decode(bytes)
    expect(texto.startsWith("PK")).toBe(true)
    expect(texto).toContain("01_Taxi_sin_factura_factura taxi.xml"); expect(texto).toContain("02_Taxi_sin_factura_factura taxi.pdf")
    expect(texto).toContain("<a/>")
    expect(store.rows("archivos").filter(f => f.ruta === "descargas/comprobantes_REE-2026-1008.zip")).toHaveLength(1)
    llamar("zipComprobantes", { solicitudId: "REE-2026-1008" }) // repetirlo no acumula registros
    expect(store.rows("archivos").filter(f => f.ruta === "descargas/comprobantes_REE-2026-1008.zip")).toHaveLength(1)
    como("gerente"); expect(llamar("zipComprobantes", { solicitudId: "REE-2026-1008" }).archivos).toBe(2) // su gerente sí
    como("colaborador"); expect(() => llamar("zipComprobantes", { solicitudId: "REE-2026-1008" })).toThrow(/no tienes permiso/)
    como("usuario"); expect(() => llamar("zipComprobantes", { solicitudId: "ANT-2026-1001" })).toThrow(/no tiene archivos/)
  })

  it("valida CFDI ante el SAT y descarta datos mal formados sin consultarlos", () => {
    const bueno = { uuid: "a1b2c3d4-0000-4000-8000-000000000001", rfcEmisor: "AAA010101AAA", rfcReceptor: "EMP010101AB1", total: 1240.5 }
    const enviados: any[] = []
    const p = plataformaDemo({ store, email: () => quien, fetchAll: reqs => { enviados.push(...reqs); return reqs.map(() => ({ status: 200, text: "<a:Estado>Cancelado</a:Estado>" })) } })
    const [r] = despachar(p, [{ fn: "validarSat", args: { cfdis: [bueno, { ...bueno, uuid: "x</tem:expresionImpresa>" }] } }])
    expect(enviados).toHaveLength(1)
    expect(enviados[0].body).toContain("?re=AAA010101AAA&amp;rr=EMP010101AB1&amp;tt=1240.50&amp;id=A1B2C3D4-0000-4000-8000-000000000001")
    expect(r.data.resultados.map((x: any) => x.estado)).toEqual(["Cancelado", "Error"])
  })
  it("distingue lotes de solo lectura (sin candado) de los que escriben", () => {
    const leer: Peticion = { fn: "q", args: { table: "usuarios", op: "select" } }
    expect(soloLectura([leer, { fn: "boot" }])).toBe(true)
    expect(soloLectura([leer, { fn: "q", args: { table: "usuarios", op: "update" } }])).toBe(false)
    expect(soloLectura([{ fn: "subir" }])).toBe(false)
  })
})

describe("almacén sobre Google Sheets", () => {
  it("crea la hoja, conserva texto exacto y convierte tipos al leer", () => {
    const libro = new LibroFalso()
    const s = new SheetsStore(libro)
    s.insert("usuarios", [{ id: "u1", nombre: "Ana", correo: "ana@x.com", rol: "usuario", clabe: "012180001234567895", division: "0042", activo: true }])
    s.insert("solicitudes", [{ id: "A-1", tipo: "anticipo", concepto: "=HYPERLINK(\"x\")", usuario_id: "u1", monto: 1234.5, status: "solicitado" }])
    const hoja = libro.hojas.usuarios
    expect(hoja.celdas[0].slice(0, 3)).toEqual(["id", "numero_empleado", "nombre"])
    expect(hoja.celdas[1][hoja.celdas[0].indexOf("clabe")]).toBe("012180001234567895")
    expect(libro.hojas.solicitudes.celdas[1][2]).toBe("'=HYPERLINK(\"x\")") // no se guarda como fórmula

    const otra = new SheetsStore(libro) // otra ejecución: vuelve a leer de la hoja
    expect(otra.rows("usuarios")[0]).toMatchObject({ clabe: "012180001234567895", division: "0042", activo: true, gerente_id: null })
    expect(otra.rows("solicitudes")[0]).toMatchObject({ monto: 1234.5, concepto: "=HYPERLINK(\"x\")", comprobantes: null })
  })
  it("actualiza y borra la fila correcta aunque haya filas en blanco, y agrega columnas nuevas", () => {
    const libro = new LibroFalso()
    const s = new SheetsStore(libro)
    s.insert("centros", ["A", "B", "C", "D"].map(id => ({ id, nombre: "Centro " + id, activo: true })))
    libro.hojas.centros.celdas[2] = ["", "", "", "", ""] // alguien vació la fila de B a mano
    const t = new SheetsStore(libro)
    expect(t.rows("centros").map(r => r.id)).toEqual(["A", "C", "D"])
    t.update("centros", [{ idx: 1, fila: { ...t.rows("centros")[1], nombre: "Cambiado", responsable: "Luis" } }])
    t.remove("centros", [0])
    t.insert("centros", [{ id: "E", nombre: "Centro E", activo: false }])
    const u = new SheetsStore(libro)
    expect(u.rows("centros")).toEqual([
      { id: "C", nombre: "Cambiado", depto: null, division: null, ceco: null, activo: true, responsable: "Luis" },
      { id: "D", nombre: "Centro D", depto: null, division: null, ceco: null, activo: true, responsable: null },
      { id: "E", nombre: "Centro E", depto: null, division: null, ceco: null, activo: false, responsable: null },
    ])
  })
  it("el servidor completo funciona igual sobre hojas que en memoria", () => {
    const libro = new LibroFalso()
    const s = new SheetsStore(libro)
    const demo = datosDemo()
    Object.keys(demo).forEach(t => s.insert(t, demo[t]))
    const p = plataformaDemo({ store: new SheetsStore(libro), email: () => "gerente@demo.test" })
    const [a, b] = despachar(p, [
      { fn: "q", args: { table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", "ANT-2026-1001")] } },
      { fn: "q", args: { table: "solicitudes", op: "select", select: "id,status,monto,saldo_pendiente", filters: [eq("id", "ANT-2026-1001")], single: "single" } },
    ])
    expect(a.data.error).toBeNull()
    expect(b.data.data).toEqual({ id: "ANT-2026-1001", status: "autorizado", monto: 8500, saldo_pendiente: 8500 })
  })
})

describe("comprobación que rebasa el anticipo", () => {
  it("calcula lo aplicado, lo reembolsable (hasta la tolerancia) y lo no reconocido", async () => {
    const { calcularExcedente, leerToleranciaPct } = await import("../server/core/negocio")
    expect(calcularExcedente(800, 1000, 1000, 10)).toMatchObject({ aplicado: 800, excedente: 0, aFavor: 0, noReconocido: 0 })
    // Diferencias de hasta 10 centavos contra el saldo se cuadran a cero, hacia arriba o hacia abajo
    expect(calcularExcedente(8471.21, 8471.20, 8471.20, 10)).toMatchObject({ aplicado: 8471.20, excedente: 0, aFavor: 0, noReconocido: 0, ajuste: 0.01 })
    expect(calcularExcedente(999.92, 1000, 1000, 10)).toMatchObject({ aplicado: 1000, excedente: 0, aFavor: 0, ajuste: -0.08 })
    expect(calcularExcedente(1000.11, 1000, 1000, 10)).toMatchObject({ aplicado: 1000, aFavor: 0.11, ajuste: 0 })
    expect(calcularExcedente(999.89, 1000, 1000, 10)).toMatchObject({ aplicado: 999.89, ajuste: 0 })
    expect(calcularExcedente(1080, 1000, 1000, 10)).toMatchObject({ aplicado: 1000, excedente: 80, aFavor: 80, noReconocido: 0, reconocido: 1080 })
    expect(calcularExcedente(1350, 1000, 1000, 10)).toMatchObject({ aplicado: 1000, excedente: 350, tope: 100, aFavor: 100, noReconocido: 250, reconocido: 1100 })
    // La tolerancia se mide sobre el anticipo completo aunque ya esté comprobado en parte
    expect(calcularExcedente(500, 300, 2000, 10)).toMatchObject({ aplicado: 300, aFavor: 200, noReconocido: 0 })
    expect([leerToleranciaPct("15"), leerToleranciaPct(""), leerToleranciaPct("abc"), leerToleranciaPct("0")]).toEqual([15, 10, 10, 0])
  })
  const comp = (extra: any) => ({ table: "solicitudes", op: "insert", values: { id: "CMP-X", tipo: "comprobacion", concepto: "Comprobación", usuario_id: "usuario",
    monto: 9000, status: "solicitado", anticipo_ref: "ANT-2026-1005", ...extra } })
  it("el servidor no acepta un excedente a favor mayor que la tolerancia", () => {
    expect(q(comp({ excedente_a_favor: 900.01 + 0.5 })).error.message).toMatch(/10% del anticipo/)
    expect(q(comp({ excedente_a_favor: 900, excedente_no_reconocido: 50 })).error).toBeNull()
    // ni sobre un anticipo ajeno
    expect(q(comp({ id: "CMP-Y", anticipo_ref: "ANT-2026-1003", excedente_a_favor: 10 })).error).toBeTruthy()
  })
  it("al validarse, administración genera el reembolso exacto, una sola vez; nadie más puede", () => {
    q(comp({ excedente_a_favor: 900 }))
    const ree = (extra: any = {}) => ({ table: "solicitudes", op: "insert", values: { id: "REE-X" + (extra.id || ""), tipo: "reembolso", concepto: "Excedente", usuario_id: "usuario",
      monto: 900, status: "validado", origen: "excedente", excedente_de: "CMP-X", ...extra, ...(extra.id ? { id: "REE-X" + extra.id } : {}) } })
    como("admin")
    expect(q(ree()).error).toBeTruthy() // la comprobación aún no está validada
    como("gerente"); q({ table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", "CMP-X")] })
    como("admin"); q({ table: "solicitudes", op: "update", values: { status: "validado" }, filters: [eq("id", "CMP-X")] })
    expect(q(ree({ monto: 950 })).error).toBeTruthy() // importe distinto al calculado
    como("usuario"); expect(q(ree()).error).toBeTruthy() // el propio colaborador no
    como("tesoreria"); expect(q(ree()).error).toBeTruthy()
    como("admin"); expect(q(ree()).error).toBeNull()
    expect(q(ree({ id: "2" })).error).toBeTruthy() // no se duplica
    const r = store.rows("solicitudes").find(s => s.id === "REE-X")!
    expect(r).toMatchObject({ usuario_id: "usuario", status: "validado", monto: 900, origen: "excedente" })
    // el vínculo no se puede alterar después
    expect(q({ table: "solicitudes", op: "update", values: { excedente_de: "OTRA" }, filters: [eq("id", "REE-X")] }).error).toBeTruthy()
  })
})

describe("dar correo a quien era administrado", () => {
  it("administración le pone correo y deja de ser administrado; no acepta correos repetidos ni inválidos", () => {
    como("admin")
    const upd = (values: any) => q({ table: "usuarios", op: "update", values, filters: [eq("id", "oscar")] })
    expect(upd({ correo: "usuario@demo.test", administrado_por: null }).error.message).toMatch(/Ya existe/)
    expect(upd({ correo: "no-es-correo", administrado_por: null }).error.message).toMatch(/no es válido/)
    expect(upd({ correo: "oscar@demo.test" }).error).toBeTruthy() // no puede tener correo y seguir administrado
    expect(upd({ correo: "oscar@demo.test", administrado_por: null }).error).toBeNull()
    como("oscar"); expect(llamar("boot").usuario.nombre).toBe("Óscar López")
    como("tesoreria"); expect(llamar("boot").administrados).toEqual([])
  })
})

describe("recordatorios de anticipos sin comprobar", () => {
  const plat = () => plataformaDemo({ store, email: () => quien, correos, archivos })
  const correr = () => recordatoriosAnticipos(plat())
  const fila = (id: string) => store.rows("solicitudes").find(s => s.id === id)!

  it("manda el primer aviso a los 7 días y el segundo a los 20, una sola vez cada uno", () => {
    // ANT-2026-1005 se liberó hace 9 días (primer aviso); ANT-2026-1006 hace 22, pero tiene su comprobación ya pagada y saldo
    const r = correr()
    expect(r).toMatchObject({ anticipos: 2, personas: 2, correos: 2, dias1: 7, dias2: 20 })
    const deUsuario = correos.find(c => c.to === "usuario@demo.test")!
    expect(deUsuario.subject).toBe("Viáticos Zapata · Tienes un anticipo sin comprobar")
    expect(deUsuario.text).toMatch(/ANT-2026-1005.*hace 9 días.*\$9,000\.00/)
    expect(correos.find(c => c.to === "colaborador@demo.test")!.subject).toMatch(/Segundo aviso/)
    expect(fila("ANT-2026-1005").alerta_1_at).toBeTruthy()
    expect(fila("ANT-2026-1005").alerta_2_at).toBeFalsy()
    expect(fila("ANT-2026-1006").alerta_2_at).toBeTruthy()
    expect(store.rows("notificaciones").filter(n => n.tipo === "recordatorio")).toHaveLength(2)
    // Al día siguiente no se repite nada
    expect(correr()).toMatchObject({ anticipos: 0, correos: 0 })
    expect(correos).toHaveLength(2)
  })
  it("respeta los días de Ajustes, y con 0 el aviso queda apagado", () => {
    como("admin")
    const poner = (clave: string, valor: string) => q({ table: "ajustes", op: "upsert", values: { clave, valor } })
    expect(poner("alerta_anticipo_dias_1", "0").error).toBeNull()
    expect(poner("alerta_anticipo_dias_2", "25").error).toBeNull()
    expect(correr()).toMatchObject({ anticipos: 0, correos: 0, dias1: 0, dias2: 25 })
    expect(poner("alerta_anticipo_dias_2", "9").error).toBeNull()
    expect(correr().anticipos).toBe(2)
    expect(correos.every(c => /Segundo aviso/.test(c.subject))).toBe(true)
    expect(poner("alerta_anticipo_dias_1", "siete").error.message).toMatch(/número entero entre 0 y 365/)
    expect(poner("tolerancia_comprobacion_pct", "150").error.message).toMatch(/entre 0 y 100/)
    expect(poner("tolerancia_comprobacion_pct", "12.5").error).toBeNull()
  })
  it("no avisa si ya hay una comprobación en proceso, y a quien no tiene correo le avisa a su administrador", () => {
    como("usuario")
    expect(q({ table: "solicitudes", op: "insert", values: { id: "COM-R1", tipo: "comprobacion", concepto: "x", usuario_id: "usuario", monto: 100, status: "solicitado", anticipo_ref: "ANT-2026-1005" } }).error).toBeNull()
    const u = store.rows("usuarios").find(x => x.id === "colaborador")!
    u.correo = null; u.administrado_por = "gerente"
    const r = correr()
    expect(r).toMatchObject({ anticipos: 1, correos: 1 })
    expect(correos[0].to).toBe("gerente@demo.test")
    expect(correos[0].subject).toMatch(/^Viáticos Zapata · .+: Segundo aviso · Tienes un anticipo sin comprobar$/)
  })
  it("la simulación no manda ni marca; solo administración la puede pedir, y nadie toca los sellos a mano", () => {
    expect(() => llamar("recordatorios", { enviar: true })).toThrow(/Solo administración/)
    como("admin")
    expect(llamar("recordatorios", {})).toMatchObject({ anticipos: 2, correos: 0 })
    expect(correos).toHaveLength(0)
    expect(soloLectura([{ fn: "recordatorios", args: {} }])).toBe(true)
    expect(soloLectura([{ fn: "recordatorios", args: { enviar: true } }])).toBe(false)
    expect(llamar("recordatorios", { enviar: true }).correos).toBe(2)
    como("usuario")
    expect(q({ table: "solicitudes", op: "update", values: { alerta_1_at: null }, filters: [eq("id", "ANT-2026-1005")] }).error).toBeTruthy()
  })
})

describe("borrador de comprobación", () => {
  const borrador = { id: "CMP-B1", tipo: "comprobacion", concepto: "Comprobación de ANT-2026-1005", usuario_id: "usuario", monto: 500, status: "borrador", anticipo_ref: "ANT-2026-1005" }
  const ver = (id: string) => q({ table: "solicitudes", op: "select", filters: [eq("id", id)] }).data
  const mover = (id: string, status: string) => q({ table: "solicitudes", op: "update", values: { status }, filters: [eq("id", id)], returning: true })

  it("solo lo ve su dueño, no descuenta saldo y no cuenta como comprobación en proceso", () => {
    expect(q({ table: "solicitudes", op: "insert", values: borrador }).error).toBeNull()
    expect(q({ table: "comprobantes_cfdi", op: "insert", values: { solicitud_id: "CMP-B1", uuid: "U-1", emisor: "X", total: 500, cuenta: "6121000001" } }).error).toBeNull()
    expect(ver("CMP-B1")).toHaveLength(1)
    for (const otro of ["gerente", "admin", "tesoreria", "contador"]) {
      como(otro)
      expect(ver("CMP-B1")).toEqual([])
      expect(q({ table: "comprobantes_cfdi", op: "select", filters: [eq("solicitud_id", "CMP-B1")] }).data).toEqual([])
      expect(mover("CMP-B1", "autorizado").data ?? []).toEqual([])
    }
    como("usuario")
    // Sigue bloqueado para pedir otro anticipo, y el recordatorio le sigue llegando
    expect(q({ table: "solicitudes", op: "insert", values: { id: "ANT-B", tipo: "anticipo", concepto: "x", usuario_id: "usuario", monto: 100, status: "solicitado" } }).error.message).toMatch(/sigue sin comprobar/)
    expect(recordatoriosAnticipos(plataformaDemo({ store, email: () => quien, correos, archivos })).anticipos).toBe(2)
  })
  it("el dueño lo envía o lo descarta; no se puede saltar la autorización ni volver algo a borrador", () => {
    q({ table: "solicitudes", op: "insert", values: borrador })
    expect(mover("CMP-B1", "autorizado").error).toBeTruthy()
    expect(mover("CMP-B1", "comprobado").error).toBeTruthy()
    expect(mover("CMP-B1", "solicitado").data[0].status).toBe("solicitado")
    expect(mover("CMP-B1", "borrador").error).toBeTruthy()
    como("gerente"); expect(ver("CMP-B1")).toHaveLength(1) // ya enviada, su gerente la ve
    como("usuario")
    q({ table: "solicitudes", op: "insert", values: { ...borrador, id: "CMP-B2" } })
    q({ table: "comprobantes_cfdi", op: "insert", values: { solicitud_id: "CMP-B2", uuid: "U-2", emisor: "X", total: 1, cuenta: "6121000001" } })
    expect(q({ table: "solicitudes", op: "delete", filters: [eq("id", "CMP-B2")], returning: true }).data).toHaveLength(1)
    expect(store.rows("comprobantes_cfdi").some(c => c.solicitud_id === "CMP-B2")).toBe(false)
    // Lo ya enviado no lo borra el solicitante, y un anticipo no nace como borrador
    expect(q({ table: "solicitudes", op: "delete", filters: [eq("id", "CMP-B1")], returning: true }).data).toEqual([])
    expect(q({ table: "solicitudes", op: "insert", values: { ...borrador, id: "ANT-B3", tipo: "anticipo" } }).error).toBeTruthy()
  })
})

describe("tesorería por división", () => {
  it("un tesorero con divisiones asignadas solo libera los pagos de esas divisiones", () => {
    const asignar = (id: string, divs: string | null) => q({ table: "usuarios", op: "update", values: { divisiones_admin: divs }, filters: [eq("id", id)], returning: true })
    const validada = store.rows("solicitudes").find(s => s.status === "validado")!
    const liberar = () => q({ table: "solicitudes", op: "update", values: { status: "liberado" }, filters: [eq("id", validada.id)], returning: true })
    como("admin")
    expect(asignar("tesoreria", "4106").error).toBeNull()
    expect(asignar("usuario", "4106").error).toBeTruthy() // solo administración y tesorería
    como("tesoreria")
    expect(liberar().error.message).toMatch(/división 4105, que no tienes asignada \(4106\)/)
    como("admin"); asignar("tesoreria", "4105,4106")
    como("tesoreria")
    expect(liberar().data[0].status).toBe("liberado")
  })
})

describe("cambio de número de una cuenta contable", () => {
  const usan = (cta: string) => store.rows("comprobantes_cfdi").filter(x => String(x.cuenta) === cta).length
  it("lleva el número nuevo al catálogo y a lo que usaba el anterior; unir dos cuentas deja una sola", () => {
    expect(() => llamar("cambiarCuenta", { de: "6121000002", a: "6122900003" })).toThrow(/Solo administración/)
    como("admin")
    const antes = usan("6121000002")
    expect(antes).toBeGreaterThan(0)
    const r = llamar("cambiarCuenta", { de: "6121000002", a: "6122900003" })
    expect(r).toMatchObject({ a: "6122900003", nombre: "Hospedaje", unida: false, comprobantes: antes })
    expect(usan("6121000002")).toBe(0)
    expect(store.rows("cuentas_contables").map(x => x.cuenta)).not.toContain("6121000002")
    // Avión y taxis terminan en la misma: Pasajes Nacionales
    llamar("cambiarCuenta", { de: "6121000003", a: "6122900001", nombre: "Pasajes Nacionales" })
    const u = llamar("cambiarCuenta", { de: "6121000004", a: "6122900001" })
    expect(u).toMatchObject({ unida: true, nombre: "Pasajes Nacionales" })
    const cat = store.rows("cuentas_contables").filter(x => ["6121000003", "6121000004", "6122900001"].includes(x.cuenta))
    expect(cat.map(x => [x.cuenta, x.nombre])).toEqual([["6122900001", "Pasajes Nacionales"]])
    expect(store.rows("comprobantes_cfdi").filter(x => x.cuenta === "6122900001").every(x => x.nombre_cuenta === "Pasajes Nacionales")).toBe(true)
    expect(() => llamar("cambiarCuenta", { de: "0000", a: "1" })).toThrow(/no está en el catálogo/)
  })
})

describe("recordatorios de solicitudes detenidas", () => {
  const plat = () => plataformaDemo({ store, email: () => quien, correos, archivos })
  const ahora = () => plat().now().getTime()
  /** Deja la solicitud esperando desde hace `dias` días. */
  const atrasar = (id: string, dias: number) => {
    const t = new Date(ahora() - dias * 86400000 - 3600000).toISOString()
    store.rows("bitacora").forEach(b => { if (b.solicitud_id === id) b.ts = t })
    store.rows("solicitudes").find(s => s.id === id)!.fecha = t
  }
  it("avisa a quien le toca cada paso a los 5 días, no repite al día siguiente y vuelve a avisar 5 días después", () => {
    expect(recordatoriosPendientes(plat())).toMatchObject({ solicitudes: 0, correos: 0, dias: 5 })
    atrasar("ANT-2026-1001", 6) // por autorizar → su gerente
    atrasar("ANT-2026-1004", 9) // por pagar → tesorería
    atrasar("ANT-2026-1003", 3) // por validar, pero aún no cumple 5 días
    expect(recordatoriosPendientes(plat(), { simular: true })).toMatchObject({ solicitudes: 2, correos: 0 })
    expect(correos).toHaveLength(0)
    const r = recordatoriosPendientes(plat())
    expect(r).toMatchObject({ solicitudes: 2, pendientes: 0 })
    const alGerente = correos.find(c => c.to === "gerente@demo.test")!
    expect(alGerente.subject).toBe("Viáticos Zapata · Tienes una solicitud detenida desde hace 6 días")
    expect(alGerente.text).toMatch(/ANT-2026-1001 · Anticipo de Úrsula Usuario .* por autorizar desde hace 6 días/)
    expect(correos.some(c => /ANT-2026-1004.*por pagar desde hace 9 días/.test(c.text))).toBe(true)
    expect(correos.some(c => /ANT-2026-1003/.test(c.text))).toBe(false)
    expect(store.rows("notificaciones").some(n => n.usuario_id === "gerente" && /detenida/.test(n.titulo))).toBe(true)
    const enviados = correos.length
    expect(recordatoriosPendientes(plat())).toMatchObject({ solicitudes: 0, correos: 0 })
    // Cinco días después sigue sin autorizar: se repite
    const s = store.rows("solicitudes").find(x => x.id === "ANT-2026-1001")!
    s.alerta_pend_at = new Date(ahora() - 5 * 86400000).toISOString()
    expect(recordatoriosPendientes(plat())).toMatchObject({ solicitudes: 1, correos: 1 })
    expect(correos).toHaveLength(enviados + 1)
  })
  it("con 0 días queda desactivado, y nadie pone el sello a mano", () => {
    atrasar("ANT-2026-1001", 30)
    store.rows("ajustes").find(x => x.clave === "alerta_autorizacion_dias")!.valor = "0"
    expect(recordatoriosPendientes(plat())).toMatchObject({ solicitudes: 0, dias: 0 })
    como("gerente")
    expect(q({ table: "solicitudes", op: "update", values: { alerta_pend_at: "2026-01-01" }, filters: [eq("id", "ANT-2026-1001")], returning: true }).error).toBeTruthy()
  })
})

describe("aviso de pólizas pendientes de capturar", () => {
  const dia = (iso: string) => new Date(iso + "T08:30:00")
  it("toca martes, viernes y el último día del mes; si ese día es domingo, el sábado anterior", () => {
    expect(tocaAvisoPolizas(dia("2026-12-15"))).toBe("martes")
    expect(tocaAvisoPolizas(dia("2026-12-18"))).toBe("viernes")
    expect(tocaAvisoPolizas(dia("2026-12-16"))).toBeNull()
    expect(tocaAvisoPolizas(dia("2026-12-31"))).toBe("cierre de mes") // jueves
    // Enero de 2027 termina en domingo 31: se manda el sábado 30 y el domingo no
    expect(tocaAvisoPolizas(dia("2027-01-30"))).toBe("cierre de mes")
    expect(tocaAvisoPolizas(dia("2027-01-31"))).toBeNull()
    expect(tocaAvisoPolizas(dia("2027-02-28"))).toBeNull() // febrero también termina en domingo
    expect(tocaAvisoPolizas(dia("2027-02-27"))).toBe("cierre de mes")
  })
  it("manda la lista por división a quienes registran pólizas, solo los días que toca", () => {
    const plat = (iso: string) => ({ ...plataformaDemo({ store, email: () => quien, correos, archivos }), now: () => dia(iso) })
    const sim = recordatoriosPolizas(plat("2026-12-16"), { simular: true })
    expect(sim.polizas).toBeGreaterThan(0)
    expect(recordatoriosPolizas(plat("2026-12-16"))).toMatchObject({ motivo: null, correos: 0 }) // miércoles
    expect(correos).toHaveLength(0)
    const r = recordatoriosPolizas(plat("2026-12-15"))
    expect(r.correos).toBe(r.personas)
    expect(correos.map(c => c.to)).toContain("admin@demo.test")
    expect(correos.map(c => c.to)).not.toContain("usuario@demo.test")
    expect(correos[0].subject).toMatch(/pólizas? pendientes? de capturar en SAP/)
    expect(correos[0].text).toMatch(/División \d+.* — \d+ pólizas?/)
    expect(correos[0].text).not.toMatch(/ANT-2026/) // los anticipos no llevan póliza
    // Capturada la póliza, deja de salir
    const antes = r.polizas
    const una = store.rows("solicitudes").find(s => (s.tipo === "comprobacion" || s.tipo === "reembolso") && correos[0].text.includes(String(s.id)))!
    una.poliza_sap = "5100001"
    expect(recordatoriosPolizas(plat("2026-12-18"), { simular: true }).polizas).toBe(antes - 1)
  })
})

describe("rol auditor", () => {
  it("consulta todo y no puede escribir nada de la operación", async () => {
    const { MSG_AUDITOR } = await import("../server/core/actions")
    store.insert("usuarios", [{ ...store.rows("usuarios")[0], id: "aud", nombre: "Ana Auditora", correo: "aud@demo.test", rol: "auditor", numero_empleado: "9999", gerente_id: null }])
    como("aud")
    const falla = (f: () => any) => { try { f(); return null } catch (e: any) { return e.message } }
    expect(q({ table: "solicitudes", op: "select", select: "id,status" }).data.length).toBe(store.rows("solicitudes").filter(s => s.status !== "borrador").length)
    expect(q({ table: "bitacora", op: "select" }).data.length).toBeGreaterThan(0)
    expect(q({ table: "usuarios", op: "select", select: "id,clabe" }).data.some((u: any) => u.clabe)).toBe(true)
    const antes = JSON.stringify(store.rows("solicitudes"))
    expect(falla(() => q({ table: "solicitudes", op: "insert", values: { id: "ANT-X", tipo: "anticipo", usuario_id: "aud", monto: 100, status: "solicitado", concepto: "x", fecha: new Date().toISOString() } }))).toBe(MSG_AUDITOR)
    expect(falla(() => q({ table: "solicitudes", op: "update", values: { status: "liberado" }, filters: [eq("status", "validado")] }))).toBe(MSG_AUDITOR)
    expect(falla(() => q({ table: "centros", op: "insert", values: { id: "Z", nombre: "Z" } }))).toBe(MSG_AUDITOR)
    expect(falla(() => q({ table: "bitacora", op: "insert", values: { solicitud_id: "ANT-2026-1004", accion: "x" } }))).toBe(MSG_AUDITOR)
    for (const fn of ["adminUsuarios", "marcarPoliza", "cambiarCuenta", "avisar", "recordatorios", "importarUsuarios", "borrarArchivos"])
      expect(falla(() => llamar(fn, {}))).toBe(MSG_AUDITOR)
    expect(falla(() => llamar("subir", { ruta: "CMP-1/x.pdf", nombre: "x.pdf", mime: "application/pdf", base64: "AAAA" }))).toBe(MSG_AUDITOR)
    expect(falla(() => llamar("subir", { ruta: "reportes/x.pdf", nombre: "x.pdf", mime: "application/pdf", base64: "AAAA" }))).toBeNull()
    expect(JSON.stringify(store.rows("solicitudes"))).toBe(antes)
  })
})

describe("reembolsos y captura en SAP", () => {
  it("tesorería solo libera el reembolso que ya tiene su póliza capturada", () => {
    const liberar = (id: string, status = "comprobado") => q({ table: "solicitudes", op: "update", values: { status }, filters: [eq("id", id)] })
    const st = (id: string) => store.rows("solicitudes").find(s => s.id === id)!.status
    const base = store.rows("solicitudes").find(s => s.id === "REE-2026-1002")!
    store.insert("solicitudes", [{ ...base, id: "REE-2026-1009", status: "validado" }, { ...base, id: "REE-2026-1010", status: "validado", poliza_sap: "5100004821" }])
    como("tesoreria")
    expect(liberar("REE-2026-1009").error.message).toMatch(/póliza capturada en SAP/)
    expect(st("REE-2026-1009")).toBe("validado")
    liberar("REE-2026-1010"); expect(st("REE-2026-1010")).toBe("comprobado") // ya estaba capturado
    como("contador"); llamar("marcarPoliza", { solicitudId: "REE-2026-1009", documento: "5100009999", capturada: true })
    como("tesoreria")
    liberar("REE-2026-1009"); expect(st("REE-2026-1009")).toBe("comprobado")
    // Los anticipos no llevan póliza de gasto: se liberan igual que antes
    liberar("ANT-2026-1004", "liberado"); expect(st("ANT-2026-1004")).toBe("liberado")
  })
})

describe("releer impuestos del XML", () => {
  it("corrige IVA y otros impuestos de las facturas ya guardadas", () => {
    const xml = `<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" SubTotal="432.78" Total="500"><cfdi:Conceptos><cfdi:Concepto ClaveProdServ="15101515" Importe="432.781266"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="420.117086" Importe="67.218734" Impuesto="002"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto></cfdi:Conceptos><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="420.12" Importe="67.22" Impuesto="002"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Comprobante>`
    como("usuario")
    const { path } = llamar("subir", { ruta: "REE-2026-1002/g.xml", nombre: "g.xml", mime: "text/xml", base64: Buffer.from(xml).toString("base64") })
    store.insert("comprobantes_cfdi", [{ id: "cf-gas", solicitud_id: "REE-2026-1002", uuid: "049F95D4-4499-436B-9C1B-905F3BAE5832", emisor: "Gasolinera", concepto: "PREMIUM",
      subtotal: 432.78, iva: 134.44, total: 500, cuenta: "6121000005", archivo_url: path }])
    expect(() => llamar("releerImpuestos", { solicitudIds: ["REE-2026-1002"] })).toThrow(/pólizas/)
    como("contador")
    expect(llamar("releerImpuestos", { solicitudIds: ["REE-2026-1002"] })).toMatchObject({ corregidas: 1 })
    expect(store.rows("comprobantes_cfdi").find(c => c.id === "cf-gas")).toMatchObject({ iva: 67.22, otros_impuestos: 12.66 })
    expect(llamar("releerImpuestos", { solicitudIds: ["REE-2026-1002"] })).toMatchObject({ corregidas: 0 })
  })
})
