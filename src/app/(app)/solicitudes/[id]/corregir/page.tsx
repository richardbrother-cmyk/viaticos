"use client"
import { recalcularAnticipo, saldoSinContar } from "@/lib/anticipos"
import { getToleranciaPct } from "@/lib/ajustes"
import { calcularExcedente } from "../../../../../../server/core/negocio"
import { AlertTriangle, Paperclip, RotateCcw, Send } from "lucide-react"
import { CompUploader } from "@/components/ui/CompUploader"
import { BUCKET_COMPROBANTES } from "@/lib/archivos"
import { Toast } from "@/components/ui/Toast"
import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { MontoComprobante, conMonto } from "@/components/ui/MontoComprobante"
import { PdfFactura } from "@/components/ui/PdfFactura"
import { acomodarPdfs, pendientesDePdf } from "@/lib/pdfDeFactura"
import { MotivoExcluido } from "@/components/ui/MotivoExcluido"
import { huellaDe } from "@/lib/huella"
import { useRevisarRepetidos } from "@/hooks/useRevisarRepetidos"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN } from "@/lib/format"
import { useCatalogos } from "@/hooks/useCatalogos"
import { Comensales } from "@/components/ui/Comensales"
import { isComidas } from "@/lib/cuentaComidas"
import { avisarPendiente, quienAutoriza } from "@/lib/notify"
import type { CfdItem } from "@/types"
import { SkeletonPage } from "@/components/ui/Skeleton"

interface ItemConObs extends CfdItem { observaciones?: string }

export default function CorregirComprobacionPage() {
  const router  = useRouter()
  const { id }  = useParams<{ id: string }>()
  const { catalogoGastos } = useCatalogos()

  const [solicitud, setSolicitud]   = useState<any>(null)
  const [items,     setItems]       = useState<ItemConObs[]>([])
  useRevisarRepetidos(items, setItems)
  const [enviando,  setEnviando]    = useState(false)
  const [adjuntando, setAdjuntando] = useState<number | null>(null)
  const [toast,     setToast]       = useState<{ msg: string; ok: boolean } | null>(null)

  const showToast = (msg: string, ok = true) => { setToast({msg,ok}); setTimeout(()=>setToast(null),4000) }

  useEffect(() => {
    const sb = createClient()
    sb.from("solicitudes")
      .select("*,comprobantes_cfdi(*)")
      .eq("id", id).single()
      .then(({ data }) => {
        if (!data || data.status !== "devuelto") { router.push(`/solicitudes/${id}`); return }
        setSolicitud(data)
        setItems((data.comprobantes_cfdi || []).map((c: any) => ({
          uuid: c.uuid, emisor: c.emisor, concepto: c.concepto,
          subtotal: c.subtotal, iva: c.iva, otrosImpuestos: c.otros_impuestos ?? null, total: c.total,
          cuenta: c.cuenta, confianza: c.confianza,
          archivoUrl: c.archivo_url, archivoPdfUrl: c.archivo_pdf_url || null, rfcEmisor: c.rfc_emisor,
          rfcReceptor: c.rfc_receptor, duplicado: false,
          observaciones: c.observaciones || "", comensales: c.comensales || null, huella: c.huella || null,
        } as ItemConObs)))
      })
  }, [id, router])

  // Adjunta (o reemplaza) el archivo de un comprobante que ya está en la lista
  const adjuntar = async (i: number, file: File | null) => {
    if (!file) return
    setAdjuntando(i)
    const sb = createClient()
    const huella = await huellaDe(file)
    const { data } = await sb.storage.from(BUCKET_COMPROBANTES).upload(`${id}/${Date.now()}-a${i}.${file.name.split(".").pop()}`, file, { upsert: true })
    setAdjuntando(null)
    if (!data?.path) { showToast(`⚠ No se pudo guardar ${file.name}. Intenta de nuevo`, false); return }
    setItems(prev => prev.map((x, j) => j === i ? { ...x, archivoUrl: data.path, huella } : x))
  }

  const handleReenviar = async () => {
    const validos = items.filter(i => !i.duplicado)
    if (!validos.length) { showToast("⚠ Sin comprobantes válidos", false); return }
    const faltaPdf = pendientesDePdf(validos)
    if (faltaPdf) { showToast("⚠ " + faltaPdf, false); return }
    const sinArchivo = validos.filter(it => !it.archivoUrl)
    if (sinArchivo.length) { showToast(`⚠ ${sinArchivo.length === 1 ? "Un comprobante no tiene" : `${sinArchivo.length} comprobantes no tienen`} archivo: adjúntalo o quítalo de la lista`, false); return }

    const sinObs = validos.filter(it => isComidas(it.cuenta, catalogoGastos) && (!it.observaciones?.trim() || !(Number(it.comensales) > 0)))
    if (sinObs.length) { showToast("⚠ En gastos de alimentos indica cuántos comensales fueron y sus nombres", false); return }

    setEnviando(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    const total = validos.reduce((a, i) => a + i.total, 0)

    // Delete existing comprobantes and reinsert
    await sb.from("comprobantes_cfdi").delete().eq("solicitud_id", id)
    await sb.from("comprobantes_cfdi").insert(validos.map(it => ({
      solicitud_id: id,
      uuid: it.uuid || `SIN-UUID-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      emisor: it.emisor, concepto: it.concepto,
      subtotal: it.subtotal, iva: it.iva, otros_impuestos: it.otrosImpuestos ?? null, total: it.total,
      cuenta: it.cuenta, confianza: it.confianza,
      archivo_url: it.archivoUrl, archivo_pdf_url: it.archivoPdfUrl || null, rfc_emisor: it.rfcEmisor, rfc_receptor: it.rfcReceptor,
      observaciones: it.observaciones || null, huella: it.huella || null, comensales: isComidas(it.cuenta, catalogoGastos) ? (it.comensales || null) : null,
    })))

    // Reset to solicitado
    // Una comprobación de anticipo vuelve a medir si rebasa el saldo (tolerancia y excedente)
    let cambios: Record<string, any> = { monto: total }
    if (solicitud?.tipo === "comprobacion" && solicitud.anticipo_ref && !String(solicitud.concepto || "").includes("[CIERRE]")) {
      const base = await saldoSinContar(solicitud.anticipo_ref, id)
      if (base) {
        const e = calcularExcedente(total, base.saldo, base.monto, await getToleranciaPct())
        cambios = { monto: e.aplicado, excedente_a_favor: e.aFavor, excedente_no_reconocido: e.noReconocido }
      }
    }
    await sb.from("solicitudes")
      .update({ status: "solicitado", ...cambios, motivo_rechazo: null })
      .eq("id", id)
    if (solicitud?.tipo === "comprobacion" && solicitud.anticipo_ref) await recalcularAnticipo(solicitud.anticipo_ref)

    await sb.from("bitacora").insert({
      solicitud_id: id, accion: "solicitado", usuario_id: user.id,
      detalle: `Comprobación corregida y reenviada · ${fmtMXN(total)}`,
      ts: new Date().toISOString(),
    })

    // Avisa a quien autoriza: el gerente directo o, si no tiene, administración
    const { data: perfil } = await sb.from("usuarios")
      .select("gerente_id, nombre").eq("id", user.id).single()
    {
      await avisarPendiente(await quienAutoriza(perfil?.gerente_id, user.id),
        "Comprobación corregida para revisar",
        `${perfil.nombre} corrigió y reenvió la comprobación ${id}`,
        `/solicitudes/${id}`, id, "comprobacion")
    }

    showToast("✓ Comprobación reenviada a autorización")
    setTimeout(() => router.push("/solicitudes"), 1500)
  }

  if (!solicitud) return (
    <div style={{ maxWidth:1000 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title"><RotateCcw size={16} strokeWidth={2} className="inline-icon"/> Corregir comprobación</h1>
          <div className="page-sub">{id}</div>
        </div>
      </div>
      <SkeletonPage/>
    </div>
  )

  const total = items.filter(i=>!i.duplicado).reduce((a,i)=>a+i.total,0)

  return (
    <div style={{ maxWidth:1000 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title"><RotateCcw size={16} strokeWidth={2} className="inline-icon"/> Corregir comprobación</h1>
          <div className="page-sub">{id} · {solicitud.concepto}</div>
        </div>
      </div>

      {solicitud.motivo_rechazo && (
        <div style={{padding:"12px 16px",background:"rgba(251,191,36,.1)",
          border:"1px solid #fbbf24",borderRadius:10,marginBottom:16,fontSize:13}}>
          <strong>Motivo de devolución:</strong> {solicitud.motivo_rechazo}
        </div>
      )}

      {/* Agregar comprobantes: XML, PDF o foto, con su archivo */}
      <div style={{marginBottom:16}}>
        <CompUploader solicitudId={id} propia={id} catalogoGastos={catalogoGastos}
          onAdd={nuevos => setItems(prev => acomodarPdfs([...prev, ...(nuevos as ItemConObs[])]))}/>
      </div>

      {/* Items table */}
      <div className="card" style={{marginBottom:16,padding:0,overflow:"auto"}}>
        <table className="t cards" style={{minWidth:860}}>
          <thead>
            <tr>
              <th>Emisor</th><th>Concepto</th>
              <th style={{minWidth:200}}>Cuenta</th>
              <th style={{minWidth:200}}>Comentarios</th>
              <th>Archivo</th>
              <th className="num">Total</th><th style={{width:32}}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it,i)=>(
              <tr key={i}>
                <td className="cell-title" style={{fontSize:12}}>{it.emisor}<div><PdfFactura i={i} items={items} setItems={setItems} carpeta={id}/></div><MotivoExcluido item={it as any}/></td>
                <td className="cell-sub" style={{fontSize:12}}>{it.concepto}</td>
                <td className="cell-field" data-label="Cuenta">
                  <select className="select" value={it.cuenta}
                    onChange={e=>setItems(prev=>prev.map((x,j)=>j===i?{...x,cuenta:e.target.value}:x))}
                    style={{fontSize:11,padding:"5px 6px"}}>
                    {catalogoGastos.map(g=><option key={g.cuenta} value={g.cuenta}>{g.cuenta} · {g.nombre}</option>)}
                  </select>
                </td>
                <td className="cell-field" data-label="Comentarios">
                  {isComidas(it.cuenta, catalogoGastos) && <Comensales valor={it.comensales} onChange={n => setItems(prev => prev.map((x, j) => j === i ? { ...x, comensales: n } : x))}/>}
                  <input className="input"
                    value={it.observaciones||""}
                    onChange={e=>setItems(prev=>prev.map((x,j)=>j===i?{...x,observaciones:e.target.value}:x))}
                    placeholder={isComidas(it.cuenta, catalogoGastos)?"Requerido: nombres y № comensales":"Opcional"}
                    style={{fontSize:11,padding:"5px 6px",
                      borderColor:isComidas(it.cuenta, catalogoGastos)&&!it.observaciones?"var(--danger)":"var(--border)"}}/>
                  {isComidas(it.cuenta, catalogoGastos)&&!it.observaciones&&(
                    <div style={{fontSize:10,color:"var(--danger)",marginTop:2}}><AlertTriangle size={12} strokeWidth={2} color="currentColor" style={{verticalAlign:"middle",marginRight:3,display:"inline"}}/>Favor de indicar número y nombre de los comensales
                    </div>
                  )}
                </td>
                <td className="cell-field" data-label="Archivo" style={{whiteSpace:"nowrap"}}>
                  <label className="btn sm ghost" style={{cursor:"pointer",color:it.archivoUrl?undefined:"var(--danger)"}}>
                    <Paperclip size={13} strokeWidth={2}/> {adjuntando===i ? "Subiendo…" : it.archivoUrl ? "Reemplazar" : "Sin archivo · adjuntar"}
                    <input type="file" accept=".xml,.pdf,image/*" hidden disabled={adjuntando!==null}
                      onChange={e=>{ adjuntar(i, e.target.files?.[0]||null); e.target.value="" }}/>
                  </label>
                </td>
                <td className="num cell-amount" data-label="Total"><MontoComprobante item={it} onChange={v => setItems(prev => prev.map((x, j) => j === i ? conMonto(x, v) : x))}/></td>
                <td className="cell-actions">
                  <button onClick={()=>setItems(p=>p.filter((_,j)=>j!==i))}
                    style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",fontSize:16}}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5} style={{textAlign:"right",fontWeight:600,padding:"10px 12px"}}>Total</td>
              <td className="num" style={{fontWeight:700,fontSize:16}}>{fmtMXN(total)}</td>
              <td/>
            </tr>
          </tfoot>
        </table>
      </div>

      <Toast message={toast?.msg} style={{marginBottom:12}}/>

      <div style={{display:"flex",justifyContent:"flex-end",gap:10}}>
        <button className="btn ghost" onClick={()=>router.push(`/solicitudes/${id}`)}>Cancelar</button>
        <button className="btn primary" onClick={handleReenviar}
          disabled={enviando||total<=0}
          style={{opacity:enviando||total<=0?0.5:1}}>
          {enviando?"Reenviando…":<><Send size={15} strokeWidth={2}/> Reenviar comprobación · {fmtMXN(total)}</>}
        </button>
      </div>
    </div>
  )
}

