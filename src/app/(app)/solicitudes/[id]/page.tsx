"use client"
import { useEffect, useState } from "react"
import { urlsFirmadas } from "@/lib/archivos"
import { createClient } from "@/lib/supabase/client"
import { useParams } from "next/navigation"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { StatusBadge, TipoBadge } from "@/components/ui/StatusBadge"
import { Stepper } from "@/components/ui/Stepper"
import Link from "next/link"
import { Search, ArrowLeft, Landmark, XCircle, Download, Paperclip, CheckCircle2, ShieldCheck, Banknote, Pencil, SearchX, Hand, Copy, RotateCcw } from "lucide-react"
import { recalcularAnticipo } from "@/lib/anticipos"
import { registrarPaso } from "@/lib/notify"
import { Timeline } from "@/components/ui/Timeline"
import { SkeletonPage } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { useUsuario } from "@/lib/UsuarioContext"
import { ResumenGasto, lineasDe, useResumenes, esImporteManual } from "@/components/ui/ResumenGasto"
import { ZipComprobantes } from "@/components/ui/ZipComprobantes"
import { VisorArchivos, type ArchivoVisor } from "@/components/ui/VisorArchivos"
import { useCatalogos } from "@/hooks/useCatalogos"
import { Toast } from "@/components/ui/Toast"

interface Datos { s: any; perfil: any; bitacora: any[]; descargas: Map<string, string> }

export default function DetallePage() {
  const { id } = useParams<{ id: string }>()
  const yo = useUsuario()
  const [datos, setDatos] = useState<Datos | null | "no-existe">(null)
  const [reabriendo, setReabriendo] = useState(false)
  const [avisoReabrir, setAvisoReabrir] = useState("")
  /** Índice del archivo abierto en la vista previa, o null si está cerrada */
  const [previa, setPrevia] = useState<number | null>(null)
  const { catalogoGastos } = useCatalogos()
  const [guardandoCuenta, setGuardandoCuenta] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  /** Administración corrige la cuenta contable de un comprobante antes de validar. */
  const cambiarCuenta = async (cf: any, cuenta: string) => {
    if (datos === null || datos === "no-existe" || cuenta === cf.cuenta || guardandoCuenta) return
    const nueva = catalogoGastos.find(c => c.cuenta === cuenta)
    if (!nueva) return
    setGuardandoCuenta(cf.id)
    const sb = createClient()
    const { error } = await sb.from("comprobantes_cfdi").update({ cuenta, nombre_cuenta: nueva.nombre }).eq("id", cf.id)
    if (error) { setToast(`⚠ ${error.message}`); setGuardandoCuenta(null); setTimeout(() => setToast(null), 6000); return }
    const antes = `${cf.cuenta}${cf.nombre_cuenta ? " " + cf.nombre_cuenta : ""}`
    const detalle = `${cf.emisor || "Comprobante"} (${fmtMXN(parseFloat(cf.total) || 0)}): de ${antes} a ${cuenta} ${nueva.nombre}`
    const ts = new Date().toISOString()
    // Queda en la bitácora y se le avisa al solicitante dentro de la app, para que la próxima vez elija bien
    await Promise.all([
      sb.from("bitacora").insert({ solicitud_id: id, accion: "cuenta_corregida", detalle, ts }),
      sb.from("notificaciones").insert({
        usuario_id: datos.s.usuario_id, tipo: "sistema", leida: false, solicitud_id: id, ref_id: id,
        titulo: "Administración corrigió una cuenta contable", cuerpo: detalle,
      }),
    ])
    setDatos({
      ...datos,
      s: { ...datos.s, cfdi: datos.s.cfdi.map((x: any) => x.id === cf.id ? { ...x, cuenta, nombre_cuenta: nueva.nombre } : x) },
      bitacora: [...datos.bitacora, { id: "local-" + ts, accion: "cuenta_corregida", ts, detalle, actor: { nombre: yo.nombre } }],
    })
    setGuardandoCuenta(null)
    setToast("✓ Cuenta contable actualizada"); setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    let vigente = true
    const sb = createClient()
    ;(async () => {
      const [{ data: s }, { data: bitacora }] = await Promise.all([
        sb.from("solicitudes").select("*, cfdi:comprobantes_cfdi(*), items:solicitud_items(*), solicitante:usuarios!usuario_id(nombre, iniciales, rol)").eq("id", id).single(),
        sb.from("bitacora").select("*, actor:usuarios!usuario_id(nombre)").eq("solicitud_id", id).order("ts", { ascending: true }),
      ])
      if (!vigente) return
      if (!s) { setDatos("no-existe"); return }
      // Enlaces a Drive de los comprobantes con archivo
      const descargas = await urlsFirmadas(sb, (s.cfdi || []).filter((c: any) => c.archivo_url).map((c: any) => c.archivo_url))
      if (vigente) setDatos({ s, perfil: s.solicitante, bitacora: bitacora || [], descargas })
    })()
    return () => { vigente = false }
  }, [id])

  if (datos === null) return <SkeletonPage />
  if (datos === "no-existe") return (
    <EmptyState icon={SearchX} tone="neutral" title="No encontramos esa solicitud"
      text="Puede que el folio no exista o que no tengas permiso para verla."
      action={<Link href="/solicitudes" className="btn primary">Ir a mis solicitudes</Link>} />
  )

  const { s, perfil, bitacora, descargas } = datos
  const rol = yo.rol || ""
  const esMia = s.usuario_id === yo.id
  // Administración puede corregir la cuenta contable mientras la solicitud no esté validada
  const puedeCambiarCuenta = ["admin", "demo"].includes(rol) && ["solicitado", "autorizado"].includes(s.status)

  // Acción que le toca a quien está viendo la solicitud, según su rol y el estatus
  const acciones: { href: string; label: string; icon: typeof Paperclip; primary?: boolean }[] = []
  if (s.status === "solicitado" && ["gerente", "admin", "demo"].includes(rol))
    acciones.push({ href: "/gerente", label: "Revisar en bandeja", icon: CheckCircle2, primary: true })
  if (s.status === "autorizado" && ["admin", "demo"].includes(rol))
    acciones.push({ href: "/admin/validar", label: "Validar", icon: ShieldCheck, primary: true })
  if (s.status === "validado" && ["tesoreria", "admin", "demo"].includes(rol))
    acciones.push({ href: "/tesoreria", label: "Liberar pago", icon: Banknote, primary: true })
  if (["liberado", "parcial"].includes(s.status) && s.tipo === "anticipo" && (esMia || ["admin", "demo"].includes(rol)))
    acciones.push({ href: `/solicitudes/comprobacion?anticipo=${s.id}`, label: s.status === "parcial" ? "Comprobar saldo" : "Comprobar", icon: Paperclip, primary: true })
  if (["liberado", "parcial"].includes(s.status) && s.tipo === "anticipo" && esMia)
    acciones.push({ href: `/solicitudes/cierre?anticipo=${s.id}`, label: "Devolver saldo", icon: Landmark })
  if (s.status === "borrador" && esMia && s.anticipo_ref)
    acciones.push({ href: `/solicitudes/comprobacion?anticipo=${s.anticipo_ref}`, label: "Continuar borrador", icon: Pencil, primary: true })
  if (s.status === "devuelto" && esMia)
    acciones.push({ href: `/solicitudes/${s.id}/corregir`, label: "Corregir y reenviar", icon: Pencil, primary: true })


  // Un rechazo definitivo se puede deshacer: vuelve al solicitante para que corrija y reenvíe
  const puedeReabrir = s.status === "rechazado" && s.tipo !== "anticipo" && !String(s.concepto || "").includes("[CIERRE]") && ["admin", "demo", "gerente"].includes(rol)
  const reabrir = async () => {
    setReabriendo(true)
    const { data, error } = await createClient().from("solicitudes").update({ status: "devuelto" }).eq("id", s.id).select("id")
    if (error || !data?.length) { setReabriendo(false); setAvisoReabrir("No se pudo reabrir: esta solicitud no está a tu cargo"); return }
    if (s.tipo === "comprobacion" && s.anticipo_ref) await recalcularAnticipo(s.anticipo_ref)
    await registrarPaso(s.id, "devuelto", "Reabierta para corrección", [
      { ids: [s.usuario_id], tipo: "rechazo", ruta: `/solicitudes/${s.id}`, titulo: "Tu solicitud se reabrió para corrección",
        cuerpo: `Tu ${s.tipo} de ${fmtMXN(parseFloat(s.monto) || 0)} ya se puede corregir y reenviar.` },
    ])
    location.reload()
  }

  const archivos = (s.cfdi || []).filter((c: any) => c.archivo_url || c.archivo_pdf_url)
  // En la vista previa va primero el PDF de la factura (lo que se lee) y luego su XML
  // Cada factura puede aportar dos archivos al visor: se guarda dónde empieza cada una y de cuál es cada archivo
  const inicioVisor: Record<string, number> = {}, duenoVisor: string[] = []
  const paraVisor: ArchivoVisor[] = archivos.flatMap((c: any) => {
    inicioVisor[c.id] = duenoVisor.length
    if (c.archivo_pdf_url) duenoVisor.push(c.id)
    if (c.archivo_url) duenoVisor.push(c.id)
    const detalle = [fmtMXN(parseFloat(c.total) || 0), c.nombre_cuenta || c.cuenta, c.sat_estado].filter(Boolean).join(" · ")
    const titulo = c.emisor || "Comprobante"
    return [
      ...(c.archivo_pdf_url ? [{ ref: c.archivo_pdf_url, titulo: `${titulo} · PDF`, detalle }] : []),
      ...(c.archivo_url ? [{ ref: c.archivo_url, titulo: c.archivo_pdf_url ? `${titulo} · XML` : titulo, detalle }] : []),
    ]
  })

  const dates: Record<string, Date | null> = {}
  ;(bitacora || []).forEach((b: any) => { dates[b.accion] = new Date(b.ts) })

  return (
    <div className="form" style={{ maxWidth: 820 }}>
      {/* Encabezado */}
      <div className="page-head" style={{ marginBottom: 4 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
            <TipoBadge tipo={s.tipo} />
            <StatusBadge status={s.status} />
            {s.origen === "saldo_inicial" && (
              <span className="badge autorizado" title="Anticipo entregado antes de usar el sistema">Saldo inicial</span>
            )}
            {s.notas?.includes("CIERRE_DEPOSITO") && (
              <span className="badge autorizado"><Landmark size={11} strokeWidth={2}/> Cierre</span>
            )}
          </div>
          <h1 className="page-title" style={{ fontSize: 26 }}>{s.concepto}</h1>
          <p className="page-sub" style={{ fontVariantNumeric: "tabular-nums" }}>{id}</p>
        </div>
        <Link href="/solicitudes" className="btn ghost"><ArrowLeft size={15} strokeWidth={2}/> Mis solicitudes</Link>
      </div>

      {/* Avance */}
      <div className="card">
        <Stepper status={s.status} dates={dates} />
      </div>

      {/* Datos */}
      <div className="card">
        <dl className="info-grid">
          {[
            { label: "Solicitante", value: perfil?.nombre || "—" },
            { label: "Fecha", value: fmtFecha(s.fecha) },
            { label: "Monto", value: fmtMXN(parseFloat(s.monto)) },
            ...(s.tipo === "anticipo" && parseFloat(s.saldo_pendiente) > 0 ? [
              { label: "Saldo por comprobar", value: fmtMXN(parseFloat(s.saldo_pendiente)), color: "var(--warn)" }
            ] : []),
            ...(s.anticipo_ref ? [{ label: "Anticipo de origen", value: s.anticipo_ref }] : []),
            ...(parseFloat(s.excedente_a_favor) > 0.10 ? [{ label: "Excedente a favor (reembolso)", value: fmtMXN(parseFloat(s.excedente_a_favor)), color: "var(--accent)" }] : []),
            ...(parseFloat(s.excedente_no_reconocido) > 0 ? [{ label: "No reconocido (a cargo del colaborador)", value: fmtMXN(parseFloat(s.excedente_no_reconocido)), color: "var(--danger)" }] : []),
            ...(s.excedente_de ? [{ label: "Excedente de la comprobación", value: s.excedente_de }] : []),
          ].map(({ label, value, color }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd style={{ color }}>{value}</dd>
            </div>
          ))}
        </dl>
        {(parseFloat(s.excedente_a_favor) > 0.10 || parseFloat(s.excedente_no_reconocido) > 0) && (
          <div className="notice" style={{ marginTop: 16 }}>
            <div>
              <b>Los comprobantes rebasaron el saldo del anticipo.</b>{" "}
              {parseFloat(s.excedente_a_favor) > 0.10 && <>Al validarse la comprobación se genera un reembolso de {fmtMXN(parseFloat(s.excedente_a_favor))} a favor del colaborador. </>}
              {parseFloat(s.excedente_no_reconocido) > 0 && <>{fmtMXN(parseFloat(s.excedente_no_reconocido))} rebasan la tolerancia y no se reconocen: corren por cuenta del colaborador.</>}
            </div>
          </div>
        )}
        {s.motivo_rechazo && (
          <div className="notice danger" style={{ marginTop: 16 }}>
            <XCircle size={16} strokeWidth={2}/>
            <div><b>Motivo de rechazo.</b> {s.motivo_rechazo}</div>
          </div>
        )}
      </div>

      {["comprobacion", "reembolso"].includes(s.tipo) && (
        <ResumenGasto rol={perfil?.rol || "usuario"} datos={{ lineas: lineasDe(s.cfdi), salida: s.fecha_salida || null, regreso: s.fecha_regreso || null }}/>
      )}

      {/* Comprobantes */}
      {s.cfdi && s.cfdi.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="form-section-head" style={{ padding: "18px 20px 0", marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div className="card-title">{s.cfdi.length === 1 ? "1 comprobante" : `${s.cfdi.length} comprobantes`}</div>
              <div className="form-section-desc">
                {fmtMXN((s.cfdi as any[]).reduce((a, c) => a + (parseFloat(c.total) || 0), 0))} en total
                {archivos.length > 0 && `, ${archivos.length} con archivo adjunto`}
              </div>
            </div>
            {archivos.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn sm" onClick={() => setPrevia(0)}><Search size={14} strokeWidth={2}/> Vista previa</button>
                {paraVisor.length > 1 && <ZipComprobantes solicitudId={id}/>}
              </div>
            )}
          </div>
          {puedeCambiarCuenta && (
            <div className="field-hint" style={{ padding: "0 20px 10px" }}>
              Puedes corregir la cuenta contable de cada comprobante antes de validar. El cambio se guarda al elegirla y queda en la línea de tiempo.
            </div>
          )}
          <table className="t cards">
            <thead>
              <tr>
                <th>Emisor</th><th>Cuenta</th><th>Comentarios</th>
                <th className="num">Total</th><th>SAT</th><th></th>
              </tr>
            </thead>
            <tbody>
              {s.cfdi.map((cf: any) => { const manual = esImporteManual(cf), gemelo = cf.huella ? (s.cfdi as any[]).find(o => o.id !== cf.id && o.huella === cf.huella) : null; return (
                <tr key={cf.id} className={previa !== null && duenoVisor[previa] === cf.id ? "fila-activa" : undefined}
                  style={{ ...(cf.archivo_url ? { cursor: "pointer" } : {}), ...(manual ? { background: "var(--warn-soft)", boxShadow: "inset 3px 0 0 var(--warn)" } : {}) }} title={cf.archivo_url ? "Ver el archivo" : undefined}
                  onClick={cf.archivo_url ? () => setPrevia(inicioVisor[cf.id] ?? 0) : undefined}>
                  <td className="cell-title">
                    <div>{cf.emisor || "—"}</div>
                    {cf.uuid && <div className="uuid" style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 2 }} title={cf.uuid}>{cf.uuid.slice(0, 20)}…</div>}
                    {gemelo && <div style={{ fontSize: 11, fontWeight: 600, color: "var(--danger)", marginTop: 3 }}><Copy size={11} strokeWidth={2.25} style={{ verticalAlign: "-0.1em" }}/> Mismo archivo que {gemelo.emisor || "otro renglón"}</div>}
                  </td>
                  <td data-label="Cuenta" style={{ fontSize: 12 }}>
                    {puedeCambiarCuenta && catalogoGastos.length > 0 ? (
                      <select className="select" aria-label={`Cuenta contable de ${cf.emisor || "comprobante"}`} value={cf.cuenta || ""}
                        disabled={guardandoCuenta !== null} onClick={e => e.stopPropagation()}
                        onChange={e => cambiarCuenta(cf, e.target.value)}
                        style={{ fontSize: 12.5, minWidth: 190, maxWidth: 260, opacity: guardandoCuenta === cf.id ? 0.5 : 1 }}>
                        {!catalogoGastos.some(c => c.cuenta === cf.cuenta) && <option value={cf.cuenta || ""}>{cf.cuenta || "Sin cuenta"} · fuera de catálogo</option>}
                        {catalogoGastos.map(c => <option key={c.cuenta} value={c.cuenta}>{c.cuenta} · {c.nombre}</option>)}
                      </select>
                    ) : (
                      <>
                        <div style={{ fontVariantNumeric: "tabular-nums" }}>{cf.cuenta}</div>
                        {cf.nombre_cuenta && <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 1 }}>{cf.nombre_cuenta}</div>}
                      </>
                    )}
                  </td>
                  <td data-label="Comentarios" style={{ fontSize: 12.5, color: cf.observaciones ? "var(--text-2)" : "var(--text-3)", maxWidth: 200 }}>
                    {cf.comensales ? <div style={{ fontSize: 11.5, color: "var(--text-3)" }}>{cf.comensales} {Number(cf.comensales) === 1 ? "comensal" : "comensales"}</div> : null}
                    {cf.observaciones || <span className="muted">—</span>}
                  </td>
                  <td className="num cell-amount" data-label="Total">{fmtMXN(parseFloat(cf.total))}
                    {manual && <div title="Sin XML: el importe lo tecleó quien comprueba" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--warn)", marginTop: 2, whiteSpace: "nowrap" }}><Hand size={11} strokeWidth={2.25} style={{ verticalAlign: "-0.1em" }}/> A mano</div>}
                  </td>
                  <td data-label="SAT">
                    {cf.sat_estado && (
                      <span className={`badge ${cf.sat_estado === "Vigente" ? "comprobado" : "solicitado"}`}>{cf.sat_estado}</span>
                    )}
                  </td>
                  <td className="cell-actions">
                    {cf.archivo_url && (
                      <button type="button" className="btn sm ghost" title="Vista previa" aria-label={`Vista previa de ${cf.emisor || "comprobante"}`}
                        onClick={e => { e.stopPropagation(); setPrevia(inicioVisor[cf.id] ?? 0) }}>
                        <Search size={14} strokeWidth={2}/>
                      </button>
                    )}
                    {descargas.get(cf.archivo_url) && (
                      <a href={descargas.get(cf.archivo_url)} target="_blank" rel="noopener" className="btn sm ghost" title="Descargar" aria-label="Descargar" onClick={e => e.stopPropagation()}>
                        <Download size={14} strokeWidth={2}/>
                      </a>
                    )}
                  </td>
                </tr>
              )})}
            </tbody>
          </table>
        </div>
      )}

      {/* Línea de tiempo */}
      {bitacora && bitacora.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 16 }}>Línea de tiempo</div>
          <Timeline eventos={bitacora.map((b: any) => ({ id: b.id, accion: b.accion, ts: b.ts, actor: b.actor?.nombre, detalle: b.detalle }))}/>
        </div>
      )}

      {/* Acciones del rol: fijas abajo en móvil */}
      {puedeReabrir && (
        <div className="form-actions">
          {avisoReabrir && <span style={{ fontSize: 13, color: "var(--danger)" }}>{avisoReabrir}</span>}
          <button className="btn warn" onClick={reabrir} disabled={reabriendo}>
            <RotateCcw size={15} strokeWidth={2}/> {reabriendo ? "Reabriendo…" : "Reabrir para corrección"}
          </button>
        </div>
      )}
      {acciones.length > 0 && (
        <div className="form-actions">
          {acciones.map(a => {
            const Icon = a.icon
            return (
              <Link key={a.href} href={a.href} className={`btn ${a.primary ? "primary" : ""}`}>
                <Icon size={15} strokeWidth={2}/> {a.label}
              </Link>
            )
          })}
        </div>
      )}
      <Toast message={toast}/>
      {previa !== null && paraVisor.length > 0 && (
        <VisorArchivos archivos={paraVisor} inicial={previa} onClose={() => setPrevia(null)}/>
      )}
    </div>
  )
}
