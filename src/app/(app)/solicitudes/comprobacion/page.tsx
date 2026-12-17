"use client"
import { AlertTriangle, Send, Paperclip, X, ChevronRight, Save, Trash2 } from "lucide-react"
import { EmptyState } from "@/components/ui/EmptyState"
import { Toast } from "@/components/ui/Toast"

import { avisarPendiente, quienAutoriza } from "@/lib/notify"
import { useState, useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { MontoComprobante, conMonto } from "@/components/ui/MontoComprobante"
import { Comensales } from "@/components/ui/Comensales"
import { FechasViaje, errorDeViaje, type Viaje } from "@/components/ui/FechasViaje"
import { MotivoExcluido } from "@/components/ui/MotivoExcluido"
import { PdfFactura } from "@/components/ui/PdfFactura"
import { acomodarPdfs, pendientesDePdf } from "@/lib/pdfDeFactura"
import { useRevisarRepetidos } from "@/hooks/useRevisarRepetidos"
import { createClient } from "@/lib/supabase/client"
import { notificarGerente, insertNotif, usuariosPorRol } from "@/lib/notificaciones"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { CompUploader } from "@/components/ui/CompUploader"
import { useCatalogos } from "@/hooks/useCatalogos"
import { isComidas } from "@/lib/cuentaComidas"
import { normalizaCuentaAsync } from "@/lib/normalizaCuenta"
import { getToleranciaPct } from "@/lib/ajustes"
import { calcularExcedente, TOLERANCIA_PCT_DEFECTO } from "../../../../../server/core/negocio"
import type { CfdItem, Solicitud } from "@/types"
import { Suspense } from "react"
import { SkeletonPage } from "@/components/ui/Skeleton"

function NuevaComprobacionInner() {
  const router = useRouter()
  const params = useSearchParams()
  const anticipoId = params.get("anticipo")
  const { catalogoGastos } = useCatalogos()

  const [anticipo, setAnticipo] = useState<Solicitud | null>(null)
  const [anticipos, setAnticipos] = useState<Solicitud[]>([])
  const [anticipoSel, setAnticipoSel] = useState<Solicitud | null>(null)
  const [items, setItems] = useState<CfdItem[]>([])
  useRevisarRepetidos(items, setItems)
  const [enviando, setEnviando] = useState(false)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  const showToast = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 3500) }

  const itemsValidos = items.filter(i => !i.duplicado)
  const total = itemsValidos.reduce((a, i) => a + (i.total || 0), 0)
  const [pct, setPct] = useState(TOLERANCIA_PCT_DEFECTO)
  useEffect(() => { getToleranciaPct().then(setPct) }, [])
  // Si las facturas rebasan el saldo: se reembolsa hasta la tolerancia y el resto no se reconoce
  const exc = anticipoSel ? calcularExcedente(total, anticipoSel.saldoPendiente || 0, anticipoSel.monto, pct) : null

  useEffect(() => {
    const sb = createClient()
    sb.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      sb.from("solicitudes")
        .select("id, concepto, monto, status, saldo_pendiente, fecha, tipo, fecha_salida, fecha_regreso")
        .eq("usuario_id", user.id)
        .eq("tipo", "anticipo")
        .in("status", ["liberado", "parcial"])
        .gt("saldo_pendiente", 0)
        .order("fecha", { ascending: false })
        .then(({ data }) => {
          const mapped = (data || []).map(s => ({
            id: s.id, tipo: s.tipo as any, concepto: s.concepto, usuario: user.id,
            monto: parseFloat(s.monto) || 0, fecha: new Date(s.fecha), status: s.status as any,
            saldoPendiente: parseFloat(s.saldo_pendiente) || 0, cfdi: [],
            salida: s.fecha_salida || "", regreso: s.fecha_regreso || "",
          }))
          setAnticipos(mapped)
          if (anticipoId) {
            const found = mapped.find(a => a.id === anticipoId)
            if (found) setAnticipoSel(found)
          }
        })
    })
  }, [anticipoId])

  const handleAdd = (newItems: CfdItem[]) => {
    setItems(prev => acomodarPdfs([...prev, ...newItems]))
  }

  // ── Borrador ───────────────────────────────────────────────────────────────
  // El avance se guarda solo como una comprobación en estado "borrador": no descuenta saldo
  // ni le llega a nadie hasta que se envía. Hay un borrador por anticipo.
  const [borradorId, setBorradorId] = useState<string | null>(null)
  const [guardado, setGuardado] = useState<"" | "guardando" | "ok" | "error">("")
  const [cargando, setCargando] = useState(false)
  // Fechas del viaje: vienen del anticipo si las traía; se guardan con el borrador
  const [viaje, setViaje] = useState<Viaje>({ salida: "", regreso: "" })
  const viajeRef = useRef<Viaje>(viaje)
  const cambiarViaje = (v: Viaje) => {
    setViaje(v); viajeRef.current = v
    if (idRef.current) createClient().from("solicitudes").update({ fecha_salida: v.salida || null, fecha_regreso: v.regreso || null }).eq("id", idRef.current).then(() => {})
  }
  const idRef = useRef<string | null>(null)        // folio del borrador en el servidor
  const fotoRef = useRef("[]")                      // lo último que quedó guardado
  const filaRef = useRef<Promise<unknown>>(Promise.resolve())
  const relojRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const foto = (lista: CfdItem[]) => JSON.stringify(lista.map(i => [i.uuid, i.cuenta, i.total, i.archivoUrl, i.archivoPdfUrl || "", (i as any).observaciones || "", i.comensales || 0]))

  // Al elegir el anticipo se recupera su borrador, si lo hay
  useEffect(() => {
    if (relojRef.current) clearTimeout(relojRef.current)
    idRef.current = null; fotoRef.current = "[]"
    setBorradorId(null); setGuardado(""); setItems([])
    const delAnticipo = { salida: (anticipoSel as any)?.salida || "", regreso: (anticipoSel as any)?.regreso || "" }
    setViaje(delAnticipo); viajeRef.current = delAnticipo
    if (!anticipoSel) return
    let vigente = true
    setCargando(true)
    createClient().from("solicitudes").select("id, fecha_salida, fecha_regreso, comprobantes_cfdi(*)")
      .eq("tipo", "comprobacion").eq("status", "borrador").eq("anticipo_ref", anticipoSel.id).eq("usuario_id", anticipoSel.usuario)
      .limit(1)
      .then(({ data }) => {
        if (!vigente) return
        setCargando(false)
        const b = data?.[0]
        if (!b) return
        const lista = (b.comprobantes_cfdi || []).map((c: any) => ({
          uuid: c.uuid, emisor: c.emisor, concepto: c.concepto,
          subtotal: parseFloat(c.subtotal) || 0, iva: parseFloat(c.iva) || 0, otrosImpuestos: c.otros_impuestos ?? null, total: parseFloat(c.total) || 0,
          cuenta: c.cuenta, confianza: c.confianza, archivoUrl: c.archivo_url, archivoPdfUrl: c.archivo_pdf_url || null,
          rfcEmisor: c.rfc_emisor, rfcReceptor: c.rfc_receptor, fechaEmision: c.fecha_emision || undefined,
          duplicado: false, observaciones: c.observaciones || "", comensales: c.comensales || null, huella: c.huella || null,
        } as unknown as CfdItem))
        if (b.fecha_salida || b.fecha_regreso) { const v = { salida: b.fecha_salida || "", regreso: b.fecha_regreso || "" }; setViaje(v); viajeRef.current = v }
        idRef.current = b.id; fotoRef.current = foto(lista)
        setBorradorId(b.id); setItems(lista); setGuardado("ok")
      })
    return () => { vigente = false }
  }, [anticipoSel])

  /** Guarda la lista como borrador (o lo elimina si quedó vacía). Los guardados van en fila. */
  const guardarBorrador = (lista: CfdItem[], anticipo: Solicitud): Promise<boolean> => {
    const tarea = filaRef.current.then(async () => {
      const f = foto(lista)
      if (f === fotoRef.current) return true
      const sb = createClient()
      const monto = lista.reduce((a, i) => a + (i.total || 0), 0)
      if (!lista.length) {
        if (idRef.current) { await sb.from("solicitudes").delete().eq("id", idRef.current); idRef.current = null; setBorradorId(null) }
        fotoRef.current = f
        return true
      }
      if (!idRef.current) {
        const id = "CMP-" + new Date().getFullYear() + "-" + String(Date.now()).slice(-4)
        const { error } = await sb.from("solicitudes").insert({
          id, tipo: "comprobacion", concepto: `Comprobación de ${anticipo.id}`, usuario_id: anticipo.usuario,
          monto, status: "borrador", anticipo_ref: anticipo.id, saldo_pendiente: 0,
          comprobantes: lista.length, fecha: new Date().toISOString(),
          fecha_salida: viajeRef.current.salida || null, fecha_regreso: viajeRef.current.regreso || null,
        })
        if (error) return false
        idRef.current = id; setBorradorId(id)
      } else {
        const { error } = await sb.from("solicitudes").update({ monto, comprobantes: lista.length }).eq("id", idRef.current)
        if (error) return false
        await sb.from("comprobantes_cfdi").delete().eq("solicitud_id", idRef.current)
      }
      const { error } = await sb.from("comprobantes_cfdi").insert(lista.map((it, n) => ({
        solicitud_id: idRef.current, uuid: it.uuid || `SIN-UUID-${Date.now()}-${n}`,
        emisor: it.emisor, concepto: it.concepto,
        subtotal: it.subtotal, iva: it.iva, otros_impuestos: it.otrosImpuestos ?? null, total: it.total,
        cuenta: it.cuenta, confianza: it.confianza, archivo_url: it.archivoUrl, archivo_pdf_url: it.archivoPdfUrl || null,
        rfc_emisor: it.rfcEmisor, rfc_receptor: it.rfcReceptor,
        fecha_emision: (it as any).fechaEmision || null, observaciones: (it as any).observaciones || null, huella: it.huella || null, comensales: isComidas(it.cuenta, catalogoGastos) ? (it.comensales || null) : null,
      })))
      if (error) return false
      fotoRef.current = f
      return true
    }).catch(() => false)
    filaRef.current = tarea
    return tarea
  }

  // Guardado automático: un momento después del último cambio
  useEffect(() => {
    if (!anticipoSel || cargando || enviando) return
    const validos = items.filter(i => !i.duplicado)
    if (foto(validos) === fotoRef.current) return
    if (relojRef.current) clearTimeout(relojRef.current)
    relojRef.current = setTimeout(async () => {
      setGuardado("guardando")
      setGuardado(await guardarBorrador(validos, anticipoSel) ? "ok" : "error")
    }, 1500)
    return () => { if (relojRef.current) clearTimeout(relojRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, anticipoSel, cargando, enviando])

  const descartar = async () => {
    if (!anticipoSel || !window.confirm("¿Descartar el borrador? Se quitan los comprobantes que llevas guardados.")) return
    if (relojRef.current) clearTimeout(relojRef.current)
    await guardarBorrador([], anticipoSel)
    setItems([]); setGuardado("")
    showToast("Borrador descartado")
  }

  const handleEnviar = async () => {
    if (!anticipoSel)              { showToast("⚠ Selecciona el anticipo a comprobar", false); return }
    if (itemsValidos.length === 0) { showToast("⚠ Agrega al menos un comprobante XML válido", false); return }
    if (total <= 0)                { showToast("⚠ El total es cero", false); return }
    const faltaPdf = pendientesDePdf(itemsValidos)
    if (faltaPdf) { showToast("⚠ " + faltaPdf, false); return }
    const malViaje = errorDeViaje(viaje)
    if (malViaje) { showToast("⚠ " + malViaje, false); return }
    const sinCom = itemsValidos.filter(it => isComidas(it.cuenta, catalogoGastos) && (!(it as any).observaciones?.trim() || !(Number(it.comensales) > 0)))
    if (sinCom.length > 0) { showToast("⚠ En gastos de alimentos indica cuántos comensales fueron y sus nombres", false); return }

    setEnviando(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { router.push("/login"); return }

    const e = calcularExcedente(total, anticipoSel.saldoPendiente || 0, anticipoSel.monto, pct)
    const nuevoSaldo = Math.max(0, anticipoSel.saldoPendiente - e.aplicado)
    const nuevoStatus = nuevoSaldo <= 0 ? "comprobado" : "parcial"

    // Primero queda guardado tal cual está en pantalla; enviar es pasar ese borrador a "solicitado"
    if (relojRef.current) clearTimeout(relojRef.current)
    if (!await guardarBorrador(itemsValidos, anticipoSel) || !idRef.current) {
      showToast("⚠ No se pudo guardar la comprobación. Intenta de nuevo", false); setEnviando(false); return
    }
    const id = idRef.current
    const { data: enviada, error } = await sb.from("solicitudes").update({
      status: "solicitado", monto: e.aplicado,
      excedente_a_favor: e.aFavor, excedente_no_reconocido: e.noReconocido,
      comprobantes: itemsValidos.length, fecha: new Date().toISOString(),
      fecha_salida: viaje.salida, fecha_regreso: viaje.regreso,
    }).eq("id", id).select("id")
    if (error || !enviada?.length) { showToast("⚠ Error: " + (error?.message || "no se pudo enviar"), false); setEnviando(false); return }
    idRef.current = null

    // Update anticipo saldo
    await sb.from("solicitudes")
      .update({ saldo_pendiente: nuevoSaldo, status: nuevoStatus, comprobantes: (anticipoSel as any).comprobantes + 1 })
      .eq("id", anticipoSel.id)

    await sb.from("bitacora").insert({
      solicitud_id: id, accion: "solicitado", usuario_id: user.id,
      detalle: `Comprobación ${fmtMXN(total)} del anticipo ${anticipoSel.id}`
        + (e.aFavor > 0 ? ` · excedente a favor ${fmtMXN(e.aFavor)}` : "")
        + (e.noReconocido > 0 ? ` · no reconocido ${fmtMXN(e.noReconocido)} (rebasa la tolerancia de ${pct}%)` : ""),
      ts: new Date().toISOString(),
    })

    // Avisa a quien autoriza: el gerente directo o, si no tiene, administración
    const { data: pf } = await sb.from("usuarios").select("gerente_id, nombre").eq("id", user.id).single()
    {
      await avisarPendiente(await quienAutoriza(pf?.gerente_id, user.id), "Nueva comprobación por autorizar",
        `${pf.nombre} comprobó ${fmtMXN(total)} del anticipo ${anticipoSel.id}`, `/solicitudes/${id}`, id, "comprobacion")
    }

    showToast("✓ Comprobación enviada a autorización")
    setTimeout(() => router.push("/solicitudes"), 1500)
  }

  return (
    <div className="form" style={{ maxWidth: 900 }}>
      <div className="page-head" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">Nueva comprobación</h1>
          <div className="page-sub">Elige el anticipo y sube los CFDIs que lo comprueban. Tu avance se guarda solo como borrador: puedes seguir otro día y enviarlo cuando esté completo.</div>
        </div>
      </div>

      {/* Anticipo selector */}
      <div className="card form-section">
        <div className="form-section-head">
          <div className="card-title">Anticipo a comprobar</div>
          {!anticipoSel && anticipos.length > 0 && <div className="form-section-desc">Solo se muestran los anticipos liberados con saldo pendiente.</div>}
        </div>
        {anticipos.length === 0 ? (
          <EmptyState variant="plain" compact icon={Paperclip} title="Nada por comprobar" text="No tienes anticipos liberados pendientes de comprobar."
            action={<button className="btn sm" onClick={() => router.push("/solicitudes/anticipo")}>Solicitar anticipo</button>}/>
        ) : anticipoSel ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{anticipoSel.id}</div>
              <div style={{ fontSize: 13, color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{anticipoSel.concepto}</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                <span style={{ color: "var(--text-3)" }}>Saldo pendiente </span>
                <strong style={{ color: "var(--warn)", fontVariantNumeric: "tabular-nums" }}>{fmtMXN(anticipoSel.saldoPendiente)}</strong>
              </div>
            </div>
            <button className="btn sm" onClick={() => setAnticipoSel(null)}>Cambiar</button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {anticipos.map(a => (
              <button key={a.id} type="button" className="row-press"
                style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
                  padding: "12px 14px", borderRadius: 14, border: "1px solid var(--border-soft)",
                  background: "var(--surface-2)", color: "inherit", font: "inherit", cursor: "pointer" }}
                onClick={() => setAnticipoSel(a)}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{a.id}</div>
                  <div style={{ fontSize: 12.5, color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.concepto}</div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ color: "var(--warn)", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtMXN(a.saldoPendiente)}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-3)" }}>{fmtFecha(a.fecha)}</div>
                </div>
                <ChevronRight size={16} strokeWidth={2} color="var(--text-3)" style={{ flexShrink: 0 }}/>
              </button>
            ))}
          </div>
        )}
      </div>

      {borradorId && guardado !== "" && (
        <div className="notice" role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Save size={15} strokeWidth={2}/>
          <div style={{ flex: 1, minWidth: 200 }}>
            <b>Borrador {borradorId}</b> · {guardado === "guardando" ? "guardando…" : guardado === "error" ? "no se pudo guardar el último cambio; se reintenta al siguiente" : "avance guardado"}.
            {" "}Nadie lo ve ni descuenta saldo hasta que lo envíes.
          </div>
          <button className="btn sm ghost" onClick={descartar}><Trash2 size={13} strokeWidth={2}/> Descartar borrador</button>
        </div>
      )}

      {anticipoSel && <FechasViaje valor={viaje} onChange={cambiarViaje}/>}

      {/* Uploader */}
      <CompUploader solicitudId={anticipoSel?.id} propia={borradorId || undefined} catalogoGastos={catalogoGastos} onAdd={handleAdd} />

      {/* Items list */}
      {items.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <table className="t cards" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <th style={{ minWidth: 100 }}>UUID</th>
                <th style={{ minWidth: 120 }}>Emisor</th>
                <th style={{ minWidth: 140 }}>Concepto</th>
                <th style={{ minWidth: 220 }}>Cuenta</th>
                <th style={{ minWidth: 220 }}>Comentarios</th>
                <th className="num" style={{ minWidth: 90 }}>Total</th>
                <th style={{ width: 32 }}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i} style={{ ...(it.duplicado ? { textDecoration: "line-through", opacity: 0.5 } : {}) }}>
                  <td className="uuid cell-hide" style={{ fontSize: 10.5, maxWidth: 120, color: "var(--text-3)" }}>
                    <span title={it.uuid} onClick={() => navigator.clipboard.writeText(it.uuid)}
                      style={{ cursor: "pointer" }}>
                      {it.uuid ? it.uuid.slice(0, 18) + "…" : "—"}
                    </span>
                  </td>
                  <td className="cell-title" style={{ fontSize: 12 }}>{it.emisor}<div><PdfFactura i={i} items={items} setItems={setItems} carpeta={anticipoSel?.id}/></div><MotivoExcluido item={it as any}/></td>
                  <td className="cell-sub" style={{ fontSize: 11, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {it.concepto}
                  </td>
                  <td className="cell-field" data-label="Cuenta">
                    {it.duplicado ? (
                      <span style={{ fontSize: 11 }}>{catalogoGastos.find(g => g.cuenta === it.cuenta)?.nombre}</span>
                    ) : (
                      <select className="select" value={it.cuenta}
                        onChange={e => setItems(prev => prev.map((x, j) => j === i ? { ...x, cuenta: e.target.value } : x))}
                        style={{ fontSize: 11, padding: "5px 6px",
                          borderColor: it.cuenta === "6121200001" ? "var(--warn)" : "var(--border)",
                          background: it.cuenta === "6121200001" ? "rgba(245,158,11,.06)" : "var(--surface)" }}>
                        {catalogoGastos.map(g => <option key={g.cuenta} value={g.cuenta}>{g.cuenta} · {g.nombre}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="cell-field" data-label="Comentarios">
                    {!it.duplicado && (
                    <div>
                      {isComidas(it.cuenta, catalogoGastos) && <Comensales valor={it.comensales} onChange={n => setItems(prev => prev.map((x, j) => j === i ? { ...x, comensales: n } : x))}/>}
                      <input
                        className="input"
                        value={(it as any).observaciones || ""}
                        onChange={e => setItems(prev => prev.map((x,j) => j===i ? {...x, observaciones: e.target.value} : x))}
                        placeholder={isComidas(it.cuenta, catalogoGastos) ? "Requerido: nombres y número de comensales" : "Opcional"}
                        style={{
                          fontSize:11, padding:"5px 6px",
                          borderColor: isComidas(it.cuenta, catalogoGastos) && !(it as any).observaciones ? "var(--danger)" : "var(--border)",
                          background: isComidas(it.cuenta, catalogoGastos) && !(it as any).observaciones ? "var(--danger-soft)" : "var(--surface)",
                        }}
                      />
                      {isComidas(it.cuenta, catalogoGastos) && !(it as any).observaciones && (
                        <div style={{fontSize:10,color:"var(--danger)",marginTop:2}}><AlertTriangle size={12} strokeWidth={2} color="currentColor" style={{verticalAlign:"middle",marginRight:3,display:"inline"}}/>Favor de indicar número y nombre de los comensales
                        </div>
                      )}
                    </div>
                    )}
                  </td>
                  <td className="num cell-amount" data-label="Total"><MontoComprobante item={it} onChange={v => setItems(prev => prev.map((x, j) => j === i ? conMonto(x, v) : x))}/></td>
                  <td className="cell-actions">
                    <button className="line-remove" aria-label="Quitar comprobante"
                      onClick={() => setItems(prev => prev.filter((_, j) => j !== i))}><X size={14} strokeWidth={2}/></button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td colSpan={5} className="total-label">Total a comprobar</td>
                <td className="num total-value">{fmtMXN(total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {exc && exc.ajuste !== 0 && (
        <div className="field-hint" role="status">Hay una diferencia de {fmtMXN(Math.abs(exc.ajuste))} contra el saldo del anticipo: se cuadra sola y el anticipo queda comprobado completo.</div>
      )}
      {exc && exc.excedente > 0 && (
        <div className="card" role="status" style={{ borderColor: exc.noReconocido > 0 ? "var(--danger)" : "var(--warn)", display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
            <AlertTriangle size={16} strokeWidth={2} color={exc.noReconocido > 0 ? "var(--danger)" : "var(--warn)"}/>
            Tus comprobantes rebasan el saldo del anticipo por {fmtMXN(exc.excedente)}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>
            La empresa reembolsa la diferencia hasta {pct}% del anticipo ({fmtMXN(exc.tope)}). Lo que pase de ahí corre por tu cuenta.
          </div>
          <table className="t" style={{ fontSize: 12.5 }}>
            <tbody>
              <tr><td>Se aplica al anticipo</td><td className="num">{fmtMXN(exc.aplicado)}</td></tr>
              <tr><td>Reembolso a tu favor</td><td className="num" style={{ color: "var(--ok, var(--accent))", fontWeight: 600 }}>{fmtMXN(exc.aFavor)}</td></tr>
              {exc.noReconocido > 0 && <tr><td>No se reconoce (a tu cargo)</td><td className="num" style={{ color: "var(--danger)", fontWeight: 600 }}>{fmtMXN(exc.noReconocido)}</td></tr>}
            </tbody>
          </table>
          {exc.aFavor > 0 && <div style={{ fontSize: 12, color: "var(--text-3)" }}>El reembolso se genera solo cuando Administración valide la comprobación, y Tesorería te lo deposita.</div>}
        </div>
      )}

      {/* Toast */}
      <Toast message={toast?.msg} style={{ marginBottom: 0 }}/>

      <div className="form-actions">
        <button className="btn ghost" onClick={() => router.push("/solicitudes")}>{borradorId ? "Seguir después" : "Cancelar"}</button>
        <button className="btn primary" onClick={handleEnviar}
          disabled={enviando || !anticipoSel || total <= 0}
          style={{ opacity: enviando || !anticipoSel || total <= 0 ? 0.5 : 1 }}>
          {enviando ? "Enviando…" : <><Send size={15} strokeWidth={2}/> Enviar a autorización</>}
        </button>
      </div>
    </div>
  )
}

export default function NuevaComprobacionPage() {
  return (
    <Suspense fallback={<SkeletonPage/>}>
      <NuevaComprobacionInner />
    </Suspense>
  )
}


