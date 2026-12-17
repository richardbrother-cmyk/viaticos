"use client"
import { recalcularAnticipo } from "@/lib/anticipos"
import { useState, useEffect, useCallback, useMemo } from "react"
import { createClient } from "@/lib/supabase/client"
import { registrarPaso } from "@/lib/notify"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { TipoBadge } from "@/components/ui/StatusBadge"
import { SegmentedNav, TESORERIA_TABS } from "@/components/ui/SegmentedNav"
import { EmptyState } from "@/components/ui/EmptyState"
import { CheckCircle2, Check, PiggyBank, AlertTriangle, FileDown, ExternalLink, SearchX } from "lucide-react"
import { BUCKET_COMPROBANTES, urlFirmada } from "@/lib/archivos"
import { Toast } from "@/components/ui/Toast"
import { useUsuario } from "@/lib/UsuarioContext"
import type { Solicitud } from "@/types"
import { SkeletonList } from "@/components/ui/Skeleton"

import { adminCubre, divisionesDe } from "../../../../server/core/negocio"
/** Fecha local en formato AAAA-MM-DD, el de los campos de fecha. */
const aISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

export default function TesoreriaLiberarPage() {
  const yo = useUsuario()
  const soloConsulta = yo.rol === "auditor"
  const [todas, setTodas] = useState<Solicitud[]>([])
  const [autorizo, setAutorizo] = useState<Record<string,string>>({})
  const [polizas, setPolizas] = useState<Record<string, { doc: string; excedente: boolean }>>({})
  const [filtroCaptura, setFiltroCaptura] = useState("todos")
  const [busqueda, setBusqueda] = useState("")
  const [filtroTipo, setFiltroTipo] = useState("todos")
  const [desde, setDesde] = useState("")
  const [hasta, setHasta] = useState("")
  const [generando, setGenerando] = useState(false)
  const [enlace, setEnlace] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [usuarios, setUsuarios] = useState<Record<string,any>>({})
  const [loading, setLoading] = useState(true)
  const [marcadas, setSelected] = useState<Set<string>>(new Set())
  const [procesando, setProcesando] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [alcance, setAlcance] = useState<string[]>([])

  const load = useCallback(async () => {
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return
    setUserId(user.id)

    const [solRes, usrRes, bitRes] = await Promise.all([
      sb.from("solicitudes")
        .select("id, tipo, concepto, monto, fecha, status, usuario_id, saldo_pendiente, anticipo_ref, poliza_sap, excedente_de")
        .eq("status", "validado")
        .order("fecha", { ascending: true }),
      sb.from("usuarios").select("id, nombre, iniciales, rol, division, divisiones_admin, numero_empleado"),
      sb.from("bitacora").select("solicitud_id, usuario_id, ts").eq("accion", "autorizado").order("ts", { ascending: true }),
    ])

    const usrMap: Record<string,any> = {}
    ;(usrRes.data||[]).forEach((u:any) => { usrMap[u.id] = u })
    setUsuarios(usrMap)
    const pol: Record<string, { doc: string; excedente: boolean }> = {}
    ;(solRes.data || []).forEach((s: any) => { pol[s.id] = { doc: String(s.poliza_sap || "").trim(), excedente: !!s.excedente_de } })
    setPolizas(pol)
    const aut: Record<string,string> = {}
    ;(bitRes.data||[]).forEach((b:any) => { aut[b.solicitud_id] = usrMap[b.usuario_id]?.nombre || "" })
    setAutorizo(aut)

    // Un tesorero con divisiones asignadas solo ve los pagos de esas divisiones
    const yoRow = usrMap[user.id]
    const limitado = yoRow?.rol === "tesoreria"
    setAlcance(limitado ? divisionesDe(yoRow) : [])
    setTodas((solRes.data || []).filter((s: any) => !limitado || adminCubre(yoRow, usrMap[s.usuario_id]?.division)).map((s: any) => ({
      id: s.id, tipo: s.tipo, concepto: s.concepto, usuario: s.usuario_id,
      monto: parseFloat(s.monto) || 0, fecha: new Date(s.fecha),
      status: s.status, saldoPendiente: parseFloat(s.saldo_pendiente) || 0,
      anticipoRef: s.anticipo_ref, cfdi: [],
    })))
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  /** Un reembolso lleva póliza propia (salvo el de excedente) y solo se libera cuando ya está capturada en SAP. */
  const llevaPoliza = (s: Solicitud) => s.tipo === "reembolso" && !polizas[s.id]?.excedente
  const capturado = (s: Solicitud) => !!polizas[s.id]?.doc
  const liberable = (s: Solicitud) => !llevaPoliza(s) || capturado(s)

  // Lo que se ve tras los filtros; la selección y la liberación solo alcanzan a lo visible
  const solicitudes = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return todas.filter(s => {
      const d = aISO(s.fecha)
      if ((desde && d < desde) || (hasta && d > hasta)) return false
      if (filtroTipo !== "todos" && s.tipo !== filtroTipo) return false
      if (filtroCaptura !== "todos" && (!llevaPoliza(s) || capturado(s) !== (filtroCaptura === "capturados"))) return false
      const u = usuarios[s.usuario]
      return !q || s.id.toLowerCase().includes(q) || (s.concepto || "").toLowerCase().includes(q)
        || (u?.nombre || "").toLowerCase().includes(q) || String(u?.numero_empleado || "").includes(q)
    })
  }, [todas, usuarios, polizas, busqueda, filtroTipo, filtroCaptura, desde, hasta])
  const selected = useMemo(() => new Set(solicitudes.filter(s => marcadas.has(s.id) && liberable(s)).map(s => s.id)), [solicitudes, marcadas, polizas])
  const hayFiltros = !!(busqueda.trim() || desde || hasta || filtroTipo !== "todos" || filtroCaptura !== "todos")
  const sinCapturar = todas.filter(s => llevaPoliza(s) && !capturado(s)).length
  const rangoValido = !desde || !hasta || desde <= hasta
  const totalVisible = solicitudes.reduce((a, s) => a + s.monto, 0)

  const generarPdf = async () => {
    if (generando || !rangoValido || !solicitudes.length) return
    setGenerando(true); setEnlace(null)
    // La pestaña se abre antes de esperar nada para que el navegador no la bloquee
    const ventana = window.open("", "_blank")
    if (ventana) { ventana.opener = null; ventana.document.title = "Generando reporte…"; ventana.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Generando reporte…</p>' }
    try {
      const { generarReporteLiberaciones } = await import("@/lib/reporteLiberaciones")
      const archivo = await generarReporteLiberaciones({
        pendientes: true, desde, hasta, generadoPor: yo.nombre,
        filas: solicitudes.map(s => ({
          folio: s.id, tipo: s.tipo, anticipoRef: s.anticipoRef || null,
          solicitante: usuarios[s.usuario]?.nombre || "—", numeroEmpleado: usuarios[s.usuario]?.numero_empleado || "",
          fecha: s.fecha, autorizo: autorizo[s.id] || "", libero: "", concepto: s.concepto || "", monto: s.monto,
        })),
      })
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

  const toggle = (id: string) => {
    if (soloConsulta) return
    const s = todas.find(x => x.id === id)
    if (s && !liberable(s)) { setToast("⚠ Este reembolso aún no tiene su póliza capturada en SAP"); setTimeout(() => setToast(null), 4000); return }
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  }
  const liberables = solicitudes.filter(liberable)
  const toggleAll = () => setSelected(
    selected.size === liberables.length ? new Set() : new Set(liberables.map(s => s.id))
  )

  const liberar = async () => {
    if (!selected.size) return
    setProcesando(true)
    const sb = createClient()
    const registros: Promise<void>[] = []
    for (const id of Array.from(selected)) {
      const s = solicitudes.find(x => x.id === id)
      if (!s) continue
      // Comprobaciones sin anticipo ref → comprobado (ya tienen factura).
      // Reembolsos liberados → comprobado (representan gasto ya hecho, no requieren comprobación posterior).
      // Anticipos → liberado (deben comprobarse después).
      const newStatus =
        (s.tipo === "comprobacion" && !s.anticipoRef) || s.tipo === "reembolso"
          ? "comprobado"
          : "liberado"
      const { error } = await sb.from("solicitudes").update({ status: newStatus }).eq("id", id)
      if (error) { setToast(`⚠ ${id}: ${error.message}`); setTimeout(() => setToast(null), 6000); continue }
      // Bitácora y aviso al solicitante salen juntos y de inmediato, en un solo viaje
      registros.push(registrarPaso(id, newStatus, "Liberado por tesorería", [
        { ids: [s.usuario], titulo: "Pago liberado", tipo: "liberacion", ruta: `/solicitudes/${id}`,
          cuerpo: `Tesorería liberó el pago de tu ${s.tipo} de ${fmtMXN(s.monto)}.` },
      ]))
      if (s.tipo === "comprobacion" && s.anticipoRef) {
        // Al pagar una comprobación se recalcula el saldo del anticipo que comprueba
        await recalcularAnticipo(s.anticipoRef)
      }
    }
    await Promise.all(registros)
    await load(); setSelected(new Set()); setProcesando(false)
  }

  const selectedTotal = solicitudes.filter(s => selected.has(s.id)).reduce((a, s) => a + s.monto, 0)
  const anticipos = solicitudes.filter(s => s.tipo === "anticipo")
  const comprobaciones = solicitudes.filter(s => ["comprobacion","reembolso"].includes(s.tipo))

  const renderCard = (s: Solicitud) => {
    const u = usuarios[s.usuario]
    return (
      <div key={s.id} className="card"
        style={{ marginBottom:8, cursor: soloConsulta ? "default" : "pointer",
          borderColor: selected.has(s.id) ? "var(--accent)" : "var(--border)",
          background: selected.has(s.id) ? "var(--accent-soft)" : "var(--surface)" }}
        onClick={() => toggle(s.id)}>
        <div style={{ display:"flex", gap:12, alignItems:"center" }}>
          {!soloConsulta && <input type="checkbox" checked={selected.has(s.id)} disabled={!liberable(s)} onChange={() => toggle(s.id)}
            title={liberable(s) ? undefined : "Falta capturar su póliza en SAP"}
            onClick={e => e.stopPropagation()} style={{ flexShrink:0 }}/>}
          <TipoBadge tipo={s.tipo}/>
          <div style={{ flex:1, minWidth:0 }}>
            {/* Usuario */}
            {u && (
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:3 }}>
                <div style={{ width:20, height:20, borderRadius:"50%", flexShrink:0,
                  background:"var(--accent-soft)", color:"var(--accent)",
                  display:"grid", placeItems:"center", fontSize:8, fontWeight:700 }}>
                  {u.iniciales}
                </div>
                <span style={{ fontSize:12, fontWeight:600, color:"var(--text-2)" }}>{u.nombre}</span>
              </div>
            )}
            <div style={{ fontWeight:600, fontSize:13, overflow:"hidden",
              textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{s.concepto}</div>
            <div style={{ display:"flex", gap:6, alignItems:"center", marginTop:2 }}>
              <span style={{ fontSize:11, color:"var(--text-3)" }}>{s.id} · {fmtFecha(s.fecha)}</span>
              {llevaPoliza(s) && (capturado(s)
                ? <span className="badge comprobado" style={{ fontSize:10, padding:"1px 8px 1px 6px" }}><CheckCircle2 size={11} strokeWidth={2}/> Capturado en SAP · póliza {polizas[s.id].doc}</span>
                : <span className="badge rechazado" style={{ fontSize:10, padding:"1px 8px 1px 6px" }}><AlertTriangle size={11} strokeWidth={2}/> Sin capturar en SAP</span>)}
              {s.concepto?.includes("Saldo a favor") && (
                <span className="badge autorizado" style={{ fontSize:10, padding:"1px 8px 1px 6px" }}>
                  <PiggyBank size={11} strokeWidth={2}/> Saldo a favor
                </span>
              )}
            </div>
          </div>
          <div style={{ fontWeight:700, fontSize:16, flexShrink:0 }}>
            {fmtMXN(s.monto)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{soloConsulta ? "Pagos por liberar" : "Liberar pagos"}</h1>
          <div className="page-sub">{hayFiltros ? `${solicitudes.length} de ${todas.length}` : solicitudes.length} autorizadas pendientes de dispersión, {fmtMXN(totalVisible)} en total{alcance.length > 0 && ` · ${alcance.length === 1 ? "división" : "divisiones"} ${alcance.join(", ")}`}</div>
        </div>
        <SegmentedNav items={TESORERIA_TABS} ariaLabel="Vistas de tesorería"/>
      </div>

      <Toast message={toast}/>

      <div className="card" style={{ display:"flex", gap:12, marginBottom:14, flexWrap:"wrap", alignItems:"flex-end" }}>
        <div className="field" style={{ margin:0 }}>
          <label htmlFor="pl-desde">Solicitados desde</label>
          <input id="pl-desde" className="input" type="date" value={desde} max={hasta || undefined} onChange={e => { setDesde(e.target.value); setEnlace(null) }}/>
        </div>
        <div className="field" style={{ margin:0 }}>
          <label htmlFor="pl-hasta">Hasta</label>
          <input id="pl-hasta" className="input" type="date" value={hasta} min={desde || undefined} onChange={e => { setHasta(e.target.value); setEnlace(null) }}/>
        </div>
        <div style={{ flex:1 }}/>
        {enlace && (
          <a href={enlace} target="_blank" rel="noopener" className="btn"><ExternalLink size={15} strokeWidth={2}/> Abrir reporte</a>
        )}
        <button className="btn primary" onClick={generarPdf} disabled={generando || !rangoValido || !solicitudes.length}
          title={!rangoValido ? "Elige un rango de fechas válido" : !solicitudes.length ? "No hay pagos por liberar con esos filtros" : "Genera el PDF con lo que se ve en la lista"}>
          <FileDown size={15} strokeWidth={2}/> {generando ? "Generando…" : "Reporte PDF"}
        </button>
      </div>

      <div style={{ display:"flex", gap:8, marginBottom:14, flexWrap:"wrap" }}>
        <input className="input" placeholder="Buscar por folio, concepto, solicitante o no. de empleado…"
          value={busqueda} onChange={e => { setBusqueda(e.target.value); setEnlace(null) }}
          style={{ flex:"1 1 200px", maxWidth:380 }}/>
        <select className="select" style={{ width:170 }} value={filtroTipo}
          onChange={e => { setFiltroTipo(e.target.value); setEnlace(null) }}>
          <option value="todos">Todos los tipos</option>
          <option value="anticipo">Anticipos</option>
          <option value="comprobacion">Comprobaciones</option>
          <option value="reembolso">Reembolsos</option>
        </select>
        <select className="select" style={{ width:230 }} aria-label="Captura en SAP" value={filtroCaptura}
          onChange={e => { setFiltroCaptura(e.target.value); setEnlace(null) }}>
          <option value="todos">Captura en SAP: todos</option>
          <option value="capturados">Reembolsos capturados en SAP</option>
          <option value="pendientes">Reembolsos sin capturar</option>
        </select>
        {hayFiltros && (
          <button className="btn ghost" style={{ fontSize:12 }}
            onClick={() => { setBusqueda(""); setFiltroTipo("todos"); setFiltroCaptura("todos"); setDesde(""); setHasta(""); setEnlace(null) }}>Quitar filtros</button>
        )}
      </div>

      {selected.size > 0 && (
        <div style={{ padding:"12px 16px", background:"var(--accent-soft)",
          border:"1px solid var(--accent)", borderRadius:10, marginBottom:16,
          display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <div style={{ fontSize:13, fontWeight:600 }}>
            {selected.size} seleccionada{selected.size>1?"s":""} · {fmtMXN(selectedTotal)}
          </div>
          <button className="btn primary" onClick={liberar} disabled={procesando}>
            {procesando ? "Liberando…" : <><Check size={15} strokeWidth={2.5}/> Liberar {selected.size}</>}
          </button>
        </div>
      )}

      {!loading && sinCapturar > 0 && (
        <div style={{ padding:"10px 14px", background:"var(--warn-soft)", border:"1px solid var(--warn)", borderRadius:10, marginBottom:14, fontSize:13 }}>
          <b>{sinCapturar} {sinCapturar === 1 ? "reembolso no se puede liberar" : "reembolsos no se pueden liberar"}</b> todavía: falta capturar su póliza en SAP.
        </div>
      )}

      {loading ? (
        <SkeletonList rows={5}/>
      ) : solicitudes.length === 0 && hayFiltros ? (
        <EmptyState icon={SearchX} tone="neutral" title="Sin pagos con esos filtros" text="Cambia el rango de fechas o los filtros para ver los pagos por liberar."/>
      ) : solicitudes.length === 0 ? (
        <EmptyState icon={CheckCircle2} tone="success" title="Todo liberado" text="No hay pagos pendientes de dispersión."/>
      ) : (
        <>
          {!soloConsulta && <button className="btn ghost" style={{ fontSize:12, marginBottom:12 }} onClick={toggleAll}>
            {liberables.length > 0 && selected.size === liberables.length ? "Deseleccionar todo" : hayFiltros ? "Seleccionar lo que se ve" : "Seleccionar todo"}
          </button>}
          {anticipos.length > 0 && (
            <div style={{ marginBottom:16 }}>
              <div style={{ fontSize:11, fontWeight:600, textTransform:"uppercase",
                letterSpacing:".06em", color:"var(--text-3)", marginBottom:8 }}>
                Anticipos para dispersión SPEI · {anticipos.length}
              </div>
              {anticipos.map(renderCard)}
            </div>
          )}
          {comprobaciones.length > 0 && (
            <div>
              <div style={{ fontSize:11, fontWeight:600, textTransform:"uppercase",
                letterSpacing:".06em", color:"var(--text-3)", marginBottom:8 }}>
                Comprobaciones y reembolsos · {comprobaciones.length}
              </div>
              {comprobaciones.map(renderCard)}
            </div>
          )}
        </>
      )}
    </>
  )
}


