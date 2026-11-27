// Navegación de la app. Apps Script sirve una sola página dentro de un marco de
// Google, así que las "rutas" (/solicitudes, /gerente…) se resuelven aquí y se
// reflejan en la parte #… de la dirección para que Atrás/Adelante y los enlaces
// directos sigan funcionando.

import { useSyncExternalStore } from "react"

export interface Ubicacion { pathname: string; search: string; version: number }

let actual: Ubicacion = { pathname: "/dashboard", search: "", version: 0 }
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach(f => f())
const gHist = () => (window as any).google?.script?.history
const gUrl = () => (window as any).google?.script?.url

function partir(href: string): { pathname: string; search: string } {
  const limpio = (href || "").replace(/^#/, "") || "/dashboard"
  const i = limpio.indexOf("?")
  let pathname = i < 0 ? limpio : limpio.slice(0, i)
  if (!pathname.startsWith("/")) pathname = "/" + pathname
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "")
  if (pathname === "/") pathname = "/dashboard"
  return { pathname, search: i < 0 ? "" : limpio.slice(i) }
}

function fijar(href: string) {
  actual = { ...partir(href), version: actual.version }
  window.scrollTo(0, 0)
  avisar()
}

export function navegar(href: string, o: { replace?: boolean } = {}) {
  const { pathname, search } = partir(href)
  const hash = pathname + search
  const h = gHist()
  if (h) { try { o.replace ? h.replace(null, {}, hash) : h.push(null, {}, hash) } catch { /* sin historial */ } }
  else if (o.replace) history.replaceState(null, "", "#" + hash)
  else history.pushState(null, "", "#" + hash)
  fijar(hash)
}

export function atras() { history.back() }

/** Vuelve a montar la pantalla actual para que recargue sus datos. */
export function refrescar() { actual = { ...actual, version: actual.version + 1 }; avisar() }

/** Lee la dirección inicial y escucha Atrás/Adelante. */
export function iniciarRouter(): Promise<void> {
  return new Promise(resolve => {
    const u = gUrl(), h = gHist()
    if (u && h) {
      h.setChangeHandler((e: any) => fijar(e?.location?.hash || ""))
      u.getLocation((loc: any) => {
        // Los correos enlazan con ?p=/ruta porque el parámetro sobrevive al inicio de sesión de Google
        const p = loc?.parameter?.p
        fijar(loc?.hash || (typeof p === "string" ? p : "") || "/dashboard")
        resolve()
      })
      return
    }
    const p = new URLSearchParams(location.search).get("p")
    window.addEventListener("popstate", () => fijar(location.hash))
    window.addEventListener("hashchange", () => fijar(location.hash))
    fijar(location.hash || p || "/dashboard")
    resolve()
  })
}

export function useUbicacion(): Ubicacion {
  return useSyncExternalStore(f => { oyentes.add(f); return () => oyentes.delete(f) }, () => actual)
}
