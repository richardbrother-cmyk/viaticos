"use client"
import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { FileDown, ExternalLink } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { BUCKET_COMPROBANTES, urlFirmada } from "@/lib/archivos"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { StatusBadge, TipoBadge } from "@/components/ui/StatusBadge"
import { SegmentedNav, TESORERIA_TABS } from "@/components/ui/SegmentedNav"
import { SkeletonList } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { Toast } from "@/components/ui/Toast"
import { useUsuario } from "@/lib/UsuarioContext"
import type { FilaLiberacion } from "@/lib/reporteLiberaciones"

/** Fecha local en formato AAAA-MM-DD, el de los campos de fecha. */
const aISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const inicioDeMes = () => { const d = new Date(); d.setDate(1); return aISO(d) }

interface Fila extends FilaLiberacion { status: string; iniciales: string }

export default function TesoreriaPagadosPage() {
  const router = useRouter()
  const yo = useUsuario()
  const [filas, setFilas] = useState<Fila[]>([])
  const [loading, setLoading] = useState(true)
  const [busqueda, setBusqueda] = useState("")
  const [filtroTipo, setFiltroTipo] = useState("todos")
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(() => aISO(new Date()))
  const [generando, setGenerando] = useState(false)
  const [enlace, setEnlace] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("solicitudes")
        .select("id, tipo, concepto, monto, fecha, status, usuario_id, anticipo_ref, origen")
        .in("status", ["liberado","comprobado","parcial"])
        .order("fecha", { ascending: false }),
      sb.from("usuarios").select("id, nombre, iniciales, numero_empleado"),
      // De la bitácora salen quién autorizó y cuándo liberó tesorería
      sb.from("bitacora").select("solicitud_id, accion, usuario_id, detalle, ts")
        .in("accion", ["autorizado","liberado","comprobado"]).order("ts", { ascending: true }),
    ]).then(([s, u, b]) => {
      const usr: Record<string,any> = {}
      ;(u.data||[]).forEach((x:any) => { usr[x.id] = x })
      const autorizo: Record<string,string> = {}, liberacion: Record<string,{ ts:string; quien:string }> = {}
      ;(b.data||[]).forEach((x:any) => {
        const nombre = usr[x.usuario_id]?.nombre || ""
        if (x.accion === "autorizado") autorizo[x.solicitud_id] = nombre
        else if (String(x.detalle||"").startsWith("Liberado por tesorería")) liberacion[x.solicitud_id] = { ts: x.ts, quien: nombre }
      })
      // Los saldos iniciales no los pagó tesorería desde aquí: no cuentan como liberaciones
      setFilas((s.data||[]).filter((x:any) => x.origen !== "saldo_inicial").map((x:any): Fila => ({
        folio: x.id, tipo: x.tipo, anticipoRef: x.anticipo_ref || null, status: x.status,
        solicitante: usr[x.usuario_id]?.nombre || "—", iniciales: usr[x.usuario_id]?.iniciales || "",
        numeroEmpleado: usr[x.usuario_id]?.numero_empleado || "",
        // Solicitudes anteriores a la bitácora: se toma la fecha de la solicitud
        fecha: new Date(liberacion[x.id]?.ts || x.fecha),
        autorizo: autorizo[x.id] || "", libero: liberacion[x.id]?.quien || "",
        concepto: x.concepto || "", monto: parseFloat(x.monto) || 0,
      })).sort((a: Fila, b: Fila) => b.fecha.getTime() - a.fecha.getTime()))
      setLoading(false)
    })
  }, [])

  const filtradas = useMemo(() => {
    const q = busqueda.toLowerCase()
    return filas.filter(f => {
      const d = aISO(f.fecha)
      if ((desde && d < desde) || (hasta && d > hasta)) return false
      if (filtroTipo !== "todos" && f.tipo !== filtroTipo) return false
      return !q || f.folio.toLowerCase().includes(q) || f.concepto.toLowerCase().includes(q)
        || f.solicitante.toLowerCase().includes(q) || f.numeroEmpleado.includes(q)
    })
  }, [filas, busqueda, filtroTipo, desde, hasta])

  const totalFiltrado = filtradas.reduce((a, f) => a + f.monto, 0)
  const rangoValido = !!desde && !!hasta && desde <= hasta

  const generarPdf = async () => {
    if (generando || !rangoValido || !filtradas.length) return
    setGenerando(true); setEnlace(null)
    // La pestaña se abre antes de esperar nada para que el navegador no la bloquee
    const ventana = window.open("", "_blank")
    if (ventana) { ventana.opener = null; ventana.document.title = "Generando reporte…"; ventana.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Generando reporte…</p>' }
    try {
      const { generarReporteLiberaciones } = await import("@/lib/reporteLiberaciones")
      const archivo = await generarReporteLiberaciones({ filas: [...filtradas].reverse(), desde, hasta, generadoPor: yo.nombre })
      const sb = createClient()
      const { data, error } = await sb.storage.from(BUCKET_COMPROBANTES).upload(`reportes/${archivo.name}`, archivo, { upsert: true })
      if (error || !data) throw new Error(error?.message || "No se pudo guardar el reporte")
      const url = await urlFirmada(sb, data.path)
      if (!url) throw new Error("No se pudo obtener el enlace del reporte")
      setEnlace(url)
      if (ventana) ventana.location.href = url
      setToast("✓ Reporte generado y guardado en la carpeta de reportes")
    } catch (e) {
      ventana?.close()
      setToast(`⚠ ${(e as Error).message}`)
    }
    setGenerando(false)
    setTimeout(() => setToast(null), 6000)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Pagados</h1>
          <div className="page-sub">{filtradas.length} {filtradas.length === 1 ? "liberación" : "liberaciones"} en el periodo, {fmtMXN(totalFiltrado)} en total</div>
        </div>
        <SegmentedNav items={TESORERIA_TABS} ariaLabel="Vistas de tesorería"/>
      </div>

      <Toast message={toast}/>

      <div className="card" style={{ display:"flex", gap:12, marginBottom:14, flexWrap:"wrap", alignItems:"flex-end" }}>
        <div className="field" style={{ margin:0 }}>
          <label htmlFor="lib-desde">Liberados desde</label>
          <input id="lib-desde" className="input" type="date" value={desde} max={hasta || undefined} onChange={e => { setDesde(e.target.value); setEnlace(null) }}/>
        </div>
        <div className="field" style={{ margin:0 }}>
          <label htmlFor="lib-hasta">Hasta</label>
          <input id="lib-hasta" className="input" type="date" value={hasta} min={desde || undefined} onChange={e => { setHasta(e.target.value); setEnlace(null) }}/>
        </div>
        <div style={{ flex:1 }}/>
        {enlace && (
          <a href={enlace} target="_blank" rel="noopener" className="btn"><ExternalLink size={15} strokeWidth={2}/> Abrir reporte</a>
        )}
        <button className="btn primary" onClick={generarPdf} disabled={generando || !rangoValido || !filtradas.length}
          title={!rangoValido ? "Elige un rango de fechas válido" : !filtradas.length ? "No hay liberaciones en el periodo" : "Genera el PDF con lo que se ve en la tabla"}>
          <FileDown size={15} strokeWidth={2}/> {generando ? "Generando…" : "Reporte PDF"}
        </button>
      </div>

      <div style={{ display:"flex", gap:8, marginBottom:14, flexWrap:"wrap" }}>
        <input className="input" placeholder="Buscar por folio, concepto, solicitante o no. de empleado…"
          value={busqueda} onChange={e => setBusqueda(e.target.value)}
          style={{ flex:"1 1 200px", maxWidth:380 }}/>
        <select className="select" style={{ width:170 }} value={filtroTipo}
          onChange={e => setFiltroTipo(e.target.value)}>
          <option value="todos">Todos los tipos</option>
          <option value="anticipo">Anticipos</option>
          <option value="comprobacion">Comprobaciones</option>
          <option value="reembolso">Reembolsos</option>
        </select>
      </div>

      {loading ? (
        <div className="card" style={{ padding:0 }}><SkeletonList rows={6} card={false}/></div>
      ) : filtradas.length === 0 ? (
        <EmptyState icon={FileDown} tone="neutral" title="Sin liberaciones en el periodo" text="Cambia el rango de fechas o los filtros para ver pagos liberados."/>
      ) : (
        <div className="card" style={{ padding:0, overflow:"auto" }}>
          <table className="t cards" style={{minWidth:860}}>
            <thead>
              <tr>
                <th>Folio</th>
                <th>Solicitante</th>
                <th>Tipo</th>
                <th>Concepto</th>
                <th>Liberado</th>
                <th>Autorizó</th>
                <th className="num">Monto</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map(f => (
                <tr key={f.folio} style={{ cursor:"pointer" }} onClick={() => router.push(`/solicitudes/${f.folio}`)}>
                  <td className="mono cell-sub" style={{ fontSize:11 }}>
                    {f.folio}
                    {f.anticipoRef && <div style={{ color:"var(--text-3)", marginTop:2 }}>de {f.anticipoRef}</div>}
                  </td>
                  <td className="cell-sub">
                    <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                      <div style={{ width:24, height:24, borderRadius:"50%", flexShrink:0,
                        background:"var(--surface-2)", border:"1px solid var(--border)",
                        display:"grid", placeItems:"center", fontSize:9, fontWeight:700 }}>
                        {f.iniciales}
                      </div>
                      <div>
                        <div style={{ fontSize:12, fontWeight:500 }}>{f.solicitante}</div>
                        {f.numeroEmpleado && <div className="mono" style={{ fontSize:10.5, color:"var(--text-3)" }}>No. {f.numeroEmpleado}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="cell-sub"><TipoBadge tipo={f.tipo}/></td>
                  <td className="cell-title" style={{ maxWidth:220, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", fontSize:12 }}>
                    {f.concepto}
                  </td>
                  <td className="muted cell-sub" data-label="Liberado" style={{ fontSize:12 }}>{fmtFecha(f.fecha)}</td>
                  <td data-label="Autorizó" style={{ fontSize:12, color: f.autorizo ? "var(--text-2)" : "var(--text-3)" }}>{f.autorizo || "—"}</td>
                  <td className="num cell-amount" data-label="Monto" style={{ fontWeight:600 }}>{fmtMXN(f.monto)}</td>
                  <td data-label="Status"><StatusBadge status={f.status as any}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
