// Motor de consultas: recibe del navegador la misma forma de consulta que la app
// original le hacía a Supabase (`from("x").select(...).eq(...)`) y la resuelve sobre
// las hojas. Las reglas de acceso de `Reglas` equivalen a las políticas RLS de la
// versión Supabase (supabase/policies.sql): aquí es donde vive la seguridad, porque
// el navegador nunca toca la hoja directamente.

import type { Platform, Store } from "./platform"
import { SCHEMA, RELS, TABLAS_PUBLICAS, type Row } from "./schema"
import { anticiposSinComprobar, mensajeAnticipoBloqueado, adminCubre, divisionesDe, leerToleranciaPct, errorDeAjuste, subordinados } from "./negocio"

export interface Filtro { col: string; op: string; val: any; neg?: boolean }
export interface Consulta {
  table: string
  op: "select" | "insert" | "update" | "upsert" | "delete"
  select?: string
  values?: Row | Row[]
  filters?: Filtro[]
  order?: { col: string; asc: boolean }[]
  limit?: number
  single?: "single" | "maybe"
  /** true si después de escribir se pidió `.select()` */
  returning?: boolean
  onConflict?: string
}
export interface Resultado { data: any; error: { message: string; code?: string } | null }

class ErrorApp extends Error { constructor(m: string, public code?: string) { super(m) } }
const RLS = (t: string) => new ErrorApp(`No tienes permiso para esta operación en "${t}"`, "42501")

// ── Contexto: quién llama y ayudas para las reglas ───────────────────────────
export class Ctx {
  /** Quien entró con su cuenta de Google. */
  real: Row | null = null
  /**
   * A nombre de quién se trabaja. Normalmente es la misma persona; cambia cuando alguien
   * captura los viáticos de un usuario sin correo que tiene asignado (ver actuarComo).
   * Todas las reglas de acceso se evalúan contra esta identidad.
   */
  yo: Row | null = null
  private cache: Record<string, Map<string, Row>> = {}

  constructor(public p: Platform) {
    const correo = (p.email() || "").trim().toLowerCase()
    if (correo) {
      this.real = p.store.rows("usuarios").find(u =>
        String(u.correo || "").trim().toLowerCase() === correo && u.activo !== false) || null
    }
    this.yo = this.real
  }

  /**
   * Pasa a trabajar a nombre de un usuario administrado, o vuelve a la cuenta propia.
   * Solo se puede con usuarios activos, sin correo, que tengan a quien entró como administrador.
   */
  actuarComo(id?: string | null) {
    this.yo = this.real
    if (!id || !this.real || id === this.real.id) return
    const u = this.porId("usuarios").get(String(id))
    if (!u || u.activo === false || u.correo || u.administrado_por !== this.real.id)
      throw new ErrorApp("No administras los viáticos de esa persona", "403")
    this.yo = u
  }
  get realId(): string { return this.real?.id || "" }
  get delegado(): boolean { return !!this.real && !!this.yo && this.yo.id !== this.real.id }
  /** Usuarios sin correo cuyos viáticos captura quien entró. */
  administrados(): Row[] {
    if (!this.real) return []
    return this.store.rows("usuarios").filter(u => u.administrado_por === this.realId && u.activo !== false && !u.correo)
  }
  get store(): Store { return this.p.store }
  get uid(): string { return this.yo?.id || "" }
  get rol(): string { return this.yo?.rol || "" }
  get esAdmin() { return this.rol === "admin" || this.rol === "demo" }
  /** Staff para consultar: el auditor ve todo igual que las áreas, pero no escribe (ver `despachar`). */
  get esStaff() { return ["admin", "demo", "tesoreria", "contador", "auditor"].includes(this.rol) }
  /** Rol de solo consulta: puede leer toda la operación y nada más. */
  get esAuditor() { return this.real?.rol === "auditor" || this.rol === "auditor" }
  /**
   * Puede consultar todas las solicitudes: las áreas que pagan y contabilizan, y además
   * quien tenga el permiso de pólizas o el de consulta general (un director, por ejemplo).
   * Los permisos son de solo lectura: no dejan autorizar ni modificar nada.
   */
  get veTodas() { return this.esStaff || this.yo?.acceso_polizas === true || this.yo?.ver_todo === true }

  /** Índice por llave primaria, recalculado cuando la tabla cambia. */
  porId(tabla: string): Map<string, Row> {
    if (!this.cache[tabla]) {
      const pk = SCHEMA[tabla].pk, m = new Map<string, Row>()
      this.store.rows(tabla).forEach(r => m.set(String(r[pk]), r))
      this.cache[tabla] = m
    }
    return this.cache[tabla]
  }
  invalidar(tabla: string) { delete this.cache[tabla]; if (tabla === "usuarios") this.arbol = null }

  private arbol: Set<string> | null = null
  /**
   * Con el permiso "ve a su equipo completo", ¿esta persona está debajo de mí a cualquier nivel?
   * Es solo de consulta: autorizar sigue siendo cosa del gerente directo.
   */
  enMiArbol(usuarioId: any): boolean {
    if (!this.uid || this.yo?.ver_arbol !== true) return false
    if (!this.arbol) this.arbol = subordinados(this.store.rows("usuarios") as any[], this.uid)
    return this.arbol.has(String(usuarioId))
  }

  /** ¿Soy el gerente de este usuario? */
  esMiEquipo(usuarioId: any): boolean {
    const u = this.porId("usuarios").get(String(usuarioId))
    return !!u && !!this.uid && u.gerente_id === this.uid
  }
  esMia(solicitudId: any): boolean {
    const s = this.porId("solicitudes").get(String(solicitudId))
    return !!s && s.usuario_id === this.uid
  }
  puedoVerSolicitud(solicitudId: any): boolean {
    const s = this.porId("solicitudes").get(String(solicitudId))
    if (!s) return false
    // Un borrador todavía no se ha enviado: solo lo ve su dueño
    if (s.status === "borrador") return s.usuario_id === this.uid
    return s.usuario_id === this.uid || this.veTodas || this.esMiEquipo(s.usuario_id) || this.enMiArbol(s.usuario_id)
  }
}

// ── Reglas de acceso por tabla ───────────────────────────────────────────────
const CATALOGOS = ["centros", "divisiones", "limites_gasto", "cuentas_contables", "ajustes"]
const ESTADOS_DE_APROBACION = ["autorizado", "validado", "liberado"]

/** Un ajuste de los que la app conoce tiene que traer un número dentro de sus límites. */
function ajusteValido(r: Row): void {
  const error = errorDeAjuste(String(r.clave), r.valor)
  if (error) throw new ErrorApp(error, "23514")
}

/** El reembolso por excedente de una comprobación no puede pasar de la tolerancia sobre el anticipo. */
function excedenteDentroDelTope(c: Ctx, r: Row): void {
  const aFavor = parseFloat(String(r.excedente_a_favor ?? 0)) || 0
  if (aFavor <= 0) return
  const ant = r.tipo === "comprobacion" && r.anticipo_ref ? c.porId("solicitudes").get(String(r.anticipo_ref)) : null
  if (!ant || ant.usuario_id !== r.usuario_id) throw new ErrorApp("El excedente a favor solo aplica a la comprobación de un anticipo propio", "42501")
  const pct = leerToleranciaPct(c.store.rows("ajustes").find(a => a.clave === "tolerancia_comprobacion_pct")?.valor)
  if (aFavor > (parseFloat(String(ant.monto)) || 0) * pct / 100 + 0.01)
    throw new ErrorApp(`El reembolso por excedente no puede pasar del ${pct}% del anticipo`, "42501")
}

/**
 * Al validar una comprobación que rebasó el anticipo, administración genera el reembolso de la
 * diferencia a favor del colaborador, ya validado y listo para que tesorería lo pague.
 * Solo vale si corresponde exactamente a esa comprobación y no se había generado antes.
 */
function reembolsoDeExcedenteValido(c: Ctx, r: Row): boolean {
  if (!["admin", "demo"].includes(c.rol) || r.tipo !== "reembolso" || r.status !== "validado") return false
  const comp = c.porId("solicitudes").get(String(r.excedente_de || ""))
  if (!comp || comp.tipo !== "comprobacion" || comp.status !== "validado" || comp.usuario_id !== r.usuario_id) return false
  const aFavor = parseFloat(String(comp.excedente_a_favor ?? 0)) || 0
  if (aFavor <= 0 || Math.abs(aFavor - (parseFloat(String(r.monto)) || 0)) > 0.01) return false
  return !c.store.rows("solicitudes").some(s => s.origen === "excedente" && s.excedente_de === comp.id)
}

const Reglas = {
  ver(c: Ctx, t: string, r: Row): boolean {
    if (CATALOGOS.includes(t) || t === "usuarios") return true
    if (t === "solicitudes") return r.usuario_id === c.uid || (r.status !== "borrador" && (c.veTodas || c.esMiEquipo(r.usuario_id) || c.enMiArbol(r.usuario_id)))
    if (t === "solicitud_items" || t === "comprobantes_cfdi") return c.puedoVerSolicitud(r.solicitud_id)
    if (t === "notificaciones") return r.usuario_id === c.uid
    if (t === "bitacora") return r.solicitud_id ? c.puedoVerSolicitud(r.solicitud_id) : c.esStaff
    return false
  },
  insertar(c: Ctx, t: string, r: Row): boolean {
    if (t === "ajustes" && c.esAdmin) ajusteValido(r)
    if (CATALOGOS.includes(t)) return c.esAdmin
    if (t === "solicitudes") {
      // Los sellos de los recordatorios solo los pone el servidor
      if (r.alerta_1_at || r.alerta_2_at || r.alerta_pend_at) return false
      if (r.origen === "excedente") return reembolsoDeExcedenteValido(c, r)
      // Una comprobación puede nacer como borrador: se guarda el avance y se envía después
      const borrador = r.status === "borrador" && r.tipo === "comprobacion"
      if (r.usuario_id !== c.uid || (r.status !== "solicitado" && !borrador)) return false
      // El reembolso por excedente de una comprobación no puede pasar de la tolerancia sobre el anticipo
      excedenteDentroDelTope(c, r)
      return true
    }
    if (t === "solicitud_items") return c.esMia(r.solicitud_id)
    if (t === "comprobantes_cfdi") return c.esMia(r.solicitud_id) || c.esAdmin
    if (t === "notificaciones") return true
    if (t === "bitacora") return !r.solicitud_id || c.puedoVerSolicitud(r.solicitud_id)
    return false // usuarios: solo por la acción de administración
  },
  /** `antes` es la fila actual; `despues`, cómo quedaría. */
  actualizar(c: Ctx, t: string, antes: Row, despues: Row): boolean | "omitir" {
    if (t === "ajustes" && c.esAdmin) ajusteValido(despues)
    if (CATALOGOS.includes(t)) return c.esAdmin || "omitir"
    if (t === "usuarios") {
      if (!c.esAdmin) return "omitir"
      if (despues.id !== antes.id) return false
      // El número de empleado no se repite
      if (despues.numero_empleado && c.store.rows("usuarios").some(u => u.id !== antes.id && String(u.numero_empleado || "").trim() === String(despues.numero_empleado).trim()))
        throw new ErrorApp(`Ya existe un usuario con el número de empleado ${despues.numero_empleado}`, "23505")
      // El correo es la llave de entrada: válido y sin repetir
      if (despues.correo && String(despues.correo).toLowerCase() !== String(antes.correo || "").toLowerCase()) {
        const correo = String(despues.correo).trim().toLowerCase()
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new ErrorApp("El correo no es válido", "23514")
        if (c.store.rows("usuarios").some(u => u.id !== antes.id && String(u.correo || "").toLowerCase() === correo))
          throw new ErrorApp("Ya existe un usuario con ese correo", "23505")
      }
      // Las divisiones asignadas solo tienen sentido en administración y tesorería, y deben existir
      if (despues.divisiones_admin) {
        if (!["admin", "demo", "tesoreria"].includes(despues.rol)) return false
        const validas = new Set(c.store.rows("divisiones").map(d => String(d.codigo)))
        const mal = divisionesDe(despues).filter(d => !validas.has(d))
        if (mal.length) throw new ErrorApp(`No existe la división ${mal.join(", ")}`, "23503")
      }
      // Solo se administra a quien no tiene correo, y lo administra alguien que sí entra a la app
      if (despues.administrado_por) {
        const adm = c.porId("usuarios").get(String(despues.administrado_por))
        if (despues.correo || despues.administrado_por === despues.id || !adm || !adm.correo || adm.activo === false) return false
        if (despues.rol !== "usuario") return false
      }
      // demo no puede convertir a nadie en admin ni tocar a los admin
      return c.rol === "admin" || (despues.rol !== "admin" && antes.rol !== "admin")
    }
    if (t === "solicitudes") {
      const privilegiado = ["admin", "demo", "tesoreria"].includes(c.rol) || c.esMiEquipo(antes.usuario_id)
      if (!privilegiado && antes.usuario_id !== c.uid) return "omitir"
      if (despues.id !== antes.id || despues.usuario_id !== antes.usuario_id) return false
      // Borrador: solo lo toca su dueño, solo sale hacia "solicitado" y nada vuelve a ser borrador
      if (antes.status === "borrador" && (antes.usuario_id !== c.uid || !["borrador", "solicitado"].includes(despues.status) || despues.tipo !== antes.tipo)) return false
      if (antes.status !== "borrador" && despues.status === "borrador") return false
      // Los sellos de los recordatorios solo los pone el servidor
      if ((despues.alerta_pend_at ?? null) !== (antes.alerta_pend_at ?? null)) return false
      if ((despues.alerta_1_at ?? null) !== (antes.alerta_1_at ?? null) || (despues.alerta_2_at ?? null) !== (antes.alerta_2_at ?? null)) return false
      // El vínculo de un reembolso por excedente no se toca, y el importe a favor no puede subir
      if ((despues.origen ?? null) !== (antes.origen ?? null) || (despues.excedente_de ?? null) !== (antes.excedente_de ?? null)) return false
      if ((parseFloat(String(despues.excedente_a_favor ?? 0)) || 0) > (parseFloat(String(antes.excedente_a_favor ?? 0)) || 0) + 0.01) excedenteDentroDelTope(c, despues)
      // Quien captura los viáticos de alguien no puede autorizarlos ni validarlos
      const dueno = c.porId("usuarios").get(String(antes.usuario_id))
      if (despues.status !== antes.status && ["autorizado", "validado"].includes(despues.status)
        && dueno?.administrado_por && dueno.administrado_por === c.realId) return false
      // El registro de captura de la póliza solo cambia por su propia acción (marcarPoliza)
      if (despues.poliza_sap !== antes.poliza_sap || despues.poliza_capturada_por !== antes.poliza_capturada_por || despues.poliza_capturada_at !== antes.poliza_capturada_at) return false
      // Un administrador con divisiones asignadas solo autoriza y valida las de esas divisiones
      // (salvo que sea el gerente directo de la persona)
      if (c.esAdmin && despues.status !== antes.status && ["autorizado", "validado"].includes(despues.status)
        && !c.esMiEquipo(antes.usuario_id) && !adminCubre(c.yo, dueno?.division))
        throw new ErrorApp(`Esta solicitud es de la división ${dueno?.division || "sin división"}, que no tienes asignada (${divisionesDe(c.yo).join(", ")})`, "42501")
      // Un tesorero con divisiones asignadas solo libera los pagos de esas divisiones
      if (c.rol === "tesoreria" && antes.status === "validado" && despues.status !== antes.status && !adminCubre(c.yo, dueno?.division))
        throw new ErrorApp(`Este pago es de la división ${dueno?.division || "sin división"}, que no tienes asignada (${divisionesDe(c.yo).join(", ")})`, "42501")
      // Un reembolso se paga hasta que su póliza está capturada en SAP (el de excedente no lleva póliza propia)
      if (antes.tipo === "reembolso" && antes.status === "validado" && ["comprobado", "liberado"].includes(despues.status)
        && !antes.excedente_de && !String(antes.poliza_sap || "").trim())
        throw new ErrorApp("Este reembolso todavía no tiene su póliza capturada en SAP: no se puede liberar", "42501")
      // El solicitante no puede aprobarse a sí mismo: los estados de aprobación
      // solo los ponen gerente, administración o tesorería.
      if (!privilegiado && despues.status !== antes.status && ESTADOS_DE_APROBACION.includes(despues.status)) return false
      return true
    }
    if (t === "comprobantes_cfdi") {
      const area = ["admin", "demo", "contador"].includes(c.rol), mia = c.esMia(antes.solicitud_id)
      if (!area && !mia) return "omitir"
      // Mientras la solicitud no esté validada todavía se puede corregir
      const abierta = ["borrador", "solicitado", "autorizado", "devuelto"].includes(c.porId("solicitudes").get(String(antes.solicitud_id))?.status)
      if (!area && !abierta) return false // el solicitante ya no toca lo que está validado o pagado
      if (despues.cuenta !== antes.cuenta) {
        // La cuenta contable la corrige administración (o el propio solicitante) antes de validar
        if (!abierta) throw new ErrorApp("La solicitud ya fue validada: la cuenta contable ya no se puede cambiar", "42501")
        if (!c.esAdmin && !mia) return false
        const cuenta = c.porId("cuentas_contables").get(String(despues.cuenta))
        if (!cuenta || cuenta.activo === false) throw new ErrorApp(`La cuenta ${despues.cuenta} no existe en el catálogo o está inactiva`, "23503")
      }
      return true
    }
    if (t === "notificaciones") return antes.usuario_id === c.uid ? despues.usuario_id === c.uid : "omitir"
    return "omitir" // bitácora y partidas no se editan
  },
  borrar(c: Ctx, t: string, r: Row): boolean {
    if (CATALOGOS.includes(t)) return c.rol === "admin" // demo no borra
    // El dueño puede descartar su borrador; lo demás solo lo borra administración
    if (t === "solicitudes") return r.status === "borrador" ? r.usuario_id === c.uid : c.rol === "admin"
    if (t === "solicitud_items") return c.esMia(r.solicitud_id) || c.esAdmin
    if (t === "comprobantes_cfdi") return c.esMia(r.solicitud_id) || c.rol === "admin"
    if (t === "notificaciones") return r.usuario_id === c.uid
    return false
  },
}

/** Banco y CLABE solo los ven el propio usuario y las áreas que pagan o contabilizan. */
function ocultarSensibles(c: Ctx, t: string, r: Row): Row {
  if (t !== "usuarios" || r.id === c.uid || c.esStaff) return r
  return { ...r, clabe: null, banco: null }
}

// ── Select: columnas y tablas anidadas ───────────────────────────────────────
interface Sel { cols: string[] | "*"; embeds: Embed[] }
interface Embed { nombre: string; tabla: string; fk?: string; inner: boolean; sel: Sel }

function partir(s: string): string[] {
  const out: string[] = []; let nivel = 0, cur = ""
  for (const ch of s) {
    if (ch === "(") nivel++
    if (ch === ")") nivel--
    if (ch === "," && nivel === 0) { out.push(cur); cur = "" } else cur += ch
  }
  if (cur.trim()) out.push(cur)
  return out.map(x => x.trim()).filter(Boolean)
}

export function parseSelect(s: string | undefined): Sel {
  const sel: Sel = { cols: [], embeds: [] }
  for (const parte of partir(s && s.trim() ? s : "*")) {
    const m = parte.match(/^(?:(\w+)\s*:\s*)?(\w+)((?:!\w+)*)\s*\(([\s\S]*)\)$/)
    if (m) {
      const hints = m[3].split("!").filter(Boolean)
      sel.embeds.push({
        nombre: m[1] || m[2], tabla: m[2], inner: hints.includes("inner"),
        fk: hints.find(h => h !== "inner" && h !== "left"), sel: parseSelect(m[4]),
      })
    } else if (parte === "*") sel.cols = "*"
    else if (sel.cols !== "*") (sel.cols as string[]).push(parte.includes(":") ? parte.split(":")[1].trim() : parte)
  }
  return sel
}

// ── Filtros ──────────────────────────────────────────────────────────────────
function listaPg(v: any): any[] {
  if (Array.isArray(v)) return v
  return String(v).trim().replace(/^\(|\)$/g, "").split(",").map(x => x.trim().replace(/^"|"$/g, ""))
}
function comparar(a: any, b: any): number {
  const na = typeof a === "number" ? a : Number(a), nb = typeof b === "number" ? b : Number(b)
  if (a !== "" && b !== "" && typeof a !== "boolean" && typeof b !== "boolean" && Number.isFinite(na) && Number.isFinite(nb)) return na - nb
  const sa = String(a), sb = String(b)
  return sa < sb ? -1 : sa > sb ? 1 : 0
}
function igual(a: any, b: any): boolean {
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b)
  if (typeof a === "number" || typeof b === "number") return comparar(a, b) === 0
  return String(a) === String(b)
}
function comoRegex(patron: string, i: boolean): RegExp {
  const esc = String(patron).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*").replace(/_/g, "[\\s\\S]")
  return new RegExp("^" + esc + "$", i ? "i" : "")
}
function cumple(r: Row, f: Filtro): boolean {
  const v = r[f.col]
  if (f.op === "is") { const r1 = f.val === null || f.val === "null" ? v === null || v === undefined : igual(v, f.val); return f.neg ? !r1 : r1 }
  if (v === null || v === undefined) return false // como en SQL: comparar con NULL nunca es verdadero
  let ok: boolean
  switch (f.op) {
    case "eq": ok = igual(v, f.val); break
    case "neq": ok = !igual(v, f.val); break
    case "gt": ok = comparar(v, f.val) > 0; break
    case "gte": ok = comparar(v, f.val) >= 0; break
    case "lt": ok = comparar(v, f.val) < 0; break
    case "lte": ok = comparar(v, f.val) <= 0; break
    case "like": ok = comoRegex(f.val, false).test(String(v)); break
    case "ilike": ok = comoRegex(f.val, true).test(String(v)); break
    case "in": ok = listaPg(f.val).some(x => igual(v, x)); break
    default: throw new ErrorApp(`Operador no soportado: ${f.op}`)
  }
  return f.neg ? !ok : ok
}

// ── Lectura con anidados ─────────────────────────────────────────────────────
function validarTabla(t: string) {
  if (!TABLAS_PUBLICAS.includes(t)) throw new ErrorApp(`La tabla "${t}" no existe`, "42P01")
}

function proyectar(c: Ctx, tabla: string, filas: Row[], sel: Sel, filtros: Filtro[]): Row[] {
  // Filtros sobre un anidado llegan como "anidado.columna"
  const propios = filtros.filter(f => !f.col.includes("."))
  const base = filas.filter(r => propios.every(f => cumple(r, f)))

  const anidados = sel.embeds.map(e => {
    validarTabla(e.tabla)
    const rels = RELS[tabla]?.[e.tabla]
    if (!rels) throw new ErrorApp(`No hay relación entre "${tabla}" y "${e.tabla}"`)
    const rel = (e.fk && rels.find(r => r.fk === e.fk)) || rels[0]
    const fs = filtros.filter(f => f.col.startsWith(e.nombre + ".") || f.col.startsWith(e.tabla + "."))
      .map(f => ({ ...f, col: f.col.slice(f.col.indexOf(".") + 1) }))
    const visibles = c.store.rows(e.tabla).filter(r => Reglas.ver(c, e.tabla, r))
    const hijos = proyectarConOrigen(c, e.tabla, visibles, e.sel, fs)
    const indice = new Map<string, Row[]>()
    const clave = rel.kind === "many" ? rel.fk : SCHEMA[e.tabla].pk
    hijos.forEach(h => {
      const k = String(h.origen[clave])
      if (!indice.has(k)) indice.set(k, [])
      indice.get(k)!.push(h.salida)
    })
    return { e, rel, indice }
  })

  const pk = SCHEMA[tabla].pk
  const salida: Row[] = []
  for (const r0 of base) {
    const r = ocultarSensibles(c, tabla, r0)
    let o: Row = {}
    if (sel.cols === "*") o = { ...r }
    else for (const col of sel.cols) o[col] = r[col] === undefined ? null : r[col]
    let descartar = false
    for (const { e, rel, indice } of anidados) {
      if (rel.kind === "many") {
        const lista = indice.get(String(r[pk])) || []
        if (e.inner && !lista.length) { descartar = true; break }
        o[e.nombre] = lista
      } else {
        const uno = r[rel.fk] == null ? null : (indice.get(String(r[rel.fk])) || [])[0] || null
        if (e.inner && !uno) { descartar = true; break }
        o[e.nombre] = uno
      }
    }
    if (!descartar) salida.push(o)
  }
  return salida
}

/** Igual que proyectar, pero conserva la fila original para poder indexar los anidados. */
function proyectarConOrigen(c: Ctx, tabla: string, filas: Row[], sel: Sel, filtros: Filtro[]) {
  const propios = filtros.filter(f => !f.col.includes("."))
  return filas.filter(r => propios.every(f => cumple(r, f))).map(origen => {
    const salida = proyectar(c, tabla, [origen], sel, filtros.filter(f => f.col.includes(".")))[0]
    return { origen, salida }
  }).filter(x => x.salida)
}

function ordenar(filas: Row[], orden: { col: string; asc: boolean }[] | undefined): Row[] {
  if (!orden?.length) return filas
  return filas.slice().sort((a, b) => {
    for (const o of orden) {
      const va = a[o.col], vb = b[o.col]
      const na = va === null || va === undefined, nb = vb === null || vb === undefined
      if (na && nb) continue
      if (na) return o.asc ? 1 : -1 // como Postgres: nulos al final en asc, al inicio en desc
      if (nb) return o.asc ? -1 : 1
      const d = comparar(va, vb)
      if (d) return o.asc ? d : -d
    }
    return 0
  })
}

// ── Escritura ────────────────────────────────────────────────────────────────
function conDefaults(c: Ctx, tabla: string, v: Row): Row {
  const def = SCHEMA[tabla].defaults || {}
  const r: Row = { ...v }
  for (const k of Object.keys(def)) {
    if (r[k] !== undefined && r[k] !== null && r[k] !== "") continue
    const d = def[k]
    r[k] = d === "uuid" ? c.p.uuid() : d === "now" ? c.p.now().toISOString() : d
  }
  for (const k of Object.keys(r)) if (r[k] === undefined) r[k] = null
  return r
}

function insertar(c: Ctx, tabla: string, valores: Row[]): Row[] {
  const pk = SCHEMA[tabla].pk
  const nuevas = valores.map(v => {
    const r = conDefaults(c, tabla, v)
    if (tabla === "bitacora") {
      r.usuario_id = c.uid // la bitácora siempre queda a nombre de quien actúa…
      if (c.delegado) r.detalle = `${r.detalle || ""} · capturado por ${c.real!.nombre}`.replace(/^ · /, "") // …y dice quién lo capturó
    }
    if (tabla === "solicitudes") r.capturado_por = c.delegado ? c.realId : null
    if (tabla === "notificaciones") {
      // Quien no tiene correo no entra a la app: sus avisos los recibe quien administra sus viáticos
      const dest = c.porId("usuarios").get(String(r.usuario_id))
      if (dest && !dest.correo && dest.administrado_por) {
        r.titulo = `${dest.nombre}: ${r.titulo || ""}`
        r.usuario_id = dest.administrado_por
      }
    }
    if (r[pk] === null || r[pk] === undefined || r[pk] === "") throw new ErrorApp(`Falta "${pk}" en ${tabla}`, "23502")
    if (!Reglas.insertar(c, tabla, r)) throw RLS(tabla)
    return r
  })
  // Regla de negocio: no se pide otro anticipo mientras haya uno pagado sin comprobar
  if (tabla === "solicitudes" && nuevas.some(r => r.tipo === "anticipo")) {
    const pendientes = anticiposSinComprobar(c.store.rows("solicitudes").filter(s => s.usuario_id === c.uid) as any[])
    if (pendientes.length) throw new ErrorApp(mensajeAnticipoBloqueado(pendientes), "ANTICIPO_PENDIENTE")
  }
  const existentes = c.porId(tabla), vistos = new Set<string>()
  for (const r of nuevas) {
    const k = String(r[pk])
    if (existentes.has(k) || vistos.has(k)) throw new ErrorApp(`duplicate key: ya existe un registro con ${pk} = ${k}`, "23505")
    vistos.add(k)
  }
  c.store.insert(tabla, nuevas)
  c.invalidar(tabla)
  return nuevas
}

function actualizar(c: Ctx, tabla: string, cambios: Row, filtros: Filtro[]): Row[] {
  const filas = c.store.rows(tabla)
  const aplicar: { idx: number; fila: Row }[] = []
  filas.forEach((r, idx) => {
    if (!Reglas.ver(c, tabla, r) || !filtros.every(f => cumple(r, f))) return
    const despues = { ...r, ...cambios }
    const permiso = Reglas.actualizar(c, tabla, r, despues)
    if (permiso === "omitir") return
    if (!permiso) throw RLS(tabla)
    aplicar.push({ idx, fila: despues })
  })
  if (aplicar.length) { c.store.update(tabla, aplicar); c.invalidar(tabla) }
  return aplicar.map(a => a.fila)
}

function borrar(c: Ctx, tabla: string, filtros: Filtro[]): Row[] {
  const filas = c.store.rows(tabla)
  const idxs: number[] = [], borradas: Row[] = []
  filas.forEach((r, idx) => {
    if (Reglas.ver(c, tabla, r) && filtros.every(f => cumple(r, f)) && Reglas.borrar(c, tabla, r)) { idxs.push(idx); borradas.push(r) }
  })
  if (!idxs.length) return []
  c.store.remove(tabla, idxs)
  c.invalidar(tabla)
  if (tabla === "solicitudes") {
    // Lo que cuelga de la solicitud se va con ella
    const ids = new Set(borradas.map(r => r.id))
    for (const hija of ["solicitud_items", "comprobantes_cfdi"]) {
      const hs = c.store.rows(hija).map((r, i) => (ids.has(r.solicitud_id) ? i : -1)).filter(i => i >= 0)
      if (hs.length) { c.store.remove(hija, hs); c.invalidar(hija) }
    }
  }
  return borradas
}

// ── Punto de entrada ─────────────────────────────────────────────────────────
export function ejecutar(c: Ctx, q: Consulta): Resultado {
  try {
    if (!c.yo) throw new ErrorApp("Sesión no válida", "401")
    validarTabla(q.table)
    const filtros = q.filters || []
    filtros.forEach(f => { if (!/^[\w.]+$/.test(f.col)) throw new ErrorApp("Filtro inválido") })
    const sel = parseSelect(q.select)
    let filas: Row[]

    if (q.op === "select") {
      filas = c.store.rows(q.table).filter(r => Reglas.ver(c, q.table, r))
    } else {
      if (q.op === "delete" || q.op === "update") {
        if (!filtros.length) throw new ErrorApp("Falta el filtro: no se permite modificar toda la tabla")
      }
      if (q.op === "insert") filas = insertar(c, q.table, ([] as Row[]).concat(q.values || []))
      else if (q.op === "update") filas = actualizar(c, q.table, (q.values || {}) as Row, filtros)
      else if (q.op === "delete") filas = borrar(c, q.table, filtros)
      else if (q.op === "upsert") {
        const col = q.onConflict || SCHEMA[q.table].pk
        filas = []
        for (const v of ([] as Row[]).concat(q.values || [])) {
          const existe = c.store.rows(q.table).some(r => igual(r[col], v[col]))
          const r = existe
            ? actualizar(c, q.table, v, [{ col, op: "eq", val: v[col] }])
            : insertar(c, q.table, [v])
          if (existe && !r.length) throw RLS(q.table)
          filas.push(...r)
        }
      } else throw new ErrorApp("Operación no soportada")
      if (!q.returning) return { data: null, error: null }
    }

    // En lecturas los filtros aplican aquí; en escrituras ya se aplicaron arriba.
    let data = proyectar(c, q.table, ordenarAntes(filas, q), sel, q.op === "select" ? filtros : [])
    if (q.limit != null) data = data.slice(0, q.limit)
    if (q.single) {
      if (data.length === 1) return { data: data[0], error: null }
      if (q.single === "maybe" && data.length === 0) return { data: null, error: null }
      return { data: null, error: { message: data.length ? "Se esperaba un solo registro y hay varios" : "No se encontró el registro", code: "PGRST116" } }
    }
    return { data, error: null }
  } catch (e: any) {
    if (!(e instanceof ErrorApp)) c.p.log("Error en consulta", q.table, q.op, e && e.stack || e)
    return { data: null, error: { message: e?.message || String(e), code: e?.code } }
  }
}

function ordenarAntes(filas: Row[], q: Consulta) { return ordenar(filas, q.order) }
