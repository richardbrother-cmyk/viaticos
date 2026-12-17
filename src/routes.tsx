// Tabla de rutas: equivale a la estructura de carpetas src/app/(app) de la versión
// Next.js. `roles` reproduce los layouts que protegían cada área; el servidor
// aplica además sus propias reglas, así que esto solo decide qué se muestra.
import type { ComponentType } from "react"

import Dashboard from "@/app/(app)/dashboard/page"
import Perfil from "@/app/(app)/perfil/page"
import Notificaciones from "@/app/(app)/notificaciones/page"
import Solicitudes from "@/app/(app)/solicitudes/page"
import Anticipo from "@/app/(app)/solicitudes/anticipo/page"
import Reembolso from "@/app/(app)/solicitudes/reembolso/page"
import Comprobacion from "@/app/(app)/solicitudes/comprobacion/page"
import Cierre from "@/app/(app)/solicitudes/cierre/page"
import Todas from "@/app/(app)/solicitudes/todas/page"
import Detalle from "@/app/(app)/solicitudes/[id]/page"
import Corregir from "@/app/(app)/solicitudes/[id]/corregir/page"
import Gerente from "@/app/(app)/gerente/page"
import GerenteEquipo from "@/app/(app)/gerente/equipo/page"
import GerenteReportes from "@/app/(app)/gerente/reportes/page"
import Tesoreria from "@/app/(app)/tesoreria/page"
import TesoreriaPagados from "@/app/(app)/tesoreria/pagados/page"
import TesoreriaDeudores from "@/app/(app)/tesoreria/deudores/page"
import TesoreriaReportes from "@/app/(app)/tesoreria/reportes/page"
import ContadorPolizas from "@/app/(app)/contador/polizas/page"
import ContadorTrazabilidad from "@/app/(app)/contador/trazabilidad/page"
import ContadorValidacionSat from "@/app/(app)/contador/validacion-sat/page"
import ContadorConciliacionSat from "@/app/(app)/contador/conciliacion-sat/page"
import ContadorCatalogo from "@/app/(app)/contador/catalogo/page"
import ContadorReportes from "@/app/(app)/contador/reportes/page"
import AdminValidar from "@/app/(app)/admin/validar/page"
import AdminBandeja from "@/app/(app)/admin/bandeja/page"
import AdminLiberar from "@/app/(app)/admin/liberar/page"
import AdminUsuarios from "@/app/(app)/admin/usuarios/page"
import AdminCentros from "@/app/(app)/admin/centros/page"
import AdminDivisiones from "@/app/(app)/admin/divisiones/page"
import AdminCatalogo from "@/app/(app)/admin/catalogo/page"
import AdminLimites from "@/app/(app)/admin/limites/page"
import AdminAjustes from "@/app/(app)/admin/ajustes/page"
import AdminReportes from "@/app/(app)/admin/reportes/page"

/** Roles que pueden entrar a cada área. Debe coincidir con NAV_BY_ROL en AppShell. */
export const AREA_ROLES = {
  admin:     ["admin", "demo"],
  /** Catálogos y reportes de administración, que el auditor también consulta */
  consulta:  ["admin", "demo", "auditor"],
  gerente:   ["gerente", "admin", "demo"],
  tesoreria: ["tesoreria", "admin", "demo", "auditor"],
  contador:  ["contador", "admin", "demo", "auditor"],
  todas:     ["tesoreria", "contador", "admin", "demo", "auditor"],
  /** Quien captura solicitudes: todos menos el auditor */
  captura:   ["usuario", "gerente", "tesoreria", "contador", "admin", "demo"],
} as const

interface Ruta {
  path: string; page: ComponentType; roles?: readonly string[]
  /** Columna de permiso del usuario que también da acceso, aunque su rol no esté en `roles` */
  permiso?: string
}

const RUTAS: Ruta[] = [
  { path: "/dashboard", page: Dashboard },
  { path: "/perfil", page: Perfil },
  { path: "/notificaciones", page: Notificaciones },
  { path: "/solicitudes", page: Solicitudes, roles: AREA_ROLES.captura },
  { path: "/solicitudes/anticipo", page: Anticipo, roles: AREA_ROLES.captura },
  { path: "/solicitudes/reembolso", page: Reembolso, roles: AREA_ROLES.captura },
  { path: "/solicitudes/comprobacion", page: Comprobacion, roles: AREA_ROLES.captura },
  { path: "/solicitudes/cierre", page: Cierre, roles: AREA_ROLES.captura },
  { path: "/solicitudes/todas", page: Todas, roles: AREA_ROLES.todas, permiso: "ver_todo" },
  { path: "/solicitudes/:id/corregir", page: Corregir, roles: AREA_ROLES.captura },
  { path: "/solicitudes/:id", page: Detalle },
  { path: "/gerente", page: Gerente, roles: AREA_ROLES.gerente },
  { path: "/gerente/equipo", page: GerenteEquipo, roles: AREA_ROLES.gerente },
  { path: "/gerente/reportes", page: GerenteReportes, roles: AREA_ROLES.gerente, permiso: "ver_todo" },
  { path: "/tesoreria", page: Tesoreria, roles: AREA_ROLES.tesoreria },
  { path: "/tesoreria/pagados", page: TesoreriaPagados, roles: AREA_ROLES.tesoreria },
  { path: "/tesoreria/deudores", page: TesoreriaDeudores, roles: AREA_ROLES.tesoreria },
  { path: "/tesoreria/reportes", page: TesoreriaReportes, roles: AREA_ROLES.tesoreria },
  { path: "/contador/polizas", page: ContadorPolizas, roles: AREA_ROLES.contador, permiso: "acceso_polizas" },
  { path: "/contador/trazabilidad", page: ContadorTrazabilidad, roles: AREA_ROLES.contador },
  { path: "/contador/validacion-sat", page: ContadorValidacionSat, roles: AREA_ROLES.contador },
  { path: "/contador/conciliacion-sat", page: ContadorConciliacionSat, roles: AREA_ROLES.contador },
  { path: "/contador/catalogo", page: ContadorCatalogo, roles: AREA_ROLES.contador },
  { path: "/contador/reportes", page: ContadorReportes, roles: AREA_ROLES.contador },
  { path: "/admin/validar", page: AdminValidar, roles: AREA_ROLES.admin },
  { path: "/admin/bandeja", page: AdminBandeja, roles: AREA_ROLES.admin },
  { path: "/admin/liberar", page: AdminLiberar, roles: AREA_ROLES.admin },
  { path: "/admin/usuarios", page: AdminUsuarios, roles: AREA_ROLES.consulta },
  { path: "/admin/centros", page: AdminCentros, roles: AREA_ROLES.consulta },
  { path: "/admin/divisiones", page: AdminDivisiones, roles: AREA_ROLES.consulta },
  { path: "/admin/catalogo", page: AdminCatalogo, roles: AREA_ROLES.consulta },
  { path: "/admin/limites", page: AdminLimites, roles: AREA_ROLES.consulta },
  { path: "/admin/ajustes", page: AdminAjustes, roles: AREA_ROLES.consulta },
  { path: "/admin/reportes", page: AdminReportes, roles: AREA_ROLES.consulta },
]

export interface Coincidencia { ruta: Ruta; params: Record<string, string> }

export function buscarRuta(pathname: string): Coincidencia | null {
  const partes = pathname.split("/").filter(Boolean)
  for (const ruta of RUTAS) {
    const patron = ruta.path.split("/").filter(Boolean)
    if (patron.length !== partes.length) continue
    const params: Record<string, string> = {}
    const ok = patron.every((seg, i) => {
      if (seg.startsWith(":")) { params[seg.slice(1)] = decodeURIComponent(partes[i]); return true }
      return seg === partes[i]
    })
    if (ok) return { ruta, params }
  }
  return null
}
