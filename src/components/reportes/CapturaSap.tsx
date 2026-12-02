"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { useCatalogos } from "@/hooks/useCatalogos"
import { agruparPorPoliza, aSolicitudPoliza, generarPolizas, type GrupoPoliza } from "@/lib/polizas"
import type { Solicitud } from "@/types"

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]
const GRUPO: Record<GrupoPoliza, string> = { anticipos: "Anticipos", gastos: "Comprobaciones y reembolsos" }

interface Fila { folio: string; grupo: GrupoPoliza; fecha: Date; importe: number; doc: string | null; por: string | null; cuando: string | null }

/** Avance de la captura de pólizas en SAP: cuántas faltan, por mes y por quién las capturó. */
export function CapturaSap({ anio }: { anio: number }) {
  const router = useRouter()
  const { catalogoGastos, centros, usuarios, loaded } = useCatalogos()
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([])
  const [captura, setCaptura] = useState<Record<string, { doc: string; por: string | null; at: string | null }>>({})
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("solicitudes").select("*, cfdi:comprobantes_cfdi(*), items:solicitud_items(*)").not("status", "in", '("solicitado","rechazado")'),
      sb.from("usuarios").select("id,nombre"),
    ]).then(([s, u]) => {
      const cap: Record<string, { doc: string; por: string | null; at: string | null }> = {}
      ;(s.data || []).forEach((x: any) => { if (x.poliza_sap) cap[x.id] = { doc: x.poliza_sap, por: x.poliza_capturada_por || null, at: x.poliza_capturada_at || null } })
      setCaptura(cap)
      setSolicitudes((s.data || []).map(aSolicitudPoliza))
      const n: Record<string, string> = {}; (u.data || []).forEach((x: any) => { n[x.id] = x.nombre }); setNombres(n)
      setLoading(false)
    })
  }, [])

  const filas = useMemo<Fila[]>(() => {
    if (!loaded || loading) return []
    const fechaDe = new Map(solicitudes.map(s => [s.id, s.fecha]))
    return (["anticipos", "gastos"] as GrupoPoliza[]).flatMap(grupo =>
      agruparPorPoliza(generarPolizas(solicitudes, usuarios, centros, catalogoGastos, {
        desde: new Date(anio, 0, 1), hasta: new Date(anio, 11, 31, 23, 59, 59), centro: "todos", grupo,
      })).map(p => {
        const c = captura[p.folio || ""]
        return { folio: p.folio || "", grupo, fecha: fechaDe.get(p.folio || "") || new Date(), importe: p.debe, doc: c?.doc || null, por: c?.por || null, cuando: c?.at || null }
      }))
  }, [solicitudes, usuarios, centros, catalogoGastos, captura, anio, loaded, loading])

  const pendientes = useMemo(() => filas.filter(f => !f.doc).sort((a, b) => a.fecha.getTime() - b.fecha.getTime()), [filas])
  const porMes = useMemo(() => MESES.map((mes, i) => {
    const del = filas.filter(f => f.fecha.getMonth() === i)
    const de = (g: GrupoPoliza) => { const x = del.filter(f => f.grupo === g); return { total: x.length, cap: x.filter(f => f.doc).length } }
    return { mes, anticipos: de("anticipos"), gastos: de("gastos"), total: del.length, cap: del.filter(f => f.doc).length }
  }).filter(m => m.total > 0), [filas])
  const porCapturista = useMemo(() => {
    const m: Record<string, { n: number; ultima: string }> = {}
    filas.forEach(f => { if (!f.doc) return; const k = f.por || "?"; const x = (m[k] ||= { n: 0, ultima: "" }); x.n++; if ((f.cuando || "") > x.ultima) x.ultima = f.cuando || "" })
    return Object.entries(m).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.n - a.n)
  }, [filas])
  const nCap = filas.length - pendientes.length
  const pct = (a: number, b: number) => (b ? `${Math.round(a / b * 100)}%` : "—")

  const exportar = () => descargarCSV(`captura_sap_${anio}.csv`, aCSV([
    ["Solicitud", "Tipo de póliza", "Fecha", "Importe", "Capturada", "Documento SAP", "Capturó", "Fecha de captura"],
    ...filas.map(f => [f.folio, GRUPO[f.grupo], f.fecha.toISOString().slice(0, 10), f.importe.toFixed(2), f.doc ? "Sí" : "No", f.doc || "", f.por ? nombres[f.por] || "" : "", f.cuando ? f.cuando.slice(0, 10) : ""]),
  ], [5]))

  if (loading || !loaded) return <SkeletonTable rows={5} cols={5}/>
  if (!filas.length) return <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>No hay pólizas de {anio} todavía.</div>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: `Pólizas de ${anio}`, value: filas.length },
        { label: "Capturadas en SAP", value: nCap, color: "var(--success)", hint: pct(nCap, filas.length) },
        { label: "Pendientes de capturar", value: pendientes.length, color: pendientes.length ? "var(--warn)" : "var(--success)", hint: fmtMXN(pendientes.reduce((a, f) => a + f.importe, 0)) },
        { label: "La pendiente más antigua", value: pendientes[0] ? fmtFecha(pendientes[0].fecha) : "—", hint: pendientes[0]?.folio },
      ]}/>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Avance por mes</div>
          <table className="t">
            <thead><tr><th>Mes</th><th className="num">Anticipos</th><th className="num">Comprob. y reemb.</th><th className="num">Avance</th></tr></thead>
            <tbody>
              {porMes.map(m => (
                <tr key={m.mes}>
                  <td style={{ fontWeight: 500 }}>{m.mes}</td>
                  <td className="num">{m.anticipos.total ? `${m.anticipos.cap} de ${m.anticipos.total}` : "—"}</td>
                  <td className="num">{m.gastos.total ? `${m.gastos.cap} de ${m.gastos.total}` : "—"}</td>
                  <td className="num"><span style={{ fontWeight: 600, color: m.cap === m.total ? "var(--success)" : m.cap ? "var(--warn)" : "var(--danger)" }}>{pct(m.cap, m.total)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Quién ha capturado</div>
          {porCapturista.length === 0 ? (
            <div style={{ padding: 30, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>Aún no se ha marcado ninguna póliza como capturada</div>
          ) : (
            <table className="t">
              <thead><tr><th>Persona</th><th className="num">Pólizas</th><th>Última captura</th></tr></thead>
              <tbody>{porCapturista.map(c => <tr key={c.id}><td style={{ fontWeight: 500 }}>{nombres[c.id] || "—"}</td><td className="num" style={{ fontWeight: 600 }}>{c.n}</td><td style={{ fontSize: 12.5 }}>{c.ultima ? fmtFecha(c.ultima) : "—"}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div style={{ padding: "14px 16px 6px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="card-title" style={{ margin: 0 }}>Pendientes de capturar · {pendientes.length}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn sm" onClick={() => router.push("/contador/polizas")}>Ir a Pólizas</button>
            <button className="btn sm" onClick={exportar}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
          </div>
        </div>
        {pendientes.length === 0 ? (
          <div style={{ padding: 30, textAlign: "center", color: "var(--success)", fontSize: 13 }}>Todas las pólizas de {anio} están capturadas</div>
        ) : (
          <table className="t cards" style={{ minWidth: 560 }}>
            <thead><tr><th>Solicitud</th><th>Tipo de póliza</th><th>Fecha</th><th className="num">Importe</th></tr></thead>
            <tbody>
              {pendientes.slice(0, 100).map(f => (
                <tr key={f.grupo + f.folio} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${f.folio}`)}>
                  <td className="mono cell-title" style={{ fontSize: 12 }}>{f.folio}</td>
                  <td data-label="Tipo de póliza" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{GRUPO[f.grupo]}</td>
                  <td data-label="Fecha" style={{ fontSize: 12.5 }}>{fmtFecha(f.fecha)}</td>
                  <td className="num cell-amount" data-label="Importe">{fmtMXN(f.importe)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pendientes.length > 100 && <div style={{ padding: "8px 16px 14px", fontSize: 12, color: "var(--text-3)" }}>Se muestran las 100 más antiguas; el CSV las trae todas.</div>}
      </div>
    </div>
  )
}
