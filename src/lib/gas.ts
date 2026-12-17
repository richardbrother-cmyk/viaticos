// Canal con el servidor de Apps Script. Todas las llamadas que se hacen en el mismo
// instante viajan juntas en una sola ida y vuelta a `google.script.run.api`, porque
// cada llamada a Apps Script tarda del orden de un segundo.

declare const __DEMO__: boolean

interface Peticion { fn: string; args?: unknown; como?: string | null }

// A nombre de quién se trabaja: el id de un usuario administrado, o null para la cuenta propia.
// Viaja en cada petición y el servidor comprueba que de verdad lo administres.
const K_COMO = "viaticos-como"
let como: string | null = null
try { como = localStorage.getItem(K_COMO) } catch { /* sin almacenamiento */ }
export const actuandoComo = () => como
export function fijarComo(id: string | null) {
  como = id
  try { if (id) localStorage.setItem(K_COMO, id); else localStorage.removeItem(K_COMO) } catch { /* sin almacenamiento */ }
}
interface Respuesta { data?: unknown; error?: string }
interface EnCola { p: Peticion; ok: (v: any) => void; falla: (e: Error) => void }

let cola: EnCola[] = []
let reloj: ReturnType<typeof setTimeout> | null = null

async function enviar(reqs: Peticion[]): Promise<Respuesta[]> {
  const run = (window as any).google?.script?.run
  if (run) {
    return new Promise((resolve, reject) => {
      run.withSuccessHandler((json: string) => { try { resolve(JSON.parse(json)) } catch (e) { reject(e as Error) } })
        .withFailureHandler((e: any) => reject(new Error(e?.message || String(e))))
        .api(JSON.stringify(reqs))
    })
  }
  if (__DEMO__) {
    const { apiDemo } = await import("@/demo/backend")
    return apiDemo(reqs)
  }
  throw new Error("Sin conexión con el servidor de Apps Script")
}

/** Varias pantallas no muestran el error de un guardado: el rechazo al auditor se avisa siempre, desde un solo lugar. */
function error(msg: string): Error {
  if (/auditor es solo de consulta/.test(msg) && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("vz-solo-consulta", { detail: msg }))
  return new Error(msg)
}

async function vaciar() {
  const lote = cola; cola = []; reloj = null
  try {
    const res = await enviar(lote.map(x => x.p))
    lote.forEach((x, i) => {
      const r = res[i]
      if (!r) x.falla(new Error("Sin respuesta del servidor"))
      else if (r.error != null) x.falla(error(r.error))
      else x.ok(r.data)
    })
  } catch (e) {
    lote.forEach(x => x.falla(e instanceof Error ? e : new Error(String(e))))
  }
}

/** Llama a una función del servidor. `solo` la manda aparte (archivos grandes). */
export function llamar<T = any>(fn: string, args?: unknown, solo = false): Promise<T> {
  if (solo) {
    return enviar([{ fn, args, como }]).then(([r]) => {
      if (!r) throw new Error("Sin respuesta del servidor")
      if (r.error != null) throw error(r.error)
      return r.data as T
    })
  }
  return new Promise<T>((ok, falla) => {
    cola.push({ p: { fn, args, como }, ok, falla })
    if (!reloj) reloj = setTimeout(vaciar, 10)
  })
}

/** true cuando la app corre dentro de Apps Script (y no en modo demostración). */
export const enAppsScript = () => !!(window as any).google?.script?.run
