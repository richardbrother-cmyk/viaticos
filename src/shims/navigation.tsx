// Sustituto de next/navigation: las pantallas conservan sus `useRouter()`,
// `usePathname()`, etc., y aquí se conectan con el router propio de la app.
import { createContext, useContext, useMemo } from "react"
import { navegar, atras, refrescar, useUbicacion } from "@/router"

export const ParamsContext = createContext<Record<string, string>>({})

const router = {
  push: (href: string) => navegar(href),
  replace: (href: string) => navegar(href, { replace: true }),
  back: () => atras(),
  refresh: () => refrescar(),
  prefetch: (_href: string) => {},
}

export function useRouter() { return router }
export function usePathname(): string { return useUbicacion().pathname }
export function useSearchParams(): URLSearchParams {
  const { search } = useUbicacion()
  return useMemo(() => new URLSearchParams(search), [search])
}
export function useParams<T extends Record<string, string> = Record<string, string>>(): T {
  return useContext(ParamsContext) as T
}
