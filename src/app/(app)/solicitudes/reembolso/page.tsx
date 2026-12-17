"use client"
import { BUCKET_COMPROBANTES } from "@/lib/archivos"
import { AlertTriangle, Send, X, UploadCloud } from "lucide-react"
import { Toast } from "@/components/ui/Toast"
import { useState, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { MontoComprobante, conMonto } from "@/components/ui/MontoComprobante"
import { Comensales } from "@/components/ui/Comensales"
import { FechasViaje, errorDeViaje, type Viaje } from "@/components/ui/FechasViaje"
import { MotivoExcluido } from "@/components/ui/MotivoExcluido"
import { PdfFactura } from "@/components/ui/PdfFactura"
import { acomodarPdfs, pendientesDePdf } from "@/lib/pdfDeFactura"
import { useRevisarRepetidos } from "@/hooks/useRevisarRepetidos"
import { createClient } from "@/lib/supabase/client"
import { notificarGerente, insertNotif, usuariosPorRol } from "@/lib/notificaciones"
import { fmtMXN } from "@/lib/format"
import { parseCFDIXml } from "@/lib/cfdi"
import { useCatalogos } from "@/hooks/useCatalogos"
import { isComidas } from "@/lib/cuentaComidas"
import { normalizaCuentaAsync } from "@/lib/normalizaCuenta"
import { huellaDe, archivoYaUsado } from "@/lib/huella"
import { getDiasMaxFactura } from "@/lib/ajustes"
import { avisarPendiente, quienAutoriza } from "@/lib/notify"
import type { CfdItem } from "@/types"

interface ItemConObs extends CfdItem { observaciones?: string }

export default function NuevoReembolsoPage() {
  const router = useRouter()
  const { catalogoGastos } = useCatalogos()
  const fileRef = useRef<HTMLInputElement>(null)

  const [concepto,  setConcepto]  = useState("")
  const [viaje, setViaje] = useState<Viaje>({ salida: "", regreso: "" })
  const [items,     setItems]     = useState<ItemConObs[]>([])
  useRevisarRepetidos(items, setItems)
  const [enviando,  setEnviando]  = useState(false)
  const [toast,     setToast]     = useState<{ msg: string; ok: boolean } | null>(null)
  const [procesando, setProcesando] = useState(false)

  const showToast = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 4000) }

  const itemsValidos = items.filter(i => !i.duplicado)
  const total = itemsValidos.reduce((a, i) => a + (i.total || 0), 0)
  const totalDups = items.filter(i => i.duplicado).reduce((a, i) => a + (i.total || 0), 0)

  const checkDuplicado = useCallback(async (uuid: string): Promise<string | null> => {
    if (!uuid || uuid.startsWith("SIN-")) return null
    if (items.some(i => i.uuid === uuid)) return "Ya en la lista"
    const sb = createClient()
    const { data } = await sb.from("comprobantes_cfdi")
      .select("solicitud_id, solicitudes!inner(status)")
      .eq("uuid", uuid)
      .not("solicitudes.status", "eq", "rechazado")
      .limit(1)
    return data && data.length > 0 ? `ya está en la solicitud ${(data[0] as any).solicitud_id}` : null
  }, [items])

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files) return
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    const fallidos: string[] = []
    // Los archivos se procesan a la vez; las subidas a Drive salen de una en una
    const procesar = async (file: File, n: number): Promise<ItemConObs | null> => {
      const isXml = file.name.toLowerCase().endsWith(".xml")
      const isPdf = file.name.toLowerCase().endsWith(".pdf")
      const isImg = file.type.startsWith("image/")
      if (!isXml && !isPdf && !isImg) return null

      const ext = file.name.split(".").pop()
      const path = `${user.id}/${Date.now()}-${n}.${ext}`
      // Un comprobante sin su archivo no sirve para validar: si no se pudo guardar, no se agrega
      const subida: Promise<string> = sb.storage.from(BUCKET_COMPROBANTES).upload(path, file, { upsert: true })
        .then(({ data }) => { if (!data?.path) { fallidos.push(file.name); throw new Error("sin archivo") } return data.path })
      subida.catch(() => null)

      if (!isXml) {
        // Su huella delata el mismo archivo presentado dos veces
        const huella = await huellaDe(file)
        const usado = await archivoYaUsado(huella).catch(() => null)
        return {
          uuid: "", emisor: file.name, concepto: isPdf ? "PDF sin XML" : file.name, nombreArchivo: file.name,
          subtotal: 0, iva: 0, total: 0, cuenta: "6121200001",
          confianza: 0.5, archivoUrl: await subida, huella, duplicado: !!usado, motivoDup: usado || undefined,
        } as ItemConObs
      }

      const parsed = parseCFDIXml(await file.text())
      if (!parsed) { showToast(`XML inválido: ${file.name}`, false); await subida.catch(() => null); return null }
      const [archivoUrl, cuenta, motivoDup, diasMax] = await Promise.all([
        subida,
        normalizaCuentaAsync(parsed.cuenta, catalogoGastos),
        checkDuplicado(parsed.uuid),
        parsed.fechaEmision ? getDiasMaxFactura() : Promise.resolve(0),
      ])
      parsed.archivoUrl = archivoUrl
      parsed.cuenta = cuenta
      parsed.nombreArchivo = file.name

      let vencida = false; let motivoVencida: string | undefined
      if (parsed.fechaEmision) {
        const diff = Math.floor((Date.now() - new Date(parsed.fechaEmision).getTime()) / 86400000)
        if (diff > diasMax) { vencida = true; motivoVencida = `Factura de hace ${diff} días (máx ${diasMax})` }
      }
      return {
        ...parsed,
        duplicado: !!motivoDup || vencida,
        motivoDup: motivoDup || motivoVencida || undefined,
        ...(vencida ? { vencida: true } as any : {}),
      } as ItemConObs
    }

    setProcesando(true)
    const resultados = await Promise.all(Array.from(files).map((f, n) => procesar(f, n).catch(() => null)))
    if (fallidos.length) showToast(`⚠ No se pudo guardar ${fallidos.join(", ")}. Vuelve a elegirlo para subirlo de nuevo`, false)
    // El mismo XML elegido dos veces en una sola tanda también cuenta como repetido
    const vistos = new Set<string>()
    const nuevos = resultados.filter((x): x is ItemConObs => !!x).map(it => {
      if (it.uuid && !it.duplicado && vistos.has(it.uuid)) return { ...it, duplicado: true, motivoDup: "Ya en la lista" }
      if (it.uuid) vistos.add(it.uuid)
      return it
    })
    setItems(prev => acomodarPdfs([...prev, ...nuevos]))
    setProcesando(false)
    if (fileRef.current) fileRef.current.value = ""
  }, [checkDuplicado])

  const handleEnviar = async () => {
    if (!concepto.trim())          { showToast("⚠ Agrega un concepto", false); return }
    const malViaje = errorDeViaje(viaje)
    if (malViaje)                  { showToast("⚠ " + malViaje, false); return }
    if (items.length === 0)        { showToast("⚠ Agrega al menos un comprobante", false); return }
    if (itemsValidos.length === 0) { showToast("⚠ Todos son duplicados", false); return }
    if (total <= 0)                { showToast("⚠ Total cero — no se puede enviar", false); return }
    const faltaPdf = pendientesDePdf(itemsValidos)
    if (faltaPdf) { showToast("⚠ " + faltaPdf, false); return }

    // Validate comidas observaciones
    const sinObs = itemsValidos.filter(it => isComidas(it.cuenta, catalogoGastos) && (!it.observaciones?.trim() || !(Number(it.comensales) > 0)))
    if (sinObs.length > 0) {
      showToast("⚠ En gastos de alimentos indica cuántos comensales fueron y sus nombres", false); return
    }

    setEnviando(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { router.push("/login"); return }

    const { data: perfil } = await sb.from("usuarios").select("centro_id, gerente_id, nombre").eq("id", user.id).single()
    const id = "REM-" + new Date().getFullYear() + "-" + String(Date.now()).slice(-4)

    const { error } = await sb.from("solicitudes").insert({
      id, tipo: "reembolso", concepto, usuario_id: user.id, monto: total,
      status: "solicitado", saldo_pendiente: 0, comprobantes: itemsValidos.length,
      centro_id: perfil?.centro_id ?? null, fecha: new Date().toISOString(),
      fecha_salida: viaje.salida, fecha_regreso: viaje.regreso,
    })
    if (error) { showToast("⚠ Error: " + error.message, false); setEnviando(false); return }

    if (itemsValidos.length > 0) {
      await sb.from("comprobantes_cfdi").insert(itemsValidos.map(it => ({
        solicitud_id: id,
        uuid: it.uuid || `SIN-UUID-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        emisor: it.emisor, concepto: it.concepto,
        subtotal: it.subtotal, iva: it.iva, otros_impuestos: it.otrosImpuestos ?? null, total: it.total,
        cuenta: it.cuenta, confianza: it.confianza,
        archivo_url: it.archivoUrl, archivo_pdf_url: it.archivoPdfUrl || null,
        rfc_emisor: it.rfcEmisor, rfc_receptor: it.rfcReceptor,
        observaciones: it.observaciones || null, huella: it.huella || null, comensales: isComidas(it.cuenta, catalogoGastos) ? (it.comensales || null) : null,
            nombre_cuenta: catalogoGastos.find(g => g.cuenta === it.cuenta)?.nombre || null,
      })))
    }

    await sb.from("bitacora").insert({
      solicitud_id: id, accion: "solicitado", usuario_id: user.id,
      detalle: `Reembolso ${fmtMXN(total)} · ${itemsValidos.length} comprobante(s)`,
      ts: new Date().toISOString(),
    })

    // Avisa a quien autoriza: el gerente directo o, si no tiene, administración
    {
      await avisarPendiente(await quienAutoriza(perfil?.gerente_id, user.id), "Nuevo reembolso por autorizar",
        `${perfil.nombre} solicitó ${fmtMXN(total)}`, `/solicitudes/${id}`, id)
    }

    showToast("✓ Reembolso enviado a autorización")
    setTimeout(() => router.push("/solicitudes"), 1500)
  }

  return (
    <div className="form" style={{ maxWidth: 1000 }}>
      <div className="page-head" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">Nuevo reembolso</h1>
          <div className="page-sub">Gastos que pagaste de tu bolsa, sin anticipo previo.</div>
        </div>
      </div>

      {/* Concepto */}
      <div className="card form-section">
        <div className="form-section-head">
          <div className="card-title">Concepto</div>
          <div className="form-section-desc">Una descripción general del gasto o del viaje.</div>
        </div>
        <div className="field">
          <label htmlFor="concepto">Concepto<span className="req">*</span></label>
          <input id="concepto" className="input" value={concepto} onChange={e=>setConcepto(e.target.value)}
            placeholder="Ej: Gastos de viaje a Guadalajara, 28 de mayo" />
        </div>
      </div>

      <FechasViaje valor={viaje} onChange={setViaje}/>

      {/* Comprobantes */}
      <div className="card form-section">
        <div className="form-section-head">
          <div className="card-title">Comprobantes</div>
          <div className="form-section-desc">Sube el XML del CFDI cuando lo tengas; el PDF o la foto del ticket sirven como respaldo.</div>
        </div>
        <div className="dropzone" role="button" tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={e=>{ if (e.key==="Enter"||e.key===" ") { e.preventDefault(); fileRef.current?.click() } }}
          onDragOver={e=>{ e.preventDefault(); e.currentTarget.classList.add("over") }}
          onDragLeave={e=>{ e.currentTarget.classList.remove("over") }}
          onDrop={e=>{ e.preventDefault(); e.currentTarget.classList.remove("over"); handleFiles(e.dataTransfer.files) }}>
          <div className="dropzone-icon"><UploadCloud size={22} strokeWidth={1.75}/></div>
          <div className="dropzone-title">{procesando ? "Procesando comprobantes…" : "Arrastra archivos aquí o toca para elegir"}</div>
          <div className="dropzone-text">XML (CFDI), PDF o imagen del ticket</div>
          <input ref={fileRef} type="file" accept=".xml,.pdf,image/*" multiple hidden
            onChange={e=>handleFiles(e.target.files)} />
        </div>
      </div>

      {/* Items list */}
      {items.length > 0 && (
        <div className="card" style={{ padding:0, overflow:"auto" }}>
          <table className="t cards" style={{ minWidth:900 }}>
            <thead>
              <tr>
                <th style={{ minWidth:120 }}>Emisor</th>
                <th style={{ minWidth:150 }}>Concepto</th>
                <th style={{ minWidth:220 }}>Cuenta contable</th>
                <th style={{ minWidth:220 }}>Comentarios</th>
                <th className="num" style={{ minWidth:100 }}>Total</th>
                <th style={{ width:32 }}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => {
                const meta = catalogoGastos.find(g => g.cuenta === it.cuenta)
                return (
                  <tr key={i} style={{ ...(it.duplicado ? { textDecoration:"line-through", opacity:0.5 } : {}) }}>
                    <td className="cell-title" style={{ fontSize:12 }}>
                      {it.emisor}<div><PdfFactura i={i} items={items} setItems={setItems} carpeta="reembolsos"/></div>
                      <MotivoExcluido item={it as any}/>
                    </td>
                    <td className="cell-sub" style={{ fontSize:12 }}>{it.concepto}</td>
                    <td className="cell-field" data-label="Cuenta contable">
                      {it.duplicado
                        ? <span style={{ fontSize:11 }}>{meta?.nombre}</span>
                        : <select className="select" value={it.cuenta}
                            onChange={e => setItems(prev => prev.map((x,j) => j===i ? {...x, cuenta:e.target.value} : x))}
                            style={{ fontSize:11, padding:"5px 6px",
                              borderColor: it.cuenta==="6121200001" ? "var(--warn)" : "var(--border)",
                              background: it.cuenta==="6121200001" ? "rgba(245,158,11,.06)" : "var(--surface)" }}>
                            {catalogoGastos.map(g=><option key={g.cuenta} value={g.cuenta}>{g.cuenta} · {g.nombre}</option>)}
                          </select>}
                    </td>
                    <td className="cell-field" data-label="Comentarios">
                      {!it.duplicado && (
                        <div>
                          {isComidas(it.cuenta, catalogoGastos) && <Comensales valor={it.comensales} onChange={n => setItems(prev => prev.map((x, j) => j === i ? { ...x, comensales: n } : x))}/>}
                          <input className="input"
                            value={it.observaciones || ""}
                            onChange={e => setItems(prev => prev.map((x,j) => j===i ? {...x, observaciones:e.target.value} : x))}
                            placeholder={isComidas(it.cuenta, catalogoGastos) ? "Requerido: nombres y № comensales" : "Opcional"}
                            style={{
                              fontSize:11, padding:"5px 6px",
                              borderColor: isComidas(it.cuenta, catalogoGastos) && !it.observaciones ? "var(--danger)" : "var(--border)",
                              background: isComidas(it.cuenta, catalogoGastos) && !it.observaciones ? "var(--danger-soft)" : "var(--surface)",
                            }}/>
                          {isComidas(it.cuenta, catalogoGastos) && !it.observaciones && (
                            <div style={{ fontSize:10, color:"var(--danger)", marginTop:2 }}><AlertTriangle size={12} strokeWidth={2} color="currentColor" style={{verticalAlign:"middle",marginRight:3,display:"inline"}}/>Favor de indicar número y nombre de los comensales
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="num cell-amount" data-label="Total"><MontoComprobante item={it} onChange={v => setItems(prev => prev.map((x, j) => j === i ? conMonto(x, v) : x))}/></td>
                    <td className="cell-actions">
                      <button className="line-remove" aria-label="Quitar comprobante"
                        onClick={() => setItems(prev => prev.filter((_,j)=>j!==i))}><X size={14} strokeWidth={2}/></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td colSpan={4} className="total-label">
                  Total a reembolsar
                  {totalDups>0 && <span style={{ fontSize:11, color:"var(--text-3)", marginLeft:6 }}>(sin duplicados: {fmtMXN(totalDups)})</span>}
                </td>
                <td className="num total-value">{fmtMXN(total)}</td>
                <td/>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <Toast message={toast?.msg} style={{ marginBottom:0 }}/>

      <div className="form-actions">
        <button className="btn ghost" onClick={()=>router.push("/solicitudes")}>Cancelar</button>
        <button className="btn primary" onClick={handleEnviar}
          disabled={enviando || total<=0 || itemsValidos.length===0}
          style={{ opacity:enviando||total<=0||itemsValidos.length===0 ? 0.5 : 1 }}>
          {enviando ? "Enviando…" : <><Send size={15} strokeWidth={2}/> Enviar reembolso · {fmtMXN(total)}</>}
        </button>
      </div>
    </div>
  )
}


