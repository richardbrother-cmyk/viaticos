// Entorno de Apps Script simulado: carga el servidor ya compilado (el mismo Code.js
// que se sube a Google) dentro de una VM de Node con imitaciones de los servicios
// de Google. Permite probar doGet/api/setup tal como los llamará Apps Script.
import vm from "node:vm"
import { buildSync } from "esbuild"
import { readFileSync } from "node:fs"
import { LibroFalso } from "./hoja-falsa"

export interface GasFalso {
  api(reqs: { fn: string; args?: any }[]): any[]
  ctx: any
  libro: LibroFalso
  estado: { email: string; correos: any[]; archivos: Record<string, any>; props: Record<string, string>; candados: number; fetch: any[]; disparadores: any[] }
}

/** Compila server/gas/main.ts con las mismas opciones que scripts/build.mjs. */
export function compilarServidor(): string {
  const build = readFileSync("scripts/build.mjs", "utf8")
  const pie = Array.from(build.matchAll(/"(function \w+\([^"]*)"/g)).map(m => m[1]).join("\n")
  const r = buildSync({ entryPoints: ["server/gas/main.ts"], bundle: true, format: "iife", globalName: "App", target: "es2020", write: false })
  return r.outputFiles[0].text + "\n" + pie
}

export function crearGas(codigo: string, email = "admin@empresa.com"): GasFalso {
  const libro = new LibroFalso()
  const estado: GasFalso["estado"] = { email, correos: [], archivos: {}, props: {}, candados: 0, fetch: [], disparadores: [] }
  let n = 0
  const carpeta = (id: string): any => ({
    subs: {} as Record<string, any>,
    getId: () => id, getUrl: () => "https://drive.google.com/drive/folders/" + id,
    getFoldersByName(nombre: string) { const f = this.subs[nombre]; let dado = false; return { hasNext: () => !!f && !dado, next: () => { dado = true; return f } } },
    createFolder(nombre: string) { return (this.subs[nombre] = carpeta(id + "/" + nombre)) },
    getFilesByName(nombre: string) { const fs = Object.values(estado.archivos).filter((f: any) => f.carpeta === id && f.blob.nombre === nombre && !f.papelera); let i = 0; return { hasNext: () => i < fs.length, next: () => fs[i++] } },
    createFile(blob: any) {
      const fid = "f" + ++n
      const f: any = { id: fid, blob, carpeta: id, acceso: "PRIVATE", lectores: [] as string[], papelera: false,
        getBlob: () => ({ bytes: blob.bytes, nombre: blob.nombre, setName(n: string) { return { ...this, nombre: n } } }),
        getId: () => fid, setSharing(a: string) { f.acceso = a }, getSharingAccess: () => f.acceso,
        getOwner: () => ({ getEmail: () => "admin@empresa.com" }), addViewer(e: string) { f.lectores.push(e) }, setTrashed(v: boolean) { f.papelera = v } }
      return (estado.archivos[fid] = f)
    },
  })
  const raiz = carpeta("carpeta-1")
  const ctx: any = {
    console: { log() {}, warn() {}, error: console.error },
    SpreadsheetApp: { openById: () => libro, getActiveSpreadsheet: () => null, create: () => libro, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => estado.props[k] ?? null, setProperty: (k: string, v: string) => { estado.props[k] = v } }) },
    Session: { getActiveUser: () => ({ getEmail: () => estado.email }), getEffectiveUser: () => ({ getEmail: () => "admin@empresa.com" }) },
    Utilities: { getUuid: () => "uuid-" + ++n, base64Decode: (s: string) => Buffer.from(s, "base64"), base64Encode: (b: any) => Buffer.from(b).toString("base64"), newBlob: (bytes: any, mime: string, nombre: string) => ({ bytes, mime, nombre }),
      zip: (blobs: any[], nombre: string) => ({ esZip: true, nombre, contenido: blobs.map(b => ({ nombre: b.nombre, bytes: b.bytes })), getBytes: () => Buffer.from("ZIP:" + nombre) }) },
    ScriptApp: {
      getService: () => ({ getUrl: () => "https://script.google.com/a/macros/empresa.com/s/ABC/exec" }),
      getProjectTriggers: () => estado.disparadores.map((d: any) => ({ getHandlerFunction: () => d.fn, _d: d })),
      deleteTrigger: (t: any) => { estado.disparadores = estado.disparadores.filter((d: any) => d !== t._d) },
      newTrigger: (fn: string) => { const d: any = { fn }; const b: any = { timeBased: () => b, everyDays: (n: number) => { d.dias = n; return b }, atHour: (h: number) => { d.hora = h; return b }, create: () => { estado.disparadores.push(d) } }; return b },
    },
    MailApp: { sendEmail: (m: any) => estado.correos.push(m), getRemainingDailyQuota: () => 1500 },
    UrlFetchApp: { fetchAll: (reqs: any[]) => { estado.fetch.push(...reqs); return reqs.map(() => ({ getResponseCode: () => 200, getContentText: () => "<a:Estado>Vigente</a:Estado>" })) } },
    DriveApp: { Access: { DOMAIN_WITH_LINK: "DOMAIN_WITH_LINK", PRIVATE: "PRIVATE" }, Permission: { VIEW: "VIEW" },
      createFolder: () => raiz, getFolderById: () => raiz, getFileById: (id: string) => { if (!estado.archivos[id]) throw new Error("No existe"); return estado.archivos[id] } },
    LockService: { getScriptLock: () => ({ waitLock() { estado.candados++ }, releaseLock() {} }) },
    HtmlService: { createHtmlOutputFromFile: (f: string) => { const o: any = { archivo: f, metas: {} as Record<string, string>, setTitle(t: string) { o.titulo = t; return o }, addMetaTag(k: string, v: string) { o.metas[k] = v; return o } }; return o } },
  }
  vm.createContext(ctx)
  vm.runInContext(codigo, ctx)
  return { ctx, libro, estado, api: reqs => JSON.parse(ctx.api(JSON.stringify(reqs))) }
}
