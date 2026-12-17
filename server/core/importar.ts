// Carga masiva de usuarios. Recibe las filas ya leídas del archivo (una por persona, con
// las columnas del layout) y las valida todas antes de escribir nada: si una sola fila
// tiene un error no se guarda ninguna, para no dejar la carga a medias.
//
// Una fila actualiza al usuario que ya tenga ese número de empleado (o, si todavía no
// tiene número, ese correo); si no existe, lo crea. Gerente y administrador se indican
// por número de empleado y pueden venir en el mismo archivo.

import type { Ctx } from "./engine"
import type { Row } from "./schema"

export const COLUMNAS_USUARIOS = [
  "numero_empleado", "nombre", "correo", "rol", "centro", "division",
  "gerente_numero_empleado", "administrado_por_numero_empleado", "clabe", "banco", "acceso_polizas", "ver_todo", "ver_arbol", "divisiones_admin", "activo",
] as const

const ROLES = ["usuario", "gerente", "tesoreria", "contador", "admin", "demo", "auditor"]
const MAX_FILAS = 1000
const txt = (v: any) => String(v ?? "").trim()
const siNo = (v: any, porDefecto: boolean): boolean | null => {
  const s = txt(v).toLowerCase()
  if (!s) return porDefecto
  if (["si", "sí", "s", "1", "true", "verdadero", "x", "yes"].includes(s)) return true
  if (["no", "n", "0", "false", "falso"].includes(s)) return false
  return null
}
const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).map(w => w[0]).join("").toUpperCase().slice(0, 3)

export interface ResultadoImportacion {
  ok: boolean; aplicado: boolean; total: number; nuevos: number; actualizados: number
  errores: { fila: number; mensaje: string }[]
}

export function importarUsuarios(c: Ctx, a: { filas: Row[]; aplicar?: boolean }): ResultadoImportacion {
  if (!c.yo) throw new Error("Sesión no válida")
  if (c.rol !== "admin") throw new Error("Solo administración puede hacer cargas masivas de usuarios")
  const filas = Array.isArray(a.filas) ? a.filas : []
  if (!filas.length) throw new Error("El archivo no trae filas de usuarios")
  if (filas.length > MAX_FILAS) throw new Error(`El archivo trae ${filas.length} filas; el máximo por carga es ${MAX_FILAS}`)

  const existentes = c.store.rows("usuarios")
  const centros = new Set(c.store.rows("centros").map(x => txt(x.id).toUpperCase()))
  const divisiones = new Set(c.store.rows("divisiones").map(x => txt(x.codigo)))
  const errores: ResultadoImportacion["errores"] = []
  const err = (i: number, mensaje: string) => errores.push({ fila: i + 2, mensaje }) // +2: encabezado y base 1

  // 1) Cada fila se empareja con un usuario existente (o ninguno) y se le reserva un id
  const plan = filas.map((f, i) => {
    const numero = txt(f.numero_empleado), correo = txt(f.correo).toLowerCase()
    let actual = numero ? existentes.find(u => txt(u.numero_empleado) === numero) : undefined
    if (!actual && correo) {
      const porCorreo = existentes.find(u => txt(u.correo).toLowerCase() === correo)
      if (porCorreo && !txt(porCorreo.numero_empleado)) actual = porCorreo
    }
    return { f, i, numero, correo, actual, id: actual?.id || c.p.uuid() }
  })

  // Índices de "cómo quedaría todo" para resolver referencias y detectar repetidos
  const idPorNumero = new Map<string, string>(), correoFinal = new Map<string, string>(), conCorreo = new Set<string>()
  const tocados = new Set(plan.filter(p => p.actual).map(p => p.id))
  existentes.forEach(u => {
    if (tocados.has(u.id)) return
    if (txt(u.numero_empleado)) idPorNumero.set(txt(u.numero_empleado), u.id)
    if (txt(u.correo)) { correoFinal.set(txt(u.correo).toLowerCase(), u.id); conCorreo.add(u.id) }
  })
  plan.forEach(p => {
    if (!p.numero) return
    if (idPorNumero.has(p.numero)) err(p.i, `El número de empleado ${p.numero} está repetido`)
    else idPorNumero.set(p.numero, p.id)
    const administrado = !!txt(p.f.administrado_por_numero_empleado)
    if (p.correo && !administrado) {
      if (correoFinal.has(p.correo)) err(p.i, `El correo ${p.correo} está repetido o ya lo usa otra persona`)
      else { correoFinal.set(p.correo, p.id); conCorreo.add(p.id) }
    }
  })

  // 2) Validación y armado de cada fila
  const resultado = plan.map(p => {
    const { f, i, numero, correo, actual } = p
    const nombre = txt(f.nombre)
    if (!numero) err(i, "Falta el número de empleado")
    if (!nombre) err(i, "Falta el nombre")

    const numAdmin = txt(f.administrado_por_numero_empleado)
    let administrado_por: string | null = null
    if (numAdmin) {
      if (correo) err(i, "Una persona administrada por otra no lleva correo: deja vacía una de las dos columnas")
      const idAdmin = idPorNumero.get(numAdmin)
      if (!idAdmin) err(i, `No existe el número de empleado ${numAdmin} indicado en administrado_por`)
      else if (idAdmin === p.id) err(i, "Una persona no puede administrarse a sí misma")
      else if (!conCorreo.has(idAdmin)) err(i, `Quien administra (${numAdmin}) debe tener correo`)
      else administrado_por = idAdmin
    } else if (!correo) err(i, "Falta el correo (o indica quién administra sus viáticos)")
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) err(i, `El correo "${correo}" no es válido`)

    let rol = txt(f.rol).toLowerCase() || (actual ? txt(actual.rol) : "usuario") || "usuario"
    if (rol === "tesorería") rol = "tesoreria"
    if (!ROLES.includes(rol)) err(i, `Rol "${txt(f.rol)}" no válido. Usa: ${ROLES.filter(r => r !== "demo").join(", ")}`)
    if (administrado_por && rol !== "usuario") err(i, "Una persona sin correo solo puede tener rol usuario")

    const centro = txt(f.centro).toUpperCase()
    if (!centro) err(i, "Falta el centro de beneficio")
    else if (!centros.has(centro)) err(i, `No existe el centro "${centro}". Dalo de alta primero en Centros`)

    const division = txt(f.division) || (actual ? txt(actual.division) : "")
    if (division && divisiones.size && !divisiones.has(division)) err(i, `No existe la división "${division}"`)

    // Gerente: vacío conserva el que ya tenía (la carga nunca borra); "-" lo quita
    const numGerente = txt(f.gerente_numero_empleado)
    let gerente_id: string | null = actual ? actual.gerente_id ?? null : null
    if (/^(-|ninguno|sin gerente)$/i.test(numGerente)) gerente_id = null
    else if (numGerente) {
      const idG = idPorNumero.get(numGerente)
      if (!idG) err(i, `No existe el número de empleado ${numGerente} indicado como gerente`)
      else if (idG === p.id) err(i, "Una persona no puede ser su propio gerente")
      else gerente_id = idG
    }

    let clabe = txt(f.clabe).replace(/^="?|"$/g, "").replace(/[\s-]/g, "")
    if (/e\+?\d+$/i.test(clabe)) err(i, "La CLABE viene en notación científica: da formato de Texto a esa columna en Excel y vuelve a escribirla")
    else if (clabe && !/^\d{18}$/.test(clabe)) err(i, "La CLABE debe tener 18 dígitos")

    const acceso = siNo(f.acceso_polizas, actual ? actual.acceso_polizas === true : false)
    const verTodo = siNo(f.ver_todo, actual ? actual.ver_todo === true : false)
    if (verTodo === null) err(i, 'ver_todo debe ser "si" o "no"')
    if (verTodo && administrado_por) err(i, "Una persona sin correo no puede tener consulta general")
    const verArbol = siNo(f.ver_arbol, actual ? actual.ver_arbol === true : false)
    if (verArbol === null) err(i, 'ver_arbol debe ser "si" o "no"')
    if (verArbol && administrado_por) err(i, "Una persona sin correo no puede ver a un equipo")
    const activo = siNo(f.activo, actual ? actual.activo !== false : true)
    if (acceso === null) err(i, 'acceso_polizas debe ser "si" o "no"')
    if (activo === null) err(i, 'activo debe ser "si" o "no"')
    if (acceso && administrado_por) err(i, "Una persona sin correo no puede tener acceso a pólizas")

    // Divisiones que valida un administrador (vacío = todas). Si la columna no viene, se conserva lo que tenía
    const divs = f.divisiones_admin === undefined ? txt(actual?.divisiones_admin) : txt(f.divisiones_admin).split(/[,;|\s]+/).filter(Boolean).join(",")
    if (divs && rol !== "admin" && rol !== "tesoreria") err(i, "divisiones_admin solo aplica a usuarios con rol admin o tesoreria")
    else if (divs && divisiones.size) { const mal = divs.split(",").filter(d => !divisiones.has(d)); if (mal.length) err(i, `No existe la división ${mal.join(", ")} indicada en divisiones_admin`) }

    // Quien hace la carga no puede quitarse a sí mismo el acceso de administración
    if (actual && actual.id === c.realId && (rol !== "admin" || activo === false)) err(i, "No puedes quitarte el rol admin ni desactivarte en una carga masiva")

    const fila: Row = {
      ...(actual || { notif_correo: true, suplente_id: null, suplente_desde: null, suplente_hasta: null, created_at: c.p.now().toISOString() }),
      id: p.id, numero_empleado: numero, nombre, iniciales: iniciales(nombre), correo: administrado_por ? null : correo || null,
      rol, centro_id: centro || null, division: division || null, gerente_id, administrado_por,
      clabe: clabe || (actual ? actual.clabe ?? null : null), banco: txt(f.banco) || (actual ? actual.banco ?? null : null),
      acceso_polizas: acceso === true, ver_todo: verTodo === true, ver_arbol: verArbol === true, activo: activo !== false, divisiones_admin: divs || null,
    }
    return { fila, actual }
  })

  // Alguien que administra a otros no puede quedarse sin correo
  resultado.forEach(({ fila }, i) => {
    if (!fila.correo && resultado.some(r => r.fila.administrado_por === fila.id)) err(i, "Esta persona administra a otras: necesita correo")
  })

  const nuevos = resultado.filter(r => !r.actual).length
  const base = { total: filas.length, nuevos, actualizados: filas.length - nuevos }
  errores.sort((x, y) => x.fila - y.fila)
  if (errores.length || !a.aplicar) return { ok: !errores.length, aplicado: false, ...base, errores: errores.slice(0, 200) }

  const cambios = resultado.filter(r => r.actual).map(r => ({ idx: existentes.indexOf(r.actual as Row), fila: r.fila }))
  if (cambios.length) c.store.update("usuarios", cambios)
  const altas = resultado.filter(r => !r.actual).map(r => r.fila)
  if (altas.length) c.store.insert("usuarios", altas)
  c.invalidar("usuarios")
  return { ok: true, aplicado: true, ...base, errores: [] }
}

// ── Saldos iniciales ─────────────────────────────────────────────────────────
// Anticipos que ya se habían entregado antes de usar el sistema. Se cargan como
// anticipos ya liberados, con el saldo pendiente, para que la persona los compruebe
// aquí. No pasan por autorización ni generan póliza de dispersión (ese registro
// contable ya existe en el sistema anterior).

export const COLUMNAS_SALDOS = ["numero_empleado", "saldo_pendiente", "fecha", "concepto", "referencia"] as const
export const ORIGEN_SALDO_INICIAL = "saldo_inicial"

function aNumero(v: any): number {
  const s = txt(v).replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "")
  return /^\d+(\.\d{1,2})?$/.test(s) ? parseFloat(s) : NaN
}
/** Acepta AAAA-MM-DD o DD/MM/AAAA (como lo escribe Excel en español). Devuelve ISO o null. */
function aFecha(v: any): string | null {
  const s = txt(v)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y = 0, mes = 0, d = 0
  if (m) { y = +m[1]; mes = +m[2]; d = +m[3] }
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) { d = +m[1]; mes = +m[2]; y = +m[3] }
  else return null
  const f = new Date(Date.UTC(y, mes - 1, d, 18)) // mediodía en México: el día no cambia por la zona horaria
  return f.getUTCFullYear() === y && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d ? f.toISOString() : null
}

export function importarSaldos(c: Ctx, a: { filas: Row[]; aplicar?: boolean }): ResultadoImportacion {
  if (!c.yo) throw new Error("Sesión no válida")
  if (c.rol !== "admin") throw new Error("Solo administración puede cargar saldos iniciales")
  const filas = Array.isArray(a.filas) ? a.filas : []
  if (!filas.length) throw new Error("El archivo no trae filas de saldos")
  if (filas.length > MAX_FILAS) throw new Error(`El archivo trae ${filas.length} filas; el máximo por carga es ${MAX_FILAS}`)

  const usuarios = c.store.rows("usuarios"), solicitudes = c.store.rows("solicitudes")
  const yaCargados = solicitudes.filter(s => s.origen === ORIGEN_SALDO_INICIAL)
  const errores: ResultadoImportacion["errores"] = []
  const err = (i: number, mensaje: string) => errores.push({ fila: i + 2, mensaje })
  const ahora = c.p.now()
  const anio = ahora.getFullYear()
  let consecutivo = yaCargados.reduce((mx, s) => Math.max(mx, parseInt(String(s.id).split("-").pop() || "0", 10) || 0), 0)
  const clave = (uid: string, ref: string, fecha: string, saldo: number) => ref ? `${uid}|ref|${ref.toLowerCase()}` : `${uid}|${fecha.slice(0, 10)}|${saldo}`
  const vistos = new Set(yaCargados.map(s => clave(s.usuario_id, txt(s.anticipo_ref_externo), txt(s.fecha), Number(s.monto))))

  const nuevas: Row[] = []
  filas.forEach((f, i) => {
    const numero = txt(f.numero_empleado)
    const u = numero ? usuarios.find(x => txt(x.numero_empleado) === numero) : undefined
    if (!numero) err(i, "Falta el número de empleado")
    else if (!u) err(i, `No existe un usuario con el número de empleado ${numero}`)
    else if (u.activo === false) err(i, `El usuario ${numero} está desactivado`)

    const saldo = aNumero(f.saldo_pendiente)
    if (!txt(f.saldo_pendiente)) err(i, "Falta el saldo pendiente")
    else if (!Number.isFinite(saldo) || saldo <= 0) err(i, `El saldo "${txt(f.saldo_pendiente)}" no es un importe válido mayor a cero`)

    const fecha = txt(f.fecha) ? aFecha(f.fecha) : ahora.toISOString()
    if (!fecha) err(i, `La fecha "${txt(f.fecha)}" no es válida. Usa AAAA-MM-DD o DD/MM/AAAA`)
    else if (new Date(fecha).getTime() > ahora.getTime() + 86400000) err(i, "La fecha no puede ser futura")

    const ref = txt(f.referencia).slice(0, 80)
    if (!u || !fecha || !Number.isFinite(saldo) || saldo <= 0) return
    const k = clave(u.id, ref, fecha, saldo)
    if (vistos.has(k)) { err(i, ref ? `El saldo con referencia "${ref}" de ${numero} ya está cargado o viene repetido` : `Ya hay un saldo inicial de ${numero} con esa fecha e importe (o viene repetido). Si son dos anticipos distintos, distínguelos con la columna referencia`); return }
    vistos.add(k)

    const concepto = txt(f.concepto).slice(0, 200) || "Saldo inicial de anticipo"
    nuevas.push({
      id: `SI-${anio}-${String(++consecutivo).padStart(4, "0")}`, tipo: "anticipo", concepto, usuario_id: u.id,
      monto: saldo, status: "liberado", saldo_pendiente: saldo, comprobantes: 0, centro_id: u.centro_id ?? null,
      fecha, created_at: ahora.toISOString(), capturado_por: c.realId, origen: ORIGEN_SALDO_INICIAL,
      anticipo_ref_externo: ref || null, notas: `SALDO_INICIAL${ref ? " · Ref: " + ref : ""}`,
    })
  })

  const base = { total: filas.length, nuevos: nuevas.length, actualizados: 0 }
  errores.sort((x, y) => x.fila - y.fila)
  if (errores.length || !a.aplicar) return { ok: !errores.length, aplicado: false, ...base, errores: errores.slice(0, 200) }

  c.store.insert("solicitudes", nuevas)
  c.store.insert("bitacora", nuevas.map(s => ({
    id: c.p.uuid(), solicitud_id: s.id, accion: "liberado", usuario_id: c.realId, ts: ahora.toISOString(),
    detalle: `Saldo inicial cargado por ${c.real!.nombre}${s.anticipo_ref_externo ? " · Ref: " + s.anticipo_ref_externo : ""}`,
  })))
  // Aviso dentro de la app (sin correo, para no mandar decenas de mensajes de golpe).
  // A quien no tiene correo le llega a quien administra sus viáticos.
  c.store.insert("notificaciones", nuevas.map(s => {
    const u = usuarios.find(x => x.id === s.usuario_id) as Row
    const delegado = !u.correo && u.administrado_por
    return {
      id: c.p.uuid(), usuario_id: delegado ? u.administrado_por : u.id, tipo: "liberacion", leida: false,
      titulo: `${delegado ? u.nombre + ": " : ""}Tienes un saldo de anticipo por comprobar`,
      cuerpo: `Se registró un saldo de ${s.monto.toLocaleString("es-MX", { style: "currency", currency: "MXN" })} · ${s.concepto}. Sube tu comprobación.`,
      solicitud_id: s.id, ref_id: s.id, created_at: ahora.toISOString(),
    }
  }))
  c.invalidar("solicitudes")
  return { ok: true, aplicado: true, ...base, errores: [] }
}
