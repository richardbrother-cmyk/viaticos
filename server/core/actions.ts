// Acciones del servidor que no son consultas a tablas: arranque de sesión, alta y
// baja de usuarios, archivos en Drive, avisos por correo y validación ante el SAT.

import { Ctx, ejecutar, type Consulta } from "./engine"
import type { Platform } from "./platform"
import type { Row } from "./schema"
import { impuestosDeCfdi } from "./cfdiImpuestos"
import { importarUsuarios, importarSaldos } from "./importar"
import { recordatoriosAnticipos, recordatoriosPendientes, recordatoriosPolizas } from "./recordatorios"

const ROLES = ["usuario", "gerente", "tesoreria", "contador", "admin", "demo", "auditor"]
const EXT_PERMITIDAS = /\.(xml|pdf|png|jpe?g|webp|heic|heif|gif)$/i
const MAX_BASE64 = 14 * 1024 * 1024 // ~10 MB de archivo

class ErrorAccion extends Error {}
const exigir = (c: Ctx) => { if (!c.yo) throw new ErrorAccion("Sesión no válida") }

function iniciales(nombre: string): string {
  return (nombre || "").split(/\s+/).filter(Boolean).map(w => w[0]).join("").toUpperCase().slice(0, 3)
}
function esc(s: any): string {
  return String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string))
}

// ── Arranque ─────────────────────────────────────────────────────────────────
function boot(c: Ctx) {
  const email = c.p.email()
  if (!c.yo) {
    return {
      email, usuario: null,
      motivo: !email ? "sin_correo" : c.store.rows("usuarios").length === 0 ? "sin_configurar" : "sin_alta",
    }
  }
  const centro = c.yo.centro_id ? c.porId("centros").get(String(c.yo.centro_id)) || null : null
  const mini = (u: Row) => ({ id: u.id, nombre: u.nombre, iniciales: u.iniciales })
  return {
    email, usuario: { ...c.yo, centro }, appUrl: c.p.appUrl(),
    // Quién entró realmente y a nombre de quién más puede capturar
    real: mini(c.real!), administrados: c.administrados().map(mini),
  }
}

// ── Usuarios ─────────────────────────────────────────────────────────────────
function adminUsuarios(c: Ctx, a: { accion: string; body: Row }) {
  exigir(c)
  if (!c.esAdmin) throw new ErrorAccion("No autorizado (no eres admin)")
  const body = a.body || {}
  const usuarios = c.store.rows("usuarios")

  if (a.accion === "createUser") {
    const nombre = String(body.nombre ?? body.name ?? "").trim()
    const correo = String(body.correo ?? body.email ?? "").trim().toLowerCase()
    const numero_empleado = String(body.numero_empleado ?? "").trim()
    if (!numero_empleado) throw new ErrorAccion("Falta el número de empleado")
    if (usuarios.some(u => String(u.numero_empleado || "").trim() === numero_empleado)) throw new ErrorAccion(`Ya existe un usuario con el número de empleado ${numero_empleado}`)
    const administrado_por = body.administrado_por ? String(body.administrado_por) : null
    // Sin correo solo se puede dar de alta a alguien cuyos viáticos captura otra persona
    const rol = administrado_por ? "usuario" : String(body.rol ?? body.role ?? "")
    if (!nombre || !rol) throw new ErrorAccion("Faltan campos requeridos: nombre y rol")
    if (!ROLES.includes(rol)) throw new ErrorAccion("Rol inválido")
    if (c.rol === "demo" && rol !== "usuario") throw new ErrorAccion("Modo demo: solo puedes crear usuarios con rol usuario")
    if (administrado_por) {
      if (correo) throw new ErrorAccion("Un usuario administrado por otra persona no lleva correo")
      const adm = usuarios.find(u => u.id === administrado_por)
      if (!adm || adm.activo === false || !adm.correo) throw new ErrorAccion("Quien administra debe ser un usuario activo con correo")
    } else {
      if (!correo) throw new ErrorAccion("Falta el correo. Si la persona no tiene, indica quién administra sus viáticos")
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new ErrorAccion("El correo no es válido")
      if (usuarios.some(u => String(u.correo || "").toLowerCase() === correo)) throw new ErrorAccion("Ya existe un usuario con ese correo")
    }
    const id = c.p.uuid()
    c.store.insert("usuarios", [{
      id, numero_empleado, nombre, iniciales: iniciales(nombre), correo: correo || null, rol, administrado_por,
      centro_id: body.centro_id ?? body.centro ?? null,
      gerente_id: body.gerente_id ?? body.gerente ?? null,
      division: body.division ?? null,
      clabe: null, banco: null, activo: true, notif_correo: true, acceso_polizas: !administrado_por && body.acceso_polizas === true, ver_todo: !administrado_por && body.ver_todo === true, ver_arbol: !administrado_por && body.ver_arbol === true, divisiones_admin: null,
      suplente_id: null, suplente_desde: null, suplente_hasta: null,
      created_at: c.p.now().toISOString(),
    }])
    c.invalidar("usuarios")
    return { success: true, userId: id }
  }

  if (a.accion === "deleteUser") {
    if (c.rol !== "admin") throw new ErrorAccion("Modo demo: acción no permitida")
    const idx = usuarios.findIndex(u => u.id === body.userId)
    if (idx < 0) throw new ErrorAccion("Usuario no encontrado")
    if (usuarios[idx].id === c.uid) throw new ErrorAccion("No puedes eliminar tu propia cuenta")
    if (usuarios.some(u => u.administrado_por === body.userId && u.activo !== false))
      throw new ErrorAccion("Esta persona administra los viáticos de otros usuarios: reasígnalos antes de eliminarla")
    if (c.store.rows("solicitudes").some(s => s.usuario_id === body.userId))
      throw new ErrorAccion("El usuario tiene solicitudes registradas: desactívalo en lugar de eliminarlo")
    c.store.remove("usuarios", [idx])
    c.invalidar("usuarios")
    return { success: true }
  }

  if (a.accion === "resetPassword")
    throw new ErrorAccion("Aquí no hay contraseñas: cada persona entra con su cuenta de Google de la organización")
  throw new ErrorAccion(`Acción desconocida: ${a.accion}`)
}

/** Cada quien decide si recibe los avisos por correo. */
function preferenciaCorreo(c: Ctx, a: { activo: boolean }) {
  exigir(c)
  // Siempre es la preferencia de quien entró, aunque esté capturando a nombre de otra persona
  const idx = c.store.rows("usuarios").findIndex(u => u.id === c.realId)
  c.store.update("usuarios", [{ idx, fila: { ...c.store.rows("usuarios")[idx], notif_correo: !!a.activo } }])
  c.invalidar("usuarios")
  return { ok: true, activo: !!a.activo }
}

// ── Archivos (Drive) ─────────────────────────────────────────────────────────
function subir(c: Ctx, a: { ruta: string; nombre: string; mime: string; base64: string }) {
  exigir(c)
  const nombre = String(a.nombre || "archivo").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120)
  if (!EXT_PERMITIDAS.test(nombre)) throw new ErrorAccion("Tipo de archivo no permitido (usa XML, PDF o imagen)")
  if (!a.base64 || a.base64.length > MAX_BASE64) throw new ErrorAccion("El archivo está vacío o pesa más de 10 MB")
  const ruta = String(a.ruta || "tmp").replace(/[^\w./-]/g, "_").slice(0, 200)
  const ref = c.p.saveFile({ ruta, nombre, mime: a.mime || "application/octet-stream", base64: a.base64 })
  c.store.insert("archivos", [{ id: ref, ruta, nombre, usuario_id: c.uid, created_at: c.p.now().toISOString() }])
  return { path: ref }
}

/**
 * ¿Puede este usuario abrir el archivo? Tiene que ser uno que subió la app (así nadie
 * consigue acceso a otro archivo del Drive con solo conocer su id) y además ser suyo,
 * o de una solicitud que puede ver.
 */
function puedeAbrir(c: Ctx, ref: string): boolean {
  const referenciado = c.store.rows("comprobantes_cfdi").some(cf =>
    (cf.archivo_url === ref || cf.archivo_pdf_url === ref || cf.archivo_xml_url === ref) && c.puedoVerSolicitud(cf.solicitud_id))
  if (/^https:\/\//i.test(ref)) return referenciado // enlaces heredados: no se concede nada, solo se devuelve
  const registro = c.store.rows("archivos").find(f => f.id === ref)
  if (!registro) return false
  return registro.usuario_id === c.uid || c.esStaff || referenciado
}

function urlsDeArchivos(c: Ctx, a: { refs: string[] }) {
  exigir(c)
  const out: Record<string, string | null> = {}
  for (const ref of (a.refs || []).slice(0, 200)) {
    if (typeof ref !== "string" || !ref) continue
    out[ref] = puedeAbrir(c, ref) ? c.p.fileUrl(ref, c.yo!.correo) : null
  }
  return { urls: out }
}

/** Todos los archivos de una solicitud en un solo ZIP, para quien puede verla. */
function zipComprobantes(c: Ctx, a: { solicitudId: string }) {
  exigir(c)
  const id = String(a.solicitudId || "")
  if (!c.puedoVerSolicitud(id)) throw new ErrorAccion("No encontramos esa solicitud o no tienes permiso para verla")
  const registro = c.store.rows("archivos")
  const usados = new Set<string>(), lista: { ref: string; nombre: string }[] = []
  for (const cf of c.store.rows("comprobantes_cfdi").filter(x => x.solicitud_id === id)) {
    for (const ref of [cf.archivo_url, cf.archivo_xml_url, cf.archivo_pdf_url]) {
      const reg = ref && registro.find(f => f.id === ref) // solo archivos que subió la app
      if (!reg || usados.has(ref)) continue
      usados.add(ref)
      const emisor = String(cf.emisor || "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "").slice(0, 30)
      const original = String(reg.nombre || "archivo").replace(/[\\/:*?"<>|]/g, "_")
      lista.push({ ref, nombre: `${String(lista.length + 1).padStart(2, "0")}_${emisor ? emisor + "_" : ""}${original}` })
    }
  }
  if (!lista.length) throw new ErrorAccion("Esta solicitud no tiene archivos adjuntos")
  const nombre = `comprobantes_${id.replace(/[^\w-]/g, "_")}.zip`
  const zip = c.p.zipFiles(lista, nombre, c.real?.correo || "")
  // Se registra como archivo de la app para poder reemplazarlo o abrirlo después
  const previos = registro.map((f, i) => (f.ruta === `descargas/${nombre}` ? i : -1)).filter(i => i >= 0)
  if (previos.length) c.store.remove("archivos", previos)
  c.store.insert("archivos", [{ id: zip.ref, ruta: `descargas/${nombre}`, nombre, usuario_id: c.realId, created_at: c.p.now().toISOString() }])
  return { url: zip.url, nombre, archivos: lista.length, datos: zip.datos }
}

// ── Captura de pólizas en SAP ────────────────────────────────────────────────
/** Marca la póliza de una solicitud como capturada, con el número de documento que dio SAP, o la desmarca. */
function marcarPoliza(c: Ctx, a: { solicitudId: string; documento?: string; capturada: boolean }) {
  exigir(c)
  if (!(["admin", "demo", "contador"].includes(c.rol) || c.yo!.acceso_polizas === true)) throw new ErrorAccion("No tienes acceso a pólizas")
  const filas = c.store.rows("solicitudes")
  const idx = filas.findIndex(s => s.id === a.solicitudId)
  if (idx < 0) throw new ErrorAccion("No encontramos esa solicitud")
  const documento = String(a.documento ?? "").trim().slice(0, 40)
  if (a.capturada && !documento) throw new ErrorAccion("Escribe el número de documento de SAP")
  const ahora = c.p.now().toISOString()
  const antes = filas[idx]
  const fila = a.capturada
    ? { ...antes, poliza_sap: documento, poliza_capturada_por: c.realId, poliza_capturada_at: ahora }
    : { ...antes, poliza_sap: null, poliza_capturada_por: null, poliza_capturada_at: null }
  c.store.update("solicitudes", [{ idx, fila }])
  c.store.insert("bitacora", [{
    id: c.p.uuid(), solicitud_id: antes.id, accion: a.capturada ? "poliza_capturada" : "poliza_desmarcada", usuario_id: c.realId, ts: ahora,
    detalle: a.capturada
      ? `Póliza capturada en SAP · documento ${documento}${antes.poliza_sap && antes.poliza_sap !== documento ? ` (antes ${antes.poliza_sap})` : ""}`
      : `Se quitó la marca de póliza capturada${antes.poliza_sap ? ` (documento ${antes.poliza_sap})` : ""}`,
  }])
  c.invalidar("solicitudes")
  return { poliza_sap: fila.poliza_sap, poliza_capturada_por: fila.poliza_capturada_por, poliza_capturada_at: fila.poliza_capturada_at, por: a.capturada ? c.real!.nombre : null }
}

// ── Catálogo de cuentas ──────────────────────────────────────────────────────
/**
 * Cambia el número de una cuenta contable y lo lleva a todo lo que la usa (comprobantes,
 * partidas de anticipos y límites de gasto). Si el número nuevo ya existe, las dos cuentas
 * se unen en esa. La cuenta anterior desaparece del catálogo.
 */
function cambiarCuenta(c: Ctx, a: { de: string; a: string; nombre?: string; grupo?: string }) {
  exigir(c)
  if (c.rol !== "admin") throw new ErrorAccion("Solo administración puede cambiar el número de una cuenta")
  const de = String(a.de || "").trim(), nueva = String(a.a || "").trim()
  if (!de || !nueva) throw new ErrorAccion("Indica la cuenta actual y el número nuevo")
  if (!/^[0-9A-Za-z.-]{1,20}$/.test(nueva)) throw new ErrorAccion("El número de cuenta solo lleva letras, números, puntos o guiones")
  if (de === nueva) throw new ErrorAccion("El número nuevo es igual al actual")
  const cat = c.store.rows("cuentas_contables")
  const iDe = cat.findIndex(x => String(x.cuenta) === de)
  if (iDe < 0) throw new ErrorAccion(`La cuenta ${de} no está en el catálogo`)
  const iA = cat.findIndex(x => String(x.cuenta) === nueva)
  const destino = iA >= 0 ? cat[iA] : null
  const nombre = String(a.nombre || "").trim() || (destino ? destino.nombre : cat[iDe].nombre)
  const grupo = String(a.grupo || "").trim() || (destino ? destino.grupo : cat[iDe].grupo)

  const mover = (tabla: string, conNombre: boolean) => {
    const cambios = c.store.rows(tabla).map((fila, idx) => ({ idx, fila }))
      .filter(x => String(x.fila.cuenta ?? "") === de || (conNombre && String(x.fila.cuenta ?? "") === nueva && x.fila.nombre_cuenta !== nombre))
      .map(x => ({ idx: x.idx, fila: { ...x.fila, cuenta: nueva, ...(conNombre ? { nombre_cuenta: nombre } : {}) } }))
    if (cambios.length) { c.store.update(tabla, cambios); c.invalidar(tabla) }
    return cambios.length
  }
  const comprobantes = mover("comprobantes_cfdi", true)
  const partidas = mover("solicitud_items", false)
  const limites = mover("limites_gasto", false)

  if (destino) {
    c.store.update("cuentas_contables", [{ idx: iA, fila: { ...destino, nombre, grupo, activo: true } }])
    c.store.remove("cuentas_contables", [iDe])
  } else {
    c.store.update("cuentas_contables", [{ idx: iDe, fila: { ...cat[iDe], cuenta: nueva, nombre, grupo } }])
  }
  c.invalidar("cuentas_contables")
  c.p.log(`Cuenta ${de} → ${nueva} (${nombre}) por ${c.realId}: ${comprobantes} comprobantes, ${partidas} partidas, ${limites} límites`)
  return { de, a: nueva, nombre, unida: !!destino, comprobantes, partidas, limites }
}

/**
 * Vuelve a leer los impuestos de las facturas ya guardadas, desde su XML. Sirve para las que se
 * cargaron antes de separar el IVA y los otros impuestos (IEPS de combustibles, hospedaje).
 */
function releerImpuestos(c: Ctx, a: { solicitudIds: string[] }) {
  exigir(c)
  if (!(["admin", "demo", "contador"].includes(c.rol) || c.yo!.acceso_polizas === true)) throw new ErrorAccion("No tienes acceso a pólizas")
  const ids = new Set((a.solicitudIds || []).slice(0, 40).map(String))
  const filas = c.store.rows("comprobantes_cfdi")
  const cambios: { idx: number; fila: Row }[] = []
  let leidas = 0, sinXml = 0
  filas.forEach((cf, idx) => {
    if (!ids.has(String(cf.solicitud_id)) || !UUID_RE.test(String(cf.uuid || "").toUpperCase().trim())) return
    let imp = null
    for (const ref of [cf.archivo_xml_url, cf.archivo_url]) {
      const texto = ref ? c.p.readFile(String(ref)) : null
      imp = texto && texto.length < 2_000_000 ? impuestosDeCfdi(texto) : null
      if (imp) break
    }
    if (!imp) { sinXml++; return }
    leidas++
    if ((parseFloat(String(cf.iva)) || 0) !== imp.iva || cf.otros_impuestos === null || cf.otros_impuestos === undefined || cf.otros_impuestos === "" || (parseFloat(String(cf.otros_impuestos)) || 0) !== imp.otros)
      cambios.push({ idx, fila: { ...cf, iva: imp.iva, otros_impuestos: imp.otros } })
  })
  if (cambios.length) { c.store.update("comprobantes_cfdi", cambios); c.invalidar("comprobantes_cfdi") }
  return { leidas, corregidas: cambios.length, sinXml }
}

function borrarArchivos(c: Ctx, a: { refs: string[] }) {
  exigir(c)
  const registro = c.store.rows("archivos")
  const idxs: number[] = []
  for (const ref of a.refs || []) {
    const idx = registro.findIndex(f => f.id === ref)
    if (idx < 0 || !(registro[idx].usuario_id === c.uid || c.rol === "admin")) continue
    c.p.removeFile(ref)
    idxs.push(idx)
  }
  if (idxs.length) c.store.remove("archivos", idxs)
  return { ok: true, borrados: idxs.length }
}

// ── Avisos por correo (sustituyen a las notificaciones push) ─────────────────
function avisar(c: Ctx, a: { userIds: string[]; title: string; body: string; path?: string }) {
  exigir(c)
  const ids = Array.from(new Set(a.userIds || [])).slice(0, 25)
  const titulo = String(a.title || "").slice(0, 150)
  const cuerpo = String(a.body || "").slice(0, 1000)
  if (!ids.length || !titulo) return { ok: true, enviados: 0 }
  const ruta = /^\/[\w\-./?=&%]*$/.test(a.path || "") ? a.path! : "/dashboard"
  const enlace = `${c.p.appUrl()}?p=${encodeURIComponent(ruta)}`
  // A quien no tiene correo se le avisa a través de quien administra sus viáticos
  const destinatarios = ids.map(id => c.porId("usuarios").get(String(id)))
    .filter((u): u is Row => !!u && u.activo !== false)
    .map(u => {
      if (u.correo || !u.administrado_por) return { u, por: null as Row | null }
      return { u: c.porId("usuarios").get(String(u.administrado_por)) as Row, por: u }
    })
    .filter(d => !!d.u && d.u.activo !== false && d.u.notif_correo !== false && !!d.u.correo)
  let enviados = 0
  const motivos: string[] = []
  for (const { u, por } of destinatarios) {
    const asunto = por ? `${por.nombre}: ${titulo}` : titulo
    if (c.p.mailQuota() <= 0) { motivos.push("Se agotó la cuota diaria de correo de Google"); break }
    try {
      c.p.sendMail({
        to: u.correo,
        subject: `Viáticos Zapata · ${asunto}`,
        text: `${asunto}\n\n${cuerpo}\n\nAbrir en la app: ${enlace}\n\nEnviado por ${c.yo!.nombre}.`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(asunto)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 20px">${esc(cuerpo)}</p>
<p style="margin:0 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Aviso automático del sistema de viáticos, generado por una acción de ${esc(c.yo!.nombre)}. Puedes desactivar estos correos en Mi perfil.</p>
</div>`,
      })
      enviados++
    } catch (e: any) { motivos.push(e?.message || String(e)) }
  }
  return { ok: true, enviados, omitidos: ids.length - destinatarios.length, motivos }
}

// ── Recordatorios de anticipos sin comprobar ─────────────────────────────────
// Salen solos una vez al día; desde Ajustes, administración puede ver cuántos hay
// pendientes (enviar: false) o mandarlos en ese momento.
function recordatorios(c: Ctx, a: { enviar?: boolean; polizas?: boolean }) {
  exigir(c)
  if (c.real?.rol !== "admin") throw new ErrorAccion("Solo administración puede enviar los recordatorios")
  const r = recordatoriosAnticipos(c.p, { simular: !a.enviar })
  const detenidas = recordatoriosPendientes(c.p, { simular: !a.enviar })
  if (a.enviar) { c.invalidar("solicitudes"); c.invalidar("notificaciones") }
  // El de pólizas sale solo martes, viernes y cierre de mes; desde Ajustes se puede mandar en cualquier momento
  const polizas = recordatoriosPolizas(c.p, { simular: !a.polizas, forzar: true })
  return { ...r, detenidas, polizas }
}

// ── Validación de CFDI ante el SAT ───────────────────────────────────────────
interface CfdiInput { uuid: string; rfcEmisor: string; rfcReceptor: string; total: number }
const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/
const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/
const TOTAL_RE = /^\d{1,12}(\.\d{1,6})?$/

/** Valida el formato antes de armar el XML SOAP; evita inyección en la consulta. */
function esCfdiValido(x: Partial<CfdiInput>): x is CfdiInput {
  return typeof x?.uuid === "string" && UUID_RE.test(x.uuid.toUpperCase().trim())
    && typeof x.rfcEmisor === "string" && RFC_RE.test(x.rfcEmisor.toUpperCase().trim())
    && typeof x.rfcReceptor === "string" && RFC_RE.test(x.rfcReceptor.toUpperCase().trim())
    && TOTAL_RE.test(String(x.total).replace(/,/g, ""))
}

function validarSat(c: Ctx, a: { cfdis: CfdiInput[] }) {
  exigir(c)
  const cfdis = (Array.isArray(a.cfdis) ? a.cfdis : []).slice(0, 60)
  const validos = cfdis.map(esCfdiValido)
  const reqs = cfdis.filter((_, i) => validos[i]).map(x => {
    let tt = String(x.total).replace(/,/g, "")
    if (!tt.includes(".")) tt += ".00"
    else if (tt.split(".")[1].length === 1) tt += "0"
    const exp = `?re=${x.rfcEmisor.toUpperCase().trim()}&amp;rr=${x.rfcReceptor.toUpperCase().trim()}&amp;tt=${tt}&amp;id=${x.uuid.toUpperCase().trim()}`
    return {
      url: "https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc",
      method: "post" as const, contentType: "text/xml;charset=utf-8",
      headers: { SOAPAction: "http://tempuri.org/IConsultaCFDIService/Consulta" },
      body: `<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tem="http://tempuri.org/"><soapenv:Header/><soapenv:Body><tem:Consulta><tem:expresionImpresa>${exp}</tem:expresionImpresa></tem:Consulta></soapenv:Body></soapenv:Envelope>`,
    }
  })
  let respuestas: { status: number; text: string }[] = []
  let fallo: string | null = null
  try { respuestas = reqs.length ? c.p.fetchAll(reqs) : [] } catch (e: any) { fallo = e?.message || String(e) }

  let k = 0
  const resultados = cfdis.map((x, i) => {
    if (!validos[i]) return { uuid: x?.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: "Datos del CFDI inválidos" }
    const res = respuestas[k++]
    if (fallo || !res) return { uuid: x.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: fallo || "Sin respuesta" }
    if (res.status < 200 || res.status >= 300) return { uuid: x.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: `HTTP ${res.status}` }
    const xml = res.text
    const pick = (...tags: string[]) => {
      for (const t of tags) { const m = xml.match(new RegExp(`<(?:[^:>]+:)?${t}>([^<]+)<\\/(?:[^:>]+:)?${t}>`)); if (m) return m[1].trim() }
      return null
    }
    let estado = pick("Estado")
    if (!estado) estado = xml.includes("Vigente") ? "Vigente" : xml.includes("Cancelado") ? "Cancelado" : "No Encontrado"
    return { uuid: x.uuid, ok: true, metodo: "sat-soap", estado, vigente: estado === "Vigente", codigoEstatus: pick("CodigoEstatus") }
  })
  return { resultados, total: cfdis.length }
}

// ── Despachador ──────────────────────────────────────────────────────────────
/** `como`: id del usuario administrado a nombre de quien se hace la petición (opcional). */
export interface Peticion { fn: string; args?: any; como?: string | null }
export interface Respuesta { data?: any; error?: string }

const ACCIONES: Record<string, (c: Ctx, a: any) => any> = {
  boot, adminUsuarios, preferenciaCorreo, subir, urlsDeArchivos, borrarArchivos, zipComprobantes, marcarPoliza, releerImpuestos, cambiarCuenta, avisar, validarSat, recordatorios,
  importarSaldos: (c, a) => { try { return importarSaldos(c, a) } catch (e: any) { throw new ErrorAccion(e?.message || String(e)) } },
  importarUsuarios: (c, a) => { try { return importarUsuarios(c, a) } catch (e: any) { throw new ErrorAccion(e?.message || String(e)) } },
}

/** Las lecturas no necesitan candado; cualquier otra petición sí. */
export function soloLectura(reqs: Peticion[]): boolean {
  return reqs.every(r => r.fn === "boot" || r.fn === "urlsDeArchivos" || r.fn === "validarSat"
    || (r.fn === "recordatorios" && !r.args?.enviar && !r.args?.polizas)
    || ((r.fn === "importarUsuarios" || r.fn === "importarSaldos") && !r.args?.aplicar) // la revisión previa no escribe
    || (r.fn === "q" && (r.args as Consulta)?.op === "select"))
}

/**
 * El auditor consulta toda la operación y no modifica nada. Solo se le deja lo que no cambia la
 * operación: leer, abrir y descargar archivos, guardar los reportes que genera y sus propios avisos.
 */
function permitidoAlAuditor(r: Peticion): boolean {
  if (["boot", "urlsDeArchivos", "zipComprobantes", "preferenciaCorreo"].includes(r.fn)) return true
  if (r.fn === "subir") return /^reportes\//.test(String(r.args?.ruta || ""))
  if (r.fn !== "q") return false
  const q = r.args as Consulta
  return q?.op === "select" || (q?.table === "notificaciones" && (q.op === "update" || q.op === "delete"))
}
export const MSG_AUDITOR = "El rol auditor es solo de consulta: no puede crear ni modificar información"

export function despachar(p: Platform, reqs: Peticion[]): Respuesta[] {
  let c: Ctx
  try { c = new Ctx(p) } catch (e: any) {
    p.log("No se pudo iniciar el contexto", e && e.stack || e)
    return reqs.map(() => ({ error: "No se pudo leer la base de datos: " + (e?.message || e) }))
  }
  return reqs.map(r => {
    try {
      // Al arrancar se tolera un "como" que ya no es válido: simplemente se entra con la cuenta propia
      try { c.actuarComo(r.como) } catch (e) { if (r.fn !== "boot") throw e }
      if (c.esAuditor && !permitidoAlAuditor(r)) throw new ErrorAccion(MSG_AUDITOR)
      if (r.fn === "q") return { data: ejecutar(c, r.args) }
      const f = ACCIONES[r.fn]
      if (!f) return { error: `Función desconocida: ${r.fn}` }
      return { data: f(c, r.args || {}) }
    } catch (e: any) {
      if (!(e instanceof ErrorAccion) && e?.code !== "403") p.log("Error en", r.fn, e && e.stack || e)
      return { error: e?.message || String(e) }
    }
  })
}
