// Entrada de Google Apps Script. Este archivo se compila a dist/Code.js.
//
//   doGet   sirve la app web
//   api     única función que llama el navegador (google.script.run.api)
//   setup   prepara la instalación: libro, carpeta de Drive, catálogos y primer administrador

import { despachar, soloLectura, type Peticion } from "../core/actions"
import type { Platform, HttpReq } from "../core/platform"
import { SCHEMA } from "../core/schema"
import { SEMILLA } from "../core/seed"
import { SheetsStore } from "./sheets"
import { recordatoriosAnticipos, recordatoriosPendientes, recordatoriosPolizas } from "../core/recordatorios"

declare const SpreadsheetApp: any, PropertiesService: any, Session: any, Utilities: any, ScriptApp: any,
  MailApp: any, UrlFetchApp: any, DriveApp: any, LockService: any, HtmlService: any, console: any

const NOMBRE_APP = "Viáticos Zapata"
const props = () => PropertiesService.getScriptProperties()

function abrirLibro(): any {
  const id = props().getProperty("SPREADSHEET_ID")
  if (id) return SpreadsheetApp.openById(id)
  // Proyecto creado desde una hoja (Extensiones → Apps Script): se usa esa hoja
  const activo = SpreadsheetApp.getActiveSpreadsheet()
  if (activo) return activo
  throw new Error("La instalación no está preparada: ejecuta la función setup desde el editor de Apps Script.")
}

function carpeta(): any {
  const id = props().getProperty("FOLDER_ID")
  if (!id) throw new Error("Falta la carpeta de comprobantes: ejecuta la función setup.")
  return DriveApp.getFolderById(id)
}

/**
 * Dirección de la app para los enlaces de los correos. Los recordatorios salen de un activador
 * programado, y ahí Apps Script puede dar la dirección de prueba (/dev), que solo abren los editores
 * del proyecto: a los demás les sale "No se pudo abrir el archivo". Por eso se usa la dirección
 * publicada (/exec) que se guardó la última vez que alguien abrió la app.
 */
function urlDeLaApp(): string {
  const fija = props().getProperty("APP_URL")
  if (fija) return fija
  let actual = ""
  try { actual = ScriptApp.getService().getUrl() || "" } catch (e) { /* sin servicio web */ }
  if (/\/exec$/.test(actual)) return actual
  return props().getProperty("APP_URL_VISTA") || actual
}
/** Al abrir la app publicada se recuerda su dirección para los correos automáticos. */
function recordarUrl(): void {
  try {
    const actual = ScriptApp.getService().getUrl() || ""
    if (/\/exec$/.test(actual) && props().getProperty("APP_URL_VISTA") !== actual) props().setProperty("APP_URL_VISTA", actual)
  } catch (e) { /* no impide abrir la app */ }
}

function plataforma(): Platform {
  let store: SheetsStore | null = null
  return {
    get store() { return store || (store = new SheetsStore(abrirLibro())) },
    email: () => Session.getActiveUser().getEmail() || "",
    uuid: () => Utilities.getUuid(),
    now: () => new Date(),
    appUrl: () => urlDeLaApp(),
    sendMail: m => MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.text, htmlBody: m.html, name: NOMBRE_APP }),
    mailQuota: () => MailApp.getRemainingDailyQuota(),
    fetchAll: (reqs: HttpReq[]) => UrlFetchApp.fetchAll(reqs.map(r => ({
      url: r.url, method: r.method, contentType: r.contentType, headers: r.headers, payload: r.body, muteHttpExceptions: true,
    }))).map((r: any) => ({ status: r.getResponseCode(), text: r.getContentText() })),

    saveFile: f => {
      const raiz = carpeta()
      const sub = f.ruta.split("/")[0] || "tmp"
      const it = raiz.getFoldersByName(sub)
      const destino = it.hasNext() ? it.next() : raiz.createFolder(sub)
      const archivo = destino.createFile(Utilities.newBlob(Utilities.base64Decode(f.base64), f.mime, f.nombre))
      // Por defecto, quien tenga el enlace dentro de la organización puede abrirlo; el enlace
      // solo lo entrega el servidor a quien puede ver la solicitud. Con ARCHIVOS_COMPARTIR=privado
      // el archivo queda privado y se comparte persona por persona al abrirlo.
      if (props().getProperty("ARCHIVOS_COMPARTIR") !== "privado") {
        try { archivo.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW) } catch (e) { /* cuenta sin dominio: se comparte al abrir */ }
      }
      return "drive:" + archivo.getId()
    },
    fileUrl: (ref, email) => {
      if (/^https:\/\//i.test(ref)) return ref
      if (!ref.startsWith("drive:")) return null
      const id = ref.slice(6)
      try {
        const archivo = DriveApp.getFileById(id)
        if (archivo.getSharingAccess() === DriveApp.Access.PRIVATE && email && archivo.getOwner().getEmail() !== email) archivo.addViewer(email)
      } catch (e) { console.warn("No se pudo compartir el archivo", id, e) }
      return `https://drive.google.com/file/d/${id}/view`
    },
    zipFiles: (archivos, nombreZip, email) => {
      const blobs = archivos.map(a => DriveApp.getFileById(a.ref.slice(6)).getBlob().setName(a.nombre))
      const raiz = carpeta()
      const it = raiz.getFoldersByName("descargas")
      const destino = it.hasNext() ? it.next() : raiz.createFolder("descargas")
      // Un solo ZIP por solicitud: el anterior con ese nombre se manda a la papelera
      const viejos = destino.getFilesByName(nombreZip)
      while (viejos.hasNext()) viejos.next().setTrashed(true)
      const comprimido = Utilities.zip(blobs, nombreZip)
      const zip = destino.createFile(comprimido)
      // El ZIP viaja en la propia respuesta para que la descarga no dependa de la sesión de Drive
      // del navegador (con varias cuentas de Google abiertas, el enlace de Drive responde 403).
      const bytes = comprimido.getBytes()
      const datos = bytes.length <= 20 * 1024 * 1024 ? Utilities.base64Encode(bytes) : undefined
      if (props().getProperty("ARCHIVOS_COMPARTIR") !== "privado") {
        try { zip.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW) } catch (e) { /* cuenta sin dominio */ }
      }
      try { if (zip.getSharingAccess() === DriveApp.Access.PRIVATE && email && zip.getOwner().getEmail() !== email) zip.addViewer(email) } catch (e) { /* sin permiso para compartir */ }
      return { ref: "drive:" + zip.getId(), url: `https://drive.google.com/file/d/${zip.getId()}/view`, datos }
    },
    readFile: ref => {
      if (!ref.startsWith("drive:")) return null
      try { return DriveApp.getFileById(ref.slice(6)).getBlob().getDataAsString("UTF-8") } catch (e) { return null }
    },
    removeFile: ref => { if (ref.startsWith("drive:")) try { DriveApp.getFileById(ref.slice(6)).setTrashed(true) } catch (e) { /* ya no existe */ } },
    log: (...a: any[]) => console.error(...a),
  }
}

export function doGet() {
  recordarUrl()
  return HtmlService.createHtmlOutputFromFile("index")
    .setTitle(NOMBRE_APP)
    .addMetaTag("viewport", "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover")
}

/** Recibe un lote de peticiones en JSON y devuelve el lote de respuestas en JSON. */
export function api(json: string): string {
  let reqs: Peticion[]
  try { reqs = JSON.parse(json); if (!Array.isArray(reqs)) throw 0 } catch (e) { return JSON.stringify([{ error: "Petición inválida" }]) }
  const candado = soloLectura(reqs) ? null : LockService.getScriptLock()
  try {
    if (candado) candado.waitLock(25000)
  } catch (e) {
    return JSON.stringify(reqs.map(() => ({ error: "El sistema está ocupado; intenta de nuevo en unos segundos" })))
  }
  try {
    const res = despachar(plataforma(), reqs.slice(0, 40))
    if (candado) SpreadsheetApp.flush()
    return JSON.stringify(res)
  } finally {
    if (candado) candado.releaseLock()
  }
}

/**
 * Prepara la instalación. Ejecutar una vez desde el editor de Apps Script
 * (menú Ejecutar → setup). Se puede volver a correr sin perder datos.
 */
export function setup() {
  const p = props()
  let libro: any
  if (p.getProperty("SPREADSHEET_ID")) libro = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"))
  else {
    libro = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create(`${NOMBRE_APP} — Base de datos`)
    p.setProperty("SPREADSHEET_ID", libro.getId())
  }
  if (!p.getProperty("FOLDER_ID")) p.setProperty("FOLDER_ID", DriveApp.createFolder(`${NOMBRE_APP} — Comprobantes`).getId())

  const store = new SheetsStore(libro)
  Object.keys(SCHEMA).forEach(t => store.preparar(t))
  const sobrante = libro.getSheetByName("Hoja 1") || libro.getSheetByName("Sheet1")
  if (sobrante && sobrante.getLastRow() === 0 && libro.getSheets().length > 1) libro.deleteSheet(sobrante)

  // Catálogos iniciales, solo si la tabla está vacía
  for (const tabla of Object.keys(SEMILLA) as (keyof typeof SEMILLA)[]) {
    if (store.rows(tabla).length === 0) store.insert(tabla, SEMILLA[tabla] as any[])
  }
  // Primer administrador: quien ejecuta setup
  const yo = Session.getEffectiveUser().getEmail()
  if (store.rows("usuarios").length === 0 && yo) {
    store.insert("usuarios", [{
      id: Utilities.getUuid(), nombre: yo.split("@")[0], iniciales: yo.slice(0, 2).toUpperCase(), correo: yo.toLowerCase(),
      rol: "admin", division: SEMILLA.divisiones[0].codigo, activo: true, notif_correo: true, created_at: new Date().toISOString(),
    }])
  }
  SpreadsheetApp.flush()
  try { activarRecordatorios() } catch (e) { console.warn("No se pudieron programar los recordatorios; ejecuta activarRecordatorios desde el editor.", e) }
  console.log("Base de datos: " + libro.getUrl())
  console.log("Carpeta de comprobantes: " + DriveApp.getFolderById(p.getProperty("FOLDER_ID")).getUrl())
  console.log("Administrador inicial: " + yo)
  console.log("Siguiente paso: Implementar → Nueva implementación → Aplicación web.")
}

/**
 * Revisa los anticipos sin comprobar y manda los recordatorios que toquen.
 * La ejecuta sola, una vez al día, el disparador que crea activarRecordatorios.
 */
export function recordatorios() {
  const candado = LockService.getScriptLock()
  candado.waitLock(30000)
  try {
    const pl = plataforma()
    const r = recordatoriosAnticipos(pl)
    const detenidas = recordatoriosPendientes(pl)
    SpreadsheetApp.flush()
    console.log("Recordatorios de anticipos: " + JSON.stringify(r))
    console.log("Recordatorios de solicitudes detenidas: " + JSON.stringify(detenidas))
    const polizas = recordatoriosPolizas(pl)
    console.log("Recordatorio de pólizas pendientes: " + JSON.stringify(polizas))
    return { ...r, detenidas, polizas }
  } finally { candado.releaseLock() }
}

/**
 * Programa los recordatorios diarios. Ejecutar una vez desde el editor de Apps Script
 * (menú Ejecutar → activarRecordatorios). Se puede volver a correr: no duplica el disparador.
 */
export function activarRecordatorios() {
  ScriptApp.getProjectTriggers().forEach((t: any) => { if (t.getHandlerFunction() === "recordatorios") ScriptApp.deleteTrigger(t) })
  ScriptApp.newTrigger("recordatorios").timeBased().everyDays(1).atHour(8).create()
  console.log("Recordatorios de anticipos: programados todos los días entre 8 y 9 de la mañana.")
}
