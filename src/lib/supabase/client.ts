// Las pantallas se escribieron contra el cliente de Supabase. Este módulo conserva
// esa misma interfaz (`from().select().eq()…`, `auth`, `storage`) pero manda cada
// consulta al servidor de Apps Script, que la resuelve sobre Google Sheets y Drive.
// Así las pantallas y su lógica quedan igual que en la versión original.

import { llamar } from "@/lib/gas"
import { sesion } from "@/lib/sesion"

type Res<T = any> = { data: T; error: { message: string; code?: string } | null }

type Lista = Res<any[] | null>

class Consulta implements PromiseLike<Lista> {
  private q: any
  constructor(table: string) { this.q = { table, op: "select", filters: [] as any[] } }

  select(cols = "*") {
    if (this.q.op !== "select") this.q.returning = true
    this.q.select = cols
    return this
  }
  insert(values: any) { this.q.op = "insert"; this.q.values = values; return this }
  update(values: any) { this.q.op = "update"; this.q.values = values; return this }
  upsert(values: any, o?: { onConflict?: string }) { this.q.op = "upsert"; this.q.values = values; this.q.onConflict = o?.onConflict; return this }
  delete() { this.q.op = "delete"; return this }

  private f(col: string, op: string, val: any, neg = false) { this.q.filters.push({ col, op, val, neg }); return this }
  eq(c: string, v: any) { return this.f(c, "eq", v) }
  neq(c: string, v: any) { return this.f(c, "neq", v) }
  gt(c: string, v: any) { return this.f(c, "gt", v) }
  gte(c: string, v: any) { return this.f(c, "gte", v) }
  lt(c: string, v: any) { return this.f(c, "lt", v) }
  lte(c: string, v: any) { return this.f(c, "lte", v) }
  like(c: string, v: string) { return this.f(c, "like", v) }
  ilike(c: string, v: string) { return this.f(c, "ilike", v) }
  is(c: string, v: any) { return this.f(c, "is", v) }
  in(c: string, v: any[]) { return this.f(c, "in", v) }
  not(c: string, op: string, v: any) { return this.f(c, op, v, true) }

  order(col: string, o?: { ascending?: boolean }) { (this.q.order ||= []).push({ col, asc: o?.ascending !== false }); return this }
  limit(n: number) { this.q.limit = n; return this }
  single() { this.q.single = "single"; return this as unknown as PromiseLike<Res> }
  maybeSingle() { this.q.single = "maybe"; return this as unknown as PromiseLike<Res> }

  then<A = Lista, B = never>(ok?: ((v: Lista) => A | PromiseLike<A>) | null, falla?: ((e: any) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return llamar<Lista>("q", this.q)
      .catch((e: Error): Lista => ({ data: null, error: { message: e.message } }))
      .then(ok, falla)
  }
}

// ── Archivos ─────────────────────────────────────────────────────────────────
function aBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(",")[1] || "")
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })
}

/** Las fotos del teléfono pesan varios MB: se reducen antes de subirlas. */
async function reducirImagen(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size < 900_000) return file
  try {
    const bmp = await createImageBitmap(file)
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bmp.width * escala); canvas.height = Math.round(bmp.height * escala)
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const out = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.85))
    return out && out.size < file.size ? out : file
  } catch { return file }
}

let filaDeSubidas: Promise<unknown> = Promise.resolve()

function almacen() {
  return {
    // Las subidas van de una en una: el servidor atiende una escritura a la vez, y si se mandan
    // diez archivos juntos los últimos se quedan esperando turno hasta que el servidor los rechaza.
    // Si aun así una falla (red, servidor ocupado), se reintenta antes de darla por perdida.
    upload(path: string, file: File, _o?: unknown): Promise<Res<{ path: string } | null>> {
      const tarea = filaDeSubidas.then(async (): Promise<Res<{ path: string } | null>> => {
        let ultimo = "No se pudo subir el archivo"
        for (let intento = 0; intento < 3; intento++) {
          if (intento) await new Promise(r => setTimeout(r, 1500 * intento))
          try {
            const blob = await reducirImagen(file)
            const cambio = blob !== file
            const data = await llamar<{ path: string }>("subir", {
              ruta: path, nombre: cambio ? file.name.replace(/\.[^.]+$/, "") + ".jpg" : file.name,
              mime: blob.type || file.type || "application/octet-stream", base64: await aBase64(blob),
            }, true)
            if (data?.path) return { data, error: null }
          } catch (e) {
            ultimo = (e as Error).message
            // Un archivo que el servidor no acepta (tipo, tamaño) no mejora por insistir
            if (/no permitido|pesa más|vacío|Sesión/i.test(ultimo)) break
          }
        }
        return { data: null, error: { message: ultimo } }
      })
      filaDeSubidas = tarea.catch(() => null)
      return tarea
    },
    async createSignedUrls(rutas: string[], _s?: number): Promise<Res<{ path: string; signedUrl: string | null }[]>> {
      try {
        const { urls } = await llamar<{ urls: Record<string, string | null> }>("urlsDeArchivos", { refs: rutas })
        return { data: rutas.map(r => ({ path: r, signedUrl: aUrlAbrible(urls[r]) })), error: null }
      } catch (e) { return { data: [], error: { message: (e as Error).message } } }
    },
    async createSignedUrl(ruta: string, s?: number): Promise<Res<{ signedUrl: string | null } | null>> {
      const r = await this.createSignedUrls([ruta], s)
      return { data: r.data[0] ? { signedUrl: r.data[0].signedUrl } : null, error: r.error }
    },
    async remove(rutas: string[]): Promise<Res> {
      try { return { data: await llamar("borrarArchivos", { refs: rutas }), error: null } }
      catch (e) { return { data: null, error: { message: (e as Error).message } } }
    },
  }
}

/** En modo demostración el archivo llega como data: y el navegador no deja abrirlo en otra pestaña. */
function aUrlAbrible(url: string | null | undefined): string | null {
  if (!url || !url.startsWith("data:")) return url || null
  const [cab, b64] = url.split(",")
  const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: cab.slice(5).split(";")[0] }))
}

// ── Cliente ──────────────────────────────────────────────────────────────────
const usuarioAuth = () => {
  const u = sesion()?.usuario
  return u ? { id: u.id, email: u.correo } : null
}
const canal = { on() { return canal }, subscribe() { return canal } }

const cliente = {
  from: (tabla: string) => new Consulta(tabla),
  auth: {
    // La identidad la da Google: no hay contraseñas ni cierre de sesión propios.
    getUser: async () => ({ data: { user: usuarioAuth() }, error: null }),
    getSession: async () => ({ data: { session: usuarioAuth() ? { user: usuarioAuth() } : null }, error: null }),
    signOut: async () => ({ error: null }),
  },
  storage: { from: (_bucket: string) => almacen() },
  // No hay tiempo real sobre Sheets; quien lo necesita vuelve a consultar cada cierto tiempo.
  channel: (_n: string) => canal,
  removeChannel: (_c: unknown) => {},
}

export type SupabaseClient = typeof cliente
export function createClient(): SupabaseClient { return cliente }
