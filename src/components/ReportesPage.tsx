"use client"
import type { LucideIcon } from "lucide-react"
import { BarChart3, Building2, BookOpen, User, Clock, FileX, Calendar, ChevronDown, ChevronRight, ExternalLink, Download, Hourglass, ReceiptText, Timer, PencilLine, UserCheck, Ban, DatabaseZap, Layers, GitCompareArrows, Gauge, FileCheck2, Wallet, Workflow, Calculator } from "lucide-react"
import { EstadoCuenta } from "@/components/reportes/EstadoCuenta"
import { TiemposFlujo } from "@/components/reportes/TiemposFlujo"
import { CorreccionesCuenta } from "@/components/reportes/CorreccionesCuenta"
import { PendientesResponsable } from "@/components/reportes/PendientesResponsable"
import { Rechazos } from "@/components/reportes/Rechazos"
import { CapturaSap } from "@/components/reportes/CapturaSap"
import { useUsuario } from "@/lib/UsuarioContext"
import { GastoComparativo } from "@/components/reportes/GastoComparativo"
import { GastoLimites } from "@/components/reportes/GastoLimites"
import { CalidadComprobantes } from "@/components/reportes/CalidadComprobantes"
import { useRouter } from "next/navigation"
import { aCSV, descargarCSV } from "@/lib/csv"
import { useState, useEffect, useMemo } from "react"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts"
import { CHART_COLORS, AGING_COLORS, ChartTooltip, ChartLegend, axisTick, gridProps, barRadius, barCursor, lineCursor } from "@/components/ui/chart"
import { SkeletonCards, SkeletonTable } from "@/components/ui/Skeleton"

const COLORS = CHART_COLORS
const SERIES = { anticipos: "Anticipos", reembolsos: "Reembolsos", comprobaciones: "Comprobaciones" }
const MESES = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"]
const MESES_LARGOS = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]

type Tab = "resumen" | "antiguedad" | "area" | "cuenta" | "usuario" | "sincomprobar" | "estadocuenta" | "tiempos" | "correcciones" | "pendientes" | "rechazos" | "captura" | "division" | "comparativo" | "limites" | "calidad"
type Seccion = "resumen" | "gasto" | "deudores" | "flujo" | "contabilidad"

/** Un anticipo ya pagado que todavía tiene saldo por comprobar. */
interface Pendiente {
  id: string; usuarioId: string; nombre: string; iniciales: string; numero: string
  areaId: string; area: string; depto: string
  fecha: string; dias: number; monto: number; saldo: number; concepto: string; status: string
  saldoInicial: boolean; referencia: string
  /** Comprobaciones ligadas a este anticipo y cuántas siguen en revisión */
  comprobaciones: number; enProceso: number
}

const colorDias = (d: number) => d > 60 ? "var(--danger)" : d > 30 ? "var(--warn)" : d > 15 ? "var(--st-orange)" : "var(--success)"

/** Detalle de anticipos pendientes: fechas, concepto y avance; cada renglón abre la solicitud. */
function ListaAnticipos({ items, conPersona = false, abrir }: { items: Pendiente[]; conPersona?: boolean; abrir: (id: string) => void }) {
  return (
    <table className="t" style={{ fontSize: 12.5, background: "var(--surface-2)" }}>
      <thead>
        <tr>
          <th>Anticipo</th>{conPersona && <th>Persona</th>}<th>Fecha</th><th className="num">Días</th>
          <th>Concepto</th><th>Comprobación</th><th className="num">Entregado</th><th className="num">Saldo</th><th></th>
        </tr>
      </thead>
      <tbody>
        {items.map(a => (
          <tr key={a.id} style={{ cursor: "pointer" }} title="Abrir el detalle del anticipo" onClick={() => abrir(a.id)}>
            <td className="mono" style={{ whiteSpace: "nowrap" }}>
              {a.id}
              {a.saldoInicial && <div style={{ fontSize: 10.5, color: "var(--text-3)" }}>Saldo inicial{a.referencia ? ` · ${a.referencia}` : ""}</div>}
            </td>
            {conPersona && <td>{a.nombre}{a.numero && <div className="mono" style={{ fontSize: 10.5, color: "var(--text-3)" }}>No. {a.numero}</div>}</td>}
            <td style={{ whiteSpace: "nowrap" }}>{fmtFecha(a.fecha)}</td>
            <td className="num"><span style={{ fontWeight: 600, color: colorDias(a.dias) }}>{a.dias}d</span></td>
            <td style={{ maxWidth: 260 }}>{a.concepto || "—"}</td>
            <td style={{ color: a.enProceso ? "var(--accent)" : a.comprobaciones ? "var(--text-2)" : "var(--text-3)", whiteSpace: "nowrap" }}>
              {a.enProceso ? `${a.enProceso} en revisión` : a.comprobaciones ? `${a.comprobaciones} ${a.comprobaciones === 1 ? "enviada" : "enviadas"}` : "Sin enviar"}
            </td>
            <td className="num">{fmtMXN(a.monto)}</td>
            <td className="num" style={{ fontWeight: 600, color: "var(--warn)" }}>{fmtMXN(a.saldo)}</td>
            <td style={{ width: 28, color: "var(--text-3)" }}><ExternalLink size={13} strokeWidth={2}/></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function ReportesPage() {
  const [tab, setTab] = useState<Tab>("resumen")
  const [filtroMes,  setFiltroMes]  = useState<string>("todos")
  const [filtroArea, setFiltroArea] = useState<string>("todos")
  const [bucketSel,  setBucketSel]  = useState<string | null>(null)  // bucket name for antiguedad filter
  const router = useRouter()
  const yo = useUsuario() as { rol: string; acceso_polizas?: boolean }
  const veCaptura = ["admin", "demo", "contador", "auditor"].includes(yo.rol) || yo.acceso_polizas === true
  const abrirSolicitud = (id: string) => router.push(`/solicitudes/${id}`)
  const [deudorAbierto, setDeudorAbierto] = useState<string | null>(null)
  const [areaAbierta,   setAreaAbierta]   = useState<string | null>(null)
  const [solicitudes, setSolicitudes] = useState<any[]>([])
  const [comprobantes,setComprobantes]= useState<any[]>([])
  const [cuentasMap,  setCuentasMap]  = useState<Record<string,string>>({})
  const [centros,     setCentros]     = useState<any[]>([])
  const [usuarios,    setUsuarios]    = useState<any[]>([])
  const [loading,     setLoading]     = useState(true)
  const [anio,        setAnio]        = useState(new Date().getFullYear())

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("solicitudes").select("id,tipo,status,monto,fecha,usuario_id,saldo_pendiente,anticipo_ref,centro_id,concepto,origen,anticipo_ref_externo").order("fecha",{ascending:false}),
      sb.from("comprobantes_cfdi").select("solicitud_id,cuenta,nombre_cuenta,total"),
      sb.from("cuentas_contables").select("cuenta,nombre"),
      sb.from("centros").select("*"),
      sb.from("usuarios").select("id,nombre,iniciales,centro_id,numero_empleado"),
    ]).then(([s,comps,ctas,c,u]) => {
      setSolicitudes(s.data||[])
      setComprobantes(comps.data||[])
      const cmap: Record<string,string> = {}
      ;(ctas.data || []).forEach((c:any) => { cmap[c.cuenta] = c.nombre })
      setCuentasMap(cmap)
      setCentros(c.data||[])
      setUsuarios(u.data||[])
      setLoading(false)
    })
  }, [])

  const del_anio = useMemo(() =>
    solicitudes.filter(s => new Date(s.fecha).getFullYear() === anio), [solicitudes, anio])

  // ── Resumen KPIs (excluye rechazados + dedup + filtroMes opcional) ──
  const kpis = useMemo(() => {
    const PAGADOS = ["liberado","comprobado"]
    const anticiposConComp = new Set(
      del_anio.filter((s:any) => s.anticipo_ref).map((s:any) => s.anticipo_ref)
    )
    const pagados = del_anio.filter((s:any) => {
      if (!PAGADOS.includes(s.status)) return false
      if (s.tipo === "anticipo" && anticiposConComp.has(s.id)) return false
      // Aplicar filtro de mes si está activo
      if (filtroMes !== "todos") {
        const m = new Date(s.fecha).getMonth()
        if (String(m) !== filtroMes) return false
      }
      return true
    })
    const total = (tipo?: string) =>
      pagados.filter((s:any) => !tipo || s.tipo === tipo)
             .reduce((a:number,s:any) => a + parseFloat(s.monto||0), 0)
    const count = (tipo?: string) =>
      pagados.filter((s:any) => !tipo || s.tipo === tipo).length

    const rechazadas = del_anio.filter((s:any) => {
      if (s.status !== "rechazado") return false
      if (filtroMes !== "todos") {
        const m = new Date(s.fecha).getMonth()
        if (String(m) !== filtroMes) return false
      }
      return true
    }).length
    const comps      = pagados.filter((s:any) => s.tipo === "comprobacion")

    return [
      { label:"Total gestionado", value:fmtMXN(total()),             sub:`${count()} gestionadas`,        color:"var(--accent)" },
      { label:"Anticipos",         value:fmtMXN(total("anticipo")),    sub:`${count("anticipo")} sin comp.` },
      { label:"Reembolsos",        value:fmtMXN(total("reembolso")),   sub:`${count("reembolso")} gestionados` },
      { label:"Saldo pendiente",   value:fmtMXN(
          solicitudes.filter((s:any)=>s.tipo==="anticipo"&&parseFloat(s.saldo_pendiente)>0&&["liberado","parcial"].includes(s.status))
                     .reduce((a:number,s:any)=>a+parseFloat(s.saldo_pendiente),0)
        ), sub:"anticipos abiertos", color:"var(--warn)" },
      { label:"Rechazadas",        value:rechazadas,                    sub:"solicitudes", color:rechazadas>0?"var(--danger)":undefined },
      { label:"Comprobadas",       value:fmtMXN(comps.reduce((a:number,s:any)=>a+parseFloat(s.monto||0),0)),
        sub:`${comps.length} comprobaciones`, color:"var(--success)" },
    ]
  }, [del_anio, solicitudes, filtroMes])

  // ── Gastos por mes (excluye anticipos con comp y rechazados) ──────────
  const porMes = useMemo(() => {
    const _withComp = new Set(del_anio.filter((s:any)=>s.anticipo_ref).map((s:any)=>s.anticipo_ref))
    const arr = MESES.map(m => ({ mes:m, anticipos:0, reembolsos:0, comprobaciones:0, total:0 }))
    del_anio.filter((s:any) =>
      ["liberado","comprobado"].includes(s.status) &&
      !(s.tipo==="anticipo" && _withComp.has(s.id))
    ).forEach((s:any) => {
      const m = new Date(s.fecha).getMonth()
      const monto = parseFloat(s.monto)||0
      if (s.tipo==="anticipo")    arr[m].anticipos += monto
      if (s.tipo==="reembolso")   arr[m].reembolsos += monto
      if (s.tipo==="comprobacion") arr[m].comprobaciones += monto
      arr[m].total += monto
    })
    return arr
  }, [del_anio])

  // ── Por área (con filtro mes, label=nombre del centro) ────────────────
  const porArea = useMemo(() => {
    const _withComp = new Set(del_anio.filter((s:any)=>s.anticipo_ref).map((s:any)=>s.anticipo_ref))
    const map: Record<string, {label:string;codigo:string;total:number;count:number}> = {}
    del_anio.filter((s:any) => {
      // Solo comprobados (anticipos comprobados + reembolsos comprobados)
      if (s.status !== "comprobado") return false
      // Excluir anticipos comprobados que tienen CMP vinculada (evitar doble conteo $30K+$32K)
      if (s.tipo === "anticipo" && _withComp.has(s.id)) return false
      if (filtroMes !== "todos") {
        const m = new Date(s.fecha).getMonth()
        if (String(m) !== filtroMes) return false
      }
      return true
    }).forEach((s:any) => {
      const u = usuarios.find((x:any) => x.id === s.usuario_id)
      const cid = u?.centro_id || s.centro_id || null
      const c = cid ? centros.find((c:any) => c.id === cid || c.codigo === cid) : null
      const label  = c?.nombre || (cid ? `Centro ${cid}` : "Sin centro")
      const codigo = String(c?.id || c?.codigo || cid || "")
      const key = codigo || "SIN_CENTRO"
      if (!map[key]) map[key] = { label, codigo, total:0, count:0 }
      map[key].total += parseFloat(s.monto)||0
      map[key].count++
    })
    return Object.values(map).sort((a,b) => b.total-a.total)
  }, [del_anio, usuarios, centros, filtroMes])

  // ── Por cuenta contable (desde comprobantes_cfdi) ─────────────────────
  const porCuenta = useMemo(() => {
    const validIds = new Set(del_anio.filter((s:any) => {
      if (s.status !== "comprobado") return false
      if (filtroMes !== "todos") {
        const m = new Date(s.fecha).getMonth()
        if (String(m) !== filtroMes) return false
      }
      return true
    }).map((s:any) => s.id))
    const map: Record<string, {cuenta:string;nombre:string;total:number;count:number}> = {}
    comprobantes.filter((c:any) => validIds.has(c.solicitud_id)).forEach((c:any) => {
      const key = c.cuenta || "—"
      if (!map[key]) map[key] = {
        cuenta: key,
        nombre: c.nombre_cuenta || cuentasMap[key] || "Sin clasificar",
        total: 0, count: 0,
      }
      map[key].total += parseFloat(c.total||0)
      map[key].count++
    })
    return Object.values(map).sort((a,b) => b.total - a.total)
  }, [del_anio, comprobantes, cuentasMap, filtroMes])

  // ── Por usuario (solo comprobados, dedup ANT con CMP, filtros mes+área) ─
  const porUsuario = useMemo(() => {
    const anticiposConComp = new Set(
      del_anio.filter((s:any) => s.anticipo_ref).map((s:any) => s.anticipo_ref)
    )
    const map: Record<string, {id:string;nombre:string;iniciales:string;centro:string;centroCodigo:string;total:number;count:number}> = {}
    del_anio.filter((s:any) => {
      if (s.status !== "comprobado") return false
      if (s.tipo === "anticipo" && anticiposConComp.has(s.id)) return false
      if (filtroMes !== "todos") {
        const m = new Date(s.fecha).getMonth()
        if (String(m) !== filtroMes) return false
      }
      const u = usuarios.find((x:any) => x.id === s.usuario_id)
      if (filtroArea !== "todos") {
        const ucid = u?.centro_id || s.centro_id || ""
        const cFilter = centros.find((c:any) => c.id === filtroArea || c.codigo === filtroArea)
        const matches = String(ucid) === filtroArea
          || (cFilter && (String(ucid) === cFilter.id || String(ucid) === cFilter.codigo))
        if (!matches) return false
      }
      return true
    }).forEach((s:any) => {
      const u = usuarios.find((x:any) => x.id === s.usuario_id)
      if (!u) return
      const cid = u.centro_id || s.centro_id || null
      const c = cid ? centros.find((c:any) => c.id === cid || c.codigo === cid) : null
      if (!map[s.usuario_id]) map[s.usuario_id] = {
        id: s.usuario_id,
        nombre: u.nombre || "—",
        iniciales: u.iniciales || "??",
        centro: c?.nombre || (cid ? `Centro ${cid}` : "—"),
        centroCodigo: String(c?.id || c?.codigo || cid || ""),
        total: 0, count: 0,
      }
      map[s.usuario_id].total += parseFloat(s.monto||0)
      map[s.usuario_id].count++
    })
    return Object.values(map).sort((a,b) => b.total - a.total)
  }, [del_anio, usuarios, centros, filtroMes, filtroArea])

  // ── Anticipos pagados con saldo por comprobar (base de Antigüedad y de Sin comprobar) ──
  const pendientes = useMemo<Pendiente[]>(() => {
    const comps: Record<string, { n: number; proceso: number }> = {}
    solicitudes.forEach(s => {
      if (s.tipo !== "comprobacion" || !s.anticipo_ref) return
      const c = comps[s.anticipo_ref] || (comps[s.anticipo_ref] = { n: 0, proceso: 0 })
      if (s.status !== "rechazado") c.n++
      if (["solicitado", "autorizado", "validado"].includes(s.status)) c.proceso++
    })
    return solicitudes.filter(s =>
      s.tipo === "anticipo" && parseFloat(s.saldo_pendiente) > 0 && ["liberado", "parcial"].includes(s.status)
    ).map(s => {
      const u = usuarios.find(x => x.id === s.usuario_id)
      const cid = u?.centro_id || s.centro_id || null
      const c = cid ? centros.find((x: any) => x.id === cid) : null
      return {
        id: s.id, usuarioId: s.usuario_id, nombre: u?.nombre || "—", iniciales: u?.iniciales || "??", numero: u?.numero_empleado || "",
        areaId: String(cid || "SIN_CENTRO"), area: c?.nombre || (cid ? `Centro ${cid}` : "Sin centro"), depto: c?.depto || "",
        fecha: s.fecha, dias: Math.max(0, Math.floor((Date.now() - new Date(s.fecha).getTime()) / 86400000)),
        monto: parseFloat(s.monto) || 0, saldo: parseFloat(s.saldo_pendiente) || 0, concepto: s.concepto || "", status: s.status,
        saldoInicial: s.origen === "saldo_inicial", referencia: s.anticipo_ref_externo || "",
        comprobaciones: comps[s.id]?.n || 0, enProceso: comps[s.id]?.proceso || 0,
      }
    }).sort((a, b) => b.dias - a.dias)
  }, [solicitudes, usuarios, centros])

  // ── Anticipos sin comprobar por área (centro de beneficio del empleado) ──
  const sinComprobarPorArea = useMemo(() => {
    const map: Record<string, { id: string; area: string; depto: string; saldo: number; items: Pendiente[]; personas: Set<string>; maxDias: number; sinEnviar: number }> = {}
    pendientes.forEach(p => {
      const a = map[p.areaId] || (map[p.areaId] = { id: p.areaId, area: p.area, depto: p.depto, saldo: 0, items: [], personas: new Set(), maxDias: 0, sinEnviar: 0 })
      a.saldo += p.saldo; a.items.push(p); a.personas.add(p.usuarioId)
      if (p.dias > a.maxDias) a.maxDias = p.dias
      if (!p.enProceso) a.sinEnviar++
    })
    return Object.values(map).sort((a, b) => b.saldo - a.saldo)
  }, [pendientes])

  const exportarSinComprobar = () => {
    const filas = sinComprobarPorArea.flatMap(a => a.items.map(p => [
      a.id === "SIN_CENTRO" ? "" : a.id, a.area, a.depto, p.numero, p.nombre, p.id, p.referencia, String(p.fecha).slice(0, 10), p.dias,
      p.concepto, p.monto.toFixed(2), p.saldo.toFixed(2), p.enProceso ? "En revisión" : p.comprobaciones ? "Parcial" : "Sin enviar",
    ]))
    descargarCSV(`anticipos_sin_comprobar_por_area_${new Date().toISOString().slice(0, 10)}.csv`, aCSV([
      ["Centro", "Área", "Departamento", "No. empleado", "Empleado", "Anticipo", "Referencia", "Fecha", "Días", "Concepto", "Entregado", "Saldo por comprobar", "Comprobación"],
      ...filas,
    ], [0, 3, 6]))
  }

  // ── Top deudores (con filtro por bucket de antigüedad opcional) ───────
  const topDeudores = useMemo(() => {
    const buckets: Record<string, [number,number]> = {
      "0-15 días":  [0,15],
      "16-30 días": [16,30],
      "31-60 días": [31,60],
      "60+ días":   [61,9999],
    }
    const rango = bucketSel ? buckets[bucketSel] : null
    const map: Record<string, {id:string,nombre:string,iniciales:string,saldo:number,count:number,maxDias:number}> = {}
    solicitudes.filter(s =>
      s.tipo==="anticipo" &&
      parseFloat(s.saldo_pendiente)>0 &&
      ["liberado","parcial"].includes(s.status)
    ).forEach(s => {
      const dias = Math.floor((Date.now() - new Date(s.fecha).getTime())/86400000)
      // Si hay bucket seleccionado, solo incluir anticipos en ese rango
      if (rango && (dias < rango[0] || dias > rango[1])) return
      const u = usuarios.find(u => u.id === s.usuario_id)
      if (!map[s.usuario_id]) map[s.usuario_id] = {
        id:s.usuario_id, nombre:u?.nombre||"—", iniciales:u?.iniciales||"??",
        saldo:0, count:0, maxDias:0,
      }
      map[s.usuario_id].saldo += parseFloat(s.saldo_pendiente)||0
      map[s.usuario_id].count++
      if (dias > map[s.usuario_id].maxDias) map[s.usuario_id].maxDias = dias
    })
    return Object.values(map).sort((a,b) => b.saldo-a.saldo)
  }, [solicitudes, usuarios, bucketSel])

  const maxDeudor = topDeudores[0]?.saldo || 1

  // ── Antigüedad ────────────────────────────────────────────────────────
  const antiguedad = useMemo(() => {
    const buckets = [
      { label:"0-15 días",  rango:[0,15],    count:0, monto:0, color:AGING_COLORS[0] },
      { label:"16-30 días", rango:[16,30],   count:0, monto:0, color:AGING_COLORS[1] },
      { label:"31-60 días", rango:[31,60],   count:0, monto:0, color:AGING_COLORS[2] },
      { label:"60+ días",   rango:[61,9999], count:0, monto:0, color:AGING_COLORS[3] },
    ]
    solicitudes.filter(s => s.tipo==="anticipo" && parseFloat(s.saldo_pendiente)>0 && ["liberado","parcial"].includes(s.status))
      .forEach(s => {
        const dias = Math.floor((Date.now() - new Date(s.fecha).getTime())/86400000)
        const bucket = buckets.find(b => dias>=b.rango[0] && dias<=b.rango[1])
        if (bucket) { bucket.count++; bucket.monto += parseFloat(s.saldo_pendiente)||0 }
      })
    return buckets
  }, [solicitudes])

  // Los reportes se agrupan en secciones para no tener una sola fila interminable de pestañas
  type DefTab = { id: Tab; label: string; icon: LucideIcon }
  const SECCIONES: { id: Seccion; label: string; icon: LucideIcon; tabs: DefTab[] }[] = [
    { id:"resumen", label:"Resumen", icon: BarChart3, tabs: [{ id:"resumen", label:"Resumen", icon: BarChart3 }] },
    { id:"gasto", label:"Gasto", icon: Wallet, tabs: [
      { id:"comparativo", label:"Comparativo", icon: GitCompareArrows },
      { id:"division", label:"Por división", icon: Layers },
      { id:"area",    label:"Por área",    icon: Building2 },
      { id:"cuenta",  label:"Por cuenta",  icon: BookOpen },
      { id:"usuario", label:"Por usuario", icon: User },
      { id:"limites", label:"Límites y no deducibles", icon: Gauge },
    ]},
    { id:"deudores", label:"Deudores", icon: Hourglass, tabs: [
      { id:"antiguedad", label:"Antigüedad", icon: Clock },
      { id:"sincomprobar", label:"Sin comprobar por área", icon: Hourglass },
      { id:"estadocuenta", label:"Estado de cuenta", icon: ReceiptText },
    ]},
    { id:"flujo", label:"Flujo", icon: Workflow, tabs: [
      { id:"pendientes", label:"Pendientes por responsable", icon: UserCheck },
      { id:"tiempos", label:"Tiempos del flujo", icon: Timer },
      { id:"rechazos", label:"Rechazos y devoluciones", icon: Ban },
    ]},
    { id:"contabilidad", label:"Contabilidad", icon: Calculator, tabs: [
      { id:"calidad", label:"Calidad de comprobantes", icon: FileCheck2 },
      { id:"correcciones", label:"Correcciones de cuenta", icon: PencilLine },
      // Solo para quien trabaja con pólizas
      ...(veCaptura ? [{ id:"captura" as Tab, label:"Captura en SAP", icon: DatabaseZap }] : []),
    ]},
  ]
  const seccion = SECCIONES.find(x => x.tabs.some(t => t.id === tab)) || SECCIONES[0]

  if (loading) return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Reportes</h1><div className="page-sub">Cargando datos del periodo…</div></div>
      </div>
      <SkeletonCards count={4} h={96} min={160}/>
      <div style={{height:16}}/>
      <SkeletonTable rows={6} cols={4}/>
    </>
  )

  return (
    <>
      <div className="page-head" style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}>
        <div>
          <h1 className="page-title">Reportes</h1>
          <div className="page-sub">Análisis financiero y operativo</div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <label style={{fontSize:12,color:"var(--text-3)"}}>Año</label>
          <select className="select" value={anio} onChange={e=>setAnio(parseInt(e.target.value))} style={{maxWidth:100}}>
            {Array.from({length:5}).map((_,i)=>{
              const y = new Date().getFullYear()-i
              return <option key={y} value={y}>{y}</option>
            })}
          </select>
        </div>
      </div>

      {/* SECCIONES Y SUS REPORTES */}
      <div className="segmented" role="tablist" aria-label="Secciones de reportes" style={{marginBottom:10,maxWidth:"100%",overflowX:"auto"}}>
        {SECCIONES.map(sec => {
          const Icono = sec.icon
          return (
            <button key={sec.id} type="button" role="tab" aria-selected={seccion.id===sec.id} aria-pressed={seccion.id===sec.id}
              onClick={()=>{ if (seccion.id!==sec.id) setTab(sec.tabs[0].id) }} style={{whiteSpace:"nowrap"}}>
              <Icono size={14} strokeWidth={1.75} style={{marginRight:5,verticalAlign:"-2px"}}/>{sec.label}
            </button>
          )
        })}
      </div>
      {seccion.tabs.length > 1 && (
        <div style={{display:"flex",gap:6,marginBottom:14,flexWrap:"wrap"}}>
          {seccion.tabs.map(t => (
            <button key={t.id} onClick={()=>setTab(t.id)}
              className="btn sm"
              style={{
                borderColor:tab===t.id?"var(--accent)":"var(--border)",
                background:tab===t.id?"var(--accent-soft)":"var(--surface)",
                color:tab===t.id?"var(--accent)":"var(--text-2)",
                fontWeight:tab===t.id?700:500, whiteSpace:"nowrap",
              }}>
              {(() => { const TabIcon = t.icon; return <TabIcon size={14} strokeWidth={1.75} style={{marginRight:4,verticalAlign:"middle"}}/> })()}{t.label}
            </button>
          ))}
        </div>
      )}
      {seccion.tabs.length <= 1 && <div style={{height:4}}/>}

      {/* RESUMEN (KPIs + LineChart interactivo) */}
      {tab==="resumen" && (
        <>
          {/* Indicador de filtro activo */}
          {filtroMes !== "todos" && (
            <div className="card" style={{padding:"10px 14px",marginBottom:12,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",background:"var(--accent-soft)",borderColor:"var(--accent)"}}>
              <div style={{fontSize:13,color:"var(--accent)",fontWeight:600}}>
                <Calendar size={14} strokeWidth={2} color="var(--accent)" style={{marginRight:6,verticalAlign:"middle"}}/>Filtrando por {MESES_LARGOS[parseInt(filtroMes)]} {anio}
              </div>
              <button className="btn sm ghost" onClick={()=>setFiltroMes("todos")}>
                Ver todo el año
              </button>
            </div>
          )}

          {/* KPIs */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(180px, 1fr))",gap:12,marginBottom:16}}>
            {kpis.map((k,i)=>(
              <div key={i} className="card">
                <div style={{fontSize:22,fontWeight:700,color:k.color||"var(--text)"}}>{k.value}</div>
                <div style={{fontSize:11,color:"var(--text-3)",marginTop:6}}>{k.label}</div>
                <div style={{fontSize:10,color:"var(--text-3)",marginTop:2}}>{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Línea interactiva: clic en mes filtra KPIs */}
          <div className="card">
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16,flexWrap:"wrap",gap:8}}>
              <div className="card-title" style={{margin:0}}>Gastos por mes, {anio}</div>
              <div style={{fontSize:12,color:"var(--text-3)"}}>Toca un mes para filtrar las cifras</div>
            </div>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={porMes} margin={{left:-10,right:10}}
                onClick={(e:any) => {
                  if (e?.activeLabel) {
                    const idx = MESES.indexOf(e.activeLabel)
                    if (idx >= 0) setFiltroMes(filtroMes === String(idx) ? "todos" : String(idx))
                  }
                }}>
                <CartesianGrid {...gridProps}/>
                <XAxis dataKey="mes" tick={(props:any) => {
                  const m = MESES.indexOf(props.payload.value)
                  const isSelected = String(m) === filtroMes
                  return (
                    <text {...props}
                      style={{
                        fontSize: 11,
                        fill: isSelected ? "var(--accent)" : "var(--text-3)",
                        fontWeight: isSelected ? 700 : 400,
                        cursor: "pointer",
                      }}>{props.payload.value}</text>
                  )
                }}/>
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
                <Tooltip content={<ChartTooltip formatter={fmtMXN} names={SERIES}/>} cursor={lineCursor}/>
                <Legend content={<ChartLegend names={SERIES}/>}/>
                <Line type="monotone" dataKey="anticipos"      stroke="var(--accent)" strokeWidth={2.5} dot={false}
                  activeDot={{r:7, onClick:(_:any,e:any) => {
                    const payload = e?.payload || e
                    const idx = MESES.indexOf(payload?.mes || payload?.activeLabel)
                    if (idx >= 0) setFiltroMes(filtroMes === String(idx) ? "todos" : String(idx))
                  }}}/>
                <Line type="monotone" dataKey="reembolsos"     stroke="var(--st-blue)"   strokeWidth={2.5} dot={false}
                  activeDot={{r:6}}/>
                <Line type="monotone" dataKey="comprobaciones" stroke="var(--st-violet)" strokeWidth={2.5} dot={false}
                  activeDot={{r:6}}/>
              </LineChart>
            </ResponsiveContainer>
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:12,paddingTop:12,borderTop:"1px solid var(--border)"}}>
              {MESES.map((m,i)=>{
                const isActive = String(i) === filtroMes
                return (
                  <button key={m}
                    className="btn sm"
                    onClick={()=>setFiltroMes(isActive ? "todos" : String(i))}
                    style={{
                      fontSize: 11,
                      padding: "4px 10px",
                      borderColor: isActive ? "var(--accent)" : "var(--border)",
                      background: isActive ? "var(--accent-soft)" : "var(--surface)",
                      color: isActive ? "var(--accent)" : "var(--text-2)",
                      fontWeight: isActive ? 700 : 500,
                    }}>
                    {m}
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* POR ÁREA (con filtro mes) */}
      {tab==="area" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div className="card" style={{padding:12,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <label style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>Mes:</label>
            <select className="select" value={filtroMes} onChange={e=>setFiltroMes(e.target.value)} style={{maxWidth:160}}>
              <option value="todos">Todos los meses</option>
              {MESES_LARGOS.map((m,i)=><option key={i} value={String(i)}>{m}</option>)}
            </select>
            {filtroMes!=="todos" && <button className="btn sm ghost" onClick={()=>setFiltroMes("todos")}>Limpiar</button>}
            <span style={{marginLeft:"auto",fontSize:12,color:"var(--text-3)"}}>
              Total: <strong style={{color:"var(--accent)"}}>{fmtMXN(porArea.reduce((a,x)=>a+x.total,0))}</strong>
            </span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))",gap:16}}>
            <div className="card">
              <div className="card-title" style={{marginBottom:16}}>Distribución por área</div>
              {porArea.length===0 ? (
                <div style={{padding:60,textAlign:"center",color:"var(--text-3)",fontSize:13}}>Sin datos</div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={porArea.slice(0,8)} dataKey="total" nameKey="label" cx="50%" cy="50%" outerRadius={100} innerRadius={56} paddingAngle={2} stroke="var(--surface)" strokeWidth={2}
                      label={({percent}:{percent?:number})=>`${((percent||0)*100).toFixed(0)}%`}>
                      {porArea.slice(0,8).map((_:any,i:number)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                    </Pie>
                    <Tooltip content={<ChartTooltip formatter={fmtMXN}/>} cursor={barCursor}/>
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="card">
              <div className="card-title" style={{marginBottom:16}}>Ranking por área</div>
              {porArea.length===0 ? (
                <div style={{padding:60,textAlign:"center",color:"var(--text-3)",fontSize:13}}>Sin datos</div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={porArea.slice(0,8)} layout="vertical" margin={{left:0}}>
                    <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
                    <YAxis type="category" dataKey="label" tick={axisTick} axisLine={false} tickLine={false} width={120}/>
                    <Tooltip content={<ChartTooltip formatter={fmtMXN}/>} cursor={barCursor}/>
                    <Bar dataKey="total" fill="var(--accent)" radius={barRadius} maxBarSize={22}/>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
          <div className="card" style={{padding:0,overflow:"auto"}}>
            <table className="t cards" style={{minWidth:600}}>
              <thead><tr><th>#</th><th>Área</th><th className="num">Solicitudes</th><th className="num">Monto</th><th className="num">% del total</th></tr></thead>
              <tbody>
                {porArea.map((a,i)=>{
                  const totalGlobal = porArea.reduce((s,x)=>s+x.total,0)||1
                  return (
                    <tr key={a.codigo||a.label}>
                      <td className="cell-sub" style={{fontWeight:700,color:"var(--text-3)",width:32}}>{i+1}</td>
                      <td className="cell-title">
                        <div style={{fontWeight:500}}>{a.label}</div>
                        {a.codigo && a.codigo!==a.label && (
                          <div className="mono" style={{fontSize:10,color:"var(--text-3)",marginTop:2}}>{a.codigo}</div>
                        )}
                      </td>
                      <td className="num" data-label="Solicitudes">{a.count}</td>
                      <td className="num cell-amount" data-label="Monto" style={{fontWeight:600}}>{fmtMXN(a.total)}</td>
                      <td className="num" data-label="% del total">
                        <div style={{display:"flex",alignItems:"center",gap:8,justifyContent:"flex-end"}}>
                          <div style={{width:60,height:4,background:"var(--border)",borderRadius:2}}>
                            <div style={{height:"100%",width:`${(a.total/totalGlobal*100).toFixed(0)}%`,background:"var(--accent)",borderRadius:2}}/>
                          </div>
                          <span style={{fontSize:11,color:"var(--text-3)",width:32}}>{(a.total/totalGlobal*100).toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* POR CUENTA CONTABLE */}
      {tab==="cuenta" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div className="card" style={{padding:12,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <label style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>Mes:</label>
            <select className="select" value={filtroMes} onChange={e=>setFiltroMes(e.target.value)} style={{maxWidth:160}}>
              <option value="todos">Todos los meses</option>
              {MESES_LARGOS.map((m,i)=><option key={i} value={String(i)}>{m}</option>)}
            </select>
            {filtroMes!=="todos" && <button className="btn sm ghost" onClick={()=>setFiltroMes("todos")}>Limpiar</button>}
            <span style={{marginLeft:"auto",fontSize:12,color:"var(--text-3)"}}>
              Total: <strong style={{color:"var(--accent)"}}>{fmtMXN(porCuenta.reduce((a,x)=>a+x.total,0))}</strong>
            </span>
          </div>
          <div className="card">
            <div className="card-title" style={{marginBottom:16}}>Ranking por cuenta contable</div>
            {porCuenta.length===0 ? (
              <div style={{padding:60,textAlign:"center",color:"var(--text-3)",fontSize:13}}>
                <div style={{display:"flex",justifyContent:"center",marginBottom:12}}><FileX size={40} strokeWidth={1.5} style={{color:"var(--text-3, #888)"}}/></div>
                Sin datos para este filtro.
                <div style={{fontSize:11,marginTop:10}}>
                  {comprobantes.length === 0
                    ? "Aún no hay comprobantes XML registrados."
                    : `Hay ${comprobantes.length} comprobantes en BD, pero ninguno entra en el filtro.`}
                </div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(280, porCuenta.length*32)}>
                <BarChart data={porCuenta.slice(0,15)} layout="vertical" margin={{left:0,right:20}}>
                  <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
                  <YAxis type="category" dataKey="nombre" tick={axisTick} axisLine={false} tickLine={false} width={140}/>
                  <Tooltip content={<ChartTooltip formatter={fmtMXN}/>} cursor={barCursor}/>
                  <Bar dataKey="total" fill="var(--accent)" radius={barRadius} maxBarSize={22}/>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="card" style={{padding:0,overflow:"auto"}}>
            <table className="t cards" style={{minWidth:600}}>
              <thead><tr><th>#</th><th>Cuenta</th><th>Nombre</th><th className="num">Movs</th><th className="num">Monto</th><th className="num">% del total</th></tr></thead>
              <tbody>
                {porCuenta.map((c,i)=>{
                  const totalGlobal = porCuenta.reduce((s,x)=>s+x.total,0)||1
                  return (
                    <tr key={c.cuenta}>
                      <td className="cell-sub" style={{fontWeight:700,color:"var(--text-3)",width:32}}>{i+1}</td>
                      <td className="mono cell-sub" style={{fontSize:11}}>{c.cuenta}</td>
                      <td className="cell-title" style={{fontWeight:500}}>{c.nombre}</td>
                      <td className="num" data-label="Movs">{c.count}</td>
                      <td className="num cell-amount" data-label="Monto" style={{fontWeight:600}}>{fmtMXN(c.total)}</td>
                      <td className="num" data-label="% del total">
                        <div style={{display:"flex",alignItems:"center",gap:8,justifyContent:"flex-end"}}>
                          <div style={{width:60,height:4,background:"var(--border)",borderRadius:2}}>
                            <div style={{height:"100%",width:`${(c.total/totalGlobal*100).toFixed(0)}%`,background:"var(--accent)",borderRadius:2}}/>
                          </div>
                          <span style={{fontSize:11,color:"var(--text-3)",width:32}}>{(c.total/totalGlobal*100).toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* POR USUARIO */}
      {tab==="usuario" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div className="card" style={{padding:12,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <label style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>Mes:</label>
            <select className="select" value={filtroMes} onChange={e=>setFiltroMes(e.target.value)} style={{maxWidth:160}}>
              <option value="todos">Todos los meses</option>
              {MESES_LARGOS.map((m,i)=><option key={i} value={String(i)}>{m}</option>)}
            </select>
            <label style={{fontSize:12,color:"var(--text-3)",fontWeight:600,marginLeft:8}}>Área:</label>
            <select className="select" value={filtroArea} onChange={e=>setFiltroArea(e.target.value)} style={{maxWidth:280}}>
              <option value="todos">Todas las áreas</option>
              {centros.map((c:any)=>(
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
            {(filtroMes!=="todos"||filtroArea!=="todos") && (
              <button className="btn sm ghost" onClick={()=>{setFiltroMes("todos");setFiltroArea("todos")}}>Limpiar</button>
            )}
            <span style={{marginLeft:"auto",fontSize:12,color:"var(--text-3)"}}>
              Total: <strong style={{color:"var(--accent)"}}>{fmtMXN(porUsuario.reduce((a,x)=>a+x.total,0))}</strong>
            </span>
          </div>
          <div className="card">
            <div className="card-title" style={{marginBottom:16}}>Gastos por usuario</div>
            {porUsuario.length===0 ? (
              <div style={{padding:60,textAlign:"center",color:"var(--text-3)",fontSize:13}}>Sin gastos para este filtro</div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(280, porUsuario.length*32)}>
                <BarChart data={porUsuario.slice(0,20)} layout="vertical" margin={{left:0,right:20}}>
                  <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
                  <YAxis type="category" dataKey="nombre" tick={axisTick} axisLine={false} tickLine={false} width={140}/>
                  <Tooltip content={<ChartTooltip formatter={fmtMXN}/>} cursor={barCursor}/>
                  <Bar dataKey="total" fill="var(--accent)" radius={barRadius} maxBarSize={22}/>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="card" style={{padding:0,overflow:"auto"}}>
            <table className="t cards" style={{minWidth:600}}>
              <thead><tr><th>#</th><th>Usuario</th><th>Área</th><th className="num">Solicitudes</th><th className="num">Monto</th><th className="num">% del total</th></tr></thead>
              <tbody>
                {porUsuario.map((u,i)=>{
                  const totalGlobal = porUsuario.reduce((s,x)=>s+x.total,0)||1
                  return (
                    <tr key={u.id}>
                      <td className="cell-sub" style={{fontWeight:700,color:"var(--text-3)",width:32}}>{i+1}</td>
                      <td className="cell-title">
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <div style={{width:24,height:24,borderRadius:"50%",background:"var(--surface-2)",border:"1px solid var(--border)",display:"grid",placeItems:"center",fontSize:9,fontWeight:700}}>{u.iniciales}</div>
                          <span style={{fontWeight:500}}>{u.nombre}</span>
                        </div>
                      </td>
                      <td data-label="Área">
                        <div style={{fontWeight:500,fontSize:12}}>{u.centro}</div>
                        {u.centroCodigo && (
                          <div className="mono" style={{fontSize:10,color:"var(--text-3)",marginTop:2}}>{u.centroCodigo}</div>
                        )}
                      </td>
                      <td className="num" data-label="Solicitudes">{u.count}</td>
                      <td className="num cell-amount" data-label="Monto" style={{fontWeight:600}}>{fmtMXN(u.total)}</td>
                      <td className="num" data-label="% del total">
                        <div style={{display:"flex",alignItems:"center",gap:8,justifyContent:"flex-end"}}>
                          <div style={{width:60,height:4,background:"var(--border)",borderRadius:2}}>
                            <div style={{height:"100%",width:`${(u.total/totalGlobal*100).toFixed(0)}%`,background:"var(--accent)",borderRadius:2}}/>
                          </div>
                          <span style={{fontSize:11,color:"var(--text-3)",width:32}}>{(u.total/totalGlobal*100).toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ANTIGÜEDAD + DEUDORES UNIFICADOS */}
      {tab==="antiguedad" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          {/* Buckets clickeables */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))",gap:12}}>
            {antiguedad.map(b => {
              const active = bucketSel === b.label
              return (
                <button key={b.label}
                  onClick={() => setBucketSel(active ? null : b.label)}
                  className="card"
                  style={{
                    border: `2px solid ${active ? b.color : "var(--border)"}`,
                    background: active ? "var(--surface-2)" : "var(--surface)",
                    cursor: "pointer", textAlign: "left",
                    transition: "all 150ms ease",
                    transform: active ? "translateY(-2px)" : "none",
                    boxShadow: active ? `0 4px 12px ${b.color}33` : "none",
                  }}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                    <span style={{fontSize:11,color:"var(--text-3)",fontWeight:600}}>{b.label}</span>
                    {active && <span style={{fontSize:10,color:b.color,fontWeight:700}}>● Filtrando</span>}
                  </div>
                  <div style={{fontSize:22,fontWeight:700,color:b.color}}>{fmtMXN(b.monto)}</div>
                  <div style={{fontSize:11,color:"var(--text-3)",marginTop:4}}>{b.count} anticipos</div>
                </button>
              )
            })}
          </div>

          {/* Tabla de deudores filtrada */}
          <div className="card" style={{padding:0,overflow:"auto"}}>
            <div style={{padding:"14px 16px 6px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
              <div className="card-title" style={{margin:0}}>
                {bucketSel
                  ? `Deudores con anticipos de ${bucketSel.toLowerCase()}`
                  : "Todos los deudores"}
              </div>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                {bucketSel && (
                  <button className="btn sm ghost" onClick={()=>setBucketSel(null)}>
                    Ver todos
                  </button>
                )}
                <span style={{fontSize:12,color:"var(--text-3)"}}>
                  Total: <strong style={{color:"var(--warn)"}}>
                    {fmtMXN(topDeudores.reduce((a,d)=>a+d.saldo,0))}
                  </strong>
                </span>
              </div>
            </div>
            {topDeudores.length === 0 ? (
              <div style={{padding:40,textAlign:"center",color:"var(--text-3)",fontSize:13}}>
                {bucketSel
                  ? "Sin deudores en este rango de antigüedad"
                  : "Sin anticipos pendientes — ningún deudor"}
              </div>
            ) : (
              <table className="t cards" style={{minWidth:700}}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Usuario</th>
                    <th className="num">Anticipos</th>
                    <th className="num">Días máx.</th>
                    <th className="num">Saldo</th>
                    <th style={{minWidth:120}}>Proporción</th>
                  </tr>
                </thead>
                <tbody>
                  {topDeudores.map((d:any,i:number)=>{
                    const abierto = deudorAbierto === d.id
                    const rango = bucketSel ? ({ "0-15 días":[0,15], "16-30 días":[16,30], "31-60 días":[31,60], "60+ días":[61,99999] } as Record<string, number[]>)[bucketSel] : null
                    const suyos = pendientes.filter(p => p.usuarioId === d.id && (!rango || (p.dias >= rango[0] && p.dias <= rango[1])))
                    return [
                    <tr key={d.id} style={{cursor:"pointer"}} aria-expanded={abierto} title="Ver sus anticipos pendientes"
                      onClick={()=>setDeudorAbierto(abierto ? null : d.id)}>
                      <td className="cell-sub" style={{fontWeight:700,color:"var(--text-3)",width:46,whiteSpace:"nowrap"}}>
                        {abierto ? <ChevronDown size={13} strokeWidth={2} style={{verticalAlign:"-2px"}}/> : <ChevronRight size={13} strokeWidth={2} style={{verticalAlign:"-2px"}}/>} {i+1}
                      </td>
                      <td className="cell-title">
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <div style={{width:24,height:24,borderRadius:"50%",background:"var(--surface-2)",border:"1px solid var(--border)",display:"grid",placeItems:"center",fontSize:9,fontWeight:700}}>
                            {d.iniciales}
                          </div>
                          <span style={{fontWeight:500}}>{d.nombre}</span>
                        </div>
                      </td>
                      <td className="num" data-label="Anticipos">{d.count}</td>
                      <td className="num" data-label="Días máx.">
                        <span style={{
                          fontWeight:600,
                          color: d.maxDias > 60 ? "var(--danger)"
                              : d.maxDias > 30 ? "var(--warn)"
                              : d.maxDias > 15 ? "var(--st-orange)"
                              : "var(--success)",
                        }}>
                          {d.maxDias}d
                        </span>
                      </td>
                      <td className="num cell-amount" data-label="Saldo" style={{fontWeight:600,color:"var(--warn)"}}>{fmtMXN(d.saldo)}</td>
                      <td data-label="Proporción">
                        <div style={{width:100,height:4,background:"var(--border)",borderRadius:2}}>
                          <div style={{height:"100%",width:`${(d.saldo/maxDeudor*100).toFixed(0)}%`,background:"var(--warn)",borderRadius:2}}/>
                        </div>
                      </td>
                    </tr>,
                    abierto && (
                      <tr key={d.id+"-detalle"}>
                        <td colSpan={6} style={{padding:0,overflowX:"auto"}}>
                          <ListaAnticipos items={suyos} abrir={abrirSolicitud}/>
                        </td>
                      </tr>
                    ),
                  ]})}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ANTICIPOS SIN COMPROBAR POR ÁREA */}
      {tab==="sincomprobar" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div className="card" style={{padding:12,display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
            <span style={{fontSize:13,color:"var(--text-2)"}}>
              Anticipos ya pagados que siguen con saldo, al día de hoy. No depende del año elegido arriba.
            </span>
            <span style={{marginLeft:"auto",fontSize:12,color:"var(--text-3)"}}>
              {pendientes.length} anticipos · {new Set(pendientes.map(p=>p.usuarioId)).size} personas · <strong style={{color:"var(--warn)"}}>{fmtMXN(pendientes.reduce((a,p)=>a+p.saldo,0))}</strong>
            </span>
            <button className="btn sm" onClick={exportarSinComprobar} disabled={!pendientes.length}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
          </div>

          {sinComprobarPorArea.length === 0 ? (
            <div className="card" style={{padding:40,textAlign:"center",color:"var(--text-3)",fontSize:13}}>No hay anticipos pendientes de comprobar</div>
          ) : (
            <>
              <div className="card">
                <div className="card-title" style={{marginBottom:16}}>Saldo por comprobar por área</div>
                <ResponsiveContainer width="100%" height={Math.max(160, Math.min(sinComprobarPorArea.length, 10) * 34 + 30)}>
                  <BarChart data={sinComprobarPorArea.slice(0,10)} layout="vertical" margin={{left:0}}>
                    <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
                    <YAxis type="category" dataKey="area" tick={axisTick} axisLine={false} tickLine={false} width={150}/>
                    <Tooltip content={<ChartTooltip formatter={fmtMXN}/>} cursor={barCursor}/>
                    <Bar dataKey="saldo" name="Saldo por comprobar" fill="var(--warn)" radius={barRadius} maxBarSize={22}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="card" style={{padding:0,overflow:"auto"}}>
                <table className="t cards" style={{minWidth:760}}>
                  <thead>
                    <tr>
                      <th>Área</th><th className="num">Personas</th><th className="num">Anticipos</th>
                      <th className="num">Sin comprobación en revisión</th><th className="num">Días máx.</th><th className="num">Saldo por comprobar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sinComprobarPorArea.map(a => {
                      const abierta = areaAbierta === a.id
                      return [
                        <tr key={a.id} style={{cursor:"pointer"}} aria-expanded={abierta} title="Ver los anticipos de esta área" onClick={()=>setAreaAbierta(abierta ? null : a.id)}>
                          <td className="cell-title">
                            <div style={{display:"flex",alignItems:"center",gap:8}}>
                              {abierta ? <ChevronDown size={14} strokeWidth={2}/> : <ChevronRight size={14} strokeWidth={2}/>}
                              <div>
                                <div style={{fontWeight:600}}>{a.area}</div>
                                <div style={{fontSize:11.5,color:"var(--text-3)"}}>{[a.id !== "SIN_CENTRO" ? a.id : "", a.depto].filter(Boolean).join(" · ")}</div>
                              </div>
                            </div>
                          </td>
                          <td className="num" data-label="Personas">{a.personas.size}</td>
                          <td className="num" data-label="Anticipos">{a.items.length}</td>
                          <td className="num" data-label="Sin comprobación en revisión" style={{color:a.sinEnviar?"var(--danger)":"var(--text-3)",fontWeight:a.sinEnviar?600:400}}>{a.sinEnviar}</td>
                          <td className="num" data-label="Días máx."><span style={{fontWeight:600,color:colorDias(a.maxDias)}}>{a.maxDias}d</span></td>
                          <td className="num cell-amount" data-label="Saldo por comprobar" style={{fontWeight:600,color:"var(--warn)"}}>{fmtMXN(a.saldo)}</td>
                        </tr>,
                        abierta && (
                          <tr key={a.id+"-detalle"}>
                            <td colSpan={6} style={{padding:0,overflowX:"auto"}}>
                              <ListaAnticipos items={a.items} conPersona abrir={abrirSolicitud}/>
                            </td>
                          </tr>
                        ),
                      ]
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{fontWeight:700,borderTop:"2px solid var(--border)"}}>
                      <td style={{padding:"10px 12px"}}>Total</td>
                      <td className="num">{new Set(pendientes.map(p=>p.usuarioId)).size}</td>
                      <td className="num">{pendientes.length}</td>
                      <td className="num">{pendientes.filter(p=>!p.enProceso).length}</td>
                      <td></td>
                      <td className="num" style={{color:"var(--warn)"}}>{fmtMXN(pendientes.reduce((a,p)=>a+p.saldo,0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {tab==="estadocuenta" && <EstadoCuenta/>}
      {tab==="tiempos" && <TiemposFlujo anio={anio}/>}
      {tab==="correcciones" && <CorreccionesCuenta anio={anio}/>}
      {tab==="pendientes" && <PendientesResponsable/>}
      {tab==="comparativo" && <GastoComparativo anio={anio}/>}
      {tab==="division" && <GastoComparativo anio={anio} fija="division"/>}
      {tab==="limites" && <GastoLimites anio={anio}/>}
      {tab==="calidad" && <CalidadComprobantes anio={anio}/>}
      {tab==="rechazos" && <Rechazos anio={anio}/>}
      {tab==="captura" && veCaptura && <CapturaSap anio={anio}/>}
    </>
  )
}

