import { useEffect } from "react"
import { AppShell } from "@/components/layout/AppShell"
import { ParamsContext } from "@/shims/navigation"
import { buscarRuta } from "@/routes"
import { navegar, useUbicacion } from "@/router"
import NotFound from "@/app/not-found"
import type { Sesion } from "@/lib/sesion"


function Redirigir({ a }: { a: string }) {
  useEffect(() => { navegar(a, { replace: true }) }, [a])
  return null
}

export default function App({ usuario }: { usuario: NonNullable<Sesion["usuario"]> }) {
  const { pathname, version } = useUbicacion()
  const hallada = buscarRuta(pathname)

  let contenido: React.ReactNode
  if (!hallada) contenido = <NotFound />
  else if (hallada.ruta.roles && !hallada.ruta.roles.includes(usuario.rol) && !(hallada.ruta.permiso && usuario[hallada.ruta.permiso] === true)) contenido = <Redirigir a="/dashboard" />
  else {
    const Pagina = hallada.ruta.page
    contenido = (
      <ParamsContext.Provider value={hallada.params}>
        <Pagina key={pathname + "#" + version} />
      </ParamsContext.Provider>
    )
  }
  return <AppShell user={usuario}>{contenido}</AppShell>
}


