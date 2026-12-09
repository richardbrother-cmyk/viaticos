"use client"
import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { ES_GASTO, type LineaGasto, type Limite } from "@/lib/gasto"

export interface DatosGasto {
  lineas: LineaGasto[]
  usuarios: Record<string, { nombre: string; numero: string; rol: string; division: string; centro: string }>
  centros: Record<string, string>
  divisiones: Record<string, string>
  cuentas: Record<string, string>
  limites: Limite[]
  loading: boolean
}

/** Carga, una sola vez por pantalla, las líneas de gasto y los catálogos para nombrarlas. */
export function useGasto(): DatosGasto {
  const [d, setD] = useState<DatosGasto>({ lineas: [], usuarios: {}, centros: {}, divisiones: {}, cuentas: {}, limites: [], loading: true })
  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("solicitudes").select("id,tipo,status,fecha,usuario_id,notas").in("status", ["liberado", "comprobado"]),
      sb.from("comprobantes_cfdi").select("solicitud_id,cuenta,nombre_cuenta,total,uuid,emisor,sat_estado,archivo_url,comensales"),
      sb.from("usuarios").select("id,nombre,numero_empleado,rol,division,centro_id"),
      sb.from("centros").select("id,nombre"),
      sb.from("divisiones").select("codigo,nombre"),
      sb.from("cuentas_contables").select("cuenta,nombre"),
      sb.from("limites_gasto").select("*"),
    ]).then(([s, c, u, ce, dv, cu, li]) => {
      const usuarios: DatosGasto["usuarios"] = {}
      ;(u.data || []).forEach((x: any) => { usuarios[x.id] = { nombre: x.nombre, numero: x.numero_empleado || "", rol: x.rol, division: x.division || "", centro: x.centro_id || "" } })
      const cuentas: Record<string, string> = {}; (cu.data || []).forEach((x: any) => { cuentas[x.cuenta] = x.nombre })
      const sols = new Map<string, any>((s.data || []).filter(ES_GASTO).map((x: any) => [x.id, x]))
      const lineas: LineaGasto[] = (c.data || []).filter((x: any) => sols.has(x.solicitud_id) && !String(x.uuid || "").startsWith("CIERRE")).map((x: any) => {
        const sol = sols.get(x.solicitud_id), usr = usuarios[sol.usuario_id]
        return {
          solicitudId: x.solicitud_id, usuarioId: sol.usuario_id, fecha: sol.fecha, division: usr?.division || "", centro: usr?.centro || "",
          cuenta: x.cuenta || "", nombreCuenta: cuentas[x.cuenta] || x.nombre_cuenta || "", total: parseFloat(x.total) || 0,
          uuid: x.uuid || "", emisor: x.emisor || "", satEstado: x.sat_estado || null, conArchivo: !!x.archivo_url, comensales: x.comensales ? Number(x.comensales) : null,
        }
      })
      const centros: Record<string, string> = {}; (ce.data || []).forEach((x: any) => { centros[x.id] = x.nombre })
      const divisiones: Record<string, string> = {}; (dv.data || []).forEach((x: any) => { divisiones[x.codigo] = x.nombre })
      const limites: Limite[] = (li.data || []).map((x: any) => ({ ...x, limite_monto: x.limite_monto ? parseFloat(x.limite_monto) : null, limite_diario: x.limite_diario ? parseFloat(x.limite_diario) : null }))
      setD({ lineas, usuarios, centros, divisiones, cuentas, limites, loading: false })
    })
  }, [])
  return d
}

export const NOTA_GASTO = "Gasto = comprobantes de comprobaciones y reembolsos ya pagados o aplicados. Lo que sigue en revisión no cuenta todavía."
