"use client"

import { ArchivoLink } from "@/components/ui/ArchivoLink"
import { ZipComprobantes } from "@/components/ui/ZipComprobantes"
import { VisorArchivos, type ArchivoVisor } from "@/components/ui/VisorArchivos"
import { useState, useEffect, useMemo } from "react"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN } from "@/lib/format"
import { generarPolizas, agruparPorPoliza, aSolicitudPoliza, type GrupoPoliza } from "@/lib/polizas"
import { useCatalogos } from "@/hooks/useCatalogos"
import { useUsuario } from "@/lib/UsuarioContext"
import type { Solicitud, PolizaLinea } from "@/types"
import { Search, Download, RefreshCw, CheckCircle2, AlertTriangle, ChevronUp, ChevronDown } from "lucide-react"
import { StatCards } from "@/components/ui/StatCards"
import { marcarPoliza, releerImpuestos } from "@/lib/api"
import { fmtFecha } from "@/lib/format"
import { Toast } from "@/components/ui/Toast"
import { SkeletonList } from "@/components/ui/Skeleton"

export default function ContadorPolizasPage() {
  const { catalogoGastos, centros, usuarios, loaded } = useCatalogos()
  const soloConsulta = useUsuario().rol === "auditor"
  const [recarga, setRecarga] = useState(0)
  const [releyendo, setReleyendo] = useState<string | null>(null)
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [visor, setVisor] = useState<ArchivoVisor[] | null>(null)
  // Captura en SAP por folio de solicitud: número de documento, quién y cuándo
  const [capturas, setCapturas] = useState<Record<string, { doc: string; por: string | null; at: string | null }>>({})
  const [filtroCaptura, setFiltroCaptura] = useState<"todas" | "pendientes" | "capturadas">("todas")
  const [docs, setDocs] = useState<Record<string, string>>({})
  const [marcando, setMarcando] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const aviso = (m: string) => { setToast(m); setTimeout(() => setToast(null), 4500) }

  const marcar = async (folio: string, capturada: boolean) => {
    if (marcando) return
    const doc = (docs[folio] ?? capturas[folio]?.doc ?? "").trim()
    if (capturada && !doc) { aviso("⚠ Escribe el número de documento de SAP"); return }
    setMarcando(folio)
    try {
      const r = await marcarPoliza(folio, capturada, doc)
      setCapturas(prev => {
        const n = { ...prev }
        if (r.poliza_sap) n[folio] = { doc: r.poliza_sap, por: r.por, at: r.poliza_capturada_at }
        else delete n[folio]
        return n
      })
      setDocs(prev => { const n = { ...prev }; delete n[folio]; return n })
      aviso(capturada ? `✓ ${folio} marcada como capturada · documento ${doc}` : `${folio} quedó como pendiente de capturar`)
    } catch (e) { aviso(`⚠ ${(e as Error).message}`) }
    setMarcando(null)
  }

  const hoy = new Date()
  const primerDiaMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-01`
  const hoyStr = hoy.toISOString().slice(0, 10)

  const [fechaIni, setFechaIni] = useState(primerDiaMes)
  const [fechaFin, setFechaFin] = useState(hoyStr)
  const [centro, setCentro] = useState("todos")
  const [division, setDivision] = useState("todas")
  const divisiones = useMemo(() => Array.from(new Set(usuarios.map(u => u.division).filter(Boolean) as string[])).sort(), [usuarios])
  // Solo se muestran las pólizas de gasto (comprobaciones y reembolsos); los anticipos y sus
  // reintegros son movimientos de Deudor contra Bancos y no se capturan desde aquí
  const grupo: GrupoPoliza = "gastos"

  useEffect(() => {
    const sb = createClient()
    sb.from("solicitudes")
      .select("*, cfdi:comprobantes_cfdi(*), items:solicitud_items(*)")
      .not("status", "in", '("solicitado","rechazado")')
      .order("fecha", { ascending: false })
      .then(({ data }) => {
        const mapped: Solicitud[] = (data || []).map(aSolicitudPoliza)
        const cap: Record<string, { doc: string; por: string | null; at: string | null }> = {}
        ;(data || []).forEach((s: any) => { if (s.poliza_sap) cap[s.id] = { doc: s.poliza_sap, por: s.poliza_capturada_por || null, at: s.poliza_capturada_at || null } })
        setCapturas(cap)
        setSolicitudes(mapped)
        setLoadingData(false)
      })
  }, [recarga])

  const porGrupo = useMemo(() => {
    const vacio = { anticipos: [], gastos: [] } as Record<GrupoPoliza, ReturnType<typeof agruparPorPoliza>>
    if (!loaded || loadingData) return vacio
    const generar = (g: GrupoPoliza) => agruparPorPoliza(generarPolizas(solicitudes, usuarios, centros, catalogoGastos, {
      desde: new Date(fechaIni + "T00:00:00"),
      hasta: new Date(fechaFin + "T23:59:59"),
      centro, division, grupo: g,
    }))
    return { anticipos: generar("anticipos"), gastos: generar("gastos") }
  }, [solicitudes, usuarios, centros, catalogoGastos, fechaIni, fechaFin, centro, division, loaded, loadingData])
  const delGrupo = porGrupo[grupo]
  const polizas = delGrupo.filter(p => filtroCaptura === "todas" || (filtroCaptura === "capturadas") === !!capturas[p.folio || ""])
  const nCapturadas = delGrupo.filter(p => capturas[p.folio || ""]).length
  const nombreDe = (id: string | null) => usuarios.find(u => u.id === id)?.nombre || null

  // Relee del XML los impuestos de las pólizas que se ven y aún no se capturan (las cargadas antes
  // de separar IVA e IEPS no traen el dato completo). Va por tandas para no pasar el límite del servidor.
  const releer = async () => {
    const folios = polizas.map(p => p.folio || "").filter(f => f && !capturas[f])
    if (!folios.length || releyendo) return
    let leidas = 0, corregidas = 0, sinXml = 0
    try {
      for (let i = 0; i < folios.length; i += 20) {
        setReleyendo(`Releyendo ${Math.min(i + 20, folios.length)} de ${folios.length}…`)
        const r = await releerImpuestos(folios.slice(i, i + 20))
        leidas += r.leidas; corregidas += r.corregidas; sinXml += r.sinXml
      }
      setToast(`✓ ${leidas} facturas releídas, ${corregidas} corregidas${sinXml ? `, ${sinXml} sin XML legible` : ""}`)
      setRecarga(n => n + 1)
    } catch (e) { setToast(`⚠ ${(e as Error).message}`) }
    setReleyendo(null)
    setTimeout(() => setToast(null), 7000)
  }

  const exportarCSV = () => {
    const headers = ["Póliza","Folio","Fecha","Centro de costo","División","Cuenta","Nombre Cuenta","T/D","Debe","Haber","Concepto","Proveedor","Clave proveedor","UUIDs","Capturada","Documento SAP"]
    const rows = polizas.flatMap(p => p.movs.map((l: PolizaLinea) => [
      l.poliza, l.folio, l.fecha, l.ceco, l.division,
      l.cuenta, l.nombreCuenta, l.tipo === "C" ? "Cargo" : "Abono",
      l.debe || "", l.haber || "", l.concepto, l.proveedor, l.claveProveedor, l.uuids || "",
      capturas[l.folio] ? "Sí" : "No", capturas[l.folio]?.doc || "",
    ]))
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(",")).join("\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }))
    a.download = `polizas_comprobaciones_reembolsos_${fechaIni}_${fechaFin}.csv`
    a.click()
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Pólizas contables</h1>
          <div className="page-sub">Asientos para carga en SAP (RFBIBL00)</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!soloConsulta && (
            <button className="btn" onClick={releer} disabled={!!releyendo || polizas.every(p => capturas[p.folio || ""])}
              title="Vuelve a leer del XML el IVA y los otros impuestos (IEPS de gasolina, hospedaje) de las pólizas que se ven y aún no están capturadas">
              <RefreshCw size={15} strokeWidth={2}/> {releyendo || "Releer impuestos de XML"}
            </button>
          )}
          <button className="btn primary" onClick={exportarCSV} disabled={polizas.length === 0}>
            <Download size={15} strokeWidth={2}/> Exportar CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          {[
            { label: "Desde", value: fechaIni, set: setFechaIni },
            { label: "Hasta", value: fechaFin, set: setFechaFin },
          ].map(({ label, value, set }) => (
            <div key={label}>
              <label style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>{label}</label>
              <input className="input" type="date" value={value} onChange={e => set(e.target.value)}
                style={{ width: 160 }} />
            </div>
          ))}
          <div>
            <label style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Centro</label>
            <select className="select" value={centro} onChange={e => setCentro(e.target.value)} style={{ width: 200 }}>
              <option value="todos">Todos los centros</option>
              {centros.map(c => <option key={c.id} value={c.id}>{c.id} · {c.nombre}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>División</label>
            <select className="select" aria-label="División" value={division} onChange={e => { setDivision(e.target.value); setExpanded(null) }} style={{ width: 170 }}>
              <option value="todas">Todas las divisiones</option>
              {divisiones.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Captura en SAP</label>
            <select className="select" aria-label="Captura en SAP" value={filtroCaptura} onChange={e => { setFiltroCaptura(e.target.value as any); setExpanded(null) }} style={{ width: 200 }}>
              <option value="todas">Todas · {delGrupo.length}</option>
              <option value="pendientes">Pendientes de capturar · {delGrupo.length - nCapturadas}</option>
              <option value="capturadas">Capturadas · {nCapturadas}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Summary */}
      {polizas.length > 0 && (
        <StatCards items={[
          { label: "Pólizas", value: polizas.length },
          { label: "Total debe", value: fmtMXN(polizas.reduce((a, p) => a + p.debe, 0)) },
          { label: "Total haber", value: fmtMXN(polizas.reduce((a, p) => a + p.haber, 0)) },
          { label: "Capturadas en SAP", value: `${nCapturadas} de ${delGrupo.length}`, color: delGrupo.length > 0 && nCapturadas === delGrupo.length ? "var(--success)" : undefined },
        ]}/>
      )}

      {/* Polizas list */}
      {loadingData || !loaded ? (
        <SkeletonList rows={5}/>
      ) : polizas.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)" }}>
          Sin pólizas{filtroCaptura === "pendientes" ? " pendientes" : filtroCaptura === "capturadas" ? " capturadas" : ""} de comprobaciones y reembolsos en el período seleccionado
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {polizas.map(p => {
            const cuadrada = Math.abs(p.debe - p.haber) < 0.01
            const isOpen = expanded === p.ref
            const folio = p.folio || ""
            const cap = capturas[folio]
            return (
              <div key={p.ref} className="card" style={{ padding: 0, overflow: "auto" }}>
                {/* Header */}
                <div style={{ padding: "12px 16px", display: "flex", alignItems: "center",
                  gap: 12, cursor: "pointer" }}
                  onClick={() => setExpanded(isOpen ? null : p.ref)}>
                  <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)" }}>
                    {p.ref}
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{p.folio}</span>
                  <span style={{ fontSize: 12, flex: 1 }}>{p.fecha}{p.movs[0]?.proveedor && <span style={{ color: "var(--text-2)" }}> · {p.movs[0].proveedor}{p.movs[0].claveProveedor && <span className="mono" style={{ marginLeft: 6, fontWeight: 600 }}>{p.movs[0].claveProveedor}</span>}</span>}</span>
                  <span style={{ fontWeight: 600 }}>{fmtMXN(p.debe)}</span>
                  <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, fontWeight: 600,
                    background: cuadrada ? "var(--success-soft)" : "var(--danger-soft)",
                    color: cuadrada ? "var(--success)" : "var(--danger)" }}>
                    {cuadrada
                      ? <><CheckCircle2 size={14} strokeWidth={2} style={{ verticalAlign: "-0.15em" }}/> Cuadrada</>
                      : <><AlertTriangle size={14} strokeWidth={2} style={{ verticalAlign: "-0.15em" }}/> Descuadrada</>}
                  </span>
                  {cap && (
                    <span title={`Capturada${cap.por ? " por " + (nombreDe(cap.por) || cap.por) : ""}${cap.at ? " el " + fmtFecha(cap.at) : ""}`}
                      style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, fontWeight: 600, background: "var(--accent-soft)", color: "var(--accent)", whiteSpace: "nowrap" }}>
                      <CheckCircle2 size={14} strokeWidth={2} style={{ verticalAlign: "-0.15em" }}/> SAP {cap.doc}
                    </span>
                  )}
                  <span style={{ color: "var(--text-3)", display: "inline-flex" }}>{isOpen ? <ChevronUp size={12}/> : <ChevronDown size={12}/>}</span>
                </div>

                {/* Captura en SAP */}
                <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: cap ? "var(--accent-soft)" : "transparent" }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!cap} disabled={soloConsulta || marcando === folio}
                      aria-label={`Póliza de ${folio} capturada en SAP`}
                      onChange={e => marcar(folio, e.target.checked)} style={{ width: 18, height: 18 }}/>
                    Capturada en SAP
                  </label>
                  <input className="input mono" placeholder="No. de documento SAP" aria-label={`Documento SAP de ${folio}`}
                    value={docs[folio] ?? cap?.doc ?? ""} disabled={soloConsulta || marcando === folio}
                    onChange={e => setDocs(prev => ({ ...prev, [folio]: e.target.value }))}
                    onKeyDown={e => { if (e.key === "Enter") marcar(folio, true) }}
                    style={{ width: 200, fontSize: 13 }}/>
                  {!soloConsulta && (!cap || (docs[folio] !== undefined && docs[folio].trim() !== cap.doc)) && (
                    <button type="button" className="btn sm primary" disabled={marcando === folio || !(docs[folio] ?? "").trim()} onClick={() => marcar(folio, true)}>
                      {marcando === folio ? "Guardando…" : cap ? "Actualizar documento" : "Marcar capturada"}
                    </button>
                  )}
                  {cap && (
                    <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                      {cap.por ? `Por ${nombreDe(cap.por) || cap.por}` : ""}{cap.at ? ` · ${fmtFecha(cap.at)}` : ""}
                    </span>
                  )}
                </div>

                {/* Movimientos */}
                {isOpen && (
                  <div style={{ borderTop: "1px solid var(--border)" }}>
                    <table className="t cards">
                      <thead>
                        <tr>
                          <th>Cuenta</th><th>Descripción</th><th>Centro de costo</th><th>T/D</th>
                          <th className="num">Debe</th><th className="num">Haber</th>
                          <th>Concepto</th><th>UUIDs</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.movs.map((l: PolizaLinea, i: number) => (
                          <tr key={i} style={{
                            background: l.tipo === "C" ? "rgba(100,200,100,.03)" : "rgba(100,150,255,.03)"
                          }}>
                            <td className="mono cell-sub" style={{ fontSize: 11 }}>{l.cuenta}</td>
                            <td className="cell-title" style={{ fontSize: 12 }}>{l.nombreCuenta}</td>
                            <td className="mono" data-label="Centro de costo" style={{ fontSize: 11, color: l.ceco === "SIN-CECO" ? "var(--danger)" : undefined }}>{l.ceco || "—"}</td>
                            <td className="cell-sub" style={{ fontSize: 11, fontWeight: 600,
                              color: l.tipo === "C" ? "var(--success)" : "var(--accent)" }}>
                              {l.tipo === "C" ? "Cargo" : "Abono"}
                            </td>
                            <td className="num" data-label="Debe">{l.debe > 0 ? fmtMXN(l.debe) : "—"}</td>
                            <td className="num" data-label="Haber">{l.haber > 0 ? fmtMXN(l.haber) : "—"}</td>
                            <td data-label="Concepto" style={{ fontSize: 11, maxWidth: 200, overflow: "hidden",
                              textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.concepto}</td>
                            <td className="mono" data-label="UUIDs" style={{ fontSize: 10, maxWidth: 290, wordBreak: "break-all", color: "var(--text-2)" }}>{l.uuids || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ fontWeight: 700, borderTop: "2px solid var(--border)" }}>
                          <td colSpan={4} style={{ textAlign: "right", padding: "8px 12px", fontSize: 12 }}>Total</td>
                          <td className="num">{fmtMXN(p.debe)}</td>
                          <td className="num">{fmtMXN(p.haber)}</td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    </table>

                    {/* Adjuntos */}
                    {(() => {
                      const archivos = p.movs.flatMap((l: PolizaLinea) => l._archivos || [])
                        .filter((a: any) => a.url)
                        .filter((a: any, i: number, arr: any[]) => arr.findIndex((x: any) => x.url === a.url) === i)
                      if (!archivos.length) return null
                      return (
                        <div style={{ padding: "12px 16px", borderTop: "1px solid var(--border)",
                          background: "var(--surface-2)" }}>
                          <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase",
                            letterSpacing: ".06em", color: "var(--text-3)", marginBottom: 8 }}>
                            Comprobantes · {archivos.length}
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button type="button" className="btn sm" onClick={() => setVisor(archivos.map((a: any, n: number) => ({
                              ref: a.url, titulo: a.emisor || a.nombre || `Archivo ${n + 1}`, detalle: [p.folio, a.total ? fmtMXN(a.total) : ""].filter(Boolean).join(" · "),
                            })))}><Search size={14} strokeWidth={2}/> Vista previa</button>
                            {archivos.length > 1 && p.folio && <ZipComprobantes solicitudId={p.folio} className="btn sm primary" etiqueta="Todos (.zip)"/>}
                            {archivos.map((a: any, i: number) => (
                              <ArchivoLink key={i} archivo={a.url} style={{ fontSize: 11 }} title={a.emisor || a.nombre || `Archivo ${i + 1}`}>
                                <Download size={14} strokeWidth={2}/> {a.emisor || a.nombre || `Archivo ${i + 1}`}
                              </ArchivoLink>
                            ))}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <Toast message={toast}/>
      {visor && <VisorArchivos archivos={visor} inicial={0} onClose={() => setVisor(null)}/>}
    </>
  )
}


